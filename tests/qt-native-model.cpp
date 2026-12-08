#include "../ios/qt/QTModel.hpp"
#include <iostream>
int main(int argc,char **argv){try{hbookqt::Model m(argv[1]);std::atomic<bool> cancel(false);
 for(auto text:{"今天天气很好。","[N1]看着[N2]机甲。"}){auto result=m.translate(text,"hd",cancel);std::cout<<result<<'\n';if(result.empty())return 2;if(std::string(text).find("[N1]")!=std::string::npos&&(result.find("[N1]")==std::string::npos||result.find("[N2]")==std::string::npos))return 3;}
 }catch(const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}}
