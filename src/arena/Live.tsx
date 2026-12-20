import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  Maximize,
  Minus,
  PictureInPicture2,
  Radio,
  X,
} from "lucide-react";
import { post, type Room } from "../rooms/useRooms";
import type { Social } from "../rooms/Activities";
import { coats } from "../world/outfit";
import { games, type Stream, type Run } from "./model";
import { Stage } from "./Stage";
import { gateTime, points } from "../../backend/frostPhysics.mjs";
import "./live.css";

const title = (l: Stream) =>
  l.game === "sprint" ? "Snowflake Sprint" : games[l.game].name;
const clock = (r: Room) => Date.now() + (r.clockOffset || 0);
function active(r: Room) {
  return (r.live ?? []).filter((x) => !x.end || x.end > clock(r));
}
function watch(stream: Stream) {
  window.dispatchEvent(new CustomEvent("watch-arena", { detail: stream }));
}
type Profile = { username: string; picture?: string };
function Player({
  room,
  l,
  notice = false,
  others = 0,
}: {
  room: Room;
  l: Stream;
  notice?: boolean;
  others?: number;
}) {
  const m = room.members.find((x) => x.id === l.player);
  const [person, set] = useState<Profile>();
  useEffect(() => {
    let current = true;
    void post("arenaProfile", { code: room.code, target: l.player })
      .then((p) => {
        if (current) set(p);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [l.player, room.code]);
  const name = person?.username || m?.name || "Player";
  return (
    <div className="watchName">
      {person?.picture ? (
        <img referrerPolicy="no-referrer" alt="" src={person.picture} />
      ) : (
        <i style={{ background: m ? coats[m.coat] : "#183c58" }}>{name[0]}</i>
      )}
      <div>
        <b>{name}</b>
        {others > 0 && " + " + others + " more"}
        {notice ? " started playing " : " · "}
        {title(l)}
        {notice ? "!" : ""}
      </div>
    </div>
  );
}
function Badge({ l }: { l: Stream }) {
  return (
    <div className="watchMeta">
      <span>● LIVE</span>
      <Eye size={14} />
      {l.viewers} watching
    </div>
  );
}

export function LiveList({ s, close }: { s: Social; close: () => void }) {
  const room = s.room!;
  const all = active(room);
  return (
    <div className="watchUI watchList">
      <b>Live Activity · {all.length}</b>
      {!all.length && <p>No games live right now.</p>}
      {all.map((l) => (
        <div className="watchRow" key={l.session}>
          <Player room={room} l={l} />
          <Badge l={l} />
          <div className="watchBar">
            Score {l.score}
            {l.player !== s.id ? (
              <button
                onClick={() => {
                  watch(l);
                  close();
                }}
              >
                Watch Live
              </button>
            ) : (
              <span>Your game</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LiveSettings({ s }: { s: Social }) {
  const r = s.room!;
  const mine = active(r).find((l) => l.player === s.id);
  return (
    <div className="watchUI watchSettings">
      <label>
        <input
          type="checkbox"
          checked={!r.privateGame}
          onChange={(e) =>
            s.live("privacy", { privateGame: !e.target.checked })
          }
        />{" "}
        Room members can watch {mine && " · " + mine.viewers + " watching"}
      </label>
      {!r.privateGame && (
        <label>
          <input
            type="checkbox"
            checked={!!r.muted}
            onChange={(e) => s.live("mute", { muted: e.target.checked })}
          />{" "}
          Mute reactions
        </label>
      )}
    </div>
  );
}

function ReadOnly({
  l,
  r,
  run,
  now,
}: {
  l: Stream;
  r: Room;
  run?: Run;
  now: number;
}) {
  if (l.game === "sprint") {
    const tile = r.party?.round?.targets[l.player] ?? 4;
    return (
      <>
        <div className="watchTiles">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i}>{tile === i ? "❄" : ""}</span>
          ))}
        </div>
        <p>
          {Math.ceil((l.end! - now) / 1000)}s left · {l.score} hits
        </p>
      </>
    );
  }
  if (!run?.blocks) return <p>Synchronizing game…</p>;
  const duration = Math.max(
    0,
    (run.paused || now) - l.started - (run.pauseMs ?? 0),
  );
  const gateMs = gateTime(run.steps);
  return (
    <>
      <div className="watchSurface" inert>
        <Stage
          game={l.game}
          a={run}
          spectator
          disabled
          now={() => clock(r)}
          send={() => {}}
        />
      </div>
      {run.paused ? (
        <p>Paused</p>
      ) : now < l.started ? (
        <p>Starts in {Math.ceil((l.started - now) / 1000)}s</p>
      ) : null}
      <p>
        {l.game === "racers" ? (
          <>
            {run.score} m · Gate speed {(25000 / gateMs).toFixed(1)} m/s ·{" "}
            {(duration / 1000).toFixed(1)}s survived · {gateMs / 1000}s per gate
          </>
        ) : l.game === "tower" ? (
          <>Tower height · {run.score} blocks</>
        ) : (
          <>
            {run.hits.filter(([x, y]) => points(x, y) > 0).length} hits ·{" "}
            {run.steps}/5 arrows
          </>
        )}
      </p>
    </>
  );
}
function Viewer({
  s,
  l,
  close,
  list,
  now,
}: {
  s: Social;
  l: Stream;
  close: () => void;
  list: () => void;
  now: number;
}) {
  const r = s.room!;
  const [size, resize] = useState<"pip" | "full" | "mini">("pip");
  const live = active(r).find((a) => a.session === l.session);
  const sprint = l.game === "sprint",
    f = r.party?.frost;
  const round = r.party?.round;
  const rows = l.game === "sprint" ? undefined : f?.[l.game];
  const run = l.official ? f?.event?.runs[l.player] : rows?.[l.player]?.run;
  const complete = sprint
    ? round?.end === l.end && now >= l.end!
    : run?.id === l.session && run.status === "Completed";
  const score = sprint ? (round?.scores[l.player] ?? 0) : (run?.score ?? 0);
  const best = (id: string) =>
    sprint
      ? (round?.scores[id] ?? 0)
      : l.official
        ? (f?.event?.runs[id]?.score ?? -1)
        : (rows?.[id]?.best ?? 0);
  const rank = 1 + r.members.filter((m) => best(m.id) > best(l.player)).length;
  useEffect(() => {
    if (s.status !== "Connected" || !live) return;
    s.live("watch", { player: l.player, game: l.game, session: l.session });
    return () => s.live("close", { session: l.session });
  }, [l.session, s.status, !!live]);
  return (
    <section
      className={"watchUI watchWindow " + size}
      aria-label="Spectator mode"
    >
      <div className="watchBar">
        <button aria-label="Live Activity" title="Switch player" onClick={list}>
          <Radio size={17} />
        </button>
        <span>
          {live
            ? "LIVE · " + live.score
            : complete
              ? "Game over · " + score
              : "Stream ended"}
        </span>
        {size !== "full" && (
          <button aria-label="Full screen" onClick={() => resize("full")}>
            <Maximize size={16} />
          </button>
        )}
        {size !== "pip" && (
          <button aria-label="Picture in picture" onClick={() => resize("pip")}>
            <PictureInPicture2 size={17} />
          </button>
        )}
        {size !== "mini" && (
          <button
            aria-label="Minimize spectator"
            onClick={() => resize("mini")}
          >
            <Minus size={17} />
          </button>
        )}
        <button aria-label="Close spectator" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <Player l={l} room={r} />
      {size !== "mini" &&
        (live ? (
          <>
            <Badge l={live} />
            {s.status !== "Connected" || r.watching !== l.session ? (
              <p>Connecting…</p>
            ) : (
              <>
                <ReadOnly l={live} r={r} run={run} now={now} />
                <div className="watchReactions">
                  {["👏", "🔥", "❤️", "🎉"].map((item, i) => (
                    <button
                      key={item}
                      aria-label={
                        ["Clap", "Amazing", "Support", "Celebrate"][i]
                      }
                      onClick={() =>
                        s.live("react", { session: l.session, item })
                      }
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {complete ? (
              <div className="watchResult">
                <h3>{run?.reason || "Game over"}</h3>
                {sprint ? (
                  <p>
                    {score} hits · {Math.floor(score / 5)} Snow Coins
                  </p>
                ) : (
                  <>
                    <p>
                      Original {run?.original ?? score}
                      {l.game === "racers" ? " m" : ""} · Treasure bonus +
                      {run?.bonus ?? 0}
                    </p>
                    <b>Final {score} pts</b>
                  </>
                )}
                <p>
                  {l.official ? "Competition" : sprint ? "Round" : "Room best"}{" "}
                  rank #{rank}
                </p>
              </div>
            ) : (
              <p>This player is no longer sharing.</p>
            )}
            <div className="watchBar">
              <button onClick={close}>Return</button>
              <button onClick={list}>Watch another</button>
            </div>
          </>
        ))}
    </section>
  );
}

export function LiveHub({ s }: { s: Social }) {
  const r = s.room!;
  const [selected, select] = useState<Stream>();
  const [open, show] = useState(false);
  const [cheer, react] = useState("");
  const [tick, setTick] = useState(Date.now);
  const seen = useRef(new Set<string>());
  const [alerts, set] = useState<Stream[]>([]);
  const now = Math.max(tick, Date.now()) + (r.clockOffset ?? 0);
  const all = active(r);
  const timed = all.some((l) => l.end);
  const watching =
    !!selected && all.some((l) => l.session === selected.session);
  const dismiss = (session: string) =>
    set((prev) => prev.filter((l) => l.session !== session));
  useEffect(() => {
    let timer = 0;
    function start(e: Event) {
      const l = (e as CustomEvent<Stream>).detail;
      setTick(Date.now());
      select(l);
      show(false);
      dismiss(l.session);
    }
    function receive(e: Event) {
      const { cheer } = (e as CustomEvent).detail;
      clearTimeout(timer);
      react(cheer);
      timer = window.setTimeout(() => react(""), 1400);
    }
    window.addEventListener("watch-arena", start);
    window.addEventListener("arena-cheer", receive);
    return () => {
      window.removeEventListener("watch-arena", start);
      window.removeEventListener("arena-cheer", receive);
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    const fresh: Stream[] = [];
    for (const l of active(r)) {
      if (l.player === s.id || seen.current.has(l.session)) continue;
      seen.current.add(l.session);
      if (clock(r) - l.started < 10000) fresh.push(l);
    }
    if (
      fresh.length ||
      alerts.some((l) => !active(r).some((x) => x.session === l.session))
    )
      set((prev) =>
        [...fresh, ...prev].filter((l) =>
          active(r).some((x) => x.session === l.session),
        ),
      );
    if (seen.current.size > 100)
      seen.current = new Set([...seen.current].slice(-50));
  }, [r.live, s.id]);
  useEffect(() => {
    if (!watching && !alerts.length && !timed) return;
    const timer = setInterval(
      () => {
        setTick(Date.now());
        set((prev) =>
          prev.some((l) => clock(r) - l.started >= 10000)
            ? prev.filter((l) => clock(r) - l.started < 10000)
            : prev,
        );
      },
      watching ? 200 : 500,
    );
    return () => clearInterval(timer);
  }, [watching, alerts.length, timed, r.clockOffset]);
  const notices = alerts.filter((l) =>
    all.some((a) => a.session === l.session),
  );
  const notice = notices[0];
  const group = notice?.official
    ? notices.filter((l) => l.official && l.started === notice.started)
    : [];
  return createPortal(
    <>
      {!selected && (all.length > 0 || open) && (
        <div className="watchUI watchDock">
          <button aria-label="Live Activity" onClick={() => show(!open)}>
            <Radio size={16} /> Live · {all.length}
          </button>
        </div>
      )}
      {open ? (
        <aside className="watchUI watchDrawer">
          <button aria-label="Close Live Activity" onClick={() => show(false)}>
            <X size={16} />
          </button>
          <LiveList s={s} close={() => show(false)} />
        </aside>
      ) : (
        <div className="watchUI watchToasts" aria-live="polite">
          {notice && (
            <div key={notice.session} className="watchNotice">
              <div className="watchBar">
                <span>● LIVE</span>
                <time>
                  {new Date(notice.started).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                <button
                  aria-label="Dismiss"
                  onClick={() =>
                    group.length > 1
                      ? set((prev) => prev.filter((x) => !group.includes(x)))
                      : dismiss(notice.session)
                  }
                >
                  <X size={16} />
                </button>
              </div>
              <Player l={notice} room={r} notice others={group.length - 1} />
              <button
                onClick={() => (group.length > 1 ? show(true) : watch(notice))}
              >
                Watch Live
              </button>
              {notices.length > Math.max(1, group.length) && (
                <button onClick={() => show(true)}>More games</button>
              )}
            </div>
          )}
        </div>
      )}
      {selected && (
        <Viewer
          key={selected.session}
          s={s}
          l={selected}
          close={() => select(undefined)}
          list={() => show(true)}
          now={now}
        />
      )}
      {cheer && !r.muted && <div className="watchCheer">{cheer}</div>}
    </>,
    document.body,
  );
}
