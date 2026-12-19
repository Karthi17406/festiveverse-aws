import { Wall, Chat } from "./Wall";
import { Call } from "../rooms/Call";
import { Floor, useLive } from "./Floor";
import { Music, Library, Player, type AudioState } from "./Music";
import { useEffect, useRef, useState } from "react";
import { post } from "../rooms/useRooms";
import { thumbnail } from "../auth/thumbnail";
import "./clubs.css";
export const openClubs = () => window.dispatchEvent(new Event("clubs"));
const themes = [
  "Neon Nightclub",
  "Christmas Party",
  "Beach Party",
  "Birthday Party",
  "Rooftop Party",
  "Cozy Friends Lounge",
];
export type Person = {
  id: string;
  name: string;
  coat: import("../world/outfit").Coat;
};
export type Club = AudioState & {
  lights?: string;
  furniture?: string;
  reactive?: boolean;
  season?: boolean;
  partyUntil: number;
  id: string;
  name: string;
  description: string;
  cover: string;
  theme: string;
  owner: string;
  members: Person[];
  pending: Person[];
  invite: {
    token: string;
    approval: boolean;
    uses: number;
    limit: number;
    until: number;
  };
  feed: { text: string; at: number }[];
  now: number;
};
export const api = (action: string, body: object = {}) =>
  post("club", { action, ...body });
