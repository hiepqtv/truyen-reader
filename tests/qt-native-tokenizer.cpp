#include "../ios/qt/QTText.hpp"
#include <iostream>
int main(int argc,char **argv) {
    try {hbookqt::Tokenizer t(argv[1]);std::string line;while(std::getline(std::cin,line)){
        auto ids=t.encode(line);for(size_t i=0;i<ids.size();i++){if(i)std::cout<<',';std::cout<<ids[i];}std::cout<<'\n';}
    } catch(const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}
}
