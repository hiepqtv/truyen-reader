/* Truyện Reader Safari extension: only reads text visible in the user's opened tab. */
(()=>{
  'use strict';
  if(!/^\/truyen\//.test(location.pathname))return;
  const api=typeof browser!=='undefined'?browser:chrome;
  const READER='https://hiepqtv.github.io/truyen-reader/';
  const SITE=/^(www\.)?webtruyendich\.com$/;
  const SELECTORS=['.chapter-content','#chapter-content','[class*="chapterContent"]','.reading-content','.novel-content','.prose','article','main'];
  let lastFingerprint='',busy=false,autoOpen=false,observer,debounce;
  let panel,action,status,autoBox,readyPacket=null;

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
  async function prepareChapter(packet){
    if(!packet)return false;
    try{
      // Save in both places: Safari storage for fallback and native App Group
      // so the full-screen iOS container can import the chapter.
      await enrichCover(packet);
      await api.storage.local.set({pendingChapter:packet});
      let nativeOK=false;
      try {
        const response=await api.runtime.sendMessage({type:'STORE_NATIVE',packet});
        nativeOK=response?.ok===true;
      } catch(e) { console.warn('Native bridge unavailable',e); }
      readyPacket=packet;
      const direct=nativeChapterLink(packet);
      action.href=direct||(nativeOK?'truyenreader://open':READER);
      action.style.opacity='1';
      label((direct?'Đã sẵn sàng để bấm Đọc: ':nativeOK?'Đã chuẩn bị qua App Group: ':'Đã lưu, có thể mở Safari: ')+packet.body.length+' ký tự.');
      return true;
    }catch(e){
      readyPacket=null;
      label('Không thể lưu chương: '+e.message);
      return false;
    }
  }
  async function sendChapter(openReader){
    if(busy)return;busy=true;
    try{
      const packet=extract();
      if(!packet){label('Chưa tìm thấy bản dịch. Chờ trang tải xong rồi thử lại.');return}
      const saved=await prepareChapter(packet);
      if(saved&&openReader){
        // Automatic navigation may be denied by Safari; manual anchor remains available.
        location.href=action.href;
      }
    }catch(e){label('Lỗi lấy chương: '+e.message)}
    finally{busy=false}
  }
  function syncAutoUI(){
    // Auto only captures a chapter in the background. Opening a different
    // iOS app always requires the reader to tap once deliberately.
    if(action)action.style.display='block';
    if(autoBox)autoBox.checked=autoOpen;
  }
  async function initial(){
    try{const s=await api.storage.local.get('autoOpen');autoOpen=!!s.autoOpen}catch{}
    panel=document.createElement('div');panel.id='tr-reader-tool';
    panel.style.cssText='position:fixed;z-index:2147483647;right:12px;bottom:16px;background:#151515;color:white;border:1px solid #b99b62;border-radius:12px;padding:10px;max-width:280px;box-shadow:0 3px 15px #0009;font:14px -apple-system,sans-serif';
    action=document.createElement('a');action.textContent='📖 Đọc bằng Truyện Reader';action.href=READER;
    action.style.cssText='display:block;text-align:center;text-decoration:none;border:0;border-radius:7px;background:#ad905c;color:#111;padding:9px 12px;font-weight:600;box-sizing:border-box;width:100%';
    action.addEventListener('click',event=>{
      if(readyPacket?.url===location.href)return; // native anchor navigation: reliable on iPhone
      event.preventDefault();
      sendChapter(true);
    });
    const row=document.createElement('label');row.style.cssText='display:flex;align-items:center;gap:6px;font-size:12px;margin-top:9px;color:#eee';
    autoBox=document.createElement('input');autoBox.type='checkbox';autoBox.checked=autoOpen;row.append(autoBox,document.createTextNode('Tự chuẩn bị chương (không tự mở app)'));
    autoBox.addEventListener('change',async()=>{autoOpen=autoBox.checked;syncAutoUI();await api.storage.local.set({autoOpen});if(autoOpen){lastFingerprint='';inspect()}});
    status=document.createElement('div');status.style.cssText='font-size:11px;color:#c0c0c0;margin-top:7px;line-height:1.4';status.textContent='Chỉ lấy nội dung đã hiển thị sau khi xác minh.';
    panel.append(action,row,status);document.body.append(panel);syncAutoUI();
    observer=new MutationObserver(()=>{clearTimeout(debounce);debounce=setTimeout(inspect,900)});
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    inspect();
  }
  function inspect(){
    const p=extract();if(!p)return;
    const fingerprint=p.url+'|'+p.body.length+'|'+p.body.slice(-100);
    if(lastFingerprint===fingerprint)return;lastFingerprint=fingerprint;
    label('Đã tìm thấy chương: '+p.body.length+' ký tự');
    // Never deep-link from page load or MutationObserver: prevents surprise iOS prompts.
    prepareChapter(p);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initial,{once:true});else initial();
})();
