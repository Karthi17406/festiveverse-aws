import assert from "node:assert/strict";

export async function checkLive(pages, arena, click, placeBlock) {
  const [a, b, c, d, e] = pages;
  await b.setViewportSize({ width: 390, height: 800 });
  await arena(d);
  await click(a, "Play Frost Racers");
  await click(a, "Pause");
  await Promise.all(
    [b, c, d, e].map((p) =>
      p
        .locator(".watchNotice")
        .getByText(/started playing Frost Racers/)
        .waitFor(),
    ),
  );
  await Promise.all([b, c].map((p) => click(p, "Watch Live")));
  await Promise.all([d, e].map((p) => click(p, "Dismiss")));
  await Promise.all(
    [b, c].map(async (p) => {
      await p.locator(".watchWindow .sled").waitFor();
      await p
        .locator(".watchWindow")
        .getByText(/2 watching/)
        .waitFor();
      assert.equal(
        await p.getByRole("button", { name: "Steer left" }).count(),
        0,
      );
    }),
  );
  await click(b, "Clap");
  await a.locator(".watchCheer").waitFor();
  await click(b, "Full screen");
  await click(b, "Picture in picture");
  await click(c, "Minimize spectator");
  await click(c, "Picture in picture");
  const direction = await a.locator(".raceGate").evaluate((g) => g.style.left);
  await click(a, "Resume");
  await a.waitForTimeout(420);
  await click(a, direction === "70%" ? "Steer right" : "Steer left");
  await click(a, "Pause");
  for (const p of [b, c]) {
    await p.locator(".watchWindow").getByText(/25 m/).waitFor();
    assert.equal(
      await p.locator(".sled").evaluate((el) => el.style.left),
      direction,
    );
  }
  console.log(
    "Four notifications, two spectators, synchronized racer lane, score and reactions passed",
  );
  await click(d, "Play Tower Stack");
  await click(d, "Pause");
  await click(b, "Live Activity");
  await b
    .locator(".watchRow")
    .filter({ hasText: "Tower Stack" })
    .getByRole("button", { name: "Watch Live" })
    .click();
  await b.locator(".watchWindow .tower canvas").waitFor();
  const resumed = d.waitForResponse(
    (r) =>
      r.url().endsWith("/local/rooms") &&
      r.request().postDataJSON().action === "resume",
  );
  await click(d, "Resume");
  const room = await (await resumed).json();
  const tower = room.live.find((l) => l.game === "tower");
  await placeBlock(d, room.party.frost.tower[tower.player].run.at);
  await b
    .locator(".watchWindow")
    .getByText(/Tower height · 1/)
    .waitFor();
  await click(d, "Finish attempt");
  await b.locator(".watchResult").getByText("Final 1 pts").waitFor();
  await click(a, "Finish attempt");
  await c.locator(".watchResult").getByText("Final 25 pts").waitFor();
  await a.locator(".iceRanks").getByText("Best 25").waitFor();
  await click(b, "Close spectator");
  await click(c, "Close spectator");
  for (const p of pages)
    await p.getByRole("button", { name: "Restore call" }).waitFor();
  await click(a, "Free play");
  await a.getByLabel(/Room members can watch/).click();
  await a.getByLabel("Mute reactions").waitFor({ state: "detached" });
  await click(a, "Play Dart Challenge");
  await a.locator(".iceStage.darts").waitFor();
  await b.waitForTimeout(500);
  assert.equal(await b.locator(".watchNotice").count(), 0);
  await a.getByLabel(/Room members can watch/).click();
  await a.getByLabel("Mute reactions").waitFor();
  await b.getByRole("button", { name: "Live Activity" }).click();
  await b
    .locator(".watchRow")
    .getByRole("button", { name: "Watch Live" })
    .click();
  await b.locator(".watchWindow .darts canvas").waitFor();
  await a.getByLabel(/Room members can watch/).click();
  await a.getByLabel("Mute reactions").waitFor({ state: "detached" });
  await b
    .locator(".watchWindow")
    .getByText(/no longer sharing/)
    .waitFor();
  await click(b, "Close spectator");
  await click(b, "Restore call");
  await b.getByRole("button", { name: "Leave call", exact: true }).waitFor();
  console.log(
    "Concurrent Tower, switching, standings, privacy, late viewing and call restoration passed",
  );
}
