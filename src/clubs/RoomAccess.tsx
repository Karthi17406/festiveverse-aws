import { Picker, useInvites } from "./Invites";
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
    [message, warn] = useState("");
  const active = useInvites((s) => s.active);
  async function refresh(id?: string) {
    const r = await post("club", { action: "list" });
    set(r.clubs);
    choose(id || r.clubs[0]?.id || "");
  }
  if (import.meta.env.VITE_BACKEND === "aws") return null;
  return (
    <>
      <button
        title="Room access"
        aria-label="Room access"
        onClick={() => refresh().catch((e) => warn(String(e)))}
      >
        Invite to Party / Club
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
                onChange={(e) => choose(e.target.value)}
              >
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {active.some((a) => a.room === c.id) ? " · Live" : ""}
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
              {club && (
                <Picker
                  key={club}
                  club={club}
                  source={source}
                  people={people}
                />
              )}
              {message}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
