(()=>{'use strict';
const STORE='truyen-reader-books-v1',SETTINGS='truyen-reader-settings-v1';
// Vibook reads source pages through its native in-app browser; no hosted bookmarklet is needed.
const demoURL='https://webtruyendich.com/truyen/danh-sach-duong-cai-cau-sinh-ta-tai-tan-the-thang-cap-vat-tu/fanqie/chuong-1689-phong-tu';
const demo={id:'sample-1689',title:'Danh Sách Đường Cái Cầu Sinh: Ta Tại Tận Thế Thăng Cấp Vật Tư',url:demoURL,chapter:'Chương 1689: Phong Tử',body:'',position:0};
const $=id=>document.getElementById(id);
function readLocal(key){try{return localStorage.getItem(key)}catch{return null}}
function writeLocal(key,value){try{localStorage.setItem(key,value)}catch(error){console.warn('Hbook local storage:',error)}}
function load(k,fallback){
  // The native Application Support backup is authoritative. A file:// WebView
  // can lose its localStorage origin across launches and signed IPA updates.
  const native=window.__hbookNativeState;
  const raw=native&&Object.prototype.hasOwnProperty.call(native,k)?native[k]:readLocal(k);
  try{const parsed=JSON.parse(raw);return parsed??fallback}catch{return fallback}
}
let books=load(STORE,[demo]),settings=load(SETTINGS,{size:22,line:1.5,light:false,font:'Bookerly',chapterDecoration:true}),activeId=null,pages=1,page=0,formId=null,resizeTimer;
function vibookBackup(key,value){
  try{window.webkit?.messageHandlers?.vibookStorage?.postMessage({key,value})}catch(e){console.warn('Vibook backup:',e)}
}
function save(){const value=JSON.stringify(books);vibookBackup(STORE,value);writeLocal(STORE,value)}
function saveSettings(){const value=JSON.stringify(settings);vibookBackup(SETTINGS,value);writeLocal(SETTINGS,value)}
// Share the canonical in-memory books with native storage helpers.
window.hbookGetBooks=()=>books;
window.hbookAISaveBooks=()=>save();
function active(){return books.find(b=>b.id===activeId)}
function hbookBrightnessMessage(action,value){
  try{
    const handler=window.webkit?.messageHandlers?.autoReaderUI;
    if(handler)handler.postMessage({action,value});
  }catch(e){console.warn('Hbook brightness:',e)}
}
let lastBrowseScreen='home';
function show(name){
  if(name!=='library')closeBookInfo(false);
  if(['home','library','discover','settingsHub','extensionDetail'].includes(name))lastBrowseScreen=name;
  for(const x of ['home','library','discover','settingsHub','extensionDetail','form','reader'])$(x).classList.toggle('hidden',x!==name);
  if(name!=='reader'){for(const id of ['readerMenu','epubToc','dictionaryScreen'])$(id).classList.add('hidden');window.HbookEpub?.closeCatalog?.();window.HbookEpub?.readerClosed?.();}
  hbookBrightnessMessage('readerVisibility',name==='reader');
  window.HbookShell?.screenChanged(name);
}
window.hbookBrightnessSync=value=>{
  const actual=Math.max(5,Math.min(100,Math.round(Number(value)*100)||50));
  $('brightnessLevel').value=String(actual);
  $('brightnessValue').textContent=actual+'%';
};
function updateBrightness(){
  const level=Math.max(5,Math.min(100,Number($('brightnessLevel').value)||50));
  $('brightnessValue').textContent=level+'%';
  hbookBrightnessMessage('setBrightness',level/100);
}
let libraryQuery='',librarySort=settings.librarySort==='recent'?'recent':'added';
const coverThemes=[
  ['#173747','#527b86','#d8e7e4'],['#252b47','#6776ac','#e5e9ff'],
  ['#463329','#a77950','#f9e6bf'],['#202c37','#6a8597','#f3f4f2'],
  ['#382c3f','#81618d','#f7e7fa'],['#254039','#6b9b85','#effbea'],
  ['#452d33','#aa6e72','#fcebe9'],['#292f4b','#63729c','#eef2fa']
];
function validCoverUrl(value){
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&url.username===''&&url.password===''&&url.href.length<2048?url.href:null;
  }catch{return null}
}
function bookCoverTheme(b){
  let code=0;
  for(const ch of (b.title||''))code=(code*31+ch.charCodeAt(0))|0;
  return coverThemes[Math.abs(code)%coverThemes.length];
}
// Localized aliases are display metadata only. Use exact normalized source
// titles; never change the source title, identity, cache or reading position.
function bookTitleKey(title){
  return String(title||'').normalize('NFKC').replace(/\s+/gu,'').trim();
}
const libraryVietnameseTitles=new Map([
  ['末世重生：我靠先知横扫一切','Trọng Sinh Mạt Thế: Biết Trước Tương Lai, Quét Ngang Tất Cả'],
  ['末世重生：我靠先知橫掃一切','Trọng Sinh Mạt Thế: Biết Trước Tương Lai, Quét Ngang Tất Cả'],
  ['机甲时代：我觉醒了古武系统','Cơ Giáp Võ Thần: Từ Khoáng Tinh Bắt Đầu'],
  ['機甲時代：我覺醒了古武系統','Cơ Giáp Võ Thần: Từ Khoáng Tinh Bắt Đầu'],
  ['序列公路求生：我在末日升级物资','Danh Sách Đường Cái Cầu Sinh: Ta Tại Tận Thế Thăng Cấp Vật Tư'],
  ['序列公路求生：我在末日升級物資','Danh Sách Đường Cái Cầu Sinh: Ta Tại Tận Thế Thăng Cấp Vật Tư']
].map(([source,title])=>[bookTitleKey(source),title]));
function bookOriginalTitle(b){
  // Chapter import uses webpage document.title for new books. Strip chapter
  // prefix so the library groups by work title rather than current chapter.
  return String(b.title||'Truyện chưa đặt tên').replace(/^Chương\s*\d+[^-–|]*[-–|]\s*/i,'').trim();
}
function bookDisplayTitle(b){
  if(typeof b.libraryTitle==='string'&&b.libraryTitle.trim())return b.libraryTitle.trim();
  const original=bookOriginalTitle(b);
  return libraryVietnameseTitles.get(bookTitleKey(original))||original;
}
// Cover thumbnails are persisted with book metadata for offline library use.
function safeCoverData(value){
  return typeof value==='string'&&value.length<160000&&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)?value:null;
}
window.hbookCoverUpdated=id=>{
  const book=books.find(x=>x.id===id);
  if(!book)return;
  save();
  if(!$('library').classList.contains('hidden'))renderBooks();
  if(!$('home').classList.contains('hidden'))window.HbookShell?.renderHome();
};
window.hbookApplyWebCoverBase64=encoded=>{
  try{
    const json=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))));
    const slug=String(json.slug||'');
    const cover=safeCoverData(json.data);
    if(!cover)return;
    let changed=false;
    for(const book of books){
      if(book.type==='epub'||novelSlugFromURL(book.url)!==slug)continue;
      if(book.coverData===cover)continue;
      book.coverData=cover;
      changed=true;
    }
    if(changed){
      save();
      if(!$('library').classList.contains('hidden'))renderBooks();
      if(!$('home').classList.contains('hidden'))window.HbookShell?.renderHome();
    }
  }catch(error){console.warn('Hbook cover import:',error)}
};
window.hbookAIGetActive=()=>active();
window.hbookAIReaderVisible=()=>!$('reader').classList.contains('hidden');
window.hbookAIGetPrefs=()=>settings.epubAI||{};
window.hbookAISetPrefs=change=>{
  const current=settings.epubAI||{};
  settings.epubAI={...current,...change};
  saveSettings();
};
window.hbookAIGetGlossary=()=>dictionary?.enabled&&Array.isArray(dictionary.rules)?dictionary.rules:[];
window.hbookAICloseReaderMenu=()=>{menu(false);$('epubToc').classList.add('hidden');};
window.hbookDisplayBookTitle=bookDisplayTitle;
function readerSettingsVisible(){return ['readerMenu','epubToc','fanqieScreen','epubAIScreen'].some(id=>!$(id).classList.contains('hidden'));}
function hideReaderSettingsPanels(){
  menu(false);$('epubToc').classList.add('hidden');
  window.HbookEpub?.closeCatalog?.();window.HbookEpub?.suspendConfig?.();
}
function mayLeaveReaderSettings(){return window.HbookEpub?.finishConfig?.()!==false;}
function closeReaderSettings(){
  if(!mayLeaveReaderSettings())return false;
  hideReaderSettingsPanels();return true;
}
function syncReaderSettingsTabs(){
  const reading=window.hbookAIReaderVisible(),book=active();
  for(const btn of document.querySelectorAll('[data-settings-tab]')){
    const tab=btn.dataset.settingsTab;
    btn.disabled=!book||(tab==='toc'?!readerCatalogKind(book):!reading);
  }
}
window.hbookMayLeaveSettings=mayLeaveReaderSettings;
window.hbookCloseSettings=closeReaderSettings;
window.hbookPrepareCatalog=()=>{menu(false);$('epubToc').classList.add('hidden');window.HbookEpub?.suspendConfig?.();syncReaderSettingsTabs();};
function selectReaderSettingsTab(tab){
  if(!active())return;
  if(tab==='toc'&&!readerCatalogKind(active()))return;
  if(tab!=='toc'&&!window.hbookAIReaderVisible())return;
  hideReaderSettingsPanels();
  if(tab==='appearance')menu(true);
  else if(tab==='toc')readerTableOfContents();
  else if(tab==='translate')window.HbookEpub?.openConfig?.();
  syncReaderSettingsTabs();
}
function toggleReaderSettings(){
  if(readerSettingsVisible())closeReaderSettings();
  else selectReaderSettingsTab('appearance');
}
function hbookEpubNotice(err){alert('Hbook: '+(err?.message||String(err)));}
window.hbookFanqieUpdated=()=>{save();if(!$('library').classList.contains('hidden'))renderBooks();};
window.hbookAddEpub=(book,openAfter=true)=>{
  books.unshift(book);
  save();
  renderBooks();
  if(openAfter)openBook(book.id);
};
window.hbookRenderEpub=(book,atEnd,restorePosition)=>{
  activeId=book.id;
  show('reader');syncReaderSettingsTabs();
  $('readerCaption').textContent=book.chapter||book.title;
  save();
  setAppearance();
  requestAnimationFrame(()=>{
    paginate();
    setPage(restorePosition?Math.min(book.position||0,pages-1):(atEnd?pages-1:0));
  });
};
// One catalog button routes by the active book, not its displayed chapter title.
function readerCatalogKind(book){
  if(!book)return null;
  if(book.type==='epub')return isOnlineBook(book)?'online':'epub';
  const p=sourceProfile(book.url);
  return p&&['webtruyendich','truyendichai'].includes(p.source)?'legacy':null;
}
function readerTableOfContents(){
  const book=active(),kind=readerCatalogKind(book);
  if(!kind)return;
  menu(false);
  if(kind==='epub'||kind==='online'){epubTableOfContents();return;}
  const handler=window.webkit?.messageHandlers?.autoReaderUI;
  if(handler)handler.postMessage({action:'catalog',url:book.url});
  else openOriginal(sourceProfile(book.url).root);
}
function epubTableOfContents(){
  const book=active();if(book?.type!=='epub')return;
  if(isOnlineBook(book)){HbookEpub.fanqieCatalog(book);return;}
  const host=$('epubTocList'),tabs=$('epubTocTabs');
  const all=book.epubChapters.map((c,i)=>({c,i}));
  let pages=HbookEpub.chapterPages(all);
  $('epubTocTitle').textContent=bookDisplayTitle(book);
  $('epubTocSearch').value='';
  const source=$('epubTocSource');source.hidden=!book.url;source.onclick=()=>openOriginal(book.url);
  $('epubToc').classList.remove('hidden');
  const render=(page,focusCurrent=false)=>{
    host.replaceChildren();
    HbookEpub.renderChapterTabs(tabs,pages,page,i=>render(i));
    let current=null;
    for(const {c:chapter,i} of pages[page]?.rows||[]){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=(!book.aiReadOriginal&&book.epubEdits?.[i]?.translated&&book.epubEdits[i].title)||chapter.title||('Phần '+(i+1));
      button.className='epub-toc-entry'+(i===book.epubIndex?' current':'');
      if(i===book.epubIndex)current=button;
      button.onclick=async()=>{
        if(!closeReaderSettings())return;
        try{await HbookEpub.jump(book,i)}catch(e){hbookEpubNotice(e)}
      };
      host.append(button);
    }
    host.scrollTop=focusCurrent&&current?Math.max(0,current.offsetTop-94):0;
  };
  $('epubTocSearch').oninput=()=>{
    const q=$('epubTocSearch').value.trim().toLowerCase();
    const rows=all.filter(({c,i})=>!q||(/^\d+$/.test(q)?Number((String(c.title||'')+' '+String(book.epubEdits?.[i]?.title||'')).match(/(?:第\s*|Chương\s*)(\d+)/iu)?.[1])===Number(q):(String(c.title||'')+' '+String(book.epubEdits?.[i]?.title||'')).toLowerCase().includes(q)));
    pages=HbookEpub.chapterPages(rows);render(0);
  };
  $('epubTocLatest').onclick=()=>{if(!all.length||!closeReaderSettings())return;HbookEpub.jump(book,all.length-1).catch(hbookEpubNotice);};
  render(HbookEpub.chapterPageFor(pages,book.epubIndex??0),true);
}
function deleteLibraryBook(id){
  const b=books.find(item=>item.id===id);
  if(!b)return;
  const name=bookDisplayTitle(b);
  if(!confirm('Xóa “'+name+'” khỏi thư viện Hbook?\nCác chương đã tải và tiến độ của truyện này cũng sẽ bị xóa.'))return;
  if(b.type==='epub')HbookEpub?.remove(b);
  books=books.filter(item=>item.id!==id);
  if(activeId===id)activeId=null;
  if(formId===id)formId=null;
  save();
  renderBooks();
  show('library');
}
function libraryBookSource(b){
  if(!b||b.type==='epub'&&!isOnlineBook(b))return null;
  if(isOnlineBook(b))return onlineBookProfile(b.url)?.root||null;
  const source=sourceProfile(b.url);
  return source&&source.source!=='fanqie'?source.root:null;
}
function libraryBookSummary(b){
  const total=Array.isArray(b.epubChapters)&&b.epubChapters.length>0?b.epubChapters.length:null;
  const index=total?Math.min(total-1,Math.max(0,Math.floor(Number(b.epubIndex)||0))):null;
  const pageCount=Number(b.readPageCount)||0;
  const fraction=pageCount>0?Math.max(0,Math.min(1,(Math.max(0,Number(b.position)||0)+1)/pageCount)):0;
  const percent=total?Math.min(100,Math.floor(100*(index+fraction)/total)):null;
  const translated=total?Object.entries(b.epubEdits||{}).filter(([k,v])=>/^\d+$/.test(k)&&Number(k)<total&&v?.translated===true).length:null;
  const source=libraryBookSource(b);
  const author=String(b.libraryAuthor??b.author??b.fanqieAuthor??'').trim();
  const type=b.type==='epub'?(isOnlineBook(b)?'Truyện trực tuyến':'EPUB'):(source?'Truyện trực tuyến':'Văn bản');
  let lastRead='';
  const timestamp=Number(b.lastReadAt);
  if(Number.isFinite(timestamp)&&timestamp>0)try{lastRead=new Date(timestamp).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'});}catch{}
  return {total,index,percent,translated,source,author,type,lastRead};
}
function makeLibraryCover(b,summary=null){
  const cover=document.createElement('span');cover.className='cover';
  const colors=bookCoverTheme(b);
  cover.style.setProperty('--cover-a',colors[0]);cover.style.setProperty('--cover-b',colors[1]);cover.style.setProperty('--cover-text',colors[2]);
  const glyph=document.createElement('span');glyph.className='cover-glyph';glyph.textContent='✦';
  const name=document.createElement('span');name.className='cover-name';name.textContent=bookDisplayTitle(b);
  const tag=document.createElement('span');tag.className='cover-tag';tag.textContent=isOnlineBook(b)?(b.source==='fanqie'?'FANQIE':b.source==='ixdzs'?'IXDZS':b.source==='extension'?'EXT':'WEB'):(b.type==='epub'?'EPUB':'HBOOK');
  cover.append(glyph,name,tag);
  const url=safeCoverData(b.coverData)||validCoverUrl(b.coverUrl);
  if(url){
    const image=document.createElement('img');image.className='cover-photo';image.alt='';
    image.loading='lazy';image.referrerPolicy='no-referrer';image.src=url;
    image.onerror=()=>image.remove();cover.append(image);
  }else if(summary&&b.type==='epub'&&window.HbookEpub?.ensureCover)window.HbookEpub.ensureCover(b);
  if(summary?.percent!=null){
    const progress=document.createElement('span');progress.className='book-percent';progress.textContent=summary.percent+'%';
    progress.title='Vị trí theo mục lục, không phải số chương đã đọc';cover.append(progress);
  }
  return cover;
}
let bookInfoId=null,bookInfoAnchor=null;
function closeBookInfo(restoreFocus=true){
  const overlay=$('bookInfoOverlay');if(!overlay)return;
  const anchor=bookInfoAnchor;bookInfoId=null;bookInfoAnchor=null;
  overlay.classList.add('hidden');
  $('bookInfoEditForm').classList.add('hidden');$('bookInfoActions').classList.remove('hidden');
  if(restoreFocus&&anchor?.isConnected)anchor.focus?.({preventScroll:true});
}
function selectedInfoBook(){return books.find(b=>b.id===bookInfoId);}
function renderBookInfo(b){
  const s=libraryBookSummary(b);
  $('bookInfoTitle').textContent=bookDisplayTitle(b);
  $('bookInfoAuthor').textContent=s.author||'Chưa có thông tin tác giả';
  $('bookInfoType').textContent=s.type;
  $('bookInfoCover').replaceChildren(makeLibraryCover(b));
  const details=$('bookInfoDetails');details.replaceChildren();
  const rows=[['Chương đang mở',b.chapter||'Chưa đọc'],['Mục lục',s.total==null?'Chưa xác định':s.total.toLocaleString('vi-VN')+' mục']];
  if(bookOriginalTitle(b)!==bookDisplayTitle(b))rows.unshift(['Tên gốc',bookOriginalTitle(b)]);
  if(s.percent!=null)rows.push(['Vị trí theo mục lục',s.percent+'%']);
  if(s.translated!=null)rows.push(['Bản dịch đã lưu',s.translated.toLocaleString('vi-VN')+' chương']);
  if(s.lastRead)rows.push(['Mở gần nhất',s.lastRead]);
  if(s.source)rows.push(['Nguồn',new URL(s.source).hostname]);
  for(const [label,value] of rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;details.append(dt,dd);}
  $('bookInfoSource').classList.toggle('hidden',!s.source);
}
function openBookInfo(id,anchor=null){
  const b=books.find(x=>x.id===id);if(!b)return;
  bookInfoId=id;bookInfoAnchor=anchor;
  $('bookInfoEditForm').classList.add('hidden');$('bookInfoActions').classList.remove('hidden');
  renderBookInfo(b);$('bookInfoOverlay').classList.remove('hidden');
  $('bookInfoClose').focus?.({preventScroll:true});
}
function beginBookInfoEdit(){
  const b=selectedInfoBook();if(!b)return;
  $('bookInfoTitleInput').value=bookDisplayTitle(b);
  $('bookInfoAuthorInput').value=libraryBookSummary(b).author;
  $('bookInfoActions').classList.add('hidden');$('bookInfoEditForm').classList.remove('hidden');
  $('bookInfoTitleInput').focus?.();
}
function applyBookInfoEdit(b,title,author){
  const clean=String(title||'').trim();
  if(!clean||clean.length>500||String(author||'').length>200)return false;
  // Display-only metadata: never rewrite source identity, chapters or cache.
  b.libraryTitle=clean;b.libraryAuthor=String(author||'').trim();
  return true;
}
// Use saved reading timestamps, not chapter number or time added.
function sortRecentLibrary(items){
  const time=b=>{const n=Number(b.lastReadAt);return Number.isFinite(n)&&n>0?n:0;};
  return items.map((book,index)=>({book,index,time:time(book)}))
    .sort((a,b)=>b.time-a.time||a.index-b.index).map(x=>x.book);
}
function renderBooks(){
  const host=$('books');host.replaceChildren();
  const query=libraryQuery.trim().toLocaleLowerCase('vi');
  // Reading history and offline caches are independent of explicit shelf membership.
  const shelf=books.filter(b=>b.inLibrary!==false);
  let visible=shelf.filter(b=>(bookDisplayTitle(b)+' '+(b.title||'')+' '+(b.chapter||'')+' '+(b.libraryAuthor??b.author??b.fanqieAuthor??'')).toLocaleLowerCase('vi').includes(query));
  if(librarySort==='recent')visible=sortRecentLibrary(visible);
  $('librarySortBtn').setAttribute('aria-pressed',String(librarySort==='recent'));
  if(!visible.length){
    const empty=document.createElement('p');empty.className='library-empty';
    empty.textContent=shelf.length?'Không tìm thấy truyện phù hợp.':'Thư viện trống. Bấm ＋ để thêm truyện.';
    host.append(empty);return;
  }
  for(const b of visible){
    const row=document.createElement('article');row.className='book';
    const read=document.createElement('button');read.type='button';read.className='book-open';read.setAttribute('aria-label','Đọc '+bookDisplayTitle(b));
    const cover=makeLibraryCover(b,libraryBookSummary(b));
    const info=document.createElement('span');info.className='book-meta';
    const title=document.createElement('span');title.className='book-title';title.textContent=bookDisplayTitle(b);title.title=bookDisplayTitle(b);
    const sub=document.createElement('span');sub.className='book-chapter';sub.textContent=libraryBookSummary(b).author||' ';sub.title=libraryBookSummary(b).author;
    info.append(title,sub);read.append(cover,info);read.onclick=()=>openBook(b.id);
    const more=document.createElement('button');more.type='button';more.className='book-more-btn';more.title='Thông tin truyện';
    const symbol=document.createElement('span');symbol.className='book-info-symbol';symbol.textContent='i';symbol.setAttribute('aria-hidden','true');more.append(symbol);
    more.setAttribute('aria-label','Thông tin '+bookDisplayTitle(b));more.setAttribute('aria-haspopup','dialog');
    more.onclick=e=>{e.stopPropagation();openBookInfo(b.id,more);};
    // A direct sibling avoids the legacy div minimum-width rule and nested buttons.
    row.append(read,more);host.append(row);
  }
}
function edit(id){
  formId=id;
  const b=books.find(x=>x.id===id);
  $('urlInput').value=b?.url||'';
  $('titleInput').value=b?.title||'';
  $('chapterInput').value=b?.chapter||'';
  $('bodyInput').value=b?.body||'';
  $('coverInput').value=b?.coverUrl||'';
  $('removeBtn').classList.add('hidden');
  show('form');
}
// Each supported site has its own URL profile. Never collapse books from
// different hosts even if their novel slugs are identical.
function sourceProfile(link){
  try{
    const u=new URL(link);
    if(u.protocol!=='https:'||u.username||u.password)return null;
    const seg=u.pathname.split('/').filter(Boolean);
    if(['fanqienovel.com','www.fanqienovel.com'].includes(u.hostname)&&!u.port&&seg.length===2&&seg[0]==='page'&&/^\d{10,30}$/.test(seg[1]))return {source:'fanqie',id:seg[1],host:'fanqienovel.com',root:'https://fanqienovel.com/page/'+seg[1],chapter:false};
    if(['webtruyendich.com','www.webtruyendich.com'].includes(u.hostname)
        &&seg[0]==='truyen'&&seg[1]){
      return {source:'webtruyendich',id:seg[1],host:u.hostname,
        root:'https://'+u.hostname+'/truyen/'+seg[1],chapter:/\/chuong-\d+/i.test(u.pathname)};
    }
    if(['truyendichai.top','www.truyendichai.top'].includes(u.hostname)
        &&seg[0]&&seg[0].length>1&&!['tim-kiem','the-loai','dang-nhap'].includes(seg[0])){
      return {source:'truyendichai',id:seg[0],host:u.hostname,
        root:'https://'+u.hostname+'/'+seg[0],
        chapter:seg.length>=3&&/^chuong-\d+/i.test(seg[2])};
    }
  }catch{}
  return null;
}
function novelSlugFromURL(link){
  const p=sourceProfile(link);
  return p ? p.source+':'+p.id : null;
}
function novelNameFromURL(link){
  const p=sourceProfile(link);
  return p ? p.id.split('-').filter(Boolean).map(x=>x.charAt(0).toLocaleUpperCase('vi')+x.slice(1)).join(' ') : 'Truyện mới';
}
// Accept public HTTPS novel URLs independently of the legacy Vietnamese importer.
function onlineBookProfile(link){
  try{
    const u=new URL(link),host=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||! /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(host)||/\.(?:localhost|local|lan|home|internal|onion)$/i.test(host))return null;
    u.hash='';
    const fq=/^\/page\/(\d{10,30})\/?$/.exec(u.pathname);
    if(['fanqienovel.com','www.fanqienovel.com'].includes(host)&&fq)return {source:'fanqie',id:fq[1],root:'https://fanqienovel.com/page/'+fq[1]};
    const ix=/^\/read\/(\d+)\/(?:p\d+\.html)?$/.exec(u.pathname);
    if(['ixdzs.tw','www.ixdzs.tw'].includes(host)&&ix)return {source:'ixdzs',id:ix[1],root:'https://ixdzs.tw/read/'+ix[1]+'/'};
    return {source:'webcn',id:u.href,root:u.href};
  }catch{return null;}
}
function isOnlineBook(b){return !!b&&b.type==='epub'&&['fanqie','ixdzs','webcn','extension'].includes(b.source);}
function persistForm(){
  const url=$('urlInput').value.trim();
  const legacy=sourceProfile(url),p=onlineBookProfile(url);
  if(p&&(!legacy||legacy.source==='fanqie'||p.source==='ixdzs')){
    let b=books.find(x=>isOnlineBook(x)&&x.source===p.source&&(x.onlineId||x.fanqieId)===p.id);
    if(!b){b={id:crypto.randomUUID?.()||('web-'+Date.now()),type:'epub',source:p.source,onlineId:p.id,url:p.root,title:new URL(p.root).hostname,chapter:'',body:'',position:0,epubIndex:0,epubChapters:[],fanqieOriginals:{},aiGlossaryEnabled:true};books.unshift(b);}
    save();renderBooks();show('library');HbookEpub.fanqieCatalog(b);return;
  }
  const slug=novelSlugFromURL(url);
  if(!slug||!legacy||legacy.source==='fanqie'){
    alert('Hãy nhập liên kết HTTPS của truyện. Nguồn có mục lục/nội dung công khai sẽ được thử tải.');return;
  }
  let b=books.find(x=>x.id===formId && x.type!=='epub');
  if(!b)b=books.find(x=>x.type!=='epub'&&novelSlugFromURL(x.url)===slug);
  // Preserve the current downloaded chapter and reading position until the
  // source has actually supplied a different chapter. A novel URL is a catalog.
  const sameCachedChapter=!!(b?.body?.trim() && b.url===url && sourceProfile(url)?.chapter);
  if(!b){
    b={id:crypto.randomUUID?.()||String(Date.now()),
       title:novelNameFromURL(url),url,chapter:'',body:'',
       position:0,chapterCache:{}};
    books.unshift(b);
  }else if(!b.url || !b.body?.trim()){
    b.url=url;
  }
  save();renderBooks();show('library');
  if(sameCachedChapter)openBook(b.id);
  else openOriginal(url);
}
function openOriginal(url){if(!url){alert('Truyện này chưa có URL.');return}if(onlineBookProfile(url)&&(!sourceProfile(url)||sourceProfile(url)?.source==='fanqie')){HbookEpub.fanqieOpenWebsite(url);return;}window.open(url,'_blank','noopener,noreferrer')}

