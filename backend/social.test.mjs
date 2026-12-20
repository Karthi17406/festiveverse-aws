import { completeProfile } from "./profiles.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sqlite } from "./storage.mjs";
import {
  fixtureAccount,
  registerFixture,
} from "../scripts/registered-fixture.mjs";
import { wonder } from "./wonder.mjs";
const names = ["Karthi", "Bhuvana", "Priya"],
  [a, b, c] = names;
const wish = {
  name: "Cute Teddy Bear",
  price: "₹799",
  description: "Pink teddy bear",
  url: "https://example.org/teddy",
  version: 0,
};
const profile = {
  name: b,
  username: "bhuvana",
  bio: "Hello",
  avatar: "Honey",
  private: true,
};
function setup(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  for (const name of names) registerFixture(db, name, name);
  const run = (id, action = "read", fields = {}) =>
    wonder(db, id, { action, ...fields }, () => {});
  return { db, run };
}
test("public discovery, activity, reservation secrecy, expiry and cancel across rooms", (t) => {
  const { db, run } = setup(t);
  assert.equal(run(a, "read", { search: "bhu" }).social.found[0].name, b);
  assert.throws(() => run(a, "follow", { to: a }));
  run(a, "follow", { to: b });
  run(c, "follow", { to: b });
  assert.throws(() => run(a, "follow", { to: b }));
  const owner = run(b, "add", wish);
  const item = owner.mine.items[0].id;
  const view = run(a);
  assert.equal(view.social.feed[0].title, wish.name);
  assert.equal(view.social.notifications.length, 1);
  assert.equal(view.lists[0].items[0].price, "₹799");
  const hold = { to: b, item, version: 1 };
  assert.equal(run(a, "reserve", hold).lists[0].items[0].status, "Yours");
  assert.equal(run(c).lists[0].items[0].status, "Reserved");
  assert.deepEqual(run(b).social.notifications, owner.social.notifications);
  assert(!JSON.stringify(run(b).mine).includes(a));
  assert.throws(() => run(c, "cancel", hold));
  db.sql.prepare("UPDATE holds SET expires=0").run();
  assert.equal(run(c).lists[0].items[0].status, "Available");
  assert.throws(() =>
    run(a, "deliver", { ...hold, version: 2, message: "Hi", reveal: true }),
  );
  run(c, "reserve", { ...hold, version: 2 });
  assert.equal(run(c, "cancel", hold).lists[0].items[0].status, "Available");
  assert.equal(run(a, "seen", { all: true }).social.unread, 0);
  run(a, "preferences", { enabled: false });
  run(b, "edit", { ...wish, item, version: 1, name: "Blue bear" });
  assert.equal(run(a).social.feed.length, 2);
  assert.equal(run(a).social.notifications.length, 1);
  assert.equal(run(a, "unfollow", { to: b }).social.feed.length, 0);
});
test("immediate follows keep private wishes protected even in shared rooms", (t) => {
  const { db, run } = setup(t),
    code = "AB".repeat(8);
  db.put({
    pk: "room:" + code,
    members: names.map((id) => ({ id, name: id })),
    ttl: Date.now() / 1000 + 600,
  });
  run(b, "profile", profile);
  assert.throws(() => run(a, "profile", { ...profile, username: "BHUVANA" }));
  assert.throws(() => run("outsider"));
  const item = run(b, "add", wish).mine.items[0].id;
  run(a, "follow", { to: b });
  assert.throws(() => run(a, "reserve", { to: b, item, version: 1, code }));
  assert(!run(a, "read", { visit: b, code }).lists.some((l) => l.id === b));
  assert.equal(run(b).social.self.followers, 1);
  assert.equal(run(a).social.self.following, 1);
  assert.throws(() => run(c, "share", { to: a, enabled: true }));
  run(b, "share", { to: a, enabled: true });
  assert.equal(run(a).lists[0].items[0].name, wish.name);
  assert.deepEqual(run(c, "read", { visit: b }).social.followers, []);
  run(a, "unfollow", { to: b });
  assert.equal(run(a, "read", { visit: b }).lists.length, 0);
});
test("old accounts and active holds survive two SQLite opens", () => {
  const file = join(mkdtempSync(join(tmpdir(), "fv-social-")), "old.sqlite");
  const legacy = new DatabaseSync(file);
  legacy.exec(
    "CREATE TABLE records(pk TEXT PRIMARY KEY,rev INTEGER,ttl INTEGER,data TEXT NOT NULL)",
  );
  const insert = legacy.prepare("INSERT INTO records(pk,data) VALUES(?,?)");
  for (const name of names) {
    const record = fixtureAccount(name, name);
    insert.run(record.pk, JSON.stringify(record));
  }
  insert.run(
    "wishes:" + b,
    JSON.stringify({
      pk: "wishes:" + b,
      version: 1,
      items: [{ ...wish, id: "old", holder: a }],
    }),
  );
  legacy.close();
  for (let i = 0; i < 2; i++) {
    const db = sqlite(file);
    if (i === 0)
      for (const name of names) {
        assert.throws(() => wonder(db, name, { action: "read" }, () => {}));
        completeProfile(db.sql, name, name);
      }
    assert.equal(
      wonder(db, a, { action: "read" }, () => {}).lists[0].items[0].status,
      "Yours",
    );
    assert.equal(db.get("wishes:" + b).items[0].holder, undefined);
    db.close();
  }
});
test("discovery, relationships and notifications exclude unregistered, incomplete and inactive people", (t) => {
  const { db, run } = setup(t);
  db.sql
    .prepare("INSERT INTO profiles(id,username,name,created) VALUES(?,?,?,?)")
    .run("ghost", "ghost", "Alex", Date.now());
  run(b, "follow", { to: a });
  run(a, "follow", { to: c });
  for (const [who, fields] of [
    [b, { disabled: true }],
    [c, { deleted: true }],
  ]) {
    const record = db.get("account:" + who.toLowerCase() + "@example.test");
    db.put({ ...record, ...fields });
    assert.throws(() => run(who));
  }
  const partial = fixtureAccount("new", "New");
  db.put(partial);
  assert.throws(() => run("new"));
  for (const to of ["ghost", "new", b, c, a, "missing"]) {
    assert.throws(() => run(a, "follow", { to }));
    if (to !== a) assert.throws(() => run(a, "read", { visit: to }));
  }
  const { social: s } = run(a);
  assert.deepEqual(s.found, []);
  assert.equal(s.self.followers, 0);
  assert.equal(s.self.following, 0);
  assert.deepEqual(s.notifications, []);
  assert.deepEqual(s.following, []);
  assert.deepEqual(s.followers, []);
  completeProfile(db.sql, "new", "winter_new");
  assert.equal(
    run(a, "read", { search: "@WINTER_NEW" }).social.found[0].id,
    "new",
  );
  assert.equal(run("new").social.self.followers, 0);
  assert.equal(run("new").mine.items.length, 0);
  assert.throws(() => completeProfile(db.sql, "new", "again"));
});
test("legacy generated handles remain private until chosen by their account owner", (t) => {
  const { db, run } = setup(t);
  const uid = "01234567-1234-4123-8123-abcdefabcdef";
  db.put(fixtureAccount(uid, "Alex"));
  db.sql
    .prepare("INSERT INTO profiles(id,username,name,created) VALUES(?,?,?,?)")
    .run(uid, "user_" + uid.replaceAll("-", ""), "Alex", Date.now());
  assert.equal(run(a, "read", { search: "Alex" }).social.found.length, 0);
  assert.throws(() => run(uid));
  assert.throws(() => run(a, "complete", { username: "hijack", id: uid }));
  completeProfile(db.sql, uid, "alex_real");
  assert.equal(
    run(a, "read", { search: "Alex" }).social.found[0].username,
    "alex_real",
  );
});
