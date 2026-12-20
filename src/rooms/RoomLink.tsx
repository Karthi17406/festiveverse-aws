import { useEffect, useId, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import type { useRooms } from "./useRooms";
export function RoomLink({
  state,
  compact = false,
}: {
  state: ReturnType<typeof useRooms>;
  compact?: boolean;
}) {
  const hint = useId();
  const room = state.room!;
  const invite = room.invitation;
  const [now, tick] = useState(Date.now);
  const [notice, say] = useState({ token: "", text: "" });
  const expires = (invite?.until ?? 0) * 1000;
  useEffect(() => {
    if (!expires) return;
    const timer = window.setTimeout(
      () => tick(Date.now()),
      Math.max(0, expires - Date.now() + 10),
    );
    return () => clearTimeout(timer);
  }, [expires]);
  const active = invite && expires > now;
  async function send(share = false) {
    const current =
      invite && expires > Date.now()
        ? invite
        : room.host === state.id
          ? await state.request("renew")
          : undefined;
    if (!current) return;
    const link =
      location.origin + location.pathname + "#invite=" + current.token;
    if (share) {
      try {
        await navigator.share({ url: link });
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError"))
          say({ token: current.token, text: link });
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      say({ token: current.token, text: "Link copied" });
    } catch {
      say({ token: current.token, text: link });
    }
  }
  return (
    <div className={compact ? "inviteLink" : "gatherCode"}>
      {(!compact || !active) && (
        <small>
          {active
            ? "Room code · expires " + new Date(expires).toLocaleTimeString()
            : "Invitation inactive"}
        </small>
      )}
      {!compact && active && <code>{invite.code}</code>}
      {(active || room.host === state.id) && (
        <button
          aria-label="Copy invitation link"
          aria-describedby={compact ? hint : undefined}
          disabled={state.busy}
          onClick={() => send()}
        >
          <Copy size={15} /> Copy link
        </button>
      )}
      {compact && (active || room.host === state.id) && (
        <>
          <button
            aria-describedby={hint}
            disabled={state.busy}
            onClick={() => send(true)}
          >
            <Share2 size={15} /> Share link
          </button>
          <span id={hint} role="tooltip">
            Friends can use this link to request access to the meeting. The host
            approves each request.
          </span>
        </>
      )}
      {active && notice.token === invite.token && (
        <p role="status">{notice.text}</p>
      )}
    </div>
  );
}
