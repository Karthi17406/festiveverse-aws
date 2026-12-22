import { track, streams, liveCommand, liveView } from "./live.mjs";
import { hunt, progression } from "./hunt.mjs";
import { ROOM_CAPACITY } from "./capacity.mjs";
import { activity } from "./activities.mjs";
import { randomBytes } from "node:crypto";
// API Gateway's Cognito authorizer passes exp as a date string; tokens verified elsewhere pass seconds.
const expiry = (exp) =>
  typeof exp === "number" || /^\s*[\d.]+\s*$/.test(String(exp))
    ? Number(exp)
    : Date.parse(exp) / 1000 || 0;

export class Rejection extends Error {}
function requireValue(ok, message = "Invalid request") {
  if (!ok) throw new Rejection(message);
}
const now = () => Math.floor(Date.now() / 1000);
const online = (m) => m.until > now() && m.seen > now() - 45;
export const view = (r, viewer) => ({
  locked: !!r.locked,
  pending:
    viewer === r.members[0]?.id
      ? (r.pending || []).filter((p) => p.until > now())
      : [],
  revision: r.rev,
  serverTime: Date.now(),
  invitation: r.invitation || null,
  ...liveView(r, viewer),
  name: r.name,
  code: r.code,
  aurora: "aurora:" + r.code,
  host: r.members[0]?.id,
  members: r.members.map(({ id, name, coat, ...presence }) => ({
    id,
    name,
    coat,
    level: presence.level || 1,
    online: online(presence),
    hand: !!presence.hand,
    reaction: presence.reaction || null,
    dance: presence.dance || "",
    dancingUntil: presence.dancingUntil || 0,
  })),
});
export function rooms(db, send) {
  async function edit(code, change) {
    requireValue(typeof code === "string" && /^[A-F0-9]{16}$/.test(code));
    for (let i = 0; i < ROOM_CAPACITY; i++) {
      const r = await db.get("room:" + code);
      requireValue(r && r.ttl > now() && r.members.length, "Room unavailable");
      const rev = r.rev;
      await change(r);
      r.rev++;
      if (await db.put(r, rev)) return r;
    }
    throw new Rejection("Room busy. Please retry.");
  }
  function broadcast(r, data, except) {
    return Promise.all(
      r.members
        .filter((m) => online(m) && m.socket !== except)
        .map((m) => send(m.socket, data.room ? { room: view(r, m.id) } : data)),
    );
  }
  async function issue(deadline, room) {
    const invitation = {
      code: randomBytes(12).toString("hex").toUpperCase(),
      token: randomBytes(24).toString("hex").toUpperCase(),
      until: Math.min(deadline, now() + 3600),
    };
    for (const value of [invitation.code, invitation.token])
      requireValue(
        await db.put({ pk: "invite:" + value, room, ttl: invitation.until }, 0),
      );
    return invitation;
  }
  async function request(claims, b) {
    // Normalize exp to seconds so later arithmetic (ticket ttl, seat until) never sees a date string.
    const user = claims && { ...claims, exp: expiry(claims.exp) };
    requireValue(
      user?.sub &&
        user.exp > now() &&
        user.token_use === "id" &&
        String(user.email_verified) === "true",
      "Sign in with a verified email",
    );
    const id = user.sub,
      name = String(user.name || "Explorer")
        .trim()
        .slice(0, 28);
    const { op, coat } = b;
    let code = b.code;
    if (op === "hunt") return hunt(db, id, b, requireValue);
    if (op === "profile") {
      requireValue(
        ["Evergreen", "Cranberry", "Blueberry", "Honey"].includes(coat),
      );
      await db.put({ pk: "player:" + id, name, coat });
      return { coat };
    }
    // Keep photos out of room snapshots and WebSocket score broadcasts.
    if (op === "arenaProfile") {
      requireValue(typeof code === "string" && /^[A-F0-9]{16}$/.test(code));
      const r = await db.get("room:" + code);
      requireValue(r?.ttl > now() && r.members.some((m) => m.id === id));
      const target = r.members.find((m) => m.id === b.target);
      requireValue(target);
      return (
        db.sql
          ?.prepare("SELECT username,picture FROM members WHERE id=?")
          .get(target.id) || {
          username: target.username || target.name,
          picture: target.picture || "",
        }
      );
    }
    const presented = code;
    if (["join", "ask", "check", "cancel"].includes(op)) {
      requireValue(
        typeof code === "string" &&
          /^(?:[A-F0-9]{24}|[A-F0-9]{48})$/.test(code),
        "Invalid invitation",
      );
      const alias = await db.get("invite:" + code);
      requireValue(alias?.ttl > now(), "Invalid or expired invitation");
      code = alias.room;
    }
    const member = {
      id,
      name,
      coat,
      joined: now(),
      username: String(user.preferred_username || name).slice(0, 48),
      picture:
        typeof user.picture === "string" && user.picture.startsWith("https://")
          ? user.picture.slice(0, 512)
          : "",
    };
    if (["join", "ask", "check", "cancel"].includes(op)) {
      const validate = (r) => {
        requireValue(r?.ttl > now() && r.members.length, "Room unavailable");
        requireValue(
          r.invitation?.until > now() &&
            [r.invitation.code, r.invitation.token].includes(presented),
          "Invitation revoked",
        );
      };
      let r = await db.get("room:" + code);
      validate(r);
      if (r.members.some((m) => m.id === id)) {
        if (
          op === "join" &&
          ["Evergreen", "Cranberry", "Blueberry", "Honey"].includes(coat)
        ) {
          r = await edit(code, (row) => {
            validate(row);
            const m = row.members.find((m) => m.id === id);
            requireValue(m);
            m.coat = coat;
          });
        }
        return view(r, id);
      }
      const preview = () => ({
        waiting: true,
        asked: r.pending?.some((p) => p.id === id && p.until > now()) || false,
        hostName: r.members[0].name,
        name: r.name,
        code: presented,
        host: "",
        members: [],
        revision: r.rev,
        serverTime: Date.now(),
      });
      if (op === "ask" || op === "cancel") {
        r = await edit(code, (row) => {
          validate(row);
          row.pending = (row.pending || []).filter(
            (p) => p.id !== id && p.until > now(),
          );
          if (op === "cancel") return;
          requireValue(!row.locked, "Room locked");
          requireValue(!row.blocked?.includes(id), "Access denied");
          requireValue(
            ["Evergreen", "Cranberry", "Blueberry", "Honey"].includes(coat),
          );
          requireValue(
            row.members.length < ROOM_CAPACITY &&
              row.pending.length < ROOM_CAPACITY - 1,
            "Room full",
          );
          row.pending.push({
            ...member,
            until: Math.min(now() + 300, row.invitation.until),
          });
        });
        const host = r.members[0];
        if (online(host)) await send(host.socket, { room: view(r, host.id) });
      }
      requireValue(!r.blocked?.includes(id), "Access denied");
      requireValue(!r.locked, "Room locked");
      if (op === "check")
        requireValue(preview().asked, "Request declined or expired");
      return preview();
    }
    if (op === "create") {
      requireValue(
        ["Evergreen", "Cranberry", "Blueberry", "Honey"].includes(coat),
      );
      let room;
      requireValue(
        typeof b.name === "string" &&
          b.name.trim().length > 0 &&
          b.name.length <= 48,
        "Enter a room name",
      );
      const key = randomBytes(8).toString("hex").toUpperCase();
      room = {
        pk: "room:" + key,
        invitation: await issue(now() + 86400, key),
        code: key,
        name: b.name.trim(),
        members: [member],
        rev: 1,
        ttl: now() + 86400,
      };
      requireValue(await db.put(room, 0), "Try again");
      await db.put({ pk: "player:" + id, name, coat });
      return view(room, id);
    }
    requireValue(typeof code === "string" && /^[A-F0-9]{16}$/.test(code));
    if (["admit", "reject", "remove", "lock", "unlock"].includes(op)) {
      let socket;
      const room = await edit(code, (r) => {
        requireValue(r.members[0].id === id, "Host access required");
        if (op === "lock" || op === "unlock") {
          r.locked = op === "lock";
          if (r.locked) r.pending = [];
          return;
        }
        requireValue(typeof b.target === "string" && b.target !== id);
        if (op === "remove") {
          const m = r.members.find((m) => m.id === b.target);
          requireValue(m);
          socket = m.socket;
          r.members = r.members.filter((m) => m.id !== b.target);
          r.blocked = [...(r.blocked || []), b.target];
          return;
        }
        const candidate = r.pending?.find(
          (p) => p.id === b.target && p.until > now(),
        );
        requireValue(candidate, "Request expired");
        r.pending = r.pending.filter((p) => p.id !== b.target);
        if (op === "admit") {
          requireValue(
            !r.locked && r.invitation?.until > now(),
            "Room locked or invitation expired",
          );
          requireValue(r.members.length < ROOM_CAPACITY, "Room full");
          const { until: _until, ...approved } = candidate;
          r.members.push({ ...approved, joined: now() });
        }
      });
      if (socket) await send(socket, { removed: true });
      await broadcast(room, { room: view(room) });
      return view(room, id);
    }
    if (op === "renew" || op === "revoke") {
      const current = await db.get("room:" + code);
      requireValue(
        current?.members[0]?.id === id && current.ttl > now(),
        "Host access required",
      );
      const invite = op === "renew" ? await issue(current.ttl, code) : null;
      const room = await edit(code, (r) => {
        requireValue(r.members[0]?.id === id, "Host access required");
        r.invitation = invite;
        r.pending = [];
      });
      await broadcast(room, { room: view(room) });
      return view(room, id);
    }
    if (op === "activity") {
      const room = await edit(code, async (r) => {
        const xp = new Map();
        if (b.kind === "frost" && ["launch", "play"].includes(b.action)) {
          requireValue(
            r.members.some((m) => m.id === id),
            "Membership required",
          );
          const ids =
            b.action === "play"
              ? [id]
              : r.members
                  .filter((m) => r.party?.frost?.event?.votes[m.id])
                  .map((m) => m.id);
          await Promise.all(
            ids.map(async (uid) =>
              xp.set(uid, (await db.get("hunt:" + uid))?.xp ?? 0),
            ),
          );
        }
        activity(r, id, b, requireValue, xp);
        track(r, id, b);
      });
      await broadcast(room, { room: view(room) });
      return view(room, id);
    }
    if (op === "leave") {
      const room = await edit(code, (r) => {
        requireValue(
          r.members.some((m) => m.id === id),
          "Membership required",
        );
        r.members = r.members.filter((m) => m.id !== id);
      });
      await broadcast(room, { room: view(room) });
      return { left: true };
    }
    requireValue(op === "ticket");
    const room = await db.get("room:" + code);
    requireValue(
      room?.ttl > now() && room.members.some((m) => m.id === id),
      "Membership required",
    );
    const ticket = randomBytes(24).toString("hex");
    await db.put(
      {
        pk: "ticket:" + ticket,
        id,
        code,
        ttl: Math.min(now() + 30, +user.exp),
        until: Math.min(room.ttl, +user.exp),
      },
      0,
    );
    return { ticket };
  }
  async function socket(route, socket, b) {
    const key = "socket:" + socket;
    if (route === "$connect") {
      requireValue(
        typeof b.ticket === "string" && /^[a-f0-9]{48}$/.test(b.ticket),
      );
      const t = await db.take("ticket:" + b.ticket);
      requireValue(t?.ttl > now(), "Expired ticket");
      await db.put({ pk: key, id: t.id, code: t.code, ttl: t.until }, 0);
      return;
    }
    const link = await db.get(key);
    requireValue(link?.ttl > now(), "Reconnect");
    const { code, id } = link;
    if (route === "$disconnect" || b.type === "hello" || b.type === "ping") {
      const level =
        route === "$disconnect"
          ? 0
          : progression((await db.get("hunt:" + id))?.xp ?? 0).level;
      let refresh = false;
      const r = await edit(code, (r) => {
        refresh = r.members.some(
          (other) => other.seen && other.id !== id && !online(other),
        );
        for (const other of r.members)
          if (other.id !== id && !online(other)) other.seen = 0;
        const m = r.members.find((m) => m.id === id);
        requireValue(m, "Membership required");
        if (route === "$disconnect") {
          if (m.socket === socket) {
            m.seen = 0;
            delete m.watching;
          }
        } else {
          requireValue(b.type === "hello" || m.socket === socket, "Reconnect");
          if (b.type === "hello" && m.socket !== socket) {
            delete m.watching;
            if (m.live && !m.live.official && m.live.game !== "sprint")
              m.live.hidden = true;
          }
          if (m.level !== level) refresh = true;
          Object.assign(m, { level, socket, seen: now(), until: link.ttl });
        }
      });
      if (route === "$disconnect") await db.take(key);
      if (b.type === "ping" && !refresh && route !== "$disconnect")
        await send(socket, { pong: true });
      else await broadcast(r, { room: view(r) });
      return;
    }
    const r = await db.get("room:" + code);
    requireValue(
      r?.ttl > now() &&
        r.members.some((m) => m.id === id && m.socket === socket && online(m)),
      "Membership required",
    );
    if (b.type === "live") {
      if (b.code !== code) return;
      const sender = r.members.find((m) => m.id === id);
      if (
        b.action === "surface" &&
        sender.live?.session === b.session &&
        !!sender.live.hidden === b.hidden
      )
        return;
      if (b.action === "close" && sender.watching !== b.session) return;
      if (b.action === "react") {
        const live = streams(r).find(
          (l) => l.session === b.session && sender.watching === b.session,
        );
        const player = r.members.find((m) => m.id === live?.player);
        if (
          !player ||
          player.muted ||
          !["👏", "🔥", "❤️", "🎉"].includes(b.item)
        )
          return;
        const pk = "cheer:" + code + ":" + id,
          last = await db.get(pk),
          at = Date.now();
        if (last && at - last.at < 800) return;
        const rev = last?.rev ?? 0;
        if (await db.put({ pk, rev: rev + 1, at, ttl: now() + 60 }, rev))
          await send(player.socket, { cheer: b.item, session: live.session });
        return;
      }
      const room = await edit(code, (row) => {
        const m = row.members.find(
          (x) => x.id === id && x.socket === socket && online(x),
        );
        if (m) liveCommand(row, m, b);
      });
      return broadcast(room, { room: true });
    }
    if (b.type === "snowball") {
      // Ignore stale targets without breaking the movement/call socket.
      if (!r.members.some((m) => m.id === b.to && m.id !== id && online(m)))
        return;
      const pk = "snowball:" + code + ":" + id;
      const last = await db.get(pk);
      const at = Date.now();
      if (last && at - last.at < 1200) return;
      const rev = last?.rev ?? 0;
      if (await db.put({ pk, at, rev: rev + 1, ttl: now() + 60 }, rev))
        await broadcast(r, { snowball: true, from: id, to: b.to });
      return;
    }
    if (b.type === "call") {
      const { to, kind, sdp } = b;
      requireValue(["join", "bye", "offer", "answer"].includes(kind));
      const data = { call: true, from: id, kind };
      if (kind === "join" || kind === "bye") return broadcast(r, data, socket);
      requireValue(typeof sdp === "string" && sdp.length <= 30000);
      const dest = r.members.find(
        (m) => m.id === to && m.id !== id && online(m),
      );
      if (dest) return send(dest.socket, { ...data, sdp });
      return;
    }
    requireValue(
      b.type === "move" &&
        [b.x, b.y, b.z, b.heading].every(
          (n) => Number.isFinite(n) && Math.abs(n) < 100000,
        ) &&
        ["Idle", "Walk", "Run", "Jump", "Turn"].includes(b.action),
    );
    const { x, y, z, heading, action } = b;
    await broadcast(r, { id, x, y, z, heading, action }, socket);
  }
  return {
    request,
    socket,
    refreshGifts: (r) => broadcast(r, { wonder: true }),
    refreshRoster: (r) => broadcast(r, { room: r }),
  };
}
