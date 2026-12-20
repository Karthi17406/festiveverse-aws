import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { local } from "./local.mjs";
import { cognitoVerifier } from "./hostedAuth.mjs";

// Only the TLS reverse proxy on the same machine can reach this listener.
export function host(
  env,
  verify = cognitoVerifier(env.FV_POOL_ID, env.FV_CLIENT_ID),
) {
  const origin = new URL(env.FV_ORIGIN);
  if (origin.protocol !== "https:" || origin.origin !== env.FV_ORIGIN)
    throw Error("Expected canonical HTTPS origin");
  let handler;
  const httpServer = createServer(
    { requestTimeout: 90000, headersTimeout: 15000 },
    (req, res) => {
      if (req.url === "/health" && req.method === "GET")
        return res.writeHead(204).end();
      if (
        !req.url.startsWith("/local/") ||
        req.headers.origin !== origin.origin
      )
        return res.writeHead(403).end();
      req.url = req.url.slice(6);
      void handler(req, res);
    },
  );
  const gateway = new EventEmitter();
  httpServer.on("close", () => gateway.emit("close"));
  httpServer.on("upgrade", (req, raw, head) => {
    if (
      !/^\/local\/(socket|club-live)\?ticket=[a-f0-9-]+$/i.test(req.url) ||
      req.headers.origin !== origin.origin
    )
      return raw.destroy();
    gateway.emit("upgrade", req, raw, head);
  });
  local(
    {
      httpServer: gateway,
      middlewares: {
        use(path, fn) {
          if (path !== "/local") throw Error("Unexpected API path");
          handler = fn;
        },
      },
    },
    {
      ...env,
      FV_SECURE_COOKIE: "true",
      LIVEKIT_URL: "wss://" + origin.host,
      FV_LIVEKIT_INTERNAL: "http://127.0.0.1:7880",
    },
    { origin: origin.origin, verify },
  );
  return httpServer;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const env = process.env;
  if (
    !env.FV_DATABASE?.startsWith("/") ||
    !env.LIVEKIT_API_KEY ||
    !(env.LIVEKIT_API_SECRET?.length >= 32)
  )
    throw Error(
      "Persistent database path and server-only LiveKit configuration required",
    );
  process.umask(0o077);
  const app = host(env);
  app.listen(8080, "127.0.0.1");
  process.on("SIGTERM", () => {
    app.close();
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
