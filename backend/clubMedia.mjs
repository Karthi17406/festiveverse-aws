import { auroraState, parent, starters } from "./aurora.mjs";
import { guest } from "./parties.mjs";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { ensure, clean, log, photo } from "./clubs.mjs";
const secret = randomBytes(32);
const sign = (value) =>
  createHmac("sha256", secret).update(value).digest("hex");
export function initMedia(db) {
  db.sql.exec(
    "CREATE TABLE IF NOT EXISTS clubFiles(id TEXT PRIMARY KEY,owner TEXT,room TEXT,meta TEXT,bytes BLOB)",
  );
}
export function collectAuroraFiles(db) {
  db.sql
    .prepare(
      "DELETE FROM clubFiles WHERE room GLOB 'aurora:*' AND NOT EXISTS (SELECT 1 FROM records WHERE pk=clubFiles.room AND ttl>unixepoch())",
    )
    .run();
}
export function removeAuroraFile(db, state, key) {
  detach(state, key);
  db.sql
    .prepare("DELETE FROM clubFiles WHERE id=? AND room=?")
    .run(key, state.pk);
}
const file = (db, k) =>
  starters.find((track) => track.id === k) ||
  JSON.parse(
    db.sql.prepare("SELECT meta FROM clubFiles WHERE id=?").get(k)?.meta ||
      "null",
  );
const library = (db, id) =>
  db.sql
    .prepare("SELECT meta FROM clubFiles WHERE owner=? AND room=''")
    .all(id)
    .map((r) => JSON.parse(r.meta));
