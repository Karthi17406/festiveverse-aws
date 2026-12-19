// Exercise pre-username accounts against an isolated database, including a real server restart.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { sqlite } from "../backend/storage.mjs";
import { accounts } from "../backend/accounts.mjs";
import { wonder } from "../backend/wonder.mjs";
const file = join(mkdtempSync(join(tmpdir(), "fv-onboard-")), "test.sqlite");
const db = sqlite(file);
const { auth } = accounts(db, () => {});
const email = "legacy@example.test",
  password = randomUUID() + "A1!";
await auth({
  op: "register",
  name: "Winter",
  username: "old_winter",
  bio: "Winter walker",
  email,
  password,
});
const { user } = await auth({ op: "login", email, password });
wonder(
  db,
  user.id,
  { action: "add", version: 0, name: "Blue scarf" },
  () => {},
);
db.sql
  .prepare("UPDATE profiles SET username=? WHERE id=?")
  .run("user_" + user.id.replaceAll("-", ""), user.id);
db.close();
process.env.FV_DATABASE = file;
process.env.VITE_BACKEND = "local";
async function start() {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5287, strictPort: true, open: false },
  });
  await server.listen();
  return server;
}
let server = await start();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto(server.resolvedUrls.local[0]);
  await p.click(".enter");
  await p.fill("[name=email]", email);
  await p.fill("[name=password]", password);
  await p.click(".primary");
  await p.getByText("Finish your FestiveVerse profile").waitFor();
  await p.fill("[name=username]", "winter_walker");
  await click("Save username");
  await click("Continue");
  await click("Enter Village");
  await click("Menu");
  await click("My wishlist");
  await p.getByText("Blue scarf").waitFor();
  assert.equal(await p.locator("[name=username]").count(), 0);
  await p.goto("about:blank");
  await server.close();
  server = await start();
  await p.goto(server.resolvedUrls.local[0]);
  await p.click(".enter");
  await click("Open my profile");
  await p.getByText("@winter_walker", { exact: true }).waitFor();
  await p.getByText("Winter walker", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "One-time main-account completion, existing wish, mobile profile and server restart passed",
  );
} finally {
  await browser.close();
  await server.close();
}