function importFromClipboardText(value){
  // Local app only: accept a raw encoded import token, never navigate to GitHub Pages.
  const data=String(value||'').trim();
  let encoded=data;
  if(data.startsWith('#import='))encoded=data.slice('#import='.length);
  if(!/^[A-Za-z0-9_+\/=\-]+$/.test(encoded)||!encoded){alert('Dữ liệu chương không hợp lệ.');return}
  location.hash='#import='+encoded;
  receiveChapterFromHash();
}
function validChapterLink(link){try{const u=new URL(link);return sourceProfile(u.href)?.chapter?u.href:null}catch{return null}}
function importChapterPacket(p){const u=new URL(p.url);if(!sourceProfile(p.url)?.chapter)throw Error('Nguồn truyện không được hỗ trợ');if(typeof p.body!=='string'||p.body.trim().length<100||p.body.length>200000)throw Error('Nội dung chương không hợp lệ');const chapterBody=stripWebsiteFooter(p.body);let b=books.find(x=>novelSlugFromURL(x.url)===novelSlugFromURL(p.url));if(!b){b={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:p.bookTitle||p.title||novelNameFromURL(p.url),url:p.url,chapter:p.chapter||'Chương mới',body:chapterBody,position:0,chapterCache:{},nextUrl:validChapterLink(p.nextUrl),prevUrl:validChapterLink(p.prevUrl),coverUrl:validCoverUrl(p.coverUrl)};books.unshift(b)}else{if(p.bookTitle&&(b.title==='Truyện mới'||b.title===novelNameFromURL(b.url)))b.title=p.bookTitle;b.chapterCache=b.chapterCache||{};if(b.body&&b.url&&b.url!==p.url)b.chapterCache[b.url]={chapter:b.chapter,body:b.body,nextUrl:b.nextUrl||null,prevUrl:b.prevUrl||null};b.url=p.url;b.chapter=p.chapter||'Chương mới';b.body=chapterBody;b.position=0;b.nextUrl=validChapterLink(p.nextUrl);b.prevUrl=validChapterLink(p.prevUrl);b.coverUrl=validCoverUrl(p.coverUrl)||b.coverUrl||null}save();renderBooks();openBook(b.id)}
// Native Vibook receives chapter text directly through the local WKWebView.
// Keep existing validation, caching, positions and dictionary behavior.
window.vibookImportChapter = function(packet){ importChapterPacket(packet); return true; };
function receiveChapterFromHash(){const hash=location.hash;if(!hash.startsWith('#import='))return;try{const token=hash.slice(8).replace(/-/g,'+').replace(/_/g,'/');const bin=atob(token);const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));const p=JSON.parse(new TextDecoder().decode(bytes));importChapterPacket(p);history.replaceState(null,'',location.pathname+location.search)}catch(e){history.replaceState(null,'',location.pathname+location.search);alert('Không nhập được chương: '+e.message)}}
window.addEventListener('message',event=>{if(event.source!==window||event.origin!==location.origin||event.data?.type!=='TR_EXTENSION_CHAPTER')return;try{importChapterPacket(event.data.payload);window.postMessage({type:'TR_READER_IMPORTED',url:event.data.payload.url},'*')}catch(e){console.warn('Import failed',e);window.postMessage({type:'TR_READER_IMPORT_ERROR',message:String(e.message)},'*')}});

