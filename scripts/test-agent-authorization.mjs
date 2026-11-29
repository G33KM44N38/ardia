#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const scratch = mkdtempSync("/tmp/ardia-authorization-test-");
const binary = `${scratch}/agent-authorization-tests`;
const fixtures = "scripts/fixtures/agent-authorization";
const peerCore = "packages/shell/ios/ControlPeerCore";
try {
  execFileSync("swiftc", ["-parse-as-library", "-emit-module", "-emit-library", "-static", "-module-name", "ArdiaCore", `${fixtures}/ArdiaCore/ArdiaCore.swift`, "-emit-module-path", `${scratch}/ArdiaCore.swiftmodule`, "-o", `${scratch}/libArdiaCore.a`], { cwd: root, stdio: "inherit", timeout: 60000 });
  const sources = [
    "packages/shell/ios/PrivateAgentFile.swift", "packages/shell/ios/AgentAuthorization.swift", "packages/shell/ios/ControlSocket.swift",
    "packages/shell/ios/ControlConnection.swift", "packages/shell/ios/ControlOutput.swift",
    ...readdirSync(resolve(root, peerCore)).filter((name) => name.endsWith(".swift")).map((name) => `${peerCore}/${name}`),
    `${fixtures}/DialogsModule.swift`, `${fixtures}/main.swift`,
  ];
  execFileSync("swiftc", ["-I", scratch, "-L", scratch, "-lArdiaCore", ...sources, "-o", binary], { cwd: root, stdio: "inherit", timeout: 120000 });
  execFileSync(binary, [scratch], { stdio: "inherit", timeout: 30000 });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
