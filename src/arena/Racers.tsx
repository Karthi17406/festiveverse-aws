import { useEffect, useRef } from "react";
import { gate, gateTime } from "../../backend/frostPhysics.mjs";
import type { Run } from "./model";

export function Racers({
  a,
  now,
  send,
  disabled,
  spectator = false,
}: {
  a: Run;
  now: () => number;
  send: (data: object) => void;
  disabled: boolean;
  spectator?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const active = a.status === "Playing" && !a.paused;
  const side = gate(a.seed, a.steps);
  function steer(lane: number) {
    if (active && !disabled && now() - a.at >= 250)
      send({ action: "move", lane });
  }
  useEffect(() => {
    if (!active) {
      if (a.paused)
        track.current?.style.setProperty(
          "--progress",
          String(Math.min(1, (a.paused - a.at) / gateTime(a.steps))),
        );
      return;
    }
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest("input,textarea,select")
      )
        return;
      if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault();
        steer(e.code === "ArrowLeft" ? -1 : 1);
      }
    }
    if (!spectator) window.addEventListener("keydown", key);
    let frame = 0;
    function animate() {
      const p = Math.max(0, (now() - a.at) / gateTime(a.steps));
      track.current?.style.setProperty("--progress", String(Math.min(1, p)));
      if (p >= 1 && !spectator && !disabled) {
        send({ action: "finish" });
        return;
      }
      if (p < 1 || !spectator) frame = requestAnimationFrame(animate);
    }
    animate();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", key);
    };
  }, [a, active, disabled, now, spectator]);
  return (
    <div ref={track} className="iceStage snowCourse">
      <div className="ridge" />
      <div className="snowRoad" />
      <div className="raceGate" style={{ left: side === 1 ? "70%" : "30%" }}>
        ❄
      </div>
      <div
        className="sled"
        style={{ left: a.lane === 1 ? "70%" : a.lane === -1 ? "30%" : "50%" }}
      >
        🛷
      </div>
      {!spectator &&
        [-1, 1].map((lane) => (
          <button
            key={lane}
            disabled={!active || disabled}
            aria-label={lane === 1 ? "Steer right" : "Steer left"}
            onClick={() => steer(lane)}
          >
            {lane === 1 ? "→" : "←"}
          </button>
        ))}
    </div>
  );
}
