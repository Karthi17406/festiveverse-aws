import assert from "node:assert/strict";

export async function meetingCheck(a, b, click, room, headers, base) {
  const pages = [a, b];
  const media = async (page, op) =>
    page.request.post(base + "/local/rooms", {
      headers: await headers(page),
      data: { code: room.code, op },
    });
  assert.equal((await media(b, "endMeeting")).status(), 403);
  async function sound(p) {
    await p.waitForFunction(
      async () => {
        const players = [...document.querySelectorAll(".studio audio")].filter(
          (e) =>
            !e.paused &&
            !e.muted &&
            e.srcObject?.getAudioTracks().some((t) => t.readyState === "live"),
        );
        if (players.length !== 1) return false;
        const el = players[0];
        if (!el.probe) {
          const ctx = new AudioContext();
          const analyser = ctx.createAnalyser();
          ctx.createMediaStreamSource(el.srcObject).connect(analyser);
          el.probe = { ctx, analyser };
        }
        const data = new Float32Array(2048);
        el.probe.analyser.getFloatTimeDomainData(data);
        return data.some((n) => Math.abs(n) > 0.001);
      },
      null,
      { polling: 100 },
    );
  }
  for (const p of pages) await click(p, "Toggle microphone");
  await Promise.all(pages.map(sound));
  console.log(
    "Non-silent decoded remote audio both directions with cameras off",
  );
  await click(a, "Explore village");
  const size = a.viewportSize();
  for (const [width, height] of [
    [1440, 820],
    [390, 680],
  ]) {
    await a.setViewportSize({ width, height });
    await click(a, "Participants");
    const panel = a.locator(".meetingPeople");
    await panel.waitFor();
    assert(
      await panel.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await panel
      .getByRole("button", { name: "Invite Friends" })
      .click({ trial: true });
    await click(a, "Copy invitation link");
    await panel.getByRole("status").waitFor();
    await a.screenshot({ path: "/tmp/fv-people-" + width + ".png" });
    await click(a, "Invite Friends");
    await a.getByPlaceholder("Name or username").fill("Snow");
    await a.screenshot({ path: "/tmp/fv-invite-" + width + ".png" });
    await click(a, "Close invitations");
    await click(a, "Close panel");
  }
  await a.setViewportSize(size);
  console.log("Village invitations reachable at desktop and phone widths");
  await click(a, "Minimize call");
  await a.locator(".studio").waitFor({ state: "hidden" });
  await Promise.all(pages.map(sound));
  await click(a, "Restore call");
  await a.waitForFunction(
    () => document.querySelectorAll("[data-player]").length === 2,
  );
  await click(a, "Expand");
  console.log("Village minimize, two-way audio and restore passed");
  await click(a, "Pin Holly");
  await click(a, "Unpin Holly");
  for (const p of pages) await click(p, "Call chat");
  await a.getByLabel("Call message").fill("Hello snow");
  await click(a, "Send");
  await b.getByText("Hello snow").waitFor();
  for (const p of pages) await click(p, "Close panel");
  await click(a, "Share screen");
  await b.waitForFunction(
    () => document.querySelector(".presentation video")?.videoWidth > 0,
  );
  await click(a, "Stop sharing");
  console.log("Remote presentation decoded, pinning and chat passed");
  await click(b, "Leave call");
  await a.waitForFunction(
    () => document.querySelectorAll("[data-player]").length === 1,
  );
  await b.getByRole("button", { name: "Create Private Room" }).waitFor();
  assert.equal(await b.getByRole("button", { name: /^Return to / }).count(), 0);
  await b.getByLabel("Invitation code or link").fill(room.invitation.code);
  await click(b, "Join Private Room");
  await click(b, "Camera off");
  await click(b, "Mic off");
  await b.waitForFunction(
    () => document.querySelector(".mirror video")?.videoWidth > 0,
  );
  await b.evaluate(
    () =>
      (window.previewId = document
        .querySelector(".mirror video")
        .srcObject.getVideoTracks()[0].id),
  );
  await click(b, "Join Celebration");
  await click(a, "Toggle camera");
  for (const p of pages)
    await p.waitForFunction(
      () =>
        [...document.querySelectorAll("[data-player] video")].filter(
          (v) => v.videoWidth > 0,
        ).length === 2,
    );
  assert(
    await b.evaluate(() =>
      [...document.querySelectorAll("[data-player] video")].some(
        (v) => v.srcObject?.getVideoTracks()[0]?.id === window.previewId,
      ),
    ),
  );
  for (const p of pages) {
    await p.evaluate(
      () =>
        (window.remoteAudio = document
          .querySelector(".studio audio")
          .srcObject.getAudioTracks()[0]),
    );
    await click(p, "Enter Aurora Club");
    await p.locator(".aurora").waitFor();
    await sound(p);
    await click(p, "Return to celebration room");
    await p.locator(".aurora").waitFor({ state: "detached" });
    assert(
      await p.evaluate(
        () =>
          window.remoteAudio ===
          document.querySelector(".studio audio").srcObject.getAudioTracks()[0],
      ),
    );
  }
  console.log(
    "Preview reused, two decoded videos and same audio track through Aurora",
  );
  await b.context().setOffline(true);
  await b.evaluate(() => {
    if (!window.signal || window.signal.readyState !== 1)
      throw Error("No active LiveKit signaling connection");
    window.previousSignal = window.signal;
    window.signal.close(4000, "transport test");
  });
  await b.waitForTimeout(1500);
  await b.context().setOffline(false);
  await b.waitForFunction(
    () =>
      window.signal !== window.previousSignal &&
      window.signal.readyState === 1 &&
      document
        .querySelector(".call-summary")
        ?.textContent.includes("connected · 2/16"),
  );
  console.log("LiveKit signaling socket restored");
  await Promise.all(pages.map(sound));
  await b.reload();
  await click(b, "Continue");
  await b.getByRole("button", { name: "Create Private Room" }).waitFor();
  assert.equal(await b.getByRole("button", { name: /^Return to / }).count(), 0);
  await b.getByLabel("Invitation code or link").fill(room.invitation.code);
  await click(b, "Join Private Room");
  await click(b, "Join Celebration");
  // The host can see a peer before that peer finishes joining.
  for (const page of pages) {
    await page.waitForFunction(
      () => document.querySelectorAll(".studio [data-player]").length === 2,
    );
  }
  await click(a, "Participants");
  a.once("dialog", (d) => d.accept());
  await click(a, "End meeting for everyone");
  for (const p of pages) {
    await p.locator(".studio").waitFor({ state: "detached" });
    assert.equal(
      await p.locator(".ready-card").count(),
      0,
      JSON.stringify(await p.getByRole("alert").allTextContents()),
    );
  }
  for (const p of pages) {
    await p.getByRole("button", { name: "Create Private Room" }).waitFor();
    assert.equal(
      await p.getByRole("button", { name: /^Return to / }).count(),
      0,
    );
    await p.getByLabel("Invitation code or link").fill(room.invitation.code);
    await click(p, "Join Private Room");
  }
  console.log("Brief browser offline cycle, refresh/rejoin, host end passed");
}
