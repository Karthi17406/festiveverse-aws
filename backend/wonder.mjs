import { exchange, policies, currencies, cents } from "./exchange.mjs";
import { randomUUID } from "node:crypto";
import { social } from "./social.mjs";
import { Rejection } from "./rooms.mjs";
function check(ok, msg = "Invalid request") {
  if (!ok) throw new Rejection(msg);
}
function clean(value, max, required = false) {
  check(typeof value === "string" && value.length <= max);
  // oxlint-disable-next-line no-control-regex -- Strip control characters before storage.
  const text = value.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  check(!required || text, "Enter a name or message.");
  return text;
}
function details(b, input = false) {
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
  const symbol = { "₹": "INR", $: "USD", "€": "EUR", "£": "GBP" }[price[0]];
  const currency = b.currency ?? symbol ?? "INR";
  const priority = b.priority ?? "Normal";
  check(
    currencies.includes(currency) &&
      ["Low", "Normal", "High"].includes(priority),
    "Choose currency and priority.",
  );
  if (price && input) {
    check(
      !symbol || symbol === currency,
      "The price symbol and currency must match.",
    );
    cents(price.replace(/^[₹$€£]\s*/, ""));
  }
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
    currency,
    priority,
    paused: b.paused === true,
    ...(!input && b.photoKey ? { photoKey: b.photoKey } : {}),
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
    const santa = exchange(db, room, id, b, affected);
    const gifts = db.get("picked:" + id) ?? { pk: "picked:" + id, entries: [] };
    const holds = db.holds ?? localHolds(sql, now, id);
    const active = (wish, owner) => holds.get(wish, owner);
    const release = (wish, owner) => holds.release(wish, owner);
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
    const network = db.network ?? social(sql, id, b, affected, list);
    check(network.profile(id), "Sign in with a complete FestiveVerse profile.");
    const friends = members.filter((m) => m.id !== id && network.profile(m.id));

    const inRoom = (uid) => friends.some((m) => m.id === uid);
    let following = new Set(network.following());
    function visible(uid) {
      const row = list(uid);
      if (uid === id) return true;
      switch (row.visibility) {
        case "Private":
          return false;
        case "Followers":
          return following.has(uid) && network.allowed(uid);
        case "Public":
          return true;
        case "Celebration Room Participants":
          return inRoom(uid);
        default:
          return network.allowed(uid);
      }
    }
    const assigned = (uid) => inRoom(uid) && santa.assigned === uid;
    const permit = (uid) => visible(uid) || assigned(uid);
    const canPick = (uid) =>
      uid !== id &&
      visible(uid) &&
      (inRoom(uid) || following.has(uid) || list(uid).visibility === "Public");
    // Upgrade existing reservations without changing their original expiry.
    for (const { owner, wish } of holds.mine()) {
      if (gifts.entries.some((g) => g.item === wish)) continue;
      const w = list(owner).items.find((w) => w.id === wish);
      if (w)
        gifts.entries.push({
          to: owner,
          item: wish,
          product: details(w),
          status: "Reserved",
          at: null,
        });
    }
    gifts.entries = gifts.entries.filter(
      (g) => g.status === "Given" || active(g.item, g.to)?.holder === id,
    );
    function save(row, uid) {
      row.ownerVersion =
        (row.ownerVersion ?? row.version) + (uid === id ? 1 : 0);
      row.version++;
      db.put(row);
      publicList = uid;
      for (const viewer of network.followers(uid)) affected.add(viewer);
    }
    function send(uid, gift) {
      const message = clean(b.message ?? "", 500, !gift);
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
        following = new Set(network.following());
        if (action === "profile") publicList = id;
        break;
      case "visibility": {
        check([...policies, "Profile"].includes(b.visibility));
        const row = list(id);
        row.visibility = b.visibility;
        db.put(row);
        publicList = id;
        for (const uid of network.followers(id)) affected.add(uid);
        break;
      }
      case "createSanta":
      case "drawSanta":
      case "joinSanta":
      case "closeSanta":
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
          (row.ownerVersion ?? row.version) === b.version,
          "List changed. Refresh and try again.",
        );
        if (action === "add") {
          check(a.length < 50, "Wishlist full.");
          a.push({ id: randomUUID(), created: now, ...details(b, true) });
        } else {
          check(i >= 0);
          if (action === "move") {
            const j = i + b.direction;
            check([1, -1].includes(b.direction) && a[j]);
            [a[i], a[j]] = [a[j], a[i]];
          } else if (action === "delete") {
            const holder = active(item, id)?.holder;
            if (holder) affected.add(holder);
            release(item, id);
            a.splice(i, 1);
          } else {
            delete a[i].photoKey;
            Object.assign(a[i], details(b, true));
          }
        }
        save(row, id);
        if (!["Private", "Celebration Room Participants"].includes(row.visibility))
          network.publish();
        break;
      }
      case "reserve":
      case "purchase":
      case "given":
      case "cancel":
      case "deliver": {
        check(
          typeof to === "string" &&
            to !== id &&
            typeof item === "string" &&
            network.profile(to),
          "Choose another member.",
        );
        const row = list(to);
        const wish = row.items.find((w) => w.id === item);
        if (action === "reserve") {
          check(
            b.event ? assigned(to) : canPick(to),
            "You cannot pick from this wishlist.",
          );
          check(wish && !wish.paused && !wish.delivered, "Wish unavailable.");
          check(!active(item, to), "Already reserved.");
          check(row.version === b.version, "List changed. Refresh first.");
          const terms = b.event ? santa.charge(to, wish, gifts.entries) : {};
          holds.reserve(item, to, id);
          gifts.entries.unshift({
            item,
            to,
            recipient: {
              id: to,
              name: network.profile(to).name,
              picture: network.profile(to).picture,
            },
            at: now,
            status: "Reserved",
            product: details(wish),
            ...terms,
          });
        } else {
          const gift = gifts.entries.find(
            (g) => g.to === to && g.item === item,
          );
          check(
            gift &&
              gift.status !== "Given" &&
              wish &&
              active(item, to)?.holder === id,
            "Reservation required.",
          );
          if (action === "purchase") {
            check(gift.status === "Reserved");
            gift.status = "Purchased";
          } else {
            if (action === "cancel")
              gifts.entries = gifts.entries.filter((g) => g !== gift);
            else {
              if (action === "deliver") {
                check(
                  row.version === b.version,
                  "Wish changed. Check the details again.",
                );
                send(to, gift.product);
              }
              if (action === "given" && b.reveal === true)
                send(to, gift.product);
              gift.status = "Given";
              gift.givenAt = now;
              wish.delivered = true;
            }
            release(item, to);
          }
        }
        db.put(gifts);
        if (action !== "purchase") save(row, to);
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
      const { version, items, ownerVersion } = list(uid);
      return {
        version: uid === id ? (ownerVersion ?? version) : version,
        items: items.map((w) => {
          const hold = uid === id ? undefined : active(w.id, uid);
          return {
            ...details(w),
            created: w.created,
            id: w.id,
            expires: hold?.holder === id ? hold.expires : undefined,
            status:
              w.delivered && uid !== id
                ? "Delivered"
                : hold?.holder === id
                  ? "Yours"
                  : hold
                    ? "Reserved"
                    : w.paused
                      ? "Unavailable"
                      : "Available",
          };
        }),
      };
    }
    const held = gifts.entries
      .filter((g) => g.status !== "Given")
      .map((g) => g.to);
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
      visibility: list(id).visibility ?? "Profile",
      santa: santa.view(gifts.entries),
      picked: gifts.entries.map((g) => {
        const person = network.profile(g.to) ?? g.recipient;
        const { recipient: _recipient, ...entry } = g;
        return {
          ...entry,
          name: person?.name ?? "Former member",
          picture: person?.picture ?? "",
        };
      }),
      social: network.snapshot(visible),
      roomMembers: friends.map(({ id }) => ({
        following: following.has(id),
        id,
        name: network.profile(id).name,
      })),
      lists: [...owners]
        .filter((uid) => network.profile(uid) && permit(uid))
        .map((uid) => ({
          id: uid,
          name: network.profile(uid).name,
          picture: network.profile(uid).picture,
          eligible: canPick(uid),
          assigned: assigned(uid),
          following: following.has(uid),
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

function localHolds(sql, now, id) {
  sql.prepare("DELETE FROM holds WHERE expires<=?").run(now);
  return {
    get: (wish, owner) =>
      sql
        .prepare(
          "SELECT holder,NULLIF(expires,9007199254740991) AS expires FROM holds WHERE wish=? AND owner=?",
        )
        .get(wish, owner),
    release: (wish, owner) =>
      sql
        .prepare("DELETE FROM holds WHERE wish=? AND owner=?")
        .run(wish, owner),
    reserve: (wish, owner, holder) =>
      sql
        .prepare("INSERT INTO holds VALUES(?,?,?,?)")
        .run(wish, owner, holder, Number.MAX_SAFE_INTEGER),
    mine: () =>
      sql.prepare("SELECT owner,wish FROM holds WHERE holder=?").all(id),
  };
}
