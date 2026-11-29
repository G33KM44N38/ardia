#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

bool MigratedKeychainReady(NSString *dataDirectory, BOOL (^usesMockKeychain)(void));
BOOL LinkMayRoute(NSDictionary *settings, NSString *url);

NS_ASSUME_NONNULL_END
