#import "HbookQTNative.h"
#include "QTTitle.hpp"

@implementation HbookQTNative {
    std::unique_ptr<hbookqt::Pipeline> _pipeline;
}
- (instancetype)initWithModelFolder:(NSString *)modelFolder dictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error {
    self=[super init];if(!self)return nil;
    try {_pipeline=std::make_unique<hbookqt::Pipeline>(modelFolder.UTF8String,dictionaryFolder.UTF8String);}
    catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:1 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
    return self;
}
- (NSDictionary *)translateTitle:(NSString *)text error:(NSError **)error {
    try {
        if(!_pipeline)throw std::runtime_error("QT model is not loaded.");
        if(text.length<1||text.length>480||[text containsString:@"\n"])throw std::runtime_error("Invalid title.");
        auto result=hbookqt::titleDraft(*_pipeline,text.UTF8String);
        NSString *output=@(result.text.c_str());
        for(auto &term:hbookqt::titleTerms())if([text containsString:@(term.source.c_str())]){
            BOOL found=NO;for(NSString *word in [@(term.target.c_str()) componentsSeparatedByString:@"|"])if([output localizedCaseInsensitiveContainsString:word]){found=YES;break;}
            if(!found){result.fallback++;break;}
        }
        NSMutableArray *names=[NSMutableArray array];for(auto &term:result.terms)[names addObject:@{@"source":@(term.source.c_str()),@"target":@(term.target.c_str())}];
        return @{@"text":@(result.text.c_str()),@"neural":@(result.neural),@"fallback":@(result.fallback),@"terms":names};
    }catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:2 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
}
- (void)cancel {if(_pipeline)_pipeline->cancel.store(true);}
- (void)resetCancellation {if(_pipeline)_pipeline->cancel.store(false);}
@end