function openBook(id){const b=books.find(x=>x.id===id);if(!b)return;activeId=id;if(b.type==='epub'){HbookEpub.open(b).catch(hbookEpubNotice);return}if(!b.body.trim()){if(b.url){openOriginal(b.url)}else{edit(id)}return}show('reader');$('readerCaption').textContent=b.chapter||b.title;setAppearance();requestAnimationFrame(()=>{paginate();setPage(Math.min(b.position||0,pages-1));document.fonts?.ready.then(()=>{if(activeId===id&&!$('reader').classList.contains('hidden'))paginate()})})}
function cleanText(s){return s.replace(/\r\n?/g,'\n').trim()}

function stripWebsiteFooter(value){
  const text=cleanText(String(value||''));
  // Only remove a site notice at the very end; never cut ordinary story text.
  const lines=text.split(/\n+/);
  let cut=-1;
  const notice=/^không tìm thấy chương nào khớp với từ khóa\b/iu;
  for(let i=Math.max(0,lines.length-9);i<lines.length;i++){
    if(!notice.test(lines[i].trim()))continue;
    const tail=lines.slice(i+1).join(' ').toLocaleLowerCase('vi');
    if(/chưa có quy tắc đổi tên|tùy chỉnh bố cục|tải về ảnh chất lượng cao|đánh giá giúp cộng đồng|chọn truyện chất lượng/.test(tail)){
      cut=i;break;
    }
  }
  if(cut!==-1)return lines.slice(0,cut).join('\n').trim();
  // Some chapters contain only the promotional block, without the search notice.
  const promoStart=lines.findIndex((line,i)=>i>=lines.length-5 &&
    /^tùy chỉnh bố cục và tải về ảnh chất lượng cao[.!]?$/iu.test(line.trim()));
  if(promoStart!==-1 && /đánh giá giúp cộng đồng|chọn truyện chất lượng/i.test(lines.slice(promoStart+1).join(' ')))
    return lines.slice(0,promoStart).join('\n').trim();
  return text;
}

