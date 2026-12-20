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
const mesh = process.env.VITE_MEDIA_PROVIDER === "mesh";
const browser = await chromium.launch({
  channel: "chrome",
  args: mesh
    ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
    : [],
});
const errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const pass = randomUUID() + "A1!";
async function account(name, invite = "") {
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "/" + invite);
  await p.click(".enter");
  await click(p, "Create account");
  await p.fill("[name=name]", name);
  await p.fill("[name=username]", name + "_winter");
  await p.fill("[name=bio]", name + " in the village");
  await p.selectOption("[name=avatar]", "Honey");
  await p.getByText("Username available", { exact: true }).waitFor();
  await p.fill("[name=email]", randomUUID() + "@example.test");
  await p.fill("[name=password]", pass);
  await p.click(".primary");

  await click(p, "Continue");
  return p;
}
async function activity(p, name) {
  if (await p.locator(".panel").count()) {
    const back = p.getByRole("button", { name: "All activities" });
    if (name === "Aurora Club") await back.press("Enter");
    else await back.click();
    await p.getByRole("dialog", { name: "Activities", exact: true }).waitFor();
  } else {
    await click(p, "Menu");
    await click(p, "Activities");
  }
  await click(p, name);
  await p.getByRole("dialog", { name, exact: true }).waitFor();
}
try {
  const guest = await browser.newPage();
  await guest.goto(base);
  await guest.click(".enter");
  await click(guest, "Look around as guest");
  await guest.waitForSelector("main.inside");
  assert.equal(
    await guest.evaluate(
      async () =>
        (
          await fetch("/local/rooms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ op: "create", name: "Test", coat: "Honey" }),
          })
        ).status,
    ),
    403,
  );
  await guest.close();
  const a = await account("Robin");
  await click(a, "Open my profile");
  await a.getByText("@robin_winter", { exact: true }).waitFor();
  await a.getByText("Robin in the village").waitFor();
  await click(a, "Close profile");
  await click(a, "Enter Village");
  if (process.env.FV_HUNT_TEST) {
    await a.waitForSelector(".huntName", { timeout: 30000 });
    const site = await a.evaluate(async () => {
      const { useHunt } = await import("/src/hunt/state.ts");
      const { usePlayer } = await import("/src/world/player.ts");
      window.readAvatar = usePlayer.getState;
      return useHunt.getState().sites.find((s) => s.z === 54 || s.z === 112);
    });
    // Follow the centre of the path before turning onto the verge.
    await a.waitForFunction(() => window.readAvatar().fps > 0, null, {
      timeout: 30000,
    });
    const forward = site.z < 76 ? "w" : "s";
    await a.keyboard.down(forward);
    await a.waitForFunction(
      (z) => Math.abs(window.readAvatar().z - z) < 0.65,
      site.z,
      { timeout: 30000 },
    );
    await a.keyboard.up(forward);
    const sideways = site.x > 0 ? "d" : "a";
    await a.keyboard.down(sideways);
    await a.waitForSelector(".collectTreasure", { timeout: 5000 });
    await a.keyboard.up(sideways);
    await a.keyboard.press("e");
    await a.getByText(site.name + " discovered! +10 XP").waitFor();
    await click(a, "Festive Treasure Hunt");
    await a.getByText("1/5 treasures discovered").waitFor();
    await a.reload();
    await click(a, "Continue");
    await click(a, "Open my profile");
    await a.getByText("1/5 treasures discovered").waitFor();
    await a.getByText("10 XP", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("Walk, collect, journal and profile persistence passed");
    await browser.close();
    process.exit(0);
  }
  await a.getByText("Profile", { exact: true }).click();
  await a.getByText("@robin_winter", { exact: true }).waitFor();
  await click(a, "Resume");
  await click(a, "Menu");
  await click(a, "My wishlist");
  await a.getByText("＋ Add gift").waitFor();
  assert.equal(await a.locator("[name=username]").count(), 0);
  await click(a, "Friends");
  await a
    .getByText(
      "No other members have joined FestiveVerse yet. Invite your friends!",
    )
    .waitFor();
  await click(a, "Resume");
  await click(a, "Menu");
  await click(a, "Celebration lobby");
  await click(a, "Create Private Room");
  const code = await a.locator("code").innerText();
  const b = await account("Holly", "#invite=" + code);
  await click(b, "Join Private Room");
  await b.getByRole("button", { name: "Request entry" }).click();
  await a.getByRole("button", { name: "Admit Holly" }).click();
  await a.getByText(/Holly · Online/).waitFor();
  for (const p of [a, b]) await click(p, "Enter Village");
  if (process.env.FV_SPRINT_TEST) {
    await activity(a, "Frost Arena");
    assert.deepEqual(
      await a.locator(".iceCards article > strong").allTextContents(),
      ["Tower Stack", "Dart Challenge", "Frost Racers", "Snowflake Sprint"],
    );
    assert.equal(
      await a.locator(".iceTabs").getByText("Snowflake Sprint").count(),
      0,
    );
    await click(a, "Play Snowflake Sprint");
    await click(a, "Start 20-second round");
    await click(a, "Catch snowflake");
    await a.getByText("Robin · 1 hits").waitFor();
    await click(a, "Back to Free play");
    await a.getByRole("button", { name: "Play Snowflake Sprint" }).waitFor();
    assert.deepEqual(errors, []);
    console.log("Four cards, sprint scoring and return passed");
    await browser.close();
    process.exit(0);
  }
  if (process.env.FV_SNOW_TEST) {
    const players = [a, b];
    for (const page of players) {
      await page.waitForSelector(".huntName", { timeout: 30000 });
      await page.waitForSelector(".snowToss");
    }
    await b.keyboard.down("w");
    await b.waitForTimeout(950);
    await b.keyboard.up("w");
    await b.waitForTimeout(600);
    await a.keyboard.press("f");
    await Promise.all(
      players.map((page) => page.waitForSelector(".snowSplat")),
    );
    assert(await a.locator(".snowToss").isDisabled());
    await Promise.all(
      players.map((page) =>
        page.waitForSelector(".snowSplat", { state: "detached" }),
      ),
    );
    await click(b, "Throw snowball at Robin");
    await Promise.all(
      players.map((page) => page.waitForSelector(".snowSplat")),
    );
    assert.deepEqual(errors, []);
    console.log("Both players saw both throws and cooldown passed");
    await browser.close();
    process.exit(0);
  }
  for (const [p, other] of [
    [a, b],
    [b, a],
  ]) {
    await p.getByRole("button", { name: "Join call" }).focus();
    await p.keyboard.down("w");
    await other.waitForFunction(async () => {
      const url = performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/src/rooms/useRooms.ts"))?.name;
      if (!url) return false;
      const pose = Object.values(
        (await import(url)).usePeers.getState().poses,
      ).find((i) => i.action === "Walk");
      return pose?.z < 75;
    });
    await p.keyboard.up("w");
  }
  console.log("Independent local logins, link, presence and movement passed");
  if (mesh) {
    for (const p of [a, b]) await click(p, "Join call");
    await click(a, "Holly's Wishlist");
    await a.getByRole("heading", { name: "Holly's Wishlist" }).waitFor();
    await click(a, "Close wishlist");
    assert(
      await a.evaluate(
        () =>
          [...document.querySelectorAll(".feeds video")].length === 2 &&
          [...document.querySelectorAll(".feeds video")].every(
            (v) => v.srcObject.active,
          ),
      ),
    );
    for (const p of [a, b]) await click(p, "Leave call");
    console.log("Peer call wishlist and active streams passed");
  }
  await activity(a, "WonderGift");
  await click(a, "Friends");
  await a.getByLabel("Find people").fill("no_matching_profile");
  await click(a, "Search");
  await a
    .getByText("No members match that username or display name.")
    .waitFor();
  const failed = (route) =>
    route.request().postDataJSON().op === "wonder"
      ? route.fulfill({ status: 503, json: { error: "Discovery unavailable" } })
      : route.continue();
  await a.route("**/local/rooms", failed);
  await click(a, "Search");
  await a.getByText(/Discovery unavailable/).waitFor();
  assert.equal(await a.locator(".identity").count(), 0);
  await a.unroute("**/local/rooms", failed);
  await click(a, "Refresh");
  await a.getByLabel("Find people").fill("@OlLy_W");
  await click(a, "Search");
  await click(a, "Follow");
  await a.getByText("Following · Unfollow").waitFor();
  await click(a, "My profile");
  await click(a, "1 Following");
  await a.locator(".identity").filter({ hasText: "Holly" }).click();
  await a.getByText("@holly_winter", { exact: true }).waitFor();
  await click(a, "Discover friends");
  await activity(b, "WonderGift");
  await click(b, "Friends");
  await click(b, "My profile");
  await click(b, "Edit profile");
  await b.getByLabel("Username", { exact: true }).fill("holly");
  await b.getByLabel("Display name", { exact: true }).fill("Holly Star");
  await b.getByLabel("Profile picture").setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: await b.locator(".portrait").first().screenshot(),
  });
  await b.locator("img.portrait").waitFor();
  await click(b, "Public · Switch to private");
  await click(b, "Save profile");
  await b.getByText("@holly", { exact: true }).waitFor();
  await a.getByRole("button", { name: "View profile of Holly Star" }).waitFor();
  a.on("dialog", (dialog) => dialog.accept());
  await a.getByLabel("Find people").fill("@HoLL");
  await click(a, "Search");
  await click(a, "Following · Unfollow");
  await click(a, "Follow");
  await a.getByText("Following · Unfollow").waitFor();
  await click(b, "1 Followers");
  await click(b, "Share private wishes");
  await b.getByText("Stop sharing wishes").waitFor();
  await a.locator(".identity img.portrait").click();
  await a.getByText("View wishlist · 0").waitFor();
  await click(b, "My Wishlist");
  await click(b, "＋ Add gift");
  const saveWish = b.getByRole("button", { name: "Save wish", exact: true });
  assert(await saveWish.isDisabled());
  await b.getByLabel("Gift name").pressSequentially("Snow globe");
  await b.getByLabel("Price (optional)").fill("₹799");
  await b.locator(".wishEditor input[type=file]").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: await b.locator(".wishEditor h3").screenshot(),
  });
  await b.getByAltText("Product preview").waitFor();
  assert.equal(await b.getByText("Gift icon", { exact: true }).count(), 0);
  assert(await saveWish.isEnabled());
  await b.getByLabel("Product URL").fill("javascript:bad");
  assert(await saveWish.isDisabled());
  await b.getByLabel("Description").fill("With glitter");
  await b.getByLabel("Product URL").fill("https://example.org/globe");
  await click(b, "Save wish");
  await click(b, "Edit");
  await b.getByLabel("Description").fill("Silver glitter");
  await click(b, "Save wish");
  await b.getByText("Silver glitter").waitFor();
  await click(a, "View wishlist · 1");
  await a.getByText("₹799").waitFor();
  await click(a, "Activity");
  await a.getByText(/added a wish/).click();
  await a.getByText("₹799").waitFor();
  await a.getByAltText("Snow globe").waitFor();

  await click(a, "Pick Gift");
  await b.getByText("On wishlist", { exact: true }).waitFor();
  assert.equal(await b.getByText(/Reserved/).count(), 0);
  await click(a, "Picked Gifts");
  await a.getByText(/Reserved · Picked/).waitFor();
  await click(a, "Cancel Reservation");
  await a.getByText("You have no active reservations.").waitFor();
  await click(a, "Friends’ Wishes");
  await click(a, "Pick Gift");
  await click(a, "Wrap gift");
  await a.getByLabel("Christmas message").fill("For you");
  await click(b, "Resume");
  await click(a, "Deliver gift");
  await a.getByText("Gift delivered!").waitFor();
  await b.locator(".giftNotice").click();
  await b.locator(".arrival").waitFor();
  await click(b, "Open Gift");
  await b.locator(".reveal").getByText("Snow globe").waitFor();
  await b
    .locator(".wonder article b")
    .filter({ hasText: "Anonymous" })
    .waitFor();
  assert.equal(
    await b
      .locator(".reveal")
      .evaluate((e) => getComputedStyle(e).animationName),
    "unwrap",
  );
  await click(b, "My Wishlist");
  await click(b, "＋ Add gift");
  await b.getByLabel("Gift name").pressSequentially("Arctic fox");
  assert(await saveWish.isEnabled());
  await saveWish.evaluate((button) => {
    button.click();
    button.click();
  });
  for (const page of [b, a]) {
    const card = page.locator(".wishCard").filter({ hasText: "Arctic fox" });
    await card.waitFor();
    assert.equal(await card.locator("img").count(), 0);
    assert.equal(await card.locator("a").count(), 0);
    assert.equal(
      await page.locator(".wishCard a").getAttribute("href"),
      "https://example.org/globe",
    );
  }
  await click(b, "Messages");
  await click(a, "Messages");
  await a.getByLabel("Send to").selectOption({ index: 2 });
  await a.getByLabel("Christmas message").fill("Private greeting");
  await click(a, "Send message");
  await b.getByText("Private greeting").waitFor();
  await click(b, "Mark read");
  await a.getByLabel("Send to").selectOption("room");
  await a.getByLabel("Christmas message").fill("Room greeting");
  await click(a, "Send message");
  await b.getByText("Room greeting").waitFor();
  console.log(
    "Wishlist, live reservation, cancellation, anonymous delivery, opening and greetings passed",
  );
  await activity(a, "Room chat");
  await a.fill(".activities input", "Happy holidays");
  await click(a, "Send");
  await activity(b, "Room chat");
  await b.getByText(/Happy holidays/).waitFor();
  await activity(a, "Aurora Club");
  await click(a, "Twirl");
  await activity(b, "Aurora Club");
  await b.getByText("Robin · Twirl").waitFor();
  await activity(a, "Frost Arena");
  await click(a, "Play Snowflake Sprint");
  await click(a, "Start 20-second round");
  await click(a, "Catch snowflake");
  await activity(b, "Frost Arena");
  await click(b, "Play Snowflake Sprint");
  await b.getByText("Robin · 1 hits").waitFor();
  await activity(a, "Christmas Experiences");
  await click(a, "⭐");
  await a.fill(".activities input", "Snow for all");
  await click(a, "Send");
  await activity(b, "Christmas Experiences");
  await b.getByText(/Snow for all/).waitFor();
  await activity(b, "Frost Rewards");
  await click(b, "Daily bonus · +10");
  await click(b, "Snow Star · 10 coins");
  await b.getByText("Snow Star · Owned").waitFor();
  await b.reload();
  await click(b, "Continue");
  await b.getByRole("button", { name: "Create Private Room" }).waitFor();
  assert.equal(await b.getByRole("button", { name: /^Return to / }).count(), 0);
  await b.getByLabel("Invitation code or link").fill(code);
  await click(b, "Join Private Room");
  await click(b, "Enter Village");
  await b.setViewportSize({ width: 390, height: 844 });
  const avatar = await b.locator(".profileButton img").boundingBox();
  const label = await b.locator(".profileButton span").boundingBox();
  assert(label.y > avatar.y + avatar.height);
  assert(Math.abs(label.x + label.width / 2 - avatar.x - avatar.width / 2) < 1);
  await activity(b, "WonderGift");
  await b.locator(".wishCard").filter({ hasText: "Arctic fox" }).waitFor();
  assert.equal(await b.locator(".wishCard").count(), 2);
  assert.equal(
    await b.locator(".wishCard a").getAttribute("href"),
    "https://example.org/globe",
  );
  await click(b, "Friends");
  await click(b, "My profile");
  await click(b, "1 Followers");
  await b.locator(".identity").filter({ hasText: "Robin" }).waitFor();
  assert(
    await b
      .locator(".boutique")
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  await click(b, "My Wishlist");
  await click(b, "＋ Add gift");
  assert(await b.getByLabel("Product URL").isVisible());
  assert(
    await b
      .getByLabel("Product URL")
      .evaluate(
        (e) =>
          e.clientWidth > 200 && getComputedStyle(e).borderStyle === "solid",
      ),
  );
  await click(b, "Resume");
  await b.getByLabel("Gift messages").click();
  await b.getByText("Private greeting").waitFor();
  await b.getByText("Snow globe").waitFor();
  assert(
    await b
      .locator(".boutique")
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  await click(b, "Resume");
  await b.setViewportSize({ width: 1280, height: 720 });
  await activity(b, "Frost Rewards");
  await b.getByText("Snow Star · Owned").waitFor();
  await click(b, "Resume");
  await click(b, "Menu");
  await click(b, "Celebration lobby");
  await click(b, "Leave room");
  await click(b, "Sign out");
  await b.waitForSelector("form");
  await b.reload();
  await b.click(".enter");
  await b.waitForSelector("form");
  console.log("Guest denied room access and sign-out survived reload");
  assert.deepEqual(errors, []);
  console.log(
    "All five modules, room chat, reload, session and rewards persistence passed",
  );
} finally {
  await browser.close();
}
