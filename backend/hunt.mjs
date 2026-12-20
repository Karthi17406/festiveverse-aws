import { randomUUID } from "node:crypto";
import { daily, reach } from "./huntSites.mjs";
const DAY = 86400000;
export const levels = [
  [0, "New Explorer"],
  [100, "Village Explorer"],
  [250, "Treasure Hunter"],
  [500, "Frost Adventurer"],
  [1000, "Festive Champion"],
  [2500, "Village Legend"],
];
export function progression(xp) {
  const level = levels.filter(([min]) => xp >= min).length;
  return {
    level,
    title: levels[level - 1][1],
    next: levels[level]?.[0] ?? null,
    eligible: Math.floor(xp / 10),
  };
}
export function award(run, game, realMoney = false) {
  if (run.status !== "Completed" || run.original !== undefined) return;
  run.original = run.score;
  if (game === "racers") run.distance = run.original;
  run.bonus = realMoney
    ? 0
    : Math.min(Math.floor((run.xp ?? 0) / 10), Math.floor(run.original / 10));
  run.score = run.original + run.bonus;
}
export async function hunt(db, id, b, check, clock = Date.now) {
  const pk = "hunt:" + id;
  for (let retry = 0; retry < 10; retry++) {
    const old = await db.get(pk);
    const now = clock(),
      day = Math.floor(now / DAY),
      key = String(day);
    const row = structuredClone(
      old ?? { pk, rev: 0, xp: 0, count: 0, days: {}, walks: {} },
    );
    const found = row.days[key] ?? {};
    const result = () => ({
      xp: row.xp,
      count: row.count,
      ...progression(row.xp),
      day,
      found,
      serverTime: now,
      reset: (day + 1) * DAY,
    });
    if (b.action === "read") return result();
    let session = b.session;
    if (b.action === "start") {
      session = randomUUID();
      // Separate tabs can walk independently. Progress is always account-wide.
      row.walks = Object.fromEntries(
        Object.entries(row.walks)
          .sort((a, c) => c[1].at - a[1].at)
          .slice(0, 3),
      );
      row.walks[session] = { x: 0, z: 76, at: now, seq: 0, credit: 3 };
    } else {
      check(
        typeof session === "string" && Object.hasOwn(row.walks, session),
        "Re-enter the village to resume exploring.",
      );
      const walk = row.walks[session];
      if (b.action === "walk") {
        // A lost acknowledgement must not strand the client on an old sequence.
        if (walk.seq > 0 && b.seq === walk.seq)
          return { seq: walk.seq, x: walk.x, z: walk.z };
        check(
          Number.isFinite(b.x) &&
            Number.isFinite(b.z) &&
            Math.hypot(b.x, b.z) < 1200 &&
            b.seq === walk.seq + 1,
          "Invalid movement",
        );
        const distance = Math.hypot(b.x - walk.x, b.z - walk.z);
        const budget = Math.min(48, walk.credit + (now - walk.at) * 0.0085);
        check(distance <= budget, "Stay on the village path and try again.");
        Object.assign(walk, {
          x: b.x,
          z: b.z,
          seq: b.seq,
          at: now,
          credit: Math.min(3, budget - distance),
        });
      } else {
        check(
          b.action === "collect" && b.day === day && Number.isInteger(b.item),
          "Refresh today's hunt.",
        );
        const site = daily(day)[b.item];
        check(
          site && !Object.hasOwn(found, b.item),
          "Already discovered today.",
        );
        check(
          now - walk.at <= 5000 &&
            Math.hypot(walk.x - site.x, walk.z - site.z) <= reach,
          "Move closer to collect.",
        );
        found[b.item] = { id: day + "-" + b.item, at: now };
        row.days[key] = found;
        row.xp += 10;
        row.count++;
        row.level = progression(row.xp).level;
        // Keep dated receipts bounded under the DynamoDB item limit.
        for (const date of Object.keys(row.days))
          if (+date < day - 365) delete row.days[date];
      }
    }
    row.rev++;
    if (await db.put(row, row.rev - 1))
      return b.action === "walk"
        ? { seq: b.seq, x: b.x, z: b.z }
        : { ...result(), session };
  }
  check(false, "Please try again.");
}
