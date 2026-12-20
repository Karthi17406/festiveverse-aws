import { randomBytes } from "node:crypto";
import { hash } from "./accounts.mjs";
import { Rejection } from "./rooms.mjs";

const now = () => Math.floor(Date.now() / 1000);
function seconds(value, fallback) {
  const n = Number(value ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1)
    throw Error("Invalid session duration");
  return n;
}

export function browserSessions(db, env) {
  const lifetime = seconds(env.FV_SESSION_SECONDS, 30 * 86400);
  const accessLife = seconds(env.FV_ACCESS_SECONDS, 900);
  const secure =
    process.env.NODE_ENV === "production" || env.FV_SECURE_COOKIE === "true";
  const name = secure ? "__Host-fv" : "fv-session";
  function cookie(res, token) {
    res.setHeader(
      "Set-Cookie",
      name +
        "=" +
        token +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
        (token ? lifetime : 0) +
        (secure ? "; Secure" : ""),
    );
  }
  function read(req) {
    const value = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(name + "="))
      ?.slice(name.length + 1);
    return /^[a-f0-9]{64}$/.test(value ?? "") ? value : "";
  }
  function access(req, token) {
    const proof = req.headers.authorization;
    if (!token || !proof) return;
    const row = db.get("access:" + hash(proof));
    if (row?.ttl > now() && row.owner === hash(token)) return row;
  }
  function requireAccess(req, token) {
    if (!access(req, token)) throw new Rejection("Session unavailable");
  }
  function restore(req, token, user) {
    if (!user) return null;
    const current = access(req, token);
    if (current && current.ttl > now() + 30)
      return {
        user,
        serverTime: now(),
        access: req.headers.authorization,
        expires: current.ttl,
      };
    const key = randomBytes(32).toString("hex");
    const ttl = Math.min(user.exp, now() + accessLife);
    db.put({ pk: "access:" + hash(key), owner: hash(token), ttl });
    return { user, serverTime: now(), access: key, expires: ttl };
  }
  return { lifetime, cookie, read, requireAccess, restore };
}
