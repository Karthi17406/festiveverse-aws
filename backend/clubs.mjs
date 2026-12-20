import { guest, players, liveParty, playGame } from "./parties.mjs";
import { personal, playlist, music, detach } from "./clubMedia.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { Rejection } from "./rooms.mjs";
export function ensure(ok, msg = "Club access denied") {
  if (!ok) throw new Rejection(msg);
}
export const themes = [
  "Neon Nightclub",
  "Christmas Party",
  "Beach Party",
  "Birthday Party",
  "Rooftop Party",
  "Cozy Friends Lounge",
];
export function clean(s, n = 80) {
  ensure(typeof s === "string" && s.length <= n, "Invalid text length");
  return s.trim();
}
export function photo(s) {
  ensure(
    !s ||
      (typeof s === "string" &&
        s.length <= 32000 &&
        /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(s)),
    "Invalid image",
  );
  return s || "";
}
export function log(c, text) {
  c.feed = [{ text, at: Date.now() }, ...c.feed].slice(0, 80);
}
function invite(b) {
  const days = Number(b.days || 0),
    limit = Number(b.limit || 0);
  ensure(
    [0, 1, 7].includes(days) &&
      Number.isInteger(limit) &&
      limit >= 0 &&
      limit <= 10000,
    "Invalid invitation limits",
  );
  return {
    token: randomBytes(32).toString("hex"),
    approval: !!b.approval,
    until: days ? Date.now() + days * 86400000 : 0,
    limit,
    uses: 0,
  };
}
const good = (i) =>
  i?.token &&
  (!i.until || Date.now() < i.until) &&
  (!i.limit || i.uses < i.limit);
