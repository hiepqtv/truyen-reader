#import "HbookQTNative.h"
#include "QTPipeline.hpp"

@implementation HbookQTNative {
    std::unique_ptr<hbookqt::Pipeline> _pipeline;
}
- (instancetype)initWithModelFolder:(NSString *)modelFolder dictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error {
    self=[super init];if(!self)return nil;
    try {_pipeline=std::make_unique<hbookqt::Pipeline>(modelFolder.UTF8String,dictionaryFolder.UTF8String);}
    catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:1 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
    return self;
}
- (NSDictionary *)draftText:(NSString *)text terms:(NSArray<NSDictionary *> *)terms style:(NSString *)style commonNames:(BOOL)commonNames error:(NSError **)error {
    try {
        std::vector<hbookqt::Term> entries;
        for(NSDictionary *entry in terms){NSString *source=entry[@"source"],*target=entry[@"target"];
            if(![source isKindOfClass:NSString.class]||![target isKindOfClass:NSString.class]||source.length<1||source.length>120||target.length<1||target.length>180)continue;
            entries.push_back({source.UTF8String,target.UTF8String});}
        auto result=_pipeline->draft(text.UTF8String,entries,style.UTF8String,commonNames);
        NSMutableArray *names=[NSMutableArray array];for(auto &term:result.terms)[names addObject:@{@"source":@(term.source.c_str()),@"target":@(term.target.c_str())}];
        return @{@"text":@(result.text.c_str()),@"neural":@(result.neural),@"fallback":@(result.fallback),@"terms":names};
    }catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:2 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
}
- (void)cancel {_pipeline->cancel.store(true);}
- (void)resetCancellation {_pipeline->cancel.store(false);}
@end
