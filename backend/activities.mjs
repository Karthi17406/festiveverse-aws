import { frost } from "./frost.mjs";
import { randomInt, randomUUID } from "node:crypto";
export function activity(r, id, b, check, xp) {
  const player = r.members.find((m) => m.id === id);
  check(player, "Membership required");
  const state = (r.party ??= {
    gifts: [],
    chat: [],
    wishes: [],
    lights: [],
    players: {},
  });
  const p = (state.players[id] ??= { coins: 10, best: 0, badges: [] });
  const time = Date.now();
  function message(text) {
    state.chat.push({
      id: randomUUID(),
      sender: id,
      coat: player.coat,
      at: time,
      name: player.name,
      text,
    });
    state.chat = state.chat.slice(-30);
  }
  function text() {
    check(
      typeof b.text === "string" && b.text.trim() && b.text.length <= 140,
      "Write up to 140 characters",
    );
    return b.text.trim();
  }
  switch (b.kind) {
    case "frost":
      return frost(r, id, b, check, time, xp);
    case "hand":
      player.hand = !player.hand;
      break;
    case "react":
      check(["❤️", "👏", "😂", "🎄", "🎉", "☃️"].includes(b.item));
      player.reaction = { item: b.item, at: time };
      break;
    case "chat":
      message(text());
      break;
    case "gift": {
      const to = r.members.find((m) => m.id === b.to && m.id !== id);
      check(
        to && ["Teddy bear", "Music box", "Snow globe"].includes(b.item),
        "Choose a friend and a gift",
      );
      check(state.gifts.length < 150, "Gift bag full");
      state.gifts.push({
        id: randomUUID(),
        from: player.name,
        to: to.id,
        item: b.item,
        opened: false,
      });
      message("sent a gift to " + to.name);
      break;
    }
    case "open": {
      const gift = state.gifts.find(
        (g) => g.id === b.gift && g.to === id && !g.opened,
      );
      check(gift, "Already opened or unavailable");
      gift.opened = true;
      p.coins += 3;
      break;
    }
    case "wish":
      state.wishes.unshift({ name: player.name, text: text() });
      state.wishes.length = Math.min(20, state.wishes.length);
      if (!p.wished) {
        p.wished = true;
        p.coins += 5;
      }
      break;
    case "light":
      check(
        state.lights.length < 36 && ["⭐", "🎀", "🔔", "❄️"].includes(b.item),
        "The tree is full",
      );
      state.lights.push(b.item);
      if (!p.decorated) {
        p.decorated = true;
        p.coins += 5;
      }
      break;
    case "dance":
      check(["Twirl", "Bounce", "Sway", "Stop"].includes(b.item));
      player.dance = b.item;
      player.dancingUntil = b.item === "Stop" ? 0 : time + 30000;
      message(
        b.item === "Stop" ? "left the dance floor" : "is dancing · " + b.item,
      );
      break;
    case "daily": {
      const day = Math.floor(time / 86400000);
      check(p.day !== day, "Already claimed today");
      p.day = day;
      p.coins += 10;
      break;
    }
    case "redeem":
      check(
        ["Snow Star", "Ice Crown", "Golden Bell"].includes(b.item) &&
          !p.badges.includes(b.item) &&
          p.coins >= 10,
        "Earn more coins or choose another badge",
      );
      p.coins -= 10;
      p.badges.push(b.item);
      message("unlocked " + b.item);
      break;
    case "start":
      check(!state.round || state.round.end <= time, "A round is running");
      state.round = { end: time + 20000, scores: {}, targets: {} };
      message("started Snowflake Sprint · tap the glowing tile!");
      break;
    case "hit": {
      const game = state.round;
      check(game?.end > time, "Round finished");
      const target = game.targets[id] ?? 4;
      check(
        b.tile === target && b.score === (game.scores[id] || 0),
        "Find the glowing tile",
      );
      const score = (game.scores[id] = b.score + 1);
      game.targets[id] = (target + randomInt(1, 9)) % 9;
      p.best = Math.max(p.best, score);
      if (score % 5 === 0) p.coins += 1;
      break;
    }
    default:
      check(false);
  }
}
