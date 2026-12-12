#pragma once
#include "QTText.hpp"
#include <regex>
#include <set>

namespace hbookqt {
inline uint32_t be32(const std::string &s,size_t p){if(p+4>s.size())throw std::runtime_error("Truncated QT dictionary.");return uint32_t(uint8_t(s[p]))<<24|uint32_t(uint8_t(s[p+1]))<<16|uint32_t(uint8_t(s[p+2]))<<8|uint8_t(s[p+3]);}
class DAT {
    std::string data;size_t size=0,checks=0;std::vector<std::pair<size_t,size_t>> values;
    int32_t base(size_t i)const{return int32_t(be32(data,4+4*i));}
    int32_t check(size_t i)const{return int32_t(be32(data,checks+4*i));}
    std::string firstKey()const{
        int32_t state=-1;for(size_t i=0;i<size;i++)if(base(i)==-1&&check(i)==int32_t(i)){state=int32_t(i);break;}
        if(state<0)throw std::runtime_error("No first dictionary key.");std::vector<uint16_t> reverse;
        while(state!=base(0)){
            bool found=false;for(size_t i=0;i<size;i++)if(base(i)==state&&check(i)>0){int32_t c=int32_t(i)-check(i)-1;
                if(c>=0&&c<=65535){reverse.push_back(uint16_t(c));state=check(i);found=true;break;}}
            if(!found||reverse.size()>256)throw std::runtime_error("Invalid dictionary key chain.");}
        std::reverse(reverse.begin(),reverse.end());std::string out;
        for(size_t i=0;i<reverse.size();i++){uint32_t c=reverse[i];if(c>=0xd800&&c<=0xdbff&&i+1<reverse.size()){c=0x10000+((c-0xd800)<<10)+(reverse[++i]-0xdc00);}out+=utf8(c);}return out;
    }
public:
    DAT()=default;
    explicit DAT(const std::string &path){data=file(path);size=be32(data,0);if(size<1||size>5000000||4+4*size+4>data.size())throw std::runtime_error("Invalid QT trie size.");
        if(be32(data,4+4*size)!=size)throw std::runtime_error("QT trie array mismatch.");checks=8+4*size;size_t off=8+8*size;
        size_t count=be32(data,off);if(!count||count>1500000)throw std::runtime_error("Invalid QT entry count.");off+=4;
        size_t newlineCount=std::count(data.begin()+off,data.end(),'\n');
        if(newlineCount+1!=2*count&&newlineCount+1!=2*count-1)throw std::runtime_error("Unsupported QT string table.");
        for(size_t i=0;i<count;i++){size_t end=data.find('\n',off);if(end==std::string::npos)throw std::runtime_error("Truncated QT values.");values.push_back({off,end-off});off=end+1;}
        if(newlineCount+1==2*count-1){auto key=firstKey();auto &last=values.back();
            if(last.second<key.size()||data.compare(last.first+last.second-key.size(),key.size(),key)!=0)throw std::runtime_error("Invalid QT value boundary.");last.second-=key.size();}
    }
    size_t count()const{return values.size();}
    std::string lookup(const std::string &text,bool *found=nullptr)const{
        if(found)*found=false;if(!size)return "";int32_t b=base(0);size_t at=0;
        auto step=[&](uint16_t c){int64_t p=int64_t(b)+c+1;if(b<0||p<0||p>=int64_t(size)||check(p)!=b)return false;b=base(p);return true;};
        while(at<text.size()){auto c=codepoint(text,at);if(c>65535){if(!step(uint16_t(0xd800+((c-0x10000)>>10)))||!step(uint16_t(0xdc00+((c-0x10000)&1023))))return "";}else if(!step(uint16_t(c)))return "";}
        if(b<0||b>=int32_t(size)||check(b)!=b||base(b)>=0)return "";int64_t id=-int64_t(base(b))-1;
        if(id<0||id>=int64_t(values.size()))throw std::runtime_error("Invalid QT value index.");if(found)*found=true;auto v=values[id];return data.substr(v.first,v.second);
    }
};
inline std::vector<std::pair<std::string,std::string>> flatDictionary(const std::string &path){
    auto data=file(path);size_t count=be32(data,0);if(!count||count>50000)throw std::runtime_error("Invalid flat QT table.");
    auto rows=lines(data.substr(4));if(rows.size()!=2*count)throw std::runtime_error("Invalid QT string count.");
    std::vector<std::pair<std::string,std::string>> out;for(size_t i=0;i<count;i++){auto key=rows[count+i];if(key.rfind("\xef\xbb\xbf",0)==0)key.erase(0,3);out.push_back({key,rows[i]});}return out;
}
struct Term {std::string source,target;};
struct ReferenceTerm {std::string source,target,kind;int occurrences;};
struct Segment {std::string source,target;int type;};
struct QTResult {std::string text;std::vector<Segment> segments;};
class Dictionary {
    DAT vp,names,pronouns;std::unordered_map<std::string,std::string> hv;
    struct Rule {std::regex pattern;std::string target;bool numeric;std::string prefix;std::vector<bool> translate;};
    std::vector<Rule> rules;
public:
    explicit Dictionary(const std::string &folder):vp(folder+"/VP.dic"),names(folder+"/NE.dic"),pronouns(folder+"/Pronouns.dic"){
        for(auto &item:flatDictionary(folder+"/HV.dic"))hv[item.first]=item.second;
        for(auto &item:flatDictionary(folder+"/Rule.dic")){
            try{std::string p;std::vector<bool> translated;size_t at=0;
                while(at<item.first.size()){
                    if(item.first[at]=='<'){auto end=item.first.find('>',at);if(end==std::string::npos)throw std::runtime_error("Rule marker.");auto tag=item.first.substr(at+1,end-at-1);
                        if(tag=="L"){p+="(章|回|节|卷|集|部|篇)";translated.push_back(true);}
                        else {auto colon=tag.find(':'),dash=tag.find('-');if(colon!=1||dash==std::string::npos||(tag[0]!='n'&&tag[0]!='y'))throw std::runtime_error("Unknown rule.");
                            int lo=std::stoi(tag.substr(colon+1,dash-colon-1)),hi=std::stoi(tag.substr(dash+1));if(lo<1||hi>12||hi<lo)throw std::runtime_error("Invalid rule range.");
                            p+="([0-9]{"+std::to_string(lo)+","+std::to_string(hi)+"})";translated.push_back(false);}
                        at=end+1;
                    }else{char c=item.first[at++];if(c=='(')p+="(?:";else p+=c;}
                }
                std::string prefix;if(!item.first.empty()&&uint8_t(item.first[0])>=128){size_t i=0;codepoint(item.first,i);prefix=item.first.substr(0,i);}
                rules.push_back({std::regex(p),item.second,item.first.rfind("<n",0)==0,prefix,translated});
            }catch(const std::exception &){throw std::runtime_error("Unsupported QT rule: "+item.first);}
        }
    }
    size_t vpCount()const{return vp.count();}size_t nameCount()const{return names.count();}size_t ruleCount()const{return rules.size();}
    // Suggestions only: never substitute source text or promote these to story
    // definitions. Exclude ordinary VP words/pronouns and private-term spans.
    std::vector<ReferenceTerm> references(const std::string &source,const std::vector<Term> &story)const{
        std::map<std::string,ReferenceTerm> candidates;
        auto meanings=[](const std::string &raw){
            std::string out;size_t start=0;int count=0;
            while(start<raw.size()&&count<3){auto end=raw.find("¦",start);auto value=raw.substr(start,end==std::string::npos?end:end-start);
                if(value.empty()||hasHan(value)||value.find('\n')!=std::string::npos||value.find('=')!=std::string::npos||value.size()>140)return std::string();
                if(!out.empty())out+=" / ";out+=value;count++;if(end==std::string::npos)break;start=end+std::string("¦").size();}
            return out.size()<=180?out:std::string();
        };
        const std::vector<std::string> technical={"序列","机甲","装甲","系统","技能","异能","诡异","奇物","执念","功法","境界","灵气","法术","战舰","飞船","武器","设备","通讯","通信"};
        size_t at=0;
        while(at<source.size()){
            const Term *own=nullptr;for(auto &t:story)if(!t.source.empty()&&termBoundary(source,at,t.source)&&(!own||t.source.size()>own->source.size()))own=&t;
            if(own){at+=own->source.size();continue;}
            size_t next=at;auto cp=codepoint(source,next);if(!han(cp)){at=next;continue;}
            std::string bestKey,bestValue,bestKind;size_t p=at;
            for(int length=1;length<=12&&p<source.size();length++){
                if(!han(codepoint(source,p)))break;
                if(length<2)continue;
                auto key=source.substr(at,p-at);
                // Do not let a shared compound consume a private key inside it.
                bool overlaps=false;for(auto &t:story)if(!t.source.empty()&&key.find(t.source)!=std::string::npos){overlaps=true;break;}
                if(overlaps)continue;
                bool pronoun=false;pronouns.lookup(key,&pronoun);if(pronoun)continue;
                bool named=false;auto raw=names.lookup(key,&named);std::string kind="name";
                if(!named){bool domain=false;for(auto &tag:technical)if(key.find(tag)!=std::string::npos){domain=true;break;}
                    if(!domain)continue;bool found=false;raw=vp.lookup(key,&found);if(!found)continue;kind="term";}
                if(named&&length>6)continue;
                auto value=meanings(raw);if(value.empty())continue;
                bestKey=key;bestValue=value;bestKind=kind;
            }
            if(!bestKey.empty()){
                auto it=candidates.find(bestKey);if(it==candidates.end())candidates.emplace(bestKey,ReferenceTerm{bestKey,bestValue,bestKind,1});else it->second.occurrences++;
                at+=bestKey.size();
            }else at=next;
        }
        std::vector<ReferenceTerm> ranked;for(auto &item:candidates)ranked.push_back(item.second);
        std::sort(ranked.begin(),ranked.end(),[](const auto &a,const auto &b){
            if(a.kind!=b.kind)return a.kind=="name";
            if(a.occurrences!=b.occurrences)return a.occurrences>b.occurrences;
            if(a.source.size()!=b.source.size())return a.source.size()>b.source.size();return a.source<b.source;});
        std::vector<ReferenceTerm> out;size_t bytes=0;
        for(auto &item:ranked){size_t size=item.source.size()+item.target.size()+8;if(bytes+size>1800)continue;out.push_back(item);bytes+=size;if(out.size()>=30)break;}
        return out;
    }
    std::vector<Term> termsAt(const std::string &source,const std::vector<Term> &story,bool common)const{
        auto r=translate(source,story,common);std::vector<Term> out;std::set<std::string> seen;
        for(auto &s:r.segments)if(s.type==2&&seen.insert(s.source).second)out.push_back({s.source,s.target});return out;
    }
    QTResult translate(const std::string &source,const std::vector<Term> &story,bool common)const{
        QTResult out;size_t at=0;
        auto append=[&](const std::string &src,const std::string &target,int type){out.text+=target;out.text+=' ';out.segments.push_back({src,target,type});};
        while(at<source.size()){
            const Term *explicitTerm=nullptr;for(auto &t:story)if(termBoundary(source,at,t.source)&&(!explicitTerm||t.source.size()>explicitTerm->source.size()))explicitTerm=&t;
            if(explicitTerm){append(explicitTerm->source,explicitTerm->target,2);at+=explicitTerm->source.size();continue;}
            bool ruleHit=false;
            for(auto &r:rules){if(r.numeric&&(source[at]<'0'||source[at]>'9'))continue;if(!r.prefix.empty()&&source.compare(at,r.prefix.size(),r.prefix)!=0)continue;
                std::match_results<std::string::const_iterator> match;
                if(std::regex_search(source.cbegin()+at,source.cend(),match,r.pattern,std::regex_constants::match_continuous)&&match.length()>0){
                    auto value=firstMeaning(r.target);for(size_t i=0;i<r.translate.size();i++){auto replacement=match[i+1].str();if(r.translate[i]){bool found=false;auto v=vp.lookup(replacement,&found);if(found&&!hasHan(firstMeaning(v)))replacement=firstMeaning(v);else {auto h=hv.find(replacement);if(h!=hv.end())replacement=h->second;}}value=replaceAll(value,"{"+std::to_string(i)+"}",replacement);}
                    append(match.str(),value,5);at+=match.length();ruleHit=true;break;}}
            if(ruleHit)continue;
            size_t end=at;auto cp=codepoint(source,end);if(!han(cp)){out.text+=source.substr(at,end-at);at=end;continue;}
            std::string bestKey,bestValue;int bestType=0;size_t p=at;
            for(int length=0;length<12&&p<source.size();length++){codepoint(source,p);auto key=source.substr(at,p-at);bool found=false;std::string value;
                if(common){value=names.lookup(key,&found);if(found){bestKey=key;bestValue=firstMeaning(value);bestType=2;continue;}}
                value=pronouns.lookup(key,&found);if(!found)value=vp.lookup(key,&found);
                if(found&&bestType!=2){bestKey=key;bestValue=firstMeaning(value);bestType=1;}}
            if(!bestKey.empty()){append(bestKey,bestValue,bestType);at+=bestKey.size();continue;}
            auto key=source.substr(at,end-at);auto hvIt=hv.find(key);append(key,hvIt==hv.end()?key:hvIt->second,hvIt==hv.end()?0:3);at=end;
        }
        while(!out.text.empty()&&out.text.back()==' ')out.text.pop_back();
        out.text=replaceAll(out.text,"  "," ");return out;
    }
};
}
