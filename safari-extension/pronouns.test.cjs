const test=require('node:test');
const assert=require('node:assert/strict');
const {apply,cleanRules}=require('./pronouns.js');
const rules={enabled:true,rules:[{from:'anh',to:'hắn'},{from:'anh ấy',to:'hắn'},{from:'ông',to:'lão'}]};
test('longer phrase takes priority, exactly once',()=>{
  assert.equal(apply('anh ấy nói với anh.',rules),'hắn nói với hắn.');
});
test('does not touch partial words',()=>{
  assert.equal(apply('không trông chồng ánh anh chàng ông.',rules),'không trông chồng ánh hắn chàng lão.');
});
test('preserves case',()=>{
  assert.equal(apply('Anh ấy, ANH ẤY và Anh gặp ANH.',rules),'Hắn, HẮN và Hắn gặp HẮN.');
});
test('title case in multiword pronouns',()=>{
  assert.equal(apply('Anh Ấy gặp anh ấy.',rules),'Hắn gặp hắn.');
});
test('does not reapply replacement output',()=>{
  assert.equal(apply('anh', {enabled:true,rules:[{from:'anh',to:'hắn'},{from:'hắn',to:'ta'}]}),'hắn');
});
test('off means original text unchanged',()=>{
  assert.equal(apply('Anh ấy', {...rules,enabled:false}),'Anh ấy');
});
test('punctuation and diacritics work',()=>{
  assert.equal(apply('“anh ấy” (anh), ông!',rules),'“hắn” (hắn), lão!');
});
test('rules reject duplicates and prioritize lengths',()=>{
  const r=cleanRules([{from:'anh',to:'hắn'},{from:'anh ấy',to:'hắn'},{from:'ANH',to:'ta'}]);
  assert.deepEqual(r.map(x=>x.from),['anh ấy','anh']);
});
test('never changes original input',()=>{
  const original='anh ấy không nói';
  apply(original,rules);assert.equal(original,'anh ấy không nói');
});
