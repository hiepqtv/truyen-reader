#pragma once
#include "QTModel.hpp"
#include "QTDictionary.hpp"

namespace hbookqt {
struct Draft {std::string text;int neural=0,fallback=0;std::vector<Term> terms;};
inline size_t occurrences(const std::string &s,const std::string &needle){size_t p=0,n=0;while((p=s.find(needle,p))!=std::string::npos){n++;p+=needle.size();}return n;}
inline std::map<std::string,int> numbers(const std::string &s){std::map<std::string,int> out;std::regex p("[0-9]+(?:[.,][0-9]+)?");for(auto i=std::sregex_iterator(s.begin(),s.end(),p);i!=std::sregex_iterator();++i)out[i->str()]++;return out;}
inline std::string cleanDraft(std::string s){
    for(auto p:std::vector<std::pair<std::string,std::string>>{{"。","."},{"，",","},{"！","!"},{"？","?"},{"；",";"},{"：",":"}})s=replaceAll(s,p.first,p.second);
    while(s.find("  ")!=std::string::npos)s=replaceAll(s,"  "," ");for(auto c:{".",",","!","?",";",":","”"})s=replaceAll(s,std::string(" ")+c,c);
    s=replaceAll(s,"“ ","“");while(!s.empty()&&s.front()==' ')s.erase(0,1);while(!s.empty()&&s.back()==' ')s.pop_back();return s;
}
class Pipeline {
    Dictionary dictionary;Model model;
public:
    std::atomic<bool> cancel{false};
    Pipeline(const std::string &modelFolder,const std::string &dictionaryFolder):dictionary(dictionaryFolder),model(modelFolder){}
    Draft draft(const std::string &source,const std::vector<Term> &story,const std::string &style,bool common){
        Draft result;result.terms=dictionary.termsAt(source,story,common);
        // Keep the original paragraph ID; sentence splitting never reorders it.
        std::vector<std::string> sentences;size_t start=0,at=0;
        while(at<source.size()){auto cp=codepoint(source,at);if(cp==0x3002||cp==0xff01||cp==0xff1f||cp==0xff1b||cp=='\n'){sentences.push_back(source.substr(start,at-start));start=at;}}
        if(start<source.size())sentences.push_back(source.substr(start));
        for(auto &sentence:sentences){
            if(cancel.load())throw std::runtime_error("QT cancelled.");if(!hasHan(sentence)){result.text+=sentence;continue;}
            auto qt=dictionary.translate(sentence,story,common);std::string translated;bool good=false;
            try{
                if(sentence.find("[N")!=std::string::npos)throw std::runtime_error("Literal model slot in source.");
                auto terms=dictionary.termsAt(sentence,story,common);std::string masked;std::vector<Term> slots;size_t p=0;
                while(p<sentence.size()){
                    const Term *match=nullptr;for(auto &t:terms)if(termBoundary(sentence,p,t.source)&&(!match||t.source.size()>match->source.size()))match=&t;
                    if(match){if(slots.size()>=6)throw std::runtime_error("Name slot limit.");slots.push_back(*match);masked+="[N"+std::to_string(slots.size())+"]";p+=match->source.size();}
                    else{size_t next=p;codepoint(sentence,next);masked+=sentence.substr(p,next-p);p=next;}
                }
                translated=model.translate(masked,style,cancel);
                for(size_t i=0;i<slots.size();i++)if(occurrences(translated,"[N"+std::to_string(i+1)+"]")!=1)throw std::runtime_error("Lost or repeated name slot.");
                std::string restored;size_t last=0;std::regex token("\\[N([0-9]+)\\]");size_t count=0;
                for(auto it=std::sregex_iterator(translated.begin(),translated.end(),token);it!=std::sregex_iterator();++it){int id=std::stoi((*it)[1].str());
                    if(id<1||id>int(slots.size())||it->str()!="[N"+std::to_string(id)+"]")throw std::runtime_error("Unknown model slot.");
                    restored+=translated.substr(last,it->position()-last);restored+=' ';restored+=slots[id-1].target;restored+=' ';last=it->position()+it->length();count++;}
                restored+=translated.substr(last);if(count!=slots.size()||restored.find("[N")!=std::string::npos||hasHan(restored))throw std::runtime_error("Invalid local draft.");
                if(numbers(sentence)!=numbers(restored))throw std::runtime_error("Changed source numbers.");
                // Preserve unknown weapon/device codes even when absent from a glossary.
                std::regex codes("[A-Za-z]{1,10}[0-9][A-Za-z0-9_.-]*");
                for(auto it=std::sregex_iterator(sentence.begin(),sentence.end(),codes);it!=std::sregex_iterator();++it)if(occurrences(restored,it->str())!=occurrences(sentence,it->str()))throw std::runtime_error("Changed source code.");
                if(restored.empty())throw std::runtime_error("Empty local draft.");translated=cleanDraft(restored);good=true;
            }catch(const std::exception &){if(cancel.load())throw;translated=cleanDraft(qt.text);}
            if(good)result.neural++;else result.fallback++;
            if(!result.text.empty()&&result.text.back()!='\n')result.text+=' ';result.text+=translated;
        }
        result.text=cleanDraft(result.text);return result;
    }
};
}
