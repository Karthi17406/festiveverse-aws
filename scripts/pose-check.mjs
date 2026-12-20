// Pass a local full-body image. The fixture stays in this process and the test tab.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const image = readFileSync(process.argv[2]).toString("base64");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.route("**/inference-check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<div data-feed="test"><video muted autoplay playsinline></video></div>',
    }),
  );
  await page.goto("http://127.0.0.1:5173/inference-check");
  const result = await page.evaluate(async (image) => {
    const { trackDance } = await import("/src/photos/motion.ts");
    const img = new Image();
    img.src = "data:image/jpeg;base64," + image;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    const timer = setInterval(() => ctx.drawImage(img, 0, 0), 50);
    const video = document.querySelector("video");
    video.srcObject = c.captureStream(20);
    await video.play();
    const live = { motion: {}, face: { current: true }, crop: {} };
    const stop = new AbortController();
    let status = "",
      count = 0;
    await trackDance(
      "test",
      live,
      (msg) => {
        status = msg;
        count++;
      },
      stop.signal,
    );
    await new Promise((r) => setTimeout(r, 2200));
    const angles = live.motion.current;
    stop.abort();
    clearInterval(timer);
    video.srcObject.getTracks().forEach((t) => t.stop());
    return {
      status,
      count,
      valid: angles?.length === 24 && angles.every(Number.isFinite),
      arms: angles && Math.abs(angles[0]) + Math.abs(angles[2]),
      cleared: !live.motion.current,
    };
  }, image);
  console.log(result);
  assert(
    result.valid &&
      result.cleared &&
      result.count > 1 &&
      result.arms > 1 &&
      result.status === "Tracking active",
  );
} finally {
  await browser.close();
}
