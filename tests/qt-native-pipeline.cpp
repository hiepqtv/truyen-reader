#include "../ios/qt/QTPipeline.hpp"
#include <cassert>
#include <iostream>
extern "C" int qtPipelineSmoke(const char *model,const char *dictionary){try{
 std::cout<<"Construct native QT pipeline"<<std::endl;
 hbookqt::Pipeline p(model,dictionary);
 std::vector<hbookqt::Term> terms={{"秦铮","Tần Tranh"},{"曦辉LY2-01","Hi Huy LY2-01"},{"机甲","cơ giáp"}};
 std::cout<<"Check protected story names"<<std::endl;auto r=p.draft("秦铮看着曦辉LY2-01机甲。",terms,"hd",false);
 assert(r.text.find("Tần Tranh")!=std::string::npos);assert(r.text.find("Hi Huy LY2-01")!=std::string::npos);
 assert(!hbookqt::hasHan(r.text));assert(r.neural==1&&r.fallback==0);assert(r.terms.size()==3);
 std::cout<<"Check slot overflow fallback"<<std::endl;auto repeated=p.draft("秦铮秦铮秦铮秦铮秦铮秦铮秦铮。",terms,"hd",false);
 assert(repeated.fallback==1);assert(hbookqt::occurrences(repeated.text,"Tần Tranh")==7);
 std::cout<<"Check unknown device code"<<std::endl;auto coded=p.draft("秦铮使用ABC999-07。",terms,"hd",false);assert(coded.text.find("ABC999-07")!=std::string::npos);
 std::cout<<"Check source numbers"<<std::endl;auto number=p.draft("第123章 任务奖励100积分。",terms,"hd",false);
 assert(number.text.find("123")!=std::string::npos);assert(number.text.find("100")!=std::string::npos);
 std::cout<<"Check 30 repeated input shape changes"<<std::endl;for(int i=0;i<30;i++){auto round=p.draft(i%2?"今天天气很好。":"秦铮看着曦辉LY2-01机甲。",terms,"hd",false);assert(!round.text.empty());assert(round.neural==1&&round.fallback==0);}
 p.cancel.store(true);bool stopped=false;try{p.draft("今天天气很好。",terms,"hd",false);}catch(...){stopped=true;}assert(stopped);
 std::cout<<"Native pipeline: story names, codes, slot overflow fallback, repeated resizing, numeric invariants and cancellation passed."<<std::endl;return 0;
 }catch(const std::exception &e){std::cerr<<e.what()<<std::endl;return 1;}}
