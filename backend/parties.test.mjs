import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { clubs, themes } from "./clubs.mjs";
import { parties } from "./parties.mjs";
import { initMedia, save, download } from "./clubMedia.mjs";
import { registerFixture } from "../scripts/registered-fixture.mjs";
import { wonder } from "./wonder.mjs";
function setup(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  initMedia(db);
  const users = {};
  for (const id of ["robin", "holly", "star", "snow"]) {
    registerFixture(db, id, id);
    users[id] = { id, name: id, username: id, avatar: "Honey" };
  }
  function follow(id, to) {
    wonder(db, id, { action: "follow", to }, () => {});
  }
  follow("robin", "holly");
  follow("holly", "robin");
  follow("star", "robin");
  follow("robin", "snow");
  const club = clubs(db, users.robin, {
    action: "create",
    theme: themes[0],
    name: "Glow",
  }).id;
  const a = (id, action, body = {}) =>
    parties(
      db,
      users[id],
      { club, action, ...body },
      { online: (u) => u === "star", attending: () => ["robin"] },
    );
  const c = (id, action, body = {}) =>
    clubs(db, users[id], { club, action, ...body });
  const send = (kind = "club", targets = ["holly"]) =>
    a("robin", "send", { targets, kind });
  return { db, club, c, a, send, users };
}
test("approved relationships, mutual default, privacy, online filter, deduplication, decline and blocking", (t) => {
  const { a, send } = setup(t);
  assert.deepEqual(
    a("robin", "people").people.map((u) => u.id),
    ["holly"],
  );
  a("star", "preferences", { audience: "everyone" });
  a("snow", "preferences", { audience: "followers" });
  const users = a("robin", "people").people;
  assert.deepEqual(
    users.filter((u) => u.follower).map((u) => u.id),
    ["holly", "star"],
  );
  assert.deepEqual(
    users.filter((u) => u.following).map((u) => u.id),
    ["holly", "snow"],
  );
  assert.deepEqual(
    users.filter((u) => u.online).map((u) => u.id),
    ["star"],
  );
  assert.equal(send("club", ["star", "snow", "holly", "holly"]).sent, 3);
  assert.throws(() => send());
  const invitation = a("holly", "inbox").items[0].id;
  assert.throws(() => a("star", "accept", { invitation }));
  a("holly", "decline", { invitation });
  assert.throws(() => a("holly", "accept", { invitation }));
  a("star", "block", { target: "robin" });
  a("snow", "preferences", { audience: "none" });
  for (const uid of ["star", "snow"])
    assert.equal(a(uid, "inbox").items.length, 0);
  assert.deepEqual(
    a("robin", "people").people.map((u) => u.id),
    ["holly"],
  );
});
test("guest uses shared music and game, cannot access historical wall, expires even with a ticket", (t) => {
  const { db, a, c, club, send, users } = setup(t);
  a("robin", "start", { hours: 1, discover: true });
  const track = save(
    db,
    users.robin,
    { type: "audio/mpeg", rights: true, name: "Song", duration: 10 },
    Buffer.from("ID3".padEnd(50)),
  );
  const image = save(
    db,
    users.robin,
    { club, name: "Old photo", type: "image/jpeg" },
    Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(50)]),
  );
  c("robin", "share", { key: track.id, rights: true });
  send("party");
  const invitation = a("holly", "inbox").items[0].id;
  assert.throws(() => c("holly", "read"));
  assert.equal(a("holly", "accept", { invitation }).enter, club);
  const snapshot = c("holly", "read");
  assert(snapshot.temporary && !snapshot.wall && !snapshot.invite.token);
  assert.equal(c("holly", "list").clubs.length, 0);
  c("holly", "game", { kind: "start" });
  assert(c("robin", "read").event.round);
  assert.throws(() => c("holly", "ticket", { key: image.id }));
  assert.throws(() => c("holly", "rotate"));
  const ticket = c("holly", "ticket", { key: track.id }).url.split("/").pop();
  assert(download(db, "holly", ticket));
  const row = db.get("club:" + club);
  row.event.end = 1;
  db.put(row);
  assert.throws(() => c("holly", "read"));
  assert.throws(() => download(db, "holly", ticket));
  assert.equal(a("robin", "manage").rows[0].status, "expired");
});
test("restricted discovery, approval, guest revocation and permanent acceptance", (t) => {
  const { a, c, club, send } = setup(t);
  a("robin", "start", { hours: 2, discover: true, restricted: true });
  assert.equal(a("snow", "inbox").active.length, 0);
  assert.equal(a("holly", "inbox").active[0].count, 1);
  assert(a("holly", "discover").requested);
  const invitation = a("robin", "manage").rows[0].id;
  assert.throws(() => a("holly", "accept", { invitation }));
  a("robin", "allow", { invitation });
  a("holly", "accept", { invitation });
  a("robin", "cancel", { invitation });
  assert.throws(() => c("holly", "connect"));
  send();
  const key = a("holly", "inbox").items[0].id;
  a("holly", "accept", { invitation: key });
  a("robin", "end");
  assert.equal(c("holly", "list").clubs[0].id, club);
  assert.throws(() => a("holly", "accept", { invitation: key }));
  c("robin", "remove", { target: "holly" });
  assert.throws(() => c("holly", "read"));
});
test("call invitations require a shared source, respect privacy, and survive leaving source", (t) => {
  const { a, c, club } = setup(t);
  const dest = c("robin", "create", {
    theme: themes[1],
    name: "Afterparty",
  }).id;
  c("star", "join", { token: c("robin", "read").invite.token });
  const body = { club: dest, source: club, targets: ["star"], kind: "club" };
  assert.throws(() => a("robin", "send", body));
  a("star", "preferences", { audience: "everyone" });
  a("robin", "send", body);
  a("star", "accept", { invitation: a("star", "inbox").items[0].id });
  c("robin", "remove", { target: "star" });
  assert.deepEqual(
    c("star", "list").clubs.map((c) => c.id),
    [dest],
  );
});
test("private profiles require an approved relationship and existing invitations are checked again", (t) => {
  const { a, db, send } = setup(t);
  a("star", "preferences", { audience: "everyone" });
  db.sql.prepare("UPDATE profiles SET private=1 WHERE id=?").run("star");
  assert.throws(() => send("club", ["star"]));
  send();
  const invitation = a("holly", "inbox").items[0].id;
  a("holly", "seen");
  assert.equal(a("holly", "inbox").items[0].seen, 1);
  a("holly", "preferences", { audience: "none" });
  assert.throws(() => a("holly", "accept", { invitation }));
  assert.equal(a("robin", "manage").rows[0].status, "revoked");
});
test("pending cancellations and rotation invalidate targeted invitations", (t) => {
  const { a, c, send } = setup(t);
  send();
  const invitation = a("holly", "inbox").items[0].id;
  assert.throws(() => a("snow", "cancel", { invitation }));
  a("robin", "cancel", { invitation });
  assert.throws(() => a("holly", "accept", { invitation }));
  a("robin", "start", { hours: 1 });
  send("party");
  const temporary = a("holly", "inbox").items[0].id;
  c("robin", "rotate");
  assert.throws(() => a("holly", "accept", { invitation: temporary }));
});
