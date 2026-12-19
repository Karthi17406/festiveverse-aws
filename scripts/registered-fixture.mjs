// Test-only identities for protocol fixtures with stable socket IDs.
import { randomBytes, scryptSync } from "node:crypto";
import { createProfile } from "../backend/profiles.mjs";
export function fixtureAccount(id, name) {
  const email = id.toLowerCase() + "@example.test",
    salt = randomBytes(16).toString("hex");
  return {
    pk: "account:" + email,
    id,
    name,
    email,
    rev: 1,
    salt,
    digest: scryptSync(randomBytes(32), salt, 64).toString("hex"),
  };
}
export function registerFixture(db, id, name) {
  const account = fixtureAccount(id, name);
  db.transaction(() => {
    db.put(account, 0);
    createProfile(db.sql, id, name, name);
  });
}
