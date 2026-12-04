/**
 * Making the companion screens actually reachable.
 *
 * The embedded server already listens on 0.0.0.0, so in principle any phone or
 * tablet on the same Wi-Fi can open the stage display or the remote. Two things
 * routinely stop that from working, and neither announces itself: the app can
 * offer the wrong address, and Windows Firewall can silently refuse the
 * connection. Both produce the same symptom - a URL that just times out - so
 * this module exists to pick the right address and to say plainly when the
 * firewall is the thing in the way.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PREFERRED_PORT } from "./server";

const run = promisify(execFile);

/** Windows firewall rule name. Also what the user sees in Windows Defender. */
const RULE_NAME = "Vifug companion screens";

/**
 * Adapters that exist for virtualisation rather than for reaching the room.
 * WSL, Hyper-V, VirtualBox, VMware and Docker all add one, each on its own
 * private subnet that no phone can route to.
 */
const VIRTUAL =
  /(wsl|hyper-?v|virtualbox|vmware|docker|vethernet|loopback|tailscale|zerotier|tap-?windows|bluetooth|npcap)/i;

/** Adapters that are actually plugged into the building's network. */
const PHYSICAL = /^(wi-?fi|wlan|ethernet|en\d|eth\d|wl\w+|local area connection$)/i;

export type LanAddress = {
  address: string;
  /** Adapter name, shown so the operator can tell Wi-Fi from Ethernet. */
  adapter: string;
  /** Higher is more likely to be reachable from another device. */
  score: number;
};

/**
 * This machine's LAN addresses, best first.
 *
 * A typical Windows machine has several IPv4 addresses and only one of them is
 * usable. Every disconnected adapter gets a 169.254.x.x link-local address that
 * nothing can route to, so those are dropped outright rather than ranked -
 * offering one produces a dead link that looks exactly like a broken feature.
 */
