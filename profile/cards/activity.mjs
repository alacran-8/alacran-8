import { motion, rect, repeat } from '../lib/svg.mjs'

export function stats(t,data) {
  const {commits,prs,issues,stars,repos} = data.stats
  const values = [commits,prs,issues,stars,repos]
  const labels = ['Commit','PR','Issue','Yıldız','Repo']
  const max = Math.log1p(Math.max(1,...values.filter(Number.isFinite)))
  return t.heading('İstatistikler') + (data.sample ? t.text(1246,55,'Örnek veri',19,t.muted,'end') : '') + values.map((value,i)=>{
    const x=128+i*256, count=Math.ceil(32*Math.log1p(value ?? 0)/max)
    return repeat(count,j=>rect(x-94+j%8*24,214-Math.floor(j/8)*24,20,20,
      t.levels[1+Math.floor(j/8)],4,motion(j*68+i*190,'drop'))) +
      '<g '+motion(count*68+i*190)+'>'+t.text(x,208-Math.ceil(count/8)*24,value?.toLocaleString('tr-TR') ?? '?',28,t.ink,'middle',108)+'</g>' +
      t.text(x,278,labels[i],22,t.muted,'middle')
  }).join('')
}
