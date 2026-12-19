// Chromium generated test devices exercise transport only. No physical media or external services.
import { installProbe, measureProbe } from "./sync-probe.mjs";
const sharing=process.argv.includes("--share");
const sync = process.argv.includes("--sync");
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = "http://127.0.0.1:5190/";
const origin=new URL(base).origin
const storage=await fetch(origin+"/local/test-storage",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:"{}"})
assert(storage.ok&&(await storage.json()).disposable===true,"Use FV_DATABASE=:memory: for browser tests. No accounts created.")
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    ...(sharing?["--auto-select-tab-capture-source-by-title=FestiveVerse","--enable-usermedia-screen-capturing"]:[]),
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const pages = [],
  errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const pass = randomUUID() + "A1!";
async function account(name, invite = "") {
  const p = await browser.newPage({ viewport: { width: 1024, height: 760 } });
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => {
    errors.push(e.name);
    console.log("Page error", e.message.slice(0, 100));
  });
  p.on("response", async (r) => {
    if (r.status() >= 400)
      console.log("HTTP", r.status(), new URL(r.url()).pathname);
  });
  await p.addInitScript(() => {
    const Native = window.WebSocket;
    window.signals = [];
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args);
        if (new URL(this.url).port === "7880") window.signals.push(this);
      }
    };
    const get = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    window.captures = [];
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await get(options);
      window.captures.push(...stream.getTracks());
      return stream;
    };
  });
  await p.goto(base + invite);
  await p.click(".enter");
  await click(p, "Create account");
  await p.fill("[name=name]", name);
  await p.fill("[name=username]",name+"_"+randomUUID().slice(0,8));
  await p.fill("[name=email]", randomUUID() + "@example.test");
  await p.fill("[name=password]", pass);
  await p.click(".primary");
  await p.waitForSelector("text=Account created.");
  await p.fill("[name=password]", pass);
  await p.click(".primary");
  if (name === "Alex") await click(p, "Cranberry");
  await click(p, "Continue");
  await click(p, invite ? "Join Private Room" : "Create Private Room");
  await p.waitForSelector(".ready-card");
  pages.push(p);
  return p;
}
async function count(n) {
  await Promise.all(
    pages.map((p) =>
      p.waitForFunction(
        (n) => document.querySelectorAll("[data-player]").length === n,
        n,
      ),
    ),
  );
  console.log(n, "participants present in all contexts");
}
try {
  let link = "";
  for (const name of ["Alex", "Robin", "Holly", "Snow", "Pine"]) {
    const p = await account(name, link);
    if (!link) {
      await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await click(p, "Copy invitation link");
      link = new URL(await p.evaluate(() => navigator.clipboard.readText()))
        .hash;
      assert.match(link, /^#invite=[0-9A-F]{48}$/);
      await click(p, "Camera off");
      await p.getByRole("alert").waitFor();
      await click(p, "Mic off");
      await p.getByText(/Could not open microphone/).waitFor();
      console.log("Camera and microphone permission denial handled");
    }
    await p.context().grantPermissions(["camera", "microphone"]);
    await click(p, "Camera off");
    await click(p, "Mic off");
    await p.waitForSelector("meter");
    await p.waitForFunction(
      () => document.querySelector(".mirror video")?.videoWidth > 0,
    );
    await click(p, "Test speakers");
    if (sync && name === "Robin") await installProbe(p);
    if (link && pages.length > 1) {
      await click(p, "Request entry");
      await click(pages[0], "Admit " + name);
    }
    await click(p, "Join Celebration");
    await p.waitForSelector("[data-player]");
    if ([2, 3, 5].includes(pages.length)) await count(pages.length);
    if(sharing&&pages.length===2){
     const [host,b]=pages
     await host.bringToFront()
     await click(host,"Share screen")
     await b.waitForFunction(()=>document.querySelector(".presentation video")?.videoWidth>0)
     await b.getByText("Alex is presenting").waitFor()
     await click(host,"Stop sharing")
     await b.locator(".presentation").waitFor({state:"detached"})
     await count(2)
     console.log("Browser screen track decoded, presenter identified, grid restored")
     await b.evaluate(()=>{navigator.mediaDevices.getDisplayMedia=async()=>{throw new DOMException("Denied","NotAllowedError")}})
     await click(b,"Share screen")
     await b.getByText(/Screen sharing was cancelled/).waitFor()
     console.log("Injected browser screen denial handled")
     await host.screenshot({path:"/tmp/fv-call-9c.png"})
     break
    }
    if (sync && pages.length === 2) {
      await measureProbe(pages[0]);
      break;
    }
  }
  if (!sync&&!sharing) {
    const [host, b] = pages;
    await host.waitForFunction(
      () =>
        [...document.querySelectorAll("figure video")].filter(
          (v) => v.videoWidth > 0,
        ).length === 5,
    );
    console.log("Five synthetic video feeds decoded");
    await click(b, "Toggle camera");
    await b.waitForSelector('[aria-label="Toggle camera"][aria-pressed=false]');
    await click(b, "Toggle camera");
    await b.waitForSelector('[aria-label="Toggle camera"][aria-pressed=true]');
    await click(host, "Mute Robin");
    await b.waitForSelector(
      '[aria-label="Toggle microphone"][aria-pressed=false]',
    );
    await click(b, "Toggle microphone");
    await b.waitForSelector(
      '[aria-label="Toggle microphone"][aria-pressed=true]',
    );
    await click(b, "Raise hand");
    await host.locator('[aria-label="Hand raised"]').first().waitFor();
    await click(b, "Reactions");
    await click(b, "🎉");
    await host.locator(".reaction").first().waitFor();
    await click(host, "Devices");
    await host.getByLabel("Volume Robin").press("Home");
    await host
      .getByLabel("Volume Robin")
      .evaluate((e) => e.dispatchEvent(new Event("change", { bubbles: true })));
    for (const label of ["Camera", "Microphone", "Speaker"]) {
      const sel = host.locator('select[aria-label="' + label + '"]');
      if (!(await sel.count())) continue;
      const ids = await sel.evaluate((el) =>
        [...el.options].map((o) => o.value).filter(Boolean),
      );
      console.log(label, ids.length, "available");
      if (ids.length > 1) {
        const next = ids.find((v) => v !== undefined && v !== ids[0]);
        await sel.selectOption(next);
        await host.waitForFunction(
          ({ label, next }) =>
            document.querySelector('select[aria-label="' + label + '"]')
              .value === next,
          { label, next },
        );
        console.log(label, "selection updated");
      }
    }
    await click(host, "Close panel");
    await b.setViewportSize({ width: 375, height: 740 });
    assert(
      await b.evaluate(
        () => document.querySelector(".celebration").scrollWidth <= innerWidth,
      ),
    );
    await b.setViewportSize({ width: 1024, height: 760 });
    console.log("Hand, reactions, volume control and mobile width passed");
    for (const p of [host, b]) await click(p, "Call chat");
    await host.fill('[aria-label="Call message"]', "Merry Christmas");
    await click(host, "Send");
    await b.getByText(/Merry Christmas/).waitFor();
    console.log("Camera, mic, host mute and chat passed");
    const start = await b.evaluate(() => {
      const n = window.signals.length;
      window.signals.at(-1).close(4000, "test interruption");
      return n;
    });
    assert(start > 0);
    await b.waitForFunction(
      (n) =>
        window.signals.length > n && window.signals.at(-1).readyState === 1,
      start,
    );
    await b.waitForFunction(
      () =>
        document.querySelectorAll("[data-player]").length === 5 &&
        document.body.innerText.includes("connected · 5/5"),
    );
    console.log("LiveKit signal reconnected to five-member room");
    await click(b, "Explore village");
    await b.waitForSelector("main.inside");
    await b.waitForSelector("[data-player]");
    await click(b, "Expand");
    await click(b, "Leave call");
    await b.waitForSelector(".ready-card");
    await b.waitForFunction(
      () =>
        window.captures.length > 0 &&
        window.captures.every((t) => t.readyState === "ended"),
    );
    console.log("Local preview and call tracks released");
    await host.waitForFunction(
      () => document.querySelectorAll("[data-player]").length === 4,
    );
    await click(b, "Join Celebration");
    await count(5);
    console.log("Village continuity, leave and rejoin passed");
    await click(host, "Participants");
    await click(host, "Mute all");
    await pages[2].waitForSelector(
      '[aria-label="Toggle microphone"][aria-pressed=false]',
    );
    await click(host, "Lock room");
    await click(host, "Unlock room");
    await click(host, "Remove Pine");
    await pages[4].getByText(/host removed you/).waitFor();
    await host.waitForFunction(
      () => document.querySelectorAll("[data-player]").length === 4,
    );
    console.log("Mute all, lock/unlock and removal passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
