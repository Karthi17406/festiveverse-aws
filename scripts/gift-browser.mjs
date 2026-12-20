import assert from "node:assert/strict";

export async function checkGifts({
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
}) {
  const pages = [a, b],
    names = ["Robin", "Holly", "Nova", "Pine", "Ice"];
  for (const name of names.slice(2)) {
    const p = await account(name);
    pages.push(p);
    await p.getByLabel("Invitation code or link").fill(code);
    await click(p, "Join Private Room");
    await click(p, "Request entry");
    await click(a, "Admit " + name);
    await click(p, "Join Celebration");
    await p.getByRole("button", { name: "Leave call", exact: true }).waitFor();
  }
  const api = async (p, fields = {}) => {
    const response = await p.request.post(base + "/local/rooms", {
      headers: await headers(p),
      data: { op: "wonder", action: "read", code: room.code, ...fields },
    });
    return { status: response.status(), data: await response.json() };
  };
  await click(a, "Toggle microphone");
  await click(b, "Toggle camera");
  await a.waitForFunction(() =>
    [...document.querySelectorAll("[data-player] video")].some(
      (v) => v.videoWidth > 0,
    ),
  );
  await a.evaluate(() => {
    window.testCamera = document.querySelector("[data-player] video").srcObject;
  });
  for (const [i, p] of pages.entries()) {
    p.on("dialog", (d) => d.accept());
    await p.locator("[data-player]").nth(4).waitFor();
    await click(p, names[i] + "'s Wishlist");
    await click(p, "＋ Add gift");
    await p.getByLabel("Gift name").fill(names[i] + " scarf");
    await p.getByLabel("Price (optional)").fill("25");
    await p.getByLabel("Priority").selectOption("High");
    await click(p, "Save wish");
    await p.getByText("Wish saved!").waitFor();
    await click(p, "Close wishlist");
  }
  console.log("Five accounts created wishes in the live call");
  for (const p of pages) assert.equal((await api(p)).data.lists.length, 4);
  await click(a, "Holly's Wishlist");
  await click(pages[2], "Holly's Wishlist");
  await a
    .locator(".giftDrawer")
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await a.screenshot({ path: "/tmp/wonder-call.png" });
  await click(a, "Pick Gift");
  await a.getByText("Picked by you").waitFor();
  await pages[2].getByText("Unavailable", { exact: true }).waitFor();
  const after = (await api(b)).data;
  assert.equal(after.mine.items[0].status, "Available");
  await click(a, "Picked Gifts");
  await click(a, "Cancel Reservation");
  await pages[2].getByRole("button", { name: "Pick Gift" }).waitFor();
  await pages[2].setViewportSize({ width: 390, height: 780 });
  await click(pages[2], "Change gift theme");
  await pages[2].waitForTimeout(300);
  await pages[2].screenshot({ path: "/tmp/wonder-mobile.png" });
  await click(pages[2], "Close wishlist");
  await click(a, "Close wishlist");
  await click(a, "Holly's Wishlist");
  await click(a, "Pick Gift");
  await a.getByText("Picked by you").waitFor();
  await click(a, "Picked Gifts");
  await click(a, "Mark as Purchased");
  await a.getByText(/Purchased · Picked/).waitFor();
  const other = await browser.newPage();
  await other.goto(base);
  await other.click(".enter");
  await other.fill("[name=email]", a.email);
  await other.fill("[name=password]", pass);
  await other.click(".primary");
  await click(other, "Continue");
  await click(other, "Open my profile");
  await click(other, "Open Picked Gifts");
  await other.getByText("Holly scarf").waitFor();
  await other.reload();
  await click(other, "Continue");
  await click(other, "Open my profile");
  await click(other, "Open Picked Gifts");
  await other.getByText(/Purchased · Picked/).waitFor();
  await other.close();
  await a.getByLabel("Mark as Given").click();
  await a.getByText("Marked as given by you").waitFor();
  await click(a, "Close wishlist");
  console.log(
    "Live availability, cancellation, hidden holds, second login, reload and self-reported completion passed",
  );
  for (const p of pages) {
    const { data } = await api(p);
    assert.equal(
      (
        await api(p, {
          action: "add",
          version: data.mine.version,
          name: "Snowflake",
          price: "9.99",
          currency: "INR",
        })
      ).status,
      200,
    );
    assert.equal(
      (await api(p, { action: "visibility", visibility: "Private" })).status,
      200,
    );
  }
  assert.equal((await api(a)).data.lists.length, 0);
  await click(a, "Holly's Wishlist");
  await a.getByText(/This wishlist is private/).waitFor();
  await click(a, "Secret Santa");
  await a.getByLabel("Gift budget").fill("10");
  await click(a, "Invite room");
  for (const p of pages) {
    if (p !== a) {
      await click(p, "Gift exchange");
      await p.locator(".exchangeTabs").getByText("Secret Santa").click();
    }
    await click(p, "Accept invitation");
  }
  await a.getByText(/5 accepted/).waitFor();
  await click(a, "Draw recipients");
  const assigned = new Set();
  for (const p of pages) {
    await p.getByText(/Your private match/).waitFor();
    const { data } = await api(p);
    assert(!data.santa.draw);
    assert.notEqual(data.santa.assigned, data.owner);
    assert.equal(data.lists.length, 1);
    const list = data.lists[0];
    assert.equal(list.id, data.santa.assigned);
    assigned.add(list.id);
    assert.equal(
      (
        await api(p, {
          action: "reserve",
          event: data.santa.id,
          to: list.id,
          item: list.items[0].id,
          version: list.version,
        })
      ).status,
      403,
    );
  }
  assert.equal(assigned.size, 5);
  await a.screenshot({ path: "/tmp/wonder-santa.png" });
  await click(a, "Pick Gift");
  await a.getByText(/0.01 remaining/).waitFor();
  await click(a, "Close wishlist");
  assert(
    await a.evaluate(() =>
      [...document.querySelectorAll("[data-player] video")].some(
        (v) => v.srcObject === window.testCamera && v.srcObject.active,
      ),
    ),
  );
  assert(
    await b.evaluate(() =>
      [...document.querySelectorAll(".studio audio")].some((a) =>
        a.srcObject?.getAudioTracks().some((t) => t.readyState === "live"),
      ),
    ),
  );
  console.log(
    "Private assignment cycle, budget rejection, member-only picks and call continuity passed",
  );
}
