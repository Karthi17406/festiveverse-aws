import { randomUUID } from "node:crypto";
import { social } from "./social.mjs";
import { Rejection } from "./rooms.mjs";
function check(ok, msg = "Invalid request") {
  if (!ok) throw new Rejection(msg);
}
function clean(value, max, required = false) {
  check(typeof value === "string" && value.length <= max);
  const text = value.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  check(!required || text, "Enter a name or message.");
  return text;
}
function details(b) {
  const url = clean(b.url ?? "", 1024);
  if (url) {
    check(URL.canParse(url), "Enter a valid product link.");
    const parsed = new URL(url);
    check(
      ["https:", "http:"].includes(parsed.protocol) &&
        !parsed.username &&
        !parsed.password,
      "Use a public HTTP or HTTPS product link.",
    );
  }
  const price = clean(b.price ?? "", 24);
  const photo = b.photo ?? "";
  check(
    typeof photo === "string" &&
      (!photo ||
        (photo.length <= 32000 &&
          /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(photo))),
    "Choose a smaller product photo.",
  );

  return {
    name: clean(b.name, 80, true),
    description: clean(b.description ?? "", 300),
    price,
    photo,
    url,
  };
}
export function wonder(db, id, b, notify) {
  const { code, action, to, item } = b;
  check(
    code === undefined ||
      (typeof code === "string" && /^[A-F0-9]{16}$/.test(code)),
  );
  const affected = new Set([id]);
  let publicList, changedRooms;
  const result = db.transaction(() => {
    const room = code && db.get("room:" + code);
    const members = room?.members || [];
    const me = members.find((m) => m.id === id);
    if (code) check(me && room.ttl > Date.now() / 1000, "Rejoin your room.");

    const sql = db.sql;

    const now = Date.now();
    const duration = Number(process.env.FV_HOLD_MINUTES || 10080);
    const ttl =
      Number.isFinite(duration) && duration > 0 && duration <= 525600
        ? Math.ceil(duration * 60000)
        : 604800000;
    sql.prepare("DELETE FROM holds WHERE expires<=?").run(now);
    const active = (wish) =>
      sql.prepare("SELECT holder,expires FROM holds WHERE wish=?").get(wish);
    const release = (wish) =>
      sql.prepare("DELETE FROM holds WHERE wish=?").run(wish);

    const lists = new Map();
    function list(uid) {
      if (!lists.has(uid))
        lists.set(
          uid,
          db.get("wishes:" + uid) ?? {
            pk: "wishes:" + uid,
            version: 0,
            items: [],
          },
        );
      return lists.get(uid);
    }
    const mail = (uid) =>
      db.get("mail:" + uid) ?? { pk: "mail:" + uid, entries: [] };
    const network = social(sql, id, b, affected, list);
    check(network.profile(id), "Sign in with a complete FestiveVerse profile.");
    const friends = members.filter((m) => m.id !== id && network.profile(m.id));

    const friend =
      typeof to === "string" &&
      to !== id &&
      network.profile(to) &&
      network.allowed(to) &&
      (friends.some((m) => m.id === to) || network.following().includes(to));
    function save(row, uid) {
      row.version++;
      db.put(row);
      publicList = uid;
      for (const viewer of network.followers(uid)) affected.add(viewer);
    }
    function send(uid, gift) {
      const message = clean(b.message, 500, !gift);
      check(typeof b.reveal === "boolean");
      const box = mail(uid);
      box.entries.unshift({
        id: randomUUID(),
        sender: id,
        name: network.profile(id).name,
        reveal: b.reveal,
        message,
        gift,
        broadcast: !gift && to === "room",
        at: Date.now(),
        read: false,
      });
      db.put(box);
      affected.add(uid);
    }
    switch (action) {
      case "profile":
      case "follow":
      case "unfollow":
      case "share":
      case "preferences":
      case "seen":
        changedRooms = network.change();
        if (action === "profile") publicList = id;
        break;
      case "read":
        break;
      case "add":
      case "edit":
      case "delete":
      case "move": {
        const row = list(id),
          a = row.items,
          i = a.findIndex((w) => w.id === item);
        check(
          row.version === b.version,
          "List changed. Refresh and try again.",
        );
        if (action === "add") {
          check(a.length < 50, "Wishlist full.");
          a.push({ id: randomUUID(), created: now, ...details(b) });
        } else {
          check(i >= 0);
          if (action === "move") {
            const j = i + b.direction;
            check([1, -1].includes(b.direction) && a[j]);
            [a[i], a[j]] = [a[j], a[i]];
          } else if (action === "delete") {
            release(item);
            a.splice(i, 1);
          } else Object.assign(a[i], details(b));
        }
        save(row, id);
        network.publish();
        break;
      }
      case "reserve":
      case "cancel":
      case "deliver": {
        check(
          typeof to === "string" &&
            typeof item === "string" &&
            (friend || (action === "cancel" && active(item)?.holder === id)),
          "Follow this person or join their room first.",
        );
        const row = list(to),
          wish = row.items.find((w) => w.id === item);
        check(wish && !wish.delivered, "Wish unavailable.");
        if (action === "reserve") {
          check(!active(item), "Already reserved.");
          check(row.version === b.version, "List changed. Refresh first.");
          sql
            .prepare("INSERT INTO holds VALUES(?,?,?,?)")
            .run(item, to, id, now + ttl);
        } else {
          check(active(item)?.holder === id, "Reservation required.");
          if (action === "deliver") {
            check(
              row.version === b.version,
              "Wish changed. Check the details again.",
            );
            send(to, details(wish));
            wish.delivered = true;
          }
          release(item);
        }
        save(row, to);
        break;
      }
      case "message": {
        const recipients =
          to === "room" ? friends : friends.filter((m) => m.id === to);
        check(recipients.length, "Choose a friend or room.");
        for (const m of recipients) send(m.id);
        break;
      }
      case "open": {
        const box = mail(id),
          entry = box.entries.find((e) => e.id === item);
        check(entry, "Delivery unavailable.");
        entry.read = true;
        db.put(box);
        break;
      }
      default:
        check(false);
    }
    // Explicit projections keep reservation holders and sealed parcel details off the wire.
    function view(uid) {
      const { version, items } = list(uid);
      return {
        version,
        items: items.map((w) => {
          const hold = active(w.id);
          return {
            ...details(w),
            created: w.created,
            id: w.id,
            expires: hold?.holder === id ? hold.expires : undefined,
            status: w.delivered
              ? "Delivered"
              : hold?.holder === id
                ? "Yours"
                : hold
                  ? "Reserved"
                  : "Available",
          };
        }),
      };
    }
    const held = sql
      .prepare("SELECT DISTINCT owner FROM holds WHERE holder=?")
      .all(id)
      .map((r) => r.owner);
    const following = new Set(network.following());
    const owners = new Set([
      ...friends.map((m) => m.id),
      ...following,
      ...held,
    ]);
    if (
      b.visit &&
      b.visit !== id &&
      typeof b.visit === "string" &&
      network.profile(b.visit)
    )
      owners.add(b.visit);
    return {
      owner: id,
      code,
      mine: view(id),
      social: network.snapshot(),
      roomMembers: friends.map(({ id }) => ({
        id,
        name: network.profile(id).name,
      })),
      lists: [...owners]
        .filter((uid) => network.profile(uid) && network.allowed(uid))
        .map((uid) => ({
          id: uid,
          name: network.profile(uid).name,
          eligible: friends.some((m) => m.id === uid) || following.has(uid),
          ...view(uid),
        })),
      inbox: mail(id).entries.map((e) => ({
        id: e.id,
        at: e.at,
        read: e.read,
        message: e.message,
        broadcast: e.broadcast,
        parcel: !!e.gift,
        gift: e.read && e.gift ? details(e.gift) : undefined,
        from:
          e.gift && !e.read ? "Wrapped gift" : e.reveal ? e.name : "Anonymous",
      })),
    };
  });
  if (action !== "read") notify(affected, publicList, changedRooms);
  return result;
}
