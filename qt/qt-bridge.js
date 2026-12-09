(function(root){
  'use strict';
  const pending=new Map();
  const version='qt6-dict20261208';
  let serial=0,ready=false,dictionaryReady=false,installing=false;
  const post=packet=>{const handler=root.webkit?.messageHandlers?.hbookQT;if(!handler)return false;handler.postMessage(packet);return true;};
  const el=id=>root.document?.getElementById(id);
  function render(message=''){
    const status=el('epubQTDataStatus');if(status)status.textContent=message||(dictionaryReady?'Từ điển QT · 813.992 mục VP · đã tải.':'Chưa có từ điển QT; Gemini vẫn dịch nguyên tác.');
    const button=el('epubQTInstall');if(button){button.disabled=installing;button.textContent=dictionaryReady?'Tải lại từ điển QT':'Tải từ điển QT';}
    const cancel=el('epubQTCancelInstall');if(cancel)cancel.hidden=!installing;
  }
  function cancel(id){const p=pending.get(id);if(!p)return;pending.delete(id);clearTimeout(p.timer);post({action:'cancel',requestId:id});p.reject(Error('Đã hủy bản nháp QT.'));}
  function request({entries,terms=[],style='hd',commonNames=false,onProgress=()=>{}}){
    const id='qt-'+Date.now()+'-'+(++serial);
    const promise=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{cancel(id);},300000);
      pending.set(id,{resolve,reject,timer,onProgress});
      if(!post({action:'draft',requestId:id,entries,terms,style,commonNames})){pending.delete(id);clearTimeout(timer);reject(Error('Bản Hbook này chưa có runtime QT AI.'));}
    });
    return {id,promise};
  }
  function lookup({text,terms=[]}){
    const id='qt-ref-'+Date.now()+'-'+(++serial);
    const promise=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>cancel(id),15000);
      pending.set(id,{resolve,reject,timer,action:'lookup',onProgress:()=>{}});
      if(!post({action:'lookup',requestId:id,text,terms})){pending.delete(id);clearTimeout(timer);reject(Error('Không có bộ tra từ QT.'));}
    });
    return {id,promise};
  }
  function receive(encoded){
    let d;try{d=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return;}
    if(d.action==='status'){ready=d.ready===true;dictionaryReady=d.dictionaryReady===true||ready;installing=d.installing===true;render(d.message);return;}
    if(d.action==='installProgress'){render(String(d.message||''));return;}
    const p=pending.get(d.requestId);if(!p)return;
    if(d.action==='progress'){p.onProgress(d);return;}
    if(d.action!==(p.action||'draft'))return;
    pending.delete(d.requestId);clearTimeout(p.timer);
    if(d.error)p.reject(Error(String(d.error)));else p.resolve(d);
  }
  root.HbookQT=Object.freeze({version,referenceVersion:'qt-ref1-dict20261208',get ready(){return ready;},get dictionaryReady(){return dictionaryReady;},request,lookup,cancel,receive,
    status(){if(!post({action:'status'}))render('QT AI cần bản IPA thử nghiệm có runtime local.');},
    install(){if(!post({action:'install'}))render('QT AI cần bản IPA thử nghiệm có runtime local.');},
    installDictionary(){if(!post({action:'installDictionary'}))render('Từ điển QT cần bản IPA Hbook_AI.');},
    cancelInstall(){post({action:'cancelInstall'});}
  });
})(typeof window==='undefined'?globalThis:window);