function card(c) {
  const { id, name, description, cover, theme, owner, members } = c;
  return { id, name, description, cover, theme, owner, members };
}
export function clubs(db, user, b) {
  return db.transaction(() => {
    const { id } = user,
      op = b.action,
      now = Date.now();
    const me = {
      id,
      name: user.username || user.name,
      coat: user.coat || user.avatar || "Honey",
    };
    const index = (uid) =>
      db.get("clubs:" + uid) || { pk: "clubs:" + uid, ids: [], inbox: [] };
    const result = personal(db, id, b);
    if (result) return result;
    const mine = index(id);
    const get = (k) => db.get("club:" + k);
    const add = (c, u) => {
      const list = index(u.id);
      ensure(
        list.ids.length < 50 && c.members.length < 50,
        "Club capacity reached",
      );
      list.ids.push(c.id);
      list.inbox = list.inbox.filter((t) => t !== c.invite.token);
      db.put(list);
      c.members.push(u);
      log(c, u.name + " joined");
    };
    if (op === "inbox")
      return {
        inbox: mine.inbox.filter((token) => {
          const c = get(db.get("invite:" + token)?.key);
          return (
            c &&
            good(c.invite) &&
            !c.blocked.includes(id) &&
            !mine.ids.includes(c.id)
          );
        }),
      };
    if (op === "list")
      return {
        clubs: mine.ids.map(get).filter(Boolean).map(card),
        inbox: mine.inbox,
      };
    if (op === "create") {
      const key = randomUUID(),
        name = clean(b.name, 48);
      ensure(name && themes.includes(b.theme), "Choose a name and theme");
      const c = {
        pk: "club:" + key,
        id: key,
        name,
        description: clean(b.description || "", 240),
        cover: photo(b.cover),
        theme: b.theme,
        owner: id,
        members: [],
        pending: [],
        blocked: [],
        feed: [],
        invite: invite(b),
      };
      add(c, me);
      db.put(c);
      db.put({ pk: "invite:" + c.invite.token, key });
      return { id: key };
    }
    if (["preview", "join"].includes(op)) {
      const c = get(db.get("invite:" + clean(b.token, 64))?.key);
      ensure(
        c &&
          good(c.invite) &&
          c.invite.token === b.token &&
          !c.blocked.includes(id),
        "Invitation expired, revoked or unavailable",
      );
      if (op === "preview") return { ...card(c), approval: c.invite.approval };
      if (!mine.ids.includes(c.id)) {
        if (c.invite.approval) {
          if (!c.pending.some((u) => u.id === id)) {
            ensure(c.pending.length < 100);
            c.pending.push(me);
          }
          db.put(c);
          return { pending: true };
        }
        add(c, me);
        c.invite.uses++;
        db.put(c);
      }
      return { id: c.id };
    }
    const c = get(clean(b.club, 36));
    const permanent =
      c && mine.ids.includes(c.id) && c.members.some((u) => u.id === id);
    ensure(c && (permanent || guest(db, c, id)));
    if (op === "game") {
      playGame(db, c, id, b);
      db.put(c);
      return {};
    }
    if (!permanent && op !== "connect") {
      ensure(op === "read");
      return {
        id: c.id,
        name: c.name,
        owner: c.owner,
        theme: c.theme,
        lights: c.lights,
        season: c.season,
        reactive: c.reactive,
        furniture: c.furniture,
        partyUntil: c.partyUntil,
        event: { end: c.event.end, round: c.event.game?.round },
        temporary: true,
        invite: { token: "" },
        pending: [],
        feed: [],
        members: players(db, c),
        tracks: playlist(db, c),
        player: c.player,
        queue: c.queue,
        dj: c.dj,
        now,
      };
    }
    if (op === "connect") return {};
    const owner = c.owner === id;
    if (op === "read")
      return {
        ...c,
        event: liveParty(c)
          ? { end: c.event.end, round: c.event.game?.round }
          : undefined,
        members: players(db, c),
        tracks: playlist(db, c),
        blocked: undefined,
        pending: owner ? c.pending : [],
        now,
      };
    if (
      ["rotate", "revoke", "approve", "reject", "remove", "delete"].includes(op)
    )
      ensure(owner);
    if (op === "rotate" || op === "revoke") {
      db.sql
        .prepare(
          "UPDATE invitations SET status='revoked' WHERE room=? AND status IN ('pending','requested')",
        )
        .run(c.id);
      db.take("invite:" + c.invite.token);
      c.pending = [];
      c.invite = invite(b);
      if (op === "rotate")
        db.put({ pk: "invite:" + c.invite.token, key: c.id });
      else c.invite.token = "";
    } else if (op === "approve" || op === "reject") {
      const u = c.pending.find((u) => u.id === b.target);
      ensure(u);
      if (op === "approve") {
        ensure(good(c.invite), "Invite expired or full");
        add(c, u);
        c.invite.uses++;
      }
      c.pending = c.pending.filter((m) => m !== u);
    } else if (["leave", "remove", "delete"].includes(op)) {
      const target = op === "leave" ? id : b.target;
      ensure(
        op === "delete" ||
          (target !== c.owner && c.members.some((u) => u.id === target)),
        "Transfer ownership before leaving",
      );
      for (const u of c.members.filter(
        (u) => op === "delete" || u.id === target,
      )) {
        db.sql
          .prepare(
            "UPDATE invitations SET status='revoked' WHERE room=? AND (recipient=? OR (sender=? AND status IN ('pending','requested')))",
          )
          .run(c.id, u.id, u.id);
        if (c.dj === u.id) c.dj = null;
        for (const track of playlist(db, c))
          if (track.owner === u.id) detach(c, track.id);
        const list = index(u.id);
        list.ids = list.ids.filter((k) => k !== c.id);
        db.put(list);
        c.members = c.members.filter((m) => m.id !== u.id);
        log(c, u.name + " left");
        if (op === "remove") c.blocked.push(u.id);
      }

      if (op === "delete") {
        db.sql.prepare("DELETE FROM clubFiles WHERE room=?").run(c.id);
        db.take(c.pk);
        db.sql
          .prepare(
            "UPDATE invitations SET status='revoked' WHERE room=? AND status IN ('pending','requested')",
          )
          .run(c.id);
        db.take("invite:" + c.invite.token);
        return {};
      }
    } else if (op === "transfer") {
      ensure(owner && c.members.some((u) => u.id === b.target));
      c.owner = b.target;
    } else if (op === "style") {
      ensure(
        themes.includes(b.theme) &&
          [b.lights, b.furniture].every(
            (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
          ),
      );
      Object.assign(c, {
        theme: b.theme,
        lights: b.lights,
        furniture: b.furniture,
        season: !!b.season,
        reactive: !!b.reactive,
      });
      log(c, me.name + " updated the club");
    } else if (op === "celebrate") {
      c.partyUntil = now + 30000;
      log(c, me.name + " · " + (clean(b.text, 100) || "Celebrate!"));
    } else if (op === "chat") {
      const text = clean(b.text, 500);
      ensure(text);
      log(c, me.name + " · " + text);
    } else if (op === "react") {
      const m = c.wall?.find((m) => m.id === b.key);
      ensure(m && ["❤️", "🎉", "😂"].includes(b.emoji));
      (m.reactions ??= {})[id] = b.emoji;
    } else if (!music(db, c, me, b)) throw new Rejection("Unknown club action");
    db.put(c);
    return {};
  });
}
