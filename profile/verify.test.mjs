import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { collect } from './fetch.mjs'
import { markup, rows } from './lib/layout.mjs'
import { shortHash, createRng } from './lib/metrics.mjs'

import { stats as drawStats } from './cards/activity.mjs'
import { about } from './cards/identity.mjs'
import { themes } from './lib/svg.mjs'

const drawing = {
  ...themes.light, heading:()=>'', text:(_x,_y,value)=>'<text>'+value+'</text>'
}

test('Repo sütunu takipçi sayısından bağımsızdır',()=>{
  const stats={commits:11,prs:22,issues:33,stars:44,repos:57,followers:98}
  const out=drawStats(drawing,{stats})
  assert.match(out,/<text>57<\/text><\/g><text>Repo<\/text>/)
  assert.doesNotMatch(out,/Takipçi|>98<\/text>/)
})

test('Hakkımda hash değeri tarih değişse de yalnızca mesaja bağlıdır',()=>{
  const text='Gelişiyorum başlangıcı'
  for (const [date,label] of [['2026-11-30','30 Kasım 2026'],['2026-12-01','1 Aralık 2026']]) {
    const out=about(drawing,{about:[{date,text}]})
    assert.ok(out.includes('<text>'+shortHash(text)+'</text><text>'+label+'</text>'))
  }
})

