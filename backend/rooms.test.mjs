import test from "node:test";
import assert from "node:assert/strict";
import { rooms } from "./rooms.mjs";
import { handler } from "./index.mjs";
const user = (sub) => ({
  sub,
  name: sub,
  exp: Date.now() / 1000 + 900,
  email_verified: true,
  token_use: "id",
});
const create = { op: "create", name: "Snow", coat: "Honey" };
function start() {
  const items = new Map(),
    events = [];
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
        if (v !== undefined && (items.get(item.pk)?.rev ?? 0) !== v)
          return false;
        items.set(item.pk, structuredClone(item));
        return true;
      },
    },
    async (to, data) => events.push({ to, data }),
  );
  return { ...api, events, items };
}
test("reject guests, unverified, expired and wrong audience", async () => {
  const { request } = start();
  for (const u of [
    null,
    { ...user("a"), email_verified: "false" },
    { ...user("a"), exp: 1 },
    { ...user("a"), token_use: "access" },
  ])
    await assert.rejects(request(u, create));
  assert.equal(
    (
      await handler({
        requestContext: { authorizer: { claims: { aud: "invalid" } } },
        body: "{}",
      })
    ).statusCode,
    403,
  );
});
test("conditional writes protect sixth seat and transfer host on leave", async () => {
  const { request, items } = start();
  const { code, invitation } = await request(user("a"), create);
  const join = { ...create, op: "join", code: invitation.code };
  for (const id of ["b", "c", "d", "e", "f", "g"])
    await request(user(id), { ...join, op: "ask" });
  const results = await Promise.allSettled(
    ["b", "c", "d", "e", "f", "g"].map((target) =>
      request(user("a"), { op: "admit", code, target }),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 5);
  assert.equal((await request(user("b"), join)).members.length, 6);
  await request(user("a"), { op: "leave", code });
  assert.equal((await request(user("b"), join)).host, "b");
  items.get("room:" + code).ttl = 0;
  await assert.rejects(request(user("a"), join));
});
test("single-use tickets, isolated movement, reconnect, removal and validation", async () => {
  const { request, socket, events } = start();
  const { code, invitation } = await request(user("a"), create);
  const other = await request(user("c"), create);
  const ticket = { op: "ticket", code };
  await assert.rejects(request(user("b"), ticket));
  await request(user("b"), { ...create, op: "join", code: invitation.code });
  await request(user("b"), { ...create, op: "ask", code: invitation.code });
  await request(user("a"), { op: "admit", target: "b", code });
  async function connect(id, key, invite = code) {
    const t = await request(user(id), { ...ticket, code: invite });
    await socket("$connect", key, t);
    await assert.rejects(socket("$connect", "duplicate", t));
    await socket("$default", key, { type: "hello" });
  }
  await connect("a", "one");
  await connect("b", "two");
  await connect("c", "three", other.code);
  await connect("b", "new");
  await socket("$disconnect", "two", {});
  const pose = {
    type: "move",
    id: "spoof",
    x: 0,
    y: 0,
    z: 0,
    heading: 1,
    action: "Walk",
  };
  events.length = 0;
  await socket("$default", "one", pose);
  assert.deepEqual(
    events.map((e) => [e.to, e.data.id]),
    [["new", "a"]],
  );
  await assert.rejects(socket("$default", "one", { ...pose, x: NaN }));
  await request(user("a"), { op: "leave", code });
  await assert.rejects(socket("$default", "one", pose));
});

test("media preparation rejects outsiders and non-hosts before SDK calls", async () => {
  const { media } = await import("./media.mjs");
  let calls = 0;
  const adapter = media(
    {
      send: () => {
        calls++;
      },
    },
    "ap-south-1",
  );
  const r = {
    ttl: Date.now() / 1000 + 100,
    members: [{ id: "host" }, { id: "friend" }],
  };
  await assert.rejects(adapter.start(r, "friend"), /Host/);
  await assert.rejects(adapter.attend(r, "outsider"), /Membership/);
  assert.equal(calls, 0);
});
test("invitation code and link expire, rotate and revoke together without evicting members", async () => {
  const { request, items } = start();
  const { code, invitation } = await request(user("host"), create);
  const join = (id, value) =>
    request(user(id), { ...create, op: "join", code: value });
  await assert.rejects(join("outsider", code));
  await join("friend", invitation.token);
  await request(user("friend"), {
    ...create,
    op: "ask",
    code: invitation.token,
  });
  await request(user("host"), { op: "admit", code, target: "friend" });
  await assert.rejects(request(user("friend"), { op: "revoke", code }));
  await request(user("host"), { op: "revoke", code });
  for (const value of [invitation.token, invitation.code])
    await assert.rejects(join("new", value));
  await request(user("friend"), { op: "ticket", code });
  const next = await request(user("host"), { op: "renew", code });
  assert.notEqual(next.invitation.token, invitation.token);
  await join("new", next.invitation.code);
  items.get("room:" + code).invitation.until = 1;
  await assert.rejects(join("later", next.invitation.token));
});
test("waiting users see no chat or admission queue, only hosts admit, lock, reject or remove", async () => {
  const { request } = start(),
    host = user("owner"),
    guest = user("visitor");
  const { code, invitation } = await request(host, create);
  const ask = { ...create, op: "ask", code: invitation.token };
  const action = (op) => ({ op, code, target: guest.sub });
  await request(host, { op: "activity", kind: "chat", text: "private", code });
  const preview = await request(guest, ask);
  assert.equal(preview.asked, true);
  assert.equal(preview.party, undefined);
  assert.equal(preview.pending, undefined);
  assert.equal(preview.hostName, "owner");
  await assert.rejects(
    request(guest, { op: "activity", kind: "chat", text: "hello", code }),
  );
  await assert.rejects(request(guest, action("ticket")));
  await request(host, action("reject"));
  await assert.rejects(request(guest, { ...ask, op: "check" }));
  await request(host, action("lock"));
  await assert.rejects(request(guest, ask));
  await request(host, action("unlock"));
  await request(guest, ask);
  await request(host, action("admit"));
  assert.equal(
    (await request(guest, { ...ask, op: "check" })).party.chat[0].text,
    "private",
  );
  for (const op of [
    "lock",
    "unlock",
    "admit",
    "reject",
    "remove",
    "renew",
    "revoke",
  ])
    await assert.rejects(request(guest, { ...action(op), target: "owner" }));
  await request(host, action("remove"));
  await assert.rejects(request(guest, action("ticket")));
  await assert.rejects(request(guest, ask));
});
