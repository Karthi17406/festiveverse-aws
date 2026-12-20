import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { accounts } from "./accounts.mjs";
import { sqlite } from "./storage.mjs";
import { rooms } from "./rooms.mjs";

test("restart, hashed credentials, logout and one-use password recovery", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "fv-test-")), "data.sqlite");
  const email = "robin@example.test",
    password = randomUUID() + "A1!";
  let db = sqlite(file),
    pin;
  const deliver = (_, code) => (pin = code);
  let service = accounts(db, deliver);
  await service.auth({
    op: "register",
    username: "robin",
    email,
    password,
    name: "Robin",
  });
  await assert.rejects(
    service.auth({
      op: "register",
      username: "robin",
      email,
      password,
      name: "Other",
    }),
  );
  await assert.rejects(service.auth({ op: "login", email, password: "wrong" }));
  const { token } = await service.auth({ op: "login", email, password });
  assert(!JSON.stringify(db.get("account:" + email)).includes(password));
  db.close();
  db = sqlite(file);
  service = accounts(db, deliver);
  assert.equal(service.session(token).name, "Robin");
  await service.auth({ op: "forgot", email });
  const next = randomUUID() + "A1!";
  const reset = { op: "reset", email, password: next, code: pin };
  await service.auth(reset);
  await assert.rejects(service.auth(reset));
  assert.equal(service.session(token), null);
  await assert.rejects(service.auth({ op: "login", email, password }));
  const login = await service.auth({ op: "login", email, password: next });
  await service.auth({ op: "logout" }, login.token);
  assert.equal(service.session(login.token), null);
  db.close();
});
test("SQLite room boundaries, double claims, ownership, expiry and targeted call signaling", async () => {
  const db = sqlite(":memory:"),
    events = [];
  const { request, socket } = rooms(db, (dest, data) =>
    events.push({ dest, data }),
  );
  const user = (sub) => ({
    sub,
    name: sub,
    exp: Date.now() / 1000 + 1000,
    email_verified: true,
    token_use: "id",
  });
  const a = user("a"),
    b = user("b"),
    c = user("c");
  const create = { op: "create", coat: "Honey", name: "Winter" };
  const { code, invitation } = await request(a, create);
  await request(b, { ...create, code: invitation.token, op: "join" });
  await request(b, { ...create, op: "ask", code: invitation.token });
  await request(a, { op: "admit", target: "b", code });
  const act = (who, kind, fields = {}) =>
    request(who, { op: "activity", kind, code, ...fields });
  await assert.rejects(act(c, "daily"));
  const { party } = await act(a, "gift", { to: "b", item: "Snow globe" });
  const gift = party.gifts[0].id;
  await assert.rejects(act(a, "open", { gift }));
  const opened = await Promise.allSettled([
    act(b, "open", { gift }),
    act(b, "open", { gift }),
  ]);
  assert.equal(opened.filter((r) => r.status === "fulfilled").length, 1);
  await act(b, "daily");
  await assert.rejects(act(b, "daily"));
  await act(b, "redeem", { item: "Snow Star" });
  await assert.rejects(act(b, "redeem", { item: "Snow Star" }));
  await act(a, "start");
  await assert.rejects(act(b, "hit", { tile: 5, score: 0 }));
  await act(b, "hit", { tile: 4, score: 0 });
  await assert.rejects(act(b, "hit", { tile: 4, score: 0 }));
  for (const u of [a, b, c]) {
    const room = u === c ? (await request(c, create)).code : code;
    await socket(
      "$connect",
      u.sub,
      await request(u, { op: "ticket", code: room }),
    );
    await socket("$default", u.sub, { type: "hello" });
  }
  events.length = 0;
  for (const to of ["b", "c"])
    await socket("$default", "a", {
      type: "call",
      kind: "offer",
      to,
      sdp: "test",
    });
  assert.deepEqual(
    events.map((e) => e.dest),
    ["b"],
  );
  const r = db.get("room:" + code);
  r.ttl = 0;
  db.put(r);
  await assert.rejects(act(b, "chat", { text: "test" }));
  db.close();
});
test("media access is denied before contacting an SFU and profile survives a new login", async () => {
  const { livekit } = await import("./livekit.mjs");
  const db = sqlite(":memory:");
  const service = accounts(db, () => {});
  const email = "robin@example.test",
    password = randomUUID() + "A1!";
  await service.auth({
    op: "register",
    username: "robin",
    email,
    password,
    name: "Robin",
  });
  const { user } = await service.auth({ op: "login", email, password });
  const claims = {
    sub: user.id,
    name: user.name,
    token_use: "id",
    email_verified: true,
    exp: Date.now() / 1000 + 600,
  };
  const { request } = rooms(db, () => {});
  await request(claims, { op: "profile", coat: "Honey" });
  assert.equal(
    (await service.auth({ op: "login", email, password })).user.coat,
    "Honey",
  );
  const { code } = await request(claims, {
    op: "create",
    name: "Winter",
    coat: "Honey",
  });
  const media = livekit(db, {});
  await assert.rejects(
    media({ id: "outsider" }, { op: "media", code }),
    /membership/,
  );
  await assert.rejects(media(user, { op: "media", code }), /offline/);
  await request(claims, { op: "leave", code });
  await assert.rejects(media(user, { op: "media", code }), /membership/);
  db.close();
});

