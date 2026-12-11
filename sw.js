/* Service worker · ALPINA · TOMA DE INVENTARIO
   El nombre del cache lleva el sello de compilacion: cada build nuevo invalida
   el anterior y la app se actualiza sola en el celular.                        */
var V = "2026.12.11.1200";
var C = "alpina-inventario-" + V;
var CS = "alpina-compartido";   /* bandeja de archivos recibidos con «Compartir» (WhatsApp, Meet, Drive…): NO se borra al actualizar */
var COCR = "alpina-ocr-t511-bin";  /* lector de texto (carpeta ocr/, ~4 MB): se baja UNA vez, solo si se usa el proceso 6, y sobrevive a las actualizaciones */
var ASSETS = ["./","./index.html","./manifest.webmanifest","./icon-192.png",
              "./icon-512.png","./icon-maskable.png","./apple-touch-icon.png"];

self.addEventListener("install", function(e){
  e.waitUntil(
    caches.open(C).then(function(c){ return c.addAll(ASSETS.map(function(u){ return new Request(u,{cache:"reload"}); })); })   /* «reload»: nunca guarda una copia vieja que tenga el navegador */
      .then(function(){ return self.skipWaiting(); })
      .catch(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(ks){
      return Promise.all(ks.map(function(k){ return (k===C || k===CS || k===COCR) ? null : caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("message", function(e){
  if(e.data==="skipWaiting") self.skipWaiting();
});

self.addEventListener("fetch", function(e){
  var req = e.request;

  /* «Compartir» desde otra app (Android): el Excel llega por POST a ./share-target.
     Se guarda en la bandeja y se abre la app, que lo carga en el proceso 7.        */
  if(req.method === "POST" && /\/share-target\/?$/.test(new URL(req.url).pathname)){
    e.respondWith((async function(){
      try{
        var fd = await req.formData();
        /* Mensaje de WhatsApp compartido como TEXTO (sirve con WhatsApp duplicada): trae el enlace #r=… */
        var txt = ["texto","enlace","titulo"].map(function(k){ var v=fd.get(k); return typeof v==="string" ? v : ""; }).join(" ");
        var m = txt.match(/[#&?]r=([A-Za-z0-9_-]+)/);
        if(m) return Response.redirect(new URL("./index.html#r="+m[1], self.registration.scope).href, 303);
        var fs = fd.getAll("archivo").filter(function(f){ return f && typeof f !== "string"; });
        /* La remisión pegada/compartida como TEXTO plano (JSON cifrado): se guarda como archivo para que la app la reconozca por contenido */
        var b64 = txt.trim();
        if(!fs.length && (/opsflow-remision/.test(txt) || (b64.length>200 && /^[A-Za-z0-9_-]+$/.test(b64)))){
          fs = [ new File([txt], "remision.opsflow", {type:"text/plain"}) ];
        }
        if(fs.length){
          await caches.delete(CS);
          var c = await caches.open(CS);
          for(var i=0;i<fs.length;i++){
            await c.put(new URL("compartido/"+i, self.registration.scope).href,
              new Response(fs[i], { headers: {
                "Content-Type": fs[i].type || "application/octet-stream",
                "X-Nombre": encodeURIComponent(fs[i].name || "archivo") } }));
          }
        }
      }catch(err){}
      return Response.redirect(new URL("./index.html?compartido=1", self.registration.scope).href, 303);
    })());
    return;
  }

  if(req.method !== "GET") return;
  /* preparador.html (herramienta del PC) es otra pagina: se sirve tal cual, red primero y copia propia; NO se mezcla con index.html */
  if(/\/preparador\.html$/.test(new URL(req.url).pathname)){
    e.respondWith(
      fetch(req,{cache:"no-cache"}).then(function(res){
        if(res && res.status===200){ var cp=res.clone(); caches.open(C).then(function(c){ c.put("./preparador.html", cp); }); }
        return res;
      }).catch(function(){ return caches.match("./preparador.html").then(function(hit){ return hit || Response.error(); }); })
    );
    return;
  }
  var esPagina = req.mode==="navigate" || /\/(index\.html)?(\?.*)?$/.test(new URL(req.url).pathname);

  if(esPagina){
    /* La pagina siempre se pide primero a la red: asi el usuario ve la version nueva
       apenas se publica, y si no hay señal cae al cache. «no-cache» = el navegador pregunta
       al servidor si cambió (GitHub Pages guarda copias 10 min: sin esto, una versión recién
       subida podía tardar ese tiempo en verse); si no cambió, responde sin bajar todo otra vez. */
    e.respondWith(
      fetch(req,{cache:"no-cache"}).then(function(res){
        var copy=res.clone();
        caches.open(C).then(function(c){ c.put("./index.html", copy); });
        return res;
      }).catch(function(){
        return caches.match("./index.html").then(function(hit){ return hit || caches.match(req); });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(res){
        if(res && res.status===200 && res.type==="basic"){
          var copy=res.clone();
          caches.open(/\/ocr\//.test(new URL(req.url).pathname) ? COCR : C).then(function(c){ c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
