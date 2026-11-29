import ArdiaCore
import ExpoModulesCore
import Foundation

public class AutomationModule: Module, AutomationNative {
  private static var observingControl = false

  static func start(_ promise: Promise) { ControlSocket.shared.start { promise.resolve($0) } }

  static func stop(_ promise: Promise) { ControlSocket.shared.stop { promise.resolve(nil) } }

  static func reply(_ connection: Int, _ line: String, _ ticket: Int) { ControlSocket.shared.reply(connection, line, ticket: ticket) }

  static func cutOff() -> Bool { ControlSocket.shared.cutOff() }

  static func broadcast(_ connections: [Int], _ line: String) { ControlSocket.shared.broadcast(connections, line) }

  static func devtoolsEndpoint(_ connection: Int, _ promise: Promise) { ControlSocket.shared.devtoolsEndpoint(connection) { promise.resolve($0) } }

  static func answerPeer(_ ask: Int, _ outcome: String, _ promise: Promise) { ControlSocket.shared.answerPeer(ask, outcome) { promise.resolve($0) } }

  static func approvals(_ promise: Promise) { ControlSocket.shared.approvals { promise.resolve($0) } }

  static func revokeApproval(_ key: String, _ promise: Promise) { ControlSocket.shared.revokeApproval(key) { promise.resolve($0) } }

  static func armFiles(_ spec: [String: Any], _ promise: Promise) { ArdiaHost.armFiles(spec) { promise.resolve($0) } }

  static func disarmFiles(_ ids: [String]?, _ purge: Bool) -> Double { Double(ArdiaHost.disarmFiles(ids, purge: purge)) }

  static func fileArms() -> [[String: Any]] { ArdiaHost.fileArms }

  static func claimArmedDownload(_ arm: String, _ download: String, _ path: String) -> [String: Any] { ArdiaHost.claimArmedDownload(arm, download: download, path: path) }

  static func releaseArmedDownload(_ arm: String, _ download: String, _ state: String) -> Bool { ArdiaHost.releaseArmedDownload(arm, download: download, state: state) }

  static func placeArmedDownload(_ arm: String, _ download: String, _ path: String, _ promise: Promise) {
    ArdiaHost.placeArmedDownload(arm, download: download, path: path) { promise.resolve($0) }
  }

  private static func withGlobalControl(_ use: @escaping (String) -> Void) {
    DispatchQueue.main.async {
      ArdiaServices.call("ac_cli_control", profile: "", args: [:]) { status in use(status["state"] as? String ?? "unavailable") }
    }
  }

  static func startAgents(_ promise: Promise) {
    withGlobalControl { state in
      ControlSocket.agents.globalControlChanged(state)
      ControlSocket.agents.start { promise.resolve($0) }
    }
  }

  static func stopAgents(_ preservePreference: Bool, _ promise: Promise) {
    ControlSocket.agents.stop(preservePreference: preservePreference) { promise.resolve(nil) }
  }

  static func replyAgent(_ connection: Int, _ line: String) { ControlSocket.agents.reply(connection, line, ticket: 0) }

  static func agentStatus(_ promise: Promise) { ControlSocket.agents.agentStatus { promise.resolve($0) } }

  static func agentAccess(_ connection: Int, _ generation: Int, _ revision: String, _ profile: String, _ nativeProfile: String, _ operation: String, _ promise: Promise) {
    withGlobalControl { state in
      guard state == "off", !ArdiaHost.isPrivateProfile(nativeProfile) else { promise.resolve(nil); return }
      ControlSocket.agents.agentAccess(connection, generation: generation, revision: revision, profile: profile, nativeProfile: nativeProfile, operation: operation) { promise.resolve($0) }
    }
  }

  static func grantAgent(_ connection: Int, _ generation: Int, _ revision: String, _ profiles: [String: String], _ actions: Bool, _ scripts: Bool, _ remember: Bool, _ promise: Promise) {
    withGlobalControl { state in
      guard state == "off", profiles.values.allSatisfy({ !ArdiaHost.isPrivateProfile($0) }) else { promise.resolve(false); return }
      ControlSocket.agents.grantAgent(connection, generation: generation, revision: revision, profiles: profiles, actions: actions, scripts: scripts, remember: remember) { promise.resolve($0) }
    }
  }

  static func revokeAgent(_ connection: Int, _ identity: String, _ promise: Promise) {
    ControlSocket.agents.revokeAgent(connection, identity: identity) { promise.resolve($0) }
  }

  public func definition() -> ModuleDefinition {
    Name(Self.moduleName)

    Self.eventsDefinition

    OnCreate {
      DispatchQueue.main.async {
        if !Self.observingControl {
          Self.observingControl = true
          ArdiaEngineBridge.observe("cliControl") { status in
            ControlSocket.agents.globalControlChanged(status["state"] as? String ?? "unavailable")
          }
        }
      }
      ControlSocket.agents.attach(self) { [weak self] name, body in
        self?.sendEvent(name.replacingOccurrences(of: "on", with: "onAgent", options: .anchored), body)
      }
      ControlSocket.shared.attach(self) { [weak self] name, body in self?.sendEvent(name, body) }
    }

    Self.startFunction

    Self.stopFunction

    Self.replyFunction

    Self.cutOffFunction

    Self.broadcastFunction

    Self.devtoolsEndpointFunction

    Self.answerPeerFunction

    Self.approvalsFunction

    Self.revokeApprovalFunction

    Self.armFilesFunction

    Self.disarmFilesFunction

    Self.fileArmsFunction

    Self.claimArmedDownloadFunction

    Self.placeArmedDownloadFunction

    Self.releaseArmedDownloadFunction

    Self.startAgentsFunction

    Self.stopAgentsFunction

    Self.replyAgentFunction

    Self.agentStatusFunction

    Self.agentAccessFunction

    Self.grantAgentFunction

    Self.revokeAgentFunction

    OnDestroy {
      ControlSocket.agents.detach(self)
      ControlSocket.shared.detach(self)
    }
  }
}
