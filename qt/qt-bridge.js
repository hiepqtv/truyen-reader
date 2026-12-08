(function(root){
  'use strict';
  const pending=new Map();
  const version='qt6-dict20261208';
  let serial=0,ready=false,installing=false;
  const post=packet=>{const handler=root.webkit?.messageHandlers?.hbookQT;if(!handler)return false;handler.postMessage(packet);return true;};
  const el=id=>root.document?.getElementById(id);
  function render(message=''){
    const status=el('epubQTDataStatus');if(status)status.textContent=message||(ready?'QT AI v6 · 813.992 mục VP · đã tải.':'Chưa có dữ liệu QT AI trên máy.');
    const button=el('epubQTInstall');if(button){button.disabled=installing;button.textContent=ready?'Tải lại dữ liệu QT AI':'Tải dữ liệu QT AI';}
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
  function receive(encoded){
    let d;try{d=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return;}
    if(d.action==='status'){ready=d.ready===true;installing=d.installing===true;render(d.message);return;}
    if(d.action==='installProgress'){render(String(d.message||''));return;}
    const p=pending.get(d.requestId);if(!p)return;
    if(d.action==='progress'){p.onProgress(d);return;}
    if(d.action!=='draft')return;
    pending.delete(d.requestId);clearTimeout(p.timer);
    if(d.error)p.reject(Error(String(d.error)));else p.resolve(d);
  }
  root.HbookQT=Object.freeze({version,get ready(){return ready;},request,cancel,receive,
    status(){if(!post({action:'status'}))render('QT AI cần bản IPA thử nghiệm có runtime local.');},
    install(){if(!post({action:'install'}))render('QT AI cần bản IPA thử nghiệm có runtime local.');},
    cancelInstall(){post({action:'cancelInstall'});}
  });
})(typeof window==='undefined'?globalThis:window);
