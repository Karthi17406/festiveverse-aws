import { createServer } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";
process.env.FV_DATABASE = ":memory:";
process.env.VITE_BACKEND = "local";
const server = await createServer({
  cacheDir: "node_modules/.vite-local-tests",
  server: { host: "127.0.0.1", port: 5188, open: false },
});
try {
  await server.listen();
  const child = spawn(
    process.execPath,
    [
      process.env.FV_WORLD_TEST
        ? "check.mjs"
        : process.env.FV_CLUB_TEST
          ? "scripts/club-browser.mjs"
          : "scripts/local-browser.mjs",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        FV_URL: server.resolvedUrls.local[0].replace(/\/$/, ""),
      },
    },
  );
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
} finally {
  await server.close();
}
