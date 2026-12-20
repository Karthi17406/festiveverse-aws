import { Rejection } from "./rooms.mjs";
function check(ok, message) {
  if (!ok) throw new Rejection(message);
}
export function normalizeUsername(value) {
  check(
    typeof value === "string" && /^[a-zA-Z0-9_]{3,40}$/.test(value.trim()),
    "Username must have 3–40 letters, numbers or underscores.",
  );
  check(
    !/^user_[a-f0-9]{32}$/i.test(value.trim()),
    "Choose a personal username.",
  );
  return value.trim().toLowerCase();
}
export function available(db, value, owner = "") {
  const username = normalizeUsername(value);
  check(
    !db
      .prepare("SELECT 1 FROM profiles WHERE username=? AND id<>?")
      .get(username, owner),
    "Username taken. Choose another username.",
  );
  return username;
}
function details(b) {
  const { name, avatar = "Evergreen", picture = "", bio = "" } = b;
  check(
    typeof name === "string" && name.trim() && name.length <= 32,
    "Enter a display name up to 32 characters.",
  );
  check(
    typeof bio === "string" && bio.length <= 160,
    "Keep the bio under 161 characters.",
  );
  check(
    ["Cranberry", "Evergreen", "Blueberry", "Honey"].includes(avatar),
    "Select an avatar.",
  );
  check(
    typeof picture === "string" &&
      (!picture ||
        (picture.length <= 32000 &&
          /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(picture))),
    "Choose a smaller profile picture.",
  );
  check(typeof b.private === "boolean", "Select a visibility setting.");
  return [name.trim(), bio.trim(), avatar, picture, +b.private];
}
export function createProfile(db, id, name, username, fields = {}) {
  const values = details({ private: false, ...fields, name });
  db.prepare(
    "INSERT INTO profiles(id,username,name,bio,avatar,picture,private,created) VALUES(?,?,?,?,?,?,?,?)",
  ).run(id, available(db, username), ...values, Date.now());
}
export function updateProfile(db, id, b, self) {
  const values = details({ ...b, picture: b.picture ?? self.picture });
  db.prepare(
    "UPDATE profiles SET username=?,name=?,bio=?,avatar=?,picture=?,private=? WHERE id=?",
  ).run(available(db, b.username, id), ...values, id);
  // Keep live room snapshots aligned without rewriting historical messages.
  if (self.name === values[0]) return [];
  const changed = [];
  for (const { pk, data } of db
    .prepare(
      "SELECT pk,data FROM records WHERE pk GLOB 'room:*' AND ttl>unixepoch()",
    )
    .all()) {
    const room = JSON.parse(data);
    const member = [...room.members, ...(room.pending ?? [])].find(
      (m) => m.id === id,
    );
    if (!member) continue;
    member.name = values[0];
    room.rev++;
    db.prepare("UPDATE records SET data=?,rev=? WHERE pk=?").run(
      JSON.stringify(room),
      room.rev,
      pk,
    );
    changed.push(room);
  }
  return changed;
}
export function validRegistration(u) {
  return !!(
    u &&
    typeof u.id === "string" &&
    u.id &&
    typeof u.name === "string" &&
    u.name.trim() &&
    typeof u.email === "string" &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email) &&
    Number.isInteger(u.rev) &&
    u.rev > 0 &&
    ((u.pk === "account:" + u.email.toLowerCase() &&
      /^[a-f0-9]{32}$/.test(u.salt) &&
      /^[a-f0-9]{128}$/.test(u.digest)) ||
      (u.pk === "account:cognito:" + u.id &&
        /^https:\/\/cognito-idp\.ap-southeast-2\.amazonaws\.com\/ap-southeast-2_[a-zA-Z0-9]+$/.test(
          u.issuer,
        ))) &&
    !u.deleted &&
    !u.deletedAt &&
    !u.disabled &&
    !u.disabledAt &&
    u.active !== false &&
    u.complete !== false &&
    u.completed !== false &&
    (!u.status || u.status === "active")
  );
}
export function completeProfile(sql, id, value) {
  const account = sql
    .prepare("SELECT name FROM registrations WHERE id=?")
    .get(id);
  check(account, "Sign in with a registered account.");
  const existing = sql
    .prepare("SELECT username FROM profiles WHERE id=?")
    .get(id);
  const username = available(sql, value, id);
  if (!existing) createProfile(sql, id, account.name, username);
  else {
    check(
      existing.username === "user_" + id.replaceAll("-", ""),
      "Profile already complete.",
    );
    check(
      sql
        .prepare("UPDATE OR IGNORE profiles SET username=? WHERE id=?")
        .run(username, id).changes,
      "Username taken.",
    );
  }
}
