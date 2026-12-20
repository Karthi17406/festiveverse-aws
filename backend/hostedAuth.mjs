import { createRemoteJWKSet, jwtVerify } from "jose";
import { randomBytes } from "node:crypto";
import { hash } from "./accounts.mjs";
import { createProfile, validRegistration } from "./profiles.mjs";
import { Rejection } from "./rooms.mjs";

export function cognitoVerifier(pool, client, keys) {
  if (
    !/^ap-southeast-2_[a-zA-Z0-9]+$/.test(pool || "") ||
    !/^[a-zA-Z0-9]{1,128}$/.test(client || "")
  )
    throw Error("Sydney Cognito pool and public client required");
  const issuer = "https://cognito-idp.ap-southeast-2.amazonaws.com/" + pool;
  const jwks =
    keys ?? createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"));
  return async (token) => {
    try {
      const { payload: p } = await jwtVerify(token, jwks, {
        issuer,
        audience: client,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp", "iat", "email", "name"],
      });
      if (
        p.token_use !== "id" ||
        p.email_verified !== true ||
        typeof p.sub !== "string" ||
        !/^[a-f0-9-]{36}$/i.test(p.sub) ||
        typeof p.email !== "string" ||
        typeof p.name !== "string" ||
        !p.name.trim() ||
        p.name.length > 32 ||
        !Number.isSafeInteger(p.exp) ||
        p.iat > Math.floor(Date.now() / 1000) + 30
      )
        throw Error();
      return p;
    } catch {
      throw new Rejection("Cognito session unavailable. Sign in again.");
    }
  };
}

// Use the immutable pool subject. Never link a local account by email.
export function exchange(db, claims, profile, token) {
  const pk = "account:cognito:" + claims.sub;
  return db.transaction(() => {
    let u = db.get(pk);
    if (!u) {
      u = {
        pk,
        id: claims.sub,
        email: claims.email,
        name: claims.name,
        issuer: claims.iss,
        rev: 1,
      };
      if (!validRegistration(u) || !db.put(u, 0))
        throw new Rejection("Invalid registration");
      if (
        profile &&
        !db.sql
          .prepare("SELECT 1 FROM profiles WHERE username=?")
          .get(String(profile.username).trim().toLowerCase())
      ) {
        const { avatar, bio, picture, private: restricted } = profile;
        createProfile(db.sql, u.id, u.name, profile.username, {
          avatar,
          bio,
          picture,
          private: restricted ?? false,
        });
      }
    }
    if (!validRegistration(u) || u.issuer !== claims.iss || u.id !== claims.sub)
      throw new Rejection("Account unavailable");
    const old = token && db.get("login:" + hash(token));
    const reuse =
      old &&
      old.account === pk &&
      old.version === u.rev &&
      old.ttl > Date.now() / 1000;
    const key = reuse ? token : randomBytes(32).toString("hex");
    if (token && !reuse) db.take("login:" + hash(token));
    if (!reuse || old.ttl < claims.exp)
      db.put({
        pk: "login:" + hash(key),
        account: pk,
        version: u.rev,
        ttl: claims.exp,
      });
    return { token: key };
  });
}
