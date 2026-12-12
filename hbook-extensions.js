/* Hbook VBook-compatible extension packages. No extension executes in the reader's main page. */
(()=>{'use strict';
const KEY='hbook-extensions-v1',LIMIT=2_000_000,MAX_STORE=3_000_000;
const requests=new Map(),cooldowns=new Map();
let store={plugins:[],repos:[],selected:''};
try{const raw=window.__hbookNativeState?.[KEY]??localStorage.getItem(KEY);const old=JSON.parse(raw||'null');if(old&&Array.isArray(old.plugins)&&Array.isArray(old.repos))store=old;}catch{}
const bridge=()=>window.webkit?.messageHandlers?.hbookExtension;
const decode=s=>Uint8Array.from(atob(s||''),c=>c.charCodeAt(0));
const utf8=s=>new TextDecoder().decode(decode(s));
const err=e=>String(e?.message||e);
function publicURL(value,base){
  if(typeof value!=='string'||!value.trim())return '';
  try{
    const u=new URL(String(value),base),h=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||! /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(h)||/\.(?:localhost|local|lan|home|internal|onion)$/i.test(h))return '';
    u.hash='';return u.href;
  }catch{return '';}
}
const hostKey=u=>new URL(u).hostname.toLowerCase().replace(/^(www|m)\./,'');
function scoped(p,value,base=p.source){
  const u=publicURL(value,base);return u&&hostKey(u)===hostKey(p.source)?u:'';
}
// C2 v5 is a published, unencrypted VBook package. It uses a separate HTTPS
// backend. Never grant an extra network origin merely because a script requests it.
const C2_PROXY='https://gofq.52dns.cc';
function declaredExtraOrigins(p){
  if(!p||p.name!=='[Fanqie] Cà Chua C2'||p.author!=='kychi'||String(p.version)!=='5')return [];
  if(publicURL(p.source)!=='https://fanqienovel.com/')return [];
  if(!/\bBASE_URL\s*=\s*['"]https:\/\/gofq\.52dns\.cc\/?['"]/.test(p.files?.['config.js']||''))return [];
  return [C2_PROXY];
}
function approvedExtraOrigins(p){
  return declaredExtraOrigins(p).filter(origin=>Array.isArray(p.approvedOrigins)&&p.approvedOrigins.includes(origin));
}
function permissionNotice(p){
  const extra=declaredExtraOrigins(p);
  return extra.length?'\nExtension sử dụng máy chủ bên thứ ba '+extra.join(', ')+'. Từ khóa tìm kiếm và ID truyện/chương sẽ gửi tới máy chủ này. Chỉ cài nếu anh đồng ý.':'';
}
function requestURL(p,value,base=p.source){
  const normal=scoped(p,value,base);
  if(normal)return normal;
  const u=publicURL(value,base);
  return u&&approvedExtraOrigins(p).includes(new URL(u).origin)?u:'';
}
function chapterURL(p,c){
  const raw=c?.url||c?.link;
  if(typeof raw!=='string'||!raw.trim())return '';
  if(!c.host)return requestURL(p,raw);
  const base=requestURL(p,c.host);
  if(base)return requestURL(p,raw,base);
  // A relative chapter ID must not silently be resolved against a different site.
  return /^https:\/\//i.test(raw)?requestURL(p,raw):'';
}
function changed(){
  const value=JSON.stringify(store);
  if(value.length>MAX_STORE)throw Error('Kho extension đã vượt giới hạn lưu trữ.');
  try{localStorage.setItem(KEY,value);}catch{}
  window.webkit?.messageHandlers?.vibookStorage?.postMessage({key:KEY,value});
  window.dispatchEvent(new Event('hbook-extensions-changed'));
}
function replaceStore(next){
  if(JSON.stringify(next).length>MAX_STORE)throw Error('Kho extension đã vượt giới hạn lưu trữ.');
  store=next;changed();
}
function receive(encoded){
  let d;try{d=JSON.parse(utf8(encoded));}catch{return;}
  if(d.action==='picked'){window.dispatchEvent(new CustomEvent('hbook-extension-picked',{detail:d}));return;}
  const pending=requests.get(d.requestId);if(!pending)return;
  clearTimeout(pending.timer);requests.delete(d.requestId);
  if(d.error)pending.reject(Error(d.error));else pending.resolve(d);
}
function nativeRequest(packet){
  const target=bridge();
  if(!target)return Promise.reject(Error('Cần bản Hbook IPA hỗ trợ extension.'));
  const requestId='ext-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{requests.delete(requestId);reject(Error('Hết thời gian tải dữ liệu.'));},32000);
    requests.set(requestId,{resolve,reject,timer});
    try{target.postMessage({...packet,action:'fetch',requestId});}catch(e){clearTimeout(timer);requests.delete(requestId);reject(e);}
  });
}
async function download(url){
  const u=publicURL(url);if(!u)throw Error('Kho phải dùng liên kết HTTPS công khai.');
  const r=await nativeRequest({url:u,method:'GET',headers:{},body:''});
  if(r.status!==200)throw Error('Kho không trả dữ liệu (HTTP '+r.status+').');
  return decode(r.data);
}
function pick(){const b=bridge();if(!b)throw Error('Bộ chọn extension chưa được tích hợp.');b.postMessage({action:'pick'});}
function validScriptName(n){return typeof n==='string'&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.js$/.test(n)&&!n.split('/').some(x=>x==='..'||x==='.');}
const protectedMessage='Extension này được mã hóa cho VBook, Hbook chưa hỗ trợ. Hãy dùng bản mã nguồn được tác giả cho phép hoặc nguồn khác.';
function hasEncryptionFlag(flag){
  if(flag==null||flag===false||flag===0)return false;
  if(typeof flag==='string'&&['','0','false','none','no','off'].includes(flag.trim().toLowerCase()))return false;
  return true;
}
function opaqueScript(value){
  // Older Hbook imports dropped metadata.encrypt. Identify opaque payloads
  // without trying to decode, unlock or execute them.
  const code=String(value??'').replace(/^\uFEFF/,'').trim();
  return code.length>=128&&/^[A-Za-z0-9_$+/=-]+$/.test(code);
}
function compatibilityIssue(p){
  if(!p)return '';
  if(hasEncryptionFlag(p.encrypt)||hasEncryptionFlag(p.metadata?.encrypt))return protectedMessage;
  if(Object.values(p.script||{}).some(file=>opaqueScript(p.files?.[String(file).replace(/^src\//,'')])))return protectedMessage;
  return '';
}
async function parsePackage(bytes){
  if(!bytes?.length||bytes.length>LIMIT)throw Error('Tệp extension không hợp lệ hoặc quá 2 MB.');
  if(typeof JSZip==='undefined')throw Error('Thiếu thư viện đọc extension.');
  const zip=await JSZip.loadAsync(bytes);
  const entries=Object.values(zip.files).filter(f=>!f.dir);
  if(entries.length>100)throw Error('Extension có quá nhiều tệp.');
  if(entries.some(f=>f.unsafeOriginalName&&f.unsafeOriginalName!==f.name))throw Error('Tên tệp trong extension không an toàn.');
  const meta=zip.file('plugin.json');
  if(!meta||Number(meta._data?.uncompressedSize??Infinity)>32000)throw Error('Extension thiếu plugin.json hợp lệ.');
  const cfg=JSON.parse(await meta.async('text')),m=cfg.metadata||{},scripts=cfg.script||{};
  if(hasEncryptionFlag(m.encrypt))throw Error(protectedMessage);
  const name=String(m.name||'').trim().slice(0,100),source=publicURL(m.source);
  const type=String(m.type||'');
  if(!name||!source||!['chinese_novel','novel'].includes(type))throw Error('Chỉ hỗ trợ extension truyện chữ có nguồn HTTPS.');
  const files=Object.create(null);
  let size=0;
  for(const f of entries){
    if(!f.name.startsWith('src/'))continue;
    const n=f.name.slice(4);
    if(!validScriptName(n))continue;
    const count=Number(f._data?.uncompressedSize??Infinity);
    if(count>300000||size+count>1_000_000)throw Error('Mã nguồn extension quá lớn.');
    const code=await f.async('text');size+=count;
    if(code.length>300000)throw Error('Script quá lớn.');
    files[n]=code;
  }
  const script=Object.create(null);
  for(const [k,v] of Object.entries(scripts)){
    if(!/^[a-z][a-z0-9_]{0,30}$/i.test(k)||typeof v!=='string')continue;
    const n=v.replace(/^src\//,'');if(validScriptName(n)&&Object.prototype.hasOwnProperty.call(files,n))script[k]=n;
  }
  if(!script.detail||!script.toc||!script.chap)throw Error('Extension phải có detail, toc và chap.');
  const issue=compatibilityIssue({script,files});if(issue)throw Error(issue);
  const iconFile=zip.file('icon.png');let icon='';
  if(iconFile&&Number(iconFile._data?.uncompressedSize??Infinity)<=80000){
    const a=await iconFile.async('uint8array');
    if(a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71)icon='data:image/png;base64,'+await iconFile.async('base64');
  }
  return {id:source+'|'+name,name,source,author:String(m.author||'').slice(0,100),version:String(m.version??'1').slice(0,30),locale:String(m.locale||''),description:String(m.description||'').slice(0,1200),regexp:String(m.regexp||'').slice(0,1000),icon,script,files,pinned:false,packageURL:'',repo:''};
}
function install(p,entry=null,repo=''){
  if(entry){
    if(hostKey(p.source)!==hostKey(entry.source))throw Error('Extension không khớp nguồn khai báo trong kho.');
    p.packageURL=entry.path;p.repo=repo;
  }
  const existing=store.plugins.find(x=>x.id===p.id);
  if(existing)p.pinned=!!existing.pinned;
  replaceStore({...store,selected:store.selected||p.id,plugins:[...store.plugins.filter(x=>x.id!==p.id),p]});
  return p;
}
async function importBytes(bytes){
  const p=await parsePackage(bytes);
  if(!confirm('Cài extension '+p.name+' ('+new URL(p.source).hostname+')? Chỉ cài mã từ nguồn anh tin cậy.'+permissionNotice(p)))return null;
  p.approvedOrigins=declaredExtraOrigins(p);
  return install(p);
}
function get(id){return store.plugins.find(p=>p.id===id)||null;}
function list(){return store.plugins.slice().sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));}
function selected(){return get(store.selected)||list()[0]||null;}
function select(id){if(!get(id))return;store.selected=id;changed();}
function pin(id){const p=get(id);if(p){p.pinned=!p.pinned;changed();}}
function remove(id){replaceStore({...store,selected:store.selected===id?'':store.selected,plugins:store.plugins.filter(p=>p.id!==id)});}
function repos(){return store.repos.slice();}
async function repository(value){
  const url=publicURL(value);if(!url)throw Error('Liên kết kho không hợp lệ.');
  const bytes=await download(url);
  if(bytes.length>LIMIT)throw Error('Danh sách kho quá lớn.');
  const raw=JSON.parse(new TextDecoder().decode(bytes));
  if(!Array.isArray(raw.data))throw Error('Không nhận diện được danh sách extension VBook.');
  const data=raw.data.slice(0,2500).flatMap(x=>{
    if(!x||!['novel','chinese_novel'].includes(x.type))return [];
    const path=publicURL(x.path,url),source=publicURL(x.source);
    if(!path||!source)return [];
    return [{name:String(x.name||'').slice(0,100),path,source,version:String(x.version??''),description:String(x.description||'').slice(0,200),icon:publicURL(x.icon,url)}];
  });
  return {url,name:String(raw.metadata?.author||new URL(url).hostname).slice(0,100),data};
}
async function addRepo(url){const r=await repository(url);if(!store.repos.some(x=>x.url===r.url))replaceStore({...store,repos:[...store.repos,{url:r.url,name:r.name}]});return r;}
function removeRepo(url){replaceStore({...store,repos:store.repos.filter(r=>r.url!==url)});}
async function installEntry(entry,repo){
  const p=await parsePackage(await download(entry.path));
  if(!confirm('Cài '+p.name+' từ '+new URL(entry.path).hostname+'?'+permissionNotice(p)))return null;
  p.approvedOrigins=declaredExtraOrigins(p);
  return install(p,entry,repo);
}
async function updateAll(onProgress=()=>{}){
  let success=0;const failures=[],catalogs=new Map();
  for(const p of list().filter(x=>x.repo&&x.packageURL)){
    onProgress(p.name);
    try{
      let r=catalogs.get(p.repo);if(!r){r=await repository(p.repo);catalogs.set(p.repo,r);}
      const e=r.data.find(x=>x.path===p.packageURL);
      if(!e||e.version===p.version)continue;
      const fresh=await parsePackage(await download(e.path));
      if(fresh.id!==p.id)throw Error('Thông tin nhận dạng extension thay đổi.');
      const origins=declaredExtraOrigins(fresh);
      if(origins.some(origin=>!approvedExtraOrigins(p).includes(origin)))throw Error('Bản cập nhật yêu cầu quyền mạng mới. Hãy cài lại từ kho để xác nhận.');
      fresh.approvedOrigins=origins;
      install(fresh,e,p.repo);success++;
    }catch(e){failures.push(p.name+': '+err(e));}
  }
  return {success,failures};
}
// The iframe has an opaque origin and a restrictive CSP inherited by its blob worker.
// Only a per-call worker is allowed; the parent accepts messages from that frame only.
function sandboxBootstrap(){
  window.addEventListener('message',function(event){
    if(event.source!==parent||event.data?.kind!=='start')return;
    let worker,url;
    function finish(value){try{parent.postMessage(value,'*');}finally{worker?.terminate();if(url)URL.revokeObjectURL(url);}}
    try{
      url=URL.createObjectURL(new Blob([event.data.code],{type:'text/javascript'}));
      worker=new Worker(url);
      worker.onmessage=e=>finish(e.data);
      worker.onerror=e=>finish({kind:'error',error:'Không khởi động được môi trường extension: '+(e.message||'Worker')});
      worker.postMessage(event.data.packet);
    }catch(e){finish({kind:'error',error:String(e.message||e)});}
  },{once:true});
  parent.postMessage({kind:'ready'},'*');
}
function isolated(packet){
  return new Promise((resolve,reject)=>{
    if(typeof window.HbookExtensionWorkerSource!=='string'){reject(Error('Bản build thiếu môi trường extension.'));return;}
    const frame=document.createElement('iframe');frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
    const csp="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; child-src blob:; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    frame.srcdoc='<!doctype html><meta http-equiv="Content-Security-Policy" content="'+csp+'"><script>('+sandboxBootstrap.toString()+')();<\/script>';
    let sent=false;
    const stop=()=>{clearTimeout(timer);window.removeEventListener('message',onMessage);frame.remove();};
    const onMessage=e=>{
      if(e.source!==frame.contentWindow||!e.data||typeof e.data!=='object')return;
      if(e.data.kind==='ready'&&!sent){sent=true;frame.contentWindow.postMessage({kind:'start',code:window.HbookExtensionWorkerSource,packet},'*');return;}
      if(sent&&['request','result','error'].includes(e.data.kind)){stop();resolve(e.data);}
    };
    const timer=setTimeout(()=>{stop();reject(Error('Extension chạy quá lâu hoặc môi trường không hỗ trợ Worker.'));},8000);
    window.addEventListener('message',onMessage);
    document.body.append(frame);
  });
}
let activeRuns=0;
async function run(p,script,args=[]){
  if(typeof p==='string')p=get(p);
  if(!p)throw Error('Extension chưa được cài đặt.');
  const issue=compatibilityIssue(p);if(issue)throw Error(issue);
  const file=p.script[script]||String(script||'').replace(/^src\//,'');
  if(!validScriptName(file)||!Object.prototype.hasOwnProperty.call(p.files,file))throw Error('Extension không hỗ trợ mục này.');
  if(activeRuns>=4)throw Error('Đang tải nhiều dữ liệu, vui lòng thử lại.');
  activeRuns++;
  try{
    const replies=[],start=Date.now();
    for(let i=0;i<=12;i++){
      if(Date.now()-start>95000)throw Error('Extension hết thời gian tải dữ liệu.');
      const out=await isolated({files:p.files,script:file,args,source:p.source,replies});
      if(out.kind==='error')throw Error(String(out.error||'Extension báo lỗi.'));
      if(out.kind==='result'){
        if(!out.value||JSON.stringify(out.value).length>6_000_000)throw Error('Kết quả không hợp lệ.');
        return out.value;
      }
      if(i===12)throw Error('Extension đã dùng quá nhiều yêu cầu trong một lượt.');
      const req=out.req||{},url=requestURL(p,req.url);
      if(!url||!['GET','POST'].includes(req.method)||typeof out.key!=='string'||out.key.length>80000)throw Error('Extension yêu cầu truy cập ngoài website nguồn.');
      if(!scoped(p,url)&&req.method!=='GET')throw Error('Máy chủ phụ chỉ được phép tải dữ liệu công khai bằng GET.');
      const deadline=cooldowns.get(hostKey(url))||0;
      if(Date.now()<deadline)throw Error('Website đang giới hạn lượt truy cập. Hãy thử lại sau.');
      if(replies.some(r=>r.key===out.key))throw Error('Extension lặp lại yêu cầu không hợp lệ.');
      let response=await nativeRequest({url,method:req.method,headers:req.headers||{},body:String(req.body||'')});
      if(response.status===429||response.status===403||response.status===401){
        if(response.status===429)cooldowns.set(hostKey(url),Math.max(Date.now()+60000,Number(response.retryAt)||0));
        throw Error('Website giới hạn truy cập (HTTP '+response.status+').');
      }
      if(response.status>=300&&response.status<400)throw Error('Website chuyển hướng. Extension này cần cập nhật URL nguồn.');
      replies.push({key:out.key,response});
    }
    throw Error('Extension chưa trả kết quả.');
  }finally{activeRuns--;}
}
// Only sanitized metadata and plain chapter text enter the reader.
function plain(value){
  const template=document.createElement('template');template.innerHTML=String(value??'').slice(0,400000);const doc=template.content;
  doc.querySelectorAll('script,style,iframe,object,svg,form,nav,button').forEach(n=>n.remove());
  doc.querySelectorAll('br').forEach(n=>n.replaceWith('\n'));
  doc.querySelectorAll('p,div,section,article,h1,h2,h3,h4,li').forEach(n=>n.append('\n\n'));
  return (doc.textContent||'').replace(/\u00a0/g,' ').replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
// Cover links are metadata, not script/backend requests. Upgrade legacy HTTP
// CDN links to HTTPS; never broaden the extension network grant.
function coverURL(value,base){
  if(typeof value!=='string')return '';
  let s=value.trim().replace(/&amp;/g,'&');
  if(/^http:\/\//i.test(s))s='https://'+s.slice(7);
  return publicURL(s,base);
}
function bookRows(p,result){
  if(!Array.isArray(result.data))throw Error('Extension không trả danh sách truyện.');
  const seen=new Set(),rows=[];
  for(const d of result.data.slice(0,500)){
    if(!d||typeof d!=='object')continue;
    const url=scoped(p,d.link||d.url,d.host?scoped(p,d.host)||p.source:p.source),title=plain(d.name||d.title).slice(0,500);
    if(!url||!title||seen.has(url))continue;
    seen.add(url);rows.push({url,title,author:plain(d.author||String(d.description||'').split('\n')[0]).slice(0,120),coverSource:p.source,coverUrl:coverURL(d.cover||d.coverUrl||d.cover_url||d.thumb_url,p.source),description:plain(d.description).slice(0,4000)});
  }
  return rows;
}
async function categories(p){
  const options=[];
  for(const k of ['home','genre']){
    if(!p.script[k])continue;
    try{
      const r=await run(p,k);
      if(!Array.isArray(r.data))continue;
      for(const c of r.data.slice(0,160)){
        const label=plain(c?.title||c?.name).slice(0,100),script=String(c?.script||p.script.gen||'').replace(/^src\//,'');
        // The remote Fanqie bookshelf requires a logged-in session, which the isolated Hbook runtime does not share.
        if(declaredExtraOrigins(p).length&&script==='bookshelf.js')continue;
        if(label&&validScriptName(script)&&Object.prototype.hasOwnProperty.call(p.files,script))options.push({label,input:c.input??'',script});
      }
    }catch(e){if(k==='home')throw e;}
  }
  return options;
}
async function details(p,row){
  const r=await run(p,'detail',[row.url]),d=r.data;
  if(!d||Array.isArray(d)||typeof d!=='object')throw Error('Không đọc được thông tin truyện.');
  return {...row,title:plain(d.name||d.title||row.title).slice(0,500),author:plain(d.author||row.author).slice(0,200),description:plain(d.description||row.description).slice(0,20000),detail:plain(d.detail).slice(0,5000),coverSource:p.source,coverUrl:coverURL(d.cover||d.coverUrl||d.cover_url||d.thumb_url,p.source)||row.coverUrl,ongoing:typeof d.ongoing==='boolean'?d.ongoing:null};
}
async function toc(book){
  const p=get(book.extensionId);if(!p)throw Error('Hãy cài lại extension '+(book.extensionName||'của truyện')+'.');
  const r=await run(p,'toc',[book.url]);
  if(!Array.isArray(r.data))throw Error('Mục lục không đúng định dạng.');
  const seen=new Set(),chapters=[];
  for(const c of r.data.slice(0,30000)){
    const path=chapterURL(p,c),title=plain(c?.name||c?.title).slice(0,250);
    if(!path||!title||seen.has(path))continue;seen.add(path);chapters.push({id:path,path,title});
  }
  if(!chapters.length)throw Error('Extension chưa trả mục lục đọc được.');
  return {chapters};
}
async function chapter(book,c){
  const p=get(book.extensionId);if(!p)throw Error('Hãy cài lại extension '+(book.extensionName||'của truyện')+'.');
  const r=await run(p,'chap',[c.path]);
  if(typeof r.data!=='string')throw Error('Extension không trả văn bản chương.');
  return plain(r.data);
}
window.HbookExtensions={receive,pick,importBytes,decode,list,selected,select,get,pin,remove,repos,addRepo,repository,removeRepo,installEntry,updateAll,run,categories,bookRows,details,toc,chapter,publicURL,scoped,compatibilityIssue,requestURL,chapterURL};
})();
