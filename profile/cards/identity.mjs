import { icon, motion, rect, repeat } from '../lib/svg.mjs'
import { shortHash, createRng } from '../lib/metrics.mjs'

const alphabet = {
  A:[14,17,17,31,17,17,17], L:[16,16,16,16,16,16,31],
  C:[15,16,16,16,16,16,15], R:[30,17,17,30,20,18,17],
  N:[17,25,25,21,19,19,17]
}

export function hero(t,c,portrait) {
  const {text,levels,muted,accent} = t
  const random=createRng(c.username)
  const cols=c.title.length*6
  return portrait + text(422,64,'@'+c.username,24,accent) +
    repeat(cols*7,i => {
      const x=i%cols, y=Math.floor(i/cols), left=422+x*19, top=94+y*19
      const on=alphabet[c.title[Math.floor(x/6)]][y] & (16 >> x%6)
      const base=rect(left,top,16,16,levels[Math.floor(random()**4*3)])
      if (!on) return base
      return base+rect(left,top,16,16,accent,3,motion(x*48+y*20,'fill'))+
        rect(left,top,16,16,t.bg,3,motion(2450+x*34,'glow'))
    }) + text(422,284,c.name,38) + text(422,330,c.role,25,muted,'start',817) +
    text(422,373,c.location,23,muted)
}

const logDate = new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})

export function about(t,c) {
  const {text,heading,accent,muted,bg,levels} = t
  return heading('Hakkımda') + text(1234,56,'$ git log --graph',23,muted,'end') +
    ['M57 113V168 M57 113Q57 141 85 141V168','M57 168V223 M85 168V223',
     'M57 223V278 M85 223V251Q85 278 57 278','M57 278V333'].map((path,i)=>
      '<path d="'+path+'" pathLength="1" stroke="'+levels[2]+'" stroke-width="4" fill="none" '+motion(i*480,'trace')+'/>').join('') +
    c.about.map(({date,text:line},i)=>{
      const y=120+i*55, x=i===1 || i===2 ? 85 : 57
      return '<g '+motion(i*480)+'>'+rect(x-12,y-19,24,24,bg) + rect(x-8,y-15,16,16,accent,3) +
        text(119,y,shortHash(line),20,accent) + text(230,y,logDate.format(new Date(date)),20,muted) +
        text(430,y,line,23,t.ink,'start',i ? 802 : 615) +
        (i ? '' : text(1240,y,'(HEAD -> main)',20,accent,'end'))+'</g>'
    }).join('')
}

export function project(t,p) {
  const lines = []
  for (const word of p.description.split(' ')) {
    if (!lines.length || lines.at(-1).length + word.length >= 39) lines.push(word)
    else lines[lines.length-1] += ' ' + word
  }
  return '<g '+motion(0)+'>'+icon('code',34,33,36,t.accent) + t.text(87,62,p.id,29,t.ink,'start',451) +
    icon('arrow',562,35,30,t.muted)+'</g><g '+motion(390)+'>' +
    lines.map((line,i)=>t.text(35,116+32*i,line,23,t.ink)).join('') +
    '</g>'
}

export function link(t,l) {
  return '<g '+motion(0)+'>'+icon(l.icon,26,31,38,t.accent)+'</g><g '+motion(300)+'>' +
    t.text(80,59,l.name,26,t.ink,'start',165) + '</g><g '+motion(600)+'>'+icon('arrow',258,37,24,t.muted)+'</g>'
}

export function footer(t) {
  return t.text(40,60,'$ git push origin main',25) +
    repeat(24,i=>rect(425+i*18,42,14,14,t.accent,3,motion(i*130,'fill'))) +
    '<g '+motion(3300,'fill')+'>'+t.text(1240,60,'Everything up-to-date',24,t.muted,'end')+'</g>'
}
