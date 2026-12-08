#include "../ios/qt/QTDictionary.hpp"
#include <cassert>
#include <iostream>
int main(int argc,char **argv){try{
 hbookqt::Dictionary d(argv[1]);assert(d.vpCount()==813992);assert(d.nameCount()==180628);assert(d.ruleCount()==396);
 std::vector<hbookqt::Term> story={{"秦铮","Tần Tranh"},{"曦辉LY2-01","Hi Huy LY2-01"},{"机甲","cơ giáp"}};
 auto r=d.translate("秦铮看着曦辉LY2-01机甲。",story,false);assert(r.text.find("Tần Tranh")!=std::string::npos);assert(r.text.find("Hi Huy LY2-01")!=std::string::npos);
 auto t=d.termsAt("秦铮看着曦辉LY2-01机甲。",story,false);assert(t.size()==3);
 auto num=d.translate("第123章 100积分",{},false);assert(num.text.find("123")!=std::string::npos);assert(num.text.find("100")!=std::string::npos);
 std::cout<<r.text<<'\n'<<num.text<<'\n'<<"QT dictionary: counts, story priority, source terms and numeric rules passed."<<'\n';
 }catch(const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}}
