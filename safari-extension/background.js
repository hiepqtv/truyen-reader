/* Safari iOS: native bridge and optional one-chapter-tab-per-book cleanup. */
const api = typeof browser !== 'undefined' ? browser : chrome;

// A chapter URL has /truyen/<book-slug>/.../chuong-N at the end.
// Never close a book listing, a nonchapter page, or a different book.
function chapterBookKey(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || !/^(www\.)?webtruyendich\.com$/.test(u.hostname)) return null;
    const segments = u.pathname.split('/').filter(Boolean);
    if (segments.length < 4 || segments[0] !== 'truyen' ||
        !/^chuong-\d+(?:-|$)/i.test(segments[segments.length-1])) return null;
    return segments[1].toLowerCase();
  } catch { return null; }
}
async function keepOnlyCurrentChapterTab(sender, expectedUrl) {
  const current = sender?.tab;
  if (!Number.isInteger(current?.id) || !Number.isInteger(current?.windowId)) return;
  const key = chapterBookKey(expectedUrl);
  if (!key || chapterBookKey(current.url) !== key) return;
  const cfg = await api.storage.local.get('keepLatestChapterTab');
  if (cfg.keepLatestChapterTab === false) return;
  if (!api.tabs?.query || !api.tabs?.remove) return;

  const tabs = await api.tabs.query({windowId: current.windowId});
  // Ignore stale / background tab events. Only the selected chapter can prune.
  const selected = tabs.find(t => t.id === current.id);
  if (!selected?.active || chapterBookKey(selected.url) !== key) return;
  const older = tabs.filter(t => t.id !== current.id &&
    !t.active && t.incognito === selected.incognito &&
    chapterBookKey(t.url) === key && Number.isInteger(t.id));
  if (older.length) await api.tabs.remove(older.map(t => t.id));
}
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'STORE_NATIVE') {
    (async () => {
      try {
        const response = await api.runtime.sendNativeMessage('truyen-reader', {
          type: 'STORE_CHAPTER', packet: message.packet
        });
        sendResponse(response || {ok:false,error:'No native response'});
      } catch(error) {
        sendResponse({ok:false,error:String(error)});
      }
    })();
    return true;
  }
  if (message?.type === 'KEEP_LATEST_TAB') {
    (async () => {
      try { await keepOnlyCurrentChapterTab(sender,message.url); sendResponse({ok:true}); }
      catch(error) { console.warn('Cannot manage Safari chapter tabs',error); sendResponse({ok:false}); }
    })();
    return true;
  }
  return false;
});
