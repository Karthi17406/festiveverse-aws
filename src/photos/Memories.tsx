import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { identityToken } from "../auth/service";
import { post } from "../rooms/useRooms";
import { download, type Participant } from "./render";
import "./photos.css";

export type Memory = {
  id: string;
  caption: string;
  people: Participant[];
  owner: string;
  at: number;
  approved: string[];
  faces: string[];
  published: boolean;
  reports?: string[];
  reported: boolean;
};
export const warning =
  "Downloaded photos may remain on another participant’s device.";
export async function photoRequest(path: string, body: BodyInit) {
  const res = await fetch("/local/" + path, {
    method: "POST",
    headers: {
      Authorization: await identityToken(),
      ...(path === "rooms" ? { "Content-Type": "application/json" } : {}),
    },
    body,
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok)
    throw Error((await res.json()).error || "Unable to access photo");
  return res;
}
function View({
  item,
  club,
  id,
  host,
  refresh,
}: {
  item: Memory;
  club: string;
  id: string;
  host: boolean;
  refresh: () => void;
}) {
  const [url, set] = useState(""),
    [error, warn] = useState("");
  const [original, showOriginal] = useState(false);
  async function get(original = false) {
    return (
      await photoRequest(
        "rooms",
        JSON.stringify({
          op: "photo",
          club,
          key: item.id,
          action: "file",
          original,
        }),
      )
    ).blob();
  }
  useEffect(() => {
    let active = true,
      src = "";
    set("");
    get(original)
      .then((b) => {
        if (active) {
          src = URL.createObjectURL(b);
          set(src);
        }
      })
      .catch((e) => warn(e.message));
    return () => {
      active = false;
      URL.revokeObjectURL(src);
    };
  }, [item.id, original]);
  async function act(action: string) {
    try {
      await post("photo", { club, key: item.id, action });
      refresh();
    } catch (e) {
      warn(String(e));
    }
  }
  return (
    <article>
      {url ? (
        <img src={url} alt={item.caption || "Aurora memory"} />
      ) : (
        <p>Loading photograph…</p>
      )}
      <button onClick={() => showOriginal(!original)}>
        {original ? "Preview edit" : "Preview original"}
      </button>
      <h3>{item.caption}</h3>
      <p>
        {new Date(item.at).toLocaleString()} ·{" "}
        {item.people.map((p) => p.name).join(", ")}
      </p>
      {!item.published ? (
        <>
          <p>
            Private review · {item.approved.length}/{item.faces.length} face
            approvals. Approving shares both original and edited versions with
            room members.
          </p>
          {item.faces.includes(id) && (
            <>
              <button
                disabled={!url || item.approved.includes(id)}
                onClick={() => act("approve")}
              >
                Approve sharing
              </button>
              <button onClick={() => act("reject")}>Decline and discard</button>
            </>
          )}
        </>
      ) : (
        <>
          <button
            onClick={() =>
              get()
                .then((b) => download(b, "Aurora"))
                .catch((e) => warn(e.message))
            }
          >
            Download PNG
          </button>
          <button
            onClick={() =>
              get(true)
                .then((b) => download(b, "Aurora-original"))
                .catch((e) => warn(e.message))
            }
          >
            Download original
          </button>
          <button disabled={item.reported} onClick={() => act("report")}>
            {item.reported ? "Removal requested" : "Request removal"}
          </button>
        </>
      )}
      {!!item.reports?.length && (
        <p role="alert">{item.reports.length} removal request(s)</p>
      )}
      {(host || item.owner === id) && (
        <button
          onClick={() => {
            if (confirm("Delete this memory for everyone?")) void act("delete");
          }}
        >
          Delete photo
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
export function Memories({
  club,
  id,
  host,
  close,
}: {
  club: string;
  id: string;
  host: boolean;
  close: () => void;
}) {
  const [items, set] = useState<Memory[]>([]),
    [key, select] = useState(""),
    [error, warn] = useState(""),
    [refresh, tick] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await post("photo", { action: "state", club });
        if (active) {
          set(result.items);
          warn("");
        }
      } catch (e) {
        if (active) {
          set([]);
          warn(String(e));
        }
      }
    }
    void load();
    const timer = setInterval(load, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [club, refresh]);
  const item = items.find((i) => i.id === key) ?? items[0];
  return createPortal(
    <div
      className="clubShell photoGallery"
      role="dialog"
      aria-label="Room memories"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") close();
      }}
    >
      <section className="clubPanel">
        <div className="clubLine">
          <h2>Memories</h2>
          <button onClick={close}>Close memories</button>
        </div>
        <small>Private to this celebration. {warning}</small>
        <nav>
          {items.map((m, i) => (
            <button
              key={m.id}
              aria-pressed={m.id === item?.id}
              onClick={() => select(m.id)}
            >
              {m.published ? "Photo" : "Review"} {items.length - i}
              {m.reports?.length ? " ⚑" : ""}
            </button>
          ))}
        </nav>
        {item ? (
          <View
            key={item.id}
            item={item}
            club={club}
            id={id}
            host={host}
            refresh={() => tick((n) => n + 1)}
          />
        ) : (
          <p>{error || "Your room’s photos will appear here."}</p>
        )}
      </section>
    </div>,
    document.body,
  );
}
export function GalleryButton({
  icon,
  club,
  id,
  host,
}: {
  icon?: React.ReactNode;
  club: string;
  id: string;
  host: boolean;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <button onClick={() => show(true)}>{icon}Memories</button>
      {open && (
        <Memories club={club} id={id} host={host} close={() => show(false)} />
      )}
    </>
  );
}
