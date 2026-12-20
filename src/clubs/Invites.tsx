import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { RoomLink } from "../rooms/RoomLink";
import { post, type useRooms } from "../rooms/useRooms";
import { Search, X } from "lucide-react";
import "./invites.css";
export const party = (action: string, body: object = {}) =>
  post("party", { action, ...body });
type User = {
  id: string;
  name: string;
  username: string;
  picture: string;
  online?: boolean;
  following?: number;
  follower?: number;
};
type Summary = {
  room: string;
  name: string;
  host: User;
  live: boolean;
  count: number;
  cover: string;
};
type Invite = Summary & {
  id: string;
  session?: string;
  kind: string;
  seen: number;
  expires: number;
  sender: User;
};
type Active = Summary & {
  session: string;
  end: number;
  authorized: boolean;
  restricted: boolean;
  attending: User[];
};
type Data = {
  items: Invite[];
  active: Active[];
  blocked: User[];
  audience: string;
};
const empty: Data = { items: [], active: [], blocked: [], audience: "mutual" };
export const useInvites = create(() => empty);
const update = () => window.dispatchEvent(new Event("updateInvites"));
export function markInvitesRead() {
  if (useInvites.getState().items.some((i) => !i.seen))
    void party("seen").then(update, update);
}
const kinds: Record<string, string> = {
  club: "Permanent club membership",
  party: "Temporary party access",
  room: "Temporary room access",
};
function Face({ u }: { u: User }) {
  return u.picture ? (
    <img className="ivFace" alt="" src={u.picture} />
  ) : (
    <span className="ivFace">{u.username[0].toUpperCase()}</span>
  );
}
export function useDelivery(uid: string) {
  const [notice, tell] = useState("");
  useEffect(() => {
    let stopped = false,
      ws: WebSocket | undefined,
      retry = 0,
      seq = 0,
      last: Active[] | undefined;
    async function refresh() {
      const n = ++seq;
      try {
        const r: Data = await party("inbox");
        if (stopped || n !== seq) return;
        if (last) {
          const start = r.active.find(
            (a) => !last?.some((l) => l.session === a.session),
          );
          const end = last.find(
            (l) => !r.active.some((a) => a.session === l.session),
          );
          if (start) tell(start.name + " is live");
          else if (end) tell(end.name + " · Party access ended");
        }
        last = r.active;
        useInvites.setState(r);
      } catch {
        if (!stopped) useInvites.setState(empty);
      }
    }
    async function connect() {
      try {
        const { ticket } = await party("subscribe");
        if (stopped) return;
        ws = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/local/club-live?ticket=" +
            ticket,
        );
        ws.onmessage = refresh;
        ws.onopen = refresh;
        ws.onclose = () => {
          if (!stopped) retry = window.setTimeout(connect, 3000);
        };
      } catch {
        if (!stopped) retry = window.setTimeout(connect, 4000);
      }
    }
    void connect();
    void refresh();
    const timer = setInterval(refresh, 6000);
    window.addEventListener("updateInvites", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(retry);
      ws?.close();
      window.removeEventListener("updateInvites", refresh);
      useInvites.setState(empty);
    };
  }, [uid]);
  useEffect(() => {
    const t = setTimeout(() => tell(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  return notice;
}
function enter(r: { enter?: string; village?: object }) {
  window.dispatchEvent(new CustomEvent("partyEnter", { detail: r }));
  update();
}
export function Inbox({
  compact = false,
  session,
}: {
  compact?: boolean;
  session?: string;
}) {
  const items = useInvites().items.filter(
    (i) => !session || i.session === session,
  );
  const [busy, set] = useState(false),
    [error, warn] = useState("");
  async function reply(i: Invite, action: string) {
    set(true);
    warn("");
    try {
      const r = await party(action, { invitation: i.id, target: i.sender.id });
      if (action === "accept") enter(r);
      update();
    } catch (e) {
      warn(String(e));
    } finally {
      set(false);
    }
  }
  if (!items.length) return null;
  return (
    <div className="ivInbox">
      {(compact ? items.filter((i) => !i.seen).slice(0, 1) : items).map((i) => (
        <div className="ivItem" key={i.id}>
          <div className="ivLine">
            <Face u={i.sender} />
            <span>
              @{i.sender.username} invited you to <b>{i.name}</b>
              <small>
                {kinds[i.kind]} · {i.live ? "Live" : "Club"} · {i.count} online
              </small>
            </span>
            {i.cover && <img className="ivCover" src={i.cover} alt="" />}
          </div>
          <div className="ivLine">
            <button
              disabled={busy}
              className="accent"
              onClick={() => reply(i, "accept")}
            >
              Accept &amp; Join
            </button>
            <button disabled={busy} onClick={() => reply(i, "decline")}>
              Decline
            </button>
            {!compact && (
              <button
                disabled={busy}
                onClick={() =>
                  confirm("Block invitations from this person?") &&
                  reply(i, "block")
                }
              >
                Block
              </button>
            )}
          </div>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function InviteToast({ notice }: { notice: string }) {
  const items = useInvites((s) => s.items),
    n = items.filter((i) => !i.seen).length;
  if (!n && !notice) return null;
  return (
    <aside className="ivToast" role="status">
      {n ? (
        <>
          <button aria-label="Dismiss invitations" onClick={markInvitesRead}>
            <X size={15} />
          </button>
          <strong>
            {n} new invitation{n > 1 ? "s" : ""}
          </strong>
          <Inbox compact />
        </>
      ) : (
        notice
      )}
    </aside>
  );
}
export function PartyLink({
  session,
  back,
}: {
  session: string;
  back: () => void;
}) {
  const { items, active } = useInvites();
  const pending = items.some((i) => i.session === session);
  return (
    <>
      <h3>Party invitation</h3>
      {pending ? (
        <Inbox session={session} />
      ) : active.some((a) => a.session === session) ? (
        <Discovery session={session} />
      ) : (
        <p>No active invitation for this account.</p>
      )}
      <button onClick={back}>All clubs</button>
    </>
  );
}
export function Privacy() {
  const { audience, blocked } = useInvites();
  const [error, warn] = useState("");
  return (
    <details>
      <summary>Invitation privacy</summary>
      <label>
        Allow invitations from{" "}
        <select
          aria-label="Allow invitations from"
          value={audience}
          onChange={(e) =>
            party("preferences", { audience: e.target.value }).then(
              update,
              (e) => warn(String(e)),
            )
          }
        >
          <option value="everyone">Everyone eligible</option>
          <option value="followers">Followers</option>
          <option value="mutual">Mutual followers</option>
          <option value="none">Nobody</option>
        </select>
      </label>
      {blocked.map((u) => (
        <button
          key={u.id}
          onClick={() =>
            party("block", { target: u.id, undo: true }).then(update)
          }
        >
          Unblock @{u.username}
        </button>
      ))}
      {error}
    </details>
  );
}
export function Discovery({
  profile,
  session,
}: {
  profile?: string;
  session?: string;
}) {
  const active = useInvites((s) => s.active);
  const [message, say] = useState("");
  return (
    <>
      {active
        .filter((a) => !session || a.session === session)
        .filter(
          (a) =>
            !profile ||
            a.host?.id === profile ||
            a.attending.some((u) => u.id === profile),
        )
        .map((a) => (
          <div className="ivItem" key={a.session}>
            <b>{a.name}</b> · {a.count} online
            <small>@{a.host?.username} · Hosting a Party</small>
            {a.attending.length > 0 && (
              <small>
                Here now · {a.attending.map((u) => "@" + u.username).join(", ")}
              </small>
            )}
            <button
              onClick={() =>
                party("discover", { club: a.room }).then(
                  (r) => (r.requested ? say("Request sent") : enter(r)),
                  (e) => say(String(e)),
                )
              }
            >
              {a.authorized || !a.restricted ? "Join Party" : "Request to Join"}
            </button>
          </div>
        ))}
      {message}
    </>
  );
}
type Row = { id: string; kind: string; status: string; recipient: User };
type Management = {
  session?: string;
  rows: Row[];
  owner: boolean;
  host: boolean;
  live: boolean;
  token: string;
};
export function InviteButton({
  icon,
  club,
  meeting,
}: {
  icon?: React.ReactNode;
  club: string;
  meeting?: ReturnType<typeof useRooms>;
}) {
  const [show, set] = useState(false);
  if (import.meta.env.VITE_BACKEND === "aws") return null;
  return (
    <>
      <button onClick={() => set(true)}>{icon}Invite Friends</button>
      {show &&
        createPortal(
          <div
            className={
              "clubShell inviteShell" +
              (document.querySelector(".clubShell.day") ? " day" : "")
            }
            role="dialog"
            aria-label="Invite Friends"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") set(false);
            }}
          >
            <section className="clubPanel">
              <div className="clubLine">
                <h2>Invite Friends</h2>
                <button
                  aria-label="Close invitations"
                  onClick={() => set(false)}
                >
                  <X />
                </button>
              </div>
              {meeting?.room && <RoomLink state={meeting} compact />}
              <Picker club={club} room={!!meeting} linkAbove={!!meeting} />
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
export function Picker({
  linkAbove = false,
  club,
  room = false,
  source,
  people = [],
}: {
  club: string;
  room?: boolean;
  linkAbove?: boolean;
  source?: string;
  people?: { id: string }[];
}) {
  const [data, set] = useState<Management>(),
    [users, list] = useState<User[]>([]),
    [selected, pick] = useState<string[]>([]),
    [filter, choose] = useState(source ? "Call" : "All friends"),
    [query, search] = useState(""),
    [kind, change] = useState(room ? "room" : "club"),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [version, reload] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const n = ++generation.current;
    async function load() {
      try {
        const info = await party("manage", { club });
        if (n !== generation.current) return;
        set(info);
        if (info.host) {
          const r = await party("people", { club, source });
          if (n === generation.current) {
            list(r.people);
            const allowed = new Set(r.people.map((u: User) => u.id));
            pick((previous) => previous.filter((uid) => allowed.has(uid)));
          }
        }
      } catch (e) {
        if (n === generation.current) {
          list([]);
          pick([]);
          say(String(e));
        }
      }
    }
    void load();
    const interval = setInterval(load, 5000);
    return () => {
      generation.current++;
      clearInterval(interval);
    };
  }, [club, source, version]);
  async function act(action: string, fields: object = {}) {
    wait(true);
    say("");
    try {
      const r = await party(action, { club, source, ...fields });
      if (r.sent) {
        say("Invitations sent · " + r.sent);
        pick([]);
      } else say("Saved");
      reload((v) => v + 1);
      update();
    } catch (e) {
      say(String(e));
    } finally {
      wait(false);
    }
  }
  const ids = new Set(people.map((u) => u.id));
  const options = [
    ...(source ? ["Call"] : []),
    "All friends",
    "Followers",
    "Following",
    "Mutual",
    "Online",
  ];
  const visible = users.filter(
    (u) =>
      (filter === "Call"
        ? ids.has(u.id)
        : filter === "Followers"
          ? u.follower
          : filter === "Following"
            ? u.following
            : filter === "Mutual"
              ? u.follower && u.following
              : filter === "Online"
                ? u.online && !!(u.follower || u.following)
                : u.follower || u.following) &&
      (u.username + " " + u.name)
        .toLowerCase()
        .includes(query.trim().toLowerCase().replace(/^@/, "")),
  );
  const url =
    location.origin +
    location.pathname +
    (kind === "party"
      ? "#party=" + data?.session
      : (room ? "#invite=" : "#club=") + data?.token);
  return (
    <div className="ivPicker">
      {message && <p role="status">{message}</p>}
      {!data ? (
        "Loading…"
      ) : (
        <>
          {data.owner &&
            !room &&
            (data.live ? (
              <button onClick={() => act("end")}>End party</button>
            ) : (
              <form
                className="ivStart"
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  void act("start", {
                    hours: Number(d.get("hours")),
                    discover: d.has("discover"),
                    restricted: d.has("restricted"),
                  });
                }}
              >
                <select name="hours" aria-label="Party duration">
                  {[1, 2, 4, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}h
                    </option>
                  ))}
                </select>
                <button>Start party</button>
                <label>
                  <input name="discover" type="checkbox" /> Show “Hosting a
                  Party” to mutuals
                </label>
                <label>
                  <input name="restricted" type="checkbox" defaultChecked />{" "}
                  Require join requests
                </label>
              </form>
            ))}
          {data.host ? (
            <>
              <select
                aria-label="Invitation type"
                value={kind}
                onChange={(e) => {
                  change(e.target.value);
                  pick([]);
                }}
              >
                {(room ? ["room"] : ["club", "party"]).map((k) => (
                  <option
                    key={k}
                    value={k}
                    disabled={k === "party" && !data.live}
                  >
                    {kinds[k]}
                  </option>
                ))}
              </select>
              {kind === "party" && (
                <small>
                  Only invited or authorized friends can use the party link.
                </small>
              )}
              <div className="ivFilters">
                {options.map((f) => (
                  <button
                    aria-pressed={filter === f}
                    key={f}
                    onClick={() => {
                      choose(f);
                      pick([]);
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="ivLine">
                <Search size={17} />
                <input
                  placeholder="Name or username"
                  type="search"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
              <div className="ivLine">
                <button onClick={() => pick(visible.map((u) => u.id))}>
                  Select all
                </button>
                <button onClick={() => pick([])}>Deselect all</button>
                <span>{selected.length} selected</span>
              </div>
              <div className="ivPeople">
                {!visible.length && (
                  <small>
                    No eligible matches. Check privacy settings or try another
                    filter.
                  </small>
                )}
                {visible.map((u) => (
                  <label key={u.id} className="ivLine">
                    <Face u={u} />
                    <span>
                      {u.name}
                      <small>
                        @{u.username} {u.online ? "· Online" : ""}
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      checked={selected.includes(u.id)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...selected, u.id]
                            : selected.filter((k) => k !== u.id),
                        )
                      }
                    />
                  </label>
                ))}
              </div>
              <button
                className="accent"
                disabled={
                  busy || !selected.length || (kind === "party" && !data.live)
                }
                onClick={() => act("send", { kind, targets: selected })}
              >
                {busy ? "Sending…" : "Send invitations"}
              </button>
            </>
          ) : (
            <p>Only the host can send invitations.</p>
          )}
          {(!linkAbove || kind === "party") &&
            data.token &&
            (kind !== "party" || data.live) && (
              <div className="ivLine">
                <button
                  onClick={() =>
                    navigator.clipboard.writeText(url).then(
                      () => say("Copied"),
                      () => say(url),
                    )
                  }
                >
                  Copy link
                </button>
                <button
                  onClick={() =>
                    navigator.share
                      ? navigator.share({ url }).catch(() => {})
                      : say(url)
                  }
                >
                  Share link
                </button>
              </div>
            )}
          <details>
            <summary>Invitations · {data.rows.length}</summary>
            {data.rows.map((i) => (
              <div className="ivLine" key={i.id}>
                <span>
                  @{i.recipient?.username}
                  <small>
                    {kinds[i.kind]} · {i.status}
                  </small>
                </span>
                {i.status === "requested" && data.owner && (
                  <>
                    <button onClick={() => act("allow", { invitation: i.id })}>
                      Approve
                    </button>
                    <button onClick={() => act("deny", { invitation: i.id })}>
                      Decline
                    </button>
                  </>
                )}
                {i.status === "accepted" &&
                  i.kind === "club" &&
                  data.owner &&
                  i.recipient && (
                    <button
                      onClick={async () => {
                        if (confirm("Remove this member from the club?"))
                          try {
                            await post("club", {
                              action: "remove",
                              club,
                              target: i.recipient.id,
                            });
                            reload((v) => v + 1);
                          } catch (e) {
                            say(String(e));
                          }
                      }}
                    >
                      Remove member
                    </button>
                  )}
                {(i.status === "pending" ||
                  (data.owner &&
                    i.kind === "party" &&
                    i.status === "accepted")) && (
                  <button onClick={() => act("cancel", { invitation: i.id })}>
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
