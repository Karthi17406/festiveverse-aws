import { defineConfig, loadEnv } from "vite";
import { local } from "./backend/local.mjs";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["FV_", "VITE_", "LIVEKIT_"]);
  if (env.FV_DATABASE) process.env.FV_DATABASE = env.FV_DATABASE;
  return {
    plugins:
      env.VITE_BACKEND === "aws"
        ? []
        : [
            {
              name: "festiveverse-local",
              configureServer: (server) => local(server, env),
              configurePreviewServer: (server) => local(server, env),
            },
          ],
  };
});
