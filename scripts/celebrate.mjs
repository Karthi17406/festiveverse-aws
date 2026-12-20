import { ROOM_CAPACITY } from "../backend/capacity.mjs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { setTimeout as pause } from "node:timers/promises";
const testAurora = process.argv.includes("--test-aurora");
const testing = testAurora || process.argv.includes("--test-photos");
const dev = process.argv.includes("--dev");
const port = testAurora ? 7990 : testing ? 7980 : dev ? 7890 : 7880;
const dir = mkdtempSync(join(tmpdir(), "festiveverse-"));
const path = join(dir, "livekit.yaml");
const key = randomBytes(16).toString("hex"),
  secret = randomBytes(32).toString("hex");
writeFileSync(
  path,
  JSON.stringify({
    port,
    bind_addresses: ["127.0.0.1"],
    rtc: {
      node_ip: "127.0.0.1",
      use_external_ip: false,
      enable_loopback_candidate: true,
      tcp_port: port + 1,
      udp_port: port + 2,
    },
    room: { auto_create: false, max_participants: ROOM_CAPACITY },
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
        `LiveKit startup failed. Check livekit-server on PATH and ports ${port}–${port + 2}.`,
      );
    if (
      await fetch("http://127.0.0.1:" + port + "/").then(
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
    LIVEKIT_URL: "ws://127.0.0.1:" + port,
  });
  if (testing) process.env.FV_DATABASE = ":memory:";
  server = await createServer({
    ...(testing ? { cacheDir: "node_modules/.vite-celebration-tests" } : {}),
    server: {
      host: "127.0.0.1",
      port: testing ? 5290 : dev ? 5173 : 5190,
      strictPort: true,
    },
  });
  await server.listen();
  server.printUrls();
  child.on("exit", () => process.exit(1));
  if (testing) {
    try {
      if (testAurora) {
        process.env.FV_URL = "http://127.0.0.1:5290";
        await import("./aurora-browser.mjs");
      } else await import("./photos-browser.mjs");
    } finally {
      await server.close();
    }
    process.exit(0);
  }
} catch (e) {
  console.error(e);
  process.exit(1);
}
