import test from "node:test";
import assert from "node:assert/strict";
import { hunt, progression, award, levels } from "./hunt.mjs";
import { daily } from "./huntSites.mjs";
import { sqlite } from "./storage.mjs";
import { frost } from "./frost.mjs";
import { rooms } from "./rooms.mjs";

test("verified account, movement, concurrent claims, account isolation and UTC rollover", async (t) => {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  await assert.rejects(
    rooms(db).request(null, { op: "hunt", action: "start" }),
    /Sign in/,
  );
  let now = 86400000 * 20000;
  const send = (id, action, fields = {}) =>
    hunt(db, id, { action, ...fields }, assert.ok, () => now);
  async function player(id) {
    const { session, day } = await send(id, "start");
    let x = 0,
      z = 76,
      seq = 0;
    const collect = (item) =>
      send(id, "collect", { session, day, item, xp: 9999 });
    async function walk(site) {
      const steps = Math.ceil(Math.hypot(site.x - x, site.z - z) / 40);
      for (let n = steps; n > 0; n--) {
        x += (site.x - x) / n;
        z += (site.z - z) / n;
        now += 5500;
        const packet = { session, x, z, seq: ++seq };
        const ack = await send(id, "walk", packet);
        assert.deepEqual(await send(id, "walk", packet), ack);
      }
    }
    return { collect, walk, session, day };
  }
  const a = await player("a"),
    first = daily(a.day);
  await assert.rejects(a.collect(0), /closer/);
  await assert.rejects(
    send("a", "walk", { session: a.session, seq: 1, x: 200, z: 0 }),
    /path/,
  );
  for (const site of first) {
    await a.walk(site);
    const claims = await Promise.allSettled([
      a.collect(site.id),
      a.collect(site.id),
    ]);
    assert.equal(claims.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(a.collect(site.id), /Already/);
    const data = await send("a", "read");
    assert.equal(data.xp, (site.id + 1) * 10);
    assert.equal(data.found[site.id].at, now);
  }
  const b = await player("b");
  await b.walk(first[0]);
  assert.equal((await b.collect(0)).xp, 10);
  const saved = await send("a", "start");
  assert.equal(saved.xp, 50);
  assert.equal(Object.keys(saved.found).length, 5);
  now = saved.reset;
  await assert.rejects(a.collect(0), /Refresh/);
  const next = await send("a", "read");
  assert.deepEqual(next.found, {});
  assert.equal(next.count, 5);
  assert.equal(next.xp, 50);
  const second = daily(next.day);
  assert.equal(
    new Set([...first, ...second].map((s) => [s.x, s.z].join())).size,
    10,
  );
  const again = await player("a");
  for (const s of second) {
    await again.walk(s);
    await again.collect(s.id);
  }
  assert.equal((await send("a", "read")).level, 2);
});
test("level boundaries, score caps, raw distance, stakes and idempotence", () => {
  levels.forEach(([xp, title], i) => {
    assert.equal(progression(xp).title, title);
    if (i) assert.equal(progression(xp - 1).level, i);
  });
  for (const game of ["tower", "darts", "racers", "future"]) {
    for (const [xp, score, stakes, bonus] of [
      [150, 200, false, 15],
      [2500, 29, false, 2],
      [100, 9, false, 0],
      [500, 200, true, 0],
      [0, 100, false, 0],
    ]) {
      const run = { xp, score, status: "Completed" };
      award(run, game, stakes);
      award(run, game, stakes);
      assert.equal(run.original, score);
      assert.equal(run.bonus, bonus);
      assert.equal(run.score, score + bonus);
      assert.equal(run.xp, xp);
      if (game === "racers") assert.equal(run.distance, score);
    }
  }
});
test("official scores use launch XP through tie-breaks and update room bests", () => {
  const room = { members: [{ id: "a" }, { id: "b" }], party: { players: {} } };
  const xp = new Map([
    ["a", 50],
    ["b", 0],
  ]);
  function send(id, action, now, fields = {}) {
    const t = room.party.frost?.event;
    frost(
      room,
      id,
      { action, game: "darts", event: t?.id, round: t?.round, ...fields },
      assert.ok,
      now,
      xp,
    );
  }
  send("a", "invite", 1000, { challenge: "Truth or Dare" });
  const t = room.party.frost.event;
  for (const start of [1000, 10000]) {
    for (const id of ["a", "b"])
      send(id, "vote", start, { yes: true, choice: "Truth" });
    send("a", "launch", start);
    xp.set("b", 500);
    for (const id of ["a", "b"]) {
      const run = t.runs[id];
      if (start === 10000)
        send(id, "move", start + 4200, { run: run.id, step: 0, elapsed: 1200 });
      send(id, "finish", start + 4300, { run: run.id, step: run.steps });
    }
    if (start === 1000) send("a", "tiebreak", 6000);
  }
  assert.deepEqual(t.winners, ["a"]);
  assert.equal(room.party.frost.darts.a.best, 105);
  assert.equal(room.party.frost.darts.b.best, 100);
});
