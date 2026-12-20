import { SnowButton } from "./world/Snowballs";
import { HuntCard, HuntPrompt } from "./hunt/Hunt";
import { Gem } from "lucide-react";
import { GiftExchange } from "./rooms/GiftExchange";
import { Arena } from "./arena/Arena";
import { useInvites } from "./clubs/Invites";
import { openClubs } from "./clubs/Clubs";
import { Wonder, useWonder } from "./rooms/Wonder";
import { Activities, Directory, type Social } from "./rooms/Activities";
import { levels, volume } from "./world/audio";
import { places, districts, trailRadius } from "./world/layout";
import { panel as set, interact } from "./world/player";
import { useState, useEffect } from "react";
import {
  Users,
  Music2,
  Gamepad2,
  UserRound,
  Gift,
  DoorOpen,
  LogOut,
  BookOpen,
  Camera,
  LayoutGrid,
  Map,
  Minus,
  Plus,
  Mail,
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
export function Hud({
  exit,
  lobby,
  social,
  profile,
  guest,
}: {
  social: Social;
  profile: import("./auth/service").Profile | null;
  guest: boolean;
  exit: () => void;
  lobby: () => void;
}) {
  const invitations = useInvites((s) => s.items.filter((i) => !i.seen).length);
  const mix = levels();
  const { panel, near, fps, quality } = usePlayer();
  const wonderVisible =
    panel === "WonderGift" || panel === "Gifts" || panel === "My profile";
  const store = useWonder(
    social,
    guest,
    wonderVisible,
    panel === "My profile" ? social.id : undefined,
  );
  const [photo, hide] = useState(false);
  const [giftTarget, selectGift] = useState("");
  useEffect(() => selectGift(""), [panel, social.room?.code]);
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
      <HuntPrompt />
      {!panel && !guest && social.room && <SnowButton social={social} />}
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
          <Coins />
          {social.room
            ? (social.room.party?.players[social.id!]?.coins ?? 10)
            : 0}
        </button>
        <button
          aria-label="Festive Treasure Hunt"
          title="Festive Treasure Hunt"
          onClick={() => set("Festive Treasure Hunt")}
        >
          <Gem />
        </button>
        {!guest && profile?.username && (
          <button
            className="profileButton"
            aria-label="Open my profile"
            title={profile.name}
            onClick={() => set("My profile")}
          >
            {profile.picture ? (
              <img className="accountFace" src={profile.picture} alt="" />
            ) : (
              profile.name.slice(0, 1).toUpperCase()
            )}
            <span>Profile</span>
          </button>
        )}
        <button aria-label="Gift messages" onClick={() => set("Gifts")}>
          <Mail />
          {invitations + store.unread + (store.data?.social?.unread || 0) ||
            null}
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
      {!panel && store.unread > 0 && (
        <button className="giftNotice" onClick={() => set("Gifts")}>
          {store.unread} unread ·{" "}
          {store.data?.inbox.some((g) => !g.read && g.parcel)
            ? "Gift arrived"
            : "Christmas mail"}
        </button>
      )}
      {panel === "Frost Arena" && social.room && !guest ? (
        <Arena key={social.room.code} s={social} />
      ) : (
        panel && (
          <div
            className={wonderVisible ? "panel boutique" : "panel"}
            role="dialog"
            aria-label={panel}
          >
            {!wonderVisible && <h2>{panel}</h2>}
            {wonderVisible ? (
              <>
                {social.room &&
                  !social.room.waiting &&
                  panel === "WonderGift" && (
                    <GiftExchange
                      s={social}
                      target={giftTarget}
                      select={selectGift}
                    />
                  )}
                <Wonder
                  onClose={() => set("")}
                  key={panel + store.id + store.code}
                  store={store}
                  profile={panel === "My profile"}
                  mail={panel === "Gifts"}
                />
              </>
            ) : panel === "Festive Treasure Hunt" ? (
              <HuntCard />
            ) : panel === "FestiveVerse" ? (
              <nav className="villageNav" aria-label="Village menu">
                <button onClick={() => set("Festive Treasure Hunt")}>
                  <Gem />
                  Festive Treasure Hunt
                  <ChevronRight />
                </button>
                {store.id && import.meta.env.VITE_BACKEND !== "aws" && (
                  <button onClick={() => openClubs()}>
                    <Users aria-hidden />
                    My Clubs
                    <ChevronRight aria-hidden />
                  </button>
                )}
                {social.room?.aurora &&
                  import.meta.env.VITE_BACKEND !== "aws" && (
                    <button
                      className="auroraEntry"
                      onClick={() => {
                        set("");
                        social.enterAurora();
                      }}
                    >
                      <Music2 aria-hidden /> Enter Aurora Club{" "}
                      <ChevronRight aria-hidden />
                    </button>
                  )}
                {social.room && (
                  <button onClick={() => set("Activities")}>
                    <Gamepad2 aria-hidden />
                    Activities
                    <ChevronRight aria-hidden />
                  </button>
                )}
                {store.id && (
                  <button onClick={() => set("My profile")}>
                    <UserRound aria-hidden />
                    My profile
                    <ChevronRight aria-hidden />
                  </button>
                )}
                <button onClick={() => set("Settings")}>
                  <Settings aria-hidden />
                  Settings
                  <ChevronRight aria-hidden />
                </button>
                {store.id && (
                  <button onClick={() => set("WonderGift")}>
                    <Gift aria-hidden />
                    My wishlist
                    <ChevronRight aria-hidden />
                  </button>
                )}
                <button onClick={lobby}>
                  <DoorOpen aria-hidden />
                  {guest ? "Leave guest mode" : "Celebration lobby"}
                  <ChevronRight aria-hidden />
                </button>
                <button onClick={exit}>
                  <LogOut aria-hidden />
                  Back to title
                  <ChevronRight aria-hidden />
                </button>
              </nav>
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
            ) : panel === "Activities" ? (
              <Directory />
            ) : social.room ? (
              <Activities key={panel} title={panel} social={social} />
            ) : (
              <p>
                {guest
                  ? "Guest exploration · Sign in for activities."
                  : "Create or join a room in the celebration lobby to play with friends."}
              </p>
            )}
            {!wonderVisible && (
              <button className="resumeGame" onClick={() => set("")}>
                Resume
              </button>
            )}
          </div>
        )
      )}
      <button
        className="chat"
        aria-expanded={panel === "Room chat"}
        onClick={() => set(panel === "Room chat" ? "" : "Room chat")}
      >
        <MessageCircle />
        {social.room ? "Chat · " + social.status : "Chat · Offline"}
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
