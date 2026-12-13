/* OPDS catalogs are stored separately from books and reader/translation settings. */
(()=>{'use strict';
const KEY='hbook-opds-v1',MAX_PAGES=30,MAX_BOOKS=2000,MAX_STORE=5_000_000;
const jobs=new Map(),downloads=new Map(),requests=new Map(),downloadErrors=new Map();
let store={catalogs:[]},queue=Promise.resolve(),overlay=null,viewId='',query='';
try{const old=JSON.parse(window.__hbookNativeState?.[KEY]??localStorage.getItem(KEY)??'null');if(Array.isArray(old?.catalogs))store=old;}catch{}
const allBooks=()=>window.hbookGetBooks?.()||[];
const uid=()=>crypto.randomUUID?.()||('opds-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const errorText=e=>String(e?.message||e);
const clean=(v,n=500)=>String(v??'').normalize('NFC').trim().slice(0,n);
function url(value,base){
  if(typeof value!=='string'||!value.trim())return '';
  try{const u=new URL(value,base),h=u.hostname;
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||! /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(h)||/\.(localhost|local|lan|home|internal|onion)$/i.test(h))return '';
    u.hash='';return u.href;
  }catch{return '';}
}
function canonical(value){
  let u;try{u=new URL(value);}catch{return '';}
  if(['drive.google.com','drive.usercontent.google.com'].includes(u.hostname)){
    const id=u.searchParams.get('id')||u.pathname.match(/\/file\/d\/([^/]+)/)?.[1];
    if(id)return 'drive:'+id;
  }
  return u.href;
}
const get=id=>store.catalogs.find(c=>c.id===id);
const list=()=>store.catalogs.map(c=>({...c,entries:c.entries?.map(e=>({...e}))||[]}));
function changed(next){
  const value=JSON.stringify(next);if(value.length>MAX_STORE)throw Error('Danh mục OPDS vượt giới hạn lưu trữ.');
  const native=window.webkit?.messageHandlers?.vibookStorage;
  try{localStorage.setItem(KEY,value);}catch{if(!native)throw Error('Không đủ bộ nhớ để lưu danh mục.');}
  native?.postMessage({key:KEY,value});store=next;
  window.dispatchEvent(new Event('hbook-opds-changed'));render();
}
function update(id,change){const c=get(id);if(!c)throw Error('Danh mục đã bị xóa.');changed({catalogs:store.catalogs.map(x=>x.id===id?{...x,...change}:x)});}
function add(name,value){
  const link=url(value);if(!link)throw Error('Nhập đường dẫn danh mục HTTPS hợp lệ.');
  if(store.catalogs.some(c=>c.url===link))throw Error('Danh mục này đã được thêm.');
  if(store.catalogs.length>=20)throw Error('Tối đa 20 danh mục OPDS.');
  const c={id:uid(),name:clean(name,120)||'Danh mục OPDS',url:link,autoDownload:false,entries:[],lastSync:null,message:''};
  changed({catalogs:[...store.catalogs,c]});return c.id;
}
function remove(id){if(jobs.has(id))throw Error('Chờ đồng bộ xong trước khi xóa danh mục.');changed({catalogs:store.catalogs.filter(c=>c.id!==id)});}
function configure(id,values){
  const c=get(id);if(!c)throw Error('Danh mục đã bị xóa.');
  const change={};if(typeof values.autoDownload==='boolean')change.autoDownload=values.autoDownload;
  if(typeof values.name==='string')change.name=clean(values.name,120)||c.name;
  update(id,change);
}
const local=e=>String(e.localName||e.nodeName||'').split(':').pop().toLowerCase();
const children=(e,name)=>Array.from(e.children||[]).filter(x=>local(x)===name);
const text=(e,name,n)=>clean(children(e,name)[0]?.textContent,n);
function baseFor(e,base){
  const chain=[];for(let p=e;p&&p.nodeType===1;p=p.parentNode)chain.unshift(p);
  for(const p of chain){const b=p.getAttribute('xml:base');if(b){base=url(b,base);if(!base)break;}}
  return base;
}
function xmlLinks(e,base){return children(e,'link').map(l=>({rel:l.getAttribute('rel')||'alternate',type:l.getAttribute('type')||'',href:url(l.getAttribute('href'),baseFor(l,base))})).filter(l=>l.href);}
function acquisition(links){return links.find(l=>/^https?:\/\/opds-spec\.org\/acquisition(?:\/open-access)?$/u.test(l.rel)&&/^application\/epub\+zip(?:;|$)/iu.test(l.type))?.href||'';}
function parseFeed(raw,base){
  if(typeof raw!=='string'||raw.length>5_000_000)throw Error('Dữ liệu OPDS quá lớn.');
  const rows=[],navigation=[];let next='',title='';
  if(/^\s*\{/u.test(raw)){
    let d;try{d=JSON.parse(raw);}catch{throw Error('JSON OPDS không hợp lệ.');}
    if(!Array.isArray(d.publications)&&!Array.isArray(d.navigation)&&!Array.isArray(d.groups))throw Error('Nguồn không phải danh mục OPDS 2.');
    title=clean(d.metadata?.title);
    const links=a=>(Array.isArray(a)?a:[]).flatMap(l=>{const href=url(l?.href,base),rels=Array.isArray(l?.rel)?l.rel:[l?.rel||'alternate'];return href?rels.map(rel=>({href,rel,type:l.type||''})):[];});
    for(const p of [...(d.publications||[]),...(d.groups||[]).flatMap(g=>g.publications||[])]){
      const a=links(p.links),href=acquisition(a);if(!href)continue;
      const m=p.metadata||{},authors=Array.isArray(m.author)?m.author:m.author?[m.author]:[];
      rows.push({id:clean(m.identifier,1000)||canonical(href),title:clean(m.title)||'Sách EPUB',author:clean(authors.map(x=>typeof x==='string'?x:x?.name||'').join(', '),200),url:href,updated:clean(m.modified,100),cover:url(p.images?.[0]?.href,base),description:clean(m.description,1000)});
    }
    for(const n of [...(d.navigation||[]),...(d.groups||[]).flatMap(g=>g.navigation||[])]){const href=url(n.href,base);if(href)navigation.push({title:clean(n.title)||'Danh mục',url:href});}
    next=links(d.links).find(l=>l.rel==='next')?.href||'';
  }else{
    if(/<!DOCTYPE|<!ENTITY/iu.test(raw))throw Error('XML OPDS không được chứa khai báo thực thể.');
    const doc=new DOMParser().parseFromString(raw,'application/xml'),root=doc.documentElement;
    if(!root||doc.querySelector('parsererror')||!['feed','entry'].includes(local(root)))throw Error('Nguồn không trả danh mục OPDS hợp lệ.');
    title=text(root,'title');
    for(const e of local(root)==='entry'?[root]:children(root,'entry')){
      const links=xmlLinks(e,base),href=acquisition(links);
      if(href)rows.push({id:text(e,'id',1000)||canonical(href),title:text(e,'title')||'Sách EPUB',author:clean(children(e,'author').map(a=>text(a,'name',200)).join(', '),200),url:href,updated:text(e,'updated',100),cover:links.find(l=>/^(?:https?:\/\/opds-spec\.org\/image(?:\/thumbnail)?|http:\/\/opds-spec\.org\/thumbnail)$/u.test(l.rel))?.href||'',description:text(e,'summary',1000)});
      else {const link=links.find(l=>/application\/(?:atom\+xml|opds\+json)/iu.test(l.type)&&['subsection','alternate','http://opds-spec.org/subsection'].includes(l.rel));if(link)navigation.push({title:text(e,'title')||'Danh mục',url:link.href});}
    }
    next=xmlLinks(root,base).find(l=>l.rel==='next')?.href||'';
  }
  return {title,rows,navigation,next};
}
function receive(encoded){
  let d;try{d=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return;}
  const p=requests.get(d.requestId);if(!p)return;clearTimeout(p.timer);requests.delete(d.requestId);
  if(d.error)p.reject(Error(d.error));else p.resolve(d);
}
function request(action,link){
  const target=window.webkit?.messageHandlers?.hbookOpds;
  if(!target)return Promise.reject(Error('Cần bản Hbook IPA hỗ trợ OPDS.'));
  const requestId='opds-'+uid();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{requests.delete(requestId);target.postMessage({action:'cancel',requestId});reject(Error('Hết thời gian tải OPDS.'));},action==='download'?180000:65000);
    requests.set(requestId,{resolve,reject,timer});
    try{target.postMessage({action,requestId,url:link});}catch{clearTimeout(timer);requests.delete(requestId);reject(Error('Không gửi được yêu cầu OPDS.'));}
  });
}
async function fetchFeed(link){
  const r=await request('feed',link);
  if(r.status!==200)throw Error('Danh mục trả HTTP '+r.status+'.');
  const bytes=Uint8Array.from(atob(r.data||''),c=>c.charCodeAt(0));
  return parseFeed(new TextDecoder().decode(bytes),r.url||link);
}
function imported(c,e){return allBooks().find(b=>(b.opds?.catalogId===c.id&&b.opds.entryId===e.id)||(b.opds?.url&&canonical(b.opds.url)===canonical(e.url)));}
function download(id,entryId){
  const key=id+'\n'+entryId;if(downloads.has(key))return downloads.get(key);
  const task=queue.then(async()=>{
    const c=get(id),e=c?.entries?.find(x=>x.id===entryId);if(!c||!e)throw Error('Không tìm thấy sách trong danh mục.');
    const old=imported(c,e);if(old)return old;
    const r=await request('download',e.url);
    try{
      if(!get(id))throw Error('Danh mục đã bị xóa.');
      return await window.HbookEpub.importNative(r.fileId,e.title+'.epub',{catalogId:id,entryId:e.id,url:e.url});
    }catch(error){if(r.fileId)window.HbookEpub.remove({id:r.fileId,type:'epub'});throw error;}
  });
  queue=task.catch(()=>{});downloads.set(key,task);render();
  const finish=error=>{downloads.delete(key);if(error)downloadErrors.set(key,errorText(error));else downloadErrors.delete(key);render();};task.then(()=>finish(),finish);return task;
}
function sync(id){
  if(jobs.has(id))return jobs.get(id);
  const initial=get(id);if(!initial)return Promise.reject(Error('Danh mục đã bị xóa.'));
  const task=(async()=>{
    const todo=[{url:initial.url,depth:0}],visited=new Set(),rows=new Map();let title='';
    while(todo.length){
      const p=todo.shift();if(visited.has(p.url))continue;
      if(visited.size>=MAX_PAGES)throw Error('Danh mục vượt 30 trang. Hãy thêm liên kết danh mục con.');
      visited.add(p.url);const feed=await fetchFeed(p.url);title ||= feed.title;
      for(const row of feed.rows){if(!rows.has(row.id))rows.set(row.id,row);if(rows.size>MAX_BOOKS)throw Error('Danh mục vượt 2.000 sách. Hãy chọn danh mục con.');}
      if(feed.next)todo.push({url:feed.next,depth:p.depth});
      if(feed.navigation.length&&p.depth>=4)throw Error('Danh mục quá nhiều cấp. Hãy thêm liên kết danh mục con.');
      for(const n of feed.navigation)todo.push({url:n.url,depth:p.depth+1});
    }
    const c=get(id);if(!c)throw Error('Danh mục đã bị xóa.');
    const previous=new Map((c.entries||[]).map(e=>[e.id,e])),now=new Date().toISOString();let added=0;
    const entries=[...rows.values()].map(e=>{const old=previous.get(e.id);if(!old)added++;return {...e,isNew:!old,addedAt:old?.addedAt||now};});
    update(id,{entries,lastSync:now,feedTitle:title,message:'Đã đồng bộ '+entries.length+' sách · '+added+' truyện mới.'});
    let count=0,failed=0;
    if(get(id).autoDownload){
      for(const e of entries){if(imported(get(id),e))continue;
        if(!get(id)?.autoDownload)break;
        update(id,{message:'Đang tải sách mới: '+(count+failed+1)+' · '+e.title});
        try{await download(id,e.id);count++;}catch{failed++;}
      }
      update(id,{message:'Đã đồng bộ '+entries.length+' sách · tải mới '+count+(failed?' · '+failed+' sách chưa tải được, có thể thử lại trong danh mục.':'.')});
    }
    return {added,total:entries.length,downloaded:count,failed};
  })();
  jobs.set(id,task);render();const finish=()=>{jobs.delete(id);render();};
  task.then(finish,e=>{if(get(id))update(id,{message:errorText(e)});finish();});return task;
}
function node(tag,cls='',value=''){const e=document.createElement(tag);e.className=cls;e.textContent=value;return e;}
function button(label,fn,cls='hb-secondary'){const b=node('button',cls,label);b.type='button';b.onclick=fn;return b;}
function close(){overlay?.remove();overlay=null;document.body.classList.remove('hb-opds-open');}
function open(){viewId='';query='';if(!overlay){overlay=node('section','hb-opds-screen');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Danh mục OPDS');document.body.append(overlay);document.body.classList.add('hb-opds-open');}render();}
function addForm(){
  const main=overlay.querySelector('main');main.replaceChildren();
  const form=node('form','hb-opds-card'),labelName=node('label','','Tên danh mục'),name=node('input','hb-input'),labelURL=node('label','','Đường dẫn OPDS'),link=node('input','hb-input'),status=node('p','hb-muted');
  name.maxLength=120;name.id='hbOpdsName';labelName.htmlFor=name.id;name.placeholder='Ebook của tôi';
  link.type='url';link.id='hbOpdsURL';link.required=true;link.maxLength=4096;link.autocomplete='off';link.placeholder='https://…';link.setAttribute('autocapitalize','none');labelURL.htmlFor=link.id;
  const submit=button('Lưu và đồng bộ',()=>{} ,'hb-primary');submit.type='submit';
  form.append(labelName,name,labelURL,link,node('p','hb-muted','Hỗ trợ OPDS 1/2 qua HTTPS, EPUB và liên kết Google Drive công khai.'),status,submit);
  form.onsubmit=async e=>{e.preventDefault();try{const id=add(name.value,link.value);viewId=id;render();await sync(id);}catch(error){status.textContent=errorText(error);}};
  main.append(form,button('Hủy',render));link.focus();
}
function render(){
  if(!overlay)return;overlay.replaceChildren();
  const header=node('header','hb-opds-head'),main=node('main','hb-opds-body');
  header.append(button('‹',()=>{if(viewId){viewId='';render();}else close();},'hb-icon-button'),node('h1','',viewId?get(viewId)?.name||'Danh mục OPDS':'Danh mục OPDS'),button('Đóng',close));overlay.append(header,main);
  if(!viewId){
    main.append(node('p','hb-muted','Duyệt và tải EPUB từ danh mục trực tuyến.'),button('＋ Thêm danh mục',addForm,'hb-primary'));
    const syncAll=button('Đồng bộ tất cả',async()=>{syncAll.disabled=true;for(const c of list())try{await sync(c.id);}catch{}render();});syncAll.disabled=!store.catalogs.length||jobs.size>0;main.append(syncAll);
    if(!store.catalogs.length)main.append(node('p','hb-empty','Chưa có danh mục OPDS. Thêm đường dẫn để bắt đầu.'));
    for(const c of store.catalogs){
      const card=node('section','hb-opds-card'),head=node('div','hb-opds-row'),busy=jobs.has(c.id),link=new URL(c.url);link.search='';
      head.append(button(c.name,()=>{viewId=c.id;query='';render();},'hb-opds-name'),button('Xóa',()=>{if(confirm('Xóa danh mục? Sách đã tải trong thư viện vẫn được giữ.')){try{remove(c.id);}catch(e){alert(errorText(e));}}}));head.lastChild.disabled=busy;
      const label=node('label','hb-setting-row'),toggle=node('input');toggle.type='checkbox';toggle.checked=!!c.autoDownload;toggle.onchange=()=>configure(c.id,{autoDownload:toggle.checked});label.append(node('span','','Tự động tải xuống khi đồng bộ'),toggle);
      const syncButton=button(busy?'Đang đồng bộ…':'Đồng bộ',()=>sync(c.id).catch(()=>{}),'hb-primary');syncButton.disabled=busy;
      card.append(head,node('p','hb-muted hb-opds-url',link.href),label,node('p','hb-muted',c.entries.length+' sách'+(c.lastSync?' · Lần đồng bộ: '+new Date(c.lastSync).toLocaleString('vi-VN'):'')),syncButton,node('p','hb-opds-status',c.message||''));main.append(card);
    }
  }else{
    const c=get(viewId);if(!c){viewId='';render();return;}
    const refresh=button(jobs.has(c.id)?'Đang đồng bộ…':'Đồng bộ',()=>sync(c.id).catch(()=>{}),'hb-primary');refresh.disabled=jobs.has(c.id);
    main.append(refresh,node('p','hb-opds-status',c.message||'Chưa đồng bộ.'));
    const input=node('input','hb-input');input.type='search';input.placeholder='Tìm tên sách hoặc tác giả';input.value=query;
    const rows=node('div','hb-opds-books');main.append(input,rows);
    const renderRows=()=>{rows.replaceChildren();const q=query.toLocaleLowerCase('vi');for(const e of c.entries.filter(e=>(e.title+' '+e.author).toLocaleLowerCase('vi').includes(q))){
      const row=node('article','hb-opds-card'),old=imported(c,e),busy=downloads.has(c.id+'\n'+e.id),action=button(old?'Đọc sách':busy?'Đang tải…':'Tải EPUB',async()=>{
        if(old){close();window.HbookShellAPI.open(old.id);return;}
        action.disabled=true;note.textContent='Đang tải EPUB…';try{await download(c.id,e.id);}catch(error){note.textContent=errorText(error);action.disabled=false;}
      },'hb-primary'),note=node('p','hb-muted',downloadErrors.get(c.id+'\n'+e.id)||'');action.disabled=busy;
      row.append(node('h2','',e.title));if(e.isNew&&!old)row.append(node('span','hb-opds-new','Mới'));
      row.append(node('p','hb-muted',e.author||'EPUB'),action,note);rows.append(row);
    }if(!rows.children.length)rows.append(node('p','hb-empty','Chưa có sách phù hợp.'));};
    input.oninput=()=>{query=input.value;renderRows();};renderRows();
  }
}
window.HbookOPDS={list,get,add,remove,configure,sync,download,imported,parseFeed,url,canonical,receive,open,close};
})();
