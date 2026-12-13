'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('hbook-qt.js','utf8');
function setup(data){const window={HbookQTData:data};vm.runInNewContext(code,{window});return window.HbookQT;}
test('QT longest match handles both scripts and retains unknown text',()=>{
 const q=setup({phrases:{'武夫':'võ phu','隔壁':'hàng xóm','那些事':'những chuyện đó','創作':'sáng tác','创作':'sáng tác'},readings:{'測':'trắc','试':'thí'}});
 assert.equal(q.title('大周第一武夫'),'Đại Chu đệ nhất vũ phu');
 assert.equal(q.title('離婚後，隔壁那些事'),'Sau khi ly hôn, nhà bên những chuyện đó');
 assert.equal(q.title('創作'),'Sáng tác');
 assert.equal(q.title('创作'),'Sáng tác');
 assert.equal(q.author('醉不致死'),'Túy Bất Trí Tử');
 assert.equal(q.title('測试'),'Trắc thí');
 assert.equal(q.title('𰻞'),'𰻞');
 assert.equal(q.title('Truyện khoa huyễn'),'Truyện khoa huyễn');
 assert.equal(q.translate('AI科技樹2026'),'AI cây công nghệ 2026');
});
test('QT uses raw rows for extension operations and only projects display metadata',()=>{
 const shell=fs.readFileSync('hbook-shell.js','utf8'),html=fs.readFileSync('index.html','utf8'),workflow=fs.readFileSync('.github/workflows/build-safari-extension.yml','utf8');
 assert.match(shell,/grid\(list,S\.rows,row=>openDetail\(p,row\),discoverDisplay\)/);
 assert.match(shell,/libraryTitle:translated\|\|qtTitle\(row\.title\),libraryAuthor:qtAuthor\(row\.author\)/);
 assert.match(shell,/button\(qtTitle\(c\.label\),/);
 assert.match(shell,/E\.run\(p,cat\.script,\[cat\.input,String\(next/);
 assert.match(shell,/qtText\(b\.description\)/);
 assert.match(shell,/api\.settings\(\)\.qtDiscover!==false/);
 assert.match(html,/hbook-qt\.js" defer><\/script><script src="hbook-title-ai\.js" defer><\/script><script src="hbook-covers\.js" defer><\/script><script src="hbook-opds\.js" defer><\/script><script src="hbook-shell\.js/);
 assert.match(workflow,/cp build\/qt\/hbook-qt-data\.js build\/qt\/QT-UNICODE-LICENSE\.txt/);
 assert.doesNotMatch(code,/fetch\(|gemini|nativeRequest|webkit\.messageHandlers/i);
});
