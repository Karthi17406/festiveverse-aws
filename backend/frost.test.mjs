import test from "node:test";
import assert from "node:assert/strict";
import { frost } from "./frost.mjs";
import { points, gate } from "./frostPhysics.mjs";
function setup() {
  const room = {
    members: ["a", "b", "c", "d", "e"].map((id) => ({ id })),
    party: { players: { a: { coins: 10 }, b: { coins: 10 } } },
  };
  const send = (id, action, fields = {}, now = 1000) =>
    frost(
      room,
      id,
      {
        game: "darts",
        event: room.party.frost?.event?.id,
        round: room.party.frost?.event?.round,
        action,
        ...fields,
      },
      assert.ok,
      now,
    );
  return { room, send };
}
test("tower alternates axes, pauses, slices and misses", () => {
  const { room, send } = setup();
  const play = (action, time, fields = {}) =>
    send("a", action, { game: "tower", ...fields }, time);
  play("play", 1000);
  const a = room.party.frost.tower.a;
  const hit = (now, elapsed) =>
    play("move", now, { run: a.run.id, step: a.run.steps, elapsed });
  hit(2050, 1050);
  assert.equal(a.run.perfect, true);
  hit(2850, 800);
  assert.equal(a.run.blocks.at(-1).w, 4);
  assert(a.run.blocks.at(-1).d < 4);
  play("pause", 3000, { run: a.run.id, step: 2 });
  assert.throws(() => hit(3100, 250));
  play("resume", 4000, { run: a.run.id, step: 2 });
  hit(4010, 160);
  assert.equal(a.run.status, "Completed");
  assert.equal(a.best, 2);
});
test("dart boundaries, replay prevention and five-dart cap", () => {
  assert.deepEqual(
    [0.1, 0.35, 0.65, 1, 1.01].map((x) => points(x, 0)),
    [100, 75, 50, 25, 0],
  );
  const { room, send } = setup();
  send("a", "play");
  const row = room.party.frost.darts.a;
  const hit = (step) =>
    send(
      "a",
      "move",
      { run: row.run.id, step, elapsed: 1200, x: 4, y: 4, score: 9000 },
      2200 + step * 1200,
    );
  for (let i = 0; i < 5; i++) {
    hit(i);
    assert.throws(() => hit(i));
  }
  assert.throws(() => hit(5));
  assert.equal(row.best, 500);
});
test("consent, host permissions, countdown, disconnect timeout and tie-breaker consent", () => {
  const { room, send } = setup();
  const fields = { challenge: "Friendly Stakes", amount: 5 };
  assert.throws(() => send("b", "invite", fields));
  send("a", "invite", fields);
  for (const id of ["a", "b", "c", "d"]) send(id, "vote", { yes: id !== "d" });
  assert.throws(() => send("b", "launch"));
  send("a", "launch");
  const t = room.party.frost.event;
  assert.deepEqual(Object.keys(t.runs), ["a", "b", "c"]);
  for (const id of ["a", "b"]) {
    const run = t.runs[id].id;
    const move = { run, step: 0, elapsed: 500 };
    assert.throws(() => send(id, "move", move, 3500));
    send(id, "move", move, 4500);
    send(id, "finish", { run, step: 1 }, 4700);
  }
  send("a", "tick", {}, t.until);
  assert.deepEqual(t.winners, ["a", "b"]);
  send("b", "tick", {}, t.until + 1);
  assert.equal(room.party.players.b.coins, 10);
  assert.throws(() => send("b", "tiebreak", {}, t.until + 2));
  send("a", "tiebreak", {}, t.until + 2);
  assert.equal(t.round, 2);
  assert.equal(t.prior.c.score, 0);
  assert.throws(() => send("c", "vote", { yes: true }));
  for (const id of ["a", "b"]) send(id, "vote", { yes: true });
  send("a", "launch");
  assert.equal(t.runs.a.score, 0);
  send("a", "move", { run: t.runs.a.id, step: 0, elapsed: 1200 }, 5200);
  send("a", "tick", {}, t.until);
  send("b", "tick", {}, t.until + 1);
  assert.deepEqual(t.winners, ["a"]);
  assert.equal(room.party.players.a.coins, 15);
  assert.equal(room.party.players.b.coins, 10);
});

test("only the winner can issue a single prompt and recipients can skip", () => {
  const { room, send } = setup();
  send("a", "invite", { challenge: "Truth or Dare" });
  for (const id of ["a", "b"]) send(id, "vote", { yes: true, choice: "Dare" });
  send("a", "launch");
  const t = room.party.frost.event;
  send("a", "move", { run: t.runs.a.id, step: 0, elapsed: 500 }, 4500);
  for (const id of ["a", "b"])
    send(id, "finish", { run: t.runs[id].id, step: t.runs[id].steps }, 5000);
  assert.deepEqual(t.winners, ["a"]);
  const prompt = { target: "b", text: "Sing a winter song" };
  assert.throws(() => send("b", "prompt", prompt, 5100));
  send("a", "prompt", prompt, 5200);
  assert.throws(() => send("a", "prompt", prompt, 5300));
  send("b", "skip", {}, 5400);
  assert.equal(t.responses.b, "Skipped");
  assert.throws(() => send("b", "complete", {}, 5450));
  assert.throws(() =>
    send("a", "move", { run: t.runs.a.id, step: 1, x: 0, y: 0 }, 5500),
  );
});
test("arrow height determines hits regardless of pointer position", () => {
  const { room, send } = setup();
  send("a", "play");
  const a = room.party.frost.darts.a.run;
  const fire = (elapsed, at) =>
    send("a", "move", { run: a.id, step: a.steps, elapsed, x: 0, y: 0 }, at);
  assert.throws(() => fire(1200, 1500));
  fire(2400, 3400);
  assert.equal(a.score, 0);
  fire(3600, 7000);
  assert.equal(a.score, 100);
  fire(950, 7950);
  assert.equal(a.score, 175);
});

