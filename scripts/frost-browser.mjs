import assert from "node:assert/strict";
export async function checkFrost(a, b, account, click, code) {
  const pages = [a, b];
  try {
    for (const name of ["Nova", "Ice", "Pine"]) {
      const p = await account(name);
      pages.push(p);
      await p.getByLabel("Invitation code or link").fill(code);
      await click(p, "Join Private Room");
      await click(p, "Request entry");
      await click(a, "Admit " + name);
      await click(p, "Join Celebration");
      await p
        .getByRole("button", { name: "Leave call", exact: true })
        .waitFor();
    }
    await click(b, "Toggle camera");
    await a.waitForFunction(
      () => document.querySelector("[data-player] video")?.videoWidth > 0,
    );
    for (const p of pages) {
      if (p === a || p === b) await click(p, "Toggle microphone");
      await click(p, "Explore village");
      await click(p, "Minimize call");
    }
    async function arena(p) {
      await click(p, "Menu");
      await p.screenshot({ path: "/tmp/frost-menu.png" });
      await click(p, "Activities");
      await click(p, "Frost Arena");
      await p.locator(".iceCards").waitFor();
    }
    await arena(a);
    if (process.env.FV_LIVE_TEST) {
      const { checkLive } = await import("./live-browser.mjs");
      return await checkLive(pages, arena, click, placeBlock);
    }
    assert.equal(await a.getByText("Not Played", { exact: false }).count(), 15);
    await a.screenshot({ path: "/tmp/frost-lobby.png" });
    await click(a, "Arena theme");
    await a.screenshot({ path: "/tmp/frost-light.png" });
    await click(a, "Arena theme");
    await a.locator(".iceCards summary").first().click();
    await a.locator(".iceCards details[open] .iceRanks").waitFor();
    const startResponse = a.waitForResponse(
      (r) =>
        r.url().endsWith("/local/rooms") &&
        r.request().postDataJSON().action === "play",
    );
    await click(a, "Play Tower Stack");
    await a.locator(".iceStage").waitFor();
    const initial = await (await startResponse).json();
    await placeBlock(a, initial.party.frost.tower[initial.host].run.at);
    await a.getByText(/Tower Stack · Score 1/).waitFor();
    await click(a, "Pause");
    await click(a, "Resume");
    await click(a, "Finish attempt");
    await click(a, "Free play");
    await click(a, "Invite to Dart Challenge");
    await a.getByLabel("Virtual Snow Coins").fill("12");
    await a.screenshot({ path: "/tmp/frost-challenge.png" });
    await click(a, "Invite everyone");
    for (const p of pages) {
      if (p !== a) await p.locator(".iceInvite button").first().click();
      await p.getByText("12 virtual Snow Coins").waitFor();
      await click(p, "Agree & ready");
    }
    await a.getByText(/5 ready/).waitFor();
    await click(a, "Start countdown");
    await b.setViewportSize({ width: 390, height: 780 });
    await b.locator(".iceStage").waitFor();
    await click(b, "Show existing call camera");
    await b.waitForFunction(
      () => document.querySelector(".icePlay video")?.videoWidth > 0,
    );
    await b.waitForTimeout(3700);
    await b.screenshot({ path: "/tmp/frost-phone.png" });
    let total = 0;
    for (let i = 1; i <= 5; i++) {
      const response = b.waitForResponse(
        (r) =>
          r.url().endsWith("/local/rooms") &&
          r.request().postDataJSON().action === "move",
      );
      // Tap the same off-centre spot at different phases of the moving arrow.
      await b.locator(".iceStage").tap({ position: { x: 18, y: 42 } });
      const res = await response;
      assert(res.ok(), await res.text());
      const run = Object.values((await res.json()).party.frost.event.runs).find(
        (r) => r.steps === i,
      );
      assert(run);
      total = run.score;
      await a.waitForFunction(
        (n) =>
          [...document.querySelectorAll(".iceRanks>div")].some(
            (el) =>
              el.textContent.includes("Holly") &&
              el.querySelector("strong").firstChild.textContent === String(n),
          ),
        total,
      );
      await b.waitForTimeout(i % 2 ? 1100 : 620);
    }
    assert(total > 0 && total < 500);
    for (const p of [a, ...pages.slice(2)]) await click(p, "Finish attempt");
    for (const p of pages) await p.getByText("🏆 Holly").waitFor();
    for (const p of [a, b]) {
      assert(
        await p.evaluate(() =>
          [...document.querySelectorAll(".studio audio")].some(
            (el) =>
              !el.paused &&
              el.srcObject
                ?.getAudioTracks()
                .some((t) => t.readyState === "live"),
          ),
        ),
      );
    }
    await a
      .getByRole("button", { name: "Minimize call", exact: true })
      .waitFor();
    await a.waitForFunction(
      () => document.querySelector("[data-player] video")?.videoWidth > 0,
    );
    const rejoin = pages[4];
    await rejoin.reload();
    await click(rejoin, "Continue");
    await rejoin.getByLabel("Invitation code or link").fill(code);
    await click(rejoin, "Join Private Room");
    await rejoin.locator(".iceInvite button").first().click();
    await rejoin.getByText("🏆 Holly").waitFor();
    assert(
      await rejoin
        .locator(".iceRanks")
        .getByText("Best " + total)
        .count(),
    );
    await click(a, "Return to Frost Arena");
    for (const p of pages.slice(0, 4)) await click(p, "Minimize call");
    assert.equal(await a.getByText("Frost Racers").count(), 1);
    await click(a, "Invite to Dart Challenge");
    assert.deepEqual(await a.locator(".iceArena option").allTextContents(), [
      "Tower Stack",
      "Dart Challenge",
    ]);
    await click(a, "Truth or Dare");
    await click(a, "Invite everyone");
    for (const p of pages) {
      if (p === rejoin) {
        await click(p, "Decline");
        continue;
      }
      await click(p, p === b ? "Dare" : "Truth");
      await click(p, "Agree & ready");
    }
    await a.getByText(/4 ready/).waitFor();
    await click(a, "Start countdown");
    await a.locator(".iceStage").waitFor();
    await a.waitForTimeout(3650);
    await a.locator(".iceStage").click();
    await a.getByText(/Score: [1-9]/).waitFor();
    for (const p of pages.slice(0, 4)) await click(p, "Finish attempt");
    await b.getByText("🏆 Robin").waitFor();
    await a.getByLabel("Dare for Holly").fill("Sing a chorus");
    await a
      .locator("form")
      .filter({ has: a.getByLabel("Dare for Holly") })
      .getByText("Share prompt")
      .click();
    await b
      .locator(".callChallenges")
      .getByText(/Sing a chorus/)
      .waitFor();
    await b.locator(".callChallenges").getByText("Mark complete").click();
    await pages[2].locator(".iceRanks").getByText("Skip challenge").click();
    await a
      .locator(".iceRanks")
      .getByText(/Skipped/)
      .waitFor();
    await a
      .locator(".iceRanks")
      .getByText(/Sing a chorus · Completed/)
      .waitFor();
    await a.screenshot({ path: "/tmp/frost-results.png" });
    await click(a, "New Challenge");
    await a
      .getByRole("dialog", { name: "Challenge Mode" })
      .getByRole("combobox")
      .selectOption("tower");
    await click(a, "Invite everyone");
    await click(a, "Agree & ready");
    await click(pages[2], "Agree & ready");
    await a.getByText(/2 ready/).waitFor();
    await click(a, "Start countdown");
    for (const p of [a, pages[2]]) await click(p, "Finish attempt");
    await a.getByText(/Joint leaders/).waitFor();
    await click(a, "Tie-breaker round");
    await a.getByText(/TIE-BREAKER 2/).waitFor();
    assert.equal(
      await pages[3].getByRole("button", { name: "Agree & ready" }).count(),
      0,
    );
    for (const p of [a, pages[2]]) await click(p, "Agree & ready");
    await a.getByText(/2 ready/).waitFor();
    await click(a, "Start countdown");
    for (const p of [a, pages[2]]) await click(p, "Finish attempt");
    await a.getByText(/Joint leaders/).waitFor();
    await click(a, "Play Again");
    await a.getByText(/0 ready/).waitFor();
    await a.getByText("Awaiting reply", { exact: false }).first().waitFor();
    console.log(
      "Five accounts, mobile darts, stakes, prompts, live media, Stack tie-breaker and rematch passed",
    );
  } catch (e) {
    for (const p of pages)
      console.log((await p.locator("body").innerText()).slice(-500));
    throw e;
  }
}

async function placeBlock(a, firstBlock) {
  // The first WebGL mount can take an entire block cycle on five tabs.
  // Time the keypress against the running server attempt, not canvas mount.
  for (let attempt = 0; attempt < 3; attempt++) {
    await a.waitForFunction((at) => {
      const phase = (Date.now() - at) % 2100;
      return phase > 740 && phase < 1150;
    }, firstBlock);
    const move = a.waitForResponse(
      (r) =>
        r.url().endsWith("/local/rooms") &&
        r.request().postDataJSON().action === "move",
    );
    await a.keyboard.press("Space");
    const response = await move;
    if (response.ok()) break;
    const { error } = await response.json();
    assert.equal(error, "Timing changed. Try again.");
    console.log(
      "Retrying delayed tower input",
      response.request().postDataJSON().elapsed,
      Date.now() - firstBlock,
    );
  }
}
