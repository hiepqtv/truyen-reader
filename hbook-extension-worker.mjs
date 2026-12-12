/* VBook's synchronous public-source API, inside an isolated, disposable worker. */
import {DOMParser} from 'linkedom/worker';
const decode=(encoded,charset='utf-8')=>new TextDecoder(charset||'utf-8').decode(Uint8Array.from(atob(encoded||''),c=>c.charCodeAt(0)));
const textOf=n=>String(n?.textContent||'').replace(/\s+/gu,' ').trim();
function parse(html,base=''){
  const raw=String(html||'');
  const doc=new DOMParser().parseFromString(/<html[\s>]/i.test(raw)?raw:'<html><body>'+raw+'</body></html>','text/html');
  return wrap(doc,base);
}
function wrap(node,base){
  if(!node)return null;
  const w={
    select:s=>elements(Array.from(node.querySelectorAll(String(s))),base),
    selectFirst:s=>wrap(node.querySelector(String(s)),base),
    text:()=>textOf(node),ownText:()=>Array.from(node.childNodes||[]).filter(n=>n.nodeType===3).map(textOf).join(' ').trim(),
    html:()=>node.innerHTML??node.documentElement?.outerHTML??'',
    outerHtml:()=>node.outerHTML??node.documentElement?.outerHTML??'',
    attr:(name,value)=>{
      name=String(name);
      if(value!==undefined){node.setAttribute?.(name,String(value));return w;}
      const a=node.getAttribute?.(name.replace(/^abs:/,''))||'';
      if(name.startsWith('abs:')){try{return a?new URL(a,base).href:'';}catch{return '';}}
      return a;
    },
    absUrl:name=>w.attr('abs:'+name),hasAttr:name=>!!node.hasAttribute?.(name),
    id:()=>node.id||'',className:()=>String(node.className||''),tagName:()=>String(node.tagName||'').toLowerCase(),
    parent:()=>wrap(node.parentElement,base),children:()=>elements(Array.from(node.children||[]),base),
    child:i=>wrap(node.children?.[i],base),nextElementSibling:()=>wrap(node.nextElementSibling,base),
    previousElementSibling:()=>wrap(node.previousElementSibling,base),
    remove:()=>{node.remove?.();return w;},getElementById:id=>wrap(node.getElementById?.(id)||null,base)
  };
  return w;
}
function elements(nodes,base){
  const result=nodes.map(n=>wrap(n,base));
  result.size=()=>result.length;result.isEmpty=()=>!result.length;result.get=i=>result[i]||null;
  result.first=()=>result[0]||null;result.last=()=>result[result.length-1]||null;
  result.text=()=>result.map(x=>x.text()).join(' ');result.html=()=>result.map(x=>x.html()).join('\n');
  result.outerHtml=()=>result.map(x=>x.outerHtml()).join('\n');
  result.attr=(name,value)=>value===undefined?(result.first()?.attr(name)||''):(result.forEach(x=>x.attr(name,value)),result);
  result.select=s=>elements([...new Set(nodes.flatMap(n=>Array.from(n.querySelectorAll(String(s)))))],base);
  result.remove=()=>{result.forEach(x=>x.remove());return result;};
  return result;
}
function expand(files,name,seen=new Set()){
  name=String(name).replace(/^src\//,'');
  if(!Object.prototype.hasOwnProperty.call(files,name))throw Error('Thiếu tệp script: '+name);
  if(seen.has(name))return '';
  seen.add(name);
  // VBook source packages normally import helpers with literal load("file.js").
  return files[name].replace(/\bload\s*\(\s*(['"])([A-Za-z0-9_./-]+)\1\s*\)\s*;?/g,(_,q,path)=>'\n'+expand(files,path,seen)+'\n');
}
function normalizeRequest(url,options,base){
  const o=options&&typeof options==='object'?options:{};
  const u=new URL(String(url),base);
  if(o.params&&typeof o.params==='object')for(const [k,v] of Object.entries(o.params))u.searchParams.set(k,String(v));
  u.hash='';
  const method=String(o.method||'GET').toUpperCase();
  if(!['GET','POST'].includes(method))throw Error('Chỉ hỗ trợ GET và POST công khai.');
  const headers={};
  if(o.headers&&typeof o.headers==='object')for(const [k,v] of Object.entries(o.headers)){
    if(!/^(accept|accept-language|content-type|referer|origin|x-requested-with|user-agent)$/i.test(k))throw Error('Header chưa hỗ trợ: '+k);
    headers[k.toLowerCase()]=String(v);
  }
  let body=o.body??o.data??'';
  if(body&&typeof body==='object'){
    body=/json/i.test(headers['content-type']||'')?JSON.stringify(body):new URLSearchParams(Object.entries(body).map(([k,v])=>[k,String(v)])).toString();
  }
  body=String(body||'');
  if(method==='GET')body='';
  if(body.length>65536)throw Error('Nội dung yêu cầu quá lớn.');
  return {url:u.href,method,headers,body};
}
function run(packet){
  const {files,script,args,source,replies}=packet;
  let missing=null;
  const fetch=(url,options)=>{
    const req=normalizeRequest(url,options,source),key=JSON.stringify(req);
    const reply=replies.find(x=>x.key===key);
    if(!reply){if(!missing)missing={key,req};throw Error('Hbook đang lấy dữ liệu công khai.');}
    const r=reply.response;
    if(r.error)throw Error(r.error);
    const read=charset=>decode(r.data,charset||'utf-8');
    return {ok:r.status>=200&&r.status<300,status:r.status,url:r.url,
      text:read,json:()=>JSON.parse(read()),html:charset=>parse(read(charset),r.url),
      headers:r.headers||{}};
  };
  const Response={success:(data,next)=>({ok:true,data,next:next??null}),error:message=>({ok:false,error:String(message||'Extension báo lỗi.')})};
  const Html={parse:(s,base)=>parse(s,base||source)};
  const load=()=>{throw Error('Phiên bản này chỉ hỗ trợ load() với tên tệp cố định.');};
  const Console=Object.freeze({log(){},warn(){},error(){}});
  let result,error;
  try{
    const compiled=new Function('fetch','Response','Html','load','console','args',expand(files,script)+'\nif(typeof execute!=="function")throw Error("Thiếu execute().");return execute.apply(null,args);');
    result=compiled(fetch,Response,Html,load,Console,args||[]);
    if(result&&typeof result.then==='function')throw Error('Extension bất đồng bộ chưa được hỗ trợ.');
  }catch(e){error=String(e?.message||e);}
  if(missing)return {kind:'request',...missing};
  if(error)return {kind:'error',error};
  if(!result||result.ok!==true)return {kind:'error',error:result?.error||'Extension không trả dữ liệu.'};
  const serialized=JSON.stringify({data:result.data,next:result.next??null});
  if(!serialized||serialized.length>6_000_000)return {kind:'error',error:'Kết quả extension quá lớn.'};
  return {kind:'result',value:JSON.parse(serialized)};
}
// No access to the parent window, native bridge, library, cookies or Gemini.
self.onmessage=e=>{
  try{self.postMessage(run(e.data));}
  catch(error){self.postMessage({kind:'error',error:String(error?.message||error)});}
};
