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
test("accepts API Gateway authorizer claims with string values and a date-string exp", async () => {
  const { request } = start();
  const date = (offset) =>
    new Date(Date.now() + offset).toUTCString().replace("GMT", "UTC");
  const claims = (offset) => ({
    sub: "gw",
    name: "gw",
    exp: date(offset),
    email_verified: "true",
    token_use: "id",
  });
  const room = await request(claims(900_000), create);
  assert.ok(room.code);
  const { ticket } = await request(claims(900_000), { op: "ticket", code: room.code });
  assert.match(ticket, /^[a-f0-9]{48}$/);
  await assert.rejects(request(claims(-60_000), create));
});
test("conditional writes protect sixteenth seat and transfer host on leave", async () => {
  const { request, items } = start();
  const { code, invitation } = await request(user("a"), create);
  const join = { ...create, op: "join", code: invitation.code };
  const guests = [..."bcdefghijklmnop"];
  for (const id of guests) await request(user(id), { ...join, op: "ask" });
  const results = await Promise.allSettled(
    guests.map((target) => request(user("a"), { op: "admit", code, target })),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 15);
  assert.equal((await request(user("b"), join)).members.length, 16);
  await assert.rejects(request(user("q"), { ...join, op: "ask" }), /Room full/);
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
  events.length = 0;
  for (const to of ["a", "c", "b", "b"])
    await socket("$default", "one", { type: "snowball", from: "spoof", to });
  assert.deepEqual(events.map((e) => e.to).sort(), ["new", "one"]);
  for (const e of events)
    assert.deepEqual(e.data, { snowball: true, from: "a", to: "b" });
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
test("Frost attempts are private to each room and survive reconnect", async () => {
  const { request } = start();
  const a = await request(user("a"), create);
  const b = await request(user("a"), create);
  const play = {
    op: "activity",
    kind: "frost",
    game: "tower",
    action: "play",
    code: a.code,
  };
  await assert.rejects(request(user("x"), play));
  const run = (await request(user("a"), play)).party.frost.tower.a.run;
  const join = (code) => request(user("a"), { ...create, op: "join", code });
  assert.equal(
    (await join(a.invitation.code)).party.frost.tower.a.run.id,
    run.id,
  );
  assert(!(await join(b.invitation.code)).party?.frost);
});

test("arena profiles and challenge consent stay inside the authenticated room", async () => {
  const { request } = start();
  const owner = {
    ...user("owner"),
    preferred_username: "snow",
    picture: "https://example.org/avatar.jpg",
  };
  const first = await request(owner, create),
    second = await request(owner, create);
  const lookup = { op: "arenaProfile", target: "owner", code: first.code };
  assert.deepEqual(await request(owner, lookup), {
    username: "snow",
    picture: owner.picture,
  });
  await assert.rejects(request(user("guest"), lookup));
  await assert.rejects(request(owner, { ...lookup, target: "guest" }));
  const invite = {
    op: "activity",
    kind: "frost",
    action: "invite",
    game: "tower",
    challenge: "Friendly Stakes",
    amount: 8,
  };
  const a = await request(owner, { ...invite, code: first.code });
  const b = await request(owner, { ...invite, code: second.code });
  assert.notEqual(a.party.frost.event.id, b.party.frost.event.id);
  const vote = {
    ...invite,
    code: second.code,
    event: a.party.frost.event.id,
    action: "vote",
    yes: true,
  };
  await assert.rejects(request(owner, vote));
  await assert.rejects(request(user("guest"), { ...vote, code: first.code }));
});

test("spectators are scoped to an online player, game, session and authenticated room", async () => {
  const { request, socket, events, items } = start();
  const { code, invitation } = await request(user("a"), create);
  const ticket = { op: "ticket", code };
  async function connect(id, key = id) {
    await socket("$connect", key, await request(user(id), ticket));
    await socket("$default", key, { type: "hello" });
  }
  await connect("a");
  for (const id of ["b", "c", "d", "e"]) {
    await request(user(id), { ...create, op: "join", code: invitation.code });
    await request(user(id), { ...create, op: "ask", code: invitation.code });
    await request(user("a"), { op: "admit", target: id, code });
    await connect(id);
  }
  const last = (id) =>
    events.findLast((e) => e.to === id && e.data.room)?.data.room;
  const command = (id, action, fields = {}) =>
    socket("$default", id, { type: "live", code, action, ...fields });
  const play = (id, game) =>
    request(user(id), {
      op: "activity",
      kind: "frost",
      code,
      game,
      action: "play",
    });
  const a = await play("a", "racers");
  const run = a.party.frost.racers.a.run;
  const target = { player: "a", game: "racers", session: run.id };
  assert.equal(a.live.length, 1);
  for (const id of ["b", "c", "d", "e"]) {
    assert.equal(last(id).live[0].session, run.id);
    assert.equal(last(id).party.frost.racers.a.run.seed, undefined);
  }
  await assert.rejects(request(user("outsider"), ticket));
  await assert.rejects(
    request(user("outsider"), { op: "arenaProfile", code, target: "a" }),
  );
  await assert.rejects(command("unknown", "watch", target));
  for (const fields of [
    { game: "darts" },
    { player: "e" },
    { session: "expired" },
    { code: "wrong" },
  ]) {
    await command("b", "watch", { ...target, ...fields });
    assert.equal(last("b").watching, undefined);
  }
  await Promise.all(["b", "c"].map((id) => command(id, "watch", target)));
  assert.equal(last("a").live[0].viewers, 2);
  assert.equal(last("b").party.frost.racers.a.run.seed, run.seed);
  assert.equal(last("b").party.frost.racers.a.run.xp, undefined);
  await command("b", "close", { session: "stale" });
  assert.equal(last("b").watching, run.id);
  await command("b", "close", target);
  assert.equal(last("b").watching, undefined);
  assert.equal(last("a").live[0].viewers, 1);
  await command("b", "watch", target);
  await assert.rejects(
    request(user("b"), {
      op: "activity",
      code,
      kind: "frost",
      game: "racers",
      action: "move",
      step: 0,
      run: run.id,
      lane: 1,
    }),
  );
  const clap = { session: run.id, item: "👏" };
  await command("d", "react", clap);
  await command("b", "react", clap);
  await command("b", "react", clap);
  await command("a", "mute", { muted: true });
  await command("c", "react", clap);
  assert.deepEqual(
    events.filter((e) => e.data.cheer).map((e) => e.to),
    ["a"],
  );
  const d = await play("d", "tower");
  const stack = d.live.find((l) => l.game === "tower");
  await command("c", "watch", stack);
  assert.deepEqual(
    last("a").live.map((l) => l.viewers),
    [1, 1],
  );
  assert.equal(last("c").party.frost.racers.a.run.seed, undefined);
  await socket("$disconnect", "c", {});
  assert.equal(last("a").live[1].viewers, 0);
  await connect("c", "rejoined");
  await command("rejoined", "watch", stack);
  assert.equal(last("a").live[1].viewers, 1);
  await command("a", "privacy", { privateGame: true });
  await command("b", "watch", target);
  assert.equal(last("b").watching, undefined);
  assert.equal(last("b").party.frost.racers.a.run.seed, undefined);
  assert.equal(last("b").live.length, 1);
  await socket("$disconnect", "d", {});
  assert.equal(last("a").live.length, 0);
  assert.equal(last("rejoined").watching, undefined);
  assert.equal(items.get("room:" + code).party.frost.racers.a.run.steps, 0);
  await connect("d", "new-tab");
  assert.equal(last("a").live.length, 0);
  await command("new-tab", "surface", {
    game: "tower",
    session: stack.session,
    hidden: false,
  });
  assert.equal(last("a").live[0].session, stack.session);
  await command("new-tab", "surface", {
    game: "tower",
    session: stack.session,
    hidden: true,
  });
  assert.equal(last("a").live.length, 0);
});

test("live practice results use the existing XP award, and Sprint targets stay private", async () => {
  const { request, socket, events, items } = start();
  const { code, invitation } = await request(user("a"), create);
  await request(user("b"), { ...create, op: "join", code: invitation.code });
  await request(user("b"), { ...create, op: "ask", code: invitation.code });
  await request(user("a"), { op: "admit", target: "b", code });
  for (const id of ["a", "b"]) {
    await socket(
      "$connect",
      id,
      await request(user(id), { op: "ticket", code }),
    );
    await socket("$default", id, { type: "hello" });
  }
  const latest = () =>
    events.findLast((e) => e.to === "b" && e.data.room).data.room;
  const subscribe = async () =>
    socket("$default", "b", {
      type: "live",
      action: "watch",
      code,
      ...latest().live[0],
    });
  const act = (kind, fields = {}) =>
    request(user("a"), { op: "activity", kind, code, ...fields });
  items.set("hunt:a", { xp: 150 });
  await act("frost", { game: "darts", action: "play" });
  await subscribe();
  const run = latest().party.frost.darts.a.run.id;
  items.get("room:" + code).party.frost.darts.a.run.at = Date.now() - 1200;
  await act("frost", {
    game: "darts",
    action: "move",
    run,
    step: 0,
    elapsed: 1200,
  });
  assert.equal(latest().party.frost.darts.a.run.hits.length, 1);
  await act("frost", { game: "darts", action: "finish", run, step: 1 });
  const result = latest().party.frost.darts.a;
  assert.deepEqual(
    [result.run.original, result.run.bonus, result.run.score, result.best],
    [100, 10, 110, 110],
  );
  assert.equal(latest().live.length, 0);
  assert.equal(latest().watching, undefined);
  await act("start");
  await act("hit", { tile: 4, score: 0 });
  assert.equal(latest().party.round.targets.a, undefined);
  await subscribe();
  assert.equal(latest().live[0].game, "sprint");
  assert.equal(latest().live[0].score, 1);
  assert.equal(
    latest().party.round.targets.a,
    items.get("room:" + code).party.round.targets.a,
  );
});
