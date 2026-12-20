import type { Room } from "livekit-client";
import { Booth } from "../photos/Booth";
import type { RootState } from "@react-three/fiber";
import { quietVillage } from "../world/audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Moon, Sun, Video, Play } from "lucide-react";
import type { Social } from "../rooms/Activities";
import { Floor, useLive } from "./Floor";
import { api, type Club, type Run } from "./Clubs";
import { MusicButton, Player, Upload, stamp } from "./Music";
import { InviteButton } from "./Invites";
import { Requests } from "../rooms/Rooms";
import "./aurora.css";

function usePlaylist(
  club: string,
  socket: WebSocket | undefined,
  exit: () => void,
) {
  const [data, set] = useState<Club>(),
    [error, warn] = useState(""),
    [offline, down] = useState(false);
  const last = useRef(0);
  const refresh = useCallback(async () => {
    const start = performance.now();
    try {
      const c: Club = await api("read", { club });
      if (start < last.current) return;
      last.current = start;
      c.now += (performance.now() - start) / 2;
      set(c);
      down(false);
    } catch (e) {
      if (start < last.current) return;
      if (String(e).includes("membership required")) {
        set(undefined);
        exit();
      } else down(true);
    }
  }, [club]);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (JSON.parse(e.data).playlist) void refresh();
    };
    socket?.addEventListener("message", listen);
    window.addEventListener("online", refresh);
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      clearInterval(timer);
      socket?.removeEventListener("message", listen);
      window.removeEventListener("online", refresh);
    };
  }, [socket, refresh]);
  useEffect(() => {
    const player = data?.player;
    const track = data?.tracks.find((t) => t.id === player?.key);
    if (!data || !player?.playing || !track || offline) return;
    const remaining =
      (track.duration - player.position) * 1000 + player.at - data.now;
    if (remaining > 2200) return;
    const end = window.setTimeout(refresh, Math.max(50, remaining + 25));
    return () => clearTimeout(end);
  }, [data, refresh, offline]);
  const run: Run = async (action, fields) => {
    warn("");
    try {
      await api(action, { club, ...fields });
    } catch (e) {
      warn(e instanceof Error ? e.message : "Try again");
    }
    await refresh();
  };
  return { data, run, error, offline, refresh };
}

