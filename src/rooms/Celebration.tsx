import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Room, RoomEvent } from "livekit-client";
import { RoomContext } from "@livekit/components-react";
import { Conference } from "./Conference";
import { Mic, MicOff, Video, VideoOff, Volume2, Snowflake } from "lucide-react";
import { Weather } from "../intro/Intro";
import type { useEntry } from "../auth/useEntry";
import { Model } from "../auth/Wardrobe";
import { coats, type Coat } from "../world/outfit";
import { Rooms } from "./Rooms";
import { post } from "./useRooms";
import "./celebration.css";

const videoOptions = { resolution: { width: 640, height: 360, frameRate: 20 } };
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
  start: (audio: boolean, video: boolean) => Promise<void>;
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
            ? { width: { ideal: 640 }, height: { ideal: 360 } }
            : true,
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
              stop();
              setMic(false);
              setCam(false);
              await start(mic, cam);
              wait(false);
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
  async function start(audio: boolean, video: boolean) {
    const s = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: videoOptions,
    });
    current.current = s;
    try {
      const { token, url } = await post("media", { code: r.code });
      if (current.current !== s) return;
      s.on(RoomEvent.ParticipantConnected, (p) => say(p.name + " joined"))
        .on(RoomEvent.ParticipantDisconnected, (p) => say(p.name + " left"))
        .on(RoomEvent.Reconnecting, () => say("Reconnecting…"))
        .on(RoomEvent.Reconnected, () => say("Reconnected"))
        .on(RoomEvent.Disconnected, () => {
          if (current.current === s) {
            current.current = null;
            set(undefined);
            say("Call disconnected. Join again to reconnect.");
          }
        });
      await s.connect(url, token);
      if (current.current !== s) {
        await s.disconnect();
        return;
      }
      set(s);
      const results = await Promise.allSettled([
        audio && s.localParticipant.setMicrophoneEnabled(true),
        video && s.localParticipant.setCameraEnabled(true, videoOptions),
      ]);
      if (results.some((t) => t.status === "rejected"))
        say("Joined with a device off. Check permissions and retry.");
      if (current.current !== s) await s.disconnect(true);
    } catch {
      leave();
      say("Could not join. Check your local LiveKit server and try again.");
    }
  }
  if (village && !call)
    return (
      <div className="room-call call-buttons">
        <button onClick={() => entry.show("lobby")}>Join call</button>
      </div>
    );
  return (
    <>
      {!village && (
        <div className="intro" aria-hidden>
          <Weather />
        </div>
      )}
      <section
        className={
          "celebration " + (village ? "floating" : "") + (call ? " live" : "")
        }
      >
        <div className="call-frame">
          {!village && (
            <div className="call-brand">
              <Snowflake /> FestiveVerse · {r.name}
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
          {call ? (
            <RoomContext.Provider value={call}>
              <Conference
                social={social}
                leave={leave}
                village={village}
                explore={() => entry.show(village ? "lobby" : "game")}
              />
            </RoomContext.Provider>
          ) : (
            <div className="ready-layout">
              <Preview entry={entry} start={start} />
              <section className="roster">
                <Rooms state={social} />
                <button onClick={entry.leave}>Sign out</button>
              </section>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
