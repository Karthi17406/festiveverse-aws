import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Copy, X, Users, Lock, Unlock, MicOff } from "lucide-react";
import type { Participant } from "livekit-client";
import type { Social } from "./Activities";
import { InviteButton } from "../clubs/Invites";
import { RoomAccess } from "../clubs/RoomAccess";
import { GalleryButton } from "../photos/Memories";
import { Requests } from "./Rooms";
import "./participants.css";

export function Participants({
  social: s,
  people,
  close,
  children,
}: {
  social: Social;
  people: Participant[];
  close: () => void;
  children: ReactNode;
}) {
  const room = s.room!,
    host = room.host === s.id;
  const online = new Set(people.map((p) => p.identity));
  const [notice, say] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);
  const invite = room.invitation;
  const active = invite && invite.until > Date.now() / 1000;
  const local = import.meta.env.VITE_BACKEND !== "aws";
  useEffect(() => {
    const trigger = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    say("");
  }, [invite?.token]);
  async function copyLink() {
    if (!invite) return;
    const link =
      location.origin + location.pathname + "#invite=" + invite.token;
    try {
      await navigator.clipboard.writeText(link);
      say("Link copied");
    } catch {
      say(link);
    }
  }
  return createPortal(
    <aside
      className="clubShell meetingPeople"
      role="dialog"
      aria-label="Participants"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") close();
      }}
    >
      <div className="peopleHeader">
        <Users size={19} />
        <h2>Participants</h2>
        <span>{people.length}/6</span>
        <button aria-label="Close panel" ref={closeButton} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="peopleScroll">
        <div className="peopleActions">
          {host && local && <InviteButton club={room.code} room />}
          {active && (
            <button aria-label="Copy invitation link" onClick={copyLink}>
              <Copy size={16} /> Copy link
            </button>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {active ? (
          <details>
            <summary>Room code &amp; link details</summary>
            <code>{invite.code}</code>
            <small>
              Expires at {new Date(invite.until * 1000).toLocaleTimeString()}
            </small>
            {host && (
              <div className="peopleActions">
                <button disabled={s.busy} onClick={() => s.request("renew")}>
                  New invitation
                </button>
                <button disabled={s.busy} onClick={() => s.request("revoke")}>
                  Revoke invite
                </button>
              </div>
            )}
          </details>
        ) : host ? (
          <button disabled={s.busy} onClick={() => s.request("renew")}>
            New invitation
          </button>
        ) : (
          <small>Invitation inactive</small>
        )}
        <Requests state={s} />
        <h3>In this call · {people.length}</h3>
        {[true, false].map((inCall) => {
          const members = room.members.filter(
            (m) => online.has(m.id) === inCall,
          );
          return (
            members.length > 0 && (
              <div key={String(inCall)}>
                {!inCall && <h3>Other room members</h3>}
                {members.map((m) => (
                  <div key={m.id} className="peopleRow">
                    <span aria-hidden="true">
                      {m.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <strong>
                        {m.name}
                        {m.id === s.id ? " (you)" : ""} {m.hand ? "✋" : ""}
                      </strong>
                      {m.id === room.host && <small>Host</small>}
                    </div>
                    {host && m.id !== s.id && (
                      <button
                        className="removeMember"
                        aria-label={"Remove " + m.name}
                        disabled={s.busy}
                        onClick={() => s.request("remove", m.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )
          );
        })}
        {host && (
          <div className="peopleActions">
            <button
              disabled={s.busy}
              onClick={() => s.request(room.locked ? "unlock" : "lock")}
            >
              {room.locked ? <Unlock size={15} /> : <Lock size={15} />}
              {room.locked ? "Unlock room" : "Lock room"}
            </button>
            <button disabled={s.busy} onClick={() => s.request("muteAll")}>
              <MicOff size={15} />
              Mute all
            </button>
          </div>
        )}
        {s.error && <p role="alert">{s.error}</p>}
        {local && (
          <details>
            <summary>More room options</summary>
            {!s.aurora && (
              <RoomAccess
                source={room.code}
                people={people
                  .filter((p) => !p.isLocal)
                  .map((p) => ({ id: p.identity, name: p.name || p.identity }))}
              />
            )}
            {room.aurora && s.id && (
              <GalleryButton club={room.aurora} id={s.id} host={host} />
            )}
          </details>
        )}
        {children}
      </div>
    </aside>,
    document.body,
  );
}
