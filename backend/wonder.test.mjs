import { registerFixture } from "../scripts/registered-fixture.mjs";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import test from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "./storage.mjs";
import { wonder } from "./wonder.mjs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const code = "AB".repeat(8),
  details = {
    name: "Fox",
    description: "Arctic",
    price: "₹799",
    url: "https://example.org/fox",
  };
function fixture(t) {
  const file = join(mkdtempSync(join(tmpdir(), "wishes-")), "test.sqlite");
  let db = sqlite(file);
  t.after(() => db.close());
  db.put({
    pk: "room:" + code,
    ttl: Date.now() / 1000 + 600,
    members: ["Olive", "Robin", "Holly"].map((name) => ({
      id: name + "-id",
      name,
    })),
  });
  for (const name of ["Olive", "Robin", "Holly"])
    registerFixture(db, name + "-id", name);
  const events = [];
  const run = (name, action = "read", args = {}) =>
    wonder(db, name + "-id", { action, code, ...args }, (affected, owner) =>
      events.push({ affected, owner }),
    );
  const item = run("Olive", "add", { ...details, version: 0 }).mine.items[0].id;
  return {
    run,
    file,
    events,
    args: { to: "Olive-id", item, version: 1 },
    restart() {
      db.close();
      db = sqlite(file);
    },
  };
}
test("owner CRUD, ordering, validation and room visibility", (t) => {
  const { run, args } = fixture(t);
  assert.equal(run("Robin").lists[0].items[0].name, "Fox");
  assert.throws(() => run("Outsider"));
  assert.throws(() => run("Robin", "delete", { ...args, version: 0 }));
  assert.throws(() =>
    run("Olive", "edit", { ...args, ...details, url: "javascript:alert(1)" }),
  );
  run("Olive", "edit", { ...args, ...details, name: "Red fox" });
  run("Olive", "add", { ...details, version: 2 });
  assert.equal(
    run("Olive", "move", { ...args, version: 3, direction: 1 }).mine.items[1]
      .name,
    "Red fox",
  );
  assert.equal(
    run("Olive", "delete", { ...args, version: 4 }).mine.items.length,
    1,
  );
});
test("competing holds, cancellation and privacy", async (t) => {
  const { run, args } = fixture(t);
  const results = await Promise.allSettled(
    ["Robin", "Holly"].map(async (n) => run(n, "reserve", args)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const owner = run("Olive").mine;
  assert.equal(owner.items[0].status, "Available");
  assert.equal(owner.version, 1);
  assert.doesNotMatch(JSON.stringify(owner), /Robin|holder/);
  assert.equal(run("Holly").lists[0].items[0].status, "Reserved");
  assert.throws(() => run("Holly", "cancel", args));
  run("Robin", "cancel", args);
  run("Holly", "reserve", { ...args, version: 3 });
});
for (const reveal of [true, false])
  test("delivery and restart, reveal=" + reveal, (t) => {
    const { run, args, restart, events } = fixture(t);
    run("Robin", "reserve", args);
    const send = () =>
      run("Robin", "deliver", {
        ...args,
        version: 2,
        message: "Hello",
        reveal,
      });
    send();
    assert.throws(send);
    assert.throws(() => run("Robin", "cancel", args));
    assert(events.at(-1).affected.has("Olive-id"));
    restart();
    const [e] = run("Olive").inbox;
    assert.equal(e.gift, undefined);
    assert.doesNotMatch(JSON.stringify(e), /Robin/);
    assert.throws(() => run("Holly", "open", { item: e.id }));
    const [opened] = run("Olive", "open", { item: e.id }).inbox;
    assert.equal(opened.gift.name, "Fox");
    assert.equal(opened.from, reveal ? "Robin" : "Anonymous");
    assert(!JSON.stringify(opened).includes("Robin-id"));
  });
test("private and room greetings, authorization, unread state", (t) => {
  const { run, restart, events } = fixture(t);
  run("Holly", "message", { to: "Robin-id", reveal: false, message: "Secret" });
  assert(!events.at(-1).affected.has("Olive-id"));
  assert.equal(run("Olive").inbox.length, 0);
  const [e] = run("Robin").inbox;
  assert.equal(e.from, "Anonymous");
  assert.equal(e.read, false);
  run("Robin", "open", { item: e.id });
  run("Holly", "message", { to: "room", reveal: true, message: "All" });
  restart();
  assert.equal(run("Robin").inbox[1].read, true);
  assert.equal(run("Olive").inbox[0].from, "Holly");
  assert.throws(() =>
    run("Robin", "message", { to: "unknown", message: "No", reveal: false }),
  );
});
test("two database connections race for the same wish", async (t) => {
  const { file, args } = fixture(t);
  const source = `
 import {workerData,parentPort} from "node:worker_threads"
 import {sqlite} from "${new URL("./storage.mjs", import.meta.url)}"
 import {wonder} from "${new URL("./wonder.mjs", import.meta.url)}"
 const db=sqlite(workerData.file)
 parentPort.once("message",()=>{
 try{wonder(db,workerData.id,workerData.body,()=>{});parentPort.postMessage("reserved")}
 catch(e){parentPort.postMessage(e.message)}
 finally{db.close()}
 })
 parentPort.postMessage("ready")`;
  const workers = ["Robin-id", "Holly-id"].map(
    (id) =>
      new Worker(
        new URL("data:text/javascript," + encodeURIComponent(source)),
        {
          workerData: { file, id, body: { action: "reserve", code, ...args } },
        },
      ),
  );
  await Promise.all(workers.map((w) => once(w, "message")));
  const results = workers.map((w) => once(w, "message"));
  workers.forEach((w) => w.postMessage("start"));
  assert.deepEqual((await Promise.all(results)).flat().sort(), [
    "Already reserved.",
    "reserved",
  ]);
});
test("minimal wish persists once and is visible only to permitted friends", (t) => {
  const { run, restart } = fixture(t);
  const wish = { name: " Arctic fox ", price: "₹799", version: 1 };
  assert.throws(() => run("Olive", "add", { ...wish, name: " " }));
  assert.throws(() => run("Olive", "add", { ...wish, photo: "bad" }));
  run("Olive", "add", wish);
  assert.throws(() => run("Olive", "add", wish), /List changed/);
  restart();
  const saved = run("Olive").mine.items;
  assert.equal(saved.length, 2);
  assert.equal(saved[1].url, "");
  assert.equal(saved[1].name, "Arctic fox");
  assert.deepEqual(run("Robin").lists[0].items, saved);
  assert.throws(() => run("Outsider"));
});
