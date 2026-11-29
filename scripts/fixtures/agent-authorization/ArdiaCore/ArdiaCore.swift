import Foundation

public final class LaunchConfig {
  public static let shared = LaunchConfig()
  public let testInstance = true
  public func testFlag(_ key: String) -> Bool { false }
}

public enum ArdiaEngineBridge {
  public static func call(_ name: String, profile: String, args: String?, completion: @escaping (String) -> Void) { completion("{}") }
  public static func callForSecretReply(_ name: String, profile: String, timeout: TimeInterval, completion: @escaping ([String: Any]?) -> Void) { completion(nil) }
}
