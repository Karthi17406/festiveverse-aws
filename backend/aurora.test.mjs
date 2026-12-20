import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { rooms, view } from "./rooms.mjs";
import { aurora } from "./auroraMusic.mjs";
import {
  initMedia,
  save,
  download,
  mediaTicket,
  collectAuroraFiles,
} from "./clubMedia.mjs";
import { parties } from "./parties.mjs";
import { wonder } from "./wonder.mjs";
import { registerFixture } from "../scripts/registered-fixture.mjs";
async function fixture(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  initMedia(db);
  const { request } = rooms(db, () => {});
  const person = (id) => ({
    id,
    sub: id,
    name: id,
    username: id,
    coat: "Honey",
    token_use: "id",
    email_verified: true,
    exp: Date.now() / 1000 + 500,
  });
  const create = () =>
    request(person("robin"), { op: "create", coat: "Honey", name: "Glow" });
  const room = await create(),
    club = room.aurora;
  const act = (id, action = "read", b = {}) =>
    aurora(db, person(id), { club, action, ...b });
  const upload = (id, fields = {}, bytes = Buffer.from("ID3".padEnd(70))) =>
    save(
      db,
      person(id),
      {
        aurora: club,
        name: "Sky",
        type: "audio/mpeg",
        rights: true,
        duration: 10,
        ...fields,
      },
      bytes,
    );
  const invite = () => {
    for (const id of ["robin", "holly"]) registerFixture(db, id, id);
    const follow = (id, to) =>
      wonder(db, id, { action: "follow", to }, () => {});
    follow("robin", "holly");
    follow("holly", "robin");
    const party = (id, action, b = {}) =>
      parties(
        db,
        person(id),
        { club: room.code, action, ...b },
        { online: () => true, attending: () => [] },
      );
    party("robin", "send", { kind: "room", targets: ["holly"] });
    const invitation = party("holly", "inbox").items[0].id;
    return party("holly", "accept", { invitation }).village;
  };
  return { db, room, club, act, upload, create, invite, request, person };
}
test("Aurora inherits direct invitations and revokes downloads on removal", async (t) => {
  const { db, room, club, act, upload, invite, request, person, create } =
    await fixture(t);
  assert.equal(view(db.get("room:" + room.code), "robin").aurora, club);
  assert.throws(() => act("holly", "connect"));
  assert.throws(() => upload("holly"));
  assert.equal(invite().aurora, club);
  const key = upload("holly").id;
  const ticket = mediaTicket(db, "holly", key, club).url.split("/").pop();
  assert(download(db, "holly", ticket).bytes);
  assert.throws(() => download(db, "robin", ticket));
  const other = (await create()).aurora;
  assert.equal(
    act("robin", "read", { club: other }).tracks.filter((t) => !t.starterUrl)
      .length,
    0,
  );
  assert.throws(() => mediaTicket(db, "robin", key, other));
  assert.throws(() => act("holly", "read", { club: other }));
  await request(person("robin"), {
    op: "remove",
    target: "holly",
    code: room.code,
  });
  assert.throws(() => act("holly"));
  assert.throws(() => download(db, "holly", ticket));
  assert.throws(() => upload("holly"));
  act("robin", "deleteTrack", { key });
  assert.equal(act("robin").tracks.length, 5);
});
test("playlist limit is shared, deletion permissions, malformed files and rights", async (t) => {
  const { act, upload, invite } = await fixture(t);
  invite();
  assert.throws(() => upload("holly", { rights: false }));
  assert.throws(() => upload("holly", {}, Buffer.alloc(100)));
  assert.throws(() => upload("holly", { duration: -1 }));
  const a = upload("robin"),
    b = upload("holly");
  for (let i = 0; i < 2; i++) upload("robin");
  const results = await Promise.allSettled(
    ["robin", "holly"].map(async (id) => upload(id)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(act("holly").tracks.length, 10);
  assert.throws(() => act("holly", "deleteTrack", { key: a.id }));
  act("holly", "deleteTrack", { key: b.id });
  assert.equal(act("robin").tracks.length, 9);
});
test("host delegates controls, clock advances songs, leave revokes DJ", async (t) => {
  const { act, upload, invite, room, request, person } = await fixture(t);
  invite();
  const key = upload("robin").id,
    next = upload("holly").id;
  const play = { key, position: 9, playing: true, rev: 0 };
  assert.throws(() => act("holly", "play", play));
  assert.throws(() => act("holly", "dj", { target: "holly" }));
  act("robin", "dj", { target: "holly" });
  const p = act("holly", "play", play).player;
  assert.throws(() => act("robin", "play", play));
  t.mock.method(Date, "now", () => p.at + 2000);
  assert.equal(act("robin").player.key, next);
  assert.equal(act("holly").player.position, 1);
  await request(person("holly"), { op: "leave", code: room.code });
  assert.equal(act("robin").dj, "robin");
  assert.throws(() => act("holly", "play", play));
});
test("existing rooms restore one playlist across database restart and expire together", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "aurora-"));
  const path = join(dir, "rooms.sqlite");
  let db = sqlite(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  initMedia(db);
  const user = { id: "robin", name: "Robin" };
  const code = "ABCD1234ABCD1234";
  const room = {
    pk: "room:" + code,
    code,
    ttl: Date.now() / 1000 + 500,
    members: [user],
  };
  db.put(room);
  const club = view(room, user.id).aurora;
  const key = save(
    db,
    user,
    {
      name: "Moon",
      type: "audio/mpeg",
      rights: true,
      duration: 12,
      aurora: club,
    },
    Buffer.from("ID3".padEnd(70)),
  ).id;
  db.close();
  db = sqlite(path);
  initMedia(db);
  collectAuroraFiles(db);
  const read = () => aurora(db, user, { club, action: "read" });
  assert.equal(read().tracks.at(-1).id, key);
  assert.equal(read().tracks.length, 6);
  db.put({ ...room, ttl: 1 });
  assert.throws(read);
  assert.throws(() => mediaTicket(db, user.id, key, club));
  db.take(club);
  collectAuroraFiles(db);
  assert.equal(
    db.sql.prepare("SELECT count(*) AS n FROM clubFiles").get().n,
    0,
  );
});
test("starter songs can be removed per room by the host", async (t) => {
  const { act, invite, upload } = await fixture(t);
  invite();
  const tracks = act("robin").tracks;
  assert.equal(tracks.length, 5);
  const key = tracks[0].id;
  assert.throws(() => act("holly", "deleteTrack", { key }));
  act("robin", "deleteTrack", { key });
  assert.equal(act("holly").tracks.length, 4);
  assert.throws(() =>
    act("robin", "play", { key, rev: 0, position: 0, playing: true }),
  );
  upload("holly");
  assert.equal(act("robin").tracks.length, 5);
});
test("existing playlists only fill available slots and keep uploads first", async (t) => {
  const { db, club, act, upload } = await fixture(t);
  const keys = Array.from({ length: 8 }, () => {
    const state = db.get(club);
    if (state)
      db.put({
        ...state,
        songs: state.songs.filter((k) => !k.startsWith("starter-")),
      });
    return upload("robin").id;
  });
  const state = db.get(club);
  delete state.starterSeeded;
  db.put(state);
  const tracks = act("robin").tracks;
  assert.deepEqual(
    tracks.slice(0, 8).map((track) => track.id),
    keys,
  );
  assert.equal(tracks.filter((track) => track.starterUrl).length, 2);
});
