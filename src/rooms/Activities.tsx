import { LiveSettings } from "../arena/Live";
import {
  Gift,
  Music2,
  Gamepad2,
  Award,
  TreePine,
  MessageCircle,
  ChevronRight,
} from "lucide-react";
import { InviteButton } from "../clubs/Invites";
import { useState, useEffect } from "react";
import type { useRooms } from "./useRooms";
import { panel } from "../world/player";
import "./activities.css";
export type Party = {
  frost?: import("../arena/model").Frost;
  chat: {
    id?: string;
    sender?: string;
    at?: number;
    coat?: import("../world/outfit").Coat;
    name: string;
    text: string;
  }[];
  wishes: { name: string; text: string }[];
  gifts: {
    id: string;
    opened: boolean;
    item: string;
    to: string;
    from: string;
  }[];
  lights: string[];
  round?: {
    scores: Record<string, number>;
    targets: Record<string, number>;
    end: number;
  };
  players: Record<
    string,
    { coins: number; badges: string[]; day?: number; best: number }
  >;
};
export type Social = ReturnType<typeof useRooms>;
const destinations = [
  ["WonderGift", Gift],
  ["Aurora Club", Music2],
  ["Frost Arena", Gamepad2],
  ["Frost Rewards", Award],
  ["Christmas Experiences", TreePine],
  ["Room chat", MessageCircle],
] as const;
export function Activities({
  social: s,
  title,
}: {
  social: Social;
  title: string;
}) {
  const [text, write] = useState(""),
    [friend, choose] = useState(""),
    [notice, tell] = useState("");
  const [now, time] = useState(Date.now);
  const { room, id, busy } = s;
  const party = room?.party,
    game = party?.round;
  useEffect(() => {
    if (title !== "Snowflake Sprint") return;
    const t = setInterval(() => time(Date.now()), 200);
    return () => clearInterval(t);
  }, [title]);
  if (!room || !id)
    return (
      <p>
        Join or create a private room in the celebration lobby to play with
        friends.
      </p>
    );
  const me = party?.players[id],
    friends = room.members.filter((m) => m.id !== id);
  const seconds = game ? Math.max(0, Math.ceil((game.end - now) / 1000)) : 0;
  async function act(kind: string, fields: object = {}, success = "") {
    try {
      await s.act(kind, fields);
      tell(success);
      write("");
    } catch (e) {
      tell(e instanceof Error ? e.message : "Please retry");
    }
  }
  function compose(kind: string, label: string) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act(kind, { text });
        }}
      >
        <input
          aria-label={label}
          placeholder={label}
          value={text}
          onChange={(e) => write(e.target.value)}
          required
          maxLength={140}
        />
        <button>Send</button>
      </form>
    );
  }
  const chat = title === "Room chat";
  return (
    <div className="activities">
      <small>
        {room.name} · {s.status} · {me?.coins ?? 10} SnowCoins
      </small>
      <InviteButton club={room.code} meeting={s} />
      <fieldset disabled={busy}>
        {title === "WonderGift" || title === "Gifts" ? (
          <>
            <h3>Wrap a surprise</h3>
            {friends.length ? (
              <>
                <select
                  aria-label="Recipient"
                  value={friend || friends[0].id}
                  onChange={(e) => choose(e.target.value)}
                >
                  {friends.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {["Teddy bear", "Music box", "Snow globe"].map((item, i) => (
                  <button
                    key={item}
                    onClick={() =>
                      act(
                        "gift",
                        { item, to: friend || friends[0].id },
                        "Gift delivered!",
                      )
                    }
                  >
                    {["🧸", "🎶", "❄️"][i]} Send {item}
                  </button>
                ))}
              </>
            ) : (
              <p>Invite a friend to send a gift.</p>
            )}
            <h3>Under your tree</h3>
            {!party?.gifts.some((g) => g.to === id) && <p>No gifts yet.</p>}
            {party?.gifts
              .filter((g) => g.to === id)
              .reverse()
              .map((g) =>
                g.opened ? (
                  <p key={g.id}>
                    {g.item} · from {g.from}
                  </p>
                ) : (
                  <button
                    key={g.id}
                    onClick={() =>
                      act("open", { gift: g.id }, "Unwrapped! +3 SnowCoins")
                    }
                  >
                    Open gift from {g.from}
                  </button>
                ),
              )}
          </>
        ) : title === "Aurora Club" ? (
          <>
            {room.aurora && import.meta.env.VITE_BACKEND !== "aws" && (
              <button
                className="auroraEntry"
                onClick={() => {
                  panel("");
                  s.enterAurora();
                }}
              >
                Enter Aurora Club
              </button>
            )}
            <p>
              Choose a 30-second dance. Resume to see your moves. Use the music
              control for bells.
            </p>
            {["Twirl", "Bounce", "Sway", "Stop"].map((item) => (
              <button
                key={item}
                onClick={() =>
                  act(
                    "dance",
                    { item },
                    item === "Stop" ? "Dance ended" : "Your dance is live!",
                  )
                }
              >
                {item}
              </button>
            ))}
            {room.members
              .filter((m) => m.dancingUntil > Date.now())
              .map((m) => (
                <p key={m.id}>
                  {m.name} · {m.dance}
                </p>
              ))}
          </>
        ) : title === "Snowflake Sprint" ? (
          <>
            <p>
              Snowflake Sprint · Hit the glowing tile. Every five hits earns a
              coin.
            </p>
            <LiveSettings s={s} />
            {seconds && game ? (
              <>
                <strong>{seconds}s left</strong>
                <div className="frost-grid">
                  {Array.from({ length: 9 }, (_, tile) => {
                    const active = tile === (game.targets[id] ?? 4);
                    return (
                      <button
                        key={tile}
                        disabled={!active}
                        aria-label={active ? "Catch snowflake" : "Ice"}
                        onClick={() =>
                          act("hit", { tile, score: game.scores[id] || 0 })
                        }
                      >
                        {active ? "❄" : "·"}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <button onClick={() => act("start")}>
                Start 20-second round
              </button>
            )}
            {game &&
              [...room.members]
                .sort(
                  (a, b) => (game.scores[b.id] || 0) - (game.scores[a.id] || 0),
                )
                .map((m) => (
                  <p key={m.id}>
                    {m.name} · {game.scores[m.id] || 0} hits
                  </p>
                ))}
            <small>Personal best · {me?.best || 0}</small>
            <button onClick={() => panel("Frost Arena")}>
              Back to Free play
            </button>
          </>
        ) : title === "SnowCoins" || title === "Frost Rewards" ? (
          <>
            <p>Collect badges with SnowCoins earned in this room.</p>
            <button
              disabled={me?.day === Math.floor(Date.now() / 86400000)}
              onClick={() => act("daily", {}, "Daily bonus collected")}
            >
              Daily bonus · +10
            </button>
            {["Snow Star", "Ice Crown", "Golden Bell"].map((item) => (
              <button
                key={item}
                disabled={me?.badges.includes(item)}
                onClick={() => act("redeem", { item }, "Badge unlocked!")}
              >
                {item} · {me?.badges.includes(item) ? "Owned" : "10 coins"}
              </button>
            ))}
            {room.members.map((m) => (
              <p key={m.id}>
                {m.name} ·{" "}
                {party?.players[m.id]?.badges.join(" · ") || "No badges yet"}
              </p>
            ))}
          </>
        ) : (
          <>
            {!chat && (
              <>
                <h3>Our Christmas tree</h3>
                <div className="ornaments">
                  {party?.lights.join(" ") || "🎄"}
                </div>
                <div className="decorations">
                  {["⭐", "🎀", "🔔", "❄️"].map((item) => (
                    <button key={item} onClick={() => act("light", { item })}>
                      {item}
                    </button>
                  ))}
                </div>
                <h3>Wishing Tree</h3>
              </>
            )}
            {compose(
              chat ? "chat" : "wish",
              chat ? "Message the room" : "Make a wish",
            )}
            {(chat ? party?.chat.slice().reverse() : party?.wishes)?.map(
              (m, i) => (
                <p key={i}>
                  <b>{m.name}</b> · {m.text}
                </p>
              ),
            )}
          </>
        )}
      </fieldset>
      <p role="status">{notice}</p>
      <button onClick={() => panel("Activities")}>All activities</button>
    </div>
  );
}
export function Directory() {
  return (
    <nav className="villageNav" aria-label="Activity directory">
      {destinations.map(([name, Icon]) => (
        <button key={name} onClick={() => panel(name)}>
          <Icon aria-hidden />
          {name}
          <ChevronRight aria-hidden />
        </button>
      ))}
    </nav>
  );
}
