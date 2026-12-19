import { useState } from "react";
import { createPortal } from "react-dom";
import { post } from "../rooms/useRooms";
import type { Club } from "./Clubs";
export function RoomAccess({
  source,
  people,
}: {
  source: string;
  people: { id: string; name: string }[];
}) {
  const [list, set] = useState<Club[]>(),
    [club, choose] = useState(""),
    [url, link] = useState(""),
    [targets, pick] = useState<string[]>([]),
    [message, warn] = useState("");
  async function select(id: string) {
    choose(id);
    link("");
    if (id) {
      const c = await post("club", { action: "read", club: id });
      if (c.invite.token)
        link(location.origin + location.pathname + "#club=" + c.invite.token);
    }
  }
  async function refresh(id?: string) {
    const r = await post("club", { action: "list" });
    set(r.clubs);
    await select(id || r.clubs[0]?.id || "");
  }
  if (import.meta.env.VITE_BACKEND === "aws") return null;
  return (
    <>
      <button
        title="Room access"
        aria-label="Room access"
        onClick={() => refresh().catch((e) => warn(String(e)))}
      >
        Invite to club
      </button>
      {list &&
        createPortal(
          <div className="clubShell" style={{ zIndex: 9999 }}>
            <section className="clubPanel">
              <button onClick={() => set(undefined)}>Close invites</button>
              <h2>Room access</h2>
              <select
                aria-label="Choose club"
                value={club}
                onChange={(e) =>
                  select(e.target.value).catch((e) => warn(String(e)))
                }
              >
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <form
                className="clubLine"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const r = await post("club", {
                      action: "create",
                      name: new FormData(e.currentTarget).get("name"),
                      theme: "Neon Nightclub",
                    });
                    await refresh(r.id);
                  } catch (e) {
                    warn(String(e));
                  }
                }}
              >
                <input
                  name="name"
                  placeholder="New club"
                  maxLength={48}
                  required
                />
                <button>Create club</button>
              </form>
              <button onClick={() => pick(people.map((p) => p.id))}>
                Select all
              </button>
              {people.map((p) => (
                <label className="clubLine" key={p.id}>
                  <input
                    type="checkbox"
                    checked={targets.includes(p.id)}
                    onChange={(e) =>
                      pick(
                        e.target.checked
                          ? [...targets, p.id]
                          : targets.filter((t) => t !== p.id),
                      )
                    }
                  />
                  {p.name}
                </label>
              ))}
              <button
                disabled={!targets.length || !url}
                onClick={() =>
                  post("club", { action: "send", source, targets, club }).then(
                    () => warn("Invitations sent"),
                    (e) => warn(String(e)),
                  )
                }
              >
                Send invitations
              </button>
              {url && (
                <div className="clubLine">
                  <button
                    onClick={() =>
                      navigator.clipboard.writeText(url).then(
                        () => warn("Copied"),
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
              )}
              {message}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
