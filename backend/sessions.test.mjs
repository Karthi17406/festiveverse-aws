import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { accounts } from "./accounts.mjs";
import { browserSessions } from "./sessions.mjs";

test("renewal on another day is capped at the fixed server deadline", async (t) => {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  const start = Date.now();
  let time = start;
  t.mock.method(Date, "now", () => time);
  const sessions = browserSessions(db, { FV_SECURE_COOKIE: "true" });
  const { auth, session } = accounts(db, () => {}, sessions.lifetime);
  const credentials = {
    email: "winter@example.test",
    password: "Snowing!2026Test",
  };
  await auth({
    ...credentials,
    op: "register",
    name: "Winter",
    username: "winter",
  });
  const { token } = await auth({ ...credentials, op: "login" });
  const req = { headers: {} };
  const res = {
    setHeader(name, value) {
      assert.equal(name, "Set-Cookie");
      assert.match(
        value,
        /^__Host-fv=.*; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000; Secure$/,
      );
      req.headers.cookie = value.split(";")[0];
    },
  };
  sessions.cookie(res, token);
  assert.equal(sessions.read(req), token);
  const issue = () => sessions.restore(req, token, session(token));
  const first = issue();
  req.headers.authorization = first.access;
  sessions.requireAccess(req, token);
  assert.throws(() => sessions.requireAccess(req, "another"));
  time += 86400000;
  assert.throws(() => sessions.requireAccess(req, token));
  const next = issue();
  assert.equal(next.user.id, first.user.id);
  assert.notEqual(next.access, first.access);
  time = start + 30 * 86400000 - 1000;
  const last = issue();
  assert.equal(last.expires, first.user.exp);
  req.headers.authorization = last.access;
  time += 1000;
  assert.equal(issue(), null);
  assert.throws(() => sessions.requireAccess(req, token));
});
