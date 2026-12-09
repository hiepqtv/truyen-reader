#import <Foundation/Foundation.h>
NS_ASSUME_NONNULL_BEGIN
@interface HbookQTNative : NSObject
- (nullable instancetype)initWithDictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error;
- (nullable NSArray<NSDictionary *> *)referenceText:(NSString *)text terms:(NSArray<NSDictionary *> *)terms error:(NSError **)error;
- (nullable instancetype)initWithModelFolder:(NSString *)modelFolder dictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error;
- (nullable NSDictionary *)draftText:(NSString *)text terms:(NSArray<NSDictionary *> *)terms style:(NSString *)style commonNames:(BOOL)commonNames error:(NSError **)error;
- (void)cancel;
- (void)resetCancellation;
@end
NS_ASSUME_NONNULL_END
