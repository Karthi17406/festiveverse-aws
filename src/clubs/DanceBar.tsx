import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Video,
  Mic,
  Maximize2,
  Play,
  Users,
  PersonStanding,
  Square,
  Settings2,
} from "lucide-react";
import { RoomEvent, type Room } from "livekit-client";
import { danceStyles } from "../photos/rig";
import { trackDance } from "../photos/motion";
import type { Live } from "./Floor";
export type Controls = {
  session?: Room;
  photo: boolean;
  togglePhoto: () => void;
  view: string;
  changeView: (v: string) => void;
  join?: () => void;
};
export function DanceBar({
  controls,
  live,
  id,
  move,
}: {
  controls: Controls;
  live: Live;
  id: string;
  move: React.MutableRefObject<string>;
}) {
  const { session, view, changeView, join } = controls;
  const [mode, setMode] = useState("Stop"),
    [style, select] = useState(danceStyles[0]),
    [status, report] = useState("Initializing"),
    [fallback, allow] = useState(false),
    [face, permit] = useState(false),
    [menu, settings] = useState(false),
    [debug, debugging] = useState(false),
    [error, warn] = useState("");
  const [, refresh] = useState(0);
  const overlay = useRef<HTMLCanvasElement>(null);
  const me = session?.localParticipant;
  const liveMode = mode === "Live Motion";
  useEffect(() => {
    if (!session) return;
    const render = () => refresh((n) => n + 1);
    session
      .on(RoomEvent.LocalTrackPublished, render)
      .on(RoomEvent.LocalTrackUnpublished, render)
      .on(RoomEvent.TrackMuted, render)
      .on(RoomEvent.TrackUnmuted, render);
    return () => {
      session
        .off(RoomEvent.LocalTrackPublished, render)
        .off(RoomEvent.LocalTrackUnpublished, render)
        .off(RoomEvent.TrackMuted, render)
        .off(RoomEvent.TrackUnmuted, render);
    };
  }, [session]);
  const enabled = !!me?.isCameraEnabled;
  useEffect(() => {
    live.face.current = face && enabled && liveMode;
    if (!live.face.current) live.crop.current = undefined;
    if (!enabled || !liveMode) permit(false);
  }, [face, enabled, liveMode]);
  useEffect(() => {
    if (!liveMode || !enabled) {
      report("Camera disabled");
      return;
    }
    const controller = new AbortController();
    report("Initializing");
    void trackDance(id, live, report, controller.signal, overlay.current).catch(
      () => {
        if (!controller.signal.aborted) report("Tracking unavailable");
      },
    );
    return () => controller.abort();
  }, [liveMode, enabled, id]);
  useEffect(() => {
    live.fallback.current = fallback;
  }, [fallback]);
  const automatic =
    liveMode && fallback && !status.startsWith("Tracking active");
  useEffect(() => {
    move.current =
      automatic || mode === "Auto Dance" || mode === "Group Dance"
        ? style
        : mode === "Sit"
          ? "Sit"
          : "Idle";
  }, [automatic, mode, style]);
  useEffect(() => {
    if (mode !== "Group Dance" || live.socket?.readyState !== 1) return;
    const ws = live.socket;
    function sync(e: MessageEvent) {
      const { group } = JSON.parse(e.data);
      if (danceStyles.includes(group)) select(group);
    }
    ws.addEventListener("message", sync);
    ws.send(JSON.stringify({ type: "group", action: style }));
    return () => ws.removeEventListener("message", sync);
  }, [mode, live.socket]);
  async function toggle(camera: boolean) {
    warn("");
    if (!me) {
      join?.();
      return;
    }
    try {
      if (camera) await me.setCameraEnabled(!me.isCameraEnabled);
      else await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
    } catch {
      warn("Device unavailable. Check permissions.");
    }
  }
  return (
    <>
      <div className="danceStatus" role="status">
        {error || (liveMode ? status : mode === "Stop" ? "" : mode)}
        {automatic ? " · Auto Dance fallback" : ""}
        {liveMode && !enabled ? " · Enable call camera to share motion" : ""}
      </div>
      <canvas
        ref={overlay}
        width={320}
        height={200}
        hidden={!debug || !liveMode}
        className="debugRig"
      />
      <button
        aria-label="Live Motion"
        title="Track my call camera and share joint rotations in this club"
        aria-pressed={liveMode}
        onClick={() => setMode("Live Motion")}
      >
        <PersonStanding />
        Live Motion
      </button>
      <button
        aria-pressed={mode === "Auto Dance"}
        onClick={() => setMode("Auto Dance")}
      >
        <Play />
        Auto Dance
      </button>
      <button aria-expanded={menu} onClick={() => settings(!menu)}>
        <Settings2 />
        Dance Styles
      </button>
      <button
        aria-pressed={mode === "Group Dance"}
        disabled={live.socket?.readyState !== 1}
        onClick={() => setMode("Group Dance")}
      >
        <Users />
        Group Dance
      </button>
      <button
        onClick={() => {
          setMode("Stop");
          settings(false);
        }}
      >
        <Square />
        Stop
      </button>
      <button
        aria-label="Dance camera"
        title={me ? "Camera" : "Join call muted first"}
        aria-pressed={enabled}
        disabled={!me && !join}
        onClick={() => toggle(true)}
      >
        <Video />
      </button>
      <button
        aria-label="Dance microphone"
        title={me ? "Microphone" : "Join call muted first"}
        aria-pressed={!!me?.isMicrophoneEnabled}
        disabled={!me && !join}
        onClick={() => toggle(false)}
      >
        <Mic />
      </button>
      <button
        aria-label="Photo Mode"
        title="Take photo"
        aria-pressed={controls.photo}
        onClick={controls.togglePhoto}
      >
        <Camera />
      </button>
      <button
        aria-label="Immersive dance view"
        title="Immersive view"
        disabled={!session}
        onClick={() =>
          changeView(view === "immersive" ? "expanded" : "immersive")
        }
      >
        <Maximize2 />
      </button>
      {menu && (
        <div className="stylesMenu">
          <strong>Preview on your avatar</strong>
          {danceStyles.map((name) => (
            <button
              key={name}
              aria-pressed={style === name}
              onClick={() => {
                select(name);
                if (mode === "Group Dance")
                  live.socket?.send(
                    JSON.stringify({ type: "group", action: name }),
                  );
                else setMode("Auto Dance");
              }}
            >
              {name}
            </button>
          ))}
          <button onClick={() => setMode("Sit")}>Sit</button>
          <small>
            Live Motion processes video locally and shares rotations with this
            club.
          </small>
          <label>
            <input
              type="checkbox"
              checked={fallback}
              onChange={(e) => allow(e.target.checked)}
            />{" "}
            Auto Dance when tracking is lost
          </label>
          <label>
            <input
              type="checkbox"
              disabled={!enabled || !liveMode}
              checked={face}
              onChange={(e) => permit(e.target.checked)}
            />{" "}
            Show my cropped live face to dancers
          </label>
          {import.meta.env.DEV && (
            <label>
              <input
                type="checkbox"
                checked={debug}
                onChange={(e) => debugging(e.target.checked)}
              />{" "}
              Skeleton overlay
            </label>
          )}
        </div>
      )}
    </>
  );
}
