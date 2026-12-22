import { randomUUID } from "node:crypto";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { wonder } from "./wonder.mjs";
import { requireGift as check } from "./exchange.mjs";
import { Rejection } from "./rooms.mjs";
// API Gateway's Cognito authorizer passes exp as a date string; tokens verified elsewhere pass seconds.
const expiry = (exp) =>
  typeof exp === "number" || /^\s*[\d.]+\s*$/.test(String(exp))
    ? Number(exp)
    : Date.parse(exp) / 1000 || 0;


// Account records use the existing room table. Never store a draw in a room view.
export async function cloudWonder(client, table, user, b, notify, images) {
  const id = user.sub;
  check(
    id &&
      expiry(user.exp) > Date.now() / 1000 &&
      user.token_use === "id" &&
      String(user.email_verified) === "true",
    "Sign in with a verified email",
  );
  check(
    !b.code || (typeof b.code === "string" && /^[A-F0-9]{16}$/.test(b.code)),
  );
  for (const key of ["to", "visit", "item"])
    check(
      b[key] === undefined ||
        (typeof b[key] === "string" && b[key].length <= 128),
    );
  const rows = new Map(),
    writes = new Map(),
    versions = new Map();
  async function load(pk) {
    const { Item } = await client.send(
      new GetCommand({ TableName: table, Key: { pk }, ConsistentRead: true }),
    );
    rows.set(pk, Item);
    versions.set(pk, Item?.rev);
  }
  const raw = (pk) => rows.get(pk);
  const put = (row) => {
    rows.set(row.pk, row);
    writes.set(row.pk, row);
  };
  await Promise.all([
    load("picked:" + id),
    load("wishes:" + id),
    ...(b.code ? [load("room:" + b.code), load("santa:" + b.code)] : []),
  ]);
  const room = raw("room:" + b.code);
  if (b.code)
    check(
      room?.ttl > Date.now() / 1000 && room.members.some((m) => m.id === id),
      "Rejoin your room.",
    );
  const people = new Map((room?.members || []).map((m) => [m.id, m]));
  people.set(id, {
    ...people.get(id),
    id,
    name: user.name || "Explorer",
    picture: user.picture || "",
  });
  const own = raw("wishes:" + id) ?? {
    pk: "wishes:" + id,
    items: [],
    version: 0,
  };
  const picked = raw("picked:" + id)?.entries || [];
  const owners = new Set(
    [
      id,
      ...people.keys(),
      ...picked.filter((g) => g.status !== "Given").map((g) => g.to),
      ...(own.following || []),
      b.visit,
      b.to,
    ].filter(Boolean),
  );
  const keys = new Set(["mail:" + id]);
  for (const uid of owners) keys.add("wishes:" + uid);
  if ((b.action === "deliver" || b.action === "given") && b.to)
    keys.add("mail:" + b.to);
  if (b.action === "message")
    for (const uid of people.keys()) keys.add("mail:" + uid);
  await Promise.all([...keys].filter((k) => !rows.has(k)).map(load));
  rows.set(own.pk, own);
  const wishes = (uid) => raw("wishes:" + uid);
  function profile(uid) {
    return (
      people.get(uid) ||
      wishes(uid)?.person ||
      picked.find((g) => g.to === uid)?.recipient
    );
  }
  const current = {
    id,
    name: people.get(id).name,
    picture: user.picture?.startsWith("https://") ? user.picture : "",
  };
  const network = {
    profile,
    allowed: () => true,
    following: () => own.following || [],
    followers: () => [],
    publish() {},
    change() {
      check(
        ["follow", "unfollow"].includes(b.action) &&
          b.to !== id &&
          profile(b.to),
        "Choose a room member.",
      );
      const following = new Set(own.following || []);
      if (b.action === "follow") following.add(b.to);
      else following.delete(b.to);
      own.following = [...following];
      put(own);
    },
    snapshot: () => ({
      self: current,
      viewed: current,
      found: [],
      followers: [],
      following: [],
      feed: [],
      notifications: [],
      unread: 0,
    }),
  };
  const holds = {
    mine: () => [],
    get: (item, owner) => wishes(owner)?.holds?.[item],
    reserve: (item, owner, holder) => {
      (wishes(owner).holds ??= {})[item] = { holder };
    },
    release: (item, owner) => {
      if (wishes(owner)?.holds) delete wishes(owner).holds[item];
    },
  };
  const result = wonder(
    { get: raw, put, network, holds, transaction: (fn) => fn() },
    id,
    b,
    () => {},
  );
  if (writes.has(own.pk)) own.person = current;
  if (writes.size) {
    // Conditional reads protect membership, privacy changes and concurrent picks.
    const actions = [];
    for (const pk of new Set([
      ...writes.keys(),
      ...(b.action === "purchase" ? ["wishes:" + b.to] : []),
      ...(room ? ["room:" + b.code, "santa:" + b.code] : []),
      "wishes:" + id,
    ])) {
      const row = writes.get(pk),
        rev = versions.get(pk);
      const condition =
        rev === undefined
          ? { ConditionExpression: "attribute_not_exists(pk)" }
          : {
              ConditionExpression: "rev = :v",
              ExpressionAttributeValues: { ":v": rev },
            };
      if (row) {
        const item = JSON.parse(
          JSON.stringify({ ...row, rev: (rev || 0) + 1 }),
        );
        if (images)
          await photos(item, async (data) => images.store(data), false);
        check(
          Buffer.byteLength(JSON.stringify(item)) < 395000,
          "Gift storage full. Use a smaller photo or configure private image storage.",
        );
        actions.push({ Put: { TableName: table, Item: item, ...condition } });
      } else
        actions.push({
          ConditionCheck: { TableName: table, Key: { pk }, ...condition },
        });
    }
    try {
      await client.send(new TransactWriteCommand({ TransactItems: actions }));
    } catch (e) {
      if (e.name === "TransactionCanceledException")
        throw new Rejection("Gifts changed. Refresh and try again.");
      throw e;
    }
    if (room) await notify(room);
  }
  if (images) await photos(result, (key) => images.read(key), true);
  return result;
}

// Only resolve image keys in the authorized response, never in the shared room.
async function photos(obj, convert, read) {
  if (!obj || typeof obj !== "object") return;
  if (read && obj.photoKey) {
    obj.photo = await convert(obj.photoKey);
    delete obj.photoKey;
  }
  if (!read && obj.photo?.startsWith("data:image/jpeg;")) {
    obj.photoKey = await convert(obj.photo);
    obj.photo = "";
  }
  await Promise.all(
    Object.values(obj).map((value) => photos(value, convert, read)),
  );
}
export function productImages(bucket) {
  if (!bucket) return;
  const s3 = new S3Client({});
  return {
    async store(data) {
      const Key = "wonder/" + randomUUID() + ".jpg";
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          ContentType: "image/jpeg",
          Body: Buffer.from(data.split(",")[1], "base64"),
        }),
      );
      return Key;
    },
    async read(Key) {
      const response = await s3.send(
        new GetObjectCommand({ Bucket: bucket, Key }),
      );
      return (
        "data:image/jpeg;base64," +
        (await response.Body.transformToString("base64"))
      );
    },
  };
}
