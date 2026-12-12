#pragma once
#include "QTPipeline.hpp"
namespace hbookqt {
// Reject obvious loss of genre nouns after inference; this is a conservative
// integrity check, not a claim to measure translation quality. Unknown names
// and short titles still use the existing display dictionary.
inline std::vector<Term> titleTerms(){return {
 {"机甲","cơ giáp"},{"古武","cổ võ"},{"系统","hệ thống"},{"序列","chuỗi|danh sách|trình tự|thứ tự"},
 {"求生","sinh tồn|cầu sinh|sống sót"},{"末日","tận thế|mạt thế"},{"末世","mạt thế|tận thế"},{"重生","trọng sinh"},
 {"修仙","tu tiên"},{"修真","tu chân"},{"异能","dị năng"},{"丧尸","zombie|thây ma|xác sống"},
 {"高武","cao võ"},{"进化","tiến hóa"},{"星际","liên sao"},{"战舰","chiến hạm"},
 {"觉醒","thức tỉnh"},{"升级","nâng cấp|thăng cấp|lên cấp"},{"物资","vật tư"},{"无敌","vô địch"},
 {"植物人","thực vật"},{"公路","đường|xa lộ|quốc lộ"},{"时代","thời"}
};}
// A title label gives the sentence model context for short fragments. Accept
// only a known translated label, then remove that label from display output.
inline Draft titleDraft(Pipeline &pipeline,const std::string &source){
    auto r=pipeline.draft(std::string("书名：")+source,{},"hd",true);
    bool labeled=false;
    for(auto label:{"Tên truyện:","Tên sách:","Tiêu đề:","Tên:","Tên truyện：","Tên sách：","Tiêu đề：","Tên："}){
        std::string prefix=label;if(r.text.rfind(prefix,0)==0){r.text=cleanDraft(r.text.substr(prefix.size()));labeled=true;break;}
    }
    if(!labeled||r.text.empty())r.fallback++;
    return r;
}
}
