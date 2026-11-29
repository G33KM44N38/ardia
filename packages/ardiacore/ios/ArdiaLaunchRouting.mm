#import "ArdiaLaunchRouting.h"
#import "ArdiaLaunchConfig.h"
#import <Security/Security.h>

bool MigratedKeychainReady(NSString *dataDirectory, BOOL (^usesMockKeychain)(void)) {
  if (![[NSBundle.mainBundle objectForInfoDictionaryKey:@"ACPersonalRoutingBuild"] boolValue]) return true;
  NSString *marker = [dataDirectory stringByAppendingPathComponent:@"official-migration.json"];
  if (![NSFileManager.defaultManager fileExistsAtPath:marker]) return true;
  NSDictionary *query = @{
    (__bridge NSString *)kSecClass : (__bridge NSString *)kSecClassGenericPassword,
    (__bridge NSString *)kSecAttrService : @"Ardia Safe Storage",
    (__bridge NSString *)kSecAttrAccount : @"Ardia",
    (__bridge NSString *)kSecReturnAttributes : @YES,
    (__bridge NSString *)kSecUseAuthenticationUI : (__bridge NSString *)kSecUseAuthenticationUIFail,
  };
  CFTypeRef attributes = nullptr;
  const OSStatus status = usesMockKeychain() ? errSecMissingEntitlement : SecItemCopyMatching((__bridge CFDictionaryRef)query, &attributes);
  if (attributes) CFRelease(attributes);
  if (status == errSecSuccess) return true;
  fprintf(stderr, "[routing] migrated data kept closed: signing or existing Safe Storage key unavailable (%d)\n", (int)status);
  if (!ArdiaLaunchConfig.shared.background) {
    CFOptionFlags response = 0;
    CFUserNotificationDisplayAlert(0, kCFUserNotificationStopAlertLevel, nullptr, nullptr, nullptr,
      CFSTR("Ardia Fork kept your migrated data closed"),
      CFSTR("This copy needs a developer signature and access to the existing Ardia Safe Storage key. Unlock your login keychain and try again. No key or browser data has been changed."),
      CFSTR("Quit"), nullptr, nullptr, &response);
  }
  return false;
}

static NSDictionary *SavedLinkRouting(NSDictionary *settings) {
  return [settings[@"linkRouting"] isKindOfClass:NSDictionary.class] ? settings[@"linkRouting"] : nil;
}

static NSString *ComparableLinkText(NSString *text) {
  NSString *lower = [text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].lowercaseString;
  if ([lower hasPrefix:@"https://"]) lower = [lower substringFromIndex:8];
  else if ([lower hasPrefix:@"http://"]) lower = [lower substringFromIndex:7];
  const NSRange cut = [lower rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"?#"]];
  if (cut.location != NSNotFound) lower = [lower substringToIndex:cut.location];
  while ([lower hasSuffix:@"/"]) lower = [lower substringToIndex:lower.length - 1];
  return lower;
}

BOOL LinkMayRoute(NSDictionary *settings, NSString *url) {
  NSArray *routes = [SavedLinkRouting(settings)[@"routes"] isKindOfClass:NSArray.class] ? SavedLinkRouting(settings)[@"routes"] : @[];
  NSString *lower = url.lowercaseString;
  NSString *comparableURL = ComparableLinkText(url);
  for (id route in routes) {
    if (![route isKindOfClass:NSDictionary.class] || ![route[@"pattern"] isKindOfClass:NSString.class]) continue;
    NSString *pattern = route[@"pattern"];
    if ([route[@"match"] isEqual:@"equals"]) {
      NSString *comparable = ComparableLinkText(pattern);
      if (comparable.length && [comparableURL isEqualToString:comparable]) return YES;
      continue;
    }
    NSString *trimmed = [pattern stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].lowercaseString;
    if (trimmed.length && [lower containsString:trimmed]) return YES;
  }
  return NO;
}
