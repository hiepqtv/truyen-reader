/* Native thumbnail fallback for image CDNs that reject file:// WebKit requests. */
(()=>{'use strict';
const bridge=window.webkit?.messageHandlers?.hbookCovers,cache=new Map(),pending=new Map(),queue=[],failed=new Map();
let serial=0,running=0;
function safe(value){return typeof value==='string'&&value.length<160000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value);}
function get(url,source){
 if(cache.has(url))return Promise.resolve(cache.get(url));
 if((failed.get(url)||0)>Date.now())return Promise.resolve('');
 if(!bridge)return Promise.resolve('');
 if(pending.has(url))return pending.get(url).promise;
 let resolve;const promise=new Promise(r=>resolve=r),entry={url,source,promise,resolve,id:'cover-'+(++serial)};
 pending.set(url,entry);queue.push(entry);pump();return promise;
}
function pump(){while(running<3&&queue.length){const p=queue.shift();running++;
 p.timer=setTimeout(()=>finish(p,'','Hết thời gian tải ảnh bìa.'),30000);
 try{bridge.postMessage({action:'image',requestId:p.id,url:p.url,source:p.source||''});}catch{finish(p,'','Không kết nối được bộ tải ảnh.');}
}}
function finish(p,data,error){
 if(!pending.has(p.url))return;
 clearTimeout(p.timer);pending.delete(p.url);running--;
 if(safe(data)){cache.set(p.url,data);while(cache.size>100)cache.delete(cache.keys().next().value);}
 if(!safe(data)){failed.set(p.url,Date.now()+120000);while(failed.size>200)failed.delete(failed.keys().next().value);}
 p.resolve(safe(data)?data:'');pump();
}
function receive(encoded){let p;try{p=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return;}
 const item=[...pending.values()].find(x=>x.id===p.requestId);if(item)finish(item,p.data,p.error);
}
function attach(image,book){
 let fallback=false;
 image.onerror=()=>{
   if(fallback){image.remove();return;}fallback=true;
   image.removeAttribute('src');image.style.visibility='hidden';
   get(book.coverUrl,book.coverSource).then(data=>{
     if(data){image.src=data;image.style.visibility='';}
     else{image.parentElement?.setAttribute('title','Nguồn chưa trả ảnh bìa tải được.');image.remove();}
   });
 };
}
window.HbookCovers={get,receive,attach,cached:url=>cache.get(url)||''};
})();
