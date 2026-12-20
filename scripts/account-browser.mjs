import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { fixture } from "./account-fixture.mjs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  const click = (text) =>
    p.getByRole("button", { name: text, exact: true }).click();
  const submit = () => p.click(".primary");
  const fill = (name, value) => p.fill("[name=" + name + "]", value);
  const enter = async () => {
    await p.goto("http://127.0.0.1:5173/");
    await p.click(".enter");
  };
  await enter();
  await p.waitForSelector("form");
  assert(!(await p.locator("main.inside").count()));
  if (await p.locator(".primary").isDisabled())
    console.log("Missing config locked");
  await click("Look around as guest");
  await p.waitForSelector("main.inside");
  await p.click("[aria-label=Menu]");
  assert.equal(await p.getByText("Celebration lobby").count(), 0);
  await click("Leave guest mode");
  await p.waitForSelector("form");
  console.log("Guest village entry and exit passed");
  await fixture(p);
  await enter();
  await click("Create account");
  await fill("email", "robin@example.test");
  await fill("name", "Robin");
  await fill("username", "robin");
  const password = "Fixture1234!";
  await fill("password", password);
  await submit();
  await click("Resend code");
  await fill("code", "123456");
  await submit();
  await click("Forgot password?");
  await submit();
  await fill("code", "234567");
  await fill("password", password);
  await submit();
  await fill("password", "wrong");
  await submit();
  await p.waitForSelector("[role=alert]");
  await fill("password", password);
  await submit();
  await p.waitForSelector(".preview canvas");
  await click("Rotate right");
  const canvas = p.locator(".preview canvas");
  await p.waitForTimeout(600);
  const before = await canvas.screenshot();
  await click("Cranberry");
  await p.waitForTimeout(600);
  assert(!(await canvas.screenshot()).equals(before));
  await p.setViewportSize({ width: 375, height: 667 });
  await p.screenshot({ path: "/tmp/wardrobe.png" });
  await click("Continue");
  await p.getByRole("button", { name: "Create Private Room" }).waitFor();
  await p.reload();
  await p.waitForSelector(".preview canvas");
  await click("Continue");
  await p.getByRole("button", { name: "Create Private Room" }).waitFor();
  await click("Sign out");
  await p.waitForSelector("form");
  await enter();
  await p.waitForSelector("form");
  assert.equal(
    await p.evaluate(() => document.querySelector(".gateway").scrollWidth),
    375,
  );
  console.log(
    "Fixture flows, error, preview, lobby, restore, sign out and mobile width passed",
  );
} finally {
  await browser.close();
}
