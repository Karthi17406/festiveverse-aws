import { useInvites } from "../clubs/Invites";
import {
  ArrowLeft,
  X,
  Heart,
  Users,
  ListChecks,
  Activity,
  Bell,
  Bookmark,
  CheckCircle2,
  Gift,
  Mail,
} from "lucide-react";
import { thumbnail } from "../auth/thumbnail";
import { useEffect, useState, useRef } from "react";
import { ProfilePanel, type Network } from "../auth/ProfilePanel";
import { post } from "./useRooms";
import type { Social } from "./Activities";
import { panel } from "../world/player";

import "./wonder.css";
import "./exchange.css";
export const currencies = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "AED",
];
type Details = {
  currency: string;
  priority: string;
  paused: boolean;
  name: string;
  description: string;
  photo: string;
  price: string;
  url: string;
};
type Wish = Details & {
  id: string;
  created?: number;
  expires?: number;
  status: "Unavailable" | "Available" | "Reserved" | "Yours" | "Delivered";
};
type List = { items: Wish[]; version: number };
type Picked = {
  item: string;
  to: string;
  name: string;
  picture: string;
  at: number | null;
  event?: string;
  status: "Reserved" | "Purchased" | "Given";
  product: Details;
};
type Data = {
  picked: Picked[];
  visibility: string;
  santa?: {
    id: string;
    currency: string;
    budget: number;
    remaining: number;
    assigned?: string;
    accepted: string[];
    drawn: boolean;
  };
  owner: string;
  code?: string;
  mine: List;
  social: Network;
  roomMembers: { id: string; name: string; following: boolean }[];
  lists: (List & {
    assigned: boolean;
    picture?: string;
    eligible: boolean;
    name: string;
    id: string;
  })[];
  inbox: {
    id: string;
    at: number;
    message: string;
    read: boolean;
    parcel: boolean;
    broadcast: boolean;
    from: string;
    gift?: Details;
  }[];
};
export function useWonder(
  s: Social,
  guest: boolean,
  visible: boolean,
  visit?: string,
) {
  const id = guest ? undefined : s.id,
    code = s.room?.waiting ? undefined : s.room?.code;
  const [snapshot, set] = useState<Data>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const query = useRef<{ visit?: string; search?: string; limit?: number }>({
    visit,
  });
  const epoch = useRef(0),
    pending = useRef(false),
    dirty = useRef(false);
  const data =
    snapshot?.owner === id && snapshot?.code === code ? snapshot : undefined;
  async function run(action = "read", fields: object = {}) {
    if (!id || pending.current) return false;
    const write = action !== "read";
    if (write) {
      pending.current = true;
      lock(true);
    }
    const n = ++epoch.current;
    try {
      const options = write ? query.current : { ...query.current, ...fields };
      const next = await post("wonder", {
        code,
        action,
        ...options,
        ...fields,
      });
      if (n === epoch.current && !write) query.current = options;
      if (n === epoch.current) {
        set(next);
        if (action === "profile")
          window.dispatchEvent(new Event("profile-updated"));
        fail("");
      }
      return true;
    } catch (e) {
      if (action === "read" && n === epoch.current) {
        set(undefined);
        query.current = {};
      }
      if (action === "reserve" && n === epoch.current) {
        const current = await post("wonder", {
          code,
          action: "read",
          ...query.current,
        }).catch(() => null);
        if (current && n === epoch.current) set(current);
      }
      if (n === epoch.current)
        fail(
          e instanceof TypeError ||
            (e instanceof Error && e.name === "TimeoutError")
            ? "Connection interrupted. Refresh your wishlist to check whether the change was saved."
            : (e as Error).message,
        );
      return false;
    } finally {
      if (write) {
        pending.current = false;
        lock(false);
        if (dirty.current || n !== epoch.current) {
          dirty.current = false;
          window.dispatchEvent(new Event("wonder-refresh"));
        }
      }
    }
  }
  useEffect(() => {
    query.current = { visit };
    set(undefined);
  }, [id, visit]);
  const roster = s.room?.members.map((m) => m.id).join();
  useEffect(() => {
    if (!id) {
      set(undefined);
      return;
    }
    const refresh = () => {
      if (pending.current) {
        dirty.current = true;
        return;
      }
      void run();
    };
    refresh();
    const timer = window.setInterval(
      () => {
        if (!document.hidden) refresh();
      },
      visible ? 20000 : 60000,
    );
    window.addEventListener("wonder-refresh", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      epoch.current++;
      window.removeEventListener("wonder-refresh", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [id, code, s.status, roster, visible, visit]);
  return {
    data,
    busy,
    error,
    run,
    id,
    code,
    unread: data?.inbox.filter((g) => !g.read).length || 0,
  };
}
export function Card({ wish }: { wish: Details }) {
  return (
    <div className="wishCard">
      {wish.photo && <img loading="lazy" src={wish.photo} alt={wish.name} />}
      <div>
        <b>{wish.name}</b>
        {wish.price && (
          <small>
            {/^[₹$€£]/.test(wish.price) ? "" : wish.currency + " "}
            {wish.price}
          </small>
        )}
        {wish.priority !== "Normal" && <small>{wish.priority} priority</small>}
        <p>{wish.description}</p>
        {wish.url && (
          <a href={wish.url} target="_blank" rel="noopener noreferrer">
            Product link ↗
          </a>
        )}
      </div>
    </div>
  );
}
const blank = {
  currency: "INR",
  priority: "Normal",
  paused: false,
  name: "",
  description: "",
  url: "",
  photo: "",
  price: "",
};
const sections = {
  "My Wishlist": Heart,
  Friends: Users,
  "Friends’ Wishes": ListChecks,
  Activity,
  Notifications: Bell,
  "Picked Gifts": Bookmark,
  Messages: Mail,
};
export function Wonder({
  onClose,
  store,
  mail,
  profile = false,
  initial,
}: {
  store: ReturnType<typeof useWonder>;
  mail: boolean;
  onClose?: () => void;
  profile?: boolean;
  initial?: string;
}) {
  const { data, busy, error, run, id, unread } = store;
  const invites = useInvites((s) => s.items.filter((i) => !i.seen).length);

  const [tab, show] = useState(
      initial ??
        (profile && import.meta.env.VITE_BACKEND !== "aws"
          ? "Friends"
          : mail
            ? "Messages"
            : "My Wishlist"),
    ),
    [draft, edit] = useState<Details & { id?: string; version: number }>(),
    [to, choose] = useState(""),
    [parcel, wrap] = useState<{ id: string; version: number }>(),
    [message, write] = useState(""),
    [reveal, identify] = useState(false),
    [notice, tell] = useState(""),
    [opened, animate] = useState("");
  const [filter, filterBy] = useState("All wishes"),
    [person, focusPerson] = useState(""),
    [processing, processPhoto] = useState(false);
  async function upload(file: File) {
    processPhoto(true);
    tell("");
    try {
      const photo = await thumbnail(file);
      change({ photo });
    } catch {
      tell("Choose a smaller JPEG, PNG or WebP photo under 8 MB.");
    } finally {
      processPhoto(false);
    }
  }
  function change(fields: Partial<Details>) {
    edit((previous) => previous && { ...previous, ...fields });
  }
  const link = draft?.url.trim() || "";
  const parsed = URL.canParse(link) ? new URL(link) : null;
  const validLink =
    !link ||
    !!(
      parsed &&
      ["https:", "http:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  const friend = data?.lists?.find((f) => f.id === to);
  const wish = friend?.items.find((w) => w.id === parcel?.id);
  function navigate(t: string) {
    show(t);
    focusPerson("");
    filterBy("All wishes");
    edit(undefined);
    wrap(undefined);
    choose("");
    write("");
    identify(false);
    tell("");
    animate("");
  }
  function checklist(list: List, owner = "") {
    return list.items.length ? (
      list.items.map((w, i) => {
        const fields = { item: w.id, version: list.version, to: owner };
        return (
          <article key={w.id}>
            <Card wish={w} />
            {!owner ? (
              <small>{w.paused ? "Unavailable" : "On wishlist"}</small>
            ) : (
              <small>
                {w.status === "Available" ? "☐" : "☑"}{" "}
                {w.status === "Yours"
                  ? "Reserved by you"
                  : owner && w.status === "Reserved"
                    ? "Already reserved"
                    : w.status}
              </small>
            )}
            {w.expires && (
              <small>Expires {new Date(w.expires).toLocaleString()}</small>
            )}
            {!owner ? (
              <div className="actions">
                <button
                  disabled={!i}
                  aria-label="Move up"
                  onClick={() => run("move", { ...fields, direction: -1 })}
                >
                  ↑
                </button>
                <button
                  disabled={i === list.items.length - 1}
                  aria-label="Move down"
                  onClick={() => run("move", { ...fields, direction: 1 })}
                >
                  ↓
                </button>
                <button onClick={() => edit({ ...w, version: list.version })}>
                  Edit
                </button>
                <button
                  onClick={() => {
                    if (confirm("Delete this wish and any reservation?"))
                      void run("delete", fields);
                  }}
                >
                  Delete
                </button>
              </div>
            ) : w.status === "Available" ? (
              data?.lists?.find((f) => f.id === owner)?.eligible ? (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Would you like to reserve this gift for " +
                          data.lists.find((f) => f.id === owner)?.name +
                          "?",
                      )
                    )
                      void run("reserve", fields);
                  }}
                >
                  Pick Gift
                </button>
              ) : (
                <p>Follow to reserve.</p>
              )
            ) : w.status === "Yours" ? (
              <div className="actions">
                <button
                  className="red"
                  onClick={() => {
                    navigate("Friends’ Wishes");
                    choose(owner);
                    wrap({ id: w.id, version: list.version });
                  }}
                >
                  Wrap gift
                </button>
                <button onClick={() => run("cancel", fields)}>
                  Cancel reservation
                </button>
              </div>
            ) : null}
          </article>
        );
      })
    ) : (
      <p>
        {owner ? "No wishes yet." : "What would make your Christmas special?"}
      </p>
    );
  }
  const composer = (
    <article>
      {parcel && wish ? (
        <>
          <h3>A surprise for {friend?.name}</h3>
          <Card wish={wish} />
        </>
      ) : (
        <select
          aria-label="Send to"
          value={to}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Choose recipient</option>
          <option value="room">Everyone in this room</option>
          {data?.roomMembers?.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
      <textarea
        aria-label="Christmas message"
        placeholder="Write a Christmas message…"
        maxLength={500}
        value={message}
        onChange={(e) => write(e.target.value)}
      />
      <label>
        <input
          type="checkbox"
          checked={reveal}
          onChange={(e) => identify(e.target.checked)}
        />{" "}
        {parcel ? "Reveal my name when opened" : "Include my name"}
      </label>
      <small>{reveal ? "Your name will be visible" : "Anonymous"}</small>
      <button
        className="red"
        disabled={!to || (!parcel && !message.trim())}
        onClick={async () => {
          if (
            await run(parcel ? "deliver" : "message", {
              to,
              message,
              reveal,
              item: parcel?.id,
              version: parcel?.version,
            })
          ) {
            navigate(parcel ? "Friends’ Wishes" : "Messages");
            tell(parcel ? "Gift delivered!" : "Message sent!");
          }
        }}
      >
        {parcel ? "Deliver gift" : "Send message"}
      </button>
      {parcel && (
        <button onClick={() => navigate("Friends’ Wishes")}>
          Back to wishes
        </button>
      )}
    </article>
  );
  return (
    <div className="activities wonder">
      {onClose && (
        <div className="wonderHeading">
          {!profile && (
            <button
              title="All activities"
              aria-label="All activities"
              onClick={() => panel("Activities")}
            >
              <ArrowLeft size={19} />
            </button>
          )}
          <h2>{profile && tab === "Friends" ? "Profile" : tab}</h2>
          <button title="Resume" aria-label="Resume" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
      )}
      {error && !draft && (
        <p role="alert">
          {error}
          <button onClick={() => run()}>Refresh</button>
        </p>
      )}
      {!data ? (
        error ? null : (
          <p>{id ? "Loading wishes…" : "Sign in to share Christmas wishes."}</p>
        )
      ) : (
        <fieldset disabled={busy || processing}>
          {!initial && (
            <nav aria-label="Gifts">
              {Object.entries(sections)
                .filter(
                  ([t]) =>
                    import.meta.env.VITE_BACKEND !== "aws" ||
                    !["Friends", "Activity", "Notifications"].includes(t),
                )
                .map(([t, Icon]) => {
                  const count =
                    t === "Notifications"
                      ? data.social.unread + invites
                      : t === "Messages"
                        ? unread
                        : 0;
                  return (
                    <button
                      key={t}
                      title={t}
                      aria-label={t}
                      aria-pressed={tab === t}
                      onClick={() => navigate(t)}
                    >
                      <Icon size={19} aria-hidden />
                      {!!count && <small>{count}</small>}
                    </button>
                  );
                })}
            </nav>
          )}
          <ProfilePanel
            initialProfile={profile}
            tab={tab}
            network={data.social}
            run={run}
            navigate={navigate}
            open={async (uid) => {
              if (await run("read", { visit: uid })) {
                navigate("Friends’ Wishes");
                focusPerson(uid);
              }
            }}
          />
          {notice && <p role="status">{notice}</p>}
          {tab === "My Wishlist" &&
            (draft ? (
              <article className="wishEditor">
                <h3>{draft.id ? "Edit gift" : "Add gift"}</h3>
                <label>
                  Gift name
                  <input
                    required
                    maxLength={80}
                    placeholder="e.g. Snow globe"
                    value={draft.name}
                    onChange={(e) => change({ name: e.currentTarget.value })}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    maxLength={300}
                    placeholder="Optional details"
                    value={draft.description}
                    onChange={(e) =>
                      change({ description: e.currentTarget.value })
                    }
                  />
                </label>
                <label>
                  Product URL (optional)
                  <input
                    aria-label="Product URL"
                    type="url"
                    placeholder="https://…"
                    maxLength={1024}
                    value={draft.url}
                    aria-invalid={!validLink}
                    onChange={(e) => change({ url: e.currentTarget.value })}
                  />
                </label>
                {!validLink && (
                  <p role="alert">
                    Enter an HTTP or HTTPS link without login details, or leave
                    it blank.
                  </p>
                )}
                <label>
                  Currency
                  <select
                    value={draft.currency}
                    onChange={(e) => change({ currency: e.target.value })}
                  >
                    {currencies.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    value={draft.priority}
                    onChange={(e) => change({ priority: e.target.value })}
                  >
                    {["High", "Normal", "Low"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.paused}
                    onChange={(e) => change({ paused: e.target.checked })}
                  />{" "}
                  Pause gift picking
                </label>
                <label>
                  Price (optional)
                  <input
                    maxLength={24}
                    inputMode="decimal"
                    placeholder="799.00"
                    value={draft.price}
                    onChange={(e) => change({ price: e.target.value })}
                  />
                </label>
                <label>
                  Product photo (optional)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(file);
                    }}
                  />
                </label>
                {processing && <p>Preparing photo…</p>}
                {draft.photo && (
                  <>
                    <img src={draft.photo} alt="Product preview" />
                    <button onClick={() => change({ photo: "" })}>
                      Remove photo
                    </button>
                  </>
                )}
                {error && <p role="alert">Couldn’t save wish. {error}</p>}
                <button
                  type="button"
                  className="red"
                  disabled={busy || !draft.name.trim() || !validLink}
                  onClick={async () => {
                    if (
                      await run(draft.id ? "edit" : "add", {
                        name: draft.name.trim(),
                        description: draft.description.trim(),
                        photo: draft.photo,
                        price: draft.price,
                        currency: draft.currency,
                        priority: draft.priority,
                        paused: draft.paused,
                        url: link || undefined,
                        item: draft.id,
                        version: draft.version,
                      })
                    ) {
                      edit(undefined);
                      tell("Wish saved!");
                    }
                  }}
                >
                  {busy ? "Saving…" : "Save wish"}
                </button>
                <button onClick={() => edit(undefined)}>Cancel</button>
              </article>
            ) : (
              <>
                <button
                  className="red"
                  onClick={() => {
                    tell("");
                    edit({ ...blank, version: data.mine.version });
                  }}
                >
                  ＋ Add gift
                </button>
                <label>
                  Wishlist visibility
                  <select
                    value={data.visibility}
                    onChange={(e) =>
                      run("visibility", { visibility: e.target.value })
                    }
                  >
                    <option value="Profile">Use profile privacy</option>
                    {[
                      "Private",
                      "Followers",
                      "Celebration Room Participants",
                      "Public",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <p>
                  {data.visibility === "Profile"
                    ? data.social.self.private
                      ? "Shared with approved followers."
                      : "Public wishlist."
                    : "Only your selected audience can browse."}{" "}
                  Accepting Secret Santa also grants your assigned giver access.
                </p>
                {checklist(data.mine)}
              </>
            ))}
          {tab === "Picked Gifts" && <PickedGifts store={store} />}
          {tab === "Friends’ Wishes" &&
            (parcel && wish?.status === "Yours" ? (
              composer
            ) : (
              <>
                {import.meta.env.VITE_BACKEND === "aws" &&
                  data.roomMembers.map((m) => (
                    <button
                      key={m.id}
                      onClick={() =>
                        run(m.following ? "unfollow" : "follow", { to: m.id })
                      }
                    >
                      {m.following ? "Unfollow " : "Follow "}
                      {m.name}
                    </button>
                  ))}
                <>
                  {person && (
                    <button onClick={() => focusPerson("")}>All friends</button>
                  )}
                  <select
                    aria-label="Wishlist filter"
                    value={filter}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    {[
                      "All wishes",
                      "Available",
                      "Reserved",
                      "Recently added",
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </>
                {(() => {
                  const lists = data.lists
                    .filter((f) => !f.assigned || f.eligible)
                    .filter((f) => !person || person === f.id)
                    .map((f) => ({
                      ...f,
                      items: f.items.filter((w) =>
                        filter === "Reserved"
                          ? ["Reserved", "Yours"].includes(w.status)
                          : filter === "Recently added"
                            ? (w.created || 0) > Date.now() - 604800000
                            : filter === "All wishes" || w.status === filter,
                      ),
                    }))
                    .filter((f) => f.items.length);
                  return lists.length ? (
                    lists.map((f) => (
                      <section key={f.id} className="friend">
                        <h3>{f.name}’s wishlist</h3>
                        {checklist(f, f.id)}
                      </section>
                    ))
                  ) : (
                    <p>No matching wishes. Discover people in Friends.</p>
                  );
                })()}
              </>
            ))}
          {tab === "Messages" && (
            <>
              {data.roomMembers.length > 0 ? (
                composer
              ) : (
                <p>Join friends in a room to send a greeting.</p>
              )}
              {!onClose && <h3>Christmas mail</h3>}
              {!data.inbox.length && <p>Your mailbox is empty.</p>}
              {data.inbox.map((e) => (
                <article key={e.id}>
                  <small>
                    {e.read ? "Read" : "Unread"} ·{" "}
                    {e.broadcast ? "Room" : "Private"} ·{" "}
                    {new Date(e.at).toLocaleString()}
                  </small>
                  {e.parcel && !e.read && (
                    <strong className="arrival">Sealed with love</strong>
                  )}
                  <b>{e.from}</b>
                  <p>{e.message}</p>
                  {e.gift && (
                    <div className={opened === e.id ? "reveal" : ""}>
                      <Card wish={e.gift} />
                    </div>
                  )}
                  {!e.read && (
                    <button
                      className="red"
                      onClick={async () => {
                        animate(e.id);
                        await run("open", { item: e.id });
                      }}
                    >
                      {e.parcel ? "Open Gift" : "Mark read"}
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}

export function PickedGifts({
  store,
}: {
  store: ReturnType<typeof useWonder>;
}) {
  const { data, busy, run } = store;
  const [reveals, identify] = useState<Record<string, boolean>>({});
  return (
    <div className="pickedList">
      {!data?.picked.length && <p>You have no active reservations.</p>}
      {data?.picked.map((g) => {
        const fields = { to: g.to, item: g.item };
        return (
          <article key={g.item}>
            <div className="recipientLine">
              {g.picture ? (
                <img src={g.picture} alt={g.name + " profile picture"} />
              ) : (
                <Gift size={18} />
              )}
              <b>For {g.name}</b>
              {g.event && <small>Secret Santa</small>}
            </div>
            <Card wish={g.product} />
            <small>
              {g.status}
              {g.at ? " · Picked " + new Date(g.at).toLocaleDateString() : ""}
            </small>
            {g.status === "Given" ? (
              <p className="givenMessage">
                <CheckCircle2 size={18} /> Marked as given by you
              </p>
            ) : (
              <>
                {g.status === "Reserved" && (
                  <button
                    disabled={busy}
                    onClick={() => run("purchase", fields)}
                  >
                    Mark as Purchased
                  </button>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={!!reveals[g.item]}
                    onChange={(e) =>
                      identify({ ...reveals, [g.item]: e.target.checked })
                    }
                  />{" "}
                  Send a sealed note revealing my name when opened
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={busy}
                    onChange={() => {
                      if (
                        confirm(
                          "Mark this gift as given? This records your report and cannot be undone.",
                        )
                      )
                        void run("given", {
                          ...fields,
                          reveal: !!reveals[g.item],
                        });
                    }}
                  />{" "}
                  Mark as Given
                </label>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Release this gift for someone else to pick?"))
                      void run("cancel", fields);
                  }}
                >
                  Cancel Reservation
                </button>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
