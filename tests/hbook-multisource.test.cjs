'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8');
const swift=fs.readFileSync('ios/ReaderViewController.swift','utf8');
const begin=app.indexOf('function hbookTrustedLacatruyenHosts(){');
const end=app.indexOf('function persistForm(){',begin);
assert(begin>=0&&end>begin,'Source profiles should be independently testable');
const {sourceProfile,novelSlugFromURL}=vm.runInNewContext(
  app.slice(begin,end)+'\n({sourceProfile,novelSlugFromURL})',{URL,localStorage:{getItem:()=>null}}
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
test('Lacatruyen story URL is accepted for persistent in-app browser',()=>{
  const p=sourceProfile('https://www.lacatruyen.email/story/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo');
  assert.equal(p.source,'lacatruyen');
  assert.equal(p.chapter,false);
  assert.equal(p.root,'https://www.lacatruyen.email/story/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo');
  const ch=sourceProfile(p.root+'/chapter/1');
  assert.equal(ch.chapter,true);
});
test('Lacatruyen PWA reader and chapter-query URLs stay in the same library',()=>{
  const root='https://www.lacatruyen.email/story/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo';
  const route='https://www.lacatruyen.email/read/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo/1';
  const query=root+'?chapter=1';
  assert.equal(sourceProfile(route).chapter,true);
  assert.equal(sourceProfile(query).chapter,true);
  assert.equal(novelSlugFromURL(root),novelSlugFromURL(route));
  assert.equal(novelSlugFromURL(root),novelSlugFromURL(query));
});
test('Real Lacatruyen standalone chapter 4 URL is recognized',()=>{
  const url='https://www.lacatruyen.email/chapter/chuong-4-gz-005-nham-chuan-khoan-dia-dan-2674-217320';
  const p=sourceProfile(url);
  assert.equal(p.source,'lacatruyen');
  assert.equal(p.chapter,true);
  assert.equal(p.id,'chuong-4-gz-005-nham-chuan-khoan-dia-dan-2674-217320');
  assert.equal(p.root,'https://www.lacatruyen.email/story/'+p.id);
});
test('Lacatruyen URLs must stay on approved HTTPS origin',()=>{
  assert.equal(sourceProfile('https://example.org/story/co-giap-vo-than'),null);
  assert.equal(sourceProfile('http://lacatruyen.email/story/co-giap-vo-than'),null);
  assert.equal(sourceProfile('https://lacatruyen.email/login'),null);
});
test('Approved completely new host is recognized for the same novel',()=>{
  const source='const memory = {getItem:()=>JSON.stringify(["new-home-books.net"]) };';
  const scripts=app.slice(begin,end);
  const value=vm.runInNewContext(scripts+'\n({sourceProfile,novelSlugFromURL})',{
    URL,localStorage:{getItem:()=>JSON.stringify(['new-home-books.net'])}
  });
  const chapter='https://new-home-books.net/story/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo';
  assert.equal(value.sourceProfile(chapter).source,'lacatruyen');
  assert.equal(value.novelSlugFromURL(chapter),
    novelSlugFromURL('https://lacatruyen.space/story/co-giap-vo-than-bat-dau-tu-hanh-tinh-mo'));
  assert.equal(value.sourceProfile('https://untrusted-home-books.net/story/same-book'),null);
});
test('New hosts require a specific saved reader trust action',()=>{
  assert.match(swift,/HbookTrustedLacatruyenDomains/);
  assert.match(swift,/trustLacatruyenDomain/);
  assert.match(swift,/window\.__hbookTrustedLacaHosts/);
});
test('Lacatruyen uses a future domain without changing source identity',()=>{
  const slug='co-giap-vo-than-bat-dau-tu-hanh-tinh-mo';
  for(const host of ['lacatruyen.space','www.lacatruyen.space','lacatruyen.xyz']){
    const p=sourceProfile('https://'+host+'/story/'+slug);
    assert.equal(p.source,'lacatruyen');
    assert.equal(p.id,slug);
    assert.equal(p.chapter,false);
  }
  assert.equal(novelSlugFromURL('https://lacatruyen.space/story/'+slug),
               novelSlugFromURL('https://lacatruyen.email/story/'+slug));
  assert.equal(sourceProfile('https://fake-lacatruyen.space/story/'+slug),null);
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
test('Batch chapter import bridge is present and preserves reader state',()=>{
  assert.match(app,/window\.hbookStoreChapterForBatch\s*=\s*function/);
  assert.match(app,/chapterCache:\{\.\.\.cache,\[p\.url\]:record\}/);
  assert.match(swift,/toggleFreeChapterBatch/);
  assert.match(swift,/storeFreeChapter\(/);
  assert.match(swift,/batchChapterURLs/);
  assert.match(swift,/WKWebsiteDataStore\.default\(\)/);
});
test('Catalog discovery targets visible Doc truyen button and left icon',()=>{
  const start=swift.indexOf('private func discoverFreeChapterLinks()');
  const open=swift.indexOf('let js = #"""',start);
  const close=swift.indexOf('"""#',open);
  const script=swift.slice(open+'let js = #"""'.length,close);
  new vm.Script(script);
  assert.match(script,/document\.elementFromPoint/);
  assert.match(script,/left-of-read/);
  assert.match(script,/đọc truyện/iu);
  assert.match(script,/window\.__hbookFirstChapterObserved/);
});
test('Native catalog discovery script parses and includes unlabeled chapter list button support',()=>{
  const start=swift.indexOf('private func discoverFreeChapterLinks()');
  const open=swift.indexOf('let js = #"""',start);
  const close=swift.indexOf('"""#',open);
  assert(start>=0&&open>=0&&close>open);
  new vm.Script(swift.slice(open+'let js = #"""'.length,close));
  assert.match(swift.slice(open,close),/đọc tiếp/i);
  assert.match(swift.slice(open,close),/data-href/);
});
test('Lacatruyen row-mode batch uses actual chapter numbers and clickable items',()=>{
  assert.match(swift,/batchFoundRows/);
  assert.match(swift,/batchChapterNumbers/);
  assert.match(swift,/batchRowMode/);
  assert.match(swift,/clickBatchChapterRow\(\)/);
  assert.match(swift,/#"\^Chương\\s\*\\d\+"#/);
  const marker='private func clickBatchChapterRow()';
  const start=swift.indexOf(marker);
  const open=swift.indexOf('let js = #"""',start);
  const close=swift.indexOf('"""#',open);
  assert(start>=0&&open>=0&&close>open);
  const expression=swift.slice(open+'let js = #"""'.length,close).replace('TARGET_NUMBER','7');
  new vm.Script(expression);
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
