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
const {sourceProfile,novelSlugFromURL}=vm.runInNewContext(
  app.slice(begin,end)+'\n({sourceProfile,novelSlugFromURL})',{URL}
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

test('EPUB AI editor leaves original ZIP untouched and stores only reviewed chapter drafts',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const html=fs.readFileSync('index.html','utf8');
  const from=epub.indexOf('function aiNormalizeMechaCounters(');
  const to=epub.indexOf('async function originalChapter(',from);
  assert.ok(from>=0&&to>from,'EPUB version selection exists');
  const chosen=vm.runInNewContext(epub.slice(from,to)+'\nchosenBody',{window:{hbookAIGetPrefs:()=>({auto:false})}});
  const book={epubEditedMode:true,epubEdits:{2:{body:'Bản biên tập'}}};
  assert.equal(chosen(book,'Convert gốc',2),'Bản biên tập');
  assert.equal(chosen(book,'Chương khác',3),'Chương khác');
  book.epubEditedMode=false;
  assert.equal(chosen(book,'Convert gốc',2),'Convert gốc');
  assert.match(epub,/chapter_1/);
  assert.match(epub,/originalChapter/);
  assert.match(epub,/epubEdits\[aiIndex\]/);
  assert.match(html,/id="epubAIOriginal"/);
  assert.match(html,/id="epubAIPreview"/);
  assert.match(html,/id="epubAIUseGlossary"/);
});
test('Gemini key stays in native Keychain and API calls use authenticated HTTPS',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  assert.match(swift,/import Security/);
  assert.match(swift,/kSecClassGenericPassword/);
  assert.match(swift,/kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);
  assert.match(swift,/generativelanguage\.googleapis\.com\/v1beta\/models/);
  assert.match(swift,/x-goog-api-key/);
  assert.match(swift,/message\.frameInfo\.isMainFrame/);
  assert.match(epub,/action:'saveKey'/);
  assert.match(epub,/action:'edit'/);
});

test('Mecha classifier fixes unit đài only in named mecha contexts',()=>{
  const source=fs.readFileSync('epub.js','utf8');
  const start=source.indexOf('function aiNormalizeMechaCounters(');
  const end=source.indexOf('\nfunction chosenBody(',start);
  assert.ok(start>=0&&end>start);
  const clean=vm.runInNewContext(source.slice(start,end)+'\naiNormalizeMechaCounters');
  assert.equal(clean('Ba đài đào sọ'), 'Ba cỗ đào sọ');
  assert.equal(clean('hai đài Hổ Răng Kiếm'), 'hai cỗ Hổ Răng Kiếm');
  assert.equal(clean('22 đài cơ giáp'), '22 cỗ cơ giáp');
  assert.equal(clean('hai đài Thương Binh'), 'hai cỗ Thương Binh');
  assert.equal(clean('đài truyền hình, đài quan sát, đài chỉ huy'), 'đài truyền hình, đài quan sát, đài chỉ huy');
  assert.match(source,/aiMechaPrompt/);
  assert.match(source,/aiEl\('epubAIReviewTerms'\)\.onclick/);
});

