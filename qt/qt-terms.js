/* Hbook QT groundwork. No model, storage, network or reader side effects. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HbookQTTerms = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Match Hbook's existing TXT convention: first definition wins, NFC terms,
  // and identical size limits. Report discarded lines instead of editing files.
  function parseTerms(text, kind = 'term') {
    if (!['name', 'term'].includes(kind)) throw new TypeError('Unsupported protected term kind.');
    const entries = [], issues = [], seen = new Set();
    const lines = String(text || '').replace(/^\uFEFF/u, '').split(/\r?\n/u);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || /^\s*[#;]/u.test(line)) continue;
      const split = line.indexOf('=');
      const source = split > 0 ? line.slice(0, split).trim().normalize('NFC') : '';
      const target = split > 0 ? line.slice(split + 1).trim().normalize('NFC') : '';
      const reason = !source || !target ? 'invalid' : source.length > 120 || target.length > 180 ? 'too-long' : seen.has(source) ? 'duplicate' : '';
      if (reason) { issues.push(Object.freeze({line: i + 1, reason})); continue; }
      seen.add(source);
      entries.push(Object.freeze({source, target, kind}));
    }
    return Object.freeze({entries: Object.freeze(entries), issues: Object.freeze(issues)});
  }

  function checkedEntry(entry, scope) {
    if (!entry || typeof entry.source !== 'string' || typeof entry.target !== 'string' ||
        !entry.source.trim() || !entry.target.trim() || /[\r\n]/u.test(entry.source + entry.target) ||
        entry.source.length > 120 || entry.target.length > 180 || !['name', 'term'].includes(entry.kind)) {
      throw new TypeError('Invalid protected dictionary entry.');
    }
    if (scope === 'common' && entry.kind !== 'name') throw new TypeError('Common protection accepts confirmed names only.');
    return Object.freeze({source: entry.source, target: entry.target, kind: entry.kind, scope});
  }

  function hasBoundary(text, start, end, term) {
    const codeChar = c => /[A-Za-z0-9_-]/u.test(c || '');
    if (codeChar(term[0]) && codeChar(text[start - 1])) return false;
    if (codeChar(term[term.length - 1]) && codeChar(text[end])) return false;
    return true;
  }

  // A small overlay index for confirmed names and the user's story glossary.
  // The 800k VP database belongs in the separate QT engine, never in this mask.
  function createIndex({commonNames = [], storyTerms = []} = {}) {
    const trie = {next: new Map(), entries: []};
    for (const [scope, entries] of [['common', commonNames], ['story', storyTerms]]) {
      const seen = new Set();
      for (const input of entries) {
        const entry = checkedEntry(input, scope);
        if (seen.has(entry.source)) continue;
        seen.add(entry.source);
        let node = trie;
        for (const c of entry.source) {
          if (!node.next.has(c)) node.next.set(c, {next: new Map(), entries: []});
          node = node.next.get(c);
        }
        node.entries.push(entry);
      }
    }

    function find(text) {
      if (typeof text !== 'string') throw new TypeError('Source must be a string.');
      const matches = [];
      let start = 0;
      while (start < text.length) {
        let node = trie, end = start, best = null;
        while (end < text.length) {
          const c = String.fromCodePoint(text.codePointAt(end));
          node = node.next.get(c);
          if (!node) break;
          end += c.length;
          for (const entry of node.entries) {
            if (!hasBoundary(text, start, end, entry.source)) continue;
            const priority = entry.scope === 'story' ? 1 : 0;
            if (!best || priority > best.priority || (priority === best.priority && end > best.end)) {
              best = {start, end, priority, entry};
            }
          }
        }
        if (best) {
          const {priority, ...match} = best;
          matches.push(Object.freeze(match));
          start = best.end;
        } else start += String.fromCodePoint(text.codePointAt(start)).length;
      }
      return Object.freeze(matches);
    }
    return Object.freeze({find});
  }

  function protect(text, index) {
    if (typeof text !== 'string') throw new TypeError('Source must be a string.');
    let prefix = '[[HQT_';
    while (text.includes(prefix)) prefix += '_';
    const matches = index.find(text), pieces = [], slots = [];
    let offset = 0;
    for (const match of matches) {
      const token = prefix + slots.length + ']]';
      pieces.push(text.slice(offset, match.start), token);
      slots.push(Object.freeze({token, source: text.slice(match.start, match.end), target: match.entry.target,
        start: match.start, end: match.end, kind: match.entry.kind, scope: match.entry.scope}));
      offset = match.end;
    }
    pieces.push(text.slice(offset));
    return Object.freeze({text: pieces.join(''), prefix, slots: Object.freeze(slots)});
  }

  // Restore in one pass: replacement text must never become another slot.
  // A decoder that loses, duplicates or changes a slot must use QT fallback.
  function restore(output, protectedText) {
    if (typeof output !== 'string' || !protectedText || !Array.isArray(protectedText.slots) ||
        !/^\[\[HQT_+$/u.test(protectedText.prefix)) throw new TypeError('Invalid protected translation.');
    const {prefix, slots} = protectedText;
    const pattern = new RegExp(prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)\\]\\]', 'gu');
    const seen = new Set();
    const cleaned = output.replace(pattern, (token, id) => {
      const slot = slots[Number(id)];
      if (!slot || slot.token !== token || seen.has(token)) throw new Error('Unknown or duplicated protected term.');
      seen.add(token);
      return '';
    });
    if (cleaned.includes(prefix) || seen.size !== slots.length) throw new Error('Missing or malformed protected term.');
    return output.replace(pattern, (_, id) => slots[Number(id)].target);
  }

  return Object.freeze({parseTerms, createIndex, protect, restore});
});
