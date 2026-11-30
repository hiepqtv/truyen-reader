/* Truyện Reader Safari extension: only reads text visible in the user's opened tab. */
(()=>{
  'use strict';
  if(!/^\/truyen\//.test(location.pathname))return;
  const api=typeof browser!=='undefined'?browser:chrome;
  const READER='https://hiepqtv.github.io/truyen-reader/';
  const SITE=/^(www\.)?webtruyendich\.com$/;
  const SELECTORS=['.chapter-content','#chapter-content','[class*="chapterContent"]','.reading-content','.novel-content','.prose','article','main'];
  let lastFingerprint='',busy=false,observer,debounce,prepareGeneration=0,queued=false;
  let panel,action,status,readyPacket=null,dismissedFingerprint='',preparedFingerprint='';

  function nextLink(){
    const links=[...document.querySelectorAll('a[href]')];
    const candidates=links.filter(a=>/chương\s*(tiếp|sau)|next\s*chapter|chương\s*\d+\s*→/i.test(a.textContent||'')||a.rel==='next');
    for(const a of candidates){
      try{const u=new URL(a.href);if(u.protocol==='https:'&&SITE.test(u.hostname)&&u.pathname.startsWith('/truyen/')&&u.href!==location.href)return u.href}catch{}
    }
    return null;
  }
  function previousLink(){
    const links=[...document.querySelectorAll('a[href]')];
    const candidates=links.filter(a=>/chương\s*(trước|trở về)|previous\s*chapter|prev\s*chapter/i.test(a.textContent||'')||a.rel==='prev');
    for(const a of candidates){
      try{
        const u=new URL(a.href);
        if(u.protocol==='https:'&&SITE.test(u.hostname)&&u.pathname.startsWith('/truyen/')&&u.href!==location.href)return u.href;
      }catch{}
    }
    return null;
  }
  function coverFromPage(doc,base){
    // Prefer explicit book-cover elements. OG image alone may be the site's logo.
    const selectors=['.book-cover img','.novel-cover img','.story-cover img',
      '[class*="book-cover"] img','[class*="novel-cover"] img',
      'img[alt*="bìa"]','img[alt*="Bìa"]'];
    for(const selector of selectors){
      const img=doc.querySelector(selector);
      const raw=img?.getAttribute('data-src')||img?.getAttribute('src');
      if(!raw)continue;
      try{
        const url=new URL(raw,base);
        if(url.protocol==='https:'&&url.href.length<2048)return url.href;
      }catch{}
    }
    const meta=doc.querySelector('meta[property="og:image"],meta[name="twitter:image"]');
    if(meta){
      try{
        const url=new URL(meta.content,base);
        if(url.protocol==='https:'&&url.href.length<2048&&
           /cover|book|novel|truyen|bia|poster/i.test(url.pathname)&&
           !/logo|default|placeholder|avatar/i.test(url.pathname))return url.href;
      }catch{}
    }
    return null;
  }
  async function enrichCover(packet){
    if(!packet||packet.coverUrl)return packet;
    // The book landing page is same-origin and may expose its real cover.
    // Never block reading if it is protected or missing.
    try{
      const path=new URL(packet.url).pathname;
      const slug=path.split('/')[2];
      if(!slug)return packet;
      const detailUrl=new URL('/truyen/'+slug,location.origin);
      const response=await fetch(detailUrl.href,{credentials:'same-origin',signal:AbortSignal.timeout(3500)});
      if(!response.ok)return packet;
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      packet.coverUrl=coverFromPage(doc,detailUrl.href)||null;
    }catch{}
    return packet;
  }
  function extract(){
    const heading=document.querySelector('h1')?.innerText?.trim()||document.title;
    if(!/chương\s*\d+/i.test(heading+' '+location.pathname))return null;
    let best='',bestScore=0;
    for(const selector of SELECTORS){
      for(const el of document.querySelectorAll(selector)){
        const copy=el.cloneNode(true);
        copy.querySelectorAll('nav,header,footer,aside,script,style,button,form,.comments,[class*="advert"],[id*="advert"]').forEach(n=>n.remove());
        const paras=[...copy.querySelectorAll('p')].map(n=>n.textContent.trim()).filter(s=>s.length>25);
        const body=paras.length>=3?paras.join('\n\n'):(copy.textContent||'').trim();
        const score=body.length-(body.match(/Đăng nhập|Danh sách chương|Bình luận|Trang chủ/g)||[]).length*350;
        if(score>bestScore&&body.length<200000){best=body;bestScore=score}
      }
    }
    if(best.length<450)return null;
    const chapter=(heading.match(/Chương\s*\d+[^\n|–-]*/i)||[])[0]||heading;
    return {url:location.href,title:document.title.slice(0,180),chapter:chapter.trim().slice(0,180),body:best,nextUrl:nextLink(),prevUrl:previousLink(),coverUrl:coverFromPage(document,location.href)};
  }
  function label(text){if(status)status.textContent=text}
  function hidePopup(){if(panel){panel.hidden=true;panel.style.display='none'}}
  function showPopup(){
    if(!panel||!readyPacket||dismissedFingerprint===preparedFingerprint)return;
    panel.hidden=false;panel.style.display='block';
    label('Chương đã sẵn sàng · '+readyPacket.body.length+' ký tự');
  }
  function nativeChapterLink(packet){
    // iOS custom URL scheme provides a fallback when ESign's App Group
    // provisioning does not permit shared storage. Keep URLs bounded.
    try{
      const bytes=new TextEncoder().encode(JSON.stringify(packet));
      if(bytes.length>24000)return null;
      let binary='';
      for(let i=0;i<bytes.length;i+=8192)
        binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      const encoded=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      return 'truyenreader://import?data='+encoded;
    }catch{return null}
  }
  async function prepareChapter(original,fingerprint){
    if(!original||busy)return;
    busy=true;
    const generation=++prepareGeneration;
    try{
      // Work only on a copy. Website DOM and original Vietnamese translation stay untouched.
      const rawSettings=await api.storage.local.get('pronounSettings');
      const prepared={...original,body:TruyenPronouns.apply(original.body,rawSettings.pronounSettings)};
      await enrichCover(prepared);
      if(generation!==prepareGeneration||location.href!==original.url)return;
      await api.storage.local.set({pendingChapter:prepared});
      let nativeOK=false;
      try{
        const response=await api.runtime.sendMessage({type:'STORE_NATIVE',packet:prepared});
        nativeOK=response?.ok===true;
      }catch(e){console.warn('Native bridge unavailable',e)}
      if(generation!==prepareGeneration||location.href!==original.url)return;
      readyPacket=prepared;
      preparedFingerprint=fingerprint;
      // Only after a complete chapter was captured; never close a tab
      // before its contents are available to the Reader.
      try { await api.runtime.sendMessage({type:'KEEP_LATEST_TAB',url:original.url}); }
      catch(e) { console.warn('Safari tab cleanup unavailable',e); }
      const direct=nativeChapterLink(prepared);
      action.href=direct||(nativeOK?'truyenreader://open':READER);
      showPopup();
    }catch(e){
      if(generation===prepareGeneration){readyPacket=null;label('Không thể chuẩn bị chương: '+e.message);showErrorPopup()}
    }finally{busy=false;if(queued){queued=false;clearTimeout(debounce);debounce=setTimeout(inspect,300)}}
  }
  function showErrorPopup(){if(panel&&dismissedFingerprint!==lastFingerprint){panel.hidden=false;panel.style.display='block'}}
  function inspect(){
    const p=extract();
    if(!p){if(readyPacket&&readyPacket.url!==location.href){readyPacket=null;hidePopup()}return}
    const fingerprint=p.url+'|'+p.body.length+'|'+p.body.slice(-100);
    if(lastFingerprint===fingerprint)return;
    // Do not modify the fingerprint until preparation is free to start.
    if(busy){queued=true;return}
    lastFingerprint=fingerprint;
    readyPacket=null;hidePopup();
    prepareChapter(p,fingerprint);
  }
  async function initial(){
    panel=document.createElement('div');
    panel.id='tr-reader-ready';
    panel.hidden=true;
    panel.style.cssText='display:none;'+'position:fixed;z-index:2147483647;right:12px;bottom:18px;width:min(280px,calc(100vw - 24px));background:#191919;color:#fff;border:1px solid #b99b62;border-radius:13px;padding:11px;box-shadow:0 5px 22px #000a;font:13px -apple-system,sans-serif';
    const top=document.createElement('div');
    top.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px';
    const title=document.createElement('span');title.textContent='📖 Truyện Reader';title.style.fontWeight='600';
    const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px';
    const config=document.createElement('button');config.type='button';config.textContent='⚙';config.title='Đại từ nhân xưng';config.setAttribute('aria-label','Cài đặt đại từ nhân xưng');
    const close=document.createElement('button');close.type='button';close.textContent='×';close.title='Đóng popup';close.setAttribute('aria-label','Đóng popup');
    for(const btn of [config,close])btn.style.cssText='color:#ddd;background:transparent;border:0;font-size:21px;padding:0 4px;line-height:25px';
    config.addEventListener('click',async()=>{
      // On Safari iOS the extension's toolbar action also opens this settings page.
      try{await api.runtime.openOptionsPage()}catch{
        try{window.open(api.runtime.getURL('settings.html'),'_blank')}catch{}
      }
    });
    close.addEventListener('click',()=>{dismissedFingerprint=preparedFingerprint||lastFingerprint;hidePopup()});
    actions.append(config,close);top.append(title,actions);
    action=document.createElement('a');action.textContent='Mở để đọc';action.href=READER;
    action.style.cssText='display:block;text-align:center;text-decoration:none;border-radius:9px;background:#b99b62;color:#151515;padding:11px 10px;font-size:16px;font-weight:700';
    // Safari must receive a user-initiated anchor navigation to open iOS app.
    // Never navigate from timers, observers, mutation events or page load.
    action.addEventListener('click',e=>{if(!readyPacket){e.preventDefault();return}hidePopup()});
    status=document.createElement('div');status.style.cssText='color:#b7b7b7;font-size:11px;margin-top:6px;line-height:1.35';
    panel.append(top,action,status);document.body.append(panel);
    observer=new MutationObserver(()=>{clearTimeout(debounce);debounce=setTimeout(inspect,850)});
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    api.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes.pronounSettings){lastFingerprint='';inspect()}});
    inspect();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initial,{once:true});else initial();
})();
