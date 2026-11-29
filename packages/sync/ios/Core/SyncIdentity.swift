import CryptoKit
import Foundation

public enum SyncIdentity {
  public static let personalRouting = Bundle.main.object(forInfoDictionaryKey: "ACPersonalRoutingBuild") as? Bool == true

  public static var keyService: String { personalRouting ? "Ardia Routing Sync Key" : "Ardia Sync Key" }

  public static func deviceName(_ name: String) -> String { personalRouting ? "\(name) · Ardia Routing" : name }

  public static func iCloudSyncFolder(in drive: URL) -> URL? {
    personalRouting ? drive.appendingPathComponent("Ardia Routing Sync", isDirectory: true) : nil
  }

  public static func recoveryKitFolder(in temporary: URL, dataDirectory: URL?) -> URL {
    let base = temporary.appendingPathComponent(personalRouting ? "Ardia Routing Recovery Kit" : "Ardia Recovery Kit", isDirectory: true)
    guard let dataDirectory else { return base }
    let instance = SHA256.hash(data: Data(dataDirectory.path.utf8)).map { String(format: "%02x", $0) }.joined()
    return base.appendingPathComponent(String(instance.prefix(16)), isDirectory: true)
  }
}
