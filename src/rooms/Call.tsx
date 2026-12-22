import { GiftExchange } from "./GiftExchange";
import { CallChallenges } from "../arena/Challenge";
import type { Social } from "./Activities";
import { RoomAccess } from "../clubs/RoomAccess";
import { useEffect, useRef, useState } from "react";

import {
  Gift,
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Minimize2,
  Maximize2,
} from "lucide-react";
function Tile({
  wishlist,
  stream,
  name,
  self = false,
}: {
  wishlist?: () => void;
  stream: MediaStream;
  name: string;
  self?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, set] = useState(false);
  useEffect(() => {
    const el = video.current!;
    el.srcObject = stream;
    if (!stream.getAudioTracks().length) return;
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(128);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      set(samples.some((n) => Math.abs(n - 128) > 9));
    }, 180);
    return () => {
      clearInterval(timer);
      void audio.close();
    };
  }, [stream]);
  return (
    <figure className={active ? "speaking" : ""}>
      <video ref={video} autoPlay playsInline muted={self} />
      {!self && (
        <input
          aria-label={"Voice volume " + name}
          type="range"
          min={0}
          max={1}
          step=".05"
          defaultValue={1}
          onChange={(e) => {
            if (video.current) video.current.volume = +e.target.value;
          }}
        />
      )}
      <figcaption>{name}</figcaption>
      {wishlist && (
        <button
          className="meshGift"
          aria-label={name + "'s Wishlist"}
          title={name + "'s Wishlist"}
          onClick={wishlist}
        >
          <Gift />
        </button>
      )}
    </figure>
  );
}
function exchange(
  ws: WebSocket,
  stream: MediaStream,
  show: (streams: Record<string, MediaStream>) => void,
  fail: (message: string) => void,
) {
  const peers = new Map<string, RTCPeerConnection>();
  const feeds: Record<string, MediaStream> = {};
  function send(kind: string, to?: string, sdp?: string) {
    if (ws.readyState === 1)
      ws.send(JSON.stringify({ type: "call", kind, to, sdp }));
  }
  function drop(id: string) {
    peers.get(id)?.close();
    peers.delete(id);
    delete feeds[id];
    show({ ...feeds });
  }
  async function listen(e: MessageEvent) {
    const { call, from, kind, sdp, room } = JSON.parse(e.data);
    if (room)
      for (const id of peers.keys())
        if (!room.members.some((m: { id: string }) => m.id === id)) drop(id);
    if (!call) return;
    try {
      if (kind === "bye") return drop(from);
      if (kind === "answer") {
        await peers.get(from)?.setRemoteDescription({ type: "answer", sdp });
        return;
      }
      if (peers.has(from)) drop(from);
      // Public STUN lets peers on different networks discover their public addresses.
      const pc = new RTCPeerConnection({
        iceServers: [
          {
            urls: [
              "stun:stun.l.google.com:19302",
              "stun:stun1.l.google.com:19302",
              "stun:stun.cloudflare.com:3478",
            ],
          },
        ],
      });
      peers.set(from, pc);
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      if (!stream.getVideoTracks().length)
        pc.addTransceiver("video", { direction: "recvonly" });
      pc.ontrack = (e) => {
        if (e.streams[0]) {
          feeds[from] = e.streams[0];
          show({ ...feeds });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          drop(from);
          fail("Peer unreachable. Rejoin on the same network.");
        }
      };
      pc.onicecandidate = (e) => {
        if (!e.candidate && peers.get(from) === pc)
          send(
            kind === "join" ? "offer" : "answer",
            from,
            pc.localDescription?.sdp,
          );
      };
      if (kind === "offer")
        await pc.setRemoteDescription({ type: "offer", sdp });
      await pc.setLocalDescription(
        kind === "join" ? await pc.createOffer() : await pc.createAnswer(),
      );
    } catch {
      fail("Call connection interrupted. Leave and rejoin to retry.");
    }
  }
  ws.addEventListener("message", listen);
  send("join");
  return () => {
    ws.removeEventListener("message", listen);
    send("bye");
    peers.forEach((p) => p.close());
    peers.clear();
    show({});
  };
}
type ClubCall = {
  aurora?: boolean;
  status: string;
  channel: { current: WebSocket | null };
  room: { code: string; members: { id: string; name: string }[] };
};
export function Call({ social }: { social: Social | ClubCall }) {
  const [stream, setStream] = useState<MediaStream>(),
    [feeds, show] = useState<Record<string, MediaStream>>({}),
    [notice, warn] = useState(""),
    [small, fold] = useState(false),
    [large, expand] = useState(false),
    [mic, audio] = useState(true),
    [cam, video] = useState(true),
    [busy, wait] = useState(false);
  const [target, select] = useState("");
  const event = "act" in social ? social.room?.party?.frost?.event : undefined;
  useEffect(() => {
    if (event?.done && event.start) fold(false);
  }, [event?.id, event?.done]);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  const ws = social.status === "Connected" ? social.channel.current : null;
  useEffect(() => {
    if (ws && stream) return exchange(ws, stream, show, warn);
  }, [ws, stream]);
  async function join() {
    wait(true);
    warn("");
    try {
      if (!navigator.mediaDevices) throw Error();
      const sound = { echoCancellation: true, noiseSuppression: true };
      const local = await navigator.mediaDevices
        .getUserMedia({
          audio: sound,
          video: {
            width: { ideal: 480 },
            height: { ideal: 270 },
            frameRate: { ideal: 15 },
          },
        })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: sound }));
      if (!alive.current) {
        local.getTracks().forEach((t) => t.stop());
        return;
      }
      audio(true);
      video(!!local.getVideoTracks().length);
      if (!local.getVideoTracks().length)
        warn("Voice only · Camera unavailable");
      setStream(local);
    } catch {
      warn("Allow microphone access on localhost to join.");
    } finally {
      wait(false);
    }
  }
  return (
    <section
      className={"room-call " + (large ? "expanded" : "")}
      onKeyDown={(e) => {
        if (e.code === "Space" || e.code === "Enter") e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement)
          document.activeElement.blur();
      }}
    >
      {stream && (
        <div className="feeds" style={{ display: small ? "none" : "grid" }}>
          <Tile
            name={
              "act" in social
                ? social.room?.members.find((m) => m.id === social.id)?.name ||
                  "You"
                : "You"
            }
            wishlist={"act" in social ? () => select(social.id!) : undefined}
            stream={stream}
            self
          />
          {Object.entries(feeds).map(([id, remote]) => (
            <Tile
              key={id}
              wishlist={"act" in social ? () => select(id) : undefined}
              stream={remote}
              name={
                social.room?.members.find((m) => m.id === id)?.name || "Friend"
              }
            />
          ))}
        </div>
      )}
      {stream && "act" in social && social.room && (
        <GiftExchange s={social} target={target} select={select} />
      )}
      {stream && !small && "act" in social && <CallChallenges s={social} />}
      <div className="call-buttons">
        {!stream ? (
          <button disabled={!ws || busy} onClick={join}>
            <Video />{" "}
            {busy
              ? "Connecting…"
              : social.aurora
                ? "Join video call"
                : "Join call"}
          </button>
        ) : (
          <>
            <button
              aria-label="Toggle microphone"
              onClick={() => {
                stream.getAudioTracks().forEach((t) => (t.enabled = !mic));
                audio(!mic);
              }}
            >
              {mic ? <Mic /> : <MicOff />}
            </button>
            <button
              aria-label="Toggle camera"
              disabled={!stream.getVideoTracks().length}
              onClick={() => {
                stream.getVideoTracks().forEach((t) => (t.enabled = !cam));
                video(!cam);
              }}
            >
              {cam ? <Video /> : <VideoOff />}
            </button>
            <button
              onClick={() => {
                expand(false);
                fold(!small);
              }}
            >
              {small ? "Show" : "Hide"}
            </button>
            <button
              aria-label="Expand call"
              onClick={() => {
                fold(false);
                expand(!large);
              }}
            >
              {large ? <Minimize2 /> : <Maximize2 />}
            </button>
            <button
              aria-label="Leave call"
              onClick={() => {
                expand(false);
                fold(false);
                select("");
                setStream(undefined);
                warn("");
              }}
            >
              <PhoneOff />
            </button>
          </>
        )}
      </div>
      {stream && social.room && import.meta.env.VITE_BACKEND !== "aws" && (
        <RoomAccess
          source={social.room.code}
          people={social.room.members.filter((m) => m.id in feeds)}
        />
      )}
      {notice && <small>{notice}</small>}
    </section>
  );
}
