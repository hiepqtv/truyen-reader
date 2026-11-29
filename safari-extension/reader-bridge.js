/* Bridge from extension storage into Truyện Reader's own origin. No large URL or clipboard. */
(()=>{
 'use strict';
 const api=typeof browser!=='undefined'?browser:chrome;
 let delivering=false;
 async function deliver(){
  if(delivering)return;delivering=true;
  try{
   const value=await api.storage.local.get('pendingChapter');
   const packet=value.pendingChapter;
   if(packet&&typeof packet.body==='string'&&packet.body.length>=100){
     window.postMessage({type:'TR_EXTENSION_CHAPTER',payload:packet},location.origin);
   }
  }catch(e){console.warn('Reader bridge:',e)}finally{delivering=false}
 }
 window.addEventListener('message',async event=>{if(event.source!==window||event.origin!==location.origin)return;if(event.data?.type==='TR_READER_READY')deliver();if(event.data?.type==='TR_READER_IMPORTED'){const item=await api.storage.local.get('pendingChapter');if(item.pendingChapter?.url===event.data.url)await api.storage.local.remove('pendingChapter')}});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',deliver,{once:true});else setTimeout(deliver,150);
})();
