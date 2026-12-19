import { fixture, enterGame } from "./account-fixture.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 600 },
  });
  page.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  await page.route("**/src/world/camera.ts*", async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const body = code.replace(
      /camera\.lookAt\(/,
      "window.sample = {selected:input.radius, distance:camera.position.distanceTo(target),yaw,pitch,fov:camera.fov, x:target.x,z:target.z}; camera.lookAt(",
    );
    await route.fulfill({ response, body });
  });
  await fixture(page);
  await page.goto("http://127.0.0.1:5173/");
  await enterGame(page);
  await page.waitForFunction(() => window.sample, undefined, { timeout: 5000 });
  const rotate = async (seconds, turns, vertical = false) =>
    page.evaluate(
      async ({ seconds, turns, vertical }) => {
        const canvas = document.querySelector("canvas");
        const event = (type, x, y) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 1,
              button: 0,
              clientX: x,
              clientY: y,
            }),
          );
        const start = performance.now(),
          samples = [];
        while (true) {
          await new Promise(requestAnimationFrame);
          const fraction = Math.min(
            (performance.now() - start) / 1000 / seconds,
            1,
          );
          event(
            "pointermove",
            500 + ((turns * 2 * Math.PI) / 0.006) * fraction,
            300 + (vertical ? 130 * Math.sin(fraction * Math.PI * 6) : 0),
          );
          samples.push(window.sample);
          if (fraction === 1) break;
        }
        return {
          frames: samples.length,
          first: samples[0],
          last: samples.at(-1),
          min: samples.reduce((a, b) => (a.distance < b.distance ? a : b)),
          max: Math.max(...samples.map((s) => s.distance)),
          preferred: [...new Set(samples.map((s) => s.selected))],
          fov: [...new Set(samples.map((s) => s.fov))],
        };
      },
      { seconds, turns, vertical },
    );
  async function spin(seconds, turns, vertical = false) {
    await page.mouse.move(500, 300);
    await page.mouse.down();
    const stats = await rotate(seconds, turns, vertical);
    await page.mouse.up();
    await page.waitForTimeout(500);
    const settled = await page.evaluate(() => window.sample.yaw);
    assert.ok(Math.abs(settled - stats.first.yaw + turns * 2 * Math.PI) < 0.01);
    console.log(JSON.stringify(stats));
    return stats;
  }
  await page.mouse.move(500, 300);
  // The 19 m orbit physically intersects the tree at (-11,91).
  // Verify the selected radius stays fixed and the lens recovers.
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(2200);
  const obstructed = await spin(5, 1);
  assert.deepEqual(obstructed.preferred, [19]);
  assert.ok(obstructed.min.distance > 17 && obstructed.min.distance < 19);
  await page.waitForTimeout(1600);
  assert.ok(
    Math.abs((await page.evaluate(() => window.sample.distance)) - 19) < 0.001,
  );
  // Deliberately zoom in and back out to the clear 14.5 m orbit.
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(2000);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(2300);
  const duration = process.env.SHORT ? 4 : 30;
  const turns = process.env.SHORT ? 1 : 5;
  const results = [];
  results.push(await spin(duration, turns));
  results.push(await spin(duration, -turns));
  results.push(await spin(5, 1, true));
  for (const run of [false, true]) {
    if (run) await page.keyboard.down("Shift");
    await page.keyboard.down("w");
    results.push(await spin(5, 2));
    await page.keyboard.up("w");
    if (run) await page.keyboard.up("Shift");
  }
  for (const r of results) {
    assert.deepEqual(r.preferred, [14.5]);
    assert.deepEqual(r.fov, [50]);
  }
  for (const r of results.slice(0, 3)) {
    assert.ok(r.min.distance > 14.499);
    assert.ok(r.max < 14.501);
  }
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(2100);
  assert.equal(await page.evaluate(() => window.sample.selected), 11.5);
} finally {
  await browser.close();
}
