import { readFile } from 'node:fs/promises'

export const themes = {
  light: {bg:'#FBF3EC', border:'#EAD3CC', ink:'#1E0B0C', muted:'#7A5E5A', levels:['#F1E2DD','#F7C6BF','#F08A80','#E1141A','#9A0B10'],
    portrait:['#21090D','#4B1018','#801824','#B72C36','#DC5758','#EF9286','#F8C9B9']},
  dark: {bg:'#140A0B', border:'#2E1A1C', ink:'#FBF3EC', muted:'#A98F8B', levels:['#24100F','#5A0D12','#9A1218','#E1141A','#FF5A5E'],
    portrait:['#421219','#701722','#A6222D','#D93742','#F46A69','#FFA399','#FFE0CE']}
}

export const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('')
const entrances = {
  build:[5,'opacity:0;transform:translateY(6px)','opacity:1;transform:none'],
  drop:[5,'opacity:0;transform:translateY(-45px)','opacity:1;transform:none'],
  fill:[2,'opacity:0','opacity:1'],
  trace:[4,'stroke-dashoffset:1','stroke-dashoffset:0']
}

export function motion(delay,type='build') {
  const name = entrances[type] ? type+'-'+delay : type
  return `class="motion ${type}" style="animation-name:${name};animation-delay:${delay}ms"`
}

// Each delayed animation has its own clock. Align fades on the card's clock.
function keyframes(body) {
  const tracks = new Map()
  let last = 0
  for (const [,name,type,ms] of body.matchAll(/animation-name:(([a-z]+)-(\d+));/g)) {
    const [duration,hidden,visible] = entrances[type]
    const offset = Number(ms)/120
    last = Math.max(last,offset+duration)
    tracks.set(name,{offset,duration,hidden,visible})
  }
  // Hold until the loop ends, so a visitor never lands on an empty card.
  const clear = 93
  if (last+50 > clear) throw Error('Kart animasyonu 12 saniyeye sığmıyor')
  return Array.from(tracks,([name,{offset,duration,hidden,visible}])=>{
    const start = (clear-offset).toFixed(4)
    const end = (clear+6-offset).toFixed(4)
    return `@keyframes ${name}{0%,${end}%,100%{${hidden}}${duration}%,${start}%{${visible}}}`
  }).join('\n')
}
export const rect = (x,y,w,h,fill,r=3,attrs='') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${attrs}/>`

let logos
export function icon(slug,x,y,size,color) {
  const path = logos.get(slug)
  const fallback = {
    pwa:'M3 3H21V18H3ZM3 8H21M8 22H16',
    arrow:'M5 19L19 5M6 5H19V18'
  }
  return `<g transform="translate(${x} ${y}) scale(${size/24})">` +
    (path ? `<path fill="${color}" d="${path}"/>` :
      `<path fill="none" stroke="${color}" stroke-width="2" d="${fallback[slug] ?? 'M8 5L1 12L8 19M16 5L23 12L16 19'}"/>`) + '</g>'
}

export async function avatar(theme) {
  const {default:sharp} = await import('sharp')
  const input = await readFile(new URL('../avatar.png',import.meta.url))
  const pixels = await sharp(input).resize(40,40).toColourspace('srgb').ensureAlpha().raw().toBuffer()
  const gray = await sharp(pixels,{raw:{width:40,height:40,channels:4}}).removeAlpha().greyscale().raw().toBuffer()
  const tones = theme.portrait
  return repeat(1600,i => pixels[i*4+3] > 128 ?
    rect(46+i%40*8,50+Math.floor(i/40)*8,7,7,tones[Math.round(gray[i]/255*6)],1) : '')
}

const fonts = new Map()
async function face(chars, range) {
  if (!chars.length) return ''
  const key = range + chars.join('')
  if (!fonts.has(key)) {
    const {default:subsetFont} = await import('subset-font')
    const file = import.meta.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-' + range + '-600-normal.woff2')
    const bytes = await subsetFont(await readFile(new URL(file)),chars.join(''),{targetFormat:'woff2'})
    const codes = chars.map(c=>'U+'+c.codePointAt(0).toString(16)).join(',')
    fonts.set(key,`@font-face{font-family:'JetBrains Mono';font-weight:600;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');unicode-range:${codes}}`)
  }
  return fonts.get(key)
}

export async function svg(theme,width,height,draw) {
  logos ??= new Map(Object.values(await import('simple-icons')).map(icon => [icon.slug, icon.path]))
  const t = themes[theme], chars = new Set()
  function text(x,y,value,size=24,color=t.ink,anchor='start',max=Infinity) {
    for (const c of String(value)) chars.add(c)
    const fit = Math.min(size, Math.floor(max / (String(value).length * .61)))
    return `<text x="${x}" y="${y}" fill="${color}" font-size="${fit}" text-anchor="${anchor}">${escape(value)}</text>`
  }
  const accent = t.levels[theme === 'dark' ? 4 : 3]
  const heading = (label,x=40,y=57) => '<g '+motion(0)+'>'+rect(x,y-21,19,19,accent,4) + text(x+34,y,label,30)+'</g>'
  const body = draw({...t,text,heading,accent})
  // Fontsource includes dotless i in the base Latin range.
  const ext = c => c !== 'ı' && /[\u0100-\u024f]/u.test(c)
  const css = await face([...chars].filter(c=>!ext(c)),'latin') + await face([...chars].filter(ext),'latin-ext')
  const out = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>${css}
text{font-family:'JetBrains Mono',monospace;font-weight:600;font-variant-ligatures:none}
.motion{animation:build 12s ease-in-out infinite both;transform-box:fill-box;transform-origin:center}
.trace{stroke-dasharray:1}
${keyframes(body)}
@keyframes glow{0%,14%,100%{opacity:0}6%{opacity:.75}}
@keyframes flash{0%,26%,100%{opacity:0}2%,21%{opacity:1}}
@media (prefers-reduced-motion: reduce){.motion{animation:none!important;opacity:1;transform:none}.glow{opacity:0}}
</style>
${rect(1,1,width-2,height-2,t.bg,24,'stroke="'+t.border+'" stroke-width="2"')}${body}</svg>\n`
  if (Buffer.byteLength(out) >= 400000) throw Error('SVG boyut sınırı aşıldı')
  return out
}
