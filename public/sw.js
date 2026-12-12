
const NAME='resbev-shell-2a3501a2200e266f'
const SHELL=["./","./index.html","./manifest.webmanifest","./icon.svg","./assets/index-Bonn-K9i.js","./assets/index-DfFSv_FB.css","./assets/plus-jakarta-sans-vietnamese-wght-normal-qRpaaN48.woff2","./assets/plus-jakarta-sans-latin-ext-wght-normal-DmpS2jIq.woff2","./assets/plus-jakarta-sans-latin-wght-normal-eXO_dkmS.woff2","./assets/fa-solid-900-CTAAxXor.woff2","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2"]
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