export type Run = (action: string, body?: object) => Promise<void>;
function Policy() {
  return (
    <>
      <label>
        <input type="checkbox" name="approval" /> Require approval
      </label>
      <select name="days" aria-label="Link expiration">
        <option value="0">Never expires</option>
        <option value="1">24 hours</option>
        <option value="7">7 days</option>
      </select>
      <input
        type="number"
        min="1"
        max="10000"
        placeholder="Max uses (optional)"
        name="limit"
      />
    </>
  );
}
function Card({ c }: { c: Club }) {
  return (
    <div className="clubCard">
      {c.cover && <img src={c.cover} alt="" />}
      <div>
        <strong>{c.name}</strong>
        <small>
          {c.theme} · {c.members.length} members
        </small>
        {c.description}
      </div>
    </div>
  );
}
export function Clubs({ id }: { id: string }) {
  const [visible, show] = useState(location.hash.startsWith("#club=")),
    [key, enter] = useState(""),
    [list, setList] = useState<Club[]>([]),
    [club, set] = useState<Club>(),
    [page, go] = useState("Home"),
    [message, warn] = useState(""),
    [preview, see] = useState<Club>(),
    [token, link] = useState(
      location.hash.startsWith("#club=") ? location.hash.slice(6) : "",
    ),
    [light, toggle] = useState(false),
    [inbox, mail] = useState<string[]>([]);
  const [snapshot, capture] = useState<File>();
  const live = useLive(key);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      api("inbox")
        .then((r) => {
          if (alive) mail(r.inbox);
        })
        .catch(() => {});
    void poll();
    const t = setInterval(poll, 3500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const busy = useRef(false);
  function home() {
    link("");
    capture(undefined);
    enter("");
    set(undefined);
    see(undefined);
    go("Home");
    warn("");
    if (location.hash.startsWith("#club="))
      history.replaceState(null, "", location.pathname + location.search);
  }
  useEffect(() => {
    function open() {
      show(true);
    }
    window.addEventListener("clubs", open);
    return () => window.removeEventListener("clubs", open);
  }, []);
  useEffect(() => {
    if (!visible) return;
    let live = true,
      timer = 0;
    async function refresh() {
      try {
        const r = await api(key ? "read" : "list", { club: key });
        if (live) {
          if (key) set(r);
          else {
            setList(r.clubs);
          }
        }
      } catch (e) {
        if (live) {
          if (String(e).includes("access denied")) home();
          warn(String(e));
        }
      }
      if (live) timer = window.setTimeout(refresh, key ? 900 : 2000);
    }
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [visible, key]);
  useEffect(() => {
    if (visible && location.hash.startsWith("#club="))
      void run("preview", { token: location.hash.slice(6) });
  }, [visible]);
  async function run(action: string, body: object = {}) {
    if (busy.current) return;
    busy.current = true;
    warn("");
    try {
      const r = await api(action, { club: key, ...body });
      if (action === "preview") {
        see(r);
        go("Join");
      }
      if (r.pending) {
        home();
        warn("Approval requested");
      }
      if (r.id && action !== "preview") {
        home();
        enter(r.id);
        go("Members");
      }
      if (["delete", "leave"].includes(action)) home();
      if (action === "send") warn("Invitations sent");
    } catch (e) {
      warn(String(e));
    } finally {
      busy.current = false;
    }
  }
  if (!visible)
    return inbox.length ? (
      <button className="clubAlert" onClick={() => show(true)}>
        Club invitation
      </button>
    ) : null;
  const owner = club?.owner === id,
    invite = club?.invite,
    url = location.origin + location.pathname + "#club=" + invite?.token;
  return (
    <div
      className={"clubShell " + (light ? "day" : "")}
      role="dialog"
      aria-label="My Clubs"
      onKeyDown={(e) => {
        if (page !== "Floor") e.stopPropagation();
      }}
    >
      {club && (
        <Call
          key={club.id}
          social={{
            status: live.socket ? "Connected" : "",
            channel: { current: live.socket || null },
            room: { code: club.id, members: club.members },
          }}
        />
      )}
      <section className="clubPanel">
        <div className="clubLine">
          {(key || page !== "Home") && <button onClick={home}>← Clubs</button>}
          <h2>{club?.name || "My Clubs"}</h2>
          <button aria-label="Switch colors" onClick={() => toggle(!light)}>
            ◐
          </button>
          <button
            aria-label="Close clubs"
            onClick={() => {
              home();
              show(false);
            }}
          >
            ×
          </button>
        </div>
        {club && page === "Floor" && <Floor c={club} live={live} id={id} />}
        {message && <p role="status">{message}</p>}
        {!key && page === "Home" && (
          <>
            <button className="accent" onClick={() => go("Create")}>
              Create club
            </button>
            <Library run={run} />
            {inbox.map((t) => (
              <button
                key={t}
                onClick={() => {
                  link(t);
                  void run("preview", { token: t });
                }}
              >
                View invitation
              </button>
            ))}
            <form
              className="clubLine"
              onSubmit={(e) => {
                e.preventDefault();
                void run("preview", { token });
              }}
            >
              <input
                placeholder="Paste invitation link"
                value={token}
                onChange={(e) =>
                  link(e.target.value.split("#club=").pop() || "")
                }
              />
              <button>Preview</button>
            </form>
            {[true, false].map((own) => (
              <div key={String(own)}>
                <h3>{own ? "Created" : "Joined"}</h3>
                {list
                  .filter((c) => (c.owner === id) === own)
                  .map((c) => (
                    <button
                      className="clubEntry"
                      key={c.id}
                      onClick={() => {
                        enter(c.id);
                        go("Members");
                      }}
                    >
                      <Card c={c} />
                    </button>
                  ))}
              </div>
            ))}
          </>
        )}
        {page === "Create" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget),
                f = d.get("image") as File;
              d.delete("image");
              try {
                await run("create", {
                  ...Object.fromEntries(d),
                  cover: f.size ? await thumbnail(f) : "",
                });
              } catch {
                warn("Choose a JPEG, PNG or WebP up to 8 MB");
              }
            }}
          >
            <input
              name="name"
              required
              maxLength={48}
              placeholder="Club name"
            />
            <textarea
              name="description"
              maxLength={240}
              placeholder="Description"
            />
            <label>
              Cover
              <input
                type="file"
                name="image"
                accept="image/jpeg,image/png,image/webp"
              />
            </label>
            <select name="theme">
              {themes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <Policy />
            <button className="accent">Create</button>
          </form>
        )}
        {preview && (
          <>
            <Card c={preview} />
            <p>{preview.members.map((m) => m.name).join(", ")}</p>
            <button onClick={() => run("join", { token })}>Join club</button>
          </>
        )}
        {club && invite && (
          <>
            {live.calling.some((k) => k !== id) &&
              !live.calling.includes(id) && (
                <small>Video call in progress</small>
              )}
            <nav>
              {["Members", "Music", "Floor", "Wall", "Chat", "Style"].map(
                (t) => (
                  <button
                    key={t}
                    aria-pressed={page === t}
                    onClick={() => go(t)}
                  >
                    {t}
                  </button>
                ),
              )}
            </nav>
            <div hidden={page !== "Music"}>
              <Player c={club} run={run} id={id} />
            </div>
            {page === "Wall" && (
              <Wall
                c={club}
                id={id}
                run={run}
                snapshot={snapshot}
                clear={() => capture(undefined)}
              />
            )}
            {page === "Style" && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(
                      "style",
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                  }}
                >
                  <select
                    aria-label="Club theme"
                    name="theme"
                    defaultValue={club.theme}
                  >
                    {themes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <label>
                    Lighting{" "}
                    <input
                      type="color"
                      name="lights"
                      defaultValue={club.lights || "#67d6cc"}
                    />
                  </label>
                  <label>
                    Furniture{" "}
                    <input
                      type="color"
                      name="furniture"
                      defaultValue={club.furniture || "#976087"}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="season"
                      defaultChecked={club.season}
                    />{" "}
                    Seasonal trees
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="reactive"
                      defaultChecked={club.reactive !== false}
                    />{" "}
                    Music lighting
                  </label>
                  <button>Save style</button>
                </form>
                <form
                  className="clubLine"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("celebrate", {
                      text: new FormData(e.currentTarget).get("text"),
                    });
                  }}
                >
                  <input
                    placeholder="Happy birthday!"
                    name="text"
                    maxLength={100}
                  />
                  <button>Celebrate</button>
                </form>
              </>
            )}
            {page === "Chat" && <Chat c={club} id={id} run={run} />}
            {page !== "Chat" && club.feed[0]?.at > club.now - 8000 && (
              <small role="status">{club.feed[0].text}</small>
            )}
            {page === "Floor" && (
              <button
                onClick={() =>
                  document
                    .querySelector<HTMLCanvasElement>(".clubStage canvas")
                    ?.toBlob(
                      (blob) => {
                        if (blob) {
                          capture(
                            new File([blob], "Celebration.jpg", {
                              type: "image/jpeg",
                            }),
                          );
                          go("Wall");
                        }
                      },
                      "image/jpeg",
                      0.9,
                    )
                }
              >
                Capture
              </button>
            )}
            {page === "Music" && <Music c={club} run={run} id={id} />}
            {page === "Members" && (
              <>
                {invite.token && (
                  <>
                    <div className="clubLine">
                      <button
                        onClick={() =>
                          navigator.clipboard.writeText(url).then(
                            () => warn("Link copied"),
                            () => warn(url),
                          )
                        }
                      >
                        Copy link
                      </button>
                      <button
                        onClick={() =>
                          navigator.share
                            ? navigator.share({ url }).catch(() => {})
                            : warn(url)
                        }
                      >
                        Share link
                      </button>
                    </div>
                    <small>
                      {invite.uses} uses{" "}
                      {invite.limit ? "of " + invite.limit : ""} ·{" "}
                      {invite.until
                        ? new Date(invite.until).toLocaleString()
                        : "No expiry"}{" "}
                      {invite.approval ? "· Approval required" : ""}
                    </small>
                  </>
                )}
                {club.pending.map((m) => (
                  <div className="clubLine" key={m.id}>
                    {m.name}
                    {["approve", "reject"].map((a) => (
                      <button key={a} onClick={() => run(a, { target: m.id })}>
                        {a}
                      </button>
                    ))}
                  </div>
                ))}
                {club.members.map((m) => (
                  <div className="clubLine" key={m.id}>
                    <span>
                      {live.online.includes(m.id) ? "●" : "○"} @{m.name}{" "}
                      {live.poses.get(m.id)?.action}
                    </span>
                    {m.id === club.owner
                      ? "Owner"
                      : owner && (
                          <>
                            <button
                              onClick={() =>
                                confirm("Transfer ownership?") &&
                                run("transfer", { target: m.id })
                              }
                            >
                              Make owner
                            </button>
                            <button
                              onClick={() =>
                                confirm("Remove member?") &&
                                run("remove", { target: m.id })
                              }
                            >
                              Remove
                            </button>
                          </>
                        )}
                  </div>
                ))}
                {owner ? (
                  <details>
                    <summary>Security</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run(
                          "rotate",
                          Object.fromEntries(new FormData(e.currentTarget)),
                        );
                      }}
                    >
                      <Policy />
                      <button>Regenerate link</button>
                    </form>
                    <button onClick={() => run("revoke")}>Revoke link</button>
                    <button
                      onClick={() =>
                        confirm("Delete this club permanently?") &&
                        run("delete")
                      }
                    >
                      Delete club
                    </button>
                  </details>
                ) : (
                  <button
                    onClick={() => confirm("Leave club?") && run("leave")}
                  >
                    Leave club
                  </button>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
