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
     await api.storage.local.remove('pendingChapter');
     window.postMessage({type:'TR_EXTENSION_CHAPTER',payload:packet},location.origin);
   }
  }catch(e){console.warn('Reader bridge:',e)}finally{delivering=false}
 }
 window.addEventListener('message',event=>{if(event.source===window&&event.origin===location.origin&&event.data?.type==='TR_READER_READY')deliver()});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',deliver,{once:true});else setTimeout(deliver,150);
})();
