/* Truyện Reader Safari extension: only reads text visible in the user's opened tab. */
(()=>{
  'use strict';
  if(!/^\/truyen\//.test(location.pathname))return;
  const api=typeof browser!=='undefined'?browser:chrome;
  const READER='https://hiepqtv.github.io/truyen-reader/';
  const SITE=/^(www\.)?webtruyendich\.com$/;
  const SELECTORS=['.chapter-content','#chapter-content','[class*="chapterContent"]','.reading-content','.novel-content','.prose','article','main'];
  let lastFingerprint='',busy=false,autoOpen=false,observer,debounce;
  let panel,action,status,autoBox;

  function nextLink(){
    const links=[...document.querySelectorAll('a[href]')];
    const candidates=links.filter(a=>/chương\s*(tiếp|sau)|next\s*chapter|chương\s*\d+\s*→/i.test(a.textContent||'')||a.rel==='next');
    for(const a of candidates){
      try{const u=new URL(a.href);if(u.protocol==='https:'&&SITE.test(u.hostname)&&u.pathname.startsWith('/truyen/')&&u.href!==location.href)return u.href}catch{}
    }
    return null;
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
    return {url:location.href,title:document.title.slice(0,180),chapter:chapter.trim().slice(0,180),body:best,nextUrl:nextLink()};
  }
  function label(text){if(status)status.textContent=text}
  async function sendChapter(openReader){
    if(busy)return;busy=true;
    try{
      const packet=extract();
      if(!packet){label('Chưa tìm thấy bản dịch. Chờ trang tải xong rồi thử lại.');return}
      await api.storage.local.set({pendingChapter:packet});
      label('Đã lấy '+packet.body.length+' ký tự'+(packet.nextUrl?' · có chương tiếp':''));
      if(openReader){observer?.disconnect();location.assign(READER)}
    }catch(e){label('Lỗi lấy chương: '+e.message)}
    finally{busy=false}
  }
  async function initial(){
    try{const s=await api.storage.local.get('autoOpen');autoOpen===true;autoOpen=!!s.autoOpen}catch{}
    panel=document.createElement('div');panel.id='tr-reader-tool';
    panel.style.cssText='position:fixed;z-index:2147483647;right:12px;bottom:16px;background:#151515;color:white;border:1px solid #b99b62;border-radius:12px;padding:10px;max-width:280px;box-shadow:0 3px 15px #0009;font:14px -apple-system,sans-serif';
    action=document.createElement('button');action.textContent='📖 Đọc bằng Truyện Reader';action.type='button';
    action.style.cssText='border:0;border-radius:7px;background:#ad905c;color:#111;padding:9px 12px;font-weight:600;width:100%';
    action.addEventListener('click',()=>sendChapter(true));
    const row=document.createElement('label');row.style.cssText='display:flex;align-items:center;gap:6px;font-size:12px;margin-top:9px;color:#eee';
    autoBox=document.createElement('input');autoBox.type='checkbox';autoBox.checked=autoOpen;row.append(autoBox,document.createTextNode('Tự lấy chương khi mở trang'));
    autoBox.addEventListener('change',async()=>{autoOpen=autoBox.checked;await api.storage.local.set({autoOpen});if(autoOpen)inspect()});
    status=document.createElement('div');status.style.cssText='font-size:11px;color:#c0c0c0;margin-top:7px;line-height:1.4';status.textContent='Chỉ lấy nội dung đã hiển thị sau khi xác minh.';
    panel.append(action,row,status);document.body.append(panel);
    observer=new MutationObserver(()=>{clearTimeout(debounce);debounce=setTimeout(inspect,900)});
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    inspect();
  }
  function inspect(){
    const p=extract();if(!p)return;
    const fingerprint=p.url+'|'+p.body.length+'|'+p.body.slice(-100);
    if(lastFingerprint===fingerprint)return;lastFingerprint=fingerprint;
    label('Đã tìm thấy chương: '+p.body.length+' ký tự');
    if(autoOpen)sendChapter(true);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initial,{once:true});else initial();
})();
