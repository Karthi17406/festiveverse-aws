import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { identityToken } from "../auth/service";
import { thumbnail } from "../auth/thumbnail";
import { api, type Club, type Run } from "./Clubs";
export type Track = {
  starterUrl?: string;
  id: string;
  name: string;
  by: string;
  owner: string;
  picture?: string;
  duration: number;
  artist: string;
  art: string;
  type: string;
  at: number;
  reactions?: Record<string, string>;
};
type State = {
  key: string;
  position: number;
  playing: boolean;
  at: number;
  rev: number;
  repeat: boolean;
  shuffle: boolean;
  by: string;
};
export type AudioState = {
  tracks: Track[];
  queue?: string[];
  dj?: string;
  player?: State;
  watch?: State;
  wall?: Track[];
};
export function useFile(key?: string, club?: string) {
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const reconnect = () => retry((n) => n + 1);
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, []);
  const [src, set] = useState("");
  useEffect(() => {
    set("");
    if (!key) return;
    const controller = new AbortController();
    let url = "",
      timer = 0;
    void (async () => {
      const { url: path } = await api("ticket", { key, club });
      const res = await fetch(path, {
        method: "POST",
        headers: { Authorization: await identityToken() },
        signal: controller.signal,
      });
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob);
        set(url);
      }
    })().catch(() => {
      if (!controller.signal.aborted) {
        set("error");
        timer = window.setTimeout(() => retry((n) => n + 1), 5000);
      }
    });
    return () => {
      clearTimeout(timer);
      controller.abort();
      URL.revokeObjectURL(url);
    };
  }, [key, club, attempt]);
  return src;
}
export function Upload({
  room,
  aurora,
  done,
  replace,
  snapshot,
}: {
  room?: string;
  aurora?: string;
  done: () => void;
  replace?: string;
  snapshot?: File;
}) {
  const [status, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          d = new FormData(form),
          f = snapshot || (d.get("file") as File);
        wait(true);
        try {
          if (
            aurora &&
            ![
              "audio/mpeg",
              "audio/wav",
              "audio/x-wav",
              "audio/mp4",
              "audio/x-m4a",
              "audio/mp3",
            ].includes(f.type)
          )
            throw Error("Choose MP3, WAV or M4A audio");
          if (!f.size || f.size > 33554432)
            throw Error("Choose a file up to 32 MB");
          let duration = 0;
          if (!f.type.startsWith("image/")) {
            const el = document.createElement("video");
            el.preload = "metadata";
            const url = URL.createObjectURL(f);
            try {
              await new Promise<void>((ok, no) => {
                el.onloadedmetadata = () => ok();
                el.onerror = () => no(Error("Unsupported media"));
                el.src = url;
              });
              if (el.duration === Infinity)
                await new Promise<void>((ok, no) => {
                  const timer = setTimeout(
                    () => no(Error("Video duration unavailable")),
                    5000,
                  );
                  el.onseeked = () => {
                    clearTimeout(timer);
                    ok();
                  };
                  el.currentTime = 1e8;
                });
              duration = el.duration;
            } finally {
              URL.revokeObjectURL(url);
            }
          }
          const art = d.get("art") as File;
          const meta = {
            name: d.get("name") || f.name,
            type:
              (
                {
                  "audio/x-m4a": "audio/mp4",
                  "audio/x-wav": "audio/wav",
                  "audio/mp3": "audio/mpeg",
                } as Record<string, string>
              )[f.type] || f.type,
            artist: d.get("artist"),
            duration,
            club: room,
            aurora,
            replace,
            art: art?.size ? await thumbnail(art) : "",
            rights: d.has("rights"),
          };
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/local/upload");
          xhr.timeout = 120000;
          xhr.responseType = "json";
          xhr.setRequestHeader("Authorization", await identityToken());
          await new Promise<void>((ok, no) => {
            xhr.upload.onprogress = (e) =>
              set(Math.round((100 * e.loaded) / e.total) + "%");
            xhr.ontimeout = () =>
              no(Error("Upload timed out. Check your connection."));
            xhr.onerror = () => no(Error("Upload interrupted"));
            xhr.onload = () =>
              xhr.status === 200
                ? ok()
                : no(Error(xhr.response?.error || "Upload failed"));
            xhr.send(new Blob([JSON.stringify(meta) + "\n", f]));
          });
          set("Uploaded");
          form.reset();
          done();
        } catch (e) {
          set(String(e));
        } finally {
          wait(false);
        }
      }}
    >
      {!snapshot && (
        <input
          type="file"
          required
          name="file"
          accept={
            room
              ? "image/png,image/jpeg,image/webp,video/mp4,video/webm"
              : "audio/mpeg,audio/wav,audio/mp4,.m4a"
          }
        />
      )}
      <input
        name="name"
        maxLength={120}
        placeholder={room ? "Caption" : "Song title"}
      />
      {!room && (
        <>
          <input name="artist" maxLength={64} placeholder="Artist" />
          {!aurora && (
            <label>
              Artwork
              <input type="file" accept="image/*" name="art" />
            </label>
          )}
          <label>
            <input required type="checkbox" name="rights" /> I own or have
            permission to upload this music
          </label>
        </>
      )}
      <button disabled={busy}>
        {replace ? "Replace" : aurora ? "Upload song" : "Upload"}
      </button>
      <span role="status">{status}</span>
    </form>
  );
}
type Props = { c: Club; run: Run; id: string };
export const stamp = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
export function MusicButton({
  label,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  onClick: () => void;
}) {
  const primary = Icon === Play || Icon === Pause;
  return (
    <button
      type="button"
      className={primary ? "musicControl accent" : "musicControl"}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon
        size={primary ? 21 : 18}
        fill={Icon === Volume2 || Icon === VolumeX ? "none" : "currentColor"}
        aria-hidden="true"
      />
    </button>
  );
}
export function Player({
  c,
  run,
  id,
  video = false,
}: { video?: boolean } & Props) {
  const p = video ? c.watch : c.player,
    m = (video ? c.wall : c.tracks)?.find((m) => m.id === p?.key),
    privateSrc = useFile(m?.starterUrl ? undefined : p?.key, c.id),
    src = m?.starterUrl || privateSrc,
    ref = useRef<HTMLVideoElement>(null);
  const [scrub, preview] = useState<number>();
  const dragging = useRef(false);
  const [pos, seek] = useState(0),
    [blocked, ask] = useState(false);

  const linked = c.id.startsWith("aurora:");
  const control =
    !c.temporary &&
    (video || !c.dj || c.dj === id || (linked && c.owner === id));
  const [muted, mute] = useState(false);
  const [volume, level] = useState(1);
  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume, src]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !m || !p || !src || src === "error") return;
    const received = performance.now();
    function sync() {
      if (!el || !p || !m) return;
      const target = Math.min(
        m.duration,
        p.position +
          (p.playing
            ? Math.max(0, c.now + performance.now() - received - p.at) / 1000
            : 0),
      );
      if (Math.abs(el.currentTime - target) > (p.playing ? 0.45 : 0.05))
        el.currentTime = target;
      if (!p.playing) el.pause();
      else if (el.paused && !el.ended)
        void el.play().then(
          () => ask(false),
          () => ask(true),
        );
    }
    sync();
    el.addEventListener("loadedmetadata", sync);
    return () => el.removeEventListener("loadedmetadata", sync);
  }, [c.now, src, p?.rev]);
  if (!p || !m) return null;
  function command(body: object) {
    void run(video ? "watch" : "play", {
      ...p,
      position: ref.current?.currentTime ?? pos,
      ...body,
    });
  }
  function next() {
    const tracks = c.tracks;
    const key =
      c.queue?.[0] ||
      tracks[
        p?.shuffle
          ? Math.floor(Math.random() * tracks.length)
          : (tracks.indexOf(m!) + 1) % tracks.length
      ].id;
    command({ key, position: 0, playing: true });
  }
  return (
    <div className="nowPlaying">
      <strong>{m.name}</strong>
      {src === "error" ? (
        "Media unavailable"
      ) : (
        <video
          muted={muted}
          playsInline
          hidden={!video}
          ref={ref}
          src={src || undefined}
          onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
          onEnded={() => {
            if (!control || linked) return;
            if (p.repeat) command({ position: 0 });
            else if (!video) next();
            else command({ playing: false });
          }}
        />
      )}
      {blocked && (
        <button
          onClick={() =>
            ref.current?.play().then(
              () => ask(false),
              () => ask(true),
            )
          }
        >
          Join playback
        </button>
      )}
      <div className="clubLine">
        <MusicButton
          label={p.playing ? "Pause" : "Play"}
          icon={p.playing ? Pause : Play}
          disabled={!control}
          onClick={() => command({ playing: !p.playing })}
        />
        <input
          aria-label="Seek"
          type="range"
          disabled={!control}
          max={m.duration}
          value={scrub ?? pos}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            preview(undefined);
          }}
          onPointerUp={(e) => {
            if (dragging.current) command({ position: +e.currentTarget.value });
            dragging.current = false;
            preview(undefined);
          }}
          onChange={(e) =>
            dragging.current
              ? preview(+e.target.value)
              : command({ position: +e.target.value })
          }
        />
        {stamp(scrub ?? pos)}
      </div>
      <div className="clubLine">
        <MusicButton
          label={muted ? "Unmute" : "Mute"}
          icon={muted ? VolumeX : Volume2}
          onClick={() => mute(!muted)}
        />
        <input
          type="range"
          aria-label="Media volume"
          value={volume}
          step=".01"
          max={1}
          onChange={(e) => {
            level(+e.target.value);
          }}
        />
        {control && !video && (
          <>
            {linked && (
              <MusicButton
                label="Previous"
                icon={SkipBack}
                onClick={() =>
                  command({
                    key: c.tracks[
                      (c.tracks.indexOf(m) + c.tracks.length - 1) %
                        c.tracks.length
                    ].id,
                    position: 0,
                    playing: true,
                  })
                }
              />
            )}
            <MusicButton
              onClick={next}
              label={linked ? "Next" : "Skip"}
              icon={SkipForward}
            />
            {!linked && (
              <>
                <button
                  aria-label="Repeat"
                  aria-pressed={!!p.repeat}
                  onClick={() => command({ repeat: !p.repeat })}
                >
                  ↻
                </button>
                <button
                  aria-label="Shuffle"
                  aria-pressed={!!p.shuffle}
                  onClick={() => command({ shuffle: !p.shuffle })}
                >
                  ⤨
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
function Private({
  m,
  songs,
  select,
}: {
  m: Track;
  songs: Track[];
  select: (id: string) => void;
}) {
  const [repeat, loop] = useState(false),
    [shuffle, mix] = useState(false);
  const next = () =>
    select(
      songs[
        shuffle
          ? Math.floor(Math.random() * songs.length)
          : (songs.indexOf(m) + 1) % songs.length
      ].id,
    );
  const src = useFile(m.id);
  return src && src !== "error" ? (
    <>
      <audio controls autoPlay loop={repeat} onEnded={next} src={src} />
      <div className="clubLine">
        <button onClick={next}>Skip</button>
        <button aria-pressed={repeat} onClick={() => loop(!repeat)}>
          Repeat
        </button>
        <button aria-pressed={shuffle} onClick={() => mix(!shuffle)}>
          Shuffle
        </button>
      </div>
    </>
  ) : null;
}
export function Library({ c, run }: { c?: Club; run: Run }) {
  const [songs, set] = useState<Track[]>([]),
    [chosen, select] = useState(""),
    [error, warn] = useState("");
  function refresh() {
    void api("library")
      .then((r) => set(r.songs))
      .catch((e) => warn(String(e)));
  }
  useEffect(refresh, []);
  return (
    <>
      <details>
        <summary>My library · {songs.length}/10</summary>
        <Upload done={refresh} />
        {songs.map((m) => (
          <div key={m.id}>
            <button onClick={() => select(m.id)}>
              {m.name} · {m.artist} {stamp(m.duration)}
            </button>
            {chosen === m.id && (
              <>
                <Private m={m} songs={songs} select={select} />
                <details>
                  <summary>Replace</summary>
                  <Upload replace={m.id} done={refresh} />
                </details>
              </>
            )}
            {c && (
              <button
                disabled={c.tracks.some((t) => t.id === m.id)}
                onClick={() =>
                  confirm(
                    "Do you have permission to share this with the club?",
                  ) && run("share", { key: m.id, rights: true })
                }
              >
                Share song
              </button>
            )}
            <button
              onClick={() =>
                confirm("Delete everywhere?") &&
                api("erase", { key: m.id })
                  .then(refresh)
                  .catch((e) => warn(String(e)))
              }
            >
              Delete
            </button>
          </div>
        ))}
        {error}
      </details>
    </>
  );
}
export function Music({ c, run, id }: Props) {
  const [query, search] = useState("");
  return (
    <>
      {!c.temporary && (
        <>
          <Library c={c} run={run} />
          <label>
            DJ{" "}
            <select
              value={c.dj || ""}
              onChange={(e) => run("dj", { target: e.target.value })}
            >
              <option value="">Everyone</option>
              {c.members.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <p>
        Up next ·{" "}
        {c.queue
          ?.map((k) => c.tracks.find((t) => t.id === k)?.name)
          .join(", ") || "Playlist"}
      </p>
      <input
        placeholder="Search songs"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {c.tracks
        .filter((t) =>
          (t.name + t.artist).toLowerCase().includes(query.toLowerCase()),
        )
        .map((m) => (
          <div className="clubCard" key={m.id}>
            {m.art && <img src={m.art} alt="" />}
            <button
              disabled={c.temporary || (!!c.dj && c.dj !== id)}
              onClick={() =>
                run("play", {
                  rev: c.player?.rev || 0,
                  key: m.id,
                  playing: true,
                  position: 0,
                })
              }
            >
              ▶ {m.name}
              <small>
                {m.artist} · {stamp(m.duration)} · @{m.by}
              </small>
            </button>
            {!c.temporary && (
              <button onClick={() => run("queue", { key: m.id })}>
                Request
              </button>
            )}
          </div>
        ))}
    </>
  );
}
