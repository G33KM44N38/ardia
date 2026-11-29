import AppKit
import ArdiaCore
import ArdiaShell
import ArdiaSync

ArdiaHost.markMainStarted()

let config = LaunchConfig.shared
if config.prewarm { exit(0) }
WebUIShellLaunch.routeIfRequested(config)

let personalRoutingBuild = Bundle.main.object(forInfoDictionaryKey: "ACPersonalRoutingBuild") as? Bool == true
if !personalRoutingBuild { LegacyMigration.moveToNewName() }

let scratch = config.dataDirectory.map {
  LegacyMigration.ScratchInstance(
    dataDirectory: $0, legacySource: config.testValue("legacySource"), crashAfter: config.testValue("legacyCrashAfter"))
}
if !personalRoutingBuild && !LegacyMigration.runAtLaunch(scratch: scratch) { exit(0) }

exit(ArdiaHost.run(argc: CommandLine.argc, argv: CommandLine.unsafeArgv) { AppDelegate() })