export function Aurora({
  social,
  join,
  call,
  joining,
  notice,
  session,
  view = "expanded",
  changeView = () => {},
}: {
  social: Social;
  join?: () => void;
  call?: boolean;
  joining?: boolean;
  notice?: string;
  session?: Room;
  view?: string;
  changeView?: (v: string) => void;
}) {
  const room = social.room!,
    club = room.aurora!,
    id = social.id!;
  const live = useLive(club);
  const stage = useRef<RootState | null>(null);
  const {
    data: c,
    run,
    error,
    offline,
    refresh,
  } = usePlaylist(club, live.socket, social.exitAurora);
  const [day, toggle] = useState(false);
  const [photo, openPhoto] = useState(false);
  const [compact, fold] = useState(false);
  const [reveal, revealDJ] = useState(false);
  useEffect(() => {
    revealDJ(false);
  }, [view]);
  const hidden = view === "immersive" && !reveal;
  useEffect(quietVillage, []);
  const [emote, react] = useState<{ uid: string; icon: string }>();
  useEffect(() => {
    let timer = 0;
    const listen = (e: MessageEvent) => {
      const msg = JSON.parse(e.data);
      if (msg.emote) {
        react({ uid: msg.uid, icon: msg.emote });
        clearTimeout(timer);
        timer = window.setTimeout(() => react(undefined), 2500);
      }
    };
    live.socket?.addEventListener("message", listen);
    return () => {
      clearTimeout(timer);
      live.socket?.removeEventListener("message", listen);
    };
  }, [live.socket]);
  const host = c?.owner === id;
  const connected = !!live.socket && !offline;
  return (
    <div
      className={
        "clubShell aurora " + (day ? "day " : "") + (call ? "onCall" : "")
      }
      role="dialog"
      aria-label="Aurora Club"
    >
      {view === "immersive" && (
        <button className="restoreCall" onClick={() => changeView("expanded")}>
          Restore call
        </button>
      )}
      {c && (
        <Floor
          stage={stage}
          c={c}
          live={live}
          id={id}
          controls={{
            session,
            view,
            changeView,
            join,
            photo,
            togglePhoto: () => openPhoto(!photo),
          }}
        />
      )}
      {c && (
        <Booth
          open={photo}
          show={openPhoto}
          stage={stage}
          club={club}
          name={room.name}
          id={id}
          host={host}
          live={live}
        />
      )}
      {hidden && (
        <button
          className="restoreDJ"
          onClick={() => {
            revealDJ(true);
            fold(false);
          }}
        >
          Show DJ
        </button>
      )}
      <section
        style={hidden ? { display: "none" } : undefined}
        className={"clubPanel" + (compact ? " compact" : "")}
      >
        <div className="clubLine">
          <button
            onClick={social.exitAurora}
            aria-label="Return to celebration room"
          >
            <ArrowLeft size={16} /> Return to room
          </button>
          <span />
          <button
            onClick={() =>
              view === "immersive" ? revealDJ(false) : fold(!compact)
            }
          >
            {compact ? "Show DJ" : "Minimize"}
          </button>
          <button aria-label="Toggle club theme" onClick={() => toggle(!day)}>
            {day ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        </div>
        <h2>Aurora Club</h2>
        <small>
          {room.name} ·{" "}
          {connected
            ? live.online.length + " on the floor"
            : "Connecting to the floor…"}
        </small>
        {notice && <p role="status">{notice}</p>}
        {offline && <p role="alert">Sync interrupted. Reconnecting…</p>}
        {error && <p role="alert">{error}</p>}
        {c && (
          <>
            <div className="clubLine">
              {join && !call && (
                <button className="accent" disabled={joining} onClick={join}>
                  <Video size={15} /> {joining ? "Joining…" : "Join video call"}
                </button>
              )}
              {host && <InviteButton club={room.code} meeting={social} />}
            </div>
            <Requests state={social} />
            <div className="auroraDeck">
              <small>NOW PLAYING</small>
              {!c.player?.key && (
                <strong>
                  {c.tracks.length && (host || c.dj === id) ? (
                    <MusicButton
                      label="Play playlist"
                      icon={Play}
                      disabled={offline}
                      onClick={() =>
                        run("play", {
                          key: c.tracks[0].id,
                          position: 0,
                          rev: c.player?.rev || 0,
                          playing: true,
                        })
                      }
                    />
                  ) : c.tracks.length ? (
                    "Waiting for the host or DJ"
                  ) : (
                    "Add the first song"
                  )}
                </strong>
              )}
              {!offline && <Player c={c} id={id} run={run} />}
            </div>
            <details className="trackList">
              <summary>Shared playlist · {c.tracks.length}/10 songs</summary>
              {host ? (
                <label>
                  Playback control{" "}
                  <select
                    aria-label="Playback control"
                    value={c.dj}
                    onChange={(e) => run("dj", { target: e.target.value })}
                  >
                    {c.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id === id ? "Host only" : "Host + " + m.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>DJ · {c.members.find((m) => m.id === c.dj)?.name}</small>
              )}
              {c.tracks.length < 10 && (
                <details>
                  <summary>Upload song</summary>
                  <small>MP3, WAV or M4A · up to 32 MB</small>
                  <Upload aurora={club} done={refresh} />
                </details>
              )}
              {c.tracks.map((m) => (
                <div className="clubCard" key={m.id}>
                  {m.picture ? (
                    <img src={m.picture} alt={m.by} />
                  ) : (
                    <span className="initial">{m.by[0]}</span>
                  )}
                  <button
                    disabled={offline || (!host && c.dj !== id)}
                    onClick={() =>
                      run("play", {
                        key: m.id,
                        position: 0,
                        rev: c.player?.rev || 0,
                        playing: true,
                      })
                    }
                  >
                    ▶ {m.name}
                    <small>
                      {stamp(m.duration)} ·{" "}
                      {m.starterUrl ? "FestiveVerse mix" : "@" + m.by}
                    </small>
                  </button>
                  {(host || m.owner === id) && (
                    <button
                      aria-label={"Remove " + m.name}
                      onClick={() => run("deleteTrack", { key: m.id })}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </details>
            <details>
              <summary>Online members · {live.online.length}</summary>
              {c.members
                .filter((m) => live.online.includes(m.id))
                .map((m) => (
                  <p key={m.id}>
                    {m.name} · {m.coat}
                    {m.id === c.owner ? " · Host" : ""}
                    {m.id === c.dj ? " · DJ" : ""}
                  </p>
                ))}
            </details>
            <div className="clubLine">
              {["✨", "❤️", "👏", "🔥"].map((icon) => (
                <button
                  key={icon}
                  disabled={!connected}
                  onClick={() =>
                    live.socket?.send(
                      JSON.stringify({ type: "emote", action: icon }),
                    )
                  }
                >
                  {icon}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      {emote && (
        <output key={emote.uid + emote.icon}>
          {c?.members.find((m) => m.id === emote.uid)?.name} {emote.icon}
        </output>
      )}
    </div>
  );
}
