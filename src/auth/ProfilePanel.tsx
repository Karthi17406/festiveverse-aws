import { HuntCard } from "../hunt/Hunt";
import {
  Inbox,
  Discovery,
  Privacy,
  useInvites,
  markInvitesRead,
} from "../clubs/Invites";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  RefreshCw,
  Search,
} from "lucide-react";
import { thumbnail } from "./thumbnail";
import { useState } from "react";
import { coats, type Coat } from "../world/outfit";
type Profile = {
  id: string;
  username: string;
  name: string;
  avatar: Coat;
  bio: string;
  private: boolean;
  created: number;
  followers: number;
  following: number;
  wishes: number | null;
  picture: string;
  shared: boolean;
  relation: "following" | "none";
};
const verbs = {
  added: "added a wish",
  updated: "updated their wishlist",
  followed: "followed you",
  requested: "requested to follow you",
  accepted: "accepted your follow request",
};
type Update = {
  id: number;
  actor: Profile;
  kind: keyof typeof verbs;
  at: number;
  read: boolean;
  title?: string;
  photo?: string;
};
export type Network = {
  search: string;
  self: Profile;
  viewed: Profile;
  found: Profile[];
  followers: Profile[];
  following: Profile[];

  feed: Update[];
  notifications: Update[];
  alerts: boolean;
  moreFeed: boolean;
  moreAlerts: boolean;
  unread: number;
};
type Run = (action?: string, fields?: object) => Promise<boolean>;
function Avatar({ person: p }: { person: Profile }) {
  if (p.picture)
    return (
      <img
        className="portrait"
        src={p.picture}
        alt={p.name + " profile picture"}
      />
    );
  return (
    <span className="portrait" style={{ background: coats[p.avatar] }}>
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
export function ProfilePanel({
  network: n,
  initialProfile,
  run,
  tab,
  navigate,
  open,
}: {
  network: Network;
  initialProfile: boolean;
  run: Run;
  tab: string;
  navigate: (tab: string) => void;
  open: (id: string) => void;
}) {
  const [q, search] = useState(n.search),
    [mode, set] = useState(initialProfile ? "Profile" : "Discover"),
    [draft, edit] = useState<Profile>(),
    [loading, wait] = useState(false);
  const [photoError, report] = useState("");
  const invites = useInvites((s) => s.items.length);
  const active = useInvites((s) => s.active);
  const p = n.viewed;
  async function visit(id: string) {
    wait(true);
    if (await run("read", { visit: id })) {
      set("Profile");
      edit(undefined);
      navigate("Friends");
    }
    wait(false);
  }
  async function findPeople() {
    wait(true);
    try {
      await run("read", { search: q.trim() });
    } finally {
      wait(false);
    }
  }
  function follow(person: Profile) {
    const { id, relation } = person;
    if (id === n.self.id) return null;
    const active = relation !== "none";
    return (
      <button
        className={active ? "" : "red"}
        onClick={() => {
          if (!active || confirm("Unfollow " + person.name + "?"))
            void run(active ? "unfollow" : "follow", { to: id });
        }}
      >
        {active ? "Following · Unfollow" : "Follow"}
      </button>
    );
  }
  function person(a: Profile) {
    return (
      <article className="memberRow" key={a.id}>
        <button className="identity" onClick={() => visit(a.id)}>
          <Avatar person={a} />
          <span>
            {a.name}
            <small>
              @{a.username} · {a.private ? "Private" : "Public"}
              {active.some((p) => p.host.id === a.id)
                ? " · Hosting a Party"
                : active.some((p) => p.attending.some((m) => m.id === a.id))
                  ? " · At a party"
                  : ""}
            </small>
          </span>
        </button>
        {follow(a)}
        {mode === "Followers" && p.id === n.self.id && p.private && (
          <button
            onClick={() => run("share", { to: a.id, enabled: !a.shared })}
          >
            {a.shared ? "Stop sharing wishes" : "Share private wishes"}
          </button>
        )}
      </article>
    );
  }
  if (tab === "Activity" || tab === "Notifications") {
    const notifications = tab === "Notifications",
      events = notifications ? n.notifications : n.feed;
    const mute = n.alerts ? "Mute social alerts" : "Enable social alerts";
    const today = new Date().toDateString();
    return (
      <>
        {notifications && (
          <>
            <Inbox />
            <Privacy />
          </>
        )}
        <div className="feedTools">
          {notifications && (
            <>
              <button
                title={mute}
                aria-label={mute}
                onClick={() => run("preferences", { enabled: !n.alerts })}
              >
                {n.alerts ? <BellOff size={17} /> : <Bell size={17} />}
              </button>
              <button
                title="Mark all read"
                aria-label="Mark all read"
                onClick={() => {
                  markInvitesRead();
                  void run("seen", { all: true });
                }}
              >
                <CheckCheck size={18} />
              </button>
            </>
          )}
          <button title="Refresh" aria-label="Refresh" onClick={() => run()}>
            <RefreshCw size={16} />
          </button>
        </div>
        {!events.length && (!notifications || !invites) && (
          <p>
            {notifications
              ? "You’re all caught up."
              : "Follow friends to see their wishes here."}
          </p>
        )}
        {events.map((e) => (
          <article className="feedRow" key={e.id}>
            <button
              className="identity"
              onClick={async () => {
                if (notifications && !e.read)
                  await run("seen", { event: e.id });
                if (e.kind === "added" || e.kind === "updated")
                  open(e.actor.id);
                else await visit(e.actor.id);
              }}
            >
              <Avatar person={e.actor} />
              <span>
                @{e.actor.username} {verbs[e.kind]}
                {e.title && " · " + e.title}
                <small>
                  <time title={new Date(e.at).toLocaleString()}>
                    {new Date(e.at).toDateString() === today
                      ? new Date(e.at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : new Date(e.at).toLocaleDateString([], {
                          day: "numeric",
                          month: "short",
                        })}
                  </time>
                </small>
              </span>
              {e.photo && <img alt="" loading="lazy" src={e.photo} />}
            </button>
            {notifications && !e.read && (
              <button
                title="Mark read"
                aria-label="Mark read"
                onClick={() => run("seen", { event: e.id })}
              >
                <Check size={17} />
              </button>
            )}
          </article>
        ))}
        {(notifications ? n.moreAlerts : n.moreFeed) &&
          events.length > 0 &&
          events.length < 1000 && (
            <button
              onClick={() =>
                run("read", { limit: Math.min(1000, events.length + 15) })
              }
            >
              Load older
            </button>
          )}
      </>
    );
  }
  if (tab !== "Friends") return null;
  const people =
    mode === "Followers"
      ? n.followers
      : mode === "Following"
        ? n.following
        : n.found;
  return (
    <>
      <div className="profileTabs">
        <button
          aria-pressed={mode !== "Discover" && p.id === n.self.id}
          onClick={() => visit(n.self.id)}
        >
          My profile
        </button>
        <button
          aria-pressed={mode === "Discover" || p.id !== n.self.id}
          onClick={() => {
            set("Discover");
            edit(undefined);
          }}
        >
          Discover friends
        </button>
      </div>
      {loading && <p>Loading members…</p>}
      {mode === "Discover" ? (
        <div className="peopleSearch">
          <input
            type="search"
            maxLength={64}
            aria-label="Find people"
            placeholder="Username or display name"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && !loading) {
                e.preventDefault();
                void findPeople();
              }
            }}
          />
          <button
            type="button"
            aria-label="Search"
            title="Search"
            onClick={findPeople}
            disabled={loading}
          >
            <Search size={19} aria-hidden />
          </button>
        </div>
      ) : draft ? (
        <article className="wishEditor">
          <label>
            Username
            <input
              maxLength={40}
              value={draft.username}
              onChange={(e) => edit({ ...draft, username: e.target.value })}
            />
          </label>
          <label>
            Display name
            <input
              maxLength={32}
              value={draft.name}
              onChange={(e) => edit({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Bio
            <textarea
              maxLength={160}
              value={draft.bio}
              onChange={(e) => edit({ ...draft, bio: e.target.value })}
            />
          </label>
          <Avatar person={draft} />
          <label>
            Profile picture
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={loading}
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                wait(true);
                report("");
                try {
                  const picture = await thumbnail(file);
                  edit((prev) => prev && { ...prev, picture });
                } catch {
                  report("Select a JPEG, PNG or WebP photo up to 8 MB.");
                } finally {
                  wait(false);
                }
              }}
            />
          </label>
          {photoError && <p role="alert">{photoError}</p>}
          {draft.picture && (
            <button onClick={() => edit({ ...draft, picture: "" })}>
              Remove picture
            </button>
          )}
          <label>
            Avatar color
            <select
              value={draft.avatar}
              onChange={(e) =>
                edit({ ...draft, avatar: e.target.value as Coat })
              }
            >
              {Object.keys(coats).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button
            aria-pressed={draft.private}
            onClick={() => edit({ ...draft, private: !draft.private })}
          >
            {draft.private
              ? "Private · Switch to public"
              : "Public · Switch to private"}
          </button>
          <button
            className="red"
            disabled={loading}
            onClick={async () => {
              const { name, bio, username, avatar } = draft;
              if (
                await run("profile", {
                  name,
                  bio,
                  username,
                  avatar,
                  private: draft.private,
                  picture: draft.picture,
                })
              )
                edit(undefined);
            }}
          >
            Save profile
          </button>
          <button onClick={() => edit(undefined)}>Cancel</button>
        </article>
      ) : (
        <article className="memberProfileCard">
          <Discovery profile={p.id} />
          <div className="profileHero">
            <Avatar person={p} />
            <div className="profileDetails">
              <h3>{p.name}</h3>
              <b>@{p.username}</b>
              <small>
                {p.private ? "Private" : "Public"} · Joined{" "}
                {new Date(p.created).toLocaleDateString()}
              </small>
            </div>
          </div>
          {p.id === n.self.id && <HuntCard profile />}
          {p.bio && <p>{p.bio}</p>}
          {p.id === n.self.id && p.private && (
            <small>
              New followers can see your wishes only when you share them from
              Followers.
            </small>
          )}
          {p.id === n.self.id ? (
            <>
              <button onClick={() => edit(p)}>Edit profile</button>
              <div className="actions">
                <button
                  aria-label="Open My Wishlist"
                  onClick={() => navigate("My Wishlist")}
                >
                  My Wishlist
                </button>
                <button
                  aria-label="Open Picked Gifts"
                  onClick={() => navigate("Picked Gifts")}
                >
                  Picked Gifts
                </button>
              </div>
            </>
          ) : (
            follow(p)
          )}
          {p.wishes === null ? (
            <p>This member keeps their wishlist and connections private.</p>
          ) : (
            <>
              <div className="actions">
                <button onClick={() => set("Followers")}>
                  {p.followers} Followers
                </button>
                <button onClick={() => set("Following")}>
                  {p.following} Following
                </button>
              </div>
              <button
                onClick={() =>
                  p.id === n.self.id ? navigate("My Wishlist") : open(p.id)
                }
              >
                View wishlist · {p.wishes}
              </button>
            </>
          )}
        </article>
      )}
      {mode !== "Profile" && !draft && (
        <>
          {mode !== "Discover" && <h3>{mode}</h3>}
          {people.length ? (
            people.map((a) => person(a))
          ) : (
            <p>
              {mode === "Discover"
                ? n.search
                  ? "No members match that username or display name."
                  : "No other members have joined FestiveVerse yet. Invite your friends!"
                : mode === "Followers"
                  ? "No followers yet."
                  : "No accounts followed yet."}
            </p>
          )}
        </>
      )}
    </>
  );
}
