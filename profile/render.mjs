import { readFile, writeFile } from 'node:fs/promises'
import config from './config.json' with {type:'json'}
import { markup, rows } from './lib/layout.mjs'
import { avatar, svg, themes } from './lib/svg.mjs'
import { hero, about, project, link, footer } from './cards/identity.mjs'
import { stats } from './cards/activity.mjs'

const sample={sample:true,stats:{repos:28,stars:154,forks:19,commits:1832,prs:76,issues:42,followers:208}}

async function load() {
  try {
    return JSON.parse(await readFile(new URL('./data/github.json',import.meta.url),'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return sample
  }
}

const portraits = new Map()
for (const theme of Object.values(themes)) portraits.set(theme.levels,await avatar(theme))
const data=await load()
const cards = {
  hero:[1280,420,t=>hero(t,config,portraits.get(t.levels))],
  about:[1280,394,t=>about(t,config)],
  stats:[1280,310,t=>stats(t,data)],
  'projects-header':[1280,94,t=>t.heading('Öne çıkan projeler')],
  footer:[1280,104,footer]
}
for (const p of config.projects) cards['project-'+p.id]=[630,236,t=>project(t,p)]
for (const l of config.links) cards['link-'+l.id]=[306,100,t=>link(t,l)]

const output=new Map()
for (const {id} of rows.flat()) {
  for (const theme of Object.keys(themes)) {
    output.set('./cards/'+id+'-'+theme+'.svg',await svg(theme,...cards[id]))
  }
}
output.set('../README.md',markup())
for (const [path,contents] of output) await writeFile(new URL(path,import.meta.url),contents)
console.log(output.size-1,'SVG ve README.md oluşturuldu.')
