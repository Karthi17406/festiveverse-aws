import { fixture, enterGame } from "./scripts/account-fixture.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 960, height: 600 } });
  const fail = (error) => {
    console.error(error);
    process.exitCode = 1;
  };
  p.on("pageerror", fail);
  p.on("response", (r) => {
    if (r.status() >= 400) fail(r.url());
  });
  p.on("console", (m) => {
    if (m.type() === "error") fail(m.text());
  });
  await fixture(p);
  await p.goto(process.env.FV_URL || "http://127.0.0.1:5173");
  await p.waitForSelector(".done", { state: "attached", timeout: 10000 });
  await p.waitForTimeout(3000);
  await p.screenshot({ path: "/tmp/fv.png" });
  await p.click('[aria-label="Play music"]');
  await p.click('[aria-label="Mute music"]');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: "/tmp/fvm.png" });
  await enterGame(p);
  await p.waitForTimeout(2800);
  await p.screenshot({ path: "/tmp/mobile.png" });
  await p.setViewportSize({ width: 1000, height: 600 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: "/tmp/game.png" });
  const state = () =>
    p.evaluate(async () => {
      const { usePlayer } = await import(
        performance
          .getEntriesByType("resource")
          .find((r) => r.name.includes("/src/world/player.ts")).name
      );
      return usePlayer.getState();
    });
  console.log("spawn", await state());
  for (const direction of ["north", "east", "south", "west"]) {
    await p.waitForTimeout(540);
    await p.screenshot({ path: "/tmp/" + direction + ".png" });
    await p.mouse.move(350, 290);
    await p.mouse.down();
    await p.mouse.move(612, 290, { steps: 6 });
    await p.mouse.up();
  }
  await p.waitForTimeout(600);
  if (process.env.BOOTS) {
    await p.keyboard.down("w");
    await p.waitForTimeout(3000);
    await p.keyboard.up("w");
    await p.mouse.move(350, 190);
    await p.mouse.down();
    await p.mouse.move(350, 350, { steps: 9 });
    await p.mouse.up();
    await p.mouse.wheel(0, -530);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: "/tmp/tracks.png" });
  }
  if (process.env.VIEWS_ONLY) {
    await b.close();
    process.exit(process.exitCode || 0);
  }
  const reachable = await p.evaluate(async () => {
    const { blocked, places } = await import(
      performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/src/world/layout.ts")).name
    );
    const q = [[0, 76]],
      seen = new Set();
    for (let i = 0; i < q.length; i++) {
      const [x, z] = q[i];
      for (const [a, b] of [
        [x + 1, z],
        [x - 1, z],
        [x, z + 1],
        [x, z - 1],
      ]) {
        const id = a * 700 + b;
        if (seen.has(id) || Math.abs(a) > 260 || Math.abs(b) > 260) continue;
        seen.add(id);
        if (!blocked(a, b)) q.push([a, b]);
      }
    }
    const { sites } = await import("/backend/huntSites.mjs");
    for (const [sx, sz] of sites.flat())
      if (!q.some(([x, z]) => x === sx && z === sz))
        throw Error("Unreachable treasure " + [sx, sz]);
    return places
      .filter((l) => q.some(([x, z]) => Math.hypot(l.x - x, l.z - z) < 8))
      .map((l) => l.name);
  });
  console.log("Accessible from spawn", reachable);
  assert.equal(reachable.length, 7);

  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await p.waitForTimeout(660);
  assert.equal((await state()).action, "Run");
  await p.keyboard.press("Space");
  await p.waitForTimeout(280);
  assert.equal((await state()).action, "Jump");
  await p.waitForTimeout(8550);
  await p.keyboard.up("w");
  await p.keyboard.up("Shift");
  await p.waitForTimeout(500);
  const plaza = await state();
  assert.ok(plaza.z >= 6.29 && plaza.z < 6.65);
  await p.keyboard.press("e");
  await p.waitForTimeout(100);
  assert.equal((await state()).panel, "Christmas Plaza");
  await p.keyboard.press("Escape");
  for (let i = 0; i < 4; i++) {
    await p.mouse.move(350, 290);
    await p.mouse.down();
    await p.mouse.move(612, 290, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(530);
    await p.screenshot({ path: "/tmp/view" + i + ".png" });
  }
  await p.mouse.wheel(0, -250);
  const orbit = await state();
  console.log("orbit", orbit);
  assert.ok(
    Math.abs(orbit.z - plaza.z) < 0.1 &&
      Math.abs(orbit.cameraYaw + Math.PI * 4) < 0.03,
  );

  await p.mouse.move(350, 290);
  await p.mouse.down();
  await p.mouse.move(611, 290, { steps: 6 });
  await p.mouse.up();
  await p.waitForTimeout(600);
  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await p.waitForTimeout(1070);
  await p.keyboard.up("w");
  await p.keyboard.down("a");
  await p.waitForTimeout(790);
  await p.keyboard.up("a");
  await p.keyboard.down("w");
  console.log(
    "travel FPS, p95 ms, max ms, buffer width",
    await p.evaluate(
      () =>
        new Promise((resolve) => {
          let start = performance.now(),
            last = start,
            times = [];
          function frame(t) {
            times.push(t - last);
            last = t;
            if (t - start < 12000) return requestAnimationFrame(frame);
            times.sort((a, b) => a - b);
            resolve([
              (times.length * 1000) / (t - start),
              times[Math.floor(times.length * 0.95)],
              Math.max(...times),
              document.querySelector("canvas").width,
            ]);
          }
          requestAnimationFrame(frame);
        }),
    ),
  );
  async function untilX(x) {
    const until = Date.now() + 18000;
    while ((await state()).x < x) {
      if (Date.now() > until)
        throw new Error(
          "Could not reach " + x + " from " + JSON.stringify(await state()),
        );
      await p.waitForTimeout(70);
    }
  }
  await untilX(134);
  await p.screenshot({ path: "/tmp/bridge.png" });
  await untilX(145);
  const bridge = await state();
  console.log("Bridge crest", bridge.x, bridge.z, bridge.y);
  assert.ok(bridge.y > 0.5 && bridge.y < 0.56);
  await untilX(235);

  await p.keyboard.up("w");
  await p.keyboard.up("Shift");
  await p.waitForTimeout(450);
  const destination = await state();
  console.log("destination", destination);
  await p.screenshot({ path: "/tmp/arena.png" });
  assert.equal(destination.near, "Frost Arena");
  const map = await p
    .locator("aside.compass svg > g")
    .first()
    .getAttribute("transform");
  const [mx, mz] = map
    .match(/translate\(([^)]+)\)/)[1]
    .split(" ")
    .map(Number);
  assert.ok(
    Math.abs(mx + destination.x) < 0.1 && Math.abs(mz + destination.z) < 0.1,
  );

  await p.keyboard.press("e");
  await p
    .getByRole("dialog", { name: "Frost Arena" })
    .waitFor({ timeout: 2000 });
  await p.keyboard.press("Escape");
  await p.click("[aria-label=Settings]");
  const level = p.getByRole("slider", { name: "Wind and water volume" });
  await level.focus();
  await level.press("Home");
  assert.equal(await level.inputValue(), "0");
  await level.press("End");
  assert.equal(await level.inputValue(), "1");
  for (const name of ["Low", "High", "Ultra", "Medium"])
    await p.getByRole("button", { name, exact: true }).click();
  await p.keyboard.press("Escape");
  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await p.waitForTimeout(11200);
  await p.keyboard.up("w");
  await p.keyboard.up("Shift");
  await p.waitForTimeout(600);
  const ridge = await state();
  const expected = await p.evaluate(async ({ x, z }) => {
    const { ground } = await import(
      performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/src/world/layout.ts")).name
    );
    return ground(x, z);
  }, ridge);
  console.log("Outer terrain", ridge.x, ridge.z, ridge.y);
  assert.ok(Math.abs(ridge.y - expected - 0.025) < 0.03);
  await p.screenshot({ path: "/tmp/ridge.png" });
  await p.click("[aria-label=Menu]");
  await p.getByText("Back to title").click();
} finally {
  await b.close();
}
