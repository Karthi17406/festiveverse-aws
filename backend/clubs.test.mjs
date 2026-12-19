import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { clubs, themes } from "./clubs.mjs";
export function fixture(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  const run = (id, action, body = {}) =>
    clubs(db, { id, name: id }, { action, ...body });
  const club = run("a", "create", { name: "Glow", theme: themes[0] }).id;
  const act = (id, action, body = {}) => run(id, action, { club, ...body });
  const token = act("a", "read").invite.token;
  return { db, act, club, token };
}
test("private clubs, approval, expiry, usage limits, revocation", (t) => {
  const { db, act, club, token } = fixture(t);
  assert.throws(() => act("b", "read"));
  assert.equal(act("b", "preview", { token }).name, "Glow");
  act("a", "rotate", { days: 1, approval: true, limit: 1 });
  assert.throws(() => act("b", "join", { token }));
  const key = act("a", "read").invite.token;
  assert.equal(act("b", "join", { token: key }).pending, true);
  act("a", "approve", { target: "b" });
  assert.equal(act("b", "list").clubs[0].id, club);
  assert.throws(() => act("b", "delete"));
  assert.throws(() => act("c", "join", { token: key }));
  act("a", "remove", { target: "b" });
  assert.throws(() => act("b", "read"));
  act("a", "rotate", { days: 7 });
  const c = db.get("club:" + club);
  c.invite.until = 1;
  db.put(c);
  assert.throws(() => act("c", "join", { token: c.invite.token }));
});
import { initMedia, save, download } from "./clubMedia.mjs";
test("library quotas, private downloads, playback conflicts and revocation", (t) => {
  const { db, act, token } = fixture(t);
  initMedia(db);
  const upload = () =>
    save(
      db,
      { id: "a", name: "A" },
      { name: "Music", rights: true, duration: 12, type: "audio/mpeg" },
      Buffer.from("ID3".padEnd(60)),
    );
  const key = upload().id;
  for (let i = 1; i < 10; i++) upload();
  assert.throws(upload, /10 songs/);
  act("b", "join", { token });
  assert.throws(() => act("b", "ticket", { key }));
  act("a", "share", { key, rights: true });
  const url = act("b", "ticket", { key }).url.split("/").pop();
  assert(download(db, "b", url).bytes);
  act("a", "play", { key, position: 1, playing: true, rev: 0 });
  assert.throws(() => act("b", "play", { key, position: 0, rev: 0 }));
  assert.equal(act("b", "read").player.key, key);
  act("a", "remove", { target: "b" });
  assert.throws(() => download(db, "b", url));
});
test("direct invitations only to shared room participants, persist separately", (t) => {
  const { act, club, token } = fixture(t);
  act("b", "join", { token });
  const other = act("a", "create", { name: "Afterparty", theme: themes[1] }).id;
  assert.throws(() =>
    act("a", "send", { club: other, source: club, targets: ["c"] }),
  );
  act("a", "send", { club: other, source: club, targets: ["b"] });
  act("b", "join", { token: act("b", "inbox").inbox[0] });
  act("a", "remove", { target: "b" });
  assert.deepEqual(
    act("b", "list").clubs.map((c) => c.id),
    [other],
  );
});
test("memory wall access, watch state, reactions and ownership", (t) => {
  const { act, db, club, token } = fixture(t);
  initMedia(db);
  act("b", "join", { token });
  const key = save(
    db,
    { id: "a", name: "A" },
    { name: "Party", type: "video/mp4", duration: 20, club },
    Buffer.from("0000ftyp".padEnd(50)),
  ).id;
  assert.throws(() => act("c", "ticket", { key }));
  act("b", "react", { key, emoji: "🎉" });
  act("b", "watch", { key, rev: 0, position: 2, playing: true });
  assert.equal(act("a", "read").watch.position, 2);
  assert.equal(act("a", "read").wall[0].reactions.b, "🎉");
  assert.throws(() => act("b", "erase", { key }));
  act("a", "erase", { key });
  assert.equal(act("b", "read").wall.length, 0);
});
test("ownership, invalid upload, DJ handoff and private queue", (t) => {
  const { db, act, token, club } = fixture(t);
  initMedia(db);
  assert.throws(() =>
    save(
      db,
      { id: "a", name: "A" },
      { club, type: "image/jpeg", name: "bad" },
      Buffer.alloc(100),
    ),
  );
  act("b", "join", { token });
  assert.throws(() => act("b", "rotate"));
  act("b", "dj", { target: "b" });
  assert.throws(() => act("b", "transfer", { target: "b" }));
  assert.throws(() => act("b", "queue", { key: "missing" }));
  act("b", "dj", { target: "a" });
  assert.throws(() => act("b", "dj", { target: "b" }));
  act("a", "transfer", { target: "b" });
  act("a", "leave");
  assert.equal(act("b", "read").dj, null);
  assert.throws(() => act("a", "read"));
  act("b", "delete");
  assert.throws(() => act("b", "read"));
});
