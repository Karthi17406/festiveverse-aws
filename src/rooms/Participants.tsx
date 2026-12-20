import { LiveList } from "../arena/Live";
import { ROOM_CAPACITY } from "../../backend/capacity.mjs";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Users, Lock, Unlock, MicOff } from "lucide-react";
import type { Participant } from "livekit-client";
import type { Social } from "./Activities";
import { InviteButton } from "../clubs/Invites";
import { RoomAccess } from "../clubs/RoomAccess";
import { GalleryButton } from "../photos/Memories";
import { RoomLink } from "./RoomLink";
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
  const closeButton = useRef<HTMLButtonElement>(null);
  const local = import.meta.env.VITE_BACKEND !== "aws";
  useEffect(() => {
    const trigger = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement)
        trigger.focus({ preventScroll: true });
    };
  }, []);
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
        <span>
          {people.length}/{ROOM_CAPACITY}
        </span>
        <button aria-label="Close panel" ref={closeButton} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="peopleScroll">
        <div className="peopleActions">
          {host && local && <InviteButton club={room.code} meeting={s} />}
        </div>
        <RoomLink state={s} />
        <Requests state={s} />
        <LiveList s={s} close={close} />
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
