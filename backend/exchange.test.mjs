import assert from "node:assert/strict";
import test from "node:test";
import { sqlite } from "./storage.mjs";
import { registerFixture } from "../scripts/registered-fixture.mjs";
import { wonder } from "./wonder.mjs";
import { cloudWonder } from "./cloudWonder.mjs";

const names = ["Ana", "Ben", "Cora", "Devi", "Eli"];
const code = "A123456789ABCDEF";
const room = {
  pk: "room:" + code,
  code,
  rev: 1,
  ttl: Math.ceil(Date.now() / 1000) + 900,
  members: names.map((id) => ({ id, name: id })),
};
function setup(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  db.put(room);
  for (const id of names) registerFixture(db, id, id);
  const run = (id, action = "read", fields = {}) =>
    wonder(db, id, { code, action, ...fields }, () => {});
  for (const id of names) {
    for (const [version, price] of ["5.50", "4.51", "4.50", "3"].entries())
      run(id, "add", {
        name: id + " gift " + version,
        price,
        currency: version === 3 ? "USD" : "INR",
        priority: "High",
        version,
      });
    run(id, "visibility", { visibility: "Private" });
  }
  return { run, db };
}
test("private draw, consent, shared budget, cancellation and persistent history", (t) => {
  const { run, db } = setup(t);
  const terms = { budget: "10.00", currency: "INR" };
  assert.throws(() => run("Ben", "createSanta", terms));
  assert.throws(() => run("Ana", "createSanta", { ...terms, budget: "0" }));
  const event = run("Ana", "createSanta", terms).santa.id;
  assert.throws(() => run("Ana", "drawSanta", { event }));
  for (const id of names) run(id, "joinSanta", { event, accept: true });
  assert.throws(() => run("Ben", "drawSanta", { event }));
  run("Ana", "drawSanta", { event });
  assert.throws(() => run("Ana", "drawSanta", { event }));
  assert.throws(() => run("Devi", "joinSanta", { event, accept: false }));
  const recipients = new Set();
  for (const id of names) {
    const result = run(id);
    assert.equal(result.lists.length, 1);
    const { assigned } = result.santa;
    assert.equal(result.santa.draw, undefined);
    assert.equal(result.lists[0].id, assigned);
    assert.notEqual(assigned, id);
    recipients.add(assigned);
  }
  assert.equal(recipients.size, 5);
  assert.deepEqual(db.get(room.pk), room);
  const giver = "Ana",
    to = run(giver).santa.assigned;
  const original = run(to).mine;
  const pick = (i, fields = {}) =>
    run(giver, "reserve", {
      event,
      to,
      item: original.items[i].id,
      version: run(giver).lists[0].version,
      ...fields,
    });
  assert.throws(() => pick(0, { event: null }));
  assert.throws(() => pick(0, { event: "stale" }));
  assert.throws(() => pick(3));
  const item = original.items[0].id;
  assert.equal(pick(0).santa.remaining, 450);
  assert.deepEqual(run(to).mine, original);
  assert.throws(() => pick(1));
  assert.throws(() => run(to, "cancel", { to, item }));
  assert.equal(run(giver, "cancel", { to, item }).santa.remaining, 1000);
  pick(0);
  assert.equal(
    run(giver, "purchase", { to, item }).picked[0].status,
    "Purchased",
  );
  assert.equal(run(giver, "given", { to, item }).picked[0].status, "Given");
  assert.throws(() => run(giver, "cancel", { to, item }));
  assert.equal(pick(2).santa.remaining, 0);
  assert.throws(() => pick(1));
  assert.equal(run(to).inbox.length, 0);
  run("Ana", "closeSanta", { event });
  assert.equal(run(giver).lists.length, 0);
  assert.equal(run(giver, "read", { code: undefined }).picked.length, 2);
  run(to, "delete", { item, version: original.version });
  assert.equal(run(giver).picked.find((g) => g.item === item).status, "Given");
});
test("account visibility, feed redaction, room-only browsing and own picks", (t) => {
  const { run } = setup(t);
  const target = "Cora",
    item = run(target).mine.items[0].id;
  assert.equal(run("Ben").lists.length, 0);
  assert.throws(() => run(target, "reserve", { to: target, item, version: 4 }));
  run(target, "visibility", { visibility: "Celebration Room Participants" });
  assert.equal(run("Ben").lists.length, 1);
  assert.equal(
    run("Ben", "read", { visit: target, code: undefined }).lists.length,
    0,
  );
  run(target, "visibility", { visibility: "Followers" });
  assert.equal(run("Ben").lists.length, 0);
  run("Ben", "follow", { to: target });
  assert.equal(run("Ben").lists.length, 1);
  assert.equal(run("Ben", "unfollow", { to: target }).lists.length, 0);
  assert.equal(run("Ben", "follow", { to: target }).lists.length, 1);
  run(target, "add", { name: "Surprise", version: 4 });
  run(target, "visibility", { visibility: "Private" });
  const response = run("Ben", "read", { visit: target });
  assert.equal(response.lists.length, 0);
  assert(!JSON.stringify(response).includes("Surprise"));
  run(target, "visibility", { visibility: "Public" });
  assert.equal(
    run("Eli", "read", { visit: target, code: undefined }).lists.length,
    1,
  );
});

test("Dynamo adapter checks revisions, rejects competing picks and resolves authorized private images", async () => {
  const rows = new Map([[room.pk, room]]),
    files = new Map();
  const client = {
    async send({ input }) {
      if (input.Key) return { Item: structuredClone(rows.get(input.Key.pk)) };
      for (const tx of input.TransactItems) {
        const op = tx.Put || tx.ConditionCheck;
        const key = (op.Item || op.Key).pk;
        if (rows.get(key)?.rev !== op.ExpressionAttributeValues?.[":v"])
          throw Object.assign(Error(), {
            name: "TransactionCanceledException",
          });
      }
      for (const { Put } of input.TransactItems)
        if (Put) rows.set(Put.Item.pk, structuredClone(Put.Item));
    },
  };
  const images = {
    store(data) {
      files.set("file", data);
      return "file";
    },
    read(key) {
      return files.get(key);
    },
  };
  const run = (sub, action, fields = {}) =>
    cloudWonder(
      client,
      "table",
      { sub, name: sub, exp: room.ttl, email_verified: true, token_use: "id" },
      { action, code, ...fields },
      () => {},
      images,
    );
  await assert.rejects(run("Outsider", "read"));
  const photo = "data:image/jpeg;base64,/9j/AA==";
  const item = (
    await run("Ana", "add", { name: "Ring", price: "15", photo, version: 0 })
  ).mine.items[0].id;
  assert(!JSON.stringify(rows.get("wishes:Ana")).includes("base64"));
  assert.equal((await run("Ben", "read")).lists[0].items[0].photo, photo);
  const fields = { item, to: "Ana", version: 1 };
  const attempts = await Promise.allSettled(
    ["Ben", "Eli"].map((id) => run(id, "reserve", fields)),
  );
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  const winner = attempts[0].status === "fulfilled" ? "Ben" : "Eli";
  assert.equal((await run(winner, "read")).picked[0].product.photo, photo);
  assert.equal((await run(winner, "given", fields)).picked[0].status, "Given");
  await run("Ana", "visibility", { visibility: "Private" });
  assert(!(await run("Cora", "read")).lists.some((f) => f.id === "Ana"));
});
