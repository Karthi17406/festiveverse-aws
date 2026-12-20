import { ROOM_CAPACITY } from "../../backend/capacity.mjs";
import { GiftExchange } from "./GiftExchange";
import { Gift } from "lucide-react";
import { CallChallenges } from "../arena/Challenge";
import { Participants } from "./Participants";
import { useState, useEffect, useRef, memo, type ReactNode } from "react";
import {
  RoomAudioRenderer,
  StartAudio,
  useParticipants,
  useLocalParticipant,
  useConnectionState,
  useRoomContext,
  useTracks,
  useIsSpeaking,
  useConnectionQualityIndicator,
  useMediaDeviceSelect,
  VideoTrack,
} from "@livekit/components-react";
import {
  Track,
  type Participant,
  RemoteParticipant,
  RoomEvent,
} from "livekit-client";
import {
  Pin,
  PinOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Hand,
  Smile,
  MonitorUp,
  Settings,
  Users,
  MessageCircle,
  Maximize,
  Minimize,
  PictureInPicture2,
  ChevronDown,
  ChevronUp,
  TreePine,
  X,
  Send,
} from "lucide-react";
import { Canvas } from "@react-three/fiber";
import { Model } from "../auth/Wardrobe";
import { coats, type Coat } from "../world/outfit";
import { Requests } from "./Rooms";
import { post, type Member } from "./useRooms";
import type { Social } from "./Activities";
import { voice } from "./voice";
import "./conference.css";

