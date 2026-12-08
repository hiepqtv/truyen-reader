'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const qt = require('../qt/qt-terms.js');

test('QT TXT overlay preserves first definition and reports bad lines without changing input', () => {
  const text = '\uFEFF# Ghi chú\r\n秦铮=Tần Tranh\r\n秦铮=Tên khác\r\nbad\r\n机甲=cơ giáp=thiết bị\r\n空=\r\n';
  const parsed = qt.parseTerms(text);
  assert.deepEqual(parsed.entries.map(e => [e.source, e.target]), [['秦铮', 'Tần Tranh'], ['机甲', 'cơ giáp=thiết bị']]);
  assert.deepEqual(parsed.issues.map(e => [e.line, e.reason]), [[3, 'duplicate'], [4, 'invalid'], [6, 'invalid']]);
  assert.equal(text.includes('秦铮=Tên khác'), true);
  assert.throws(() => qt.parseTerms('他=hắn', 'pronoun'));
});

test('Story terms outrank a longer common-name match and longest match wins within a scope', () => {
  const commonNames = qt.parseTerms('秦铮=Đọc sai\n秦铮机甲=Tên chung dài', 'name').entries;
  const storyTerms = qt.parseTerms('秦=Tần\n秦铮=Tần Tranh\n机甲=cơ giáp').entries;
  const index = qt.createIndex({commonNames, storyTerms});
  const matches = index.find('秦铮机甲');
  assert.deepEqual(matches.map(m => [m.entry.target, m.entry.scope]), [['Tần Tranh', 'story'], ['cơ giáp', 'story']]);
  assert.equal(qt.restore(qt.protect('秦铮机甲', index).text, qt.protect('秦铮机甲', index)), 'Tần Tranhcơ giáp');
  assert.throws(() => qt.createIndex({commonNames: storyTerms}));
});

test('Matches retain UTF-16 source offsets around rare Han and do not alias technical codes', () => {
  const index = qt.createIndex({storyTerms: qt.parseTerms('𧔜铮=Tên hiếm\nLY2-01=Hi Huy LY2-01').entries});
  const text = '😀𧔜铮 nhìn LY2-01, LY2-010 và XLY2-01; LY2-01.';
  const matches = index.find(text);
  assert.equal(matches.length, 3);
  assert.equal(matches[0].start, 2);
  assert.equal(matches[0].end, 5);
  for (const match of matches) assert.equal(text.slice(match.start, match.end), match.entry.source);
  assert.equal(index.find('ly2-01').length, 0);
});

test('Repeated names get independent slots and restoring never replaces another character pronoun', () => {
  const index = qt.createIndex({storyTerms: qt.parseTerms('秦铮=Tần Tranh\n绿骷髅=Lục Khô Lâu').entries});
  const p = qt.protect('秦铮看着秦铮。他说：“我帮她。”', index);
  assert.equal(p.slots.length, 2);
  assert.notEqual(p.slots[0].token, p.slots[1].token);
  const output = p.slots[0].token + ' nhìn ' + p.slots[1].token + '. Hắn nói: “Tôi giúp cô ấy.”';
  assert.equal(qt.restore(output, p), 'Tần Tranh nhìn Tần Tranh. Hắn nói: “Tôi giúp cô ấy.”');
  assert.equal(index.find('他我她').length, 0);
  assert.deepEqual(qt.protect('Không có từ khớp.', index).slots, []);
});

test('Literal markers do not collide and restoration rejects missing, unknown, duplicate or mutated slots', () => {
  const index = qt.createIndex({storyTerms: qt.parseTerms('秦铮=Tần Tranh').entries});
  const p = qt.protect('[[HQT_0]] 秦铮', index);
  assert.notEqual(p.prefix, '[[HQT_');
  assert.equal(qt.restore(p.text, p), '[[HQT_0]] Tần Tranh');
  const token = p.slots[0].token;
  for (const bad of ['', token + token, p.prefix + '9]]', p.prefix + '00]]', p.prefix + 'abc]]']) {
    assert.throws(() => qt.restore(bad, p), bad);
  }
  assert.throws(() => qt.restore(token.replace('HQT', 'Hqt'), p));
});

test('Restoring uses a single pass and has no fixed twenty-name limit', () => {
  const entries = Array.from({length: 40}, (_, i) => ({source: '人' + i + '号', target: i === 0 ? '[[HQT_1]]' : 'Tên ' + i, kind: 'name'}));
  const index = qt.createIndex({storyTerms: entries});
  const p = qt.protect(entries.map(e => e.source).join('、'), index);
  assert.equal(p.slots.length, 40);
  assert.equal(qt.restore(p.text, p), entries.map(e => e.target).join('、'));
});

test('Core works in a browser context without network, storage, DOM or mutable globals', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('qt/qt-terms.js', 'utf8'), context);
  const api = context.HbookQTTerms;
  const parsed = api.parseTerms('秦铮=Tần Tranh');
  const index = api.createIndex({storyTerms: parsed.entries});
  const protectedText = api.protect('秦铮', index);
  assert.equal(api.restore(protectedText.text, protectedText), 'Tần Tranh');
  assert.equal(Object.isFrozen(protectedText.slots), true);
  assert.equal(Object.isFrozen(parsed.entries[0]), true);
});
