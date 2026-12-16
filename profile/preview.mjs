import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { markup, rows } from './lib/layout.mjs'

const files = new Set(rows.flat().flatMap(({id})=>['light','dark'].map(theme=>'/profile/cards/'+id+'-'+theme+'.svg')))
const page = `<!doctype html><html lang="tr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ALACRAN | Profil önizlemesi</title>
<style>body{margin:0;font:16px system-ui}section{padding:20px 10px}section+section{background:#0d1117;color:white}
main{max-width:838px;margin:auto}img{vertical-align:middle}p{margin:10px 0}a{text-decoration:none}</style>
<section><main><h2>Açık tema</h2>${markup('light')}</main></section>
<section><main><h2>Koyu tema</h2>${markup('dark')}</main></section>
<script>
  const images = [...document.images]
  Promise.all(images.map(image => image.decode())).then(() => {
    const rows = [...document.querySelectorAll('main p')]
    const fits = rows.every(row => {
      const cards = [...row.querySelectorAll('img')]
      return cards.every(card => card.naturalWidth && card.offsetTop === cards[0].offsetTop &&
        card.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1)
    })
    if (images.length === ${files.size} && fits) document.body.dataset.preview = 'ready'
  })
</script></html>`

const server=createServer(async (req,res)=>{
  if (req.url==='/') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
  if (files.has(req.url)) {
    try {
      const bytes=await readFile(new URL('..'+req.url,import.meta.url))
      return res.writeHead(200,{'Content-Type':'image/svg+xml'}).end(bytes)
    } catch { /* Kart henüz üretilmedi. */ }
  }
  res.writeHead(404).end()
})
server.listen(Number(process.env.PORT ?? 4173),'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port
  console.log(url)
  if (process.env.CI || process.env.BROWSER==='none') return
  const [command,...args]=process.platform==='win32' ? ['rundll32','url.dll,FileProtocolHandler'] :
    [process.platform==='darwin' ? 'open' : 'xdg-open']
  const browser=spawn(command,[...args,url],{stdio:'ignore',windowsHide:true})
  browser.on('error',()=>console.warn('Önizlemeyi tarayıcıda açın:',url))
  browser.unref()
})
