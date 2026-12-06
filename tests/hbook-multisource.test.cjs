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
  assert.match(swift,/geminiMarkQuota\(credential, seconds: delay, kind: kind\)/);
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
