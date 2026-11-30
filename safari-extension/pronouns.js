/* Unicode-safe, one-pass replacement of configured Vietnamese pronouns.
 * No DOM mutations. Longer phrases take priority; replacements are not reprocessed.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.TruyenPronouns=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const isLetter=c=>!!c&&/[\p{L}\p{M}\p{N}_]/u.test(c);
  function cleanRules(input){
    if(!Array.isArray(input))return [];
    const used=new Set(),out=[];
    for(const value of input.slice(0,100)){
      const from=String(value?.from||'').trim(),to=String(value?.to||'').trim();
      if(!from||!to||from.length>100||to.length>100)continue;
      const key=from.normalize('NFC').toLocaleLowerCase('vi');
      if(used.has(key))continue;
      used.add(key);out.push({from:from.normalize('NFC'),to:to.normalize('NFC')});
    }
    return out.sort((a,b)=>[...b.from].length-[...a.from].length);
  }
  function caseLike(original,to){
    // Full uppercase and sentence/title case; mixed-case pronouns remain literal.
    const upper=original.toLocaleUpperCase('vi'),lower=original.toLocaleLowerCase('vi');
    if(original===upper&&original!==lower)return to.toLocaleUpperCase('vi');
    const chars=[...original];
    if(chars.length&&chars[0]===chars[0].toLocaleUpperCase('vi')&&
       chars.slice(1).join('')===chars.slice(1).join('').toLocaleLowerCase('vi')){
      const v=[...to];return v[0]?.toLocaleUpperCase('vi')+v.slice(1).join('').toLocaleLowerCase('vi');
    }
    return to;
  }
  function apply(text,input){
    if(typeof text!=='string'||!text||!input?.enabled)return text;
    const rules=cleanRules(input.rules);
    if(!rules.length)return text;
    const escaped=rules.map(r=>r.from.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    const regex=new RegExp(escaped.join('|'),'giu');
    return text.replace(regex,(match,offset,all)=>{
      const prev=offset?all[offset-1]:'',next=all[offset+match.length]||'';
      if(isLetter(prev)||isLetter(next))return match;
      const rule=rules.find(r=>r.from.toLocaleLowerCase('vi')===match.toLocaleLowerCase('vi'));
      return rule?caseLike(match,rule.to):match;
    });
  }
  return {apply,cleanRules};
});
