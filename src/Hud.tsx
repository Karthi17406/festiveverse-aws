import { levels, volume } from "./world/audio";
import { places, districts, trailRadius } from "./world/layout";
import { panel as set, interact } from "./world/player";
import { useState } from "react";
import {
  BookOpen,
  Camera,
  LayoutGrid,
  Map,
  Minus,
  Plus,
  Gift,
  Settings,
  Coins,
  MessageCircle,
  X,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { keys, jump, usePlayer } from "./world/player";
import "./hud.css";
function Compass() {
  const { x, z, heading, near } = usePlayer(),
    [scale, zoom] = useState(0.19),
    [open, set] = useState(true);
  if (!open)
    return (
      <button
        className="compass"
        aria-label="Show map"
        onClick={() => set(true)}
      >
        <Map />
      </button>
    );
  return (
    <aside className="compass">
      <svg viewBox="-75 -75 150 150">
        <g transform={`scale(${scale}) translate(${-x} ${-z})`}>
          <g stroke="#ffda9c" strokeWidth="3" fill="none">
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d="M0 0V240" transform={`rotate(${45 * i})`} />
            ))}
            <circle r="240" />
            <circle r="49" />
            <polygon
              points={Array.from({ length: 96 }, (_, i) => {
                const a = (i * Math.PI) / 48;
                return [
                  trailRadius(a) * Math.cos(a),
                  trailRadius(a) * Math.sin(a),
                ].join(",");
              }).join(" ")}
            />
          </g>
          {places.map((l, i) => (
            <g
              key={l.name}
              transform={`translate(${l.x} ${l.z}) scale(${1 / scale})`}
            >
              <title>{l.name}</title>
              <circle r="6.6" stroke="#332740" fill={l.color} />
              <text y="3" fontSize="9" textAnchor="middle" fontWeight="bold">
                {i + 1}
              </text>
            </g>
          ))}
          <circle r="3" fill="#1e6144" />
          <path d="M-4 59H4" stroke="#8a3442" />
        </g>
        <path
          transform={`rotate(${(-heading * 180) / Math.PI})`}
          d="M0 -9L6 6L0 3L-6 6Z"
          fill="#ffecad"
          stroke="#312022"
          strokeWidth="2"
        />
      </svg>
      <b>N</b>
      <b>S</b>
      <b>E</b>
      <b>W</b>
      <button aria-label="Hide map" onClick={() => set(false)}>
        <X />
      </button>
      <button
        aria-label="Zoom in"
        onClick={() => zoom(Math.min(scale * 1.5, 5))}
      >
        <Plus />
      </button>
      <button
        aria-label="Zoom out"
        onClick={() => zoom(Math.max(scale / 1.5, 0.075))}
      >
        <Minus />
      </button>
      <strong>
        {near ||
          districts.find((d) => Math.hypot(x - d.x, z - d.z) < 40)?.name ||
          (Math.hypot(x, z) < 49
            ? "Village Square"
            : Math.hypot(x, z - 65) < 20
              ? "Village Gate"
              : "Snowfields")}
      </strong>
    </aside>
  );
}
export function Hud({ exit }: { exit: () => void }) {
  const mix = levels();
  const { panel, near, fps, quality } = usePlayer();
  const [chat, toggle] = useState(false),
    [photo, hide] = useState(false);
  if (photo)
    return (
      <button
        className="restore"
        aria-label="Show controls"
        onClick={() => hide(false)}
      >
        <X />
      </button>
    );
  return (
    <div className="hud">
      <button
        className="guide"
        aria-label="Village guide"
        onClick={() => set("Village guide")}
      >
        <BookOpen />
      </button>
      <Compass />
      <button
        className="photo"
        aria-label="Photo mode"
        onClick={() => hide(true)}
      >
        <Camera />
      </button>
      <button
        className="jump"
        onClick={(e) => {
          jump();
          e.currentTarget.blur();
        }}
      >
        JUMP
      </button>
      <button
        className="menu"
        aria-label="Menu"
        onClick={() => set("FestiveVerse")}
      >
        <LayoutGrid />
      </button>
      <div className="tools">
        <button aria-label="SnowCoins" onClick={() => set("SnowCoins")}>
          <Coins />0
        </button>
        <button aria-label="Gift inventory" onClick={() => set("Gifts")}>
          <Gift />
        </button>
        <button aria-label="Settings" onClick={() => set("Settings")}>
          <Settings />
        </button>
      </div>
      {near && (
        <button
          className="interaction"
          aria-label="Interact"
          onClick={interact}
        >
          E
        </button>
      )}
      {near && !panel && (
        <button className="prompt" onClick={interact}>
          E · {near}
        </button>
      )}
      {panel && (
        <div className="panel" role="dialog" aria-label={panel}>
          <h2>{panel}</h2>
          {panel === "FestiveVerse" ? (
            <>
              <button onClick={() => set("Settings")}>Settings</button>
              <button onClick={exit}>Back to title</button>
            </>
          ) : panel === "Settings" ? (
            <>
              {(["music", "nature"] as const).map((key) => (
                <label
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 10,
                  }}
                >
                  {key === "nature" ? "Wind & water" : "Music"}
                  <input
                    aria-label={
                      key === "nature"
                        ? "Wind and water volume"
                        : "Music volume"
                    }
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={mix[key]}
                    onChange={(e) => volume(key, Number(e.target.value))}
                  />
                </label>
              ))}
              <p>Graphics · {fps || "…"} FPS</p>
              {["Low", "Medium", "High", "Ultra"].map((q, i) => (
                <button
                  key={i}
                  aria-pressed={i === quality}
                  onClick={() => usePlayer.setState({ quality: i })}
                >
                  {q}
                </button>
              ))}
            </>
          ) : panel === "Village guide" ? (
            <>
              <p>
                WASD or arrows to walk · Shift to run · Space to jump · E to
                interact. Drag to look around and scroll to zoom.
              </p>
              {places.map((l, i) => (
                <div key={i} style={{ color: l.color }}>
                  {i + 1} · {l.name}
                </div>
              ))}
            </>
          ) : (
            <p>
              {panel === "Gifts"
                ? "Your gift bag is empty."
                : panel === "SnowCoins"
                  ? "0 SnowCoins · Rewards are not available yet."
                  : panel === "Christmas Plaza"
                    ? "Follow the lanterns to seven destinations. Open the village guide for the map key."
                    : "Explore the grounds. Activities are coming in a future phase."}
            </p>
          )}
          <button onClick={() => set("")}>Resume</button>
        </div>
      )}
      <button
        className="chat"
        aria-expanded={chat}
        onClick={() => toggle(!chat)}
      >
        <MessageCircle />
        {chat ? "Unavailable until multiplayer launches" : "Chat · Offline"}
      </button>
      <div className="pad">
        {[ChevronUp, ChevronLeft, ChevronDown, ChevronRight].map((Icon, i) => {
          const code = ["KeyW", "KeyA", "KeyS", "KeyD"][i];
          return (
            <button
              key={code}
              aria-label={["Forward", "Left", "Backward", "Right"][i]}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                keys.add(code);
              }}
              onLostPointerCapture={() => keys.delete(code)}
            >
              <Icon />
            </button>
          );
        })}
      </div>
    </div>
  );
}