export function save(db, user, b, bytes) {
  const { id } = user,
    room = b.aurora || b.club || "",
    type = b.type;
  ensure(
    bytes.length >= 32 && typeof type === "string" && typeof room === "string",
    "Unsupported media",
  );
  const h = bytes.subarray(0, 48).toString("latin1");
  const valid = {
    "audio/mpeg":
      h.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224),
    "audio/wav": h.startsWith("RIFF") && h.slice(8, 12) === "WAVE",
    "audio/mp4":
      h.slice(4, 8) === "ftyp" &&
      bytes.includes("soun") &&
      !bytes.includes("vide"),
    "video/mp4": h.slice(4, 8) === "ftyp",
    "video/webm": bytes.readUInt32BE(0) === 0x1a45dfa3 && h.includes("webm"),
    "image/jpeg": bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    "image/png": bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
    "image/webp": h.startsWith("RIFF") && h.slice(8, 12) === "WEBP",
  };
  ensure(
    Object.hasOwn(valid, type) &&
      valid[type] &&
      bytes.length >= 32 &&
      bytes.length <= 32 * 1024 * 1024 &&
      type.startsWith("audio/") === (!room || !!b.aurora),
    "Unsupported file or size (32 MB maximum)",
  );
  return db.transaction(() => {
    const state = b.aurora && auroraState(db, room, id).state;
    const c = room && db.get("club:" + room);
    if (state) {
      ensure(b.rights === true, "Confirm your music rights");
      ensure(
        state.songs.length < 10,
        "Playlist full · 10 songs per celebration",
      );
      ensure(
        Number.isFinite(b.duration) && b.duration >= 0.1,
        "Invalid song duration",
      );
    } else if (room)
      ensure(
        c && c.members.some((u) => u.id === id) && (c.wall || []).length < 100,
        "Check membership or wall capacity",
      );
    else {
      ensure(b.rights === true, "Confirm your music rights");
      const songs = library(db, id);
      if (b.replace) {
        ensure(songs.some((m) => m.id === b.replace));
        removeFile(db, id, b.replace);
      } else ensure(songs.length < 10, "Maximum 10 songs");
    }
    ensure(
      db.sql
        .prepare(
          "SELECT sum(length(bytes)) AS total FROM clubFiles WHERE owner=?",
        )
        .get(id).total +
        bytes.length <=
        512 * 1024 * 1024,
      "512 MB upload quota reached",
    );
    const m = {
      id: randomUUID(),
      owner: id,
      by: user.username || user.name,
      name: clean(b.name, 120),
      artist: clean(b.artist || "", 64),
      duration: Number(b.duration || 0),
      art: photo(b.art),
      type,
      room,
      at: Date.now(),
    };
    ensure(
      m.name &&
        (type.startsWith("image/") || (m.duration > 0 && m.duration <= 14400)),
      "Invalid duration or name",
    );
    db.sql
      .prepare("INSERT INTO clubFiles VALUES(?,?,?,?,?)")
      .run(m.id, id, room, JSON.stringify(m), bytes);
    if (state) {
      state.songs.push(m.id);
      db.put(state);
    } else if (c) {
      (c.wall ??= []).unshift(m);
      log(c, m.by + " shared " + m.name);
      db.put(c);
    }
    return m;
  });
}
function permitted(db, id, key, room) {
  const m = file(db, key),
    c = room && db.get("club:" + room);
  if (m?.room?.startsWith("aurora:")) {
    ensure(
      m.room === room &&
        parent(db, room, id) &&
        db.get(room)?.songs.includes(key),
    );
    return m;
  }
  ensure(
    m &&
      (room
        ? (c?.members.some((u) => u.id === id) &&
            (m.room === room || c.songs?.includes(key))) ||
          (c && guest(db, c, id) && !m.room && c.songs?.includes(key))
        : !m.room && m.owner === id),
  );
  return m;
}
export function mediaTicket(db, id, key, room = "") {
  permitted(db, id, key, room);
  const data = Buffer.from(
    JSON.stringify([id, key, room, Date.now() + 30000]),
  ).toString("base64url");
  return { url: "/local/file/" + data + "." + sign(data) };
}
export function download(db, id, ticket) {
  const [data, sig] = ticket.split(".");
  ensure(sig === sign(data));
  const [uid, key, room, end] = JSON.parse(Buffer.from(data, "base64url"));
  ensure(id === uid && Date.now() < end);
  const m = permitted(db, id, key, room);
  return {
    type: m.type,
    bytes: db.sql.prepare("SELECT bytes FROM clubFiles WHERE id=?").get(key)
      .bytes,
  };
}
export function detach(c, key) {
  for (const field of ["songs", "queue"])
    c[field] = c[field]?.filter((k) => k !== key);
  if (c.player?.key === key) c.player = { rev: c.player.rev + 1 };
  if (c.watch?.key === key) c.watch = { rev: c.watch.rev + 1 };
  c.wall = c.wall?.filter((m) => m.id !== key);
}
function removeFile(db, id, key) {
  const m = file(db, key);
  ensure(
    m?.owner === id && (!m.room || db.get("clubs:" + id)?.ids.includes(m.room)),
  );
  for (const row of db.sql
    .prepare("SELECT data FROM records WHERE pk LIKE 'club:%'")
    .all()) {
    const c = JSON.parse(row.data);
    if (c.songs?.includes(key) || m.room === c.id) {
      detach(c, key);
      db.put(c);
    }
  }
  db.sql.prepare("DELETE FROM clubFiles WHERE id=?").run(key);
}
export function personal(db, id, b) {
  if (b.action === "library") return { songs: library(db, id) };
  if (b.action === "ticket") return mediaTicket(db, id, b.key, b.club);
  if (b.action === "erase") {
    removeFile(db, id, b.key);
    return {};
  }
}
export function playlist(db, c) {
  return (c.songs || []).map((k) => file(db, k)).filter(Boolean);
}
export function music(db, c, me, b) {
  const { action, key } = b;
  const list = (c.songs ??= []),
    q = (c.queue ??= []);
  if (action === "share") {
    const m = file(db, key);
    ensure(
      m?.owner === me.id &&
        !m.room &&
        b.rights === true &&
        !list.includes(key) &&
        list.length < 100,
      "Check rights or playlist capacity",
    );
    list.push(key);
    log(c, me.name + " shared " + m.name);
  } else if (action === "queue") {
    ensure(list.includes(key) && q.length < 100);
    q.push(key);
    log(c, me.name + " requested " + file(db, key).name);
  } else if (action === "dj") {
    ensure(
      !c.dj ||
        c.dj === me.id ||
        c.owner === me.id ||
        !c.members.some((u) => u.id === c.dj),
      "DJ already active",
    );
    ensure(!b.target || c.members.some((u) => u.id === b.target));
    c.dj = b.target || null;
  } else if (action === "play" || action === "watch") {
    const field = action === "play" ? "player" : "watch",
      p = c[field] || { rev: 0 };
    ensure(
      field === "watch" || !c.dj || me.id === c.dj,
      "Only the DJ can control playback",
    );
    ensure(p.rev === b.rev, "Playback changed. Try again.");
    const m = file(db, key);
    ensure(
      m &&
        (field === "watch"
          ? m.room === c.id && m.type.startsWith("video/")
          : list.includes(key)),
    );
    ensure(
      Number.isFinite(b.position) &&
        b.position >= 0 &&
        b.position <= m.duration + 1,
    );
    if (field === "player" && q[0] === key && b.position === 0) q.shift();
    c[field] = {
      key,
      position: b.position,
      playing: !!b.playing,
      at: Date.now(),
      rev: p.rev + 1,
      by: me.id,
      repeat: !!b.repeat,
      shuffle: !!b.shuffle,
    };
  } else return false;
  return true;
}
