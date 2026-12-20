import { GalleryButton } from "../photos/Memories";
import { InviteButton } from "../clubs/Invites";
import { useState, useEffect } from "react";
import { Gift, KeyRound, Copy } from "lucide-react";
import { post, enabled, type useRooms } from "./useRooms";
function invitation(text: string) {
  const value =
    text
      .trim()
      .split(/#invite=/i)
      .pop() || "";
  return value.replace(/[\s-]/g, "").toUpperCase();
}
export function Requests({ state: s }: { state: ReturnType<typeof useRooms> }) {
  if (!s.room?.pending?.length) return null;
  return (
    <section className="requests" aria-live="polite">
      {s.room.pending.map((p) => (
        <div key={p.id}>
          <strong>{p.name}</strong> · {p.coat} wants to join
          <div className="invite-tools">
            <button
              aria-label={"Admit " + p.name}
              onClick={() => s.request("admit", p.id)}
            >
              Admit
            </button>
            <button
              aria-label={"Reject " + p.name}
              onClick={() => s.request("reject", p.id)}
            >
              Reject
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
export function Rooms({
  state,
}: {
  state: ReturnType<typeof useRooms> & { viewProfile?: (id: string) => void };
}) {
  const { room, request, status, error, busy } = state;
  const [memberships, list] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => {
    if (room || !state.id || import.meta.env.VITE_BACKEND === "aws") return;
    let active = true;
    list([]);
    post("memberships", {})
      .then((rows) => {
        if (active && Array.isArray(rows)) list(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [state.id, !!room]);
  const [name, setName] = useState("Christmas gathering"),
    [code, setCode] = useState(() =>
      /^#invite=/i.test(location.hash) ? invitation(location.hash) : "",
    ),
    [notice, setNotice] = useState("");
  const valid = /^(?:[A-F0-9]{24}|[A-F0-9]{48})$/.test(code);
  useEffect(() => {
    const update = () => {
      if (/^#invite=/i.test(location.hash)) setCode(invitation(location.hash));
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <fieldset disabled={busy}>
      {room?.waiting ? (
        <>
          <h3>{room.name}</h3>
          <p>Hosted by {room.hostName}</p>
          <p>
            {room.asked
              ? "Waiting for host approval…"
              : "Test your devices before requesting entry."}
          </p>
          <button onClick={() => request("cancel")}>Cancel</button>
        </>
      ) : room ? (
        <>
          <h3>{room.name}</h3>
          {room.aurora && import.meta.env.VITE_BACKEND !== "aws" && (
            <button className="auroraEntry" onClick={state.enterAurora}>
              Enter Aurora Club
            </button>
          )}
          {room.aurora &&
            state.id &&
            import.meta.env.VITE_BACKEND !== "aws" && (
              <GalleryButton
                club={room.aurora}
                id={state.id}
                host={room.host === state.id}
              />
            )}
          <InviteButton club={room.code} room />
          <Requests state={state} />
          {room.host === state.id && (
            <div className="invite-tools">
              <button onClick={() => request(room.locked ? "unlock" : "lock")}>
                {room.locked ? "Unlock room" : "Lock room"}
              </button>
              <button onClick={() => request("muteAll")}>Mute all</button>
            </div>
          )}
          <p>
            {status} · {room.members.length}/6
          </p>
          {room.members.map((m) => (
            <p key={m.id}>
              {m.hand ? "✋ " : ""}
              {state.viewProfile ? (
                <button
                  className="memberProfile"
                  onClick={() => state.viewProfile?.(m.id)}
                >
                  {m.name}
                </button>
              ) : (
                m.name
              )}
              {m.id === room.host ? " · Host" : ""} ·{" "}
              {status === "Connected" && m.online ? "Online" : "Away"}
              {room.host === state.id && m.id !== state.id && (
                <button
                  aria-label={"Remove " + m.name}
                  onClick={() => request("remove", m.id)}
                >
                  Remove
                </button>
              )}
            </p>
          ))}
          {room.invitation && room.invitation.until > Date.now() / 1000 ? (
            <>
              <small>
                Room code · expires{" "}
                {new Date(room.invitation.until * 1000).toLocaleTimeString()}
              </small>
              <code>{room.invitation.code}</code>
              <button
                onClick={async () => {
                  const link =
                    location.origin +
                    location.pathname +
                    "#invite=" +
                    room.invitation!.token;
                  try {
                    await navigator.clipboard.writeText(link);
                    setNotice("Invitation copied");
                  } catch {
                    setNotice(link);
                  }
                }}
              >
                <Copy />
                Copy invitation link
              </button>
              <p role="status">{notice}</p>
            </>
          ) : (
            <small>Invitation inactive</small>
          )}
          {room.host === state.id && (
            <div className="invite-tools">
              {room.invitation && (
                <button
                  onClick={() => {
                    setNotice("");
                    request("revoke");
                  }}
                >
                  Revoke invite
                </button>
              )}
              <button
                onClick={() => {
                  setNotice("");
                  request("renew");
                }}
              >
                New invitation
              </button>
            </div>
          )}
          <button onClick={() => request("leave")}>Leave room</button>
        </>
      ) : (
        <>
          {memberships.map((m) => (
            <button key={m.code} onClick={() => request("resume", m.code)}>
              Return to {m.name}
            </button>
          ))}
          <p>
            {enabled
              ? "Invite up to five friends"
              : "Private rooms · Awaiting AWS setup"}
          </p>
          {enabled && (
            <label>
              Room name
              <input
                value={name}
                maxLength={48}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <button
            className="visit"
            disabled={!enabled || !name.trim()}
            onClick={() => request("create", name)}
          >
            <Gift />
            Create Private Room
          </button>
          {enabled && (
            <label>
              Invitation code or link
              <input
                value={code}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!code && !valid}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text/plain");
                  if (!text) return;
                  e.preventDefault();
                  setCode(invitation(text));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (valid) void request("join", code);
                  }
                }}
                onChange={(e) => setCode(invitation(e.target.value))}
              />
            </label>
          )}
          {enabled && code && !valid && (
            <small role="alert">
              Paste the complete invitation link or the 24-character room code.
              Your entry has {code.length} characters.
            </small>
          )}
          <button
            className="visit"
            disabled={!enabled || !valid}
            onClick={() => request("join", code)}
          >
            <KeyRound />
            Join Private Room
          </button>
        </>
      )}
      {busy && <p role="status">Please wait…</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
