/* On-device QT AI for discovery book titles only. No chapter/Gemini calls. */
(()=>{'use strict';
const bridge=window.webkit?.messageHandlers?.hbookTitleAI,version='qt6-titles-v1';
const key='hbook-title-ai-cache-v1',cache=new Map(),failed=new Set();
let state={available:!!bridge,ready:false,installing:false,message:''},active=null,timer=null;
try{for(const [s,t] of JSON.parse(localStorage.getItem(key)||'[]').slice(-600))if(valid(s,t))cache.set(s,t);}catch{}
function notify(){window.dispatchEvent(new CustomEvent('hbook-title-ai-change'));}
function send(packet){try{bridge?.postMessage(packet);}catch{}}
function source(s){return String(s??'').normalize('NFC').trim();}
function valid(s,t){
 if(typeof s!=='string'||typeof t!=='string'||s.length>240||!t.trim()||t.length>500||/[\p{Script=Han}\r\n<>]/u.test(t)||/\[N\d*\]/.test(t))return false;
 const nums=x=>JSON.stringify((x.match(/\d+(?:[.,]\d+)?/g)||[]).sort());
 if(nums(s)!==nums(t))return false;
 for(const code of s.match(/[A-Za-z]{1,10}\d[A-Za-z0-9_.-]*/g)||[])if(!t.includes(code))return false;
 const han=(s.match(/\p{Script=Han}/gu)||[]).length,letters=(t.match(/\p{L}/gu)||[]).length;
 if(/(?:^|\s)(\p{L}{1,20})(?:\s+\1){3}(?=\s|$)/iu.test(t)||(/^T(?=\s|[,;:])/.test(t)&&!/[A-Za-z]/.test(s)))return false;
 return han>=4&&letters>=han*1.3&&t.length<=Math.max(80,s.length*8);
}
function remember(s,t){cache.delete(s);cache.set(s,t);while(cache.size>600)cache.delete(cache.keys().next().value);}
function save(){try{localStorage.setItem(key,JSON.stringify([...cache]));}catch{}}
function cancel(){if(active)send({action:'cancel',requestId:active.id});clearTimeout(timer);active=null;}
function finish(){clearTimeout(timer);active=null;save();notify();}
function translate(titles){
 if(!bridge||!state.ready||state.installing)return;
 const want=[...new Set(titles.map(source))].filter(s=>s.length<=240&&!/[\r\n]/.test(s)&&(s.match(/\p{Script=Han}/gu)||[]).length>=4&&!cache.has(s)&&!failed.has(s));
 if(active&&JSON.stringify(active.want)===JSON.stringify(want))return;
 cancel();if(!want.length)return;
 const entries=want.slice(0,24),id='title-'+Date.now()+'-'+Math.random().toString(36).slice(2);
 active={id,entries,want};
 timer=setTimeout(()=>{if(active?.id!==id)return;for(const s of entries)failed.add(s);cancel();notify();},90000);
 send({action:'titles',requestId:id,entries});
}
function receive(encoded){
 let p;try{p=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return;}
 if(p.action==='status'){state={...state,ready:!!p.ready,installing:!!p.installing,message:String(p.message||'')};notify();return;}
 if(p.action==='installProgress'){state={...state,message:String(p.message||'')};notify();return;}
 if(!active||p.requestId!==active.id)return;
 if(p.action==='title'&&active.entries.includes(p.source)){
   if(Number(p.neural)>0&&Number(p.fallback)===0&&valid(p.source,p.text))remember(p.source,p.text.trim().replace(/^\p{L}/u,c=>c.toLocaleUpperCase('vi')));
   else failed.add(p.source);
 }else if(p.action==='titles'){for(const s of active.entries)if(!cache.has(s))failed.add(s);finish();}
}
window.HbookTitleAI={version,receive,state:()=>({...state}),get:s=>cache.get(source(s))||'',translate,cancel,suspend:()=>{cancel();send({action:'release'});},
 install:()=>{failed.clear();send({action:'install'});},cancelInstall:()=>send({action:'cancelInstall'}),status:()=>send({action:'status'})};
send({action:'status'});
})();
