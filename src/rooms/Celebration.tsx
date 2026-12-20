import { Aurora } from "../clubs/Aurora";
import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import {
  Room,
  RoomEvent,
  Track,
  LocalAudioTrack,
  LocalVideoTrack,
  DisconnectReason,
} from "livekit-client";
import { RoomContext } from "@livekit/components-react";
import { Conference } from "./Conference";
import {
  Minus,
  Maximize2,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Volume2,
  Snowflake,
} from "lucide-react";
import { Weather } from "../intro/Intro";
import type { useEntry } from "../auth/useEntry";
import { Model } from "../auth/Wardrobe";
import { coats, type Coat } from "../world/outfit";
import { Rooms } from "./Rooms";
import { post } from "./useRooms";
import "./celebration.css";

const audioOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
const videoOptions = {
  facingMode: "user" as const,
  resolution: { width: 640, height: 360, frameRate: 20 },
};
function Badge({ coat }: { coat: Coat }) {
  return (
    <span
      className="coat-badge"
      style={{ background: coats[coat] }}
      title={coat}
      aria-label={coat + " avatar"}
    >
      ❄
    </span>
  );
}
function Preview({
  entry,
  start,
}: {
  entry: ReturnType<typeof useEntry>;
  start: (devices: MediaStreamTrack[]) => Promise<void>;
}) {
  const tracks = useRef(new Map<string, MediaStreamTrack>());
  const alive = useRef(true);
  const preview = useRef<HTMLVideoElement>(null);
  const meter = useRef<HTMLMeterElement>(null);
  const sound = useRef<AudioContext | null>(null);
  const [pending, wait] = useState(false),
    [error, warn] = useState(""),
    [cam, setCam] = useState(false),
    [mic, setMic] = useState(false);
  function stop() {
    tracks.current.forEach((t) => t.stop());
    tracks.current.clear();
    void sound.current?.close();
    sound.current = null;
  }
  useEffect(
    () => () => {
      alive.current = false;
      stop();
    },
    [],
  );
  function context() {
    return (sound.current ??= new AudioContext());
  }
  useEffect(() => {
    if (!mic) return;
    const t = tracks.current.get("audio");
    if (!t) return;
    const ctx = context(),
      analyser = ctx.createAnalyser(),
      src = ctx.createMediaStreamSource(new MediaStream([t]));
    src.connect(analyser);
    const buffer = new Uint8Array(256);
    const interval = setInterval(() => {
      analyser.getByteTimeDomainData(buffer);
      if (meter.current)
        meter.current.value =
          Math.max(...buffer.map((n) => Math.abs(n - 128))) / 128;
    }, 80);
    return () => {
      clearInterval(interval);
      src.disconnect();
    };
  }, [mic]);
  async function toggle(kind: "video" | "audio") {
    const set = kind === "video" ? setCam : setMic;
    warn("");
    const current = tracks.current.get(kind);
    if (current) {
      current.stop();
      tracks.current.delete(kind);
      set(false);
      return;
    }
    wait(true);
    try {
      if (kind === "audio") await context().resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        [kind]:
          kind === "video"
            ? {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 360 },
              }
            : audioOptions,
      });
      const track = stream.getTracks()[0];
      if (!alive.current) {
        track.stop();
        return;
      }
      tracks.current.set(kind, track);
      track.onended = () => {
        tracks.current.delete(kind);
        set(false);
      };
      if (kind === "video" && preview.current)
        preview.current.srcObject = stream;
      set(true);
    } catch {
      warn(
        "Could not open " +
          (kind === "audio" ? "microphone" : "camera") +
          ". Check browser permissions or join with it off.",
      );
    } finally {
      wait(false);
    }
  }
  async function test() {
    try {
      const ctx = context();
      await ctx.resume();
      const osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.frequency.value = 659;
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.75);
    } catch {
      warn("Check browser sound settings.");
    }
  }
  return (
    <section className="ready-card">
      <h2>Ready to celebrate?</h2>
      <div className="mirror">
        <video ref={preview} muted playsInline autoPlay hidden={!cam} />
        {!cam && (
          <Canvas camera={{ position: [0, 0, 3.2], fov: 40 }} dpr={1}>
            <ambientLight intensity={1.6} />
            <directionalLight position={[3, 4, 5]} intensity={2.4} />
            <group rotation-y={Math.PI}>
              <Model coat={entry.coat} />
            </group>
          </Canvas>
        )}
        <span>
          <button
            className="profileLink"
            aria-label="Open my profile"
            onClick={() => entry.viewProfile(entry.profile?.id)}
          >
            <Badge coat={entry.coat} /> {entry.profile?.name} · {entry.coat}
          </button>
        </span>
      </div>
      <div className="device-row">
        <button
          disabled={pending}
          aria-pressed={cam}
          onClick={() => toggle("video")}
        >
          {cam ? <Video /> : <VideoOff />} Camera {cam ? "on" : "off"}
        </button>
        <button
          disabled={pending}
          aria-pressed={mic}
          onClick={() => toggle("audio")}
        >
          {mic ? <Mic /> : <MicOff />} Mic {mic ? "on" : "off"}
        </button>
        <button onClick={test}>
          <Volume2 />
          Test speakers
        </button>
      </div>
      {mic ? (
        <label>
          Microphone level <meter ref={meter} min={0} max={1} />
        </label>
      ) : (
        <small>
          Turn on your mic to check its level. You can also join muted.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {entry.rooms.room?.waiting ? (
        <button
          className="join-sfu"
          disabled={pending || entry.rooms.busy || entry.rooms.room.asked}
          onClick={() => entry.rooms.request("ask")}
        >
          {entry.rooms.room.asked ? "Request sent" : "Request entry"}
        </button>
      ) : (
        <>
          <button
            className="join-sfu"
            disabled={pending}
            onClick={async () => {
              wait(true);
              const devices = [...tracks.current.values()];
              tracks.current.clear();
              for (const track of devices) track.onended = null;
              if (preview.current) preview.current.srcObject = null;
              stop();
              setMic(false);
              setCam(false);
              try {
                await start(devices);
              } finally {
                wait(false);
              }
            }}
          >
            {pending ? "Please wait…" : "Join Celebration"}
          </button>
          <button onClick={() => entry.open("game")} disabled={pending}>
            Enter Village
          </button>
        </>
      )}
    </section>
  );
}
export default function Celebration({
  entry,
  village,
}: {
  entry: ReturnType<typeof useEntry>;
  village: boolean;
}) {
  const social = entry.rooms,
    r = social.room!;
  const current = useRef<Room | null>(null);
  const [call, set] = useState<Room>(),
    [notice, say] = useState("");
  function backToLobby() {
    social.closeMeeting();
    entry.show("lobby");
  }
  function leave() {
    const session = current.current;
    current.current = null;
    set(undefined);
    say("");
    void session?.disconnect(true);
  }
  useEffect(
    () => () => {
      const s = current.current;
      current.current = null;
      void s?.disconnect(true);
    },
    [],
  );
  useEffect(() => {
    const timer = setTimeout(() => say(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [failure, setFailure] = useState("");
  const [retrying, retry] = useState(false);
  const [offline, setOffline] = useState(false);
  async function start(devices: MediaStreamTrack[]) {
    if (current.current) {
      devices.forEach((t) => t.stop());
      return;
    }
    setFailure("");
    setOffline(false);
    const s = new Room({
      audioCaptureDefaults: audioOptions,
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: videoOptions,
    });
    current.current = s;
    void s.startAudio().catch(() => {}); // StartAudio also handles blocked playback after subscription.
    let connected = false;
    try {
      const { token, url } = await post("media", { code: r.code });
      if (current.current !== s) return;
      s.on(RoomEvent.ParticipantConnected, (p) => say(p.name + " joined"))
        .on(RoomEvent.ParticipantDisconnected, (p) => say(p.name + " left"))
        .on(RoomEvent.Reconnecting, () => say("Reconnecting…"))
        .on(RoomEvent.Reconnected, () => say("Reconnected"))
        .on(RoomEvent.Disconnected, (reason) => {
          if (current.current === s) {
            current.current = null;
            set(undefined);
            if (
              reason === DisconnectReason.ROOM_DELETED ||
              reason === DisconnectReason.ROOM_CLOSED
            )
              backToLobby();
            else setFailure("Call disconnected. Join again to reconnect.");
          }
        });
      await s.connect(url, token);
      if (current.current !== s) {
        await s.disconnect();
        return;
      }
      connected = true;
      set(s);
      const results = await Promise.allSettled(
        devices.map(async (device) => {
          try {
            const audio = device.kind === "audio";
            const Local = audio ? LocalAudioTrack : LocalVideoTrack;
            const track = new Local(device, device.getConstraints(), false);
            await s.localParticipant.publishTrack(track, {
              source: audio ? Track.Source.Microphone : Track.Source.Camera,
            });
          } catch (error) {
            device.stop();
            throw error;
          }
        }),
      );
      if (results.some((t) => t.status === "rejected"))
        say("Joined with a device off. Check permissions and retry.");
      if (current.current !== s) await s.disconnect(true);
    } catch (error) {
      if (current.current && current.current !== s) return;
      leave();
      if (
        error instanceof Error &&
        error.message.startsWith("Local calling is offline")
      ) {
        setOffline(true);
        say(error.message);
      } else {
        const message =
          error instanceof Error &&
          /^(Room membership|Session expired|LiveKit is unavailable|Check your session)/.test(
            error.message,
          )
            ? error.message
            : "The call could not connect. Check your network and retry.";
        setFailure(message);
        say(message);
      }
    } finally {
      if (!connected) devices.forEach((t) => t.stop());
    }
  }
  const [joining, pending] = useState(false);
  const floor = social.aurora;
  const [view, changeView] = useState("expanded");
  useEffect(() => {
    changeView("expanded");
  }, [floor, village, call]);
  const challenge = r.party?.frost?.event;
  useEffect(() => {
    if (challenge?.done && challenge.start) changeView("expanded");
  }, [challenge?.id, challenge?.done]);
  const minimized = village && !floor && view === "mini";
  if (village && !call && !floor)
    return (
      <div className="room-call call-buttons">
        <button onClick={() => entry.show("lobby")}>Join call</button>
      </div>
    );
  return (
    <>
      {floor && (
        <Aurora
          social={social}
          call={!!call}
          session={call}
          view={view}
          changeView={changeView}
          notice={notice}
          joining={joining}
          join={async () => {
            pending(true);
            try {
              await start([]);
            } finally {
              pending(false);
            }
          }}
        />
      )}
      {!floor && !village && (
        <div className="intro" aria-hidden>
          <Weather />
        </div>
      )}
      {(!floor || call) && (
        <section
          className={
            "celebration " +
            (floor ? "auroraCall " + view + " " : "") +
            (village || floor ? "floating" : "") +
            (minimized ? " villageMini" : "") +
            (call ? " live" : "")
          }
        >
          <div className="call-frame" inert={floor && view === "immersive"}>
            {village && !floor && call && (
              <div className="villageCallBar">
                <button
                  aria-expanded={!minimized}
                  onClick={() => changeView(minimized ? "expanded" : "mini")}
                >
                  {minimized ? <Maximize2 size={16} /> : <Minus size={18} />}
                  {minimized ? "Restore call" : "Minimize call"}
                </button>
              </div>
            )}
            {floor && call && (
              <div className="viewBar">
                <button
                  onClick={() =>
                    changeView(view === "mini" ? "expanded" : "mini")
                  }
                >
                  {view === "mini" ? "Expand call" : "− Minimize call"}
                </button>
                <button onClick={() => changeView("immersive")}>
                  Immersive view
                </button>
              </div>
            )}
            {!village && !floor && (
              <div className="call-brand">
                <Snowflake /> FestiveVerse · {r.name}
              </div>
            )}
            {notice && notice !== failure && <p role="status">{notice}</p>}
            {failure && !call && (
              <p role="alert">
                {failure}{" "}
                <button
                  disabled={retrying}
                  onClick={async () => {
                    retry(true);
                    try {
                      await start([]);
                    } finally {
                      retry(false);
                    }
                  }}
                >
                  Retry muted
                </button>
              </p>
            )}
            {offline && !call && (
              <p role="alert">
                Video calling is unavailable on this server.{" "}
                {location.hostname === "127.0.0.1" &&
                location.port === "5173" ? (
                  <>
                    <a
                      style={{ color: "inherit" }}
                      href="http://127.0.0.1:5190/"
                    >
                      Open FestiveVerse with calling
                    </a>{" "}
                    and enter your invitation code.
                  </>
                ) : (
                  "Start npm run celebrate and open the address it prints."
                )}
              </p>
            )}
            {call ? (
              <RoomContext.Provider value={call}>
                <Conference
                  collapsed={minimized || (floor && view !== "expanded")}
                  social={social}
                  leave={() => {
                    leave();
                    backToLobby();
                  }}
                  village={village || floor}
                  explore={() => {
                    social.exitAurora();
                    entry.show(village || floor ? "lobby" : "game");
                  }}
                />
              </RoomContext.Provider>
            ) : (
              <div className="ready-layout">
                <Preview entry={entry} start={start} />
                <section className="roster">
                  <Rooms state={social} signOut={entry.leave} />
                  {(!social.room || social.room.waiting) && (
                    <button onClick={entry.leave}>Sign out</button>
                  )}
                </section>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