test('Portredeki her kare temanın yedi tonundan birini kullanır ve zeminden ayrılır',async()=>{
  for (const [name,{bg,portrait}] of Object.entries(themes)) {
    const hero=await readFile(new URL('./cards/hero-'+name+'.svg',import.meta.url),'utf8')
    const colors=new Set(Array.from(hero.matchAll(/width="7" height="7" rx="1" fill="([^"]+)"/g),m=>m[1]))
    assert.equal(colors.size,7)
    assert.deepEqual(colors,new Set(portrait))
    for (const color of colors) assert.notEqual(color.toLowerCase(),bg.toLowerCase())
  }
})

test('Tüm kartlar son girişten sonra en az altı saniye tam görünür',async()=>{
  for (const {id} of rows.flat()) for (const theme of Object.keys(themes)) {
    const xml=await readFile(new URL('./cards/'+id+'-'+theme+'.svg',import.meta.url),'utf8')
    assert.match(xml,/animation:build 12s/)
    const frames=new Map(Array.from(xml.matchAll(/@keyframes ([\w-]+)\{0%,([\d.]+)%,100%\{[^}]+\}(\d+)%,([\d.]+)%\{/g),
      ([,name,end,enter,clear])=>[name,{end:+end,enter:+enter,clear:+clear}]))
    let last=0, firstClear=12000
    for (const [,name,delay] of xml.matchAll(/animation-name:([\w-]+);animation-delay:(\d+)ms/g)) {
      if (name==='glow'||name==='flash') continue // Kalıcı karelerin üzerindeki geçici vurgular
      const frame=frames.get(name)
      assert.ok(frame,id+' '+name)
      last=Math.max(last,+delay+frame.enter*120)
      firstClear=Math.min(firstClear,+delay+frame.clear*120)
      assert.ok(frame.clear<frame.end && +delay+frame.end*120<=12000,id)
    }
    assert.ok(last>0 && Math.round(firstClear-last)>=6000,id+' '+theme+' '+(firstClear-last))
  }
})

test('Örnek veri üretimi tekrarlanabilir',()=>{
  assert.match(shortHash('Şeker'),/^[a-f0-9]{7}$/)
  const a=createRng(1), b=createRng(1)
  for(let i=0;i<100;i++) {
    const n=a()
    assert.equal(n,b())
    assert.ok(n>=0 && n<1)
  }
})

test('Sorgu sayfalanır, özel depolar ve fork verileri dışarıda kalır',async()=>{
  const repo={visibility:'PUBLIC',isFork:false,stargazerCount:4,forkCount:2}
  const result=await collect('test',async (_,options)=>{
    const {query,variables}=JSON.parse(options.body)
    if (query.includes('query Activity')) {
      assert.doesNotMatch(query,/contributionCalendar/)
      for (const kind of ['commit','issue','pullRequest','pullRequestReview'])
        assert.ok(query.includes(kind+'ContributionsByRepository'))
      const group=(repository,date)=>({repository,contributions:{
        pageInfo:{hasNextPage:false},nodes:[{occurredAt:date+'T12:00:00Z',commitCount:3}]
      }})
      const groups=[group(repo,'2026-01-01'),group({...repo,visibility:'PRIVATE'},'2026-01-02'),
        group({...repo,isFork:true},'2026-01-03')]
      const contributionsCollection={commits:groups,prs:groups,issues:groups,reviews:groups,
        repositoryContributions:{pageInfo:{hasNextPage:false},nodes:[]},
        contributionCalendar:{weeks:[{contributionDays:[{date:'2026-01-02',contributionCount:95}]}]}}
      return {ok:true,json:async()=>({data:{user:{contributionsCollection}}})}
    }
    assert.match(query,/privacy: PUBLIC, isFork: false/)
    assert.match(query,/followers/)
    const user={
      followers:{totalCount:9},
      repositories:{
        nodes:[repo,{...repo,visibility:'PRIVATE'},{...repo,isFork:true}],
        pageInfo:{hasNextPage:!variables.after,endCursor:'next'}
      }
    }
    return {ok:true,json:async()=>({data:{user}})}
  },'2026-01-03')
  assert.deepEqual(result.stats,{repos:2,stars:8,forks:4,commits:3,prs:1,issues:1,followers:9})
  assert.deepEqual(result.days.slice(-3).map(d=>d.count),[6,0,0])
  await assert.rejects(collect('test',async()=>({ok:true,json:async()=>({errors:[{}]})})))
})

test('Kartların sıralı girişleri ve beş istatistik iki temada yer alır',async()=>{
  for (const theme of ['light','dark']) {
    const card=id=>readFile(new URL('./cards/'+id+'-'+theme+'.svg',import.meta.url),'utf8')
    const stats=await card('stats')
    for (const label of ['Commit','PR','Issue','Yıldız','Repo']) assert.ok(stats.includes('>'+label+'</text>'))
    assert.doesNotMatch(stats,/Takipçi/)
    assert.match(stats,/infinite both/)
    assert.match(await card('about'),/class="motion trace"/)
    assert.match(await card('footer'),/animation-delay:3300ms"><text[^>]+>Everything up-to-date/)
  }
})

test('README her kartı iki tema ile içerir',async()=>{
  const readme=await readFile(new URL('../README.md',import.meta.url),'utf8')
  assert.equal(readme.replaceAll('\r\n','\n'),markup())
  assert.equal(new Set(rows.flat().map(c=>c.id)).size,13)
  assert.equal(readme.match(/<picture>/g).length,13)
})

test('26 SVG geçerli, bağımsız, hareket tercihlerine uygun ve boyut sınırı içinde',async()=>{
  const sharp=(await import('sharp')).default
  for (const {id} of rows.flat()) for (const theme of ['light','dark']) {
    const bytes=await readFile(new URL('./cards/'+id+'-'+theme+'.svg',import.meta.url))
    assert.ok(bytes.length<400000,id)
    const xml=bytes.toString()
    assert.match(xml,/@font-face.*data:font\/woff2;base64,d09GMg/)
    assert.match(xml,/prefers-reduced-motion: reduce/)
    assert.match(xml,/@keyframes/)
    assert.match(xml,/animation-delay:/)
    assert.doesNotMatch(xml,/<script|:hover|href=|url\((?!data:)/i)
    const meta=await sharp(bytes).metadata()
    assert.equal(meta.format,'svg')
    assert.equal(meta.width,id.startsWith('link-') ? 306 : id.startsWith('project-') ? 630 : 1280)
  }
})
