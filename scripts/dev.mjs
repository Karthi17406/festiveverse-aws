import { loadEnv } from "vite";
import { spawnSync } from "node:child_process";

// Respect externally managed media and AWS setups. Keep UI development usable without LiveKit.
const env = loadEnv("development", process.cwd(), ["VITE_", "LIVEKIT_"]);
const managed =
  env.VITE_BACKEND === "aws" ||
  env.VITE_MEDIA_PROVIDER === "mesh" ||
  env.LIVEKIT_URL;
if (
  managed ||
  spawnSync("livekit-server", ["--version"], { stdio: "ignore" }).status !== 0
) {
  if (!managed)
    console.warn("LiveKit missing. Calls are offline. See docs/video.md.");
  await import(
    new URL("./bin/vite.js", import.meta.resolve("vite/package.json")).href
  );
} else {
  process.argv.push("--dev");
  await import("./celebrate.mjs");
}
