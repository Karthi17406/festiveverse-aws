import { validRegistration, updateProfile } from "./profiles.mjs";
import { Rejection } from "./rooms.mjs";
function check(ok, msg = "Invalid social request") {
  if (!ok) throw new Rejection(msg);
}
export function migrateSocial(db) {
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,username TEXT UNIQUE COLLATE NOCASE NOT NULL,name TEXT NOT NULL,bio TEXT DEFAULT '',avatar TEXT DEFAULT 'Evergreen',private INTEGER DEFAULT 0,alerts INTEGER DEFAULT 1,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS follows(src TEXT REFERENCES profiles(id),dst TEXT REFERENCES profiles(id),approved INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(src,dst),CHECK(src<>dst));
 CREATE INDEX IF NOT EXISTS followers ON follows(dst,approved);
 CREATE TABLE IF NOT EXISTS updates(id INTEGER PRIMARY KEY,recipient TEXT REFERENCES profiles(id),actor TEXT REFERENCES profiles(id),kind TEXT NOT NULL,wish TEXT,at INTEGER NOT NULL,notify INTEGER NOT NULL,seen INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS timeline ON updates(recipient,id DESC);
 CREATE TABLE IF NOT EXISTS holds(wish TEXT PRIMARY KEY,owner TEXT NOT NULL,holder TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS expiry ON holds(expires);
 CREATE INDEX IF NOT EXISTS my_holds ON holds(holder,expires);
 CREATE UNIQUE INDEX IF NOT EXISTS account_identity ON records(json_extract(data,'$.id')) WHERE pk GLOB 'account:*';
 `);
  if (
    !db
      .prepare("PRAGMA table_info(profiles)")
      .all()
      .some((c) => c.name === "picture")
  )
    db.exec("ALTER TABLE profiles ADD COLUMN picture TEXT NOT NULL DEFAULT ''");
  db.exec("CREATE INDEX IF NOT EXISTS names ON profiles(name COLLATE NOCASE)");
  db.function(
    "isRegistered",
    { deterministic: true },
    (data) => +validRegistration(JSON.parse(data)),
  );
  db.exec(`CREATE TEMP VIEW registrations AS
    SELECT json_extract(data,'$.id') id,json_extract(data,'$.name') name FROM records
    WHERE pk GLOB 'account:*' AND pk=json_extract(data,'$.pk') AND isRegistered(data)=1;
    CREATE TEMP VIEW members AS
    SELECT p.rowid AS searchId,p.* FROM profiles p JOIN registrations r ON r.id=p.id
    WHERE p.username<>('user_'||replace(p.id,'-','')) AND length(p.username) BETWEEN 3 AND 40
    AND p.username NOT GLOB '*[^a-zA-Z0-9_]*' AND length(trim(p.name))>0 AND p.created>0;
    CREATE TEMP VIEW connections AS SELECT f.* FROM follows f JOIN members a ON a.id=f.src JOIN members b ON b.id=f.dst;
    CREATE TEMP VIEW member_updates AS SELECT u.* FROM updates u JOIN members actor ON actor.id=u.actor;`);
  db.function("foldName", { deterministic: true }, (s) => s.toLowerCase());
  if (
    !db.prepare("SELECT 1 FROM sqlite_master WHERE name='people_search'").get()
  ) {
    db.exec(`BEGIN IMMEDIATE;
    CREATE VIRTUAL TABLE IF NOT EXISTS people_search USING fts5(username,name,tokenize='trigram');
    CREATE TRIGGER IF NOT EXISTS people_add AFTER INSERT ON profiles BEGIN
      INSERT INTO people_search(rowid,username,name) VALUES(new.rowid,new.username,new.name);
    END;
    CREATE TRIGGER IF NOT EXISTS people_change AFTER UPDATE OF username,name ON profiles BEGIN
      UPDATE people_search SET username=new.username,name=new.name WHERE rowid=old.rowid;
    END;
    CREATE TRIGGER IF NOT EXISTS people_remove AFTER DELETE ON profiles BEGIN
      DELETE FROM people_search WHERE rowid=old.rowid;
    END;
    INSERT OR REPLACE INTO people_search(rowid,username,name) SELECT rowid,username,name FROM profiles;
    COMMIT;`);
  }
  if (!db.prepare("SELECT 1 FROM records WHERE pk='migration:social1'").get()) {
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const { pk, data } of db
        .prepare("SELECT pk,data FROM records WHERE pk GLOB 'wishes:*'")
        .all()) {
        const row = JSON.parse(data);
        for (const w of row.items)
          if (w.holder) {
            db.prepare("INSERT OR IGNORE INTO holds VALUES(?,?,?,?)").run(
              w.id,
              pk.slice(7),
              w.holder,
              Date.now() + 604800000,
            );
            delete w.holder;
          }
        db.prepare("UPDATE records SET data=? WHERE pk=?").run(
          JSON.stringify(row),
          pk,
        );
      }
      db.exec(
        "INSERT OR IGNORE INTO records(pk,data) VALUES('migration:social1','{}');COMMIT",
      );
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}
export function social(db, id, b, affected, list) {
  const one = (q, ...args) => db.prepare(q).get(...args),
    all = (q, ...args) => db.prepare(q).all(...args),
    write = (q, ...args) => db.prepare(q).run(...args);
  const profile = (uid) => one("SELECT * FROM members WHERE id=?", uid);
  const edge = (src, dst) =>
    one("SELECT approved FROM connections WHERE src=? AND dst=?", src, dst);
  const ids = (q, ...args) => all(q, ...args).map((r) => r.id);
  const followers = (uid) =>
    ids("SELECT src AS id FROM connections WHERE dst=?", uid);
  const following = (uid) =>
    ids("SELECT dst AS id FROM connections WHERE src=?", uid);
  const allowed = (uid) =>
    uid === id || !profile(uid)?.private || !!edge(id, uid)?.approved;
  const now = Date.now(),
    { action, to } = b;
  const target = typeof to === "string" && to !== id && profile(to);
  function event(recipient, kind, wish = null) {
    write(
      "INSERT INTO updates(recipient,actor,kind,wish,at,notify) VALUES(?,?,?,?,?,?)",
      recipient,
      id,
      kind,
      wish,
      now,
      profile(recipient).alerts,
    );
    affected.add(recipient);
  }
  function change() {
    const self = profile(id);
    check(self);
    if (action === "profile") {
      const changed = updateProfile(db, id, b, self);
      if (!self.private && b.private)
        write(
          "DELETE FROM holds WHERE expires<9007199254740991 AND owner=? AND holder NOT IN (SELECT src FROM follows WHERE dst=? AND approved=1)",
          id,
          id,
        );
      followers(id).forEach((uid) => affected.add(uid));
      if (!b.private) write("UPDATE follows SET approved=1 WHERE dst=?", id);
      return changed;
    } else if (action === "preferences") {
      check(typeof b.enabled === "boolean");
      write("UPDATE profiles SET alerts=? WHERE id=?", +b.enabled, id);
    } else if (action === "seen") {
      check(b.all === true || Number.isSafeInteger(b.event));
      if (b.all === true)
        write("UPDATE updates SET seen=1 WHERE recipient=?", id);
      else
        write(
          "UPDATE updates SET seen=1 WHERE recipient=? AND id=?",
          id,
          b.event,
        );
    } else {
      check(target, "Choose another person.");
      affected.add(to);
      if (action === "follow") {
        check(!edge(id, to), "Already following.");
        write(
          "INSERT INTO follows VALUES(?,?,?,?)",
          id,
          to,
          target.private ? 0 : 1,
          now,
        );
        event(to, "followed");
      } else if (action === "unfollow") {
        if (target.private)
          write(
            "DELETE FROM holds WHERE expires<9007199254740991 AND holder=? AND owner=?",
            id,
            to,
          );
        check(
          write("DELETE FROM follows WHERE src=? AND dst=?", id, to).changes,
        );
      } else {
        check(
          action === "share" &&
            self.private &&
            edge(to, id) &&
            typeof b.enabled === "boolean",
          "Choose a follower of your private profile.",
        );
        write(
          "UPDATE follows SET approved=? WHERE src=? AND dst=?",
          +b.enabled,
          to,
          id,
        );
        if (!b.enabled)
          write(
            "DELETE FROM holds WHERE expires<9007199254740991 AND owner=? AND holder=?",
            id,
            to,
          );
      }
    }
  }
  function publish() {
    for (const uid of ids(
      "SELECT src AS id FROM connections WHERE dst=? AND approved=1",
      id,
    ))
      event(
        uid,
        action === "add" ? "added" : "updated",
        action === "add"
          ? list(id).items.at(-1).id
          : action === "edit"
            ? b.item
            : null,
      );
  }
  let wishlistVisible = allowed;
  const cards = new Map();
  function card(uid) {
    if (cards.has(uid)) return cards.get(uid);
    const {
      username,
      name,
      bio,
      avatar,
      picture,
      created,
      private: locked,
    } = profile(uid);
    const relation = edge(id, uid);
    const value = {
      id: uid,
      username,
      name,
      bio: allowed(uid) ? bio : "",
      avatar,
      picture,
      created,
      private: !!locked,
      followers: followers(uid).filter((other) => uid === id || allowed(other))
        .length,
      following: following(uid).filter((other) => uid === id || allowed(other))
        .length,
      wishes: wishlistVisible(uid) ? list(uid).items.length : null,
      relation: relation ? "following" : "none",
      shared: !!edge(uid, id)?.approved,
    };
    cards.set(uid, value);
    return value;
  }
  function snapshot(visible = allowed) {
    wishlistVisible = visible;
    const q = b.search ?? "",
      limit = b.limit ?? 15,
      visit = b.visit || id;
    check(
      typeof q === "string" &&
        q.length <= 64 &&
        Number.isInteger(limit) &&
        limit >= 1 &&
        limit <= 1000 &&
        typeof visit === "string" &&
        profile(visit),
    );
    const term = q.trim().replace(/^@/, "").toLowerCase();
    check(!term.includes("\0"), "Invalid search.");
    const rank =
      " ORDER BY username=? DESC, instr(lower(username),?)=1 DESC,name LIMIT 30";
    const found =
      Array.from(term).length >= 3
        ? ids(
            "SELECT id FROM members WHERE id<>? AND searchId IN (SELECT rowid FROM people_search WHERE people_search MATCH ?)" +
              rank,
            id,
            '"' + term.replaceAll('"', '""') + '"',
            term,
            term,
          )
        : ids(
            "SELECT id FROM members WHERE id<>? AND (instr(foldName(name),?) OR instr(lower(username),?))" +
              rank,
            id,
            term,
            term,
            term,
            term,
          );
    const feed = all(
      `SELECT u.* FROM member_updates u WHERE recipient=? AND (kind NOT IN ('added','updated') OR EXISTS(SELECT 1 FROM follows WHERE src=? AND dst=u.actor AND approved=1)) ORDER BY id DESC LIMIT ?`,
      id,
      id,
      limit + 1,
    );
    const alerts = all(
      `SELECT u.* FROM member_updates u WHERE recipient=? AND notify=1 AND (kind NOT IN ('added','updated') OR EXISTS(SELECT 1 FROM follows WHERE src=? AND dst=u.actor AND approved=1)) ORDER BY id DESC LIMIT ?`,
      id,
      id,
      limit + 1,
    );
    function project(e) {
      const w =
        e.wish &&
        wishlistVisible(e.actor) &&
        list(e.actor).items.find((i) => i.id === e.wish);
      return {
        id: e.id,
        actor: card(e.actor),
        kind: e.kind,
        at: e.at,
        read: !!e.seen,
        title: w?.name,
        photo: w?.photo,
      };
    }
    return {
      self: card(id),
      viewed: card(visit),
      alerts: !!profile(id).alerts,
      found: found.map(card),
      search: term,
      followers: allowed(visit)
        ? followers(visit)
            .filter((uid) => visit === id || allowed(uid))
            .map(card)
        : [],
      following: allowed(visit)
        ? following(visit)
            .filter((uid) => visit === id || allowed(uid))
            .map(card)
        : [],
      feed: feed.slice(0, limit).map(project),
      notifications: alerts.slice(0, limit).map(project),
      moreFeed: feed.length > limit,
      moreAlerts: alerts.length > limit,
      unread: one(
        "SELECT count(*) AS n FROM member_updates u WHERE recipient=? AND seen=0 AND notify=1 AND (kind NOT IN ('added','updated') OR EXISTS(SELECT 1 FROM follows WHERE src=? AND dst=u.actor AND approved=1))",
        id,
        id,
      ).n,
    };
  }
  return {
    change,
    publish,
    snapshot,
    allowed,
    profile,
    following: () => following(id),
    followers,
  };
}
