#import <Foundation/Foundation.h>
NS_ASSUME_NONNULL_BEGIN
@interface HbookQTNative : NSObject
- (nullable instancetype)initWithModelFolder:(NSString *)modelFolder dictionaryFolder:(NSString *)dictionaryFolder error:(NSError **)error;
- (nullable NSDictionary *)translateTitle:(NSString *)text error:(NSError **)error;
- (void)cancel;
- (void)resetCancellation;
@end
NS_ASSUME_NONNULL_END
