import { readFileSync } from "node:fs";
import catalog from "../backend/starterTracks.json" with { type: "json" };
import { once } from "node:events";
import { WebSocket } from "ws";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = "http://127.0.0.1:5290";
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
    "--auto-select-tab-capture-source-by-title=FestiveVerse",
  ],
});
const errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const pass = randomUUID() + "A1!";
async function account(name, invite = "") {
  const p = await browser.newPage({
    hasTouch: process.argv.includes("--test-frost") && name === "Holly",
  });
  p.setDefaultTimeout(20000);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 140));
  });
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
async function run() {
  const a = await account("Robin");
  let tracked = 0,
    disco = 0;
  a.on("websocket", (ws) => {
    if (!ws.url().includes("/club-live?")) return;
    ws.on("framereceived", ({ payload }) => {
      const p = JSON.parse(String(payload)).pose;
      if (
        p?.joints?.length === 24 &&
        Math.abs(p.joints[0]) + Math.abs(p.joints[2]) > 1
      )
        tracked++;
      if (p?.action === "Disco") disco++;
    });
  });
  const creation = a.waitForResponse(
    (r) =>
      r.url().endsWith("/local/rooms") &&
      r.request().postDataJSON().op === "create",
  );
  await click(a, "Create Private Room");
  const room = await (await creation).json();
  assert.equal(room.aurora, "aurora:" + room.code);
  if (process.argv.includes("--test-gathering")) {
    for (const width of [1470, 768, 390, 320]) {
      await a.setViewportSize({ width, height: 840 });
      const panel = a.locator(".roster:has(.gathering)");
      await panel.screenshot({ path: "/tmp/gather-" + width + ".png" });
      const actions = panel.locator(".gatherActions > button");
      assert.equal(await actions.count(), 3);
      assert.equal(await panel.locator(".gatherCode button").count(), 1);
      const [first, second] = await Promise.all(
        [0, 1].map((i) => actions.nth(i).boundingBox()),
      );
      assert.equal(first.y, second.y);
      assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    await click(a, "Copy invitation link");
    await a.getByText("Link copied", { exact: true }).waitFor();
    await click(a, "Lock room");
    await click(a, "Unlock room");
    await click(a, "Invite Friends");
    const dialog = a.getByRole("dialog", { name: "Invite Friends" });
    const copy = dialog.getByRole("button", { name: "Copy invitation link" });
    await copy.hover();
    await dialog.getByRole("tooltip").waitFor();
    await copy.click();
    await dialog.getByText("Link copied", { exact: true }).waitFor();
    await dialog.screenshot({ path: "/tmp/invite-link.png" });
    await click(a, "Close invitations");
    assert.deepEqual(errors, []);
    console.log("Gathering layout and controls passed");
    return;
  }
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
  const field = b.getByLabel("Invitation code or link");
  await field.fill("1234");
  await b.getByText(/Paste the complete invitation/).waitFor();
  await b.evaluate((token) => {
    location.hash = "invite=" + token;
  }, room.invitation.token);
  await b.waitForFunction(
    (token) =>
      document.querySelector("input[spellcheck=false]")?.value === token,
    room.invitation.token,
  );
  await field.evaluate(
    (input, link) => {
      const data = new DataTransfer();
      data.setData("text/plain", link);
      input.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: data,
        }),
      );
    },
    base + "/#invite=" + code.toLowerCase(),
  );
  assert.equal(await field.inputValue(), code);
  await click(b, "Join Private Room");
  assert.equal(await b.getByText("Enter Aurora Club").count(), 0);
  assert.equal((await read(b)).status(), 403);
  const denied = await b.request.post(base + "/local/rooms", {
    headers: await headers(b),
    data: { op: "media", code: room.code },
  });
  assert.equal(denied.status(), 403);
  await click(b, "Request entry");
  await b.evaluate(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        if (new URL(this.url).pathname.startsWith("/rtc")) window.signal = this;
      }
    };
  });
  await click(a, "Admit Holly");
  for (const p of [a, b]) {
    await click(p, "Join Celebration");
    await p.getByRole("button", { name: "Leave call", exact: true }).waitFor();
  }
  console.log("Both members joined the celebration call");
  if (process.argv.includes("--test-wonder")) {
    const { checkGifts } = await import("./gift-browser.mjs");
    await checkGifts({
      a,
      b,
      account,
      click,
      code,
      headers,
      room,
      pass,
      browser,
      base,
    });
    assert.deepEqual(errors, []);
    return;
  }
  if (process.argv.includes("--test-frost")) {
    const { checkFrost } = await import("./frost-browser.mjs");
    await checkFrost(a, b, account, click, code);
    assert.deepEqual(errors, []);
    return;
  }
  const { meetingCheck } = await import("./meeting-check.mjs");
  await meetingCheck(a, b, click, room, headers, base);
  for (const p of [a, b]) await click(p, "Enter Aurora Club");
  await a.getByText("Online members · 2").waitFor();
  console.log("Two independent members entered the same floor");
  for (const p of [a, b]) await click(p, "Group Dance");
  await click(a, "Dance Styles");
  await click(a, "Disco");
  await click(a, "Dance Styles");
  await click(b, "Dance Styles");
  await b
    .getByRole("button", { name: "Disco", exact: true, pressed: true })
    .waitFor();
  await click(b, "Dance Styles");
  await a.waitForTimeout(500);
  assert(disco > 0);
  for (const p of [a, b]) await click(p, "Stop");
  console.log("Camera-free group choreography synchronized");
  await click(a, "🔥");
  await b.locator(".aurora output").waitFor();

  const summary = a.getByText("Shared playlist · 5/10 songs");
  await summary.click();
  for (const [i, track] of catalog.entries()) {
    if (!i) await click(a, "Play playlist");
    else
      await a
        .getByRole("button", { name: new RegExp(track.name) })
        .filter({ hasText: "▶" })
        .click();
    const times = await Promise.all(
      [a, b].map(async (page) => {
        await page.waitForFunction((id) => {
          const v = document.querySelector(".aurora video");
          return (
            v?.currentSrc.endsWith(id + ".m4a") &&
            !v.paused &&
            v.currentTime > 0.4
          );
        }, track.id);
        return page.locator(".aurora video").evaluate((v) => v.currentTime);
      }),
    );
    assert(Math.abs(times[0] - times[1]) < 1);
    console.log(track.name, times);
  }
  await summary.click();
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
  try {
    await click(a, "Auto Dance");
    await click(a, "− Minimize call");
    await click(a, "Expand call");
    await click(a, "Immersive view");
    await a.locator(".restoreCall").waitFor();
    await a.waitForFunction(
      () => document.querySelectorAll("[data-feed] video").length === 2,
    );
    await click(a, "Restore call");
    await click(a, "Photo Mode");
    await a.waitForFunction(
      () => document.querySelector(".viewfinder").toDataURL().length > 10000,
    );
    await a.screenshot({ path: "/tmp/fv-camera.png" });
    await click(a, "Instant Capture");
    await a.getByText("2560 × 1440", { exact: false }).waitFor();
    const capture = async (page) =>
      page.locator(".photoPrint canvas").evaluate((c) => c.toDataURL().length);
    const original = await capture(a);
    assert(original > 50000);
    await click(a, "Polaroid");
    await a.waitForFunction(
      (n) =>
        document.querySelector(".photoPrint canvas").toDataURL().length !== n,
      original,
    );
    const pending = a.waitForEvent("download");
    await click(a, "Download PNG");
    const file = await pending;
    await file.saveAs("/tmp/fv-instant.png");
    await click(a, "Retake");
    await click(a, "Group Photo");
    await click(b, "Decline");
    await click(a, "Cancel group");
    await a.locator(".booth").waitFor({ state: "detached" });
    await click(a, "Photo Mode");
    await click(a, "Group Photo");
    await click(b, "Accept photo");
    await click(b, "Line me up for this photo");
    await b.waitForSelector('button[aria-pressed=true]:has-text("Line me up")');
    await click(b, "Allow live face for this photo");
    await b.getByText("Use cartoon face", { exact: true }).waitFor();
    await a
      .locator(".booth")
      .getByText(/Robin, Holly/)
      .waitFor();
    await a.getByLabel("Countdown", { exact: true }).selectOption("3");
    await click(a, "Capture");
    await Promise.all(
      [a, b].map((p) =>
        p
          .locator(".photoNotice")
          .getByText(/Hold your pose/)
          .waitFor(),
      ),
    );
    await a.locator(".photoPrint canvas").waitFor();
    await a
      .locator(".photoPrint canvas")
      .screenshot({ path: "/tmp/fv-group.png" });
    const green = await a.locator(".photoPrint canvas").evaluate((c) => {
      const colors = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < colors.length; i += 4)
        if (colors[i + 1] > 120 && colors[i] < 65 && colors[i + 2] < 65) n++;
      return n;
    });
    assert(green > 100, "Generated green camera texture is missing");
    await a.getByLabel("Photo caption").fill("Winter lights");
    await click(a, "Send for approval");
    await a.getByText(/Private review/).waitFor();
    await click(b, "Review live-face photo");
    await click(b, "Approve sharing");
    await a.getByRole("button", { name: "Download original" }).waitFor();
    await click(a, "Close memories");
    await click(b, "Close memories");
    if (process.env.FV_POSE_SAMPLE) {
      await click(b, "Dance camera");
      await b.waitForFunction(
        () => document.querySelectorAll("[data-feed] video").length === 1,
      );
      await b.evaluate(async (encoded) => {
        const image = new Image();
        image.src = "data:image/jpeg;base64," + encoded;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        const devices = navigator.mediaDevices;
        const original = devices.getUserMedia.bind(devices);
        devices.getUserMedia = async (constraints) => {
          if (!constraints.video) return original(constraints);
          const timer = setInterval(() => ctx.drawImage(image, 0, 0), 50);
          const stream = canvas.captureStream(20);
          stream.getTracks()[0].onended = () => clearInterval(timer);
          return stream;
        };
      }, readFileSync(process.env.FV_POSE_SAMPLE).toString("base64"));
      await click(b, "Dance camera");
      await b.waitForFunction(
        () => document.querySelectorAll("[data-feed] video").length === 2,
      );
    }
    await click(b, "Live Motion");
    await b.getByText(/Body not visible|Tracking active/).waitFor();
    await click(b, "Immersive view");
    await b.waitForFunction(() =>
      [...document.querySelectorAll("[data-feed] video")].every(
        (v) => v.videoWidth > 0 && !v.paused,
      ),
    );
    if (process.env.FV_POSE_SAMPLE) {
      await b.getByText("Tracking active", { exact: true }).waitFor();
      const before = tracked;
      await a.waitForTimeout(1800);
      assert(tracked - before >= 3, "Remote motion frames missing");
      console.log(
        "Remote tracked arm packets while immersive",
        tracked - before,
      );
    }
    await click(b, "Restore call");
    await click(b, "Stop");
    for (const p of [a, b]) {
      assert((await position(p)) > 1);
      assert.equal(await p.locator("[data-player] video").count(), 2);
    }
    // Four additional authenticated clients exercise room admission, socket
    // presence and pose delivery without opening four more graphics contexts.
    const extras = [];
    try {
      for (const [i, name] of ["Ivy", "Pine", "Snow", "Star"].entries()) {
        const ctx = await browser.newContext();
        let access = "";
        const send = async (path, data) => {
          const response = await ctx.request.post(base + "/local/" + path, {
            headers: { Origin: origin, Authorization: access },
            data,
          });
          assert(response.ok(), await response.text());
          return response.json();
        };
        const email = name + "@example.test";
        await send("auth", {
          op: "register",
          name,
          username: name + "_photo",
          password: pass,
          email,
          avatar: "Honey",
        });
        const login = await send("auth", {
          op: "login",
          email,
          password: pass,
        });
        access = login.access;
        await send("rooms", {
          op: "ask",
          code,
          coat: ["Blueberry", "Cranberry", "Evergreen", "Blueberry"][i],
        });
        const admission = await a.request.post(base + "/local/rooms", {
          headers: await headers(a),
          data: { op: "admit", code: room.code, target: login.user.id },
        });
        assert(admission.ok(), await admission.text());
        const { ticket } = await send("rooms", {
          op: "club",
          club: room.aurora,
          action: "connect",
        });
        const socket = new WebSocket(
          base.replace("http", "ws") + "/local/club-live?ticket=" + ticket,
          { origin },
        );
        await once(socket, "open");
        extras.push({ socket, send, ctx });
        socket.send(
          JSON.stringify({
            type: "pose",
            action: "Sway",
            heading: 0,
            x: i,
            z: 1,
            joints: [-1, 0.4, 1, -0.4, 0, 0, 0, 0, 0.1, ...Array(15).fill(0)],
          }),
        );
      }
      await click(a, "Group Photo");
      await click(b, "Accept photo");
      await click(a, "Line me up for this photo");
      await click(b, "Line me up for this photo");
      const { session } = await extras[0].send("rooms", {
        op: "photo",
        action: "state",
        club: room.aurora,
      });
      for (const { send } of extras)
        await send("rooms", {
          op: "photo",
          club: room.aurora,
          key: session.key,
          action: "accept",
          align: true,
        });
      await a
        .locator(".booth")
        .getByText(/Ivy, Pine, Snow, Star/)
        .waitFor();
      await a.getByLabel(/Group pose/).selectOption("Cheer");
      await click(a, "Wide angle");
      await click(a, "Capture");
      await a.locator(".photoPrint canvas").waitFor();
      await a
        .locator(".photoPrint canvas")
        .screenshot({ path: "/tmp/fv-six.png" });
      console.log("Six authenticated dancers framed in one group photo");
    } finally {
      for (const { socket, ctx } of extras) {
        socket.close();
        await ctx.close();
      }
    }
    await a.reload();
    await click(a, "Continue");
    await a.getByRole("button", { name: "Create Private Room" }).waitFor();
    assert.equal(
      await a.getByRole("button", { name: /^Return to / }).count(),
      0,
    );
    await a.getByLabel("Invitation code or link").fill(code);
    await click(a, "Join Private Room");
    await click(a, "Memories");
    await a.getByText("Winter lights", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Photo capture, filters, motion tracker, download, live camera consent, approval, playback and gallery reload passed",
    );
  } catch (e) {
    for (const [i, p] of [a, b].entries()) {
      console.log((await p.locator("body").innerText()).slice(-1300));
      await p.screenshot({ path: "/tmp/booth" + i + ".png" });
    }
    throw e;
  }
}
try {
  await run();
} finally {
  await browser.close();
}
