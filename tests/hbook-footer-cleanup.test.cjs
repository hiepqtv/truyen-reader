'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync('app.js','utf8');
const begin=src.indexOf('function cleanText(s){');
const end=src.indexOf('const DICTIONARY_STORE',begin);
assert(begin!==-1&&end>begin);
const {stripWebsiteFooter}=vm.runInNewContext(src.slice(begin,end)+'\n({stripWebsiteFooter})');

test('remove website search and review footer at chapter end',()=>{
  const input='Đây là đoạn cuối của chương truyện.\n\nKhông tìm thấy chương nào khớp với từ khóa.\n\nChưa có quy tắc đổi tên nào cho truyện này.\n\nTùy chỉnh bố cục và tải về ảnh chất lượng cao\n\nHãy để lại một đánh giá giúp cộng đồng dễ dàng chọn truyện chất lượng.';
  assert.equal(stripWebsiteFooter(input),'Đây là đoạn cuối của chương truyện.');
});
test('keep story mentions that are not chapter footer',()=>{
  const input='Không tìm thấy chương nào khớp với từ khóa.\n\nNhân vật tiếp tục bước đi giữa trời mưa.';
  assert.equal(stripWebsiteFooter(input),input);
});
test('remove standalone final image download and review footer',()=>{
  const input='Đoạn cuối chương.\n\nTùy chỉnh bố cục và tải về ảnh chất lượng cao\n\nHãy để lại một đánh giá giúp cộng đồng dễ dàng chọn truyện chất lượng.';
  assert.equal(stripWebsiteFooter(input),'Đoạn cuối chương.');
});
