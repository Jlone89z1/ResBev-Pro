import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const index=await readFile(new URL('../public/index.html',import.meta.url),'utf8')
const assets=[...index.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(m=>m[1])
if(!assets.length)throw new Error('Les assets Vite sont manquants.')
for (const css of assets.filter(path=>path.endsWith('.css'))) {
  const stylesheet=await readFile(new URL('../public/'+css,import.meta.url),'utf8')
  const cssBase=new URL(css,'https://local.invalid/')
  for (const [,reference] of stylesheet.matchAll(/url\(["']?([^"'()]+\.(?:woff2?))["']?\)/g)) {
    const fontUrl=new URL(reference,cssBase)
    if (fontUrl.origin===cssBase.origin&&fontUrl.pathname.startsWith('/assets/')) assets.push('.'+fontUrl.pathname)
  }
}
const suffix=createHash('sha256').update(assets.join('|')).digest('hex').slice(0,16)
const paths=['./','./index.html','./manifest.webmanifest','./icon.svg',...new Set(assets)]
await writeFile(new URL('../public/sw.js',import.meta.url),`
const NAME='resbev-shell-${suffix}'
const SHELL=${JSON.stringify(paths)}
self.addEventListener('install',event=>event.waitUntil(caches.open(NAME).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('resbev-shell-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const url=new URL(event.request.url)
  if(url.origin!==location.origin||url.pathname.includes('/api.php'))return
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>caches.match(new URL('./index.html',self.registration.scope))))
    return
  }
  const assetPath=new URL('./assets/',self.registration.scope).pathname
  if(!url.pathname.startsWith(assetPath))return
  event.respondWith(caches.open(NAME).then(async cache=>{
    const hit=await cache.match(event.request)
    if(hit)return hit
    const response=await fetch(event.request)
    if(response.ok)try {await cache.put(event.request,response.clone())} catch {}
    return response
  }))
})
`)
