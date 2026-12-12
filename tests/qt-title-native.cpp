// Manual integration smoke: g++ -std=c++17 -O2 -I<MNN/include>
// tests/qt-title-native.cpp <libMNN.a> -pthread -ldl -o /tmp/title-smoke
// /tmp/title-smoke <model-folder> <dictionary-folder>
#include "../ios/qt/QTTitle.hpp"
#include <iostream>
int main(int argc,char **argv){
 if(argc!=3)return 2;
 hbookqt::Pipeline p(argv[1],argv[2]);
 for(auto s:{"我不是戏神","我在精神病院学斩神","全球冰封：我打造了末日安全屋","机甲时代：我觉醒了古武系统","序列公路求生：我在末日升级物资","寒门枭士","重生1980：我的人生","都成植物人了，我竟然更强了？"}){
  auto r=hbookqt::titleDraft(p,s);
  if(r.text.empty()||hbookqt::hasHan(r.text)||hbookqt::numbers(s)!=hbookqt::numbers(r.text))return 3;
  std::cout<<"HBOOK_TITLE\t"<<s<<"\t"<<r.text<<"\t"<<r.neural<<"\t"<<r.fallback<<"\n";
 }
 p.cancel.store(true);try{p.draft("我在精神病院学斩神",{},"hd",true);return 4;}catch(const std::exception &){}
 return 0;
}