const DICTIONARY_STORE='truyen-reader-global-dictionary-v1';
const DICTIONARY_DEFAULT={enabled:false,rules:[]};
let dictionary=load(DICTIONARY_STORE,DICTIONARY_DEFAULT);
// Existing dictionaries retain all rules. Dialogue protection defaults ON,
// including when the saved schema predates this feature.
if(typeof dictionary.protectDialogue!=='boolean')dictionary.protectDialogue=true;
const HBOOK_NARRATION_PRONOUNS=[
  {from:'anh ấy',to:'hắn'},
  {from:'anh ta',to:'hắn ta'},
  {from:'anh',to:'hắn'}
];
const HBOOK_PRONOUN_KEYS=new Set(HBOOK_NARRATION_PRONOUNS.map(r=>r.from));
if(!Array.isArray(dictionary.rules))dictionary.rules=[];
const legacyCount=dictionary.rules.length;
dictionary.rules=dictionary.rules.filter(r=>!HBOOK_PRONOUN_KEYS.has(String(r.from||'').trim().normalize('NFC').toLocaleLowerCase('vi')));
if(dictionary.rules.length!==legacyCount){
  const value=JSON.stringify(dictionary);
  vibookBackup(DICTIONARY_STORE,value);
  writeLocal(DICTIONARY_STORE,value);
}
function escapeRule(text){return text.replace(/[.*+?^${}()|[\]\\]/g, c=>'\\'+c)}
function compiledRules(){
  const seen=new Set(),rules=[];
  for(const r of (Array.isArray(dictionary.rules)?dictionary.rules:[]).slice(0,200)){
    const from=String(r.from||'').trim().normalize('NFC');
    const to=String(r.to||'').trim().normalize('NFC');
    const key=from.toLocaleLowerCase('vi');
    if(!from||!to||from.length>120||to.length>120||seen.has(key))continue;
    seen.add(key);rules.push({from,to,key});
  }
  rules.sort((a,b)=>[...b.from].length-[...a.from].length);
  return rules;
}
const COMMON_PRONOUNS=new Set(['hắn','hắn ta','nàng','nàng ta','gã','lão','y','ta','ngươi','anh','anh ấy','cô','cô ấy','chị','ông','bà','nó','họ','bọn họ','chàng','cậu','em','tôi','mình','thiếp']);
function adaptCase(original,replacement,sourcePrefix){
  // Pronouns follow Vietnamese sentence casing, NOT capitalization of the
  // original translation or capitalization typed into a dictionary rule.
  const normalized=replacement.toLocaleLowerCase('vi');
  if(COMMON_PRONOUNS.has(normalized)){
    const before=sourcePrefix.slice(-240);
    const startsSentence=/(?:^|[.!?…。！？]\s*|\n\s*\n)[\s"'“”‘’(\[–—-]*$/u.test(before);
    const value=normalized;
    if(!startsSentence)return value;
    const chars=[...value];
    return (chars[0]||'').toLocaleUpperCase('vi')+chars.slice(1).join('');
  }
  // Terms and proper names keep the exact casing configured by the reader.
  return replacement;
}
// Mark quoted speech and dash-led dialogue in the ORIGINAL chapter, before
// replacing any words. This protects forms of "anh" used as direct address.
// Positions use UTF-16 offsets to match String.replace callbacks.
function dialogueMask(text){
  const mask=new Uint8Array(text.length);
  let opener=null;
  const closers={'"':'"','“':'”','«':'»','„':'“','‘':'’','「':'」','『':'』'};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(opener!==null){
      mask[i]=1;
      if(c===opener)opener=null;
      continue;
    }
    if(Object.prototype.hasOwnProperty.call(closers,c)){
      opener=closers[c];
      mask[i]=1;
    }
  }
  // Vietnamese dialogue is also sometimes written as: — Anh đi đâu?
  // Mark only lines beginning with a dialogue dash (not dashes mid-sentence).
  const lines=/[^\n]*(?:\n|$)/g;
  for(const match of text.matchAll(lines)){
    const line=match[0];
    if(/^\s*[—–]\s*\S/u.test(line)){
      const start=match.index;
      for(let i=start;i<start+line.length;i++)mask[i]=1;
    }
  }
  return mask;
}
function isDialoguePronounRule(rule){
  // Limit the context-aware exception to directly addressed "anh" forms.
  // Longer phrases/technical names still use ordinary dictionary replacement.
  return /^(?:anh|anh ấy|anh ta)$/iu.test(rule.key)
    && COMMON_PRONOUNS.has(rule.to.toLocaleLowerCase('vi'));
}
// Common Vietnamese compounds and kinship titles in which "anh" is not a
// replaceable third-person pronoun. Check whole next words, never a prefix.
// Whitelist entire next words: "anh" may be part of a fixed expression,
// a family title, or the name of a person. Do not replace those occurrences.
const HBOOK_ANH_COMPOUNDS=new Set([
  // Literary/Sino-Vietnamese and other established compounds
  'hùng','linh','tài','hào','kiệt','dũng','thư','tú','minh',
  'tuấn','hoa','khí','phong','đào','thảo','túc','vũ',
  'văn','ngữ','quốc',
  // Relationships and noun phrases (not third-person standalone "anh")
  'em','chị','trai','rể','họ','ruột','nuôi','cả','hai','ba','tư','út',
  'chàng','bạn','lính','thợ'
]);
const HBOOK_ANH_PRECEDING_COMPOUNDS=new Set(['tinh','quần']);
const HBOOK_ANH_PROFESSION_PHRASES=new Set([
  'bác sĩ','cảnh sát','tài xế','nhân viên','thanh niên'
]);
function isProtectedAnhCompound(input,pos,length){
  const next=/^\s+([\p{L}\p{M}]+)/u.exec(input.slice(pos+length));
  if(next){
    const word=next[1].normalize('NFC').toLocaleLowerCase('vi');
    if(HBOOK_ANH_COMPOUNDS.has(word))return true;
    // "anh Tường", "anh Trần": a title followed by a proper name.
    if(/^\p{Lu}/u.test(next[1]))return true;
    const two=/^\s+([\p{L}\p{M}]+)\s+([\p{L}\p{M}]+)/u.exec(input.slice(pos+length));
    if(two&&HBOOK_ANH_PROFESSION_PHRASES.has(
      (two[1]+' '+two[2]).normalize('NFC').toLocaleLowerCase('vi')))return true;
  }
  const prior=/([\p{L}\p{M}]+)\s+$/u.exec(input.slice(0,pos));
  if(!prior)return false;
  const preceding=prior[1].normalize('NFC').toLocaleLowerCase('vi');
  if(HBOOK_ANH_PRECEDING_COMPOUNDS.has(preceding))return true;
  // Vietnamese personal names: surname/given-name sequence such as
  // "Dương Anh", "Nguyễn Văn Anh", "Trần Anh". This is not a pronoun.
  // Require the original 'Anh' AND preceding name component to be uppercase.
  // Avoid rewriting "Dương Anh" into "Dương hắn" in the reader display.
  const current=input.slice(pos,pos+length);
  if(current==='Anh'&&/^\p{Lu}/u.test(prior[1]))return true;
  return false;
}
function replaceForDisplay(text,includeNarration=true){
  // Manual terms work on every Vietnamese translation. AI chapters already
  // have contextual pronouns; do not apply the built-in narrator heuristic there.
  const builtin=includeNarration?HBOOK_NARRATION_PRONOUNS.map(r=>({...r,key:r.from,kind:'pronoun'})):[];
  const terms=dictionary.enabled?compiledRules().map(r=>({...r,kind:'term'})):[];
  const rules=[...builtin,...terms].sort((a,b)=>[...b.from].length-[...a.from].length);
  if(!rules.length)return text;
  const lookup=new Map(rules.map(r=>[r.key,r]));
  const exp=new RegExp(rules.map(r=>escapeRule(r.from)).join('|'),'giu');
  const dialogue=includeNarration&&dictionary.protectDialogue!==false?dialogueMask(text):null;
  return text.replace(exp,(match,pos,input)=>{
    const before=pos>0?(Array.from(input.slice(0,pos)).at(-1)||''):'';
    const after=Array.from(input.slice(pos+match.length))[0]||'';
    if((before&&/[\p{L}\p{M}\p{N}_]/u.test(before))||
       (after&&/[\p{L}\p{M}\p{N}_]/u.test(after)))return match;
    const rule=lookup.get(match.toLocaleLowerCase('vi'));
    if(!rule)return match;
    if(rule.kind==='pronoun'&&rule.key==='anh'&&isProtectedAnhCompound(input,pos,match.length))return match;
    if(dialogue&&rule.kind==='pronoun'){
      for(let i=pos;i<pos+match.length;i++)if(dialogue[i])return match;
    }
    return adaptCase(match,rule.to,input.slice(0,pos));
  });
}
function dictionaryRow(from='',to=''){
  const row=document.createElement('div');row.className='dictionary-row';
  const before=document.createElement('input'),after=document.createElement('input'),remove=document.createElement('button');
  before.placeholder='Từ/cụm gốc';after.placeholder='Thay bằng';
  before.value=from;after.value=to;before.maxLength=120;after.maxLength=120;
  remove.type='button';remove.textContent='×';remove.title='Xóa quy tắc';
  remove.onclick=()=>row.remove();
  row.append(before,after,remove);$('dictionaryRules').append(row);
}
function openDictionary(){
  $('readerMenu').classList.add('hidden');
  const host=$('dictionaryRules');host.replaceChildren();
  $('dictionaryEnabled').checked=!!dictionary.enabled;
  $('dictionaryProtectDialogue').checked=dictionary.protectDialogue!==false;
  for(const rule of (dictionary.rules||[]))dictionaryRow(rule.from,rule.to);
  $('dictionaryScreen').classList.remove('hidden');
}
function closeDictionary(){
  // iOS Safari auto-zooms focused inputs below 16px. Release focus before
  // removing the modal, so the reader does not inherit its zoomed viewport.
  const focused=document.activeElement;
  if(focused&&typeof focused.blur==='function')focused.blur();
  $('dictionaryScreen').classList.add('hidden');
  window.HbookShell?.restoreSharedDictionary();
  window.scrollTo(0,0);
}
function saveDictionary(){
  const rules=[...$('dictionaryRules').children].map(row=>({from:row.children[0].value.trim(),to:row.children[1].value.trim()}));
  if(rules.some(r=>HBOOK_PRONOUN_KEYS.has(r.from.normalize('NFC').toLocaleLowerCase('vi')))){
    alert('Anh, anh ta và anh ấy đã được Hbook tự xử lý. Chỉ nhập tên gọi hoặc thuật ngữ cần sửa.');
    return;
  }
  if(rules.some(r=>!r.from||!r.to)){alert('Hãy nhập đủ hai ô trong mỗi quy tắc.');return}
  if(rules.length>200){alert('Tối đa 200 quy tắc.');return}
  const keys=rules.map(r=>r.from.normalize('NFC').toLocaleLowerCase('vi'));
  if(new Set(keys).size!==keys.length){alert('Có quy tắc trùng nhau.');return}
  const fraction=pages>1?page/(pages-1):0;
  dictionary={enabled:$('dictionaryEnabled').checked,protectDialogue:$('dictionaryProtectDialogue').checked,rules};
  try{const value=JSON.stringify(dictionary);vibookBackup(DICTIONARY_STORE,value);writeLocal(DICTIONARY_STORE,value)}catch(e){alert('Không lưu được từ điển: '+e.message);return}
  closeDictionary();
  // The saved page fraction is restored only after the iOS keyboard/viewport settles.
  setTimeout(()=>{if(!$('reader').classList.contains('hidden')){paginate();setPage(Math.round(fraction*(pages-1)))}} ,160);
}
function readerBodyForDisplay(b){
  const body=String(b.body||'');
  const isTranslated=b.type==='epub'&&!b.aiReadOriginal&&b.epubEdits?.[b.epubIndex]?.translated;
  // Only transform the display string. The stored body, original EPUB/web
  // source and translated chapter cache must remain untouched.
  return isTranslated?replaceForDisplay(body,false):replaceForDisplay(stripWebsiteFooter(body));
}
function readerParagraphsForDisplay(b,display){
  let chunks=display.split(/\n\s*\n/).filter(Boolean);
  if(chunks.length===1)chunks=display.split('\n').filter(Boolean);
  chunks=chunks.map(t=>t.replace(/\n/g,' '));
  if(b.type!=='epub'||b.aiReadOriginal||!b.epubEdits?.[b.epubIndex]?.translated)return chunks;
  // Older saved translations could contain a malformed inline ID followed
  // by an exact duplicate of the next paragraph. Hide only that proven
  // duplicate on display. Never deduplicate ordinary repeated prose.
  for(let i=0;i+1<chunks.length;i++){
    const m=/\[\s*[Pp]\s*\d(?:\s*\d)*\s*\]\s*/u.exec(chunks[i]);
    if(!m||m.index===0)continue;
    const prefix=chunks[i].slice(0,m.index).trimEnd(),tail=chunks[i].slice(m.index+m[0].length).trim();
    if(prefix&&tail&&tail===chunks[i+1].trim()&&!/\[\s*[Pp]\s*\d/u.test(tail))chunks[i]=prefix;
  }
  const out=[];
  // Chinese web novels frequently start a new source paragraph mid-sentence.
  // Repair clear comma-broken continuations in both narration and dialogue
  // for display only. Keep new speakers, headings, lists and system/table rows.
  const structured=t=>/^\s*(?:[【\[［]|[•*|]|[-–—]\s|(?:\d+|\p{L}|[ivxlcdm]+)[.)、]\s)/iu.test(t);
  for(const text of chunks){
    const previous=out[out.length-1]||'';
    if(/[,，]\s*$/u.test(previous)&&/^\s*\p{Ll}/u.test(text)&&!structured(previous)&&!structured(text))
      out[out.length-1]=previous.trimEnd()+' '+text.trimStart();
    else out.push(text);
  }
  return out;
}
// Decoration is a display-only layer in the existing column flow. It does not
// alter chapter text, saved translations, the dictionary or the source cache.
function readerChapterOpening(book,paragraphs,enabled){
  if(!enabled||!paragraphs.length)return null;
  const title=String(book.chapter||'').trim().normalize('NFC');
  const match=/^Chương\s+([0-9]+)(?=\s|[:：.\-–—]|$)\s*(?:[:：.\-–—]\s*)?(.*)$/iu.exec(title);
  if(!match)return null;
  const subtitle=match[2].trim();
  const first=String(paragraphs[0]||'').trim().normalize('NFC');
  const duplicate=first===title;
  // Never replace the only paragraph, or a paragraph that merely starts with
  // the title. Consume only an exact duplicate heading in the body.
  const start=duplicate&&paragraphs.length>1?1:0;
  if(duplicate&&!start)return null;
  const opening=String(paragraphs[start]||'').trimStart();
  const dropCap=/^[“"'‘’«「『(\s]*\p{Script=Latin}/u.test(opening);
  return {number:match[1],subtitle,start,dropCap};
}
function readerAppendChapterHeading(host,opening){
  const heading=document.createElement('div');heading.className='reader-chapter-opening';
  const number=document.createElement('div');number.className='reader-chapter-number';
  const digits=document.createElement('span');digits.className='reader-chapter-digits';digits.textContent=opening.number;
  number.append(document.createTextNode('CHƯƠNG '),digits);heading.append(number);
  if(opening.subtitle){
    const subtitle=document.createElement('div');subtitle.className='reader-chapter-subtitle';
    subtitle.textContent=opening.subtitle;heading.append(subtitle);
  }
  host.append(heading);
}
function renderContent(){const b=active();if(!b)return;const host=$('readerText');host.replaceChildren();const display=readerBodyForDisplay(b);
  const paragraphs=readerParagraphsForDisplay(b,display),opening=readerChapterOpening(b,paragraphs,settings.chapterDecoration!==false);
  if(opening)readerAppendChapterHeading(host,opening);
  for(let i=opening?.start||0;i<paragraphs.length;i++){
    const p=document.createElement('p');p.textContent=paragraphs[i];
    if(opening?.dropCap&&i===opening.start)p.className='reader-opening-paragraph';
    host.append(p);
  }
}
function paginate(){if($('reader').classList.contains('hidden'))return;syncReaderViewport();renderContent();const area=$('readArea'),host=$('readerText');const areaW=area.getBoundingClientRect().width;const inset=areaW<=360?20:25;const innerW=Math.max(1,areaW-inset*2);const stride=innerW+inset*2;host.style.columnWidth=innerW+'px';host.style.columnGap=(inset*2)+'px';host.scrollLeft=0; // Nội dung nhiều cột được cuộn ngang theo từng trang.
// scrollWidth is computed for all horizontally flowed columns in the fixed-height container.
const fullWidth=host.scrollWidth;pages=Math.max(1,Math.ceil((fullWidth+1)/stride));setPage(Math.min(page,pages-1),false)}
function setPage(n,persist=true){const b=active();if(!b)return;page=Math.max(0,Math.min(pages-1,n));const w=$('readArea').getBoundingClientRect().width;$('readerText').scrollLeft=page*w;const slider=$('chapterProgress');if(slider){slider.max=String(pages);slider.value=String(page+1);slider.style.setProperty('--seek-percent',pages>1?(100*page/(pages-1)).toFixed(2)+'%':'0%');$('progressLabel').textContent=`Trang ${page+1} / ${pages} · ${pages>1?Math.round(100*page/(pages-1)):100}%`}if(persist){b.position=page;b.readPageCount=pages;b.lastReadAt=Date.now();save()}}
function chapterNumber(chapter){const m=String(chapter||'').match(/Chương\s*(\d+)/i);return m?Number(m[1]):null}
function storeCurrentInCache(b){
  if(b.url&&b.body?.trim()){
    b.chapterCache=b.chapterCache||{};
    b.chapterCache[b.url]={chapter:b.chapter,body:b.body,nextUrl:b.nextUrl||null,prevUrl:b.prevUrl||null};
  }
}
function moveToCachedChapter(b,cached,atEnd){
  storeCurrentInCache(b);
  b.url=cached.url;
  b.chapter=cached.chapter;
  b.body=cached.body;
  b.nextUrl=validChapterLink(cached.nextUrl);
  b.prevUrl=validChapterLink(cached.prevUrl);
  b.position=0;
  page=0;
  save();
  $('readerCaption').textContent=b.chapter;
  paginate();
  setPage(atEnd?pages-1:0);
}
function cachedAdjacent(b,step){
  const current=chapterNumber(b.chapter);
  if(current===null)return null;
  return Object.entries(b.chapterCache||{}).map(([url,c])=>({url,...c}))
    .find(c=>chapterNumber(c.chapter)===current+step&&typeof c.body==='string'&&c.body.trim());
}
function next(){
  if(readerSettingsVisible()){closeReaderSettings();return;}
  if(page<pages-1){setPage(page+1);return}
  const b=active();if(!b)return;
  if(b.type==='epub'){
    HbookEpub.change(b,1).then(ok=>{if(!ok)alert('Đã đến cuối sách EPUB.')}).catch(hbookEpubNotice);
    return;
  }
  const cached=cachedAdjacent(b,1);
  if(cached){moveToCachedChapter(b,cached,false);return}
  if(validChapterLink(b.nextUrl)){openOriginal(b.nextUrl);return}
  alert('Chưa có chương tiếp theo trong thư viện. Hãy mở chương tiếp theo trên Safari để nhập.');
}
function previous(){
  if(readerSettingsVisible()){closeReaderSettings();return;}
  if(page>0){setPage(page-1);return}
  const b=active();if(!b)return;
  if(b.type==='epub'){
    HbookEpub.change(b,-1).then(ok=>{if(!ok)alert('Đây là chương đầu EPUB.')}).catch(hbookEpubNotice);
    return;
  }
  const cached=cachedAdjacent(b,-1);
  if(cached){moveToCachedChapter(b,cached,true);return}
  if(validChapterLink(b.prevUrl)){openOriginal(b.prevUrl);return}
  alert('Chưa lưu chương trước hoặc chưa tìm thấy liên kết. Hãy mở chương trước trên Safari và bấm Đọc bằng Hbook một lần.');
}
function menu(showMenu){$('readerMenu').classList.toggle('hidden',!showMenu);if(showMenu)$('readerMenu').querySelector('.reader-settings-body').scrollTop=0;}
const FONT_DB='reader-personal-font-v1';
function fontDatabase(){return new Promise((resolve,reject)=>{const req=indexedDB.open(FONT_DB,1);req.onupgradeneeded=()=>req.result.createObjectStore('fonts');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function savePersonalFont(file){const db=await fontDatabase();await new Promise((resolve,reject)=>{const tx=db.transaction('fonts','readwrite');tx.objectStore('fonts').put(file,'Bookerly');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close();await loadPersonalFont()}
async function loadPersonalFont(){try{const db=await fontDatabase();const blob=await new Promise((resolve,reject)=>{const tx=db.transaction('fonts','readonly');const q=tx.objectStore('fonts').get('Bookerly');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();if(!blob)return;const font=new FontFace('ReaderBookerly',await blob.arrayBuffer());await font.load();document.fonts.add(font);document.documentElement.classList.add('has-personal-bookerly');if(!$('reader').classList.contains('hidden'))requestAnimationFrame(paginate)}catch(e){console.warn('Font cá nhân chưa tải được',e)}}
function setAppearance(){if(!['dark','paper','white'].includes(settings.theme))settings.theme=settings.light?'paper':'dark';document.body.classList.toggle('light',settings.theme==='paper');document.body.classList.toggle('white',settings.theme==='white');document.documentElement.style.setProperty('--reader-size',settings.size+'px');document.documentElement.style.setProperty('--reader-line',settings.line);document.documentElement.style.setProperty('--reader-font',settings.font==='Bookerly'?"'ReaderBookerly','Literata','Iowan Old Style',Georgia,serif":settings.font==='Literata'?"'Literata','Iowan Old Style',Georgia,serif":settings.font==='Iowan'?"'Iowan Old Style',Georgia,serif":settings.font==='Georgia'?'Georgia,serif':'-apple-system,sans-serif');$('fontSize').value=settings.size;$('fontValue').textContent=settings.size;$('lineHeight').value=settings.line;$('lineValue').textContent=Number(settings.line).toFixed(2);document.querySelectorAll('.theme-choice').forEach(b=>{const active=b.dataset.theme===settings.theme;b.setAttribute('aria-pressed',String(active));b.classList.toggle('selected',active)});$('fontBtn').value=settings.font||'Bookerly';$('chapterDecoration').checked=settings.chapterDecoration!==false}
function reflow(){const b=active();const frac=(pages>1?page/(pages-1):0);settings.size=Number($('fontSize').value);settings.line=Number($('lineHeight').value);saveSettings();setAppearance();requestAnimationFrame(()=>{paginate();setPage(Math.round(frac*(pages-1)))})}
$('bookInfoClose').onclick=()=>closeBookInfo();
$('bookInfoOverlay').onclick=e=>{if(e.target===$('bookInfoOverlay'))closeBookInfo();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&bookInfoId){e.preventDefault();closeBookInfo();}});
$('bookInfoRead').onclick=()=>{const b=selectedInfoBook();if(b){closeBookInfo(false);openBook(b.id);}};
$('bookInfoSource').onclick=()=>{const b=selectedInfoBook(),url=libraryBookSource(b);if(url){closeBookInfo(false);openOriginal(url);}};
$('bookInfoDelete').onclick=()=>{const b=selectedInfoBook();if(b){closeBookInfo(false);deleteLibraryBook(b.id);}};
$('bookInfoEdit').onclick=beginBookInfoEdit;
$('bookInfoEditCancel').onclick=()=>{$('bookInfoEditForm').classList.add('hidden');$('bookInfoActions').classList.remove('hidden');$('bookInfoEdit').focus?.();};
$('bookInfoEditForm').onsubmit=e=>{
  e.preventDefault();const b=selectedInfoBook();if(!b)return;
  if(!applyBookInfoEdit(b,$('bookInfoTitleInput').value,$('bookInfoAuthorInput').value)){alert('Hãy nhập tên truyện hợp lệ.');return;}
  document.activeElement?.blur?.();save();renderBooks();renderBookInfo(b);
  $('bookInfoEditForm').classList.add('hidden');$('bookInfoActions').classList.remove('hidden');$('bookInfoEdit').focus?.({preventScroll:true});
};
$('librarySearch').addEventListener('input',e=>{libraryQuery=e.target.value;renderBooks()});
$('librarySortBtn').onclick=()=>{
  librarySort='recent';settings.librarySort='recent';saveSettings();
  renderBooks();$('library').scrollTop=0;
};


let epubSelection=[];
let epubImporting=false;
function epubStatus(message){
  const status=$('epubImportProgress');
  status.textContent=message||'';
  status.classList.toggle('hidden',!message);
}
function renderEpubSelection(){
  const host=$('epubSelectedFiles');
  host.replaceChildren();
  host.classList.toggle('hidden',!epubSelection.length);
  $('epubImportConfirm').classList.toggle('hidden',!epubSelection.length);
  if(!epubSelection.length){
    host.textContent='';
  }else{
    const headline=document.createElement('strong');
    headline.textContent='Đã chọn '+epubSelection.length+' sách';
    host.append(headline);
    const list=document.createElement('ul');
    for(const file of epubSelection){
      const li=document.createElement('li');
      li.textContent=file.name+' · '+(Number(file.size)/1048576).toFixed(1)+' MB';
      list.append(li);
    }
    host.append(list);
  }
  $('epubImportConfirm').disabled=epubImporting||!epubSelection.length;
}
window.hbookNativeEpubSelection=list=>{
  epubSelection=list.filter(file=>file&&/\.epub$/i.test(file.name)&&file.id);
  epubStatus(epubSelection.length?'':'Không có tệp EPUB hợp lệ.');
  renderEpubSelection();
};
window.hbookNativeEpubFailure=message=>{
  epubStatus('Lỗi chọn sách: '+message);
};
window.hbookNativeEpubCancelled=()=>{
  epubStatus('');
};
$('epubChooseFiles').onclick=()=>{
  try{
    epubStatus('Đang mở ứng dụng Tệp…');
    HbookEpub.selectNative();
  }catch(error){
    epubStatus(String(error.message||error));
  }
};
$('epubImportConfirm').onclick=async()=>{
  if(epubImporting||!epubSelection.length)return;
  epubImporting=true;
  const choose=$('epubChooseFiles');
  choose.disabled=true;
  renderEpubSelection();
  let success=0;const errors=[];
  for(let i=0;i<epubSelection.length;i++){
    const file=epubSelection[i];
    epubStatus('Đang nhập '+(i+1)+'/'+epubSelection.length+': '+file.name);
    try{
      await HbookEpub.importNative(file.id,file.name);
      success++;
    }catch(error){
      errors.push(file.name+': '+String(error.message||error));
    }
  }
  epubImporting=false;
  choose.disabled=false;
  epubSelection=[];
  renderEpubSelection();
  if(success){
    epubStatus('Đã nhập '+success+' sách vào thư viện.');
    renderBooks();
  }else epubStatus('Chưa nhập được sách. Vui lòng thử lại.');
  if(errors.length)alert('Lỗi '+errors.length+' tệp EPUB:\n'+errors.slice(0,3).join('\n'));
};
document.querySelectorAll('[data-settings-tab]').forEach(btn=>btn.onclick=()=>{if(btn.getAttribute('aria-pressed')!=='true')selectReaderSettingsTab(btn.dataset.settingsTab);});
$('epubTocClose').onclick=closeReaderSettings;
$('addBtn').onclick=()=>edit(null);
$('saveBtn').onclick=persistForm;document.querySelectorAll('[data-back="library"]').forEach(x=>x.onclick=()=>{renderBooks();show('library')});$('removeBtn').onclick=()=>deleteLibraryBook(formId);$('openOrigBtn').onclick=()=>openOriginal($('urlInput').value.trim());$('importBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>5*1024*1024){alert('Tệp TXT phải nhỏ hơn 5 MB.');return}const buf=await f.arrayBuffer();const decoder=new TextDecoder('utf-8');$('bodyInput').value=decoder.decode(buf);e.target.value=''};
$('dictionaryOpen').onclick=openDictionary;
$('dictionaryAdd').onclick=()=>dictionaryRow();
$('dictionarySave').onclick=saveDictionary;
$('dictionaryCancel').onclick=closeDictionary;
$('readerBack').onclick=()=>{if(!closeReaderSettings())return;renderBooks();show(lastBrowseScreen)};$('readerEdit').onclick=toggleReaderSettings;// Both side touch areas always advance a page. Only a rightward swipe goes back.
$('touchLeft').onclick=next;$('touchRight').onclick=next;$('touchCenter').onclick=toggleReaderSettings;$('closeMenu').onclick=closeReaderSettings;$('chapterProgress').oninput=e=>setPage(Number(e.target.value)-1);$('fontSize').oninput=reflow;$('lineHeight').oninput=reflow;$('chapterDecoration').onchange=e=>{settings.chapterDecoration=e.target.checked;reflow();};$('brightnessLevel').oninput=updateBrightness;document.querySelectorAll('.theme-choice').forEach(btn=>btn.addEventListener('click',()=>{settings.theme=btn.dataset.theme;settings.light=settings.theme==='paper';saveSettings();setAppearance()}));$('personalFontFile').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>4000000||!file.name.toLowerCase().endsWith('.ttf')){alert('Chỉ chọn tệp Bookerly.ttf (tối đa 4MB), không chọn tệp ZIP.');return}try{await savePersonalFont(file);settings.font='Bookerly';saveSettings();setAppearance()}catch(err){alert('Không lưu được font: '+err.message)}finally{e.target.value=''}};$('fontBtn').onchange=e=>{
  const value=e.target.value;
  if(value==='import'){$('fontBtn').value=settings.font||'Bookerly';$('personalFontFile').click();return;}
  if(!['Bookerly','Literata','Iowan','Georgia','System'].includes(value))return;
  const frac=pages>1?page/(pages-1):0;
  settings.font=value;saveSettings();setAppearance();
  requestAnimationFrame(()=>{paginate();setPage(Math.round(frac*(pages-1)));});
};
document.querySelectorAll('[data-reader-step]').forEach(btn=>btn.onclick=()=>{
  const input=$(btn.dataset.readerStep);
  const value=Math.min(Number(input.max),Math.max(Number(input.min),Number(input.value)+Number(btn.dataset.delta)*Number(input.step)));
  input.value=String(Number(value.toFixed(2)));reflow();
});
// Compact iPhone local time in place of the redundant ellipsis icon.
function updateHeaderClock(){
  const el=$('readerEdit');if(!el)return;
  const now=new Date();
  const clock=new Intl.DateTimeFormat('vi-VN',{hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
  if(el.textContent!==clock)el.textContent=clock;
}
updateHeaderClock();
setInterval(updateHeaderClock,15000);
window.addEventListener('pageshow',updateHeaderClock);
window.addEventListener('focus',updateHeaderClock);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateHeaderClock()});
function syncReaderViewport(){const vv=window.visualViewport;const h=vv?vv.height:window.innerHeight;document.documentElement.style.setProperty('--reader-visible-height',Math.round(h)+'px')}
syncReaderViewport();window.visualViewport?.addEventListener('resize',syncReaderViewport);window.visualViewport?.addEventListener('scroll',syncReaderViewport);
let start=null;const area=$('readArea');area.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;start={x:e.touches[0].clientX,y:e.touches[0].clientY,t:Date.now()}},{passive:true});area.addEventListener('touchend',e=>{if(!start||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;start=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.3){e.preventDefault();if(dx<0)next();else previous();suppressClick=true;setTimeout(()=>suppressClick=false,350)}},{passive:false});let suppressClick=false;area.addEventListener('click',e=>{if(suppressClick){e.stopPropagation();e.preventDefault()}},true);
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{syncReaderViewport();if(!$('reader').classList.contains('hidden'))paginate()},180)});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')save()});// Local IPA resources are versioned with the app; no service worker.
if(!load('reader-bookerly-default-v1',false)){
  if(!load(SETTINGS,null)){settings.font='Bookerly';settings.size=22;settings.line=1.5;settings.light=false;saveSettings()}
  vibookBackup('reader-bookerly-default-v1','yes');
  writeLocal('reader-bookerly-default-v1','yes');
}
// Migrate an existing localStorage library to the native backup once.
// Never persist the built-in sample as a user library.
for(const key of [STORE,SETTINGS,DICTIONARY_STORE,'reader-bookerly-default-v1']){
  const value=readLocal(key);
  if(value!==null && !Object.prototype.hasOwnProperty.call(window.__hbookNativeState||{},key)){
    vibookBackup(key,value);
  }
}
loadPersonalFont();
renderBooks();
window.HbookShellAPI={
  show,books:()=>books,save,summary:libraryBookSummary,title:bookDisplayTitle,
  cover:makeLibraryCover,recent:()=>sortRecentLibrary(books),open:openBook,renderLibrary:renderBooks,
  settings:()=>({...settings}),setAppearance:change=>{Object.assign(settings,change);saveSettings();setAppearance();},
  openDictionary,
  addExtensionBook(p,row,toShelf=false){
    const url=window.HbookExtensions.scoped(p,row.url);
    if(!url)throw Error('Link truyện không thuộc nguồn extension.');
    let b=books.find(x=>x.source==='extension'&&x.extensionId===p.id&&x.url===url);
    if(b){
      if(toShelf&&b.inLibrary===false){b.inLibrary=true;save();renderBooks();}
      return b;
    }
    b={id:crypto.randomUUID?.()||('ext-'+Date.now()),type:'epub',source:'extension',inLibrary:!!toShelf,
      extensionId:p.id,extensionName:p.name,url,onlineId:url,title:String(row.title||'Truyện mới').slice(0,500),
      author:String(row.author||'').slice(0,200),coverUrl:validCoverUrl(row.coverUrl),
      description:String(row.description||'').slice(0,20000),chapter:'',body:'',position:0,epubIndex:0,
      epubChapters:[],fanqieOriginals:{},aiGlossaryEnabled:true};
    books.unshift(b);save();if(toShelf)renderBooks();return b;
  },
  async jump(b,index){
    activeId=b.id;
    await window.HbookEpub.jump(b,index);
  }
};
show('home');
receiveChapterFromHash();
window.addEventListener('hashchange',receiveChapterFromHash);
window.postMessage({type:'TR_READER_READY'},'*');
})();
