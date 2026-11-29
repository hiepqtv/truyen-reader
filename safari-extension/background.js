/* Native messaging is permitted from an extension background script, not a content script. */
const api = typeof browser !== 'undefined' ? browser : chrome;
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'STORE_NATIVE') return false;
  (async () => {
    try {
      const response = await api.runtime.sendNativeMessage('truyen-reader', {
        type: 'STORE_CHAPTER',
        packet: message.packet
      });
      sendResponse(response || {ok:false,error:'No native response'});
    } catch (error) {
      sendResponse({ok:false,error:String(error)});
    }
  })();
  return true;
});
