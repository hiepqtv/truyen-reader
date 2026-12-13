/* Main screens: library, discover and settings. Existing reader is unchanged. */
(()=>{'use strict';
const $=id=>document.getElementById(id),api=window.HbookShellAPI,E=window.HbookExtensions;
if(!api||!E)return;
const node=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
const button=(label,fn,cls='hb-button')=>{const n=node('button',cls,label);n.type='button';n.onclick=fn;return n;};
const msg=e=>String(e?.message||e);
const title=b=>api.title(b),Q=window.HbookQT,T=window.HbookTitleAI;
const qtEnabled=()=>!!Q&&api.settings().qtDiscover!==false;
const qtText=value=>qtEnabled()?Q.translate(value):String(value??'');
const qtTitle=value=>qtEnabled()?Q.title(value):String(value??'');
const qtAuthor=value=>qtEnabled()?Q.author(value):String(value??'');
let qtLoading=null;
function warmQT(){
  if(!qtEnabled()||Q.ready()||qtLoading)return;
  qtLoading=Q.ensure().then(ok=>{
    if(!ok)return;
    if(S.page==='discover')renderDiscover();
    else if(S.page==='extensionDetail')renderDetail();
  }).catch(()=>{});
}
function discoverDisplay(row){
  const translated=qtEnabled()&&api.settings().qtTitleAI!==false?T?.get(row.title):'';
  return {...row,type:'epub',source:'extension',libraryTitle:translated||qtTitle(row.title),libraryAuthor:qtAuthor(row.author)};
}
function warmTitles(rows){
  if(qtEnabled()&&api.settings().qtTitleAI!==false)T?.translate(rows.map(r=>r.title));else T?.cancel();
}
window.addEventListener('hbook-title-ai-change',()=>{
  if(S.page==='discover')renderDiscover();
  else if(S.page==='extensionDetail')renderDetail();
  else if(S.page==='settingsHub')renderSettings();
});
function icon(name){
  const paths={library:'<rect x="3" y="4" width="6" height="16" rx="1.3"/><path d="M5 8h2m-2 8h2M12 5l5-1 4 15-5 1z"/>',discover:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.6 5.4L8 16l2.6-5.4z" fill="currentColor"/>',settings:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2m-12.8 0 2.2-2.2m8.4-8.4 2.2-2.2"/><circle cx="12" cy="12" r="5"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',more:'<circle cx="12" cy="5" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="12" cy="19" r="1.1"/>',down:'<path d="m6 9 6 6 6-6"/>',back:'<path d="m15 5-7 7 7 7"/>',plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m4 12 5 5L20 6"/>'};
  const n=node('span','hb-icon');n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.more)+'</svg>';return n;
}
function iconButton(name,label,fn){const b=button('',fn,'hb-icon-button');b.setAttribute('aria-label',label);b.append(icon(name));return b;}
function heading(parent,t){const h=node('h2','hb-section-title',t);parent.append(h);return h;}
function card(b,onOpen){
  const btn=button('',onOpen,'hb-book-card');
  btn.append(api.cover(b),node('span','hb-card-title',title(b)),node('span','hb-card-author',String(b.libraryAuthor??b.author??b.fanqieAuthor??'')||' '));
  return btn;
}
function grid(host,books,onOpen,display=b=>b){host.replaceChildren();for(const b of books)host.append(card(display(b),()=>onOpen(b)));}
const S={page:'library',sourceId:'',sourcePlugin:null,cats:[],cat:null,rows:[],next:null,query:'',gen:0,loading:false,detail:null,detailGen:0};
if($('opdsOpen'))$('opdsOpen').onclick=()=>window.HbookOPDS?.open();
const nav=$('hbookDock');
for(const [page,ico,label] of [['library','library','Thư viện'],['discover','discover','Khám phá'],['settingsHub','settings','Cài đặt']]){
  const b=button('',()=>{if(S.page!==page)api.show(page);},'hb-nav-item');b.dataset.page=page;b.append(icon(ico),node('span','',label));nav.append(b);
}
function screenChanged(page){
  S.page=page;
  if(!['discover','extensionDetail'].includes(page))T?.suspend();
  nav.classList.toggle('hidden',!['library','discover','settingsHub'].includes(page));
  for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.page===page));
  if(page==='library')api.renderLibrary();
  if(page==='discover'){
    const p=E.selected();if((p?.id||'')!==S.sourceId||(p&&p!==S.sourcePlugin)||(!S.cats.length&&!S.loading))loadSource();else renderDiscover();
  }
  if(page==='settingsHub')renderSettings();
}
const overlay=$('hbExtensionOverlay');
function closeOverlay(){overlay.classList.add('hidden');overlay.replaceChildren();}
function panel(t,side=false){
  overlay.classList.remove('hidden');overlay.replaceChildren();
  const p=node('section',side?'hb-drawer':'hb-sheet'),head=node('header','hb-panel-head');
  head.append(node('h2','',t),button('×',closeOverlay,'hb-icon-button'));p.append(head);overlay.append(p);return p;
}
overlay.onclick=e=>{if(e.target===overlay)closeOverlay();};
function logo(p){const n=node('span','hb-source-logo');if(p.icon?.startsWith('data:image/png;base64,')){const i=node('img');i.src=p.icon;i.alt='';n.append(i);}else n.textContent=String(p.name||'?').slice(0,2).toUpperCase();return n;}
function sourceLabel(p){const n=node('span','hb-source-label');n.append(node('strong','',p.name),node('small','hb-muted',new URL(p.source).hostname));if(E.compatibilityIssue(p))n.append(node('small','hb-incompatible','Chưa tương thích'));return n;}
function sourcePicker(){
  const p=panel('Chọn nguồn truyện',true),list=E.list(),selected=E.selected();
  if(!list.length){p.append(node('p','hb-empty','Chưa có nguồn đã cài đặt.'));return;}
  for(const s of list){
    const b=button('',()=>{closeOverlay();E.select(s.id);if(S.page!=='discover')api.show('discover');},'hb-source-row');
    b.append(logo(s),sourceLabel(s));if(s.id===selected?.id)b.append(icon('check'));p.append(b);
  }
}
function setDiscoverStatus(value){$('hbDiscoverStatus').textContent=value||'';}
function renderDiscover(){
  const p=E.selected(),head=$('hbDiscoverHead'),cats=$('hbDiscoverCats'),list=$('hbDiscoverGrid'),more=$('hbDiscoverMore');
  if(p)warmQT();
  head.replaceChildren();cats.replaceChildren();
  const choose=button('',sourcePicker,'hb-source-choose');
  if(p)choose.append(logo(p),sourceLabel(p),icon('down'));else choose.append(node('strong','','Khám phá'),icon('down'));
  head.append(choose,iconButton('search','Tìm truyện',searchSheet),iconButton('more','Quản lý extension',manageMenu));
  for(const c of S.cats){
    const b=button(qtTitle(c.label),()=>{S.cat=c;S.query='';loadList(false);},'hb-chip');
    b.setAttribute('aria-pressed',String(c===S.cat&&!S.query));cats.append(b);
  }
  grid(list,S.rows,row=>openDetail(p,row),discoverDisplay);
  warmTitles(S.rows);
  more.replaceChildren();
  if(S.query)more.append(button('Xóa tìm kiếm: '+S.query,()=>{S.query='';loadList(false);},'hb-secondary'));
  if(S.next!=null&&String(S.next)!==''&&!S.loading)more.append(button('Tải thêm',()=>loadList(true),'hb-secondary'));
}
async function loadSource(){
  const p=E.selected(),token=++S.gen;
  S.sourceId=p?.id||'';S.sourcePlugin=p;S.cats=[];S.cat=null;S.rows=[];S.next=null;S.query='';S.loading=!!p;renderDiscover();
  if(!p){setDiscoverStatus('Chưa có nguồn truyện. Bấm ⋮ để nhập extension hoặc thêm kho.');return;}
  const issue=E.compatibilityIssue(p);
  if(issue){S.loading=false;setDiscoverStatus(issue);return;}
  setDiscoverStatus('Đang tải danh mục…');
  try{
    const cats=await E.categories(p);if(token!==S.gen)return;
    S.cats=cats;S.cat=cats[0]||null;S.loading=false;
    renderDiscover();
    if(S.cat)await loadList(false);else setDiscoverStatus('Nguồn không có danh mục. Dùng tìm kiếm nếu extension hỗ trợ.');
  }catch(e){if(token===S.gen){S.loading=false;setDiscoverStatus(msg(e));renderDiscover();}}
}
async function loadList(append=false){
  const p=E.selected();if(!p)return;
  const token=++S.gen,next=append?S.next:'1',cat=S.cat,q=S.query;
  if(!append){S.rows=[];S.next=null;}S.loading=true;renderDiscover();
  setDiscoverStatus('Đang tải truyện…');
  try{
    let r;
    if(q){if(!p.script.search)throw Error('Nguồn này không hỗ trợ tìm kiếm.');r=await E.run(p,'search',[q,String(next??'1')]);}
    else {if(!cat)throw Error('Nguồn chưa cung cấp danh mục.');r=await E.run(p,cat.script,[cat.input,String(next??'1')]);}
    if(token!==S.gen)return;
    const rows=E.bookRows(p,r),seen=new Set(S.rows.map(x=>x.url));
    for(const row of rows)if(!seen.has(row.url)){seen.add(row.url);S.rows.push(row);}
    S.next=r.next==null||String(r.next)===''||String(r.next)===String(next)||!rows.length?null:r.next;
    setDiscoverStatus(S.rows.length?'':'Không có truyện phù hợp.');
  }catch(e){if(token===S.gen)setDiscoverStatus(msg(e));}
  finally{if(token===S.gen){S.loading=false;renderDiscover();}}
}
function searchSheet(){
  const s=E.selected(),p=panel('Tìm truyện');
  const issue=E.compatibilityIssue(s);if(issue){p.append(node('p','hb-muted',issue));return;}
  if(!s?.script.search){p.append(node('p','hb-muted','Extension đang chọn không hỗ trợ tìm kiếm.'));return;}
  const input=node('input','hb-input');input.type='search';input.placeholder='Tên truyện hoặc tác giả';input.value=S.query;
  const search=()=>{if(!input.value.trim())return;S.query=input.value.trim();closeOverlay();loadList(false);};
  input.onkeydown=e=>{if(e.key==='Enter')search();};p.append(input,button('Tìm kiếm',search,'hb-primary'));input.focus();
}
function manageMenu(){
  const p=panel('Tiện ích mở rộng');
  p.append(button('Nhập extension',()=>{closeOverlay();try{E.pick();}catch(e){alert(msg(e));}},'hb-primary'),
    button('Thêm kho extension',addRepoSheet,'hb-secondary'),button('Cập nhật tiện ích',updateSheet,'hb-secondary'),
    button('Quản lý extension',installedSheet,'hb-secondary'),button('Kho đã thêm',reposSheet,'hb-secondary'),
    button(qtEnabled()?'QT: Bật · Xem nguyên văn':'QT: Tắt · Dịch tiếng Việt',()=>{api.setAppearance({qtDiscover:!qtEnabled()});closeOverlay();if(S.page==='discover')renderDiscover();},'hb-secondary'));
}
function installedSheet(){
  const p=panel('Quản lý extension');
  const list=E.list();if(!list.length)p.append(node('p','hb-empty','Chưa có extension.'));
  for(const s of list){
    const row=node('div','hb-installed-row');row.append(logo(s),sourceLabel(s),
      button(s.pinned?'Bỏ ghim':'Ghim',()=>{E.pin(s.id);installedSheet();},'hb-small-button'),
      button('Xóa',()=>{if(confirm('Xóa extension '+s.name+'? Truyện và chương đã lưu vẫn được giữ.')){E.remove(s.id);installedSheet();}},'hb-small-button'));
    p.append(row);
  }
}
function addRepoSheet(){
  const p=panel('Thêm kho extension'),input=node('input','hb-input'),status=node('p','hb-muted');
  input.type='url';input.placeholder='Dán liên kết kho extension';
  const b=button('Thêm kho',async()=>{b.disabled=true;status.textContent='Đang tải kho…';try{const r=await E.addRepo(input.value.trim());if(p.isConnected)repoCatalog(r);}catch(e){status.textContent=msg(e);}finally{b.disabled=false;}},'hb-primary');
  p.append(input,b,status);
}
function reposSheet(){
  const p=panel('Kho extension'),list=E.repos();if(!list.length)p.append(node('p','hb-empty','Chưa thêm kho.'));
  for(const r of list){const row=node('div','hb-installed-row'),label=node('div','hb-source-label');label.append(node('strong','',r.name),node('small','hb-muted',new URL(r.url).hostname));row.append(label,button('Mở',async()=>{try{repoCatalog(await E.repository(r.url));}catch(e){alert(msg(e));}},'hb-small-button'),button('Xóa',()=>{if(confirm('Xóa kho này? Extension đã cài vẫn được giữ.')){E.removeRepo(r.url);reposSheet();}},'hb-small-button'));p.append(row);}
  p.append(button('Thêm kho extension',addRepoSheet,'hb-secondary'));
}
function repoCatalog(r){
  const p=panel('Kho '+r.name),input=node('input','hb-input'),list=node('div','hb-repo-list'),status=node('p','hb-muted');
  input.type='search';input.placeholder='Tìm extension';
  const render=()=>{
    list.replaceChildren();const q=input.value.toLowerCase().trim(),items=r.data.filter(x=>(x.name+' '+x.source).toLowerCase().includes(q));
    status.textContent=items.length+' extension truyện chữ HTTPS';
    for(const x of items.slice(0,120)){
      const row=node('div','hb-installed-row'),label=node('div','hb-source-label');
      label.append(node('strong','',x.name),node('small','hb-muted',new URL(x.source).hostname+' · v'+x.version));
      const installed=E.list().some(s=>s.packageURL===x.path&&s.version===x.version);
      const b=button(installed?'Đã cài':'Cài đặt',async()=>{b.disabled=true;b.textContent='Đang cài…';try{const fresh=await E.installEntry(x,r.url);if(fresh){b.textContent='Đã cài';return;}}catch(e){alert(msg(e));}b.disabled=false;b.textContent='Cài đặt';},'hb-small-button');b.disabled=installed;
      row.append(label,b);list.append(row);
    }
    if(items.length>120)list.append(node('p','hb-muted','Tìm theo tên để xem các nguồn còn lại.'));
  };
  input.oninput=render;p.append(input,status,list);render();
}
function updateSheet(){
  const p=panel('Cập nhật tiện ích'),status=node('p','hb-muted','Chỉ kiểm tra extension đã cài từ kho.');
  const b=button('Kiểm tra cập nhật',async()=>{b.disabled=true;try{const r=await E.updateAll(name=>status.textContent='Đang kiểm tra '+name+'…');status.textContent='Đã cập nhật '+r.success+' extension.'+(r.failures.length?'\n'+r.failures.join('\n'):'');}catch(e){status.textContent=msg(e);}finally{b.disabled=false;}},'hb-primary');
  p.append(status,b);
}
window.addEventListener('hbook-extension-picked',async e=>{
  const d=e.detail;if(d.cancelled)return;
  if(d.error){alert(d.error);return;}
  try{const p=await E.importBytes(E.decode(d.data));if(p){closeOverlay();E.select(p.id);if(S.page!=='discover')api.show('discover');else if(S.sourceId!==p.id)loadSource();}}
  catch(e){alert(msg(e));}
});
window.addEventListener('hbook-extensions-changed',()=>{if(S.page==='discover'&&((E.selected()?.id||'')!==S.sourceId||(E.selected()&&E.selected()!==S.sourcePlugin)))loadSource();});
function existingBook(p,row){
  const url=E.scoped(p,row.url);
  return api.books().find(b=>b.source==='extension'&&b.extensionId===p.id&&b.url===url)||null;
}
// Only the explicit shelf action may promote a history entry.
function getBook(d,toShelf=false){return api.addExtensionBook(d.p,d.row,toShelf);}
async function getToc(d,b){
  if(b?.epubChapters?.length)return b.epubChapters;
  if(d.chapters?.length)return d.chapters;
  const data=await E.toc({extensionId:d.p.id,extensionName:d.p.name,url:d.row.url});
  d.chapters=data.chapters;return data.chapters;
}
async function readDetail(d,index=null){
  if(d.busy)return;d.busy=true;renderDetail();
  try{
    const b=getBook(d,false),chapters=await getToc(d,b);
    if(!b.epubChapters?.length){b.epubChapters=chapters;api.save();}
    if(S.detail!==d||S.page!=='extensionDetail')return;
    const target=index===null?b.epubIndex||0:index;
    await api.jump(b,target);
  }catch(e){d.status=msg(e);}finally{d.busy=false;if(S.detail===d&&S.page==='extensionDetail')renderDetail();}
}
function renderDetail(){
  const d=S.detail;if(!d)return;
  warmQT();
  warmTitles([d.row]);
  const host=$('hbExtensionDetailBody'),b=d.row,current=existingBook(d.p,b),saved=!!current&&current.inLibrary!==false;host.replaceChildren();
  const head=node('div','hb-detail-head');head.append(iconButton('back','Quay lại',()=>api.show('discover')),node('span','hb-muted',d.p.name));host.append(head);
  const hero=node('div','hb-detail-hero'),display=discoverDisplay(b),cover=api.cover(display);
  hero.append(cover,node('h1','',title(display)),node('p','hb-muted',display.libraryAuthor||' '));
  if(typeof b.ongoing==='boolean')hero.append(node('span','hb-status-pill',b.ongoing?'ĐANG RA':'HOÀN THÀNH'));host.append(hero);
  const actions=node('div','hb-detail-actions'),add=button(saved?'Đã lưu':'Thêm vào kệ',()=>{getBook(d,true);renderDetail();},'hb-secondary'),dl=button('Tải chương',()=>downloadSheet(d),'hb-secondary'),read=button(current?.lastReadAt?'Tiếp tục':(saved?'Đọc truyện':'Đọc thử'),()=>readDetail(d),'hb-primary');
  add.disabled=saved||d.busy;dl.disabled=read.disabled=d.busy;actions.append(add,dl,read);host.append(actions);
  if(d.status||d.busy)host.append(node('p','hb-muted',d.busy?'Đang tải chương…':d.status));
  const info=node('div','hb-panel');heading(info,'Thông tin');info.append(node('p','hb-description',[b.author?'Tác giả: '+qtAuthor(b.author):'',qtText(b.detail)].filter(Boolean).join('\n')||'Nguồn: '+d.p.name));host.append(info);
  const desc=node('div','hb-panel');heading(desc,'Giới thiệu');desc.append(node('p','hb-description',qtText(b.description)||'Chưa có giới thiệu.'));host.append(desc);
  const toc=node('div','hb-panel');heading(toc,'Mục lục');
  const chapters=current?.epubChapters?.length?current.epubChapters:d.chapters;
  if(chapters?.length){
    toc.append(node('p','hb-muted',chapters.length+' chương'));
    const search=node('input','hb-input');search.type='search';search.placeholder='Tìm chương';search.value=d.tocQuery||'';
    const list=node('div','hb-toc-list'),tools=node('div','hb-toc-tools');
    const render=()=>{
      list.replaceChildren();tools.replaceChildren();const q=search.value.toLowerCase().trim(),all=chapters.map((c,i)=>({c,i})).filter(x=>!q||x.c.title.toLowerCase().includes(q)||qtTitle(x.c.title).toLowerCase().includes(q)||String(x.i+1)===q);
      const pages=Math.max(1,Math.ceil(all.length/50)),page=Math.min(d.tocPage||0,pages-1);
      for(const x of all.slice(page*50,page*50+50))list.append(button(qtTitle(x.c.title),()=>readDetail(d,x.i),'hb-toc-row'));
      if(pages>1){tools.append(button('‹',()=>{d.tocPage=Math.max(0,page-1);render();},'hb-small-button'),node('span','hb-muted',(page+1)+'/'+pages),button('›',()=>{d.tocPage=Math.min(pages-1,page+1);render();},'hb-small-button'));}
    };
    search.oninput=()=>{d.tocQuery=search.value;d.tocPage=0;render();};toc.append(search,tools,list);render();
  }else{
    const load=button('Tải mục lục',async()=>{load.disabled=true;load.textContent='Đang tải…';try{d.chapters=await getToc(d,current);if(S.detail===d)renderDetail();}catch(e){d.status=msg(e);if(S.detail===d)renderDetail();}},'hb-secondary');toc.append(load);
  }
  host.append(toc);
}
async function openDetail(p,row){
  if(!p)return;const d={p,row,chapters:null,status:'',busy:false,tocPage:0,tocQuery:''};S.detail=d;api.show('extensionDetail');renderDetail();
  try{d.row=await E.details(p,row);}catch(e){d.status=msg(e);}if(S.detail===d&&S.page==='extensionDetail')renderDetail();
}
function downloadSheet(d){
  const p=panel('Tải chương'),select=node('select','hb-input'),status=node('p','hb-muted','Lưu nguyên tác công khai để đọc offline.');
  for(const n of [1,5,10]){const o=node('option','',n+' chương tiếp theo');o.value=String(n);select.append(o);}
  const b=button('Tải xuống',async()=>{
    b.disabled=true;
    try{
      const book=getBook(d,false),chapters=await getToc(d,book);if(!book.epubChapters?.length){book.epubChapters=chapters;api.save();}
      const start=book.epubIndex||0,end=Math.min(chapters.length,start+Number(select.value));let count=0;
      for(let i=start;i<end;i++){status.textContent='Đang tải '+(i-start+1)+'/'+(end-start)+'…';await window.HbookEpub.originalChapter(book,i);count++;}
      status.textContent='Đã lưu '+count+' chương nguyên tác.';
    }catch(e){status.textContent=msg(e);}finally{b.disabled=false;if(S.detail===d)renderDetail();}
  },'hb-primary');p.append(select,status,b);
}
function renderSettings(){
  const host=$('hbSettingsBody'),s=api.settings();host.replaceChildren();
  heading(host,'Nguồn sách');
  const opds=node('div','hb-panel');opds.append(button('Danh mục OPDS',()=>window.HbookOPDS?.open(),'hb-setting-button'));host.append(opds);
  heading(host,'Giao diện đọc');
  const p=node('div','hb-panel');
  const row=(label,control)=>{const n=node('label','hb-setting-row');n.append(node('span','',label),control);p.append(n);};
  function select(values,current,change){
    const el=node('select','hb-setting-select');for(const [v,t] of values){const o=node('option','',t);o.value=v;el.append(o);}el.value=current;el.onchange=()=>change(el.value);return el;
  }
  row('Chủ đề',select([['dark','Đen'],['white','Trắng'],['paper','Vàng']],s.theme||(s.light?'paper':'dark'),v=>api.setAppearance({theme:v,light:v==='paper'})));
  row('Phông chữ',select(['Bookerly','Literata','Iowan','Georgia','System'].map(x=>[x,x]),s.font||'Bookerly',v=>api.setAppearance({font:v})));
  row('Cỡ chữ',select(Array.from({length:18},(_,i)=>[String(i+17),String(i+17)]),String(s.size||22),v=>api.setAppearance({size:Number(v)})));
  row('Giãn dòng',select(Array.from({length:15},(_,i)=>{const v=(1.25+i*.05).toFixed(2);return [v,v];}),Number(s.line||1.5).toFixed(2),v=>api.setAppearance({line:Number(v)})));
  host.append(p);heading(host,'Dịch AI');
  const ai=node('div','hb-panel');ai.append(button('Tool dịch, API và Prompt',openSharedAI,'hb-setting-button'),button('Từ điển dùng chung',openSharedDictionary,'hb-setting-button'));host.append(ai);
  heading(host,'QT AI tên truyện');
  const qt=node('div','hb-panel'),status=T?.state()||{available:false},toggle=node('input');toggle.type='checkbox';toggle.checked=s.qtTitleAI!==false;
  const enable=node('label','hb-setting-row');enable.append(node('span','','Dịch tên truyện ở Khám phá'),toggle);
  toggle.onchange=()=>{api.setAppearance({qtTitleAI:toggle.checked});if(!toggle.checked)T?.cancel();};
  qt.append(enable,node('p','hb-muted',status.ready?'Mô hình QT AI v6 đã tải. Tên không đạt kiểm tra sẽ dùng từ điển.':'Chưa tải mô hình QT AI; tên truyện đang dùng từ điển.'));
  qt.append(node('p','hb-muted','Chạy trên máy, không dùng token Gemini. Chỉ áp dụng tên truyện ở Khám phá; tác giả, mục lục và phần đọc giữ cách dịch hiện tại.'));
  if(status.message)qt.append(node('p','hb-muted',status.message));
  if(status.available){
    const download=button(status.installing?'Hủy tải':status.ready?'Tải lại dữ liệu QT AI':'Tải mô hình và từ điển QT AI (~90 MB)',()=>status.installing?T.cancelInstall():T.install(),'hb-setting-button');qt.append(download);
  }else qt.append(node('p','hb-muted','QT AI cần bản ứng dụng iOS có mô hình cục bộ.'));
  host.append(qt);
  heading(host,'Tiện ích');const ext=node('div','hb-panel');ext.append(button('Tiện ích mở rộng ('+E.list().length+')',manageMenu,'hb-setting-button'));host.append(ext);
}
let movedAI=null,movedDict=null;
function openSharedAI(){
  const el=$('epubAIScreen');if(!el)return;
  movedAI={parent:el.parentNode,next:el.nextSibling};
  $('settingsHub').append(el);el.classList.add('hb-global-ai');
  if(!window.HbookEpub.openSharedConfig()){restoreSharedConfig();}
}
function restoreSharedConfig(){
  if(movedAI){const el=$('epubAIScreen');el.classList.remove('hb-global-ai');movedAI.parent.insertBefore(el,movedAI.next);movedAI=null;}
}
function openSharedDictionary(){
  const el=$('dictionaryScreen');movedDict={parent:el.parentNode,next:el.nextSibling};$('settingsHub').append(el);el.classList.add('hb-global-dictionary');api.openDictionary();
}
function restoreSharedDictionary(){
  if(movedDict){const el=$('dictionaryScreen');el.classList.remove('hb-global-dictionary');movedDict.parent.insertBefore(el,movedDict.next);movedDict=null;}
}
window.HbookShell={screenChanged,restoreSharedConfig,restoreSharedDictionary,refreshDiscover:loadSource};
screenChanged(['library','discover','settingsHub','extensionDetail','form','reader'].find(id=>!$(id).classList.contains('hidden'))||'library');
})();