export function lanAddressDetails(): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [adapter, entries] of Object.entries(os.networkInterfaces())) {
    for (const net of entries ?? []) {
      if (net.family !== "IPv4" || net.internal) continue;
      const address = net.address;
      // Link-local (APIPA): assigned when an adapter has no DHCP lease.
      if (address.startsWith("169.254.")) continue;

      let score = 0;
      if (/^192\.168\./.test(address)) score += 3;                      // usual home/church router
      else if (/^10\./.test(address)) score += 2;                       // larger managed networks
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) score += 1;  // the rest of RFC1918
      if (PHYSICAL.test(adapter)) score += 2;
      if (VIRTUAL.test(adapter)) score -= 5;

      out.push({ address, adapter, score });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Just the addresses, best first - what the renderer builds URLs from. */
export function lanAddresses(): string[] {
  return lanAddressDetails().map((a) => a.address);
}

export type FirewallState = {
  /** "ok" = allowed, "blocked" = no rule, "unknown" = could not tell. */
  status: "ok" | "blocked" | "unknown";
  /** Only Windows blocks by default and only Windows can be fixed from here. */
  fixable: boolean;
  detail: string;
};

/**
 * Is this app allowed to accept connections from the network?
 *
 * Only meaningful on Windows. macOS prompts the user the first time a program
 * listens and remembers the answer, and desktop Linux generally ships with no
 * inbound filtering at all, so on those platforms there is nothing useful to
 * report and nothing to offer to fix.
 */
export async function firewallState(): Promise<FirewallState> {
  if (process.platform !== "win32") {
    return {
      status: "unknown",
      fixable: false,
      detail:
        process.platform === "darwin"
          ? "macOS asks once, the first time the app accepts a connection. If companion screens cannot connect, allow Vifug under System Settings > Network > Firewall."
          : "No inbound firewall is managed by the app on this system.",
    };
  }

  try {
    // Exits non-zero when no rule of that name exists, which is precisely the
    // "not allowed through yet" case.
    const { stdout } = await run("netsh", [
      "advfirewall", "firewall", "show", "rule", `name=${RULE_NAME}`,
    ]);
    if (/Enabled:\s*Yes/i.test(stdout)) {
      return { status: "ok", fixable: true, detail: "Windows Firewall is allowing companion screens through." };
    }
    return {
      status: "blocked",
      fixable: true,
      detail: "A firewall rule exists for Vifug but it is disabled.",
    };
  } catch {
    return {
      status: "blocked",
      fixable: true,
      detail:
        "Windows Firewall has no rule for Vifug, so other devices on your network cannot connect.",
    };
  }
}

/**
 * Ask Windows to allow inbound connections to this app.
 *
 * Adding a firewall rule needs administrator rights, so this deliberately goes
 * through Start-Process -Verb RunAs and the operator sees the standard Windows
 * elevation prompt. Nothing happens if they decline.
 *
 * The rule is scoped to `remoteip=localsubnet`, which is both safer and more
 * reliable than the alternatives: only devices on the same subnet can reach the
 * app - exactly the phones and tablets this feature is for - and because it is
 * not restricted by profile it keeps working whether Windows has labelled the
 * church Wi-Fi as Private or Public. A profile-scoped rule silently fails on
 * networks marked Public, which is a very common way for this to appear broken.
 */
export async function allowThroughFirewall(exePath: string): Promise<FirewallState> {
  if (process.platform !== "win32") {
    return { status: "unknown", fixable: false, detail: "Not applicable on this platform." };
  }

  // The commands go into a temporary script rather than being nested inside a
  // -Command string, so the install path (it contains spaces) has no quoting
  // layers to get wrong. The script reports how it ended in a second file, so
  // a failure can be told to the operator instead of read as "still waiting".
  //
  // The delete first means a stale rule left by an earlier install path is
  // replaced rather than sitting alongside the new one doing nothing.
  //
  // Two rules: one for this program (covers every port it opens, including the
  // video it sends to a TV) and one for the app's usual port, which still works
  // if Windows sees the program under a different path than the one registered.
  const stamp = `${process.pid}-${Date.now()}`;
  const scriptPath = path.join(os.tmpdir(), `vifug-firewall-${stamp}.ps1`);
  const resultPath = path.join(os.tmpdir(), `vifug-firewall-${stamp}.txt`);
  const q = (v: string) => v.replace(/'/g, "''");
  const script = [
    `$ErrorActionPreference = 'Continue'`,
    `$result = '${q(resultPath)}'`,
    `try {`,
    `  netsh advfirewall firewall delete rule name="${RULE_NAME}" | Out-Null`,
    `  netsh advfirewall firewall delete rule name="${RULE_NAME} (port)" | Out-Null`,
    `  $out = netsh advfirewall firewall add rule name="${RULE_NAME}" dir=in action=allow program="${exePath}" enable=yes profile=any remoteip=localsubnet 2>&1 | Out-String`,
    `  if ($LASTEXITCODE -ne 0) { Set-Content -Path $result -Value ("FAILED " + $out); exit 1 }`,
    `  netsh advfirewall firewall add rule name="${RULE_NAME} (port)" dir=in action=allow protocol=TCP localport=${PREFERRED_PORT} enable=yes profile=any remoteip=localsubnet | Out-Null`,
    `  Set-Content -Path $result -Value 'OK'`,
    `} catch { Set-Content -Path $result -Value ("FAILED " + $_.Exception.Message); exit 1 }`,
  ].join("\r\n");

  try {
    await fs.writeFile(scriptPath, script, "utf8");

    // Start the elevated copy and do NOT wait on it: waiting is what made the
    // button say "Waiting for approval" forever when the prompt never came up
    // or the script ended without a word. Instead watch for the result file and
    // for the rule itself, and give up after a while with something useful to say.
    const launcher =
      `Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList ` +
      `'-NoProfile -ExecutionPolicy Bypass -File "${q(scriptPath)}"'`;
    const started = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", launcher], { timeout: 120_000 }).then(
      () => true,
      () => false,
    );
    if (!started) {
      // The prompt was declined (or never allowed to start).
      return {
        status: "blocked",
        fixable: true,
        detail:
          "Windows did not give permission, so the firewall rule was not added. Press the button again and choose Yes on the Windows prompt, or ask whoever manages this computer.",
      };
    }

    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const text = await fs.readFile(resultPath, "utf8").catch(() => "");
      if (text.startsWith("FAILED")) {
        return {
          status: "blocked",
          fixable: true,
          detail: `Windows refused the firewall rule: ${text.replace(/^FAILED\s*/, "").trim().slice(0, 200) || "unknown reason"}`,
        };
      }
      if (text.startsWith("OK")) break;
    }
  } catch {
    return {
      status: "blocked",
      fixable: true,
      detail: "The firewall rule could not be added. Try again and accept the Windows prompt, or ask whoever manages this computer.",
    };
  } finally {
    // Leave the files a moment for the script that may still be finishing.
    setTimeout(() => {
      void fs.unlink(scriptPath).catch(() => {});
      void fs.unlink(resultPath).catch(() => {});
    }, 5000);
  }

  const state = await firewallState();
  if (state.status !== "ok") {
    return {
      status: "blocked",
      fixable: true,
      detail:
        "Still waiting for Windows. Look for a Windows security prompt (it can open behind this window), choose Yes, then press the button again.",
    };
  }
  return state;
}
