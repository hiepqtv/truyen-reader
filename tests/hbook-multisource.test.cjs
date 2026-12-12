'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8');
const swift=fs.readFileSync('ios/ReaderViewController.swift','utf8');
const begin=app.indexOf('function sourceProfile(link){');
const end=app.indexOf('function persistForm(){',begin);
assert(begin>=0&&end>begin,'Source profiles should be independently testable');
const {sourceProfile,novelSlugFromURL,onlineBookProfile}=vm.runInNewContext(
  app.slice(begin,end)+'\n({sourceProfile,novelSlugFromURL,onlineBookProfile})',{URL}
);
test('Web Truyen Dich chapters are still supported',()=>{
  const p=sourceProfile('https://webtruyendich.com/truyen/my-novel/fanqie/chuong-123');
  assert.equal(p.source,'webtruyendich');
  assert.equal(p.chapter,true);
  assert.equal(p.id,'my-novel');
  assert.equal(p.root,'https://webtruyendich.com/truyen/my-novel');
});
test('TruyenDichAI chapter and catalog URLs have distinct routing',()=>{
  const novel='tan-the-cau-sinh-ta-che-tao-ma-thuc-the-gioi';
  const chapter=sourceProfile('https://truyendichai.top/'+novel+'/0/chuong-1');
  const catalog=sourceProfile('https://truyendichai.top/'+novel);
  assert.equal(chapter.source,'truyendichai');
  assert.equal(chapter.chapter,true);
  assert.equal(catalog.chapter,false);
  assert.equal(chapter.root,'https://truyendichai.top/'+novel);
});
test('Site-specific library identity prevents cross-site book collisions',()=>{
  assert.notEqual(novelSlugFromURL('https://webtruyendich.com/truyen/same-name'),
                  novelSlugFromURL('https://truyendichai.top/same-name'));
});
test('No unapproved or non-HTTPS domains are accepted',()=>{
  for(const url of ['https://evil.example/my-story/0/chuong-1',
                    'http://truyendichai.top/my-story/0/chuong-1',
                    'javascript:alert(1)'])
    assert.equal(sourceProfile(url),null,url);
});
test('Native capture JavaScript compiles and identifies both supported providers',()=>{
  const marker='private static let captureScript = #"""';
  const start=swift.indexOf(marker);
  const end=swift.indexOf('"""#',start+marker.length);
  assert(start>=0&&end>start);
  const script=swift.slice(start+marker.length,end);
  new vm.Script(script);
  assert.match(script,/truyendichai\.top/);
  assert.match(script,/webtruyendich\.com/);
  assert.match(script,/chapterURL/);
});
test('Native import, source view and catalog button accept second provider',()=>{
  assert.match(swift,/private func isChapterURL/);
  assert.match(swift,/private func catalogRoot/);
  assert.match(swift,/truyendichai\.top/);
  assert.match(swift,/isChapterURL\(source\)/);
});

test('API quota and key errors use different actionable messages',()=>{
  assert.match(swift,/case 401:/);
  assert.match(swift,/case 403:/);
  assert.match(swift,/case 402, 429:/);
  assert.match(swift,/geminiQuotaKind\(status, message: message, details: details\)/);
  assert.match(swift,/let resolved = self\.geminiLearnProject\(credential, details: details\)/);
  assert.match(swift,/geminiMarkQuota\(resolved, seconds: delay, kind: kind\)/);
  assert.match(swift,/"errorCode": code/);
});

test('Built-in narrator pronoun never corrupts Vietnamese names ending in Anh',()=>{
  const source=fs.readFileSync('app.js','utf8');
  const first=source.indexOf('const HBOOK_NARRATION_PRONOUNS=');
  const last=source.indexOf('\nfunction dictionaryRow(',first);
  assert.ok(first>=0&&last>first);
  const sandbox={dictionary:{enabled:false,protectDialogue:true,rules:[]},Uint8Array};
  const chunk=source.slice(first,last);
  // Avoid running persistence migration when constructing the standalone test.
  const from=chunk.indexOf('function escapeRule(');
  assert.ok(from>0);
  const pronouns=source.slice(first,source.indexOf('const HBOOK_PRONOUN_KEYS=',first));
  const js=pronouns+chunk.slice(from)+'\nreplaceForDisplay';
  const convert=vm.runInNewContext(js,sandbox);
  assert.equal(convert('Dương Anh nhìn Tần Tranh.'),'Dương Anh nhìn Tần Tranh.');
  assert.equal(convert('Nguyễn Văn Anh bước vào.'),'Nguyễn Văn Anh bước vào.');
  assert.equal(convert('Trần Anh ở lại.'),'Trần Anh ở lại.');
  assert.equal(convert('Anh quay người rời đi.'),'Hắn quay người rời đi.');
  assert.equal(convert('Tần Tranh nhìn anh.'),'Tần Tranh nhìn hắn.');
  assert.equal(convert('“Anh có biết không?”'),'“Anh có biết không?”');
});

