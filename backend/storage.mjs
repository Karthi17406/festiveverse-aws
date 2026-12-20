import { initParties } from "./parties.mjs";
import { migrateSocial } from "./social.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

// Same get / conditional put / atomic take contract as the DynamoDB adapter.
export function sqlite(
  file = process.env.FV_DATABASE ||
    join(homedir(), ".festiveverse", "local.sqlite"),
) {
  if (file !== ":memory:")
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records(pk TEXT PRIMARY KEY,rev INTEGER,ttl INTEGER,data TEXT NOT NULL)",
  );
  migrateSocial(db);
  initParties({ sql: db });
  const read = db.prepare("SELECT data FROM records WHERE pk=?");
  const remove = db.prepare("DELETE FROM records WHERE pk=? RETURNING data");
  const insert = db.prepare("INSERT OR IGNORE INTO records VALUES(?,?,?,?)");
  const replace = db.prepare("INSERT OR REPLACE INTO records VALUES(?,?,?,?)");
  const update = db.prepare(
    "UPDATE records SET rev=?,ttl=?,data=? WHERE pk=? AND rev=?",
  );
  const collect = db.prepare("DELETE FROM records WHERE ttl <= unixepoch()");
  const parse = (row) => row && JSON.parse(row.data);
  collect.run();
  const timer = setInterval(() => collect.run(), 60000).unref();
  return {
    sql: db,
    transaction(run) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = run();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    get: (k) => parse(read.get(k)),
    take: (k) => parse(remove.get(k)),
    put(item, rev) {
      const { pk, rev: v = 0, ttl = null } = item,
        body = JSON.stringify(item);
      return (
        (rev
          ? update.run(v, ttl, body, pk, rev)
          : (rev === 0 ? insert : replace).run(pk, v, ttl, body)
        ).changes === 1
      );
    },
    close() {
      clearInterval(timer);
      db.close();
    },
  };
}
