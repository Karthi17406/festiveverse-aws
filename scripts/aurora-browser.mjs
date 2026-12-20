import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.FV_URL || "http://127.0.0.1:5190";
const origin = new URL(base).origin;
const storage = await fetch(origin + "/local/test-storage", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: "{}",
});
assert(
  storage.ok && (await storage.json()).disposable === true,
  "Use FV_DATABASE=:memory: for browser tests. No accounts created.",
);
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const pass = randomUUID() + "A1!";
async function account(name, invite = "") {
  const p = await browser.newPage();
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await p.goto(base + "/" + invite);
  await p.click(".enter");
  await click(p, "Create account");
  await p.fill("[name=name]", name);
  await p.fill("[name=username]", name + "_" + randomUUID().slice(0, 8));
  await p.fill("[name=bio]", name + " in the village");
  await p.selectOption("[name=avatar]", "Honey");
  await p.getByText("Username available", { exact: true }).waitFor();
  p.email = randomUUID() + "@example.test";
  await p.fill("[name=email]", p.email);
  await p.fill("[name=password]", pass);
  await p.click(".primary");

  await click(p, "Continue");
  return p;
}
try {
  const a = await account("Robin");
  const creation = a.waitForResponse(
    (r) =>
      r.url().endsWith("/local/rooms") &&
      r.request().postDataJSON().op === "create",
  );
  await click(a, "Create Private Room");
  const room = await (await creation).json();
  assert.equal(room.aurora, "aurora:" + room.code);
  const headers = async (page) => {
    const s = await page.request.post(base + "/local/auth", {
      headers: { Origin: origin },
      data: { op: "session" },
    });
    return { Origin: origin, Authorization: (await s.json()).access };
  };
  const read = async (page) =>
    page.request.post(base + "/local/rooms", {
      headers: await headers(page),
      data: { op: "club", club: room.aurora, action: "read" },
    });

  const code = await a.locator("code").innerText();
  const b = await account("Holly", "#invite=" + code);
  await click(b, "Join Private Room");
  assert.equal(await b.getByText("Enter Aurora Club").count(), 0);
  assert.equal((await read(b)).status(), 403);
  await click(b, "Request entry");
  await click(a, "Admit Holly");
  for (const p of [a, b]) await click(p, "Enter Aurora Club");
  await a.getByText("Online members · 2").waitFor();
  console.log("Two independent members entered the same floor");
  await click(a, "🔥");
  await b.locator(".aurora output").waitFor();

  const wav = Buffer.alloc(44 + 8000 * 60, 128);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  for (const [p, name] of [
    [a, "Winter"],
    [b, "Summer"],
  ]) {
    await p.getByText(/Shared playlist/).click();
    await p
      .locator("summary")
      .getByText("Upload song")
      .or(p.locator("summary", { hasText: "Upload song" }))
      .first()
      .click();
    await p.locator(".aurora [name=file]").setInputFiles({
      name: name + ".wav",
      mimeType: "audio/wav",
      buffer: wav,
    });
    await p.locator(".aurora [name=rights]").check();
    await click(p, "Upload song");
    await p.getByText("Uploaded", { exact: true }).waitFor();
  }
  await a.getByText("Shared playlist · 7/10 songs").waitFor();
  assert(await b.getByRole("button", { name: /▶ Winter/ }).isDisabled());
  await a.getByRole("button", { name: /▶ Winter/ }).click();
  const position = (p) =>
    p.locator(".aurora video").evaluate((v) => v.currentTime);
  for (const p of [a, b]) {
    await p.waitForFunction(
      () => document.querySelector(".aurora video")?.currentTime > 1,
    );
  }
  const delta = Math.abs((await position(a)) - (await position(b)));
  assert(delta < 1, "sync delta " + delta);
  console.log("Shared uploads and synchronized playback", delta);
  await b.context().setOffline(true);
  await b.getByText(/Sync interrupted/).waitFor();
  await b.context().setOffline(false);
  await b.waitForFunction(
    () => document.querySelector(".aurora video")?.currentTime > 1,
  );
  assert(Math.abs((await position(a)) - (await position(b))) < 1);
  console.log("Resynchronized after offline interval");
  await click(a, "Pause");
  await b.waitForFunction(() => document.querySelector(".aurora video").paused);
  await a.getByLabel("Seek", { exact: true }).press("ArrowRight");
  await click(a, "Next");
  await b.locator(".nowPlaying strong", { hasText: "Summer" }).waitFor();
  await click(a, "Previous");
  await b.locator(".nowPlaying strong", { hasText: "Winter" }).waitFor();
  await a.getByLabel("Playback control").selectOption({ index: 1 });
  await click(b, "Pause");
  await click(a, "Play");
  for (const p of [a, b]) {
    await click(p, "Join video call");
    await click(p, "Toggle microphone");
    await click(p, "Toggle camera");
  }
  for (const p of [a, b]) {
    await p.waitForFunction(
      () =>
        document.querySelectorAll("[data-player] video").length >= 2 &&
        [...document.querySelectorAll("[data-player] video")].every(
          (v) => v.videoWidth > 0,
        ),
    );
  }
  console.log("LiveKit audio and video connected");
  await a.screenshot({ path: "/tmp/aurora-screen.png" });
  await click(b, "Leave call");
  await b.reload();
  await click(b, "Continue");
  await b.getByRole("button", { name: "Create Private Room" }).waitFor();
  assert.equal(await b.getByRole("button", { name: /^Return to / }).count(), 0);
  await b.getByLabel("Invitation code or link").fill(code);
  await click(b, "Join Private Room");
  await click(b, "Enter Aurora Club");
  await b.getByText("Shared playlist · 7/10 songs").waitFor();
  await b.waitForFunction(
    () => document.querySelector(".aurora video")?.currentTime > 1,
  );
  await b.setViewportSize({ width: 390, height: 844 });
  await b.screenshot({ path: "/tmp/aurora-phone.png" });
  await click(b, "Join video call");
  await b.locator(".studio").waitFor();
  const race = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const page = i % 2 ? a : b;
      const meta = {
        aurora: room.aurora,
        name: "Encore" + i,
        type: "audio/wav",
        duration: 60,
        rights: true,
      };
      const res = await page.request.post(base + "/local/upload", {
        headers: await headers(page),
        data: Buffer.concat([Buffer.from(JSON.stringify(meta) + "\n"), wav]),
      });
      return res.status();
    }),
  );
  assert.equal(race.filter((s) => s === 200).length, 3);
  assert.equal(race.filter((s) => s === 403).length, 7);
  await b.getByText("Shared playlist · 10/10 songs").waitFor();
  console.log("Concurrent uploads capped at ten songs");

  await click(a, "Return to celebration room");
  await click(a, "Leave call");
  await a.getByRole("button", { name: "Create Private Room" }).waitFor();
  assert.equal(await a.getByRole("button", { name: /^Return to / }).count(), 0);
  await a.getByLabel("Invitation code or link").fill(code);
  await click(a, "Join Private Room");
  await click(a, "Remove Holly");
  await b.waitForSelector(".aurora", { state: "detached" });
  await b.waitForSelector(".studio", { state: "detached" });
  assert.equal((await read(b)).status(), 403);
  assert.deepEqual(errors, []);
  console.log(
    "Refresh, call return, membership revocation and disconnect passed",
  );
} finally {
  await browser.close();
}
