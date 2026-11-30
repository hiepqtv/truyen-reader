(()=>{
'use strict';
const api=typeof browser!=='undefined'?browser:chrome;
const rows=document.getElementById('rules'),enabled=document.getElementById('enabled'),msg=document.getElementById('message'),keepLatestTab=document.getElementById('keepLatestTab');
function addRule(from='',to=''){
  if(rows.children.length>=100){msg.textContent='Tối đa 100 quy tắc.';return}
  const div=document.createElement('div');div.className='rule';
  const a=document.createElement('input'),b=document.createElement('input'),del=document.createElement('button');
  a.type=b.type='text';a.maxLength=b.maxLength=100;a.placeholder='Từ gốc';b.placeholder='Thay bằng';
  a.value=from;b.value=to;del.type='button';del.textContent='×';del.title='Xóa quy tắc';del.setAttribute('aria-label','Xóa quy tắc');
  del.onclick=()=>div.remove();div.append(a,b,del);rows.append(div);
}
async function init(){
  try{
    const data=await api.storage.local.get('pronounSettings');
    const p=data.pronounSettings||{enabled:false,rules:[]};
    enabled.checked=!!p.enabled;
    const tabSetting=await api.storage.local.get('keepLatestChapterTab');
    keepLatestTab.checked=tabSetting.keepLatestChapterTab!==false;
    for(const rule of Array.isArray(p.rules)?p.rules:[])addRule(rule.from,rule.to);
    if(!rows.children.length){addRule('anh ấy','hắn');addRule('anh','hắn');}
  }catch(e){msg.textContent='Không đọc được cài đặt: '+String(e)}
}
document.getElementById('add').onclick=()=>addRule();
document.getElementById('save').onclick=async()=>{
  const raw=[...rows.children].map(node=>({from:node.children[0].value.trim(),to:node.children[1].value.trim()}));
  if(raw.some(r=>!!r.from!==!!r.to)){msg.textContent='Hãy nhập đủ cả từ gốc và từ thay thế.';return}
  const nonempty=raw.filter(r=>r.from&&r.to);
  const cleaned=TruyenPronouns.cleanRules(nonempty);
  if(cleaned.length!==nonempty.length){msg.textContent='Có quy tắc trùng hoặc không hợp lệ. Hãy kiểm tra lại.';return}
  try{
    await api.storage.local.set({pronounSettings:{enabled:enabled.checked,rules:cleaned},keepLatestChapterTab:keepLatestTab.checked});
    msg.textContent='Đã lưu. Quy tắc áp dụng từ chương lấy tiếp theo.';
  }catch(e){msg.textContent='Không lưu được: '+String(e)}
};
init();
})();