test("registration, case-insensitive search and follows persist through restart and re-login", async (t) => {
  const { wonder } = await import("./wonder.mjs");
  const file = join(
    mkdtempSync(join(tmpdir(), "fv-social-test-")),
    "users.sqlite",
  );
  let db = sqlite(file);
  t.after(() => db.close());
  const auth = (body) => accounts(db, () => {}).auth(body);
  const signup = (name, username) => ({
    op: "register",
    name,
    username,
    email: name + "@example.test",
    password: randomUUID() + "Aa1!",
  });
  const a = signup("Karthi", "Karthi_25"),
    b = signup("Bhuvana", "Bhuvana_Winter");
  await auth(a);
  await assert.rejects(auth({ ...b, username: "KARTHI_25" }), /taken/);
  await assert.rejects(
    auth({ ...b, email: a.email.toUpperCase() }),
    /already registered/,
  );
  await assert.rejects(auth({ ...b, username: "x!" }), /Username/);
  await auth(b);
  const login = (u) =>
    auth({ op: "login", email: u.email, password: u.password });
  const first = await login(a),
    second = await login(b);
  const run = (id, action = "read", options = {}) =>
    wonder(db, id, { action, ...options }, () => {});
  const uid = first.user.id,
    to = second.user.id;
  assert.notEqual(uid, to);
  const match = run(uid, "read", { search: "@VaNa_W" }).social.found[0];
  assert.equal(match.id, to);
  assert.equal(match.username, "bhuvana_winter");
  assert(!/email|salt|digest|password/.test(JSON.stringify(match)));
  assert.equal(run(uid, "follow", { to }).social.self.following, 1);
  assert.equal(run(to).social.self.followers, 1);
  await accounts(db, () => {}).auth({ op: "logout" }, first.token);
  db.close();
  db = sqlite(file);
  assert.equal(accounts(db, () => {}).session(first.token), null);
  assert.equal(accounts(db, () => {}).session(second.token).id, to);
  assert.equal((await login(a)).user.id, uid);
  assert.equal(
    run(uid, "read", { search: "Bhu" }).social.found[0].relation,
    "following",
  );
  assert.equal(run(uid, "unfollow", { to }).social.self.following, 0);
  assert.equal(run(to).social.self.followers, 0);
  assert.equal(db.sql.prepare("SELECT count(*) AS n FROM profiles").get().n, 2);
});

test("central signup checks availability and stores the complete profile atomically", async (t) => {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  const { auth, session } = accounts(db, () => {});
  const signup = {
    op: "register",
    email: "user@example.test",
    name: "Winter",
    username: "Winter_25",
    password: randomUUID() + "Aa1!",
    avatar: "Honey",
    bio: "Skater",
    private: true,
  };
  const query = { op: "availability", username: "WINTER_25" };
  assert.equal((await auth(query)).username, "winter_25");
  await assert.rejects(auth({ ...signup, avatar: "Invalid" }));
  assert(!db.get("account:" + signup.email));
  await auth(signup);
  await assert.rejects(auth(query), /taken/);
  const { token } = await auth({ ...signup, op: "login" });
  const user = session(token);
  assert.equal(user.needsProfile, false);
  assert.equal(user.bio, "Skater");
  assert.equal(user.avatar, "Honey");
  assert.equal(user.private, 1);
  assert.equal(user.username, "winter_25");
  await assert.rejects(
    auth({ op: "completeProfile", username: "duplicate" }, token),
  );
  assert.equal(db.sql.prepare("SELECT count(*) AS n FROM profiles").get().n, 1);
});
test("legacy completion belongs to auth, preserves profile, mail, wishes and holds", async (t) => {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  const { auth, session } = accounts(db, () => {});
  const { wonder } = await import("./wonder.mjs");
  const signup = {
    op: "register",
    name: "Legacy",
    username: "legacy_user",
    email: "legacy@example.test",
    password: randomUUID() + "Aa1!",
    bio: "Original bio",
  };
  await auth(signup);
  const { user, token } = await auth({ ...signup, op: "login" });
  const { id } = user;
  const run = (action, fields = {}) =>
    wonder(db, id, { action, ...fields }, () => {});
  const item = run("add", { name: "Skates", version: 0 }).mine.items[0].id;
  db.sql
    .prepare("INSERT INTO holds VALUES(?,?,?,?)")
    .run(item, id, "friend", Date.now() + 60000);
  db.put({
    pk: "mail:" + id,
    entries: [{ id: "mail1", message: "Hi", read: true }],
  });
  db.sql
    .prepare("UPDATE profiles SET username=? WHERE id=?")
    .run("user_" + id.replaceAll("-", ""), id);
  assert(session(token).needsProfile);
  assert.throws(() => run("complete", { username: "wrong" }));
  const complete = {
    op: "completeProfile",
    username: "new_handle",
    id: "another",
  };
  await assert.rejects(auth(complete, "bad"));
  const ready = await auth(complete, token);
  assert.equal(ready.id, id);
  assert.equal(ready.bio, "Original bio");
  assert.equal(ready.needsProfile, false);
  assert.equal(run("read").mine.items[0].status, "Available");
  assert.equal(
    db.sql.prepare("SELECT holder FROM holds WHERE wish=?").get(item).holder,
    "friend",
  );
  assert.equal(run("read").inbox[0].message, "Hi");
  await assert.rejects(auth(complete, token));
  assert.equal(session(token).username, "new_handle");
});