test('EPUB current XHTML heading overrides stale TOC chapter caption',async()=>{
  const source=fs.readFileSync('epub.js','utf8');
  const begin=source.indexOf('async function chapter('),end=source.indexOf('// EPUB spine often',begin);
  assert.ok(begin>0&&end>begin);
  const book={epubChapters:[{path:'chapter_37.xhtml',title:'Chương 37: Lục sắc khoáng thạch'}]};
  const extractText=()=>({
    body:'Thứ 37 chương Màu xanh lục của quặng thạch\n\nDương Anh KU-01: “Có một cỗ máy.”',
    title:'Thứ 37 chương Màu xanh lục của quặng thạch'
  });
  const read=vm.runInNewContext(source.slice(begin,end)+'\nchapter',{extractText});
  const data=await read({file:()=>({async:async()=>'<html></html>'})},book,0);
  assert.equal(data.chapter,'Chương 37: Màu xanh lục của quặng thạch');
  assert.equal(book.epubChapters[0].title,data.chapter);
});

test('New online book import accepts different Chinese novel sites without changing legacy routing',()=>{
  const ix=onlineBookProfile('https://ixdzs.tw/read/644064/');
  assert.equal(ix.source,'ixdzs');assert.equal(ix.id,'644064');
  assert.equal(onlineBookProfile('https://ixdzs.tw/read/644064/p1726.html').root,ix.root);
  assert.equal(onlineBookProfile('https://fanqienovel.com/page/7488955435421010968').source,'fanqie');
  assert.equal(onlineBookProfile('https://novel.example/book/123/').source,'webcn');
  for(const url of ['http://example.com/book','file:///etc/passwd','https://127.0.0.1/book','https://test.local/book','https://user:pass@example.com/book','https://example.com:8443/book'])assert.equal(onlineBookProfile(url),null);
});

test('Single chapter-list button routes by active book and does not inject a duplicate native button',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const a=app.indexOf('function readerCatalogKind('),z=app.indexOf('function epubTableOfContents(',a);
  assert.ok(a>=0&&z>a);
  let current,actions=[];
  const ctx={sourceProfile,isOnlineBook:b=>b?.type==='epub'&&['fanqie','ixdzs','webcn'].includes(b.source),active:()=>current,menu:()=>{},epubTableOfContents:()=>actions.push('local-catalog'),openOriginal:url=>actions.push(url),window:{webkit:{messageHandlers:{autoReaderUI:{postMessage:p=>actions.push(p)}}}}};
  const h=vm.runInNewContext(app.slice(a,z)+'\n({readerCatalogKind,readerTableOfContents})',ctx);
  const cases=[
    [{type:'epub',chapter:'Chương 73'},'epub'],
    [{type:'epub',source:'ixdzs',url:'https://ixdzs.tw/read/644064/'},'online'],
    [{type:'epub',source:'fanqie',url:'https://fanqienovel.com/page/7488955435421010968'},'online'],
    [{type:'epub',source:'webcn',url:'https://example.org/novel'},'online'],
    [{url:'https://webtruyendich.com/truyen/story/fanqie/chuong-73'},'legacy'],
    [{url:'https://truyendichai.top/story/0/chuong-73'},'legacy'],
    [{title:'Sách TXT'},null],
    [null,null]
  ];
  for(const [book,kind] of cases){
    current=book;actions=[];
    assert.equal(h.readerCatalogKind(book),kind);
    h.readerTableOfContents();
    if(kind==='epub'||kind==='online')assert.equal(actions.join(','),'local-catalog');
    else if(kind==='legacy'){assert.equal(actions.length,1);assert.equal(actions[0].action,'catalog');assert.equal(actions[0].url,book.url);}
    else assert.equal(actions.length,0);
  }
  current={url:'https://truyendichai.top/story/0/chuong-73'};
  ctx.window={};actions=[];h.readerTableOfContents();
  assert.equal(actions[0],'https://truyendichai.top/story');
  const header=html.slice(html.indexOf('id="readerHeader"'),html.indexOf('</header>',html.indexOf('id="readerHeader"')));
  assert.doesNotMatch(header,/id="epubTocBtn"|☷/);
  assert.match(html,/<button id="epubTocBtn" type="button" data-settings-tab="toc"/);
  assert.match(app,/if\(tab==='toc'\)readerTableOfContents\(\)/);
  assert.doesNotMatch(swift,/catalogButtonScript|autoCatalogButton|__autoReaderCatalogButton/);
  assert.match(swift,/info\["action"\] as\? String == "catalog"/);
  assert.match(app,/HbookEpub\.fanqieCatalog\(book\)/);
  assert.match(app,/HbookEpub\.chapterPageFor\(pages,book\.epubIndex/);
});


