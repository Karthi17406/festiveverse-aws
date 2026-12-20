import { randomInt, randomUUID } from "node:crypto";
import { Rejection } from "./rooms.mjs";

export function requireGift(value, message = "Invalid gift request.") {
  if (!value) throw new Rejection(message);
}
export const currencies = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "AED",
];
export const policies = [
  "Private",
  "Followers",
  "Celebration Room Participants",
  "Public",
];
export function cents(value) {
  const raw = String(value ?? "").trim();
  requireGift(
    /^\d{1,8}(\.\d{1,2})?$/.test(raw),
    "Use a positive price with up to two decimal places.",
  );
  const [whole, fraction = ""] = raw.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function exchange(db, room, id, b, affected) {
  const key = "santa:" + b.code;
  let event = room ? db.get(key) : null;
  if (event?.closed) event = null;
  const host = room?.members[0].id === id;
  const participants = () =>
    room.members.filter((m) => event.accepted.includes(m.id));
  if (
    ["createSanta", "joinSanta", "drawSanta", "closeSanta"].includes(b.action)
  ) {
    requireGift(room, "Join a celebration room first.");
    if (b.action === "createSanta") {
      requireGift(
        host && !event && currencies.includes(b.currency),
        "Only the host can create a new exchange.",
      );
      const budget = cents(b.budget);
      requireGift(budget > 0, "Enter a positive budget.");
      event = {
        pk: key,
        id: randomUUID(),
        budget,
        currency: b.currency,
        accepted: [],
        ttl: room.ttl,
      };
    } else {
      requireGift(event && b.event === event.id, "This exchange has ended.");
      if (b.action === "joinSanta") {
        requireGift(!event.draw && typeof b.accept === "boolean");
        event.accepted = event.accepted.filter((uid) => uid !== id);
        if (b.accept) event.accepted.push(id);
      } else if (b.action === "drawSanta") {
        requireGift(host && !event.draw);
        const ids = participants().map((m) => m.id);
        requireGift(ids.length >= 2, "At least two people must accept.");
        for (let i = ids.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        event.draw = Object.fromEntries(
          ids.map((giver, i) => [giver, ids[(i + 1) % ids.length]]),
        );
      } else {
        requireGift(host);
        event = null;
      }
    }
    db.put(event ?? { pk: key, closed: true, ttl: room.ttl });
    for (const m of room.members) affected.add(m.id);
  }
  const assigned = event?.draw?.[id];
  return {
    assigned,
    charge(to, wish, picks) {
      requireGift(
        event && event.id === b.event && assigned === to,
        "Choose your assigned recipient.",
      );
      requireGift(
        wish.currency === event.currency && wish.price,
        "Choose a priced gift in " + event.currency + ".",
      );
      const cost = cents(wish.price.replace(/^[₹$€£]\s*/, ""));
      requireGift(
        cost > 0 && cost <= remaining(picks),
        "This gift exceeds your remaining budget.",
      );
      return { event: event.id, cost };
    },
    view(picks) {
      if (!event) return null;
      return {
        id: event.id,
        currency: event.currency,
        budget: event.budget,
        remaining: remaining(picks),
        accepted: participants().map((m) => m.id),
        drawn: !!event.draw,
        assigned,
      };
    },
  };
  function remaining(picks) {
    return (
      event.budget -
      picks.filter((g) => g.event === event.id).reduce((n, g) => n + g.cost, 0)
    );
  }
}
