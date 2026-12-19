import { fixture, enterGame } from "./account-fixture.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1470, height: 842 },
  });
  page.on("pageerror", (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  // Expose only the live avatar position in this test browser for distant views.
  await page.route("**/src/world/player.ts*", async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    await route.fulfill({
      response,
      body: code.replace(
        "p.set(0, 0, 76);",
        "p.set(0, 0, 76); window.testPosition=p;",
      ),
    });
  });
  await fixture(page);
  await page.goto("http://127.0.0.1:5173/");
  await page.waitForFunction(
    () =>
      parseInt(
        document.querySelector(".loader")?.innerText.match(/\d+/)?.[0] || 0,
      ) > 5,
  );
  await page.screenshot({ path: "docs/phase4/loading.png" });
  await page.waitForSelector(".done");
  await page.screenshot({ path: "docs/phase4/intro.png" });
  await enterGame(page);
  await page.waitForFunction(() => window.testPosition, undefined, {
    timeout: 6000,
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "docs/phase4/entrance.png" });
  for (const [name, x, z] of [
    ["market", -73, 165],
    ["orchard", 137, 106],
    ["highlands", 0, -580],
    ["shore", 0, -870],
  ]) {
    const result = await page.evaluate(
      async ([x, z]) => {
        const { ground, blocked } = await import(
          performance
            .getEntriesByType("resource")
            .find((r) => r.name.includes("/src/world/layout.ts")).name
        );
        for (let i = 0; i < 35; i++) {
          if (
            Array.from({ length: 26 }, (_, n) => !blocked(x + i, z - n)).every(
              Boolean,
            )
          ) {
            window.testPosition.set(x + i, ground(x + i, z) + 0.025, z);
            return [x + i, z];
          }
        }
      },
      [x, z],
    );
    assert.ok(result, name);
    await page.keyboard.down("w");
    await page.waitForTimeout(1650);
    await page.keyboard.up("w");
    await page.waitForTimeout(500);
    const moved = await page.evaluate(() => window.testPosition.toArray());
    assert.ok(moved[2] < z - 5);
    console.log(name, result, moved);
    await page.screenshot({ path: "docs/phase4/" + name + ".png" });
  }
} finally {
  await browser.close();
}
