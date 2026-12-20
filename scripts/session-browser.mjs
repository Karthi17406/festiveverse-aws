import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const dir = mkdtempSync(join(tmpdir(), "fv-browser-"));
process.env.FV_DATABASE = join(dir, "db.sqlite");
process.env.VITE_BACKEND = "local";
process.env.FV_ACCESS_SECONDS = "2";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5293, open: false },
});
const launch = () =>
  chromium.launchPersistentContext(join(dir, "chrome"), { channel: "chrome" });
const pass = randomUUID() + "A1!";
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const origin = new URL(base).origin;
  const request = (
    op,
    fields = {},
    cookie = "",
    authorization = "",
    source = origin,
    path = "auth",
  ) =>
    fetch(base + "local/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: source,
        cookie,
        authorization,
      },
      body: JSON.stringify({ op, ...fields }),
    });
  for (const name of ["Alice", "Bobby"]) {
    const result = await request("register", {
      name,
      username: name,
      email: name + "@example.test",
      password: pass,
      avatar: "Honey",
    });
    assert.ok(result.ok, await result.text());
  }
  browser = await launch();
  let p = await browser.newPage();
  const login = async (name) => {
    await p.fill("[name=email]", name + "@example.test");
    await p.fill("[name=password]", pass);
    await p.click(".primary");
    await p
      .getByText("@" + name.toLowerCase(), { exact: false })
      .first()
      .waitFor();
  };
  const restored = async (page) => {
    await page
      .getByText(/@alice/)
      .first()
      .waitFor();
    assert.equal(await page.locator("form").count(), 0);
    assert.equal(
      await page.evaluate(() => document.cookie.includes("fv-session")),
      false,
    );
  };
  await p.goto(base);
  await p.click(".enter");
  await login("Alice");
  const [cookie] = await browser.cookies(base);
  assert(
    cookie.httpOnly &&
      cookie.sameSite === "Strict" &&
      cookie.expires > Date.now() / 1000 + 29 * 86400,
  );
  const header = cookie.name + "=" + cookie.value;
  const proof = await (await request("session", {}, header)).json();
  assert(!JSON.stringify(proof).includes(cookie.value));
  assert.equal(
    (
      await request(
        "logout",
        { id: proof.user.id },
        header,
        "",
        "https://foreign.invalid",
      )
    ).status,
    403,
  );
  await p.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector("input[name=password]"))
        window.loginFlashed = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await p.reload();
  await restored(p);
  assert.equal(await p.evaluate(() => Boolean(window.loginFlashed)), false);
  await p.close();
  p = await browser.newPage();
  await p.goto(base);
  await restored(p);
  await browser.close();
  browser = await launch();
  p = await browser.newPage();
  await p.goto(base);
  await restored(p);
  const other = await browser.newPage();
  await other.goto(base);
  await restored(other);
  await p.waitForTimeout(2200);
  const protectedPost = async (c, a) =>
    request("profile", { coat: "Honey" }, c, a, origin, "rooms");
  assert.equal((await protectedPost(header, proof.access)).status, 403);
  await p.getByRole("button", { name: "Continue", exact: true }).click();
  await p.getByText("Celebration lobby", { exact: true }).waitFor();
  const renewed = await (await request("session", {}, header)).json();
  assert.equal(renewed.user.exp, proof.user.exp);
  assert.notEqual(renewed.access, proof.access);
  assert.equal((await protectedPost(header, renewed.access)).status, 200);
  const privateRoom = await (
    await request(
      "create",
      { name: "Alice private room", coat: "Honey" },
      header,
      renewed.access,
      origin,
      "rooms",
    )
  ).json();
  assert.ok(privateRoom.code);
  await p.getByRole("button", { name: "Sign out" }).click();
  await Promise.all([p, other].map((page) => page.waitForSelector("form")));
  assert.equal(await (await request("session", {}, header)).json(), null);
  await login("Bobby");
  await other
    .getByText(/@bobby/)
    .first()
    .waitFor();
  for (const page of [p, other])
    assert(!/alice/i.test(await page.locator("body").innerText()));
  const [next] = await browser.cookies(base);
  assert.equal(
    (await protectedPost(next.name + "=" + next.value, renewed.access)).status,
    403,
  );
  const newHeader = next.name + "=" + next.value;
  const bob = await (await request("session", {}, newHeader)).json();
  const rooms = await request(
    "memberships",
    {},
    newHeader,
    bob.access,
    origin,
    "rooms",
  );
  assert.deepEqual(await rooms.json(), []);
  assert.equal(
    (
      await request(
        "resume",
        { code: privateRoom.code },
        newHeader,
        bob.access,
        origin,
        "rooms",
      )
    ).status,
    403,
  );
  console.log(
    "Registration, login, cookie flags, CSRF, refresh, tab reopen, Chrome restart, expiry, renewal, revocation, cross-tab logout and account isolation passed",
  );
} finally {
  await browser?.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
