import { photoStorage } from "./photoStorage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { photos } from "./photos.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "fv-photo-test-")),
    path = join(dir, "db.sqlite");
  let db = sqlite(path);
  const code = "12345678ABCDEF12",
    club = "aurora:" + code;
  const members = Array.from("abcdef", (id) => ({ id, name: id }));
  db.put({ pk: "room:" + code, members, ttl: Date.now() / 1000 + 10000 });
  const sockets = members.map((p) => ({
    ...p,
    connection: p.id,
    instant: p.id === "b",
  }));
  const live = { photographers: () => sockets, photoChanged: () => {} };
  let service = photos(db, live, photoStorage(path, dir));
  const restart = () => {
    service.close();
    db.close();
    db = sqlite(path);
    service = photos(db, live, photoStorage(path, dir));
  };
  t.after(() => {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const request = (id, action, fields = {}, bytes) =>
    service.handle({ id }, { club, action, ...fields }, bytes);
  const save = (id, key) =>
    request(
      id,
      "save",
      { key, caption: "Hello", split: png.length },
      Buffer.concat([png, png]),
    );
  const start = () => {
    request("a", "start");
    return request("a", "state").session.key;
  };
  const state = (id) => request(id, "state");
  const now = Date.now();
  let offset = 0;
  t.mock.method(Date, "now", () => now + offset);
  return {
    db,
    request,
    start,
    state,
    save,
    sockets,
    restart,
    code,
    advance: (n) => (offset += n),
  };
}
test("six participants, countdown authority, live face review, persistence and deletion", (t) => {
  const { request, start, state, save, restart, advance } = setup(t);
  const key = start();
  for (const id of "bcdef")
    request(id, "accept", { key, face: id === "b" || id === "c", align: true });
  assert.throws(() => request("b", "countdown", { key, seconds: 3 }));
  request("a", "countdown", { key, seconds: 5 });
  assert.equal(state("a").session.at, state("b").session.at);
  assert.throws(() => request("a", "shutter", { key }));
  advance(5100);
  assert.equal(request("a", "shutter", { key }).people.length, 6);
  assert.equal(save("a", key).published, false);
  assert.throws(() => save("a", key));
  const photo = state("b").items[0].id;
  const args = { key: photo };
  assert.throws(() => request("a", "approve", args));
  request("b", "approve", args);
  assert.equal(state("d").items.length, 0);
  assert.throws(() => request("d", "file", args));
  request("c", "approve", args);
  restart();
  assert.deepEqual(request("d", "file", args), png);
  request("e", "report", args);
  assert.deepEqual(state("a").items[0].reports, ["e"]);
  assert.throws(() => request("e", "delete", args));
  request("a", "delete", args);
  assert.throws(() => request("b", "file", args));
});
test("declining, disconnecting and withdrawing cancel or exclude participants", (t) => {
  const { start, state, request, sockets, advance } = setup(t);
  let key = start();
  request("b", "accept", { key, face: true });
  request("b", "decline", { key });
  assert.deepEqual(
    state("a").session.people.map((p) => p.id),
    ["a"],
  );
  request("c", "accept", { key, face: true });
  request("a", "countdown", { key, seconds: 10 });
  request("c", "decline", { key });
  advance(10100);
  assert.throws(() => request("a", "shutter", { key }));
  key = start();
  request("c", "accept", { key });
  request("a", "countdown", { key, seconds: 3 });
  sockets[2].connection = "reconnected";
  advance(3100);
  assert.throws(() => request("a", "shutter", { key }));
});
test("instant captures need avatar opt-in, no live faces, cross-room and removed access denied", (t) => {
  const { db, code, request, save, state } = setup(t);
  const s = request("c", "instant");
  assert.deepEqual(
    s.people.map((p) => p.id),
    ["c", "b"],
  );
  assert(s.people.every((p) => !p.face));
  assert.throws(() => save("a", s.key));
  save("c", s.key);
  const key = state("b").items[0].id;
  assert.throws(() => request("outsider", "file", { key }));
  const other = "FEDCBA9876543210";
  const room = db.get("room:" + code);
  db.put({ ...room, pk: "room:" + other });
  assert.throws(() => request("b", "file", { key, club: "aurora:" + other }));
  db.put({ ...room, members: room.members.filter((m) => m.id !== "b") });
  assert.throws(() => request("b", "file", { key }));
  request("a", "delete", { key });
  assert.equal(state("c").items.length, 0);
});
