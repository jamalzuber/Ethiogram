const CACHE='ethiogram-shell-v78';
const CORE=['./','./index.html','./styles.css','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png','./apple-touch-icon.png','./loader-logo.png'];
const SHELL=new Set(['/','/index.html','/styles.css','./manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/loader-logo.png']);
self.addEventListener('message',event=>{ if(event.data&&event.data.type==='SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('push',event=>{
  let data={title:'Ethiogram',body:'You have an update',url:'./#notifications'}; let callId='';
  try{data={...data,...JSON.parse(event.data.text())};}catch(e){}
  const kind=String(data.kind||''); callId=data.call_id||data.callId||'';
  const isIncoming=(kind==='incoming_call'||kind==='incoming'); const isMissed=(kind==='missed_call'||kind==='missed');
  const opts={body:data.body,icon:'./icon-192.png',badge:'./icon-192.png',tag:(callId?'ethiogram-call-'+callId:'ethiogram'),data:{url:data.url||(callId?('./#calls?call='+callId):'./#notifications')},vibrate:isIncoming?[300,150,300,150,300]:[150,80,150],requireInteraction:isIncoming,silent:false};
  if(isIncoming) opts.title=data.title||'Incoming audio call'; else if(isMissed) opts.title=data.title||'Missed call'; else opts.title=data.title;
  event.waitUntil(self.registration.showNotification(opts.title,opts));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=(event.notification.data&&event.notification.data.url)||'./#notifications';
  event.waitUntil(clients.matchAll({type:'window',includeControlled:true}).then(list=>{
    for(const c of list){ if('focus' in c) return c.focus().then(cl=>cl.navigate(url)); }
    return clients.openWindow(url);
  }));
});
self.addEventListener('pushsubscriptionchange',event=>{
  // Subscription rotated: notify open clients to resubscribe; server rows for old endpoint are cleaned on next send failure.
  event.waitUntil(clients.matchAll({type:'window'}).then(list=>list.forEach(c=>c.postMessage({type:'push-subscription-changed'}))));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==location.origin)return;
  // v32: cache-first for versioned static assets (their URLs carry ?v=ethiogram-v32, so a new
  // release is a new cache key); network-first with cache fallback for navigations/shell.
  if(url.pathname.endsWith('/app.js')||url.pathname.endsWith('/app-v45.js')||url.pathname.endsWith('/app-v46.js')||url.pathname.endsWith('/app-v48.js')||url.pathname.endsWith('/app-v49.js')||url.pathname.endsWith('/app-v50.js')||url.pathname.endsWith('/app-v51.js')||url.pathname.endsWith('/app-v52.js')||url.pathname.endsWith('/app-v53.js')||url.pathname.endsWith('/app-v55.js')||url.pathname.endsWith('/app-v58.js')||url.pathname.endsWith('/app-v61.js')||url.pathname.endsWith('/app-v66.js')||url.pathname.endsWith('/app-v67.js')||url.pathname.endsWith('/app-v70.js')||url.pathname.endsWith('/app-v72.js')||url.pathname.endsWith('/app-v75.js')||url.pathname.endsWith('/app-v76.js')||url.pathname.endsWith('/app-v77.js')||url.pathname.endsWith('/app-v78.js')||url.pathname.endsWith('/styles.css')||url.pathname.endsWith('/config.js')||url.pathname.endsWith('/icon.svg')||url.pathname.endsWith('/icon-192.png')||url.pathname.endsWith('/icon-512.png')||url.pathname.endsWith('/apple-touch-icon.png')||url.pathname.endsWith('/loader-logo.png')||url.pathname.endsWith('/manifest.webmanifest')){
    event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
      return response;
    })));
    return;
  }
  if(request.mode==='navigate'||SHELL.has(url.pathname)){
    event.respondWith(fetch(request,{cache:'no-store'}).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
      return response;
    }).catch(()=>caches.match(request).then(cached=>cached||caches.match('./index.html'))));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return response;
  }).catch(()=>caches.match('./index.html'))));
});
