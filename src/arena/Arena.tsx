import { LiveSettings } from "./Live";
import { useEffect, useRef, useState } from "react";
import {
  Moon,
  Trophy,
  Play,
  Snowflake,
  Sun,
  Volume2,
  VolumeX,
  X,
  Camera,
  RotateCw,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { panel, usePlayer } from "../world/player";
import { coats } from "../world/outfit";
import type { Social } from "../rooms/Activities";
import { availableGames, games, type Game } from "./model";
import { Setup, Standings } from "./Challenge";
import { Stage } from "./Stage";
import { points, gateTime } from "../../backend/frostPhysics.mjs";
import "@fontsource/fredoka/latin-700.css";
import "./arena.css";

function Board({ s, game }: { s: Social; game: Game }) {
  const room = s.room!,
    rows = room.party?.frost?.[game];
  const list = room.members
    .map((m) => {
      const row = rows?.[m.id],
        run =
          row?.run ||
          (room.party?.frost?.event?.game === game
            ? room.party.frost.event.runs[m.id]
            : undefined);
      return {
        ...m,
        run,
        best: row?.best || 0,
        score: (run?.status === "Playing" ? run?.score : row?.best) || 0,
      };
    })
    .sort((a, b) => b.score - a.score);
  return (
    <div className="iceRanks">
      <b>Room leaderboard</b>
      {list.map((m) => {
        const rank = list.findIndex((x) => x.score === m.score) + 1;
        return (
          <div key={m.id}>
            <span>{rank === 1 && m.run ? "👑" : rank}</span>
            <i style={{ background: coats[m.coat] }}>{m.name[0]}</i>
            <span>
              {m.name}
              {s.id === m.id ? " · You" : ""}
              <small>
                {m.run?.paused ? "Paused" : m.run?.status || "Not Played"}
                {m.online ? "" : " · Offline"}
              </small>
            </span>
            <strong>
              {m.score}
              <small>Best {m.best}</small>
            </strong>
          </div>
        );
      })}
    </div>
  );
}
function Mirror({ id }: { id: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current!;
    function sync() {
      const source =
        document.querySelector<HTMLVideoElement>(
          `[data-player="${CSS.escape(id)}"] video`,
        )?.srcObject || null;
      if (el.srcObject !== source) el.srcObject = source;
      el.hidden = !source;
    }
    sync();
    const timer = setInterval(sync, 350);
    return () => {
      clearInterval(timer);
      el.srcObject = null;
    };
  }, [id]);
  return <video muted autoPlay playsInline ref={video} />;
}
function useClock() {
  const [time, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return time;
}
export function FrostDoor({ s, enter }: { s: Social; enter: () => void }) {
  const t = s.room?.party?.frost?.event;
  const open = usePlayer((p) => p.panel === "Frost Arena");
  const [hidden, hide] = useState("");
  useEffect(() => {
    if (!t || t.done) return;
    const deadline = Math.min(
      t.until,
      ...(t.game === "racers"
        ? Object.values(t.runs)
            .filter((a) => a.status === "Playing")
            .map((a) => a.at + gateTime(a.steps) + 350)
        : []),
    );
    const timer = setTimeout(
      () =>
        void s.act("frost", { action: "tick", event: t.id }).catch(() => {}),
      Math.max(300, deadline - Date.now() - (s.room?.clockOffset || 0) + 150),
    );
    return () => clearTimeout(timer);
  }, [t, s.busy]);
  const key =
    t?.id + String(t?.round) + (t?.done ? "end" : t?.start ? "live" : "invite");
  if (open || !t || hidden === key) return null;
  return (
    <div className="iceInvite">
      <button
        onClick={() => {
          enter();
          panel("Frost Arena");
        }}
      >
        ❄ {games[t.game].name} · {t.challenge}{" "}
        {t.amount ? t.amount + " Snow Coins" : ""} ·{" "}
        {t.done ? "Results" : t.start ? "Play round" : "Tournament invite"}
      </button>
      <button aria-label="Dismiss invitation" onClick={() => hide(key)}>
        ×
      </button>
    </div>
  );
}
export function Arena({ s }: { s: Social }) {
  const room = s.room!,
    id = s.id!,
    f = room.party?.frost,
    t = f?.event,
    host = room.host === id;
  const [selected, select] = useState<Game>(),
    [official, officialMode] = useState(!!t),
    [day, theme] = useState(false),
    [silent, mute] = useState(false),
    [mirror, preview] = useState(false),
    [expanded, expand] = useState(false);
  const container = useRef<HTMLElement>(null);
  const [setup, configure] = useState<Game>(),
    [choice, choose] = useState(""),
    [error, warn] = useState("");
  const now = () => Date.now() + (room.clockOffset || 0);
  const time = useClock() + (room.clockOffset || 0),
    audio = useRef<AudioContext | null>(null);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  useEffect(() => {
    if (t) {
      configure(undefined);
      choose("");
      if (!selected || setup) officialMode(true);
    }
  }, [t?.id, t?.round]);
  const ev = official ? t : undefined;
  const game = ev?.game || selected || "tower";
  const row = f?.[game]?.[id];
  const run = ev ? ev.runs[id] : selected ? row?.run : undefined;
  useEffect(() => {
    container.current?.scrollTo(0, 0);
  }, [selected, ev?.id, ev?.start, ev?.done]);
  useEffect(() => {
    if (game === "darts" && run && !ev?.done && !expanded) {
      const panel = container.current;
      const terms = panel?.querySelector(".challengeBox");
      const lane = panel?.querySelector(".dartLane");
      if (!panel || !lane) return;
      // Show the timer and agreed terms when the board and controls fit below them.
      if (
        terms &&
        lane.getBoundingClientRect().bottom -
          terms.getBoundingClientRect().top +
          56 <=
          panel.clientHeight
      )
        terms.scrollIntoView({ block: "start" });
      else lane.scrollIntoView({ block: "center" });
    }
  }, [game, run?.id, mirror, expanded, ev?.done]);
  const activeRun = run?.status === "Playing" ? run.id : undefined;
  useEffect(() => {
    if (!activeRun || ev) return;
    s.live("surface", { session: activeRun, hidden: false, game });
    return () => s.live("surface", { session: activeRun, hidden: true, game });
  }, [activeRun, s.status, ev?.id]);
  const seconds = ev ? Math.ceil((ev.until - time) / 1000) : 0;
  const countdown = ev?.start ? Math.ceil((ev.start - time) / 1000) : 0;
  const ready = room.members.filter((m) => ev?.votes[m.id]);
  async function send(data: object) {
    if (s.busy) return;
    warn("");
    try {
      if (!silent && window.AudioContext) {
        audio.current ??= new AudioContext();
        void audio.current.resume();
      }
      await s.act("frost", { game, event: ev?.id, round: ev?.round, ...data });
    } catch (e) {
      warn((e as Error).message);
    }
  }
  function action(data: object) {
    void send({ run: run?.id, step: run?.steps, ...data });
  }
  useEffect(() => {
    const ctx = audio.current;
    if (!ctx || silent || !run?.steps || now() - run.at > 900) return;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      start = ctx.currentTime + (game === "darts" ? 0.32 : 0);
    osc.frequency.value = run.perfect
      ? 1050
      : run.status === "Completed" && game === "tower"
        ? 145
        : 550;
    gain.gain.setValueAtTime(0.08, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.26);
  }, [run?.steps, run?.id]);
  function play(g: Game) {
    select(g);
    officialMode(false);
    void send({ game: g, action: "play", event: null });
  }
  const high = (g: Game) =>
    Math.max(0, ...room.members.map((m) => f?.[g]?.[m.id]?.best || 0));
  return (
    <section
      className={"iceArena" + (day ? " iceDay" : "")}
      ref={container}
      role="dialog"
      aria-label="Frost Arena"
    >
      <div className="iceHead">
        <div>
          <small>
            {room.name} · {room.members.length} players
          </small>
          <strong>
            <Snowflake aria-hidden /> Frost Arena
          </strong>
        </div>
        <button aria-label="Arena theme" onClick={() => theme(!day)}>
          {day ? <Moon /> : <Sun />}
        </button>
        <button
          aria-label={silent ? "Enable game sound" : "Mute game sound"}
          onClick={() => mute(!silent)}
        >
          {silent ? <VolumeX /> : <Volume2 />}
        </button>
        <button aria-label="Exit arena" onClick={() => panel("")}>
          <X />
        </button>
      </div>
      <div className="iceTabs">
        <button
          onClick={() => {
            select(undefined);
            officialMode(false);
          }}
        >
          Free play
        </button>
        {t && (
          <button onClick={() => officialMode(true)}>
            Tournament {t.done ? "results" : t.start ? "" : "invite"}
          </button>
        )}
      </div>
      <LiveSettings s={s} />
      {error && <p role="alert">{error}</p>}
      {setup && (
        <Setup
          game={setup}
          close={() => configure(undefined)}
          send={send}
          error={error}
        />
      )}
      {ev && (
        <div className="iceBox challengeBox">
          <small>
            {ev.round > 1 ? "TIE-BREAKER" : "ROUND"} {ev.round} ·{" "}
            {ev.done
              ? "FINAL RESULTS"
              : ev.start
                ? Math.max(0, seconds) + "s left"
                : "90s per attempt · 3s countdown"}
          </small>
          <h3>
            {games[game].name} · {ev.challenge}
          </h3>
          {ev.amount > 0 && (
            <p>
              <b>{ev.amount} virtual Snow Coins</b> · No deductions or cash
              value.
            </p>
          )}
          {!ev.start && !ev.done && (
            <>
              <p>
                {ready.length} ready · {ready.map((m) => m.name).join(", ")}
              </p>
              {(!ev.eligible || ev.eligible.includes(id)) && (
                <>
                  {ev.challenge === "Truth or Dare" && (
                    <>
                      <p>Choose a prompt type. You can skip any prompt.</p>
                      {["Truth", "Dare"].map((x) => (
                        <button
                          key={x}
                          aria-pressed={choice === x}
                          onClick={() => choose(x)}
                        >
                          {x}
                        </button>
                      ))}
                    </>
                  )}
                  <button
                    className="icePrimary"
                    disabled={ev.challenge === "Truth or Dare" && !choice}
                    onClick={() => send({ action: "vote", yes: true, choice })}
                  >
                    Agree & ready
                  </button>
                  <button onClick={() => send({ action: "vote", yes: false })}>
                    Decline
                  </button>
                </>
              )}
              {host && (
                <button
                  disabled={ready.length < 2}
                  onClick={() => send({ action: "launch" })}
                >
                  Start countdown
                </button>
              )}
            </>
          )}
          {ev.done && (
            <>
              {!ev.winners ? (
                <p>Invitation expired</p>
              ) : ev.winners.length > 1 ? (
                <p>
                  Joint leaders ·{" "}
                  {room.members
                    .filter((m) => ev.winners?.includes(m.id))
                    .map((m) => m.name)
                    .join(" & ")}{" "}
                  {host && (
                    <button onClick={() => send({ action: "tiebreak" })}>
                      Tie-breaker round
                    </button>
                  )}
                </p>
              ) : (
                <div className="iceConfetti" aria-hidden>
                  {Array.from({ length: 30 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        left: i * 3.3 + "%",
                        animationDelay: (i % 7) * 0.15 + "s",
                      }}
                    />
                  ))}
                </div>
              )}
              {host && availableGames.includes(game) && (
                <>
                  <button
                    onClick={() =>
                      send({
                        action: "invite",
                        game,
                        challenge: ev.challenge,
                        amount: ev.amount,
                      })
                    }
                  >
                    Play Again
                  </button>
                  <button onClick={() => configure(game)}>New Challenge</button>
                </>
              )}
              <button
                onClick={() => {
                  select(undefined);
                  officialMode(false);
                }}
              >
                Return to Frost Arena
              </button>
            </>
          )}
        </div>
      )}
      {!selected && !ev ? (
        <>
          {host && (!t || t.done) && (
            <p className="challengeIntro">
              <Trophy aria-hidden />{" "}
              <span>
                <b>Challenge Mode</b> · Invite your room to play for Snow Coins
                or choose Truth or Dare.
              </span>
            </p>
          )}
          <div className="iceCards">
            {[...availableGames, "racers" as const].map((g) => (
              <article key={g}>
                <div className={"iceArt " + g}>
                  {g === "racers" ? (
                    <span aria-hidden style={{ fontSize: 60 }}>
                      🛷
                    </span>
                  ) : g === "tower" ? (
                    Array.from({ length: 5 }, (_, i) => (
                      <i
                        key={i}
                        style={{
                          bottom: 12 + i * 12 + "px",
                          background: `hsl(${177 + i * 24} 80% 72%)`,
                        }}
                      />
                    ))
                  ) : (
                    <i />
                  )}
                </div>
                <strong>{games[g].name}</strong>
                <p>{games[g].description}</p>
                <small>
                  Best {f?.[g]?.[id]?.best || 0} · Room high {high(g)} ·{" "}
                  {room.members.length} players
                </small>
                <div className="gameActions">
                  <button
                    className="icePrimary"
                    aria-label={"Play " + games[g].name}
                    onClick={() => play(g)}
                  >
                    <Play aria-hidden />
                    Practice
                  </button>
                  {host && g !== "racers" && (!t || t.done) && (
                    <button
                      aria-label={"Invite to " + games[g].name}
                      onClick={() => {
                        warn("");
                        configure(g);
                      }}
                    >
                      <Trophy aria-hidden />
                      Challenge
                    </button>
                  )}
                  {f?.[g]?.[id]?.run?.status === "Playing" && (
                    <button onClick={() => select(g)}>Continue</button>
                  )}
                </div>
                <details>
                  <summary>Room leaderboard</summary>
                  <Board s={s} game={g} />
                </details>
              </article>
            ))}
            <article>
              <div className="iceArt sprintArt" aria-hidden>
                <div>
                  {Array.from({ length: 9 }, (_, i) => (
                    <span key={i}>{i === 4 && <Snowflake size={23} />}</span>
                  ))}
                </div>
              </div>
              <strong>Snowflake Sprint</strong>
              <p>
                Tap glowing snowflakes for 20 seconds. Every five hits earns a
                Snow Coin.
              </p>
              <small>
                Best {room.party?.players[id]?.best ?? 0} · Room high{" "}
                {Math.max(
                  0,
                  ...room.members.map(
                    (m) => room.party?.players[m.id]?.best ?? 0,
                  ),
                )}{" "}
                · {room.members.length} players
              </small>
              <div className="gameActions">
                <button
                  className="icePrimary"
                  aria-label="Play Snowflake Sprint"
                  onClick={() => panel("Snowflake Sprint")}
                >
                  <Play aria-hidden /> Play
                </button>
              </div>
              <details>
                <summary>Room leaderboard</summary>
                {[...room.members]
                  .sort(
                    (a, b) =>
                      (room.party?.players[b.id]?.best ?? 0) -
                      (room.party?.players[a.id]?.best ?? 0),
                  )
                  .map((m) => (
                    <p key={m.id}>
                      {m.name} · {room.party?.players[m.id]?.best ?? 0} hits
                    </p>
                  ))}
              </details>
            </article>
          </div>
        </>
      ) : (
        <div className="iceGame">
          {run && !ev?.done && (
            <div>
              {game !== "darts" && (
                <b>
                  {games[game].name} · Score {run.original ?? run.score}
                  {game === "racers" ? " m" : ""} · Best {row?.best || 0}
                </b>
              )}
              <p>
                {game === "tower"
                  ? "Tap or press Space to drop"
                  : game === "racers"
                    ? "Use ← or → to reach the snowflake before it passes."
                    : `${5 - run.steps} arrows left · Tap or press Space at centre height`}
              </p>
              <div
                className={
                  game === "darts"
                    ? "icePlay dartLane" + (expanded ? " expanded" : "")
                    : "icePlay"
                }
              >
                {game === "darts" && (
                  <>
                    <div className="dartPortrait" aria-hidden>
                      {room.members.find((m) => m.id === id)?.name[0]}
                    </div>
                    <div className="dartScore">Score: {run.score}</div>
                    {!ev && (
                      <button
                        className={
                          run.status === "Completed"
                            ? "dartReset finished"
                            : "dartReset"
                        }
                        aria-label="Restart"
                        onClick={() => play(game)}
                      >
                        <RotateCw />
                      </button>
                    )}
                    <button
                      className="dartExpand"
                      aria-label={expanded ? "Shrink game" : "Expand game"}
                      onClick={() => expand(!expanded)}
                    >
                      {expanded ? <Minimize2 /> : <Maximize2 />}
                    </button>
                    <div className="dartBadge" aria-hidden>
                      <svg viewBox="0 0 100 100">
                        <ellipse
                          cx="41"
                          cy="56"
                          rx="31"
                          ry="36"
                          fill="#fff6df"
                          stroke="#222a37"
                          strokeWidth="3"
                        />
                        {[24, 13, 3].map((r) => (
                          <ellipse
                            key={r}
                            cx="41"
                            cy="56"
                            rx={r}
                            ry={r * 1.15}
                            fill="none"
                            stroke="#ee3e31"
                            strokeWidth="6"
                          />
                        ))}
                        <path
                          d="M41 56L73 25"
                          stroke="#854e1e"
                          strokeWidth="6"
                        />
                        <path
                          d="M46 48L65 29L64 20L75 7L79 21L91 17L85 28L96 34L81 44L73 38L52 55Z"
                          fill="#ffc400"
                        />
                      </svg>
                    </div>
                  </>
                )}
                <Stage
                  key={run.id}
                  game={game}
                  now={now}
                  a={run}
                  send={action}
                  disabled={s.busy || countdown > 0 || !!(ev && seconds <= 0)}
                />
                {mirror && <Mirror id={id} />}
                {countdown > 0 ? (
                  <strong>{countdown}</strong>
                ) : run.paused ? (
                  <strong>Paused</strong>
                ) : run.status === "Completed" ? (
                  game !== "darts" || ev ? (
                    <strong>Round over · {run.score}</strong>
                  ) : null
                ) : (
                  run.steps > 0 && (
                    <span className="iceFlash" key={run.steps}>
                      {game === "racers"
                        ? "+25 m"
                        : game === "tower"
                          ? run.perfect
                            ? "Perfect!"
                            : " +1"
                          : "+" + points(...run.hits.at(-1)!)}
                    </span>
                  )
                )}
              </div>
              {run.original !== undefined && (
                <p className="scoreParts">
                  Original {run.original}
                  {game === "racers" ? " m" : ""} · Treasure bonus +{run.bonus}{" "}
                  · Final {run.score} pts · Best {row?.best ?? 0} · Room rank #
                  {1 +
                    room.members.filter((m) =>
                      ev
                        ? (ev.runs[m.id]?.score ?? -1) > run.score
                        : (f?.[game]?.[m.id]?.best ?? 0) > (row?.best ?? 0),
                    ).length}
                </p>
              )}
              <button
                aria-label="Show existing call camera"
                aria-pressed={mirror}
                onClick={() => preview(!mirror)}
              >
                <Camera />
              </button>
              {!ev && game !== "darts" && (
                <button onClick={() => play(game)}>Restart</button>
              )}
              {!ev && run.status === "Playing" && (
                <button
                  onClick={() =>
                    action({ action: run.paused ? "resume" : "pause" })
                  }
                >
                  {run.paused ? "Resume" : "Pause"}
                </button>
              )}
              {run.status === "Playing" && countdown <= 0 && (
                <button onClick={() => action({ action: "finish" })}>
                  Finish attempt
                </button>
              )}
            </div>
          )}
          {ev ? (
            <Standings key={ev.id} s={s} t={ev} send={send} />
          ) : (
            <Board s={s} game={game} />
          )}
        </div>
      )}
    </section>
  );
}