test('Auto EPUB opens start Gemini only for an eligible unsaved chapter',()=>{
  const epub=fs.readFileSync('epub.js','utf8'), app=fs.readFileSync('app.js','utf8');
  const html=fs.readFileSync('index.html','utf8');
  assert.match(epub,/function aiOnChapterOpened\(/);
  assert.match(epub,/function aiBeginAuto\(/);
  assert.match(epub,/aiRun\(false,true\)/);
  assert.match(epub,/aiAutoSaveResult\(/);
  assert.match(epub,/aiOnChapterOpened\(book,data\)/);
  assert.match(app,/window\.hbookAIGetPrefs/);
  assert.match(app,/window\.hbookAISetPrefs/);
  assert.match(html,/id="epubAIAuto"/);
  assert.match(html,/id="epubAIReaderStatus"/);
});
test('Auto EPUB cleaner drops identical chapter headers, not narrative paragraphs',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const start=epub.indexOf('function aiStripRepeatedHeadings(');
  const end=epub.indexOf('\nfunction chosenBody(',start);
  const clean=vm.runInNewContext(epub.slice(start,end)+'\naiStripRepeatedHeadings');
  assert.equal(
    clean('Câu đầu.\n\nThứ 35 chương Hải tặc đột kích\n\nNội dung tiếp.\n\nChương 35: Hải tặc đột kích','Thứ 35 chương Hải tặc đột kích'),
    'Câu đầu.\n\nNội dung tiếp.');
  assert.equal(clean('Một nhân vật nhắc tới chương 35 trong lời thoại.','Thứ 35 chương Hải tặc đột kích'),
    'Một nhân vật nhắc tới chương 35 trong lời thoại.');
});
test('API quota and key errors use different actionable messages',()=>{
  assert.match(swift,/case 401:/);
  assert.match(swift,/case 403:/);
  assert.match(swift,/case 429:/);
  assert.match(swift,/"errorCode": code/);
});

test('Reader AI notifications auto-dismiss and never cover the bottom of text',()=>{
  const epub=fs.readFileSync('epub.js','utf8'), css=fs.readFileSync('style.css','utf8');
  assert.match(epub,/kind==='success'\?2300/);
  assert.match(epub,/el\.classList\.add\('hidden'\)/);
  assert.match(epub,/aiBanner\('AI '\+\(aiChunkJob/);
  const toast=css.slice(css.indexOf('#epubAIReaderStatus {'),css.indexOf('#epubAIReaderStatus.hidden'));
  assert.match(toast,/top:calc/);
  assert.doesNotMatch(toast,/bottom:/);
  assert.match(toast,/pointer-events:none/);
});

test('Fast EPUB editing uses fewer chunks, limited concurrency and more natural literary instructions',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const css=fs.readFileSync('style.css','utf8');
  assert.match(epub,/function aiBuildStructuredParts\(text,limit=5200,maxItems=32\)/);
  assert.match(epub,/job\.pending\.size<2/);
  assert.match(epub,/localTerms/);
  assert.match(epub,/văn xuôi tự nhiên, sáng rõ/);
  assert.match(epub,/không thêm lược chi tiết/);
  const top=css.slice(css.indexOf('#epubAIReaderStatus {'),css.indexOf('#epubAIReaderStatus.hidden'));
  assert.match(top,/font-size:10px/);
  assert.match(top,/max-width:min\(50vw,240px\)/);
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

test('Quality revision keeps original EPUB and uses adjacent chunk context',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const html=fs.readFileSync('index.html','utf8');
  assert.match(epub,/const previous=index>0\?job\.parts\[index-1\]\.source/);
  assert.match(epub,/const following=index<job\.parts\.length-1\?job\.parts\[index\+1\]\.source/);
  assert.match(epub,/previous,following,glossary:localTerms,style/);
  assert.match(epub,/function aiAutoSaveResult\(value\)/);
  assert.match(epub,/aiEl\('epubAIReedit'\)\.onclick/);
  assert.match(html,/id="epubAIReedit"/);
});

test('EPUB prose prompt applies editor-level sci-fi dialogue and action polish',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  assert.match(epub,/Câu kể: ưu tiên chủ-vị rõ/);
  assert.match(epub,/Lời thoại: nói như người Việt/);
  assert.match(epub,/Khoa huyễn: thuật ngữ cơ giáp/);
  assert.match(epub,/TIÊU CHUẨN BIÊN TẬP BẮT BUỘC/);
  assert.match(epub,/Đọc soát lần cuối/);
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
test('Gemini EPUB protects Vietnamese names and rejects removed markers',()=>{
  const source=fs.readFileSync('epub.js','utf8');
  const begin=source.indexOf('function aiSpeakerNames('),end=source.indexOf('function aiStripRepeatedHeadings(',begin);
  assert.ok(begin>0&&end>begin);
  const funcs=vm.runInNewContext(source.slice(begin,end)+
    '\n({aiSpeakerNames,aiMaskProperNames,aiUnmaskProperNames,aiRepairSpeakerLabels})');
  const sourceText='Dương Anh KU-01: “Viên Đinh tới rồi.”\n\nBinh Phong QQ2-02: “Tôi ổn.”\n\nViên Đinh GR2-02: “Chân trái bị hỏng.”';
  const names=funcs.aiSpeakerNames(sourceText);
  for(const n of ['Dương Anh','Binh Phong','Viên Đinh'])assert.ok(names.includes(n));
  const masked=funcs.aiMaskProperNames(sourceText,names);
  assert.ok(!masked.text.includes('Viên Đinh'));
  assert.ok(masked.tokens.length>=3);
  assert.equal(funcs.aiUnmaskProperNames(masked.text,masked.tokens),sourceText);
  assert.throws(()=>funcs.aiUnmaskProperNames(masked.text.replace(/ZXQNAME\d{3}ZXQ/,'đại từ sai'),masked.tokens));
  const bad='Dương Anh KU-01: “Có.”\n\nBinh ong QQ2-02: “Ổn.”\n\nNgười Làm Vườn GR2-02: “Chân bị hỏng.”';
  const fixed=funcs.aiRepairSpeakerLabels(sourceText,bad);
  assert.ok(fixed.includes('Binh Phong QQ2-02:'));
  assert.ok(fixed.includes('Viên Đinh GR2-02:'));
});

test('AI EPUB keeps quoted speech but does not quote narrative or system panels',()=>{
  const source=fs.readFileSync('epub.js','utf8');
  const a=source.indexOf('function aiQuoteStyle('),b=source.indexOf('function aiStripRepeatedHeadings(',a);
  assert.ok(a>0&&b>a);
  const fn=vm.runInNewContext(source.slice(a,b)+'\naiRestoreDialoguePunctuation');
  const original='“Rút lui ngay!”\n\nGiọng Đỗ Băng vang lên trong kênh liên lạc.\n\n[Hệ thống: Đếm ngược 10 giây]';
  const edited='Rút lui ngay!\n\nGiọng Đỗ Băng vang lên trong kênh liên lạc.\n\n[Hệ thống: Đếm ngược 10 giây]';
  const fixed=fn(original,edited);
  assert.equal(fixed,'“Rút lui ngay!”\n\nGiọng Đỗ Băng vang lên trong kênh liên lạc.\n\n[Hệ thống: Đếm ngược 10 giây]');
  assert.equal(fn('Câu tường thuật.\n\nNội dung khác.', 'Câu tường thuật.\n\nNội dung khác.'),'Câu tường thuật.\n\nNội dung khác.');
  assert.match(source,/aiDialoguePrompt/);
  assert.match(source,/job.instructions,aiMechaPrompt,aiDialoguePrompt,aiTerminologyPrompt/);
});

test('EPUB terminology keeps sci-fi proper nouns and mecha counters contextually',()=>{
  const src=fs.readFileSync('epub.js','utf8');
  const a=src.indexOf('function aiNormalizeMechaCounters(');
  const b=src.indexOf('function aiEscapeRegExp(',a);
  const counter=vm.runInNewContext(src.slice(a,src.indexOf('function aiSpeakerNames(',a))+'\naiNormalizeMechaCounters');
  assert.equal(counter('ba đài Sơn Miêu, hai đài Trùng Răng Cưa'),'ba cỗ Sơn Miêu, hai cỗ Trùng Răng Cưa');
  assert.equal(counter('đài truyền hình, đài quan sát'),'đài truyền hình, đài quan sát');
  const c=src.indexOf('function aiRestoreKnownTerms(');
  const d=src.indexOf('function aiUnmaskProperNames(',c);
  assert.ok(a>=0&&b>a&&c>b&&d>c);
  const restore=vm.runInNewContext(src.slice(c,d)+'\naiRestoreKnownTerms');
  assert.equal(restore('Sơn Miêu phóng tới.\n\nTrùng Răng Cưa quay đầu.',
    'Mèo rừng phóng tới.\n\nSâu răng cưa quay đầu.'),'Sơn Miêu phóng tới.\n\nTrùng Răng Cưa quay đầu.');
  assert.equal(restore('Một con mèo rừng chạy qua.','Một con Mèo rừng chạy qua.'),'Một con Mèo rừng chạy qua.');
  assert.equal(restore('Sơn Miêu ở đoạn trước.\n\nCon mèo rừng xuất hiện.',
    'Mèo rừng ở đoạn trước.\n\nCon mèo rừng xuất hiện.'),'Sơn Miêu ở đoạn trước.\n\nCon mèo rừng xuất hiện.');
  assert.match(src,/aiTerminologyPrompt/);
  assert.match(src,/Trùng Răng Cưa/);
});

test('Python-style editing batches preserve original paragraph IDs and order',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const a=epub.indexOf('function aiBuildStructuredParts('),b=epub.indexOf('function aiLaunchChunks(',a);
  assert.ok(a>0&&b>a);
  const functions=vm.runInNewContext(epub.slice(a,b)+'\n({aiBuildStructuredParts,aiDecodeStructuredBatch})',
    {aiUnmaskProperNames:(text)=>text});
  const source='Dương Anh bước vào.\n\n“Chuyện gì xảy ra?”\n\nSơn Miêu xuất hiện.';
  const parts=functions.aiBuildStructuredParts(source,36,5);
  assert.ok(parts.length>1);
  const ids=parts.flatMap(x=>x.entries.map(y=>y.id));
  assert.deepEqual([...ids],[0,1,2]);
  const output=parts.map(p=>functions.aiDecodeStructuredBatch(
    JSON.stringify({edits:p.entries.map(item=>({id:item.id,text:item.text}))}),p,[])).join('');
  assert.equal(output,source);
  const wrong=parts[0].entries.map((e)=>({id:e.id,text:e.text}));
  wrong[0].id=99;
  assert.throws(()=>functions.aiDecodeStructuredBatch(JSON.stringify({edits:wrong}),parts[0],[]));
  assert.throws(()=>functions.aiDecodeStructuredBatch('{"edits":[]}',parts[0],[]));
  assert.throws(()=>functions.aiDecodeStructuredBatch('No JSON',parts[0],[]));
});
test('Structured editing uses Gemini JSON schema, resumable native storage and reference EPUB style',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const html=fs.readFileSync('index.html','utf8');
  const app=fs.readFileSync('app.js','utf8');
  const swift=fs.readFileSync('ios/ReaderViewController.swift','utf8');
  assert.match(epub,/structured:true/);
  assert.match(epub,/epubAIWork/);
  assert.match(epub,/window\.hbookAISaveBooks\?\.\(\)/);
  assert.match(epub,/aiAnalyzeReferenceStyle/);
  assert.match(epub,/styleRules/);
  assert.match(html,/id="epubAIReference"/);
  assert.match(html,/id="epubAIAnalyzeStyle"/);
  assert.match(app,/window\.hbookAISaveBooks/);
  assert.match(swift,/responseJsonSchema/);
  assert.match(swift,/responseMimeType/);
  assert.match(swift,/structured \? 30 : 120/);
});

test('EPUB styles persist two editorial examples and reuse analyzed references without Gemini calls',()=>{
  const epub=fs.readFileSync('epub.js','utf8');
  const html=fs.readFileSync('index.html','utf8');
  assert.match(epub,/function aiStyleState\(\)/);
  assert.match(epub,/styleProfiles/);
  assert.match(epub,/activeStyles/);
  assert.match(epub,/\.slice\(-2\)/);
  assert.match(epub,/if\(stored&&!force\)/);
  assert.match(epub,/aiActivateStyle\(stored\)/);
  assert.match(epub,/aiCombinedStyles\(\)/);
  assert.match(epub,/const style=aiCombinedStyles\(\)/);
  assert.match(epub,/styleProfiles:list,activeStyles:chosen/);
  assert.match(html,/id="epubAISavedStyles"/);
  assert.match(html,/id="epubAIReanalyzeStyle"/);
});
