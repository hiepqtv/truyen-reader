#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <limits>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

namespace hbookqt {
inline std::string file(const std::string &path, size_t limit=90*1024*1024) {
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    if (!in || in.tellg()<0 || size_t(in.tellg())>limit) throw std::runtime_error("Invalid QT data file: "+path);
    std::string out(size_t(in.tellg()), '\0'); in.seekg(0); in.read(out.data(), out.size());
    if (!in && !out.empty()) throw std::runtime_error("Cannot read QT data.");
    return out;
}
inline std::vector<std::string> lines(const std::string &s) {
    std::vector<std::string> out; size_t at=0;
    for (;;) { auto end=s.find('\n',at); out.push_back(s.substr(at,end==std::string::npos?end:end-at));
        if (!out.back().empty() && out.back().back()=='\r') out.back().pop_back();
        if (end==std::string::npos) break; at=end+1; }
    return out;
}
inline std::string utf8(uint32_t c) {
    std::string s;
    if (c<0x80) s+=char(c);
    else if (c<0x800) {s+=char(0xc0|(c>>6));s+=char(0x80|(c&63));}
    else if (c<0x10000) {s+=char(0xe0|(c>>12));s+=char(0x80|((c>>6)&63));s+=char(0x80|(c&63));}
    else {s+=char(0xf0|(c>>18));s+=char(0x80|((c>>12)&63));s+=char(0x80|((c>>6)&63));s+=char(0x80|(c&63));}
    return s;
}
inline uint32_t codepoint(const std::string &s, size_t &i) {
    if (i>=s.size()) throw std::runtime_error("Invalid UTF-8.");
    auto c=uint8_t(s[i++]); if (c<128) return c;
    int n=c>=0xf0?3:c>=0xe0?2:c>=0xc0?1:-1;
    uint32_t value=c & (n==3?7:n==2?15:31);
    if (n<0 || i+n>s.size()) throw std::runtime_error("Invalid UTF-8.");
    for (int j=0;j<n;j++) {auto b=uint8_t(s[i++]); if ((b&0xc0)!=0x80) throw std::runtime_error("Invalid UTF-8."); value=(value<<6)|(b&63);}
    if (value>0x10ffff || (value>=0xd800&&value<=0xdfff) || value<(n==1?0x80:n==2?0x800:0x10000)) throw std::runtime_error("Invalid UTF-8.");
    return value;
}
inline bool han(uint32_t c) {return (c>=0x3400&&c<=0x9fff)||(c>=0xf900&&c<=0xfaff)||(c>=0x20000&&c<=0x323af);}
inline bool hasHan(const std::string &s) {size_t i=0;while(i<s.size())if(han(codepoint(s,i)))return true;return false;}
inline bool codeChar(char c){return (c>='A'&&c<='Z')||(c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='_'||c=='-';}
inline bool termBoundary(const std::string &s,size_t at,const std::string &term){
    if(term.empty()||s.compare(at,term.size(),term)!=0)return false;
    if(codeChar(term.front())&&at>0&&codeChar(s[at-1]))return false;
    auto end=at+term.size();return !codeChar(term.back())||end>=s.size()||!codeChar(s[end]);
}
inline std::string firstMeaning(const std::string &s) {return s.substr(0,s.find("¦"));}
inline std::string replaceAll(std::string s,const std::string &from,const std::string &to) {
    size_t p=0;while((p=s.find(from,p))!=std::string::npos){s.replace(p,from.size(),to);p+=to.size();}return s;
}

// Unigram tokenizer for the pinned QT model's exported SentencePiece tables.
// This model's normalizer contains single-codepoint mappings only; reject a
// different contract instead of silently tokenizing another model incorrectly.
class Tokenizer {
    struct Node {std::unordered_map<unsigned char,size_t> next;int id=-1;float score=0;};
    std::vector<Node> trie{1};
    std::unordered_map<uint32_t,std::string> normal;
    std::unordered_map<std::string,int> ids;
    std::vector<int> kinds;
    float unknownScore=-100;
public:
    std::vector<std::string> vocab;
    explicit Tokenizer(const std::string &folder) {
        vocab=lines(file(folder+"/vocab.txt"));if(vocab.back().empty())vocab.pop_back();
        if(vocab.size()!=24009)throw std::runtime_error("Unsupported QT vocabulary.");
        for(size_t i=0;i<vocab.size();i++)ids[vocab[i]]=int(i);
        auto pieces=lines(file(folder+"/src_pieces.txt"));float minimum=0;int id=0;
        for(auto &line:pieces){if(line.empty())continue;auto a=line.find('\t'),b=line.rfind('\t');
            if(a==std::string::npos||b==a)throw std::runtime_error("Invalid source tokenizer.");
            auto piece=line.substr(0,a);float score=std::stof(line.substr(a+1,b-a-1));int kind=std::stoi(line.substr(b+1));
            if(id>=int(vocab.size())||vocab[id]!=piece)throw std::runtime_error("Source vocabulary mismatch.");
            kinds.push_back(kind);
            if(kind==1||kind==4){minimum=std::min(minimum,score);size_t node=0;
                for(unsigned char c:piece){auto it=trie[node].next.find(c);if(it==trie[node].next.end()){size_t next=trie.size();trie[node].next[c]=next;trie.emplace_back();node=next;}else node=it->second;}
                trie[node].id=id;trie[node].score=score;}
            id++;
        }
        if(id!=24000)throw std::runtime_error("Unsupported tokenizer revision.");unknownScore=minimum-10;
        // The model has six trained name slots outside src_pieces.txt. Feeding
        // their literal characters instead of these IDs corrupts protected names.
        for(int i=0;i<6;i++){auto piece="[N"+std::to_string(i+1)+"]";
            if(vocab[24000+i]!=piece)throw std::runtime_error("Missing trained name slot.");
            size_t node=0;for(unsigned char c:piece){auto it=trie[node].next.find(c);if(it==trie[node].next.end()){size_t next=trie.size();trie[node].next[c]=next;trie.emplace_back();node=next;}else node=it->second;}
            trie[node].id=24000+i;trie[node].score=0;}
        for(auto &line:lines(file(folder+"/norm.tsv"))){if(line.empty())continue;auto tab=line.find('\t');
            if(tab==std::string::npos||line.substr(0,tab).find(' ')!=std::string::npos)throw std::runtime_error("Unsupported normalizer.");
            uint32_t cp=uint32_t(std::stoul(line.substr(0,tab),nullptr,16));std::istringstream in(line.substr(tab+1));std::string hex,out;
            while(in>>hex)out+=utf8(uint32_t(std::stoul(hex,nullptr,16)));normal[cp]=out;}
    }
    std::string normalize(const std::string &text) const {
        std::string mapped;size_t i=0;
        while(i<text.size()){auto c=codepoint(text,i);auto it=normal.find(c);mapped+=it==normal.end()?utf8(c):it->second;}
        std::string out;bool space=true;i=0;
        while(i<mapped.size()){auto c=codepoint(mapped,i);if(c==32){space=true;continue;}
            if(space){out+="▁";space=false;}out+=utf8(c);}
        return out;
    }
    std::vector<int> encode(const std::string &text) const {
        auto s=normalize(text);const size_t n=s.size();
        std::vector<float> scores(n+1,-std::numeric_limits<float>::infinity());
        std::vector<size_t> previous(n+1);std::vector<int> chosen(n+1,-1);scores[0]=0;
        for(size_t i=0;i<n;){size_t next=i;codepoint(s,next);if(std::isfinite(scores[i])){
            size_t node=0;bool single=false;
            for(size_t p=i;p<n;p++){auto it=trie[node].next.find(uint8_t(s[p]));if(it==trie[node].next.end())break;node=it->second;
                if(trie[node].id>=0){size_t end=p+1;float score=scores[i]+trie[node].score;
                    if(end==next)single=true;if(score>scores[end]){scores[end]=score;previous[end]=i;chosen[end]=trie[node].id;}}}
            if(!single&&scores[i]+unknownScore>scores[next]){scores[next]=scores[i]+unknownScore;previous[next]=i;chosen[next]=3;}
        }i=next;}
        std::vector<std::vector<int>> reverse;size_t at=n;
        while(at){int id=chosen[at];if(id<0||previous[at]>=at)throw std::runtime_error("Cannot tokenize source.");
            if(id==3){std::vector<int> bytes;for(size_t p=previous[at];p<at;p++){char b[8];snprintf(b,sizeof(b),"<0x%02X>",uint8_t(s[p]));auto it=ids.find(b);if(it==ids.end())throw std::runtime_error("Missing byte token.");bytes.push_back(it->second);}reverse.push_back(bytes);}
            else reverse.push_back({id});at=previous[at];}
        std::vector<int> out;for(auto it=reverse.rbegin();it!=reverse.rend();++it)out.insert(out.end(),it->begin(),it->end());return out;
    }
    std::string decode(const std::vector<int> &tokens) const {
        std::string out;for(int id:tokens){if(id<0||id>=int(vocab.size()))throw std::runtime_error("Invalid decoded token.");
            const auto &s=vocab[id];if(id==0||id==1||id==2)continue;
            if(s.size()==6&&s.rfind("<0x",0)==0)out+=char(std::stoul(s.substr(3,2),nullptr,16));
            else if(s=="<NL>")out+='\n';else out+=s;}
        out=replaceAll(out,"▁"," ");if(!out.empty()&&out.front()==' ')out.erase(0,1);return out;
    }
    int styleID(const std::string &style) const {auto it=ids.find("<s:"+style+">");if(it==ids.end())throw std::runtime_error("Invalid QT style.");return it->second;}
};
}
