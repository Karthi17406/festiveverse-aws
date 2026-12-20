import { award } from "./hunt.mjs";
import { randomUUID } from "node:crypto";
import {
  arrowHeight,
  offset,
  points,
  gate,
  gateTime,
} from "./frostPhysics.mjs";

const rules = {
  racers: { delay: 250, apply: race },
  tower: { delay: 100, apply: dropBlock },
  darts: { delay: 400, apply: throwDart },
};
const games = Object.keys(rules);

function race(a, b, now, check) {
  check(b.lane === 1 || b.lane === -1, "Choose a lane");
  if (
    now - a.at > gateTime(a.steps) + 350 ||
    b.lane !== gate(a.seed, a.steps)
  ) {
    a.reason =
      now - a.at > gateTime(a.steps) + 350 ? "Gate missed" : "Collision";
    a.status = "Completed";
    return;
  }
  a.lane = b.lane;
  a.score += 25;
}
function attempt(at, seed = 0, xp = 0) {
  return {
    id: randomUUID(),
    seed,
    started: at,
    pauseMs: 0,
    xp,
    at,
    score: 0,
    steps: 0,
    status: "Playing",
    blocks: [{ x: 0, z: 0, w: 4, d: 4 }],
    hits: [],
  };
}
function move(a, b, now, check, game) {
  check(
    a && a.id === b.run && a.steps === b.step && a.status === "Playing",
    "Attempt changed. Please retry.",
  );
  if (b.action === "finish") {
    if (game === "racers" && !a.paused && now - a.at >= gateTime(a.steps))
      a.reason = "Gate missed";
    delete a.paused;
    a.status = "Completed";
    return;
  }
  if (b.action === "resume") {
    check(a.paused);
    a.pauseMs = (a.pauseMs ?? 0) + now - a.paused;
    a.at += now - a.paused;
    delete a.paused;
    return;
  }
  check(!a.paused && now >= a.at, "Wait for the round");
  if (b.action === "pause") {
    a.paused = now;
    return;
  }
  const rule = rules[game];
  check(
    b.action === "move" && now - a.at >= rule.delay,
    "Wait for the next move",
  );
  rule.apply(a, b, now, check);
  a.steps++;
  a.at = now;
}
function throwDart(a, b, now, check) {
  check(
    Number.isFinite(b.elapsed) &&
      b.elapsed >= 400 &&
      b.elapsed <= now - a.at + 350,
    "Timing changed. Try again.",
  );
  // Late packets use the server clock outside the latency allowance.
  const y = arrowHeight(now - a.at - b.elapsed > 350 ? now - a.at : b.elapsed);
  a.hits.push([0, y]);
  a.score += points(0, y);
  if (a.hits.length === 5) a.status = "Completed";
}
function dropBlock(a, b, now, check) {
  check(
    Number.isFinite(b.elapsed) &&
      b.elapsed >= 0 &&
      Math.abs(b.elapsed - (now - a.at)) <= 350,
    "Timing changed. Try again.",
  );
  const axis = a.score % 2 ? "z" : "x",
    size = axis === "x" ? "w" : "d";
  const top = a.blocks.at(-1);
  let delta = offset(a.score, b.elapsed);
  if (Math.abs(delta) < 0.11) delta = 0;
  const cut = Math.min(top[size], Math.abs(delta));
  const piece = {
    ...top,
    [size]: cut,
    [axis]: top[axis] + delta + (Math.sign(delta) * (top[size] - cut)) / 2,
  };
  a.cut = piece;
  a.perfect = !cut;
  if (cut === top[size]) a.status = "Completed";
  else {
    a.blocks.push({
      ...top,
      [size]: top[size] - cut,
      [axis]: top[axis] + delta / 2,
    });
    if (a.blocks.length > 12) a.blocks.shift();
    a.score++;
  }
}
export function frost(room, id, b, check, now = Date.now(), xp = new Map()) {
  const party = room.party;
  const f = (party.frost ??= {});
  for (const key of games) f[key] ??= {};
  const t = f.event;
  const host = id === room.members[0].id;
  const game = b.game;

  check(
    room.members.some((m) => m.id === id),
    "Membership required",
  );
  function settle() {
    if (!t || t.done) return;
    if (!t.start) {
      if (now >= t.until) t.done = true;
      return;
    }
    const runs = Object.entries(t.runs);
    for (const [key, a] of runs) {
      if (
        a.status === "Playing" &&
        (now >= t.until ||
          !room.members.some((m) => m.id === key) ||
          (t.game === "racers" && now > a.at + gateTime(a.steps) + 350))
      )
        a.status = "Completed";
      award(a, t.game, t.realMoney === true);
    }
    if (runs.some(([, a]) => a.status === "Playing")) return;
    t.done = true;
    const high = Math.max(...runs.map(([, a]) => a.score));
    t.winners = runs.filter(([, a]) => a.score === high).map(([k]) => k);
    for (const [k, a] of runs) {
      const row = (f[t.game][k] ??= { best: 0 });
      row.best = Math.max(row.best, a.score);
    }
    if (t.winners.length === 1 && t.challenge === "Friendly Stakes") {
      const winner = party.players[t.winners[0]];
      if (winner) winner.coins += t.amount;
    }
  }
  settle();
  if (b.action === "tick") {
    check(t && b.event === t.id);
    return;
  }
  if (b.action === "invite") {
    check(
      host &&
        games.includes(game) &&
        (!t || t.done) &&
        ["Friendly Stakes", "Truth or Dare"].includes(b.challenge),
      "Invalid challenge",
    );
    const stakes = b.challenge === "Friendly Stakes";
    if (stakes)
      check(
        Number.isInteger(b.amount) && b.amount >= 1 && b.amount <= 100,
        "Enter 1–100 virtual coins",
      );
    f.event = {
      id: randomUUID(),
      game,
      challenge: b.challenge,
      amount: stakes ? b.amount : 0,
      round: 1,
      until: now + 120000,
      votes: {},
      choices: {},
      runs: {},
      prior: {},
      prompts: {},
      responses: {},
    };
    return;
  }
  if (b.event) {
    check(
      t && t.id === b.event && (b.round ?? 1) === t.round,
      "This invitation has ended",
    );
    if (b.action === "tiebreak") {
      check(
        host &&
          t.done &&
          t.winners?.length > 1 &&
          t.winners.every((k) => room.members.some((m) => m.id === k)),
        "Tied players must be present",
      );
      for (const [k, a] of Object.entries(t.runs)) {
        t.prior[k] = {
          xp: a.xp ?? 0,
          score: a.score,
          original: a.original ?? a.score,
          bonus: a.bonus ?? 0,
          round: t.round,
        };
      }
      t.round++;
      t.eligible = t.winners;
      t.runs = {};
      t.votes = {};
      delete t.winners;
      delete t.start;
      delete t.done;
      t.until = now + 120000;
      return;
    }
    if (["prompt", "skip", "complete"].includes(b.action)) {
      check(
        t.done && t.winners?.length === 1 && t.challenge === "Truth or Dare",
      );
      const recipient = b.action === "prompt" ? b.target : id;
      check(
        typeof recipient === "string" &&
          room.members.some((m) => m.id === recipient) &&
          (t.runs[recipient] ||
            (t.prior[recipient] && !t.eligible?.includes(recipient))) &&
          recipient !== t.winners[0] &&
          !t.responses[recipient],
      );
      if (b.action === "prompt") {
        check(
          id === t.winners[0] &&
            !t.prompts[recipient] &&
            typeof b.text === "string" &&
            b.text.trim() &&
            b.text.length <= 100,
          "Enter a friendly prompt",
        );
        t.prompts[recipient] = b.text.trim();
      } else {
        check(b.action === "skip" || t.prompts[id]);
        t.responses[id] = b.action === "skip" ? "Skipped" : "Completed";
      }
      return;
    }
    check(!t.done, "Round over");
    if (!t.start) {
      if (b.action === "vote") {
        check(
          typeof b.yes === "boolean" &&
            (!t.eligible || t.eligible.includes(id)),
        );
        if (b.yes && t.challenge === "Truth or Dare") {
          check(["Truth", "Dare"].includes(b.choice), "Choose Truth or Dare");
          t.choices[id] = b.choice;
        }
        t.votes[id] = b.yes;
        return;
      }
      check(host && b.action === "launch");
      const ready = room.members.filter((m) => t.votes[m.id] === true);
      check(ready.length >= 2, "At least two players must agree");
      t.start = now + 3000;
      t.until = t.start + 90000;
      const seed = Math.floor(Math.random() * 100000);
      for (const m of ready) {
        const snapshot = t.prior[m.id]?.xp ?? xp.get(m.id);
        t.runs[m.id] = attempt(t.start, seed, snapshot);
        delete t.prior[m.id];
      }
      return;
    }
    check(now >= t.start && ["finish", "move"].includes(b.action));
    move(t.runs[id], b, now, check, t.game);
    settle();
    return;
  }
  check(games.includes(game));
  const row = (f[game][id] ??= { best: 0 });
  if (b.action === "play") {
    row.run = attempt(now, Math.floor(Math.random() * 100000), xp.get(id));
    return;
  }
  move(row.run, b, now, check, game);
  award(row.run, game);
  row.best = Math.max(row.best, row.run.score);
}
