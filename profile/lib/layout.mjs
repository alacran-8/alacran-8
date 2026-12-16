import config from '../config.json' with {type:'json'}

const github = 'https://github.com/' + config.username
const card = (id,alt,width=100,url) => ({id,alt,width,url})
export const rows = [
  [card('hero',config.name + ' | ' + config.location + ' | ' + config.role,100,github)],
  [card('about','Hakkımda ve çalışma alanlarım')],
  [card('stats','GitHub istatistiklerim',100,github+'?tab=repositories')],
  [card('projects-header','Öne çıkan projeler')],
  ...[0,2].map(i=>config.projects.slice(i,i+2).map(p=>
    card('project-'+p.id,p.name+' | '+p.description,49,github+'/'+p.id))),
  config.links.map(l=>card('link-'+l.id,l.name+' sayfam',23,l.url)),
  [card('footer','Tüm değişiklikler güncel')]
]

export function markup(theme) {
  return rows.map(row=>'<p align="center">\n'+row.map(({id,alt,width,url})=>{
    const path='profile/cards/'+id+'-'
    const img=`<img src="${path}${theme ?? 'light'}.svg" width="${width}%" alt="${alt}">`
    const picture=theme ? img : `<picture><source media="(prefers-color-scheme: dark)" srcset="${path}dark.svg"><source media="(prefers-color-scheme: light)" srcset="${path}light.svg">${img}</picture>`
    return url ? `<a href="${url}">${picture}</a>` : picture
  }).join('\n')+'\n</p>').join('\n\n')+'\n'
}