test('Library info sheet routes sources correctly and keeps metadata edits separate from book identity',()=>{
  const a=app.indexOf('function libraryBookSource('),b=app.indexOf('function renderBooks(){',a);
  const profiles=vm.runInNewContext(app.slice(begin,end)+'\n({sourceProfile,onlineBookProfile,isOnlineBook})',{URL});
  const h=vm.runInNewContext(app.slice(a,b)+'\n({libraryBookSummary,libraryBookSource,applyBookInfoEdit})',{...profiles,URL});
  const local={id:'e',type:'epub',title:'Original',author:'Author',epubIndex:72,epubChapters:Array.from({length:100},()=>({title:'章'})),position:1,readPageCount:4,epubEdits:{70:{translated:true},72:{translated:true},99:{translated:false},101:{translated:true}},lastReadAt:1700000000000};
  const s=h.libraryBookSummary(local);
  assert.equal(s.total,100);assert.equal(s.percent,72);assert.equal(s.translated,2);assert.equal(s.source,null);assert.equal(s.author,'Author');assert.ok(s.lastRead);
  const book={id:'web',type:'epub',source:'ixdzs',url:'https://ixdzs.tw/read/644064/',title:'中文',epubChapters:[{id:'chapter-a'}],epubEdits:{0:{translated:true}},aiPrompt:'KEEP'};
  const before=JSON.stringify(book);
  assert.equal(h.libraryBookSource(book),'https://ixdzs.tw/read/644064/');
  assert.equal(h.libraryBookSource({url:'https://webtruyendich.com/truyen/abc/fanqie/chuong-3'}),'https://webtruyendich.com/truyen/abc');
  assert.equal(h.libraryBookSource({url:'https://truyendichai.top/abc/0/chuong-3'}),'https://truyendichai.top/abc');
  assert.equal(h.libraryBookSource({url:'javascript:alert(1)'}),null);
  assert.equal(h.libraryBookSummary({title:'TXT'}).total,null);
  assert.equal(h.libraryBookSummary({type:'epub',epubChapters:[{}],epubIndex:0,position:3,readPageCount:4}).percent,100);
  assert.equal(h.applyBookInfoEdit(book,'','x'),false);
  assert.equal(JSON.stringify(book),before);
  assert.equal(h.applyBookInfoEdit(book,'Tên tiếng Việt','Tác giả'),true);
  assert.equal(h.libraryBookSummary(book).author,'Tác giả');
  assert.equal(JSON.stringify(Object.fromEntries(Object.entries(book).filter(([k])=>!['libraryTitle','libraryAuthor'].includes(k)))),before);
  const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('style.css','utf8');
  for(const id of ['bookInfoOverlay','bookInfoClose','bookInfoRead','bookInfoSource','bookInfoEdit','bookInfoDelete','bookInfoEditForm'])assert.match(html,new RegExp('id="'+id+'"'));
  const render=app.slice(app.indexOf('function renderBooks(){'),app.indexOf('function edit(id){'));
  assert.match(render,/book-more-btn/);assert.match(render,/read\.onclick=\(\)=>openBook\(b\.id\)/);
  assert.doesNotMatch(render,/book-delete-btn|web-read-btn/);
  assert.match(app,/bookInfoDelete'\)\.onclick=.*deleteLibraryBook\(b\.id\)/);
  assert.match(app,/b\.libraryTitle=clean;b\.libraryAuthor=/);
  assert.match(css,/\.book-info-overlay\{[^}]*align-items:flex-end/);
});


test('Recent reading sort preserves original book objects and moves latest read first',()=>{
  const a=app.indexOf('function sortRecentLibrary('),b=app.indexOf('function renderBooks(){',a);
  const sort=vm.runInNewContext(app.slice(a,b)+'\nsortRecentLibrary');
  const items=[{id:'never-a',chapter:'Chương 5000'},{id:'old',lastReadAt:1000,chapter:'Chương 1729'},{id:'new',lastReadAt:3000,chapter:'Chương 2'},{id:'same',lastReadAt:3000},{id:'never-b',lastReadAt:'bad'},{id:'invalid',lastReadAt:-1}];
  const original=JSON.stringify(items);
  assert.equal(sort(items).map(b=>b.id).join(','),'new,same,old,never-a,never-b,invalid');
  assert.equal(JSON.stringify(items),original);
  assert.equal(sort(items)[0],items[2]);
  assert.equal(sort([]).length,0);
  assert.match(app,/librarySort=settings\.librarySort==='recent'\?'recent':'added'/);
  assert.match(app,/if\(librarySort==='recent'\)visible=sortRecentLibrary\(visible\)/);
  assert.match(app,/librarySort='recent';settings\.librarySort='recent';saveSettings\(\)/);
  assert.match(app,/b\.lastReadAt=Date\.now\(\)/);
});

test('Compact library badges remain within the top of each cover and keep a large info hit target',()=>{
  const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('style.css','utf8');
  const a=app.indexOf('function makeLibraryCover('),b=app.indexOf('let bookInfoId=',a);
  assert.match(app.slice(a,b),/book-percent/);
  assert.doesNotMatch(app.slice(a,b),/book-count/);
  const render=app.slice(app.indexOf('function renderBooks(){'),app.indexOf('function edit(id){'));
  assert.match(render,/symbol\.textContent='i'/);
  assert.match(render,/openBookInfo\(b\.id,more\)/);
  assert.doesNotMatch(render,/className='book-actions'/);
  assert.match(render,/row\.append\(read,more\)/);
  assert.match(css,/#books \.book > \.book-more-btn\{position:absolute;top:0;right:0;left:auto;bottom:auto;[^}]*min-width:44px;min-height:44px;width:44px;height:44px/);
  assert.match(css,/#books \.book-info-symbol\{[^}]*width:20px;height:20px/);
  assert.match(css,/#books \.book\{overflow:hidden;border-radius:6px;isolation:isolate\}/);
  assert.match(css,/#books \.book-percent\{position:absolute;top:4px;left:4px;right:auto/);
  assert.match(html,/aria-label="Sắp xếp theo lần đọc gần nhất"/);
  assert.match(app,/s\.total\.toLocaleString\('vi-VN'\)\+' mục'/);
});


test('Hbook containing app is portrait-only and the packaged IPA orientation is verified',()=>{
  const workflow=fs.readFileSync('.github/workflows/build-safari-extension.yml','utf8');
  const manifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
  assert.match(swift,/override var supportedInterfaceOrientations: UIInterfaceOrientationMask \{ \.portrait \}/);
  assert.match(swift,/override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation \{ \.portrait \}/);
  assert.equal(manifest.orientation,'portrait-primary');
  for(const key of ['UISupportedInterfaceOrientations','UISupportedInterfaceOrientations~iphone','UISupportedInterfaceOrientations~ipad']){
    assert.ok(workflow.includes('info["'+key+'"] = orientations'));
  }
  assert.match(workflow,/orientations = \["UIInterfaceOrientationPortrait"\]/);
  const patch=workflow.indexOf('info["UISupportedInterfaceOrientations"] = orientations');
  const copy=workflow.indexOf('cp -R "$APP" build/ipa/Payload/');
  const zip=workflow.indexOf('zip -q -r -y');
  const verify=workflow.indexOf('with zipfile.ZipFile(sys.argv[1]) as archive:');
  const release=workflow.indexOf('gh release create');
  assert.ok(patch>=0&&patch<copy&&copy<zip&&zip<verify&&verify<release);
  assert.match(workflow,/if info\.get\(key\) != \["UIInterfaceOrientationPortrait"\]:/);
});

test('Each library card owns exactly one information button after sorting and filtering',()=>{
  const a=app.indexOf('function sortRecentLibrary('),b=app.indexOf('function edit(id){',a);
  function element(tag){
    return {tag,children:[],style:{setProperty(){}},append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},setAttribute(k,v){this[k]=v;}};
  }
  const host=element('div'),sortBtn=element('button'),opened=[],read=[];
  const books=[{id:'web',title:'Danh Sách',lastReadAt:1},{id:'epub',title:'Cơ Giáp',lastReadAt:2},{id:'legacy',title:'Mạt Thế',lastReadAt:3},{id:'preview',title:'Đọc thử Mạt Thế',lastReadAt:4,inLibrary:false},{id:'pinned',title:'Đã thêm',lastReadAt:0,inLibrary:true}];
  const ctx={books,librarySort:'added',libraryQuery:'',document:{createElement:element},$:id=>id==='books'?host:sortBtn,bookDisplayTitle:b=>b.title,makeLibraryCover:()=>element('span'),libraryBookSummary:()=>({}),openBookInfo:id=>opened.push(id),openBook:id=>read.push(id)};
  const render=vm.runInNewContext(app.slice(a,b)+'\nrenderBooks',ctx);
  function verify(ids){
    assert.equal(host.children.length,ids.length);
    for(let i=0;i<ids.length;i++){
      const card=host.children[i];
      assert.equal(card.children.length,2);
      const [reader,info]=card.children;
      assert.equal(reader.className,'book-open');assert.equal(info.className,'book-more-btn');assert.equal(info.children.length,1);assert.equal(info.children[0].textContent,'i');
      info.onclick({stopPropagation(){}});assert.equal(opened.at(-1),ids[i]);
      reader.onclick();assert.equal(read.at(-1),ids[i]);
    }
  }
  render();verify(['web','epub','legacy','pinned']);
  ctx.librarySort='recent';render();verify(['legacy','epub','web','pinned']);
  ctx.libraryQuery='Mạt Thế';render();verify(['legacy']);
  ctx.libraryQuery='Đọc thử';render();assert.equal(host.children.length,1);assert.equal(host.children[0].className,'library-empty');
});


test('User replacement dictionary applies to saved Gemini chapters from EPUB and websites without altering the cache',()=>{
  const first=app.indexOf('const HBOOK_NARRATION_PRONOUNS=');
  const keys=app.indexOf('const HBOOK_PRONOUN_KEYS=',first);
  const start=app.indexOf('function escapeRule(',keys);
  const end=app.indexOf('\nfunction dictionaryRow(',start);
  const a=app.indexOf('function readerBodyForDisplay('),b=app.indexOf('function paginate(){',a);
  assert.ok(first>=0&&keys>first&&start>keys&&end>start&&b>a);
  const host={children:[],replaceChildren(){this.children=[];},append(p){this.children.push(p);}};
  let current,footerCalls=0;
  const dictionary={enabled:true,protectDialogue:true,rules:[
    {from:'Dinito Monoxide',to:'NO2'},
    {from:'NO2',to:'KHONG_LAP'},
    {from:'Thần quỷ mùa thu',to:'Thu chi Quỷ thần'},
    {from:'Thần quỷ',to:'Quỷ thần'},
    {from:'LY2-01',to:'LY2-02'},
    {from:'A+B',to:'AB'},
    {from:'Vương Đêm',to:'Vương Dạ'}
  ]};
  const ctx={dictionary,settings:{chapterDecoration:false},Uint8Array,active:()=>current,$:()=>host,document:{createElement:()=>({})},stripWebsiteFooter:s=>{footerCalls++;return s.replace(/\nQUANG CAO$/u,'');}};
  const h=vm.runInNewContext(app.slice(first,keys)+app.slice(start,end)+'\n'+app.slice(a,b)+'\n({readerBodyForDisplay,replaceForDisplay,renderContent})',ctx);
  const body='Anh nhìn Dinito Monoxide và dinito monoxide. Anh hùng Vương Đêm.\n\n“Anh thấy Thần quỷ mùa thu, LY2-01 và A+B không?”\n\nXDinito Monoxide, LY2-012, NO2.';
  const expected='Anh nhìn NO2 và NO2. Anh hùng Vương Dạ.\n\n“Anh thấy Thu chi Quỷ thần, LY2-02 và AB không?”\n\nXDinito Monoxide, LY2-012, KHONG_LAP.';
  for(const source of [undefined,'fanqie','ixdzs','webcn']){
    const book={id:'book',type:'epub',source,epubIndex:80,body,epubEdits:{80:{translated:true,body}},position:2};
    const snapshot=JSON.stringify(book);
    assert.equal(h.readerBodyForDisplay(book),expected);
    current=book;h.renderContent();
    assert.equal(host.children.map(p=>p.textContent).join('\n\n'),expected);
    assert.equal(JSON.stringify(book),snapshot);
    dictionary.enabled=false;assert.equal(h.readerBodyForDisplay(book),body);dictionary.enabled=true;
  }
  assert.equal(footerCalls,0);
  const legacy={body:'Anh nhìn Dinito Monoxide.\n\n“Anh biết Vương Đêm?”\nQUANG CAO'};
  assert.equal(h.readerBodyForDisplay(legacy),'Hắn nhìn NO2.\n\n“Anh biết Vương Dạ?”');
  assert.equal(footerCalls,1);
  const raw={type:'epub',aiReadOriginal:true,body:'秦铮回过头。',epubIndex:80,epubEdits:{80:{translated:true,body}}};
  assert.equal(h.readerBodyForDisplay(raw),raw.body);
  dictionary.enabled=false;
  assert.equal(h.readerBodyForDisplay({body:'Anh nhìn Dinito Monoxide.'}),'Hắn nhìn Dinito Monoxide.');
  assert.match(app,/function renderContent\(\).*const display=readerBodyForDisplay\(b\)/);
  assert.match(app,/setTimeout\(\(\)=>\{if\(!\$\('reader'\)\.classList\.contains\('hidden'\)\)\{paginate\(\);setPage\(Math\.round\(fraction\*\(pages-1\)\)\)/);
});

test('Saved translations join comma-broken dialogue on display without changing words, cache or reading progress',()=>{
  const a=app.indexOf('function readerParagraphsForDisplay('),b=app.indexOf('function paginate(){',a);
  const h=vm.runInNewContext(app.slice(a,b)+'\n({readerParagraphsForDisplay})');
  const source=[
    'Sau khi chắc chắn Tần Tranh đã nắm rõ, Chu Minh khôi phục lại chiến trường về nguyên trạng của nền tảng thử nghiệm, dặn dò:',
    '“Khi sử dụng nền tảng này cậu phải chú ý, nếu là thông số dữ liệu được nhập từ thực tế thì dùng xong phải xóa đi ngay,',
    'nếu cứ lưu trữ mãi trong nền tảng thử nghiệm của cậu, đoạn dữ liệu này có nguy cơ bị rò rỉ đấy,',
    'những kẻ muốn bất lợi cho cậu sẽ dựa vào thông số cậu từng sử dụng để định vị vị trí ngoài đời thực của thông số đó.”',
    'Tần Tranh giật mình thon thót, hắn vừa định nhập thông số của mình.'
  ];
  const body=source.join('\n\n');
  for(const sourceType of [undefined,'fanqie','ixdzs','webcn']){
    const book={type:'epub',source:sourceType,epubIndex:120,body,position:8,readPageCount:20,epubEdits:{120:{translated:true,body}}};
    const before=JSON.stringify(book);
    const paragraphs=h.readerParagraphsForDisplay(book,body);
    assert.equal(paragraphs.length,3);assert.equal(paragraphs[0],source[0]);assert.equal(paragraphs[2],source[4]);
    assert.equal(paragraphs[1],source.slice(1,4).join(' '));
    assert.equal(paragraphs.join('').replace(/\s/gu,''),body.replace(/\s/gu,''));
    assert.equal(JSON.stringify(book),before);
  }
});

test('Comma continuation layout preserves completed sentences, speaker changes, lists and source text',()=>{
  const a=app.indexOf('function readerParagraphsForDisplay('),b=app.indexOf('function paginate(){',a);
  const {readerParagraphsForDisplay:paragraphs}=vm.runInNewContext(app.slice(a,b)+'\n({readerParagraphsForDisplay})');
  const book={type:'epub',epubIndex:0,epubEdits:{0:{translated:true}}};
  for(const [open,close] of [['“','”'],['"','"'],['「','」'],['『','』']]){
    assert.deepEqual(Array.from(paragraphs(book,open+'Đi thôi,\n\nnhanh lên.'+close)),[open+'Đi thôi, nhanh lên.'+close]);
  }
  for(const body of [
    '“Đi thôi,\n\n“Tôi chưa muốn đi.”',
    '“Tôi đã bảo,\n\n— đợi một lát.”',
    '“Các mục gồm,\n\n1. Mục thứ nhất.”',
    '“Các mục gồm,\n\n• mục thứ nhất.”',
    '“Đi thôi.\n\nnhanh lên.”',
    '“Lời trước đã xong.”\n\nLời kể tiếp theo.\n\nMột đoạn kể khác.',
    'Hắn nhìn về phía cửa,\n\n“Có ai không?”',
    'Hắn nhìn quanh,\n\nTrịnh Lâm đã tới.',
    'Các mục gồm,\n\na. Mục thứ nhất.',
    'Các mục gồm,\n\nii. Mục thứ hai.',
    'Các mục gồm,\n\n【Thông tin hệ thống】',
    'a. Mục thứ nhất,\n\nb. Mục thứ hai.'
  ])assert.equal(paragraphs(book,body).length,body.split('\n\n').length,body);
  const body='“Đi thôi,\n\nnhanh lên.”';
  for(const other of [{...book,aiReadOriginal:true},{type:'epub',epubIndex:0,epubEdits:{0:{translated:false}}},{body}])assert.equal(paragraphs(other,body).length,2);
  assert.equal(paragraphs(book,'“Đi thôi,\nnhanh lên.”').length,1);
});


test('Library displays Vietnamese aliases for existing Chinese works without changing source metadata',()=>{
  const a=app.indexOf('function bookTitleKey('),b=app.indexOf('// Cover thumbnails',a);
  const h=vm.runInNewContext(app.slice(a,b)+'\n({bookDisplayTitle,bookOriginalTitle})');
  const samples=[
    ['末世重生：我靠先知横扫一切','Trọng Sinh Mạt Thế: Biết Trước Tương Lai, Quét Ngang Tất Cả'],
    ['機甲時代：我覺醒了古武系統','Cơ Giáp Võ Thần: Từ Khoáng Tinh Bắt Đầu'],
    ['机甲时代: 我觉醒了古武系统','Cơ Giáp Võ Thần: Từ Khoáng Tinh Bắt Đầu'],
    ['序列公路求生：我在末日升级物资','Danh Sách Đường Cái Cầu Sinh: Ta Tại Tận Thế Thăng Cấp Vật Tư'],
    ['序列公路求生：我在末日升級物資','Danh Sách Đường Cái Cầu Sinh: Ta Tại Tận Thế Thăng Cấp Vật Tư']
  ];
  for(const [title,expected] of samples){
    const book={id:'book',title,chapter:'Chương 135',url:'https://example.com/book',epubIndex:134,position:2,epubEdits:{134:{body:'Bản dịch',translated:true}}};
    const before=JSON.stringify(book);
    assert.equal(h.bookDisplayTitle(book),expected);
    assert.equal(h.bookOriginalTitle(book),title);
    assert.equal(JSON.stringify(book),before);
    book.libraryTitle='Tên tiếng Việt do người đọc chọn';
    assert.equal(h.bookDisplayTitle(book),'Tên tiếng Việt do người đọc chọn');
    assert.equal(h.bookOriginalTitle(book),title);
    assert.equal(h.bookDisplayTitle(JSON.parse(JSON.stringify(book))),book.libraryTitle);
  }
  assert.equal(h.bookDisplayTitle({title:'末世重生：我靠先知横扫一切续集'}),'末世重生：我靠先知横扫一切续集');
  assert.equal(h.bookDisplayTitle({title:'Truyện mới'}),'Truyện mới');
  assert.equal(h.bookDisplayTitle({title:'Chương 3 - Truyện mới'}),'Truyện mới');
  assert.match(app,/rows\.unshift\(\['Tên gốc',bookOriginalTitle\(b\)\]\)/);
  assert.match(app,/bookDisplayTitle\(b\)\+' '\+\(b\.title\|\|''\)/);
  assert.match(fs.readFileSync('index.html','utf8'),/id="bookInfoTitleInput"[^>]*placeholder="Nhập tên tiếng Việt của truyện"/);
  assert.match(fs.readFileSync('style.css','utf8'),/\.book-title\{[^}]*-webkit-line-clamp:3/);
});


test('Comma-broken narrative joins on display for translated EPUB and online books without changing saved text',()=>{
  const a=app.indexOf('function readerParagraphsForDisplay('),b=app.indexOf('function paginate(){',a);
  const {readerParagraphsForDisplay:paragraphs}=vm.runInNewContext(app.slice(a,b)+'\n({readerParagraphsForDisplay})');
  const fragments=[
    'Mấy năm trước Trần Bình Uyên đến chỗ Trịnh Lâm uống rượu, trên bức tường trưng bày,',
    'từng thấy mấy cây nỏ nhập khẩu còn rất mới,',
    'được đặt ngay ngắn.',
    'Hắn nhớ lại chuyện năm đó.',
    '“Tôi hiểu rồi,”',
    'anh ta đáp.'
  ];
  const body=fragments.join('\n\n');
  for(const source of [undefined,'fanqie','ixdzs','webcn']){
    const book={id:'book',type:'epub',source,epubIndex:4,position:3,body,epubEdits:{4:{translated:true,body}}};
    const before=JSON.stringify(book);
    const result=Array.from(paragraphs(book,body));
    assert.deepEqual(result,[fragments.slice(0,3).join(' '),fragments[3],fragments[4],fragments[5]]);
    assert.equal(result.join('').replace(/\s/gu,''),body.replace(/\s/gu,''));
    assert.equal(JSON.stringify(book),before);
    assert.equal(paragraphs({...book,aiReadOriginal:true},body).length,6);
    assert.equal(paragraphs({...book,epubEdits:{4:{translated:false}}},body).length,6);
    assert.equal(paragraphs(book,'Hắn quay lại，\n\nrồi bước đi.').length,1);
    assert.equal(paragraphs(book,'Hắn quay lại,\n\n rồi bước đi.').length,1);
  }
});


test('Legacy inline marker plus exact next-paragraph duplicate is repaired only on display',()=>{
  const a=app.indexOf('function readerParagraphsForDisplay('),b=app.indexOf('function paginate(){',a);
  const {readerParagraphsForDisplay:paragraphs}=vm.runInNewContext(app.slice(a,b)+'\n({readerParagraphsForDisplay})');
  const quote='“Là gián giáp thép!”',prefix='Hắn gầm lên.';
  const body=prefix+' [P002] '+quote+'\n\n'+quote+'\n\nTriệu Sơn Hà đứng dậy.';
  const book={type:'epub',epubIndex:20,body,position:3,epubEdits:{20:{translated:true,body}}};
  const before=JSON.stringify(book);
  assert.deepEqual(Array.from(paragraphs(book,body)),[prefix,quote,'Triệu Sơn Hà đứng dậy.']);
  assert.equal(JSON.stringify(book),before);
  assert.deepEqual(Array.from(paragraphs({...book,aiReadOriginal:true},body)),body.split('\n\n'));
  const intentional=quote+'\n\n'+quote;
  assert.deepEqual(Array.from(paragraphs(book,intentional)),[quote,quote]);
  const unmatched=prefix+' [P002] Nội dung khác.\n\n'+quote;
  assert.deepEqual(Array.from(paragraphs(book,unmatched)),unmatched.split('\n\n'));
});


test('Optional chapter decoration preserves the original text and decorates only the first paragraph',()=>{
  const a=app.indexOf('function readerChapterOpening('),b=app.indexOf('function paginate(){',a);
  assert.ok(a>=0&&b>a);
  function element(tag){
    return {tag,children:[],className:'',textContent:'',append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[];}};
  }
  const host=element('root');
  const body='Trần Bình Uyên đứng lặng.\n\n“Đi thôi.”\n\nHắn bước ra cửa.';
  const book={chapter:'Chương 54: Cưỡng ép đột phá',type:'epub',body,epubIndex:53,epubEdits:{53:{translated:true,body}},position:4};
  const settings={chapterDecoration:true},before=JSON.stringify(book);
  const ctx={settings,active:()=>book,$:()=>host,readerBodyForDisplay:b=>b.body,readerParagraphsForDisplay:(b,s)=>s.split('\n\n'),document:{createElement:element,createTextNode:textContent=>({textContent})}};
  const h=vm.runInNewContext(app.slice(a,b)+'\n({readerChapterOpening,renderContent})',ctx);
  h.renderContent();
  assert.equal(host.children.length,4);
  assert.equal(host.children[0].className,'reader-chapter-opening');
  assert.equal(host.children[0].children[0].children[1].textContent,'54');
  assert.equal(host.children[0].children[1].textContent,'Cưỡng ép đột phá');
  assert.equal(host.children[1].className,'reader-opening-paragraph');
  assert.equal(host.children[2].className,'');
  assert.equal(host.children.slice(1).map(p=>p.textContent).join('\n\n'),body);
  assert.equal(JSON.stringify(book),before);
  settings.chapterDecoration=false;h.renderContent();
  assert.equal(host.children.length,3);
  assert.equal(host.children.map(p=>p.textContent).join('\n\n'),body);
  assert.ok(host.children.every(p=>!p.className));
  const get=(chapter,paragraphs)=>h.readerChapterOpening({chapter},paragraphs,true);
  assert.equal(get('Chương 1735 Vút~~~ Vút~~~ Bùm',['Một đoạn.']).number,'1735');
  assert.equal(get('Chương 4',['“Haha.”']).subtitle,'');
  assert.equal(get('Chương 4',['“Haha.”']).dropCap,true);
  assert.equal(get('Chương 4',['【Hệ thống】']).dropCap,false);
  assert.equal(get('Chương 4',['2026: Mở đầu.']).dropCap,false);
  assert.equal(get('第54章 測試',['原文']),null);
  assert.equal(get('Chương 54: Cưỡng ép đột phá',['Chương 54: Cưỡng ép đột phá','Nội dung.']).start,1);
  assert.equal(get('Chương 54: Cưỡng ép đột phá',['Chương 54: Cưỡng ép đột phá là tên một câu chuyện.']).start,0);
  assert.equal(get('Chương 4',['Chương 4']),null);
  assert.equal(JSON.stringify(book),before);
});
test('Chapter decoration toggle is in Giao diện đọc and uses existing settings persistence and repagination',()=>{
  const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('style.css','utf8');
  const menu=html.slice(html.indexOf('<aside id="readerMenu"'),html.indexOf('</aside>',html.indexOf('<aside id="readerMenu"')));
  assert.match(menu,/Trang trí đầu chương.*id="chapterDecoration" type="checkbox"/);
  assert.match(app,/\$\('chapterDecoration'\)\.checked=settings\.chapterDecoration!==false/);
  assert.match(app,/\$\('chapterDecoration'\)\.onchange=e=>\{settings\.chapterDecoration=e\.target\.checked;reflow\(\)/);
  assert.match(css,/\.reader-chapter-digits\{[^}]*vertical-align:baseline/);
  assert.match(css,/\.reader-chapter-opening\{[^}]*break-inside:avoid/);
  assert.match(css,/\.reader-opening-paragraph::first-letter\{[^}]*font-size:2\.8em/);
});
