import { keys } from "../world/player";
import { useEffect, useRef } from "react";
import type { useEntry } from "./useEntry";
import { Wonder, useWonder } from "../rooms/Wonder";

export function ProfileDialog({
  entry,
  visit,
}: {
  entry: ReturnType<typeof useEntry>;
  visit: string;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const store = useWonder(entry.rooms, false, true, visit);
  useEffect(() => {
    const el = modal.current!;
    keys.clear();
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="hud accountDialog"
      ref={modal}
      aria-label="FestiveVerse profile"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={() => entry.viewProfile(undefined)}
    >
      <div className="panel boutique">
        <button
          className="closeProfile"
          onClick={() => entry.viewProfile(undefined)}
        >
          Close profile
        </button>
        <h2>FestiveVerse</h2>
        <Wonder store={store} mail={false} profile />
      </div>
    </dialog>
  );
}
