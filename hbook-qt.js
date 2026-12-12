/* Hbook lightweight QT-style dictionary translation for discovery metadata.
 * This is an independent longest-match implementation, not the official QT binary.
 * Bundled data attribution: QT-DATA-LICENSES.txt.
 */
(function(root){
'use strict';
const han=/\p{Script=Han}/u;
const core=Object.create(null);
const entries=[
 ['小说 小說','tiểu thuyết'],['玄幻','huyền huyễn'],['奇幻','kỳ huyễn'],['科幻','khoa huyễn'],['末世 末日','mạt thế'],['求生 生存','sinh tồn'],
 ['穿越','xuyên không'],['重生','trọng sinh'],['系统 系統','hệ thống'],['异能 異能','dị năng'],['进化 進化','tiến hóa'],['高武','cao võ'],
 ['修仙','tu tiên'],['修真','tu chân'],['仙侠 仙俠','tiên hiệp'],['武侠 武俠','võ hiệp'],['都市','đô thị'],['历史 歷史','lịch sử'],
 ['悬疑 懸疑','huyền nghi'],['灵异 靈異','linh dị'],['恐怖','kinh dị'],['游戏 遊戲','trò chơi'],['网游 網遊','game online'],['军事 軍事','quân sự'],
 ['轻小说 輕小說','light novel'],['同人','đồng nhân'],['言情','ngôn tình'],['种田 種田','làm ruộng'],['日常','thường ngày'],['荒星','hành tinh hoang vu'],
 ['星际 星際','liên sao'],['星空','tinh không'],['星辰','tinh thần'],['机甲 機甲','cơ giáp'],['战舰 戰艦','chiến hạm'],['飞船 飛船','phi thuyền'],
 ['科技树 科技樹','cây công nghệ'],['灾变 災變','thảm họa'],['觉醒 覺醒','thức tỉnh'],['天赋 天賦','thiên phú'],['技能','kỹ năng'],
 ['异兽 異獸','dị thú'],['丧尸 喪屍','zombie'],['晶核','tinh hạch'],['星源','tinh nguyên'],['升级 升級','thăng cấp'],['无敌 無敵','vô địch'],
 ['开局 開局','khởi đầu'],['从零开始 從零開始','bắt đầu từ con số không'],['从 從','từ'],['开始 開始','bắt đầu'],['获得 獲得','nhận được'],
 ['万物 萬物','vạn vật'],['升华 升華','thăng hoa'],['黑雾 黑霧','hắc vụ'],['独行 獨行','độc hành'],['吞噬','thôn phệ'],
 ['第一','đệ nhất'],['武夫','vũ phu'],['大周','Đại Chu'],['边狱 邊獄','biên ngục'],['巴士','xe buýt'],['炼天 煉天','luyện thiên'],
 ['佛系','Phật hệ'],['辅助 輔助','phụ trợ'],['离婚后 離婚後','sau khi ly hôn'],['隔壁','nhà bên'],['糙汉 糙漢','gã thô kệch'],
 ['师尊 師尊','sư tôn'],['英雄','anh hùng'],['作者','tác giả'],['简介 簡介','giới thiệu'],['更新','cập nhật'],['最新更新','mới cập nhật'],
 ['最新','mới nhất'],['推荐 推薦','đề cử'],['完结 完結 已完结 已完結','đã hoàn thành'],['连载 連載 连载中 連載中','đang ra'],
 ['排行榜','bảng xếp hạng'],['总榜 總榜','tổng bảng'],['热门 熱門','thịnh hành'],['分类 分類','thể loại'],['全部','tất cả'],
 ['章节 章節','chương'],['正文','chính văn'],['番外','ngoại truyện'],['第','thứ'],['章','chương'],['卷','quyển'],
 ['的','của'],['我','ta'],['你','bạn'],['他','hắn'],['她','cô ấy'],['们 們',''],['和 与 與','và'],['是','là'],['在','ở'],
 ['不','không'],['有','có'],['了','đã'],['也','cũng'],['都','đều'],['这 這','này'],['那','kia'],['能','có thể'],['可','có thể'],
 ['世界','thế giới'],['人类 人類','nhân loại'],['一切','tất cả'],['命运 命運','vận mệnh'],['人生','nhân sinh'],['未来 未來','tương lai'],
 ['爱下电子书 愛下電子書','Ái Hạ Điện Tử Thư']
];
for(const [keys,value] of entries)for(const key of keys.split(' '))core[key]=value;
const phonetic=Object.freeze({
 '大':'đại','周':'chu','第':'đệ','一':'nhất','武':'vũ','夫':'phu','陆':'lục','陸':'lục','明':'minh','陈':'trần','陳':'trần',
 '林':'lâm','李':'lý','王':'vương','张':'trương','張':'trương','刘':'lưu','劉':'lưu','赵':'triệu','趙':'triệu','杨':'dương','楊':'dương',
 '沈':'thẩm','黄':'hoàng','黃':'hoàng','吴':'ngô','吳':'ngô','醉':'túy','不':'bất','致':'trí','死':'tử','随':'tùy','隨':'tùy','缘':'duyên','緣':'duyên',
 '笔':'bút','筆':'bút','草':'thảo','莓':'môi','星':'tinh','辰':'thần','炼':'luyện','煉':'luyện','天':'thiên','图':'đồ','圖':'đồ',
 '黑':'hắc','雾':'vụ','霧':'vụ','之':'chi','下':'hạ','末':'mạt','世':'thế','独':'độc','獨':'độc','行':'hành','光':'quang','暗':'ám','夜':'dạ'
});
const marks={'，':',','。':'.','！':'!','？':'?','：':':','；':';','、':',','（':'(','）':')','【':'[','】':']','「':'“','」':'”','『':'“','』':'”','《':'“','》':'”','　':' '};
const has=(obj,key)=>!!obj&&Object.prototype.hasOwnProperty.call(obj,key);
let loading=null;
const cache=new Map();
function ready(){return !!root.HbookQTData?.phrases&&!!root.HbookQTData?.readings;}
function ensure(){
 if(ready())return Promise.resolve(true);
 if(loading)return loading;
 if(typeof document==='undefined')return Promise.resolve(false);
 loading=new Promise(resolve=>{
   const script=document.createElement('script');script.src='hbook-qt-data.js';
   script.onload=()=>{cache.clear();resolve(ready());};
   script.onerror=()=>{script.remove();resolve(false);};
   document.head.append(script);
 });
 return loading;
}
function cap(s){return s.replace(/\p{L}/u,c=>c.toLocaleUpperCase('vi'));}
function nameCase(s){return s.replace(/(^|[\s-])(\p{L})/gu,(_,a,c)=>a+c.toLocaleUpperCase('vi'));}
function run(text,mode='text'){
 const source=String(text??'');if(!han.test(source))return source;
 const key=mode+'\0'+source;
 if(source.length<=500&&cache.has(key))return cache.get(key);
 const data=root.HbookQTData||{},phrases=data.phrases||{},readings=data.readings||{};
 const input=source.normalize('NFC').replace(/[，。！？：；、（）【】「」『』《》　]/gu,c=>marks[c]||c);
 let result=input.replace(/\p{Script=Han}+/gu,(segment,offset,full)=>{
   const chars=Array.from(segment),tokens=[];
   for(let i=0;i<chars.length;){
     let hit=false;
     if(mode!=='name'){
       for(let n=Math.min(16,chars.length-i);n>=1;n--){
         const part=chars.slice(i,i+n).join('');
         if(has(core,part)){if(core[part])tokens.push(core[part]);i+=n;hit=true;break;}
         if(n>1&&has(phrases,part)){tokens.push(phrases[part]);i+=n;hit=true;break;}
       }
     }
     if(hit)continue;
     const ch=chars[i++];
     const value=(mode==='name'&&has(phonetic,ch)?phonetic[ch]:null)||
       (mode!=='name'&&has(phrases,ch)?phrases[ch]:null)||
       (has(phonetic,ch)?phonetic[ch]:null)||(has(readings,ch)?readings[ch]:null)||ch;
     tokens.push(value);
   }
   const translated=tokens.join(' ');
   const left=full.slice(0,offset).match(/[\p{L}\p{N}]$/u)?' ':'';
   const right=/^[\p{L}\p{N}]/u.test(full.slice(offset+segment.length))?' ':'';
   return left+translated+right;
 }).replace(/[ \t]+/g,' ').replace(/ +([,.;:!?%)\]”])/g,'$1')
   .replace(/([,:;!?])(?=[\p{L}\p{N}])/gu,'$1 ')
   .replace(/([(\[“]) +/g,'$1').replace(/ *\n */g,'\n').trim();
 if(mode==='name')result=nameCase(result);
 else if(mode==='title')result=cap(result);
 if(source.length<=500){if(cache.size>=3000)cache.clear();cache.set(key,result);}
 return result;
}
root.HbookQT={ensure,ready,translate:run,title:s=>run(s,'title'),author:s=>run(s,'name')};
})(typeof window!=='undefined'?window:globalThis);
