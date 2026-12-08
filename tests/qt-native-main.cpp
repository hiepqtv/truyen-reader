#include "qt-native-pipeline.cpp"
#if defined(__linux__)
#include <execinfo.h>
#include <signal.h>
#include <unistd.h>
static void traceCrash(int signal){void *frames[64];int count=backtrace(frames,64);backtrace_symbols_fd(frames,count,2);_exit(128+signal);}
#endif
int main(int argc,char **argv){
#if defined(__linux__)
 signal(SIGSEGV,traceCrash);signal(SIGABRT,traceCrash);
#endif
 if(argc!=3)return 2;return qtPipelineSmoke(argv[1],argv[2]);}
