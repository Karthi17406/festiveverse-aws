import {
  createProfile,
  available,
  completeProfile,
  validRegistration,
} from "./profiles.mjs";
import {
  randomBytes,
  randomUUID,
  randomInt,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { Rejection } from "./rooms.mjs";
const derive = promisify(scrypt);
export const hash = (s) => createHash("sha256").update(s).digest("hex");
const now = () => Math.floor(Date.now() / 1000);
const profile = (u) => ({
  coat: u.coat,
  id: u.id,
  email: u.email,
  name: u.name,
});
function check(ok, message = "Invalid email or password") {
  if (!ok) throw new Rejection(message);
}
export function accounts(db, deliver, lifetime = 30 * 86400) {
  function identity(u) {
    const social = db.sql
      .prepare(
        "SELECT username,name,created,avatar,picture,bio,private FROM members WHERE id=?",
      )
      .get(u.id);
    return {
      ...profile(u),
      ...social,
      needsProfile: !social,
      coat: db.get("player:" + u.id)?.coat ?? social?.avatar,
    };
  }
  function session(token) {
    if (!token) return null;
    const s = db.get("login:" + hash(token));
    if (!s || s.ttl <= now()) return null;
    const u = db.get(s.account);
    return validRegistration(u) && u.rev === s.version
      ? { ...identity(u), exp: s.ttl }
      : null;
  }
  async function auth(body, token) {
    let { op, email, password, name, username, code } = body;
    if (op === "availability") return { username: available(db.sql, username) };
    if (op === "completeProfile")
      return db.transaction(() => {
        const user = session(token);
        check(
          user && user.needsProfile,
          "Sign in to an account requiring completion.",
        );
        completeProfile(db.sql, user.id, username);
        return session(token);
      });
    if (op === "session") return session(token);
    if (op === "logout") {
      db.take("login:" + hash(token));
      return true;
    }
    if (typeof email === "string") email = email.trim();
    check(
      typeof email === "string" &&
        email.length <= 254 &&
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),
    );
    email = email.toLowerCase();
    const pk = "account:" + email,
      u = db.get(pk);
    if (op === "forgot") {
      if (validRegistration(u)) {
        const pin = String(randomInt(100000, 1000000));
        db.put({ pk: "reset:" + pk, pin: hash(pin), ttl: now() + 600 });
        deliver(email, pin);
      }
      return true;
    }
    check(typeof password === "string" && password.length <= 256);
    if (op === "register" || op === "reset") {
      check(
        password.length >= 12 &&
          /[A-Z]/.test(password) &&
          /[a-z]/.test(password) &&
          /\d/.test(password) &&
          /[^a-zA-Z0-9]/.test(password),
        "Use 12+ characters with upper and lower case, a number and a symbol.",
      );
      if (op === "register") {
        username = available(db.sql, username);
        check(!u, "This email is already registered. Sign in instead.");
        check(
          !u && typeof name === "string" && name.trim() && name.length <= 28,
          "Choose another email or display name.",
        );
      } else {
        const pin = db.take("reset:" + pk);
        check(
          u && pin?.ttl > now() && pin.pin === hash(String(code)),
          "Invalid code. Request a new code.",
        );
      }
      const salt = randomBytes(16).toString("hex");
      const digest = (await derive(password, salt, 64)).toString("hex");
      return db.transaction(() => {
        const id = u?.id || randomUUID();
        if (op === "register")
          createProfile(db.sql, id, name.trim(), username, {
            avatar: body.avatar,
            picture: body.picture,
            bio: body.bio,
            private: body.private === undefined ? false : body.private,
          });
        check(
          db.put(
            {
              pk,
              email,
              id,
              name: u?.name || name.trim(),
              rev: (u?.rev || 0) + 1,
              salt,
              digest,
            },
            u?.rev || 0,
          ),
          "Account changed. Try again.",
        );
        return true;
      });
    }
    check(
      op === "login" &&
        validRegistration(u) &&
        timingSafeEqual(
          await derive(password, u.salt, 64),
          Buffer.from(u.digest, "hex"),
        ),
    );
    const key = randomBytes(32).toString("hex");
    db.put({
      pk: "login:" + hash(key),
      account: pk,
      version: u.rev,
      ttl: now() + lifetime,
    });
    return {
      token: key,
      user: { ...identity(u) },
    };
  }
  return { auth, session };
}
