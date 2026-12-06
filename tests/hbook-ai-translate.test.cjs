const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync('epub.js','utf8');
const native=fs.readFileSync('ios/ReaderViewController.swift','utf8');
const html=fs.readFileSync('index.html','utf8');
test('Chinese source detection and per-book dictionary filtering',()=>{
  const start=src.indexOf('function aiIsChinese('),end=src.indexOf('const aiDefaultTranslation=',start);
  const f=vm.runInNewContext(src.slice(start,end)+'\n({aiIsChinese,aiBookTerms,aiLocalBookTerms})');
  assert.equal(f.aiIsChinese('秦铮驾驶着机甲，秦铮驾驶着机甲，秦铮驾驶着机甲，秦铮驾驶着机甲。'),true);
  assert.equal(f.aiIsChinese('Tần Tranh đang điều khiển cơ giáp.'),false);
  assert.equal(f.aiLocalBookTerms('秦铮=Tần Tranh\n曦族=Hi tộc\n曦辉=Hi Huy\n秦铮=Không đúng','秦铮看着曦族'), '秦铮 = Tần Tranh\n曦族 = Hi tộc');
  assert.equal(f.aiBookTerms(Array.from({length:844},(_,i)=>'名'+i+'=Tên '+i).join('\n')).length,844);
});
test('Native key pool retains secure storage and respects rate limits',()=>{
  assert.match(native,/personal-keys-v2/);
  assert.match(native,/geminiMarkQuota/);
  assert.match(native,/kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);
  assert.match(native,/if invalidKey/);
  assert.match(native,/maxOutputTokens": translating \? 16384/);
  assert.match(html,/id="epubAIBookDictionary"/);
  assert.match(html,/id="epubAIKeyList"/);
  assert.match(src,/第\\s\*\\d\+\\s\*章/);
});

test('Fast Chinese translation requests supported thinking levels without strict schema, and preserves validation',()=>{
  assert.match(native,/if !quickTranslation \{ generation\["responseJsonSchema"\] = schema \}/);
  assert.match(native,/generation\["thinkingConfig"\] = \["thinkingLevel": "MINIMAL"\]/);
  assert.match(native,/generation\["thinkingConfig"\] = \["thinkingLevel": "LOW"\]/);
  assert.match(src,/fastTranslation:job\.fastTranslation/);
  assert.match(src,/aiDecodeStructuredBatch\(String\(d\.text\|\|''\),job\.parts\[index\],job\.nameMasks\[index\],job\.translating\)/);
  assert.match(html,/id="epubAITranslationSpeed"/);
  assert.match(html,/id="epubAIProbe"/);
  assert.match(native,/"elapsedSeconds": Int\(Date\(\)\.timeIntervalSince\(requestedAt\)\)/);
});
