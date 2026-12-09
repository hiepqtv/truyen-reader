#import "HbookQTNative.h"
#include "QTPipeline.hpp"

@implementation HbookQTNative {
    std::unique_ptr<hbookqt::Pipeline> _pipeline;
    std::unique_ptr<hbookqt::Dictionary> _dictionary;
}
- (instancetype)initWithDictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error {
    self=[super init];if(!self)return nil;
    try {_dictionary=std::make_unique<hbookqt::Dictionary>(dictionaryFolder.UTF8String);}
    catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:3 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
    return self;
}
- (NSArray<NSDictionary *> *)referenceText:(NSString *)text terms:(NSArray<NSDictionary *> *)terms error:(NSError **)error {
    try {
        if(!_dictionary)throw std::runtime_error("QT dictionary is not loaded.");
        std::vector<hbookqt::Term> entries;
        for(NSDictionary *entry in terms){NSString *source=entry[@"source"];
            if([source isKindOfClass:NSString.class]&&source.length>0&&source.length<=120)entries.push_back({source.UTF8String,""});}
        auto result=_dictionary->references(text.UTF8String,entries);
        NSMutableArray *out=[NSMutableArray array];
        for(auto &term:result)[out addObject:@{@"source":@(term.source.c_str()),@"target":@(term.target.c_str()),@"kind":@(term.kind.c_str())}];
        return out;
    }catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:3 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
}
- (instancetype)initWithModelFolder:(NSString *)modelFolder dictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error {
    self=[super init];if(!self)return nil;
    try {_pipeline=std::make_unique<hbookqt::Pipeline>(modelFolder.UTF8String,dictionaryFolder.UTF8String);}
    catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:1 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
    return self;
}
- (NSDictionary *)draftText:(NSString *)text terms:(NSArray<NSDictionary *> *)terms style:(NSString *)style commonNames:(BOOL)commonNames error:(NSError **)error {
    try {
        if(!_pipeline)throw std::runtime_error("QT model is not loaded.");
        std::vector<hbookqt::Term> entries;
        for(NSDictionary *entry in terms){NSString *source=entry[@"source"],*target=entry[@"target"];
            if(![source isKindOfClass:NSString.class]||![target isKindOfClass:NSString.class]||source.length<1||source.length>120||target.length<1||target.length>180)continue;
            entries.push_back({source.UTF8String,target.UTF8String});}
        auto result=_pipeline->draft(text.UTF8String,entries,style.UTF8String,commonNames);
        NSMutableArray *names=[NSMutableArray array];for(auto &term:result.terms)[names addObject:@{@"source":@(term.source.c_str()),@"target":@(term.target.c_str())}];
        return @{@"text":@(result.text.c_str()),@"neural":@(result.neural),@"fallback":@(result.fallback),@"terms":names};
    }catch(const std::exception &e){if(error)*error=[NSError errorWithDomain:@"HbookQT" code:2 userInfo:@{NSLocalizedDescriptionKey:@(e.what())}];return nil;}
}
- (void)cancel {if(_pipeline)_pipeline->cancel.store(true);}
- (void)resetCancellation {if(_pipeline)_pipeline->cancel.store(false);}
@end
