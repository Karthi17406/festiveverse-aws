import { randomUUID } from "node:crypto";
import { parent } from "./aurora.mjs";
import { ensure } from "./clubs.mjs";
import { photoStorage } from "./photoStorage.mjs";

function validatePNG(b) {
  ensure(
    b.length >= 45 &&
      b.length <= 16 * 1024 * 1024 &&
      b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      b.toString("ascii", 12, 16) === "IHDR" &&
      b.readUInt32BE(16) <= 4096 &&
      b.readUInt32BE(20) <= 4096 &&
      b.toString("ascii", b.length - 8, b.length - 4) === "IEND",
    "Invalid PNG or photo larger than 16 MB",
  );
}
export function photos(db, presence, files = photoStorage(db.sql.location())) {
  const sessions = new Map(),
    shots = new Map();
  db.sql.exec(
    "CREATE TABLE IF NOT EXISTS memories(id TEXT PRIMARY KEY,club TEXT,expires INTEGER,meta TEXT)",
  );
  function remove(key) {
    files.remove(key);
    db.sql.prepare("DELETE FROM memories WHERE id=?").run(key);
  }
  function sweep() {
    const now = Date.now();
    for (const map of [sessions, shots])
      for (const [k, v] of map) if (v.expires <= now) map.delete(k);
    for (const row of db.sql
      .prepare("SELECT id FROM memories WHERE expires<=?")
      .all(now))
      remove(row.id);
  }
  function handle(user, b, bytes) {
    const { club, action } = b,
      id = user.id,
      room = parent(db, club, id);
    ensure(room, "Celebration membership required");
    const now = Date.now(),
      host = room.members[0].id === id;
    const list = () =>
      db.sql
        .prepare(
          "SELECT meta FROM memories WHERE club=? AND expires>? ORDER BY rowid DESC",
        )
        .all(club, now)
        .map((row) => JSON.parse(row.meta));
    const active = presence.photographers(club);
    const online = (uid) => active.find((p) => p.id === uid);
    const valid = (p) => online(p.id)?.connection === p.connection;
    const person = (p, face = false, align = false) => ({
      id: p.id,
      connection: p.connection,
      name: room.members.find((m) => m.id === p.id).name,
      face,
      align,
    });
    const publicPeople = (ps) =>
      ps.map(({ connection: _connection, ...p }) => p);
    const change = () => presence.photoChanged(club);
    let s = sessions.get(club);
    if (
      s &&
      (s.expires <= now ||
        !valid(s.people[0]) ||
        (s.at && !s.people.every(valid)))
    ) {
      sessions.delete(club);
      s = null;
    }
    if (s) s.people = s.people.filter(valid);
    if (action === "state") {
      const visible = list().filter(
        (m) => m.published || m.owner === id || m.faces.includes(id),
      );
      return {
        now,
        instant: active.filter((p) => p.instant).map((p) => p.id),
        session: s
          ? {
              key: s.key,
              owner: s.owner,
              at: s.at,
              people: publicPeople(s.people),
              declined: s.declined,
            }
          : null,
        items: visible.map((m) => ({
          ...m,
          reports: host ? m.reports : undefined,
          reported: m.reports.includes(id),
        })),
      };
    }
    if (["file", "approve", "reject", "delete", "report"].includes(action)) {
      const m = list().find((row) => row.id === b.key);
      ensure(
        m && (m.published || m.owner === id || m.faces.includes(id)),
        "Photo unavailable",
      );
      if (action === "file") return files.get(m.id, b.original === true);
      if (action === "delete" || action === "reject") {
        ensure(
          action === "delete"
            ? host || m.owner === id
            : !m.published && m.faces.includes(id),
        );
        remove(m.id);
      } else {
        if (action === "approve") {
          ensure(!m.published && m.faces.includes(id));
          ensure(
            m.faces.every((uid) => room.members.some((p) => p.id === uid)),
            "A participant left the room",
          );
          if (!m.approved.includes(id)) m.approved.push(id);
          m.published = m.faces.every((uid) => m.approved.includes(uid));
        } else {
          ensure(m.published);
          if (!m.reports.includes(id)) m.reports.push(id);
        }
        db.sql
          .prepare("UPDATE memories SET meta=? WHERE id=?")
          .run(JSON.stringify(m), m.id);
      }
      change();
      return {};
    }
    const me = online(id);
    ensure(me, "Reconnect to the dance floor first");
    if (action === "save") {
      const shot = shots.get(b.key);
      ensure(
        shot &&
          shot.owner === id &&
          shot.club === club &&
          shot.expires > now &&
          valid(shot.people[0]),
        "Photo expired. Please retake.",
      );
      ensure(
        shot.people.every((p) => room.members.some((m) => m.id === p.id)),
        "A participant left the room",
      );
      ensure(
        typeof b.caption === "string" &&
          b.caption.length <= 140 &&
          Number.isSafeInteger(b.split) &&
          b.split > 0 &&
          bytes,
        "Invalid photo",
      );
      const original = bytes.subarray(0, b.split),
        styled = bytes.subarray(b.split);
      validatePNG(original);
      validatePNG(styled);
      ensure(list().length < 60, "Gallery full. Remove a memory first.");
      const faces = shot.people.filter((p) => p.face).map((p) => p.id);
      const m = {
        id: randomUUID(),
        owner: id,
        at: shot.at,
        people: publicPeople(shot.people),
        caption: b.caption.trim(),
        faces,
        approved: [],
        published: !faces.length,
        reports: [],
      };
      try {
        files.put(m.id, original, true);
        files.put(m.id, styled);
        db.sql
          .prepare("INSERT INTO memories VALUES(?,?,?,?)")
          .run(m.id, club, room.ttl * 1000, JSON.stringify(m));
      } catch (e) {
        files.remove(m.id);
        throw e;
      }
      shots.delete(b.key);
      change();
      return { published: m.published };
    }
    if (action === "start") {
      ensure(!s, "A group photo is already open");
      sessions.set(club, {
        key: randomUUID(),
        owner: id,
        people: [person(me)],
        declined: [],
        expires: now + 120000,
      });
    } else if (action === "instant") {
      ensure(!s, "Finish the current group photo first");
      const people = [
        person(me),
        ...active.filter((p) => p.id !== id && p.instant).map((p) => person(p)),
      ];
      const key = randomUUID();
      shots.set(key, {
        club,
        owner: id,
        people,
        at: now,
        expires: now + 300000,
      });
      presence.photoChanged(club, true);
      return { key, at: now, people: publicPeople(people) };
    } else {
      ensure(s && s.key === b.key, "Group photo ended");
      if (action === "decline" || action === "cancel") {
        if (action === "cancel") ensure(s.owner === id);
        if (s.owner === id || (s.at && s.people.some((p) => p.id === id)))
          sessions.delete(club);
        else if (!s.at) {
          s.people = s.people.filter((p) => p.id !== id);
          if (!s.declined.includes(id)) s.declined.push(id);
        }
      } else if (action === "accept") {
        ensure(!s.at, "Countdown already started");
        s.people = s.people.filter((p) => p.id !== id);
        s.people[id === s.owner ? "unshift" : "push"](
          person(me, b.face === true, b.align === true),
        );
        s.declined = s.declined.filter((uid) => uid !== id);
      } else if (action === "countdown") {
        ensure(s.owner === id && !s.at && [3, 5, 10].includes(b.seconds));
        s.at = now + b.seconds * 1000;
        s.expires = s.at + 5000;
      } else if (action === "shutter") {
        ensure(s.owner === id && s.at && now >= s.at, "Countdown incomplete");
        sessions.delete(club);
        shots.set(s.key, {
          club,
          owner: id,
          people: s.people,
          at: s.at,
          expires: now + 300000,
        });
        presence.photoChanged(club, true);
        return { key: s.key, at: s.at, people: publicPeople(s.people) };
      } else ensure(false);
    }
    change();
    return {};
  }
  return { handle, sweep, close: () => files.close() };
}