test("five users, isolated practice, locked terms, distance, replay and fresh sessions", () => {
  const { room, send } = setup();
  const terms = { challenge: "Friendly Stakes", game: "racers", amount: 17 };
  for (const amount of [-1, 0, 101, 3.5, "5"])
    assert.throws(() => send("a", "invite", { ...terms, amount }));
  send("a", "invite", terms);
  const t = room.party.frost.event;
  for (const id of ["a", "b", "c", "d", "e"])
    send(id, "vote", { yes: id !== "e" });
  send("a", "launch", { amount: 100 });
  assert.equal(t.amount, 17);
  assert.throws(() => send("e", "vote", { yes: true }));
  assert.throws(() => send("a", "invite", terms));
  send("b", "play", { game: "racers", event: null }, 4100);
  const a = t.runs.a;
  const move = { run: a.id, step: 0, lane: gate(a.seed, 0), score: 9000 };
  assert.throws(() => send("e", "move", move, 4500));
  assert.throws(() => send("b", "move", move, 4500));
  send("a", "move", move, 4500);
  assert.equal(a.score, 25);
  assert.throws(() => send("a", "move", move, 4700));
  send("a", "move", { ...move, step: 1, lane: -gate(a.seed, 1) }, 5000);
  assert.equal(a.score, 25);
  assert.equal(t.runs.b.score, 0);
  send("c", "tick", {}, 8000);
  assert.deepEqual(t.winners, ["a"]);
  assert.equal(room.party.players.a.coins, 27);
  send("a", "invite", terms, 9000);
  assert.notEqual(room.party.frost.event.id, t.id);
  assert.deepEqual(room.party.frost.event.runs, {});
  assert.throws(() => send("a", "vote", { event: t.id, yes: true }, 9100));
});

test("Truth or Dare requires a choice and only recipients can resolve assigned prompts", () => {
  const { room, send } = setup();
  send("a", "invite", { challenge: "Truth or Dare" });
  assert.throws(() => send("a", "vote", { yes: true }));
  for (const id of ["a", "b", "c"])
    send(id, "vote", { yes: true, choice: id === "b" ? "Dare" : "Truth" });
  send("a", "launch");
  const t = room.party.frost.event;
  send("a", "move", { run: t.runs.a.id, step: 0, elapsed: 1200 }, 5200);
  send("c", "tick", {}, t.until);
  const prompt = { target: "b", text: "Sing" };
  assert.throws(() => send("a", "prompt", { ...prompt, target: "d" }, t.until));
  send("a", "prompt", prompt, t.until);
  assert.throws(() => send("c", "complete", { target: "b" }, t.until));
  send("b", "complete", {}, t.until);
  assert.equal(t.responses.b, "Completed");
  send("c", "skip", {}, t.until);
  assert.throws(() => send("a", "prompt", { ...prompt, target: "c" }, t.until));
});

test("Stack competition ignores practice bests, prevents replay and resets on rematch", () => {
  const { room, send } = setup();
  const game = "tower";
  send("b", "play", { game });
  const practice = room.party.frost.tower.b.run;
  for (let i = 0; i < 2; i++)
    send(
      "b",
      "move",
      { game, run: practice.id, step: i, elapsed: 1050 },
      2050 + i * 1050,
    );
  assert.equal(practice.score, 2);
  const invite = { game, challenge: "Friendly Stakes", amount: 7 };
  send("a", "invite", invite, 4000);
  const t = room.party.frost.event;
  for (const id of ["a", "b", "c", "d", "e"])
    send(id, "vote", { yes: id !== "e" }, 4100);
  send("a", "launch", {}, 4200);
  assert.equal(t.runs.b.score, 0);
  const input = { run: t.runs.a.id, step: 0, elapsed: 1050 };
  assert.throws(() => send("a", "pause", input, 8250));
  assert.throws(() => send("a", "move", { ...input, round: 2 }, 8250));
  send("a", "move", input, 8250);
  assert.throws(() => send("a", "move", input, 8250));
  for (const id of ["a", "b", "c", "d"])
    send(id, "finish", { run: t.runs[id].id, step: t.runs[id].steps }, 9000);
  assert.deepEqual(t.winners, ["a"]);
  assert.equal(t.runs.a.score, 1);
  assert.equal(room.party.frost.tower.b.best, 2);
  assert.equal(room.party.players.a.coins, 17);
  send("a", "invite", invite, 9100);
  assert.deepEqual(room.party.frost.event.votes, {});
  assert.deepEqual(room.party.frost.event.runs, {});
});