const emojis = ["❤️", "👏", "😂", "🎄", "🎉", "☃️"];
const avatar = (coat: Coat = "Evergreen") => (
  <span className="coat-badge" title={coat} style={{ background: coats[coat] }}>
    ❄
  </span>
);
const Portrait = memo(function Portrait({ coat }: { coat: Coat }) {
  return (
    <div className="portrait" aria-label={coat + " avatar"}>
      <Canvas
        frameloop="demand"
        dpr={1}
        camera={{ position: [0, 0, 3.2], fov: 40 }}
      >
        <ambientLight intensity={1.6} />
        <directionalLight position={[3, 4, 5]} intensity={2.4} />
        <group rotation-y={Math.PI}>
          <Model coat={coat} />
        </group>
      </Canvas>
    </div>
  );
});
function Reaction({ event }: { event: Member["reaction"] }) {
  const [shown, set] = useState(false);
  useEffect(() => {
    const ms = (event?.at || 0) + 3500 - Date.now();
    set(ms > 0);
    const t = setTimeout(() => set(false), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [event?.at]);
  return shown ? (
    <span className="reaction" key={event?.at}>
      {event?.item}
    </span>
  ) : null;
}
function Tile({
  wishlist,
  person,
  pinned,
  pin,
  member,
  host,
  code,
  localHost,
  warn,
}: {
  wishlist: () => void;
  person: Participant;
  pinned: boolean;
  pin: () => void;
  member?: Member;
  host: string;
  code: string;
  localHost: boolean;
  warn: (s: string) => void;
}) {
  const speaking = useIsSpeaking(person);
  const { quality } = useConnectionQualityIndicator({ participant: person });
  const tracks = useTracks([Track.Source.Camera, Track.Source.Microphone]);
  const cam = tracks.find(
    (t) =>
      t.participant.identity === person.identity &&
      t.source === Track.Source.Camera,
  );
  const mic = tracks.some(
    (t) =>
      t.participant.identity === person.identity &&
      t.source === Track.Source.Microphone &&
      !t.publication.isMuted,
  );
  const coat = member?.coat || "Evergreen";
  const visible = cam && !cam.publication.isMuted;
  const figure = useRef<HTMLElement>(null);
  return (
    <figure
      ref={figure}
      className={speaking ? "speaking" : ""}
      data-player={person.identity}
      data-pinned={pinned}
    >
      {visible ? <VideoTrack trackRef={cam} /> : <Portrait coat={coat} />}
      <div className="flags">
        {member?.hand && <span aria-label="Hand raised">✋</span>}
        {!mic && <MicOff aria-label="Muted" />}
        {!visible && <VideoOff aria-label="Camera off" />}
        {quality === "poor" && <span>Weak signal</span>}
      </div>
      <Reaction event={member?.reaction} />
      <figcaption>
        {avatar(coat)} {person.name}
        {person.isLocal ? " (you)" : ""}
        {host === person.identity ? " · Host" : ""}
      </figcaption>
      <div className="tile-tools">
        <button
          onClick={wishlist}
          aria-label={person.name + "'s Wishlist"}
          title={person.name + "'s Wishlist"}
        >
          <Gift />
        </button>
        <button
          aria-label={(pinned ? "Unpin " : "Pin ") + person.name}
          aria-pressed={pinned}
          onClick={pin}
        >
          {pinned ? <PinOff /> : <Pin />}
        </button>
        {visible && document.pictureInPictureEnabled && (
          <button
            aria-label={"Picture in picture " + person.name}
            onClick={async () => {
              try {
                const v = figure.current?.querySelector("video");
                if (document.pictureInPictureElement === v)
                  await document.exitPictureInPicture();
                else await v?.requestPictureInPicture();
              } catch {
                warn("Picture in picture is unavailable in this browser.");
              }
            }}
          >
            <PictureInPicture2 />
          </button>
        )}
        {localHost && !person.isLocal && (
          <button
            aria-label={"Mute " + person.name}
            title={"Mute " + person.name}
            onClick={() =>
              post("mute", { code, target: person.identity }).catch(() =>
                warn("Could not mute participant."),
              )
            }
          >
            <MicOff />
          </button>
        )}
      </div>
    </figure>
  );
}
function Device({ kind, label }: { kind: MediaDeviceKind; label: string }) {
  const [error, set] = useState("");
  const { devices, activeDeviceId, setActiveMediaDevice } =
    useMediaDeviceSelect({
      kind,
      requestPermissions: false,
      onError: () => set("Device access unavailable."),
    });
  return (
    <label>
      {label}
      <select
        aria-label={label}
        value={activeDeviceId || ""}
        onChange={async (e) => {
          try {
            set("");
            await setActiveMediaDevice(e.target.value);
          } catch {
            set("Could not switch device. Check permissions.");
          }
        }}
      >
        {!activeDeviceId && <option value="">System default</option>}
        {devices
          .filter((d) => d.deviceId)
          .map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || label + " " + (i + 1)}
            </option>
          ))}
      </select>
      {error}
    </label>
  );
}
function Volume({ person }: { person: RemoteParticipant }) {
  const [v, set] = useState(() => person.getVolume() ?? 1);
  return (
    <label>
      {person.name} · {Math.round(v * 100)}%
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        aria-label={"Volume " + person.name}
        value={v}
        onChange={(e) => {
          const n = Number(e.target.value);
          person.setVolume(n);
          set(n);
        }}
      />
    </label>
  );
}
function Chat({ social: s }: { social: Social }) {
  const [text, write] = useState(""),
    [error, warn] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const messages = s.room?.party?.chat || [];
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.at(-1)?.id]);
  return (
    <>
      <div ref={list} className="thread" role="log">
        {!messages.length && <p>Say hello to the room.</p>}
        {messages.map((m, i) => (
          <article key={m.id || i}>
            {avatar(m.coat)} <b>{m.name}</b>{" "}
            <time>
              {m.at &&
                new Date(m.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
            </time>
            <p>{m.text}</p>
          </article>
        ))}
      </div>
      <div className="emoji-row">
        {emojis.map((item) => (
          <button
            key={item}
            onClick={() =>
              write((t) => (t.length + item.length <= 140 ? t + item : t))
            }
          >
            {item}
          </button>
        ))}
      </div>
      <form
        onKeyDown={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await s.act("chat", { text });
            write("");
            warn("");
          } catch {
            warn("Message failed. Please retry.");
          }
        }}
      >
        <input
          value={text}
          maxLength={140}
          required
          aria-label="Call message"
          placeholder="Message the room"
          onChange={(e) => write(e.target.value)}
        />
        <button aria-label="Send" disabled={s.busy}>
          <Send />
        </button>
      </form>
      {error}
    </>
  );
}
function Tool({
  label,
  icon,
  on,
  run,
  children,
}: {
  label: string;
  icon: ReactNode;
  on?: boolean;
  run: () => void;
  children?: ReactNode;
}) {
  return (
    <button aria-label={label} title={label} aria-pressed={on} onClick={run}>
      {icon}
      {children}
    </button>
  );
}
function Clock({ started }: { started: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - started) / 1000));
  return (
    <time aria-label="Time in meeting">
      {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
    </time>
  );
}
function InputMeter({ person }: { person: Participant }) {
  const ref = useRef<HTMLMeterElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      if (ref.current) ref.current.value = person.audioLevel;
    }, 100);
    return () => clearInterval(timer);
  }, [person]);
  return <meter aria-label="Microphone level" ref={ref} min={0} max={1} />;
}
export function Conference({
  social: s,
  leave,
  village,
  explore,
  collapsed,
}: {
  social: Social;
  leave: () => void;
  village: boolean;
  explore: () => void;
  collapsed: boolean;
}) {
  const room = useRoomContext(),
    r = s.room!,
    people = useParticipants(),
    state = useConnectionState();
  const {
    localParticipant: me,
    isCameraEnabled: cam,
    isMicrophoneEnabled: mic,
    isScreenShareEnabled: sharing,
  } = useLocalParticipant();
  const feeds = useTracks([Track.Source.Camera]);
  const shares = useTracks([Track.Source.ScreenShare]);
  const { quality } = useConnectionQualityIndicator({ participant: me });
  const [panel, open] = useState(""),
    [error, warn] = useState(""),
    [small, fold] = useState(false),
    [full, expand] = useState(false),
    [unread, count] = useState(0);
  useEffect(() => {
    open("");
  }, [village, s.aurora, collapsed]);
  const messages = r.party?.chat || [],
    last = messages.at(-1)?.id,
    previous = useRef(last);
  const self = r.members.find((m) => m.id === s.id);
  const [departures, show] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => expand(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    const timers = new Set<number>();
    const left = (p: Participant) => {
      const who = p.name || "Friend";
      show((v) => [...v, who]);
      timers.add(
        window.setTimeout(() => show((v) => v.filter((n) => n !== who)), 750),
      );
    };
    const talk = (speakers: Participant[]) =>
      voice.setState({ ids: speakers.map((p) => p.identity) });
    room
      .on(RoomEvent.ParticipantDisconnected, left)
      .on(RoomEvent.ActiveSpeakersChanged, talk);
    return () => {
      room
        .off(RoomEvent.ParticipantDisconnected, left)
        .off(RoomEvent.ActiveSpeakersChanged, talk);
      timers.forEach((t) => clearTimeout(t));
      voice.setState({ ids: [] });
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [room]);
  useEffect(() => {
    if (panel === "Chat") count(0);
    else if (last !== previous.current && messages.at(-1)?.sender !== s.id)
      count((n) => n + 1);
    previous.current = last;
  }, [last, panel, s.id]);
  function toggle(name: string) {
    open(panel === name ? "" : name);
  }
  async function run(fn: () => Promise<unknown>, msg: string) {
    warn("");
    try {
      await fn();
    } catch {
      warn(msg);
    }
  }
  const [started] = useState(Date.now);
  const [giftTarget, showGifts] = useState("");
  const [pin, focus] = useState("");
  const pinned = people.find((p) => p.identity === pin);
  useEffect(() => {
    if (!pinned) focus("");
  }, [pinned]);
  const share = shares[0];
  const host = r.host === s.id;
  return (
    <div className="studio">
      <RoomAudioRenderer />
      {!collapsed && <CallChallenges s={s} />}
      {s.aurora && (
        <div className="cameraFeeds" aria-hidden>
          {feeds
            .filter((t) => !t.publication.isMuted)
            .map((t) => (
              <div
                data-feed={t.participant.identity}
                key={t.publication.trackSid}
              >
                <VideoTrack trackRef={t} muted />
              </div>
            ))}
        </div>
      )}
      <StartAudio label="Enable audio playback" />
      <div className="call-summary">
        <span>
          {state} · {people.length}/{ROOM_CAPACITY}
        </span>
        <Clock started={started} />
        <GiftExchange s={s} target={giftTarget} select={showGifts} />
        {mic && <InputMeter person={me} />}
        {quality === "poor" && (
          <span>Weak connection · Try turning off video</span>
        )}
        {state !== "connected" && <span>Restoring media…</span>}
        {departures.map((name, i) => (
          <span key={i} className="departure">
            {name} left
          </span>
        ))}
      </div>
      {panel !== "People" && <Requests state={s} />}
      <div className="stage-body">
        {!small && (
          <div className={"stage-content " + (share ? "sharing" : "")}>
            {share && (
              <div className="presentation">
                <VideoTrack trackRef={share} />
                <strong>{share.participant.name} is presenting</strong>
              </div>
            )}
            <div className="group-tiles" data-count={people.length} data-large={people.length > 6}>
              {people.map((p) => (
                <Tile
                  key={p.identity}
                  wishlist={() => showGifts(p.identity)}
                  person={p}
                  pinned={p === pinned}
                  pin={() => focus(p === pinned ? "" : p.identity)}
                  member={r.members.find((m) => m.id === p.identity)}
                  host={r.host}
                  code={r.code}
                  localHost={host}
                  warn={warn}
                />
              ))}
            </div>
          </div>
        )}
        {panel === "People" && (
          <Participants social={s} people={people} close={() => open("")}>
            {host && import.meta.env.VITE_BACKEND !== "aws" && (
              <button
                className="endMeeting"
                onClick={() => {
                  if (
                    window.confirm(
                      "Disconnect everyone from this call? Room membership will be preserved.",
                    )
                  )
                    void run(
                      () => post("endMeeting", { code: r.code }),
                      "Could not end the meeting. Please retry.",
                    );
                }}
              >
                End meeting for everyone
              </button>
            )}
          </Participants>
        )}
        {panel && panel !== "People" && panel !== "Reactions" && (
          <section className="drawer" aria-label={panel}>
            <div className="drawer-title">
              <strong>{panel}</strong>
              <Tool label="Close panel" icon={<X />} run={() => open("")} />
            </div>
            {panel === "Chat" ? (
              <Chat social={s} />
            ) : (
              <>
                <Device kind="audioinput" label="Microphone" />
                <Device kind="videoinput" label="Camera" />
                {"setSinkId" in HTMLMediaElement.prototype && (
                  <Device kind="audiooutput" label="Speaker" />
                )}
                <h4>Listening volume</h4>
                {people.map((p) =>
                  p instanceof RemoteParticipant ? (
                    <Volume key={p.identity} person={p} />
                  ) : null,
                )}
              </>
            )}
          </section>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="dock">
        <Tool
          label="Toggle microphone"
          icon={mic ? <Mic /> : <MicOff />}
          on={mic}
          run={() =>
            run(
              () => me.setMicrophoneEnabled(!mic),
              "Check microphone permission and device availability.",
            )
          }
        />
        <Tool
          label="Toggle camera"
          icon={cam ? <Video /> : <VideoOff />}
          on={cam}
          run={() =>
            run(
              () => me.setCameraEnabled(!cam),
              "Check camera permission and close other apps using it.",
            )
          }
        />
        {typeof navigator.mediaDevices?.getDisplayMedia === "function" && (
          <Tool
            label={sharing ? "Stop sharing" : "Share screen"}
            icon={<MonitorUp />}
            on={sharing}
            run={() =>
              run(
                () => me.setScreenShareEnabled(!sharing, { audio: false }),
                "Screen sharing was cancelled or blocked. Check screen recording permission.",
              )
            }
          />
        )}
        <Tool
          label="Raise hand"
          icon={<Hand />}
          on={!!self?.hand}
          run={() => run(() => s.act("hand", {}), "Unable to update hand.")}
        />
        <Tool
          label="Reactions"
          icon={<Smile />}
          run={() => toggle("Reactions")}
        />
        <Tool
          label="Call chat"
          icon={<MessageCircle />}
          on={panel === "Chat"}
          run={() => toggle("Chat")}
        >
          {unread > 0 && <em>{unread}</em>}
        </Tool>
        {r.aurora && !s.aurora && (
          <button className="auroraEntry" onClick={s.enterAurora}>
            Enter Aurora Club
          </button>
        )}
        <Tool
          label="Participants"
          icon={<Users />}
          on={panel === "People"}
          run={() => toggle("People")}
        >
          People
        </Tool>
        <Tool
          label="Devices"
          icon={<Settings />}
          run={() => toggle("Devices")}
        />
        {document.fullscreenEnabled && (
          <Tool
            label="Full screen"
            icon={full ? <Minimize /> : <Maximize />}
            run={() =>
              run(
                () =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen(),
                "Full screen blocked.",
              )
            }
          />
        )}
        <Tool
          label={small ? "Show" : "Hide"}
          icon={small ? <ChevronUp /> : <ChevronDown />}
          run={() => fold(!small)}
        />
        <Tool
          label={village ? "Expand" : "Explore village"}
          icon={<TreePine />}
          run={explore}
        >
          {village ? "Expand" : "Village"}
        </Tool>
        <Tool label="Leave call" icon={<PhoneOff />} run={leave} />
      </div>
      {panel === "Reactions" && (
        <div className="emoji-row">
          {emojis.map((item) => (
            <button
              key={item}
              onClick={() => {
                open("");
                void run(
                  () => s.act("react", { item }),
                  "Unable to send reaction.",
                );
              }}
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
