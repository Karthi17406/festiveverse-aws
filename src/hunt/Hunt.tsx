import {
  Star,
  Gift,
  Snowflake,
  Bell,
  CandyCane,
  Check,
  Timer,
  Trophy,
} from "lucide-react";
import { useState, useEffect } from "react";
import { daily } from "../../backend/huntSites.mjs";
import { useHunt, nearby } from "./state";
import { usePlayer } from "../world/player";
import "./hunt.css";
const icons = [Star, Gift, Snowflake, Bell, CandyCane];
export function HuntCard({ profile = false }: { profile?: boolean }) {
  const { id, data, error, refresh } = useHunt();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!id)
    return <p>Sign in to hunt for five treasures each day and keep your XP.</p>;
  if (!data) return <p>{error || "Opening your treasure journal…"}</p>;
  const n = Object.keys(data.found).length;
  const time = new Date(Math.max(0, data.reset - now - data.clockOffset))
    .toISOString()
    .slice(11, 19);
  return (
    <div
      role="group"
      aria-label="Treasure progress"
      className={"treasureJournal" + (profile ? " compactJournal" : "")}
    >
      <div className="huntSummary">
        <span className="huntTitle">
          <Trophy size={17} />{" "}
          {profile ? "Festive Treasure Hunt" : "Explorer progress"}
        </span>
        <span className="huntTotal">{data.xp} XP</span>
      </div>
      <div className="huntSummary">
        <span>
          Level {data.level} · {data.title}
        </span>
        <span className="huntNote">
          {data.next ? "Next at " + data.next + " XP" : "Max level"}
        </span>
      </div>
      {data.next && (
        <progress
          aria-label="Progress to next level"
          value={data.xp}
          max={data.next}
        />
      )}
      <div className="huntStats">
        <span>
          <em>{data.count}</em> Lifetime finds
        </span>
        <span>
          <em>+{data.eligible}</em> Arena bonus
        </span>
      </div>
      <span className="huntNote">Bonus capped at 10% of your game score</span>
      <div className="huntSummary huntDaily">
        <span>{n}/5 treasures discovered</span>
        <span className="huntClock" title="Time until next hunt">
          <Timer size={14} /> {time}
        </span>
      </div>
      {!profile && <small>New hunt at midnight UTC · 10 XP each</small>}
      <ol>
        {daily(data.day).map((site) => {
          const Icon = icons[site.id],
            found = !!data.found[site.id];
          return (
            <li
              key={site.id}
              className={found ? "found" : ""}
              title={site.name + (found ? " · Found" : " · Undiscovered")}
              aria-label={site.name + (found ? " discovered" : " undiscovered")}
            >
              <Icon size={22} />
              {!profile && (
                <span>
                  {site.name}
                  <small>{found ? "Discovered · +10 XP" : site.hint}</small>
                </span>
              )}
              {found && <Check size={14} />}
            </li>
          );
        })}
      </ol>
      {n === 5 && <b>All five found · 50 XP earned today!</b>}
      {error && <button onClick={refresh}>Retry sync</button>}
    </div>
  );
}
export function HuntPrompt() {
  const { sites, collect, busy, win, data, error } = useHunt();
  const site = usePlayer((p) =>
    !p.panel ? nearby(sites, p.x, p.z) : undefined,
  );
  useEffect(() => {
    if (!site) return;
    function press(e: KeyboardEvent) {
      if (
        e.code !== "KeyE" ||
        e.repeat ||
        document.querySelector(".clubShell,dialog[open]") ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (site) collect?.(site);
    }
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  }, [site, collect]);
  const complete = data && Object.keys(data.found).length === 5;
  return (
    <>
      {site && (
        <button
          className="prompt collectTreasure"
          disabled={busy}
          onClick={() => collect?.(site)}
        >
          <span>Press E to collect</span>
          <b>Collect</b> · {site.name}
        </button>
      )}
      {win && (
        <div
          role="status"
          className={"foundToast" + (complete ? " allFound" : "")}
        >
          {complete && (
            <>
              <Trophy /> Hunt complete · 50 XP today
              <br />
            </>
          )}
          {win.name} discovered! +10 XP
        </div>
      )}
      {error && site && (
        <div className="foundToast" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
