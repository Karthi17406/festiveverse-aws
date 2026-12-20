import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPair, SignJWT, exportJWK, createLocalJWKSet } from "jose";
import { host } from "./host.mjs";
import { cognitoVerifier } from "./hostedAuth.mjs";

test("hosted sessions validate Cognito and isolate room credentials across restarts", async (t) => {
  const pool = "ap-southeast-2_Fixture",
    origin = "https://game.example.test";
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const verify = cognitoVerifier(
    pool,
    "browser",
    createLocalJWKSet({ keys: [await exportJWK(publicKey)] }),
  );
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://cognito-idp.ap-southeast-2.amazonaws.com/" + pool,
    aud: "browser",
    sub: randomUUID(),
    iat: now,
    exp: now + 900,
    name: "Jamie",
    email: "test@example.test",
    email_verified: true,
    token_use: "id",
  };
  const sign = (extra = {}) =>
    new SignJWT({ ...claims, ...extra })
      .setProtectedHeader({ alg: "RS256" })
      .sign(privateKey);
  for (const bad of [
    { iss: "other" },
    { aud: "other" },
    { email_verified: false },
    { token_use: "access" },
    { exp: now - 1 },
  ]) {
    await assert.rejects(verify(await sign(bad)), /Cognito/);
  }
  const dir = mkdtempSync(join(tmpdir(), "fv-auth-"));
  process.env.HOME = dir;
  process.env.FV_DATABASE = join(dir, "db.sqlite");
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise((done) => server.close(done));
    rmSync(dir, { recursive: true, force: true });
  });
  async function start() {
    server = host({ FV_ORIGIN: origin }, verify);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }
  await start();
  const post = (body, headers = {}, path = "auth") =>
    fetch("http://127.0.0.1:" + server.address().port + "/local/" + path, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const login = {
    op: "exchange",
    jwt: await sign(),
    profile: { username: "jamie", avatar: "Honey" },
  };
  assert.equal(
    (await post(login, { origin: "https://other.example.test" })).status,
    403,
  );
  assert.equal((await post({ op: "login" })).status, 403);
  assert.equal((await post({ ...login, jwt: "invalid" })).status, 403);
  async function auth(body) {
    const response = await post(body);
    const data = await response.json();
    assert.equal(response.status, 200, data.error);
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /^__Host-fv=.*HttpOnly.*SameSite=Strict.*Secure/);
    return {
      user: data.user,
      headers: { cookie: cookie.split(";")[0], authorization: data.access },
    };
  }
  const a = await auth(login);
  assert.equal(a.user.username, "jamie");
  const b = await auth({
    ...login,
    jwt: await sign({ sub: randomUUID() }),
    profile: { username: "other" },
  });
  assert.notEqual(a.user.id, b.user.id);
  const create = { op: "create", name: "Winter", coat: "Honey" };
  assert.equal(
    (await post(create, { ...a.headers, cookie: b.headers.cookie }, "rooms"))
      .status,
    403,
  );
  const room = await post(create, a.headers, "rooms");
  assert.equal(room.status, 200);
  const { code } = await room.json();
  assert.ok(code);
  await new Promise((done) => server.close(done));
  await start();
  const restored = await auth({ ...login, profile: undefined });
  assert.equal(restored.user.username, "jamie");
  const ticket = { op: "ticket", code };
  assert.equal((await post(ticket, b.headers, "rooms")).status, 403);
  const response = await post(ticket, restored.headers, "rooms");
  assert.equal(response.status, 200);
  const { ticket: key } = await response.json();
  const address =
    "ws://127.0.0.1:" + server.address().port + "/local/socket?ticket=" + key;
  const connect = (origin) =>
    new WebSocket(address, { origin, handshakeTimeout: 2000 });
  await assert.rejects(once(connect("https://other.example.test"), "open"));
  const ws = connect(origin);
  await once(ws, "open");
  try {
    ws.send(JSON.stringify({ type: "hello" }));
    await once(ws, "message", { signal: AbortSignal.timeout(2000) });
    await assert.rejects(once(connect(origin), "open"));
  } finally {
    ws.close();
    await once(ws, "close");
  }
  assert.equal(
    (await post({ op: "logout", id: a.user.id }, restored.headers)).status,
    200,
  );
  assert.equal((await post(ticket, restored.headers, "rooms")).status, 403);
});
