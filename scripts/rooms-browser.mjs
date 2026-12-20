import { sqlite } from "../backend/storage.mjs";
import { wonder } from "../backend/wonder.mjs";
import { registerFixture } from "./registered-fixture.mjs";
const database = sqlite(":memory:");
// Local protocol integration only. No AWS identity, DynamoDB or network endpoint.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { rooms } from "../backend/rooms.mjs";
import { randomUUID } from "node:crypto";
const items = new Map(),
  clients = new Map();
const api = rooms(
  {
    async get(k) {
      return structuredClone(items.get(k));
    },
    async take(k) {
      const v = items.get(k);
      items.delete(k);
      return v;
    },
    async put(item, v) {
      if (v !== undefined && (items.get(item.pk)?.rev ?? 0) !== v) return false;
      items.set(item.pk, structuredClone(item));
      return true;
    },
  },
  async (to, msg) => clients.get(to)?.send(JSON.stringify(msg)),
);
const browser = await chromium.launch({ channel: "chrome" });
async function player(name, invite = "") {
  registerFixture(database, name, name);
  const p = await browser.newPage();
  p.setDefaultTimeout(25000);
  p.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  await p.route("**/src/auth/service.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export const configured=true, logout=async()=>{}, identityToken=()=> "local", session=async()=>({id:"${name}",name:"${name}",email:"${name}@example.test"})`,
    }),
  );
  await p.route("**/local/rooms", async (route) => {
    const body = route.request().postDataJSON();
    if (body.op === "memberships") return route.fulfill({json:[]});
    if (body.op === "wonder") {
      if (body.code && items.has("room:" + body.code))
        database.put(items.get("room:" + body.code));
      return route.fulfill({ json: wonder(database, name, body, () => {}) });
    }
    const result = await api.request(
      {
        sub: name,
        name,
        email_verified: true,
        token_use: "id",
        exp: Date.now() / 1000 + 900,
      },
      route.request().postDataJSON(),
    );
    await route.fulfill({
      json: result,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await p.routeWebSocket("ws://127.0.0.1:5173/local/socket**", (s) => {
    const id = randomUUID();
    clients.set(id, s);
    const ready = api.socket("$connect", id, {
      ticket: new URL(s.url()).searchParams.get("ticket"),
    });
    s.onMessage(async (msg) => {
      await ready;
      await api.socket("$default", id, JSON.parse(msg));
    });
    s.onClose(() => {
      clients.delete(id);
      api.socket("$disconnect", id, {}).catch(() => {});
    });
  });
  await p.goto("http://127.0.0.1:5173/" + invite);
  await p.click("text=Continue");
  return p;
}
try {
  const a = await player("Robin");
  await a.click("text=Create Private Room");
  const code = await a.locator("code").innerText();
  const b = await player("Holly", "#invite=" + code);
  await b.click("text=Join Private Room");
  await b.getByRole("button", { name: "Request entry" }).click();
  await a.getByRole("button", { name: "Admit Holly" }).click();
  await a.getByText(/Holly · Online/).waitFor();
  for (const p of [a, b]) await p.click("text=Enter Village");

  await a.getByText("Holly", { exact: true }).waitFor();
  await b.getByText("Robin", { exact: true }).waitFor();
  const checkMove = async (sender, receiver, who) => {
    await sender.keyboard.down("w");
    await receiver.waitForFunction(async (id) => {
      const url = performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/src/rooms/useRooms.ts"))?.name;
      if (!url) return false;
      const pose = (await import(url)).usePeers.getState().poses[id];
      return pose?.action === "Walk" && pose.z < 75;
    }, who);
    await sender.keyboard.up("w");
  };
  await checkMove(a, b, "Robin");
  await checkMove(b, a, "Holly");
  const first = [...clients.keys()][0];
  await clients.get(first).close();
  await a.getByText("Holly", { exact: true }).waitFor({ state: "detached" });
  await a.getByText("Holly", { exact: true }).waitFor();
  assert(
    [...clients.keys()].some(
      (k) => k !== first && items.get("socket:" + k)?.id === "Robin",
    ),
  );
  console.log("Reciprocal walking snapshots and automatic reconnect passed");
  await b.click("[aria-label=Menu]");
  await b.click("text=Celebration lobby");
  await b.click("text=Leave room");
  await a.getByText("Holly", { exact: true }).waitFor({ state: "detached" });
  console.log(
    "Local two-tab invite, online presence, reciprocal avatar labels and leave passed",
  );
} finally {
  await browser.close();
  database.close();
}
