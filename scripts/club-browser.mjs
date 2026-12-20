import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.FV_URL || "http://127.0.0.1:5174";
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
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await p.goto(base + "/" + invite);
  await p.click(".enter");
  await click(p, "Create account");
  await p.fill("[name=name]", name);
  await p.fill("[name=username]", name + "_winter");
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
  await click(a, "My Clubs");
  await click(a, "Create club");
  await a.getByPlaceholder("Club name").fill("Moonlight");
  await click(a, "Create");
  await click(a, "Copy link");
  const read = async (p, action, body = {}) =>
    p.evaluate(
      async ({ action, body }) => {
        const res = await fetch("/local/rooms", {
          method: "POST",
          headers: {
            Authorization: (
              await (
                await fetch("/local/auth", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ op: "session" }),
                })
              ).json()
            ).access,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ op: "club", action, ...body }),
        });
        return res.json();
      },
      { action, body },
    );
  const club = (await read(a, "list")).clubs[0].id;
  const token = (await read(a, "read", { club })).invite.token;
  const b = await account("Holly", "#club=" + token);
  const robin = (await read(a, "list")).clubs[0].owner;
  const holly = (await read(b, "read", { op: "wonder" })).owner;
  await read(a, "follow", { op: "wonder", to: holly });
  await read(b, "follow", { op: "wonder", to: robin });
  await b.setViewportSize({ width: 390, height: 844 });
  await click(b, "Join club");
  await click(b, "Music");
  await a.getByText(/@holly_winter/i).waitFor();
  assert.equal((await read(b, "list")).clubs[0].id, club);
  console.log("Shared membership OK");
  await click(a, "Music");
  await a.getByText(/My library/).click();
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
  await a
    .locator("[name=file]")
    .setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav });
  await a.locator("[name=rights]").check();
  await click(a, "Upload");
  a.on("dialog", (d) => d.accept());
  await click(a, "Share song");
  await a.getByRole("button", { name: /▶ test/ }).click();
  await b.locator(".nowPlaying video").waitFor({ state: "attached" });
  await b.waitForTimeout(2400);
  const pos = (p) =>
    p
      .locator(".nowPlaying video")
      .first()
      .evaluate((v) => v.currentTime);
  assert((await pos(b)) > 0 && Math.abs((await pos(a)) - (await pos(b))) < 1.5);
  console.log("Audio synced");
  for (const p of [a, b]) await click(p, "Floor");
  await b.waitForTimeout(1500);
  await a.keyboard.down("w");
  await a.waitForTimeout(600);
  await a.keyboard.up("w");
  await a.screenshot({ path: "/tmp/fv-floor.png" });
  await click(a, "Group dance");
  await b.waitForTimeout(1800);
  await click(b, "Members");
  await b.getByText(/robin_winter Sway/i).waitFor();
  console.log("Dancing synced");
  await click(a, "Capture");
  await click(a, "Upload");
  await click(b, "Wall");
  await b.locator(".clubShell article img").waitFor();
  const videoBytes = await a.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext("2d"),
      stream = canvas.captureStream(12);
    const rec = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp8",
      }),
      parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const finished = new Promise((ok) => (rec.onstop = ok));
    rec.start();
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = "hsl(" + i * 6 + " 60% 60%)";
      ctx.fillRect(0, 0, 160, 90);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    rec.stop();
    await finished;
    stream.getTracks().forEach((t) => t.stop());
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
  });
  await a.getByText("Share photo or video").click();
  await a.locator(".clubPanel [name=file]").setInputFiles({
    name: "color.webm",
    mimeType: "video/webm",
    buffer: Buffer.from(videoBytes),
  });
  await click(a, "Upload");
  await click(a, "Watch together");
  await b.waitForFunction(() =>
    Array.from(document.querySelectorAll(".nowPlaying video")).some(
      (el) => !el.hidden && el.currentTime > 0.2 && !el.paused,
    ),
  );
  console.log("Video playback reached second browser");
  await click(b, "Chat");
  await b.getByPlaceholder("Message club").fill("Great party");
  await click(b, "Send");
  await click(a, "Chat");
  await a.locator(".clubEvent").filter({ hasText: "Great party" }).waitFor();
  await click(a, "Style");
  await a.getByLabel("Club theme").selectOption("Christmas Party");
  await click(a, "Save style");
  await a.waitForTimeout(1200);
  assert.equal((await read(b, "read", { club })).theme, "Christmas Party");
  await b.screenshot({ path: "/tmp/fv-club-mobile.png" });
  assert(
    await b
      .locator(".clubPanel")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  console.log("Memory Wall, chat, style and mobile layout OK");
  await click(a, "Members");
  await click(a, "Join call");
  await b.getByText("Video call in progress").waitFor();
  await click(b, "Join call");
  await a.locator(".feeds video").nth(1).waitFor();
  await click(a, "Room access");
  await a.getByPlaceholder("New club").fill("Afterparty");
  await click(a, "Create club");
  await a
    .locator("option")
    .filter({ hasText: "Afterparty" })
    .waitFor({ state: "attached" });
  await a.locator(".ivPeople label").first().waitFor();
  await click(a, "Select all");
  await click(a, "Send invitations");
  await a.getByText("Invitations sent").waitFor();
  await click(a, "Close invites");
  await click(a, "Leave call");
  await click(b, "Dismiss invitations");
  await click(b, "Leave call");
  await click(b, "← Clubs");
  await click(b, "Accept & Join");
  await b.getByRole("heading", { name: "Afterparty" }).waitFor();
  await click(b, "← Clubs");
  await b.getByText("Moonlight", { exact: true }).click();
  await click(b, "Music");
  console.log("Call + direct invite OK");
  await click(a, "Remove");
  await b.getByText(/access denied/).waitFor();
  assert.deepEqual(
    (await read(b, "list")).clubs.map((c) => c.name),
    ["Afterparty"],
  );
  await click(b, "Close clubs");
  await click(b, "Sign out");
  await b.fill("[name=email]", b.email);
  await b.fill("[name=password]", pass);
  await b.click(".primary");
  await click(b, "Continue");
  await click(b, "My Clubs");
  await b.getByText("Afterparty", { exact: true }).waitFor();
  console.log("Membership persisted after sign out and sign in");
  await click(b, "Close clubs");
  await click(a, "← Clubs");
  await click(a, "Create club");
  await a.getByPlaceholder("Club name").fill("Night Sky");
  await click(a, "Create");
  await click(a, "Invite Friends");
  await a.setViewportSize({ width: 390, height: 844 });
  await click(a, "Start party");
  await a.getByRole("button", { name: "End party" }).waitFor();
  await a.getByLabel("Invitation type").selectOption("party");
  for (const name of [
    "Followers",
    "Following",
    "All friends",
    "Online",
    "Mutual",
  ]) {
    await click(a, name);
    await a.locator(".ivPeople label").first().waitFor();
    assert.equal(await a.locator(".ivPeople label").count(), 1);
  }
  await a.getByPlaceholder("Name or username").fill("@holly");
  await a.locator(".ivPeople input").check();
  await a.screenshot({ path: "/tmp/fv-invite-mobile.png" });
  assert(
    await a
      .locator(".inviteShell .clubPanel")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await click(a, "Send invitations");
  await click(b, "Accept & Join");
  await b.getByText(/Party guest/).waitFor();
  assert.equal(await b.getByRole("button", { name: "Wall" }).count(), 0);
  await click(b, "Game");
  await click(b, "Start 20-second round");
  await b.getByText(/points/).waitFor();
  await click(a, "End party");
  await b.getByText(/access denied/).waitFor();
  assert.equal((await read(b, "list")).clubs.length, 1);
  console.log("Social filters, temporary access, game and party end OK");
  await click(a, "Close invitations");
  await click(a, "Close clubs");
  await click(b, "Close clubs");
  await a.setViewportSize({ width: 1280, height: 720 });
  await click(a, "Create Private Room");
  await click(a, "Invite Friends");
  await a.locator(".ivPeople label").first().waitFor();
  await click(a, "Select all");
  await click(a, "Send invitations");
  await click(b, "Accept & Join");
  await b.locator("main.inside").waitFor();
  await click(a, "Close invitations");
  await a.getByRole("button", { name: "Remove Holly" }).waitFor();
  assert.equal((await read(b, "list")).clubs.length, 1);
  console.log(
    "Celebration room host invitation and immediate village entry OK",
  );
  assert.deepEqual(errors, []);
  console.log("Revocation OK");
} finally {
  await browser.close();
}
