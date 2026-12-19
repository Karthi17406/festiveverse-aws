import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { setTimeout as pause } from "node:timers/promises";
const dir = mkdtempSync(join(tmpdir(), "festiveverse-"));
const path = join(dir, "livekit.yaml");
const key = randomBytes(16).toString("hex"),
  secret = randomBytes(32).toString("hex");
writeFileSync(
  path,
  JSON.stringify({
    port: 7880,
    bind_addresses: ["127.0.0.1"],
    rtc: {
      node_ip: "127.0.0.1",
      use_external_ip: false,
      enable_loopback_candidate: true,
      tcp_port: 7881,
      udp_port: 7882,
    },
    room: { auto_create: false, max_participants: 5 },
    keys: { [key]: secret },
  }),
  { mode: 0o600 },
);
const child = spawn("livekit-server", ["--config", path], {
  stdio: ["ignore", "ignore", "pipe"],
});
child.stderr.on("data", () => {});
let failed = false,
  server;
child.on("error", () => {
  failed = true;
});
child.on("exit", () => {
  failed = true;
});
process.on("exit", () => {
  child.kill();
  unlinkSync(path);
  rmdirSync(dir);
});
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit());
try {
  for (let i = 0; i < 50; i++) {
    await pause(200);
    if (failed || i === 49)
      throw Error(
        "LiveKit startup failed. Check livekit-server on PATH and ports 7880–7882.",
      );
    if (
      await fetch("http://127.0.0.1:7880/").then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
  }
  Object.assign(process.env, {
    VITE_BACKEND: "local",
    VITE_MEDIA_PROVIDER: "livekit",
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
    LIVEKIT_URL: "ws://127.0.0.1:7880",
  });
  server = await createServer({
    server: { host: "127.0.0.1", port: 5190, strictPort: true },
  });
  await server.listen();
  server.printUrls();
  child.on("exit", () => process.exit(1));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
