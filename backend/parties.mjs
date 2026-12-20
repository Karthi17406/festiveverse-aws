import { ROOM_CAPACITY } from "./capacity.mjs";
import { randomUUID } from "node:crypto";
import { Rejection, view } from "./rooms.mjs";
import { activity } from "./activities.mjs";
function check(ok, message = "Invitation unavailable") {
  if (!ok) throw new Rejection(message);
}
export function initParties(db) {
  db.sql.exec(`
 CREATE TABLE IF NOT EXISTS invitations(
 id TEXT PRIMARY KEY,room TEXT NOT NULL,sender TEXT NOT NULL,recipient TEXT NOT NULL,kind TEXT NOT NULL,
 status TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,session TEXT,seen INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS invite_inbox ON invitations(recipient,status,expires);
 CREATE INDEX IF NOT EXISTS invite_host ON invitations(room,created);
 CREATE INDEX IF NOT EXISTS active_clubs ON records(json_extract(data,'$.event.end')) WHERE pk GLOB 'club:*';
 CREATE INDEX IF NOT EXISTS invite_recipient_room ON invitations(room,recipient,kind,created);
 CREATE INDEX IF NOT EXISTS invite_rate ON invitations(sender,created);
 CREATE TABLE IF NOT EXISTS invite_preferences(uid TEXT PRIMARY KEY,audience TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS invite_blocks(uid TEXT,other TEXT,PRIMARY KEY(uid,other));`);
}
export function liveParty(c) {
  return c?.event?.end > Date.now() ? c.event : null;
}
export function guest(db, c, id) {
  const event = liveParty(c);
  return (
    !!event &&
    !c.blocked.includes(id) &&
    !!db.sql
      .prepare(
        "SELECT 1 FROM invitations WHERE room=? AND recipient=? AND session=? AND kind='party' AND status='accepted' AND expires>?",
      )
      .get(c.id, id, event.id, Date.now())
  );
}
export function players(db, c) {
  const event = liveParty(c);
  if (!event) return c.members;
  const visitors = db.sql
    .prepare(
      "SELECT DISTINCT m.id,m.username name,m.avatar coat,1 guest FROM invitations i JOIN members m ON m.id=i.recipient WHERE i.room=? AND i.session=? AND i.kind='party' AND i.status='accepted' AND i.expires>?",
    )
    .all(c.id, event.id, Date.now());
  return [
    ...c.members,
    ...visitors.filter(
      (u) => !c.blocked.includes(u.id) && !c.members.some((m) => m.id === u.id),
    ),
  ];
}
export function playGame(db, c, id, b) {
  check(liveParty(c) && ["start", "hit"].includes(b.kind));
  const state = { members: players(db, c), party: c.event.game };
  activity(state, id, b, check);
  c.event.game = state.party;
}
export function parties(db, user, b, presence) {
  return db.transaction(() => {
    const { id } = user,
      now = Date.now(),
      { action } = b;
    const prepared = new Map();
    const sql = (q) => {
        if (!prepared.has(q)) prepared.set(q, db.sql.prepare(q));
        return prepared.get(q);
      },
      one = (q, ...a) => sql(q).get(...a),
      all = (q, ...a) => sql(q).all(...a),
      write = (q, ...a) => sql(q).run(...a);
    const member = (uid) =>
      one(
        "SELECT id,name,username,picture,avatar,private FROM members WHERE id=?",
        uid,
      );
    const setting = (uid) =>
      one("SELECT audience FROM invite_preferences WHERE uid=?", uid)
        ?.audience || "mutual";
    const block = (a, d) =>
      one(
        "SELECT 1 FROM invite_blocks WHERE (uid=? AND other=?) OR (uid=? AND other=?)",
        a,
        d,
        d,
        a,
      );
    const follows = (a, d) =>
      !!one("SELECT 1 FROM follows WHERE src=? AND dst=? AND approved=1", a, d);
    const mutual = (a, d) => follows(a, d) && follows(d, a);
    const eligible = (a, d) => {
      if (a === d || block(a, d)) return false;
      const pref = setting(d),
        p = member(d);
      return (
        !!p &&
        pref !== "none" &&
        (!p.private || follows(a, d)) &&
        (pref === "everyone" ||
          (follows(a, d) && (pref === "followers" || follows(d, a))))
      );
    };
    const room = (k) => db.get("club:" + k) || db.get("room:" + k);
    const owner = (c) => c.owner || c.members[0]?.id;
    const has = (c, u) => c.members.some((m) => m.id === u);
    const denied = (c, u) => c.blocked?.includes(u);
    const canInvite = (c, u) =>
      has(c, u) &&
      (c.id ? !c.invite.approval || owner(c) === u : owner(c) === u);
    const available = (c) =>
      c.id
        ? c.invite.token &&
          (!c.invite.until || c.invite.until > now) &&
          (!c.invite.limit || c.invite.uses < c.invite.limit)
        : !c.locked && c.ttl * 1000 > now && c.invitation?.until * 1000 > now;
    const summary = (c) => ({
      room: c.id || c.code,
      name: c.name,
      cover: c.cover || "",
      host: member(owner(c)),
      live: c.id ? !!liveParty(c) : c.ttl * 1000 > now,
      count: c.id
        ? presence.attending(c.id).length
        : c.members.filter((m) => m.seen > now / 1000 - 45).length,
    });
    const permitted = (c, u) =>
      liveParty(c) &&
      !c.event.banned?.includes(u) &&
      !denied(c, u) &&
      !block(owner(c), u) &&
      (has(c, u) ||
        guest(db, c, u) ||
        (c.event.discover && mutual(owner(c), u)));
    function status(i, c) {
      if (!["pending", "accepted", "requested"].includes(i.status))
        return i.status;
      if (
        !c ||
        denied(c, i.recipient) ||
        (!has(c, i.sender) && i.status !== "accepted")
      )
        return "revoked";
      if (i.status === "accepted" && i.kind === "club")
        return has(c, i.recipient) ? "accepted" : "revoked";
      if (
        i.expires <= now ||
        (i.kind === "party" && liveParty(c)?.id !== i.session)
      )
        return "expired";
      if (i.status === "accepted")
        return i.kind === "room" && !has(c, i.recipient)
          ? "revoked"
          : "accepted";
      if (
        !available(c) ||
        !canInvite(c, i.sender) ||
        !eligible(i.sender, i.recipient) ||
        (i.kind === "room" && c.invitation.token !== i.session)
      )
        return "revoked";
      return i.status;
    }
    const change = (i, s) =>
      write("UPDATE invitations SET status=?,seen=0 WHERE id=?", s, i.id);
    function insert(c, a, d, kind, state = "pending") {
      const key = c.id || c.code;
      const end =
        kind === "party"
          ? liveParty(c)?.end
          : kind === "room"
            ? c.ttl * 1000
            : now + 7 * 86400000;
      check(
        end && available(c) && canInvite(c, a),
        "Start a party or renew the invitation link first",
      );
      if (
        !eligible(a, d) ||
        denied(c, d) ||
        has(c, d) ||
        (kind === "party" && (guest(db, c, d) || c.event.banned?.includes(d)))
      )
        return false;
      const prev = one(
        "SELECT * FROM invitations WHERE room=? AND recipient=? AND kind=? ORDER BY created DESC LIMIT 1",
        key,
        d,
        kind,
      );
      if (
        prev &&
        (["pending", "requested"].includes(status(prev, c)) ||
          (prev.created > now - 60000 &&
            (kind !== "party" || prev.session === c.event.id)) ||
          (prev.status === "declined" && prev.created > now - 86400000))
      )
        return false;
      write(
        "INSERT INTO invitations(id,room,sender,recipient,kind,status,created,expires,session) VALUES(?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        key,
        a,
        d,
        kind,
        state,
        now,
        end,
        kind === "party"
          ? c.event.id
          : kind === "room"
            ? c.invitation.token
            : null,
      );
      return true;
    }
    function accept(c, i) {
      check(
        i.recipient === id && status(i, c) === "pending" && !has(c, id),
        "Invitation expired or revoked",
      );
      check(
        c.id
          ? players(db, c).length < 50 || guest(db, c, id)
          : c.members.length < ROOM_CAPACITY,
        "Room full",
      );
      if (i.kind === "club") {
        const idx = db.get("clubs:" + id) || {
          pk: "clubs:" + id,
          ids: [],
          inbox: [],
        };
        check(idx.ids.length < 50 && !idx.ids.includes(c.id));
        idx.ids.push(c.id);
        db.put(idx);
        c.members.push({
          id,
          name: user.username,
          coat: user.coat || user.avatar,
        });
        c.pending = c.pending.filter((p) => p.id !== id);
        c.feed = [
          { text: user.username + " joined", at: now },
          ...c.feed,
        ].slice(0, 80);
        write(
          "UPDATE invitations SET status='revoked' WHERE room=? AND recipient=? AND kind='party' AND status IN ('requested','pending','accepted')",
          c.id,
          id,
        );
      } else if (i.kind === "room") {
        c.members.push({
          id,
          name: user.name,
          coat: user.coat || user.avatar,
          joined: Math.floor(now / 1000),
        });
        c.pending = (c.pending || []).filter((u) => u.id !== id);
        c.rev++;
      }
      if (c.id) c.invite.uses++;
      db.put(c);
      change(i, "accepted");
      return c.id ? { enter: c.id } : { village: view(c, id) };
    }
    if (action === "preferences") {
      check(["everyone", "followers", "mutual", "none"].includes(b.audience));
      write(
        "INSERT OR REPLACE INTO invite_preferences VALUES(?,?)",
        id,
        b.audience,
      );
      for (const i of all(
        "SELECT * FROM invitations WHERE recipient=? AND status IN ('pending','requested')",
        id,
      ))
        if (!eligible(i.sender, id)) change(i, "revoked");
      return {};
    }
    if (action === "block") {
      check(member(b.target) && id !== b.target);
      if (b.undo)
        write(
          "DELETE FROM invite_blocks WHERE uid=? AND other=?",
          id,
          b.target,
        );
      else {
        write("INSERT OR IGNORE INTO invite_blocks VALUES(?,?)", id, b.target);
        write(
          "UPDATE invitations SET status='revoked' WHERE ((sender=? AND recipient=?) OR (recipient=? AND sender=?)) AND (status IN ('pending','requested') OR (kind='party' AND status='accepted'))",
          id,
          b.target,
          id,
          b.target,
        );
      }
      return {};
    }
    if (action === "seen") {
      write("UPDATE invitations SET seen=1 WHERE recipient=?", id);
      return {};
    }
    if (action === "inbox") {
      const items = [];
      for (const i of all(
        "SELECT * FROM invitations WHERE recipient=? AND status='pending' AND expires>? ORDER BY created DESC LIMIT 100",
        id,
        now,
      )) {
        const c = room(i.room);
        if (status(i, c) === "pending" && !has(c, id))
          items.push({
            ...summary(c),
            id: i.id,
            session: i.kind === "party" ? i.session : null,
            kind: i.kind,
            seen: i.seen,
            expires: i.expires,
            sender: member(i.sender),
          });
      }
      const active = [];
      for (const row of all(
        "SELECT data FROM records WHERE pk GLOB 'club:*' AND json_extract(data,'$.event.end')>?",
        now,
      )) {
        const c = JSON.parse(row.data);
        if (permitted(c, id))
          active.push({
            ...summary(c),
            session: c.event.id,
            end: c.event.end,
            authorized: has(c, id) || guest(db, c, id),
            restricted: c.event.restricted,
            attending: presence
              .attending(c.id)
              .filter((u) => mutual(id, u) && !block(id, u))
              .map(member)
              .filter(Boolean),
          });
      }
      return {
        items,
        active,
        audience: setting(id),
        blocked: all("SELECT other FROM invite_blocks WHERE uid=?", id)
          .map((r) => member(r.other))
          .filter(Boolean),
      };
    }
    if (["accept", "decline", "cancel", "allow", "deny"].includes(action)) {
      const i = one("SELECT * FROM invitations WHERE id=?", b.invitation);
      check(i);
      const c = room(i.room),
        s = status(i, c);
      if (action === "accept") return accept(c, i);
      if (action === "decline") {
        check(i.recipient === id && s === "pending");
        change(i, "declined");
        return {};
      }
      check(c && (owner(c) === id || (i.sender === id && has(c, id))));
      if (action === "cancel") {
        check(
          s === "pending" ||
            (s === "accepted" && i.kind === "party" && owner(c) === id),
        );
        change(i, "revoked");
        if (s === "accepted") {
          c.event.banned ??= [];
          c.event.banned.push(i.recipient);
          db.put(c);
        }
      } else {
        check(s === "requested" && owner(c) === id);
        change(i, action === "allow" ? "pending" : "declined");
      }
      return {};
    }
    check(typeof b.club === "string");
    const c = room(b.club);
    check(c);
    if (action === "discover") {
      check(permitted(c, id) && !c.event.banned?.includes(id));
      if (has(c, id) || guest(db, c, id)) return { enter: c.id };
      check(
        insert(
          c,
          owner(c),
          id,
          "party",
          c.event.restricted ? "requested" : "pending",
        ),
        "Check pending invitations or try again later",
      );
      if (c.event.restricted) return { requested: true };
      return accept(
        c,
        one(
          "SELECT * FROM invitations WHERE room=? AND recipient=? AND kind='party' ORDER BY created DESC LIMIT 1",
          c.id,
          id,
        ),
      );
    }
    check(has(c, id), "Members only");
    if (action === "manage") {
      const rows = all(
        "SELECT * FROM invitations WHERE room=? AND (sender=? OR ?=1) ORDER BY created DESC LIMIT 500",
        b.club,
        id,
        +(owner(c) === id),
      );
      return {
        rows: rows.map((i) => ({
          id: i.id,
          kind: i.kind,
          status: status(i, c),
          recipient: member(i.recipient),
        })),
        owner: owner(c) === id,
        host: canInvite(c, id),
        live: !!liveParty(c),
        session: liveParty(c)?.id,
        token: c.id ? c.invite.token : c.invitation?.token,
      };
    }
    if (action === "start" || action === "end") {
      check(c.id && owner(c) === id);
      if (action === "start") {
        check(
          !liveParty(c) && [1, 2, 4, 8].includes(b.hours),
          "Choose a valid duration",
        );
        c.event = {
          id: randomUUID(),
          end: now + b.hours * 3600000,
          discover: !!b.discover,
          restricted: !!b.restricted,
        };
      } else {
        check(liveParty(c));
        c.event.end = now;
      }
      db.put(c);
      return {};
    }
    check(
      canInvite(c, id) && available(c),
      "Ask the host to invite friends or renew the link",
    );
    const source = typeof b.source === "string" && room(b.source);
    const peers = new Set(
      source && has(source, id) && (!source.ttl || source.ttl * 1000 > now)
        ? source.members.map((u) => u.id)
        : [],
    );
    const candidates = all(
      `WITH audience AS (
 SELECT src id,1 follower,0 following FROM follows WHERE dst=? AND approved=1
 UNION ALL SELECT dst,0,1 FROM follows WHERE src=? AND approved=1
 UNION ALL SELECT value,0,0 FROM json_each(?)
 ), friends AS (SELECT id,max(follower) follower,max(following) following FROM audience GROUP BY id)
 SELECT p.id,p.name,p.username,p.picture,f.follower,f.following FROM friends f JOIN members p ON p.id=f.id
 LEFT JOIN invite_preferences pref ON pref.uid=p.id
 WHERE p.id<>? AND (p.private=0 OR f.following=1)
 AND (pref.audience='everyone' OR (f.following=1 AND (pref.audience='followers' OR (coalesce(pref.audience,'mutual')='mutual' AND f.follower=1))))
 AND NOT EXISTS (SELECT 1 FROM invite_blocks WHERE (uid=p.id AND other=?) OR (uid=? AND other=p.id))
 ORDER BY p.username`,
      id,
      id,
      JSON.stringify([...peers]),
      id,
      id,
      id,
    ).filter((p) => !has(c, p.id) && !denied(c, p.id));
    if (action === "people")
      return {
        people: candidates.map((p) => ({
          ...p,
          online: presence.online(p.id),
        })),
      };
    check(
      action === "send" &&
        Array.isArray(b.targets) &&
        b.targets.length > 0 &&
        b.targets.length <= 500,
      "Select up to 500 recipients per batch.",
    );
    check(c.id ? ["club", "party"].includes(b.kind) : b.kind === "room");
    const ids = new Set(b.targets);
    const count = one(
      "SELECT count(*) n FROM invitations WHERE sender=? AND created>?",
      id,
      now - 60000,
    ).n;
    check(
      count + ids.size <= 500,
      "Please wait a minute before sending more invitations",
    );
    const recipients = [];
    for (const p of candidates)
      if (ids.has(p.id) && insert(c, id, p.id, b.kind)) recipients.push(p.id);
    const sent = recipients.length;
    check(
      sent,
      "No eligible new recipients. Check invitations and privacy settings.",
    );
    return { sent, recipients };
  });
}
