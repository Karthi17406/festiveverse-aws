import { useEffect, useState, useRef } from "react";
import { identityToken } from "../auth/service";
import { usePlayer } from "../world/player";
import type { Coat } from "../world/outfit";
import { create } from "zustand";

const local = import.meta.env.VITE_BACKEND !== "aws";
const api = local ? "/local/rooms" : import.meta.env.VITE_ROOM_API;
const socketUrl = local
  ? location.origin.replace(/^http/, "ws") + "/local/socket"
  : import.meta.env.VITE_ROOM_SOCKET;
export const enabled =
  local ||
  Boolean(api?.startsWith("https://") && socketUrl?.startsWith("wss://"));
export type Member = {
  level?: number;
  hand: boolean;
  reaction?: { item: string; at: number };
  dance: string;
  dancingUntil: number;
  id: string;
  name: string;
  online: boolean;
  coat: Coat;
};
export type Room = {
  live?: import("../arena/model").Stream[];
  watching?: string;
  muted?: boolean;
  privateGame?: boolean;
  clockOffset?: number;
  aurora?: string;
  waiting?: boolean;
  asked?: boolean;
  hostName?: string;
  locked?: boolean;
  pending?: { id: string; name: string; coat: Coat }[];
  party?: import("./Activities").Party;
  invitation?: { code: string; token: string; until: number };
  revision: number;
  code: string;
  name: string;
  host: string;
  members: Member[];
};
type Pose = {
  received: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  action: string;
  id: string;
};
export const usePeers = create(() => ({ poses: {} as Record<string, Pose> }));
// Server timestamps precede delivery. Prefer the least delayed recent room
// sample so a busy frame or an out-of-order packet cannot rewind a game.
let samples: { at: number; offset: number }[] = [];
function roomOffset(serverTime: number) {
  const at = Date.now();
  samples = samples.filter((s) => at >= s.at && at - s.at < 60000).slice(-31);
  samples.push({ at, offset: serverTime - at });
  return Math.max(...samples.map((s) => s.offset));
}
export async function post(op: string, data: object) {
  const result = await fetch(api, {
    method: "POST",
    headers: {
      Authorization: await identityToken(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, ...data }),
    signal: AbortSignal.timeout(10000),
  });
  const value = await result.json();
  if (!result.ok) throw Error(value.error || "Check your session and retry.");
  if (value?.serverTime)
    value.clockOffset =
      value.revision != null
        ? roomOffset(value.serverTime)
        : value.serverTime - Date.now();
  return value;
}
export function useRooms(id: string | undefined, playing: boolean, coat: Coat) {
  const [room, set] = useState<Room>(),
    [status, statusTo] = useState("Connecting…"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [floor, enter] = useState("");
  const generation = useRef(0);
  const owner = useRef(id);
  const channel = useRef<WebSocket | null>(null);
  const inGame = useRef(playing);
  useEffect(() => {
    inGame.current = playing;
  }, [playing]);
  const code = room?.waiting ? undefined : room?.code;
  useEffect(() => enter(""), [code, id]);
  const invite = room?.waiting ? room.code : undefined;
  useEffect(() => {
    if (!invite || !room?.asked) return;
    let done = false;
    let timer = 0;
    async function check() {
      try {
        const result = await post("check", { code: invite });
        if (done) return;
        if (!result.waiting) {
          set(result);
          warn("");
          return;
        }
      } catch (e) {
        if (done) return;
        if (
          e instanceof Error &&
          /declined|expired|revoked|locked|denied|unavailable/i.test(e.message)
        ) {
          set(undefined);
          warn(e.message);
          return;
        }
        warn("Reconnecting to the host…");
      }
      timer = window.setTimeout(check, 1800);
    }
    timer = window.setTimeout(check, 900);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [invite, room?.asked]);
  useEffect(() => {
    owner.current = id;
    set(undefined);
    warn("");
  }, [id]);
  async function request(
    op:
      | "create"
      | "join"
      | "leave"
      | "renew"
      | "revoke"
      | "admit"
      | "reject"
      | "lock"
      | "unlock"
      | "remove"
      | "ask"
      | "cancel"
      | "muteAll",
    value = "",
  ) {
    if (!id || !enabled || busy) return;
    const started = generation.current;
    wait(true);
    warn("");
    try {
      const data = await post(op, {
        name: value.trim(),
        target: value,
        coat,
        code: op === "join" ? value.trim().toUpperCase() : room?.code,
      });
      if (owner.current !== id || started !== generation.current) return;
      if (op === "muteAll") return;
      set(op === "leave" || op === "cancel" ? undefined : data);
      history.replaceState(null, "", location.pathname + location.search);
      if (op === "renew") return (data as Room).invitation;
    } catch (e) {
      if (started !== generation.current) return;
      if (op === "cancel") set(undefined);
      if (
        op === "leave" &&
        e instanceof Error &&
        ["Membership required", "Room unavailable"].includes(e.message)
      )
        set(undefined);
      warn(e instanceof Error ? e.message : "Unable to connect");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!id || !code) return;
    let ready = false,
      revision = 0,
      stopped = false,
      ws: WebSocket | undefined,
      retry = 0,
      attempt = 0,
      last = 0;
    const reset = () => usePeers.setState({ poses: {} });
    function reconnect() {
      if (stopped) return;
      ready = false;
      reset();
      statusTo("Reconnecting…");
      retry = window.setTimeout(
        connect,
        Math.min(30000, 1000 * 2 ** attempt++),
      );
    }
    async function connect() {
      try {
        const { ticket } = await post("ticket", { code });
        if (stopped) return;
        const s = (ws = new WebSocket(
          socketUrl + "?ticket=" + encodeURIComponent(ticket),
        ));
        s.onopen = () => {
          last = Date.now();
          s.send('{"type":"hello"}');
        };
        s.onclose = reconnect;
        s.onmessage = (e) => {
          if (stopped || s !== ws) return;
          const data = JSON.parse(e.data);
          last = Date.now();
          if (data.wonder) {
            window.dispatchEvent(new Event("wonder-refresh"));
            return;
          }
          if (data.removed) {
            set(undefined);
            warn("The host removed you from this room.");
            return;
          }
          if (data.cheer) {
            window.dispatchEvent(
              new CustomEvent("arena-cheer", { detail: data }),
            );
            return;
          }
          if (data.snowball) {
            if (inGame.current)
              window.dispatchEvent(
                new CustomEvent("village-snowball", { detail: data }),
              );
            return;
          }
          if (data.call || data.pong) return;
          if (data.room) {
            if (data.room.revision < revision) return;
            revision = data.room.revision;
            if (data.room.serverTime)
              data.room.clockOffset = roomOffset(data.room.serverTime);
            channel.current = s;
            ready = true;
            attempt = 0;
            statusTo("Connected");
            // A late presence update must never reopen a meeting after exit.
            set((current) =>
              current &&
              current.code === code &&
              current.revision <= data.room.revision
                ? data.room
                : current,
            );
            const poses = { ...usePeers.getState().poses };
            for (const key in poses)
              if (
                !data.room.members.some((m: Member) => m.id === key && m.online)
              )
                delete poses[key];
            usePeers.setState({ poses });
          } else if (data.id)
            usePeers.setState(({ poses }) => ({
              poses: { ...poses, [data.id]: { ...data, received: Date.now() } },
            }));
        };
      } catch (e) {
        if (
          !stopped &&
          e instanceof Error &&
          e.message === "Membership required"
        ) {
          set(undefined);
          warn("Room membership ended.");
          return;
        }
        reconnect();
      }
    }
    statusTo("Connecting…");
    void connect();
    const pulse = setInterval(() => {
      if (ws?.readyState === 1) {
        if (Date.now() - last > 40000) ws.close();
        else ws.send('{"type":"ping"}');
      }
    }, 15000);
    let previous = "",
      sent = 0;
    const prune = setInterval(() => {
      const poses = { ...usePeers.getState().poses };
      for (const key in poses)
        if (Date.now() - poses[key].received > 6000) {
          delete poses[key];
          usePeers.setState({ poses });
        }
    }, 2000);
    const motion = setInterval(() => {
      if (
        !ready ||
        !inGame.current ||
        ws?.readyState !== 1 ||
        ws.bufferedAmount > 2048
      )
        return;
      const { x, y, z, heading, action } = usePlayer.getState();
      const body = JSON.stringify({ type: "move", x, y, z, heading, action });
      if (body !== previous || Date.now() - sent > 2500) {
        ws.send(body);
        previous = body;
        sent = Date.now();
      }
    }, 125);
    return () => {
      stopped = true;
      clearInterval(prune);
      clearInterval(pulse);
      clearInterval(motion);
      clearTimeout(retry);
      channel.current = null;
      ws?.close();
      reset();
    };
  }, [id, code]);
  async function act(kind: string, fields: object) {
    if (!id || !code || busy) throw Error("Room unavailable");
    wait(true);
    try {
      const updated = await post("activity", { code, kind, ...fields });
      set((current) =>
        current?.code === code && current.revision < updated.revision
          ? updated
          : current,
      );
    } finally {
      wait(false);
    }
  }
  return {
    aurora: !!code && floor === code,
    enterAurora: () => {
      if (local && code && room?.aurora) enter(code);
    },
    exitAurora: () => enter(""),
    closeMeeting: () => {
      // Drop local presence without deleting membership or shared memories.
      generation.current++;
      enter("");
      set(undefined);
      warn("");
      history.replaceState(null, "", location.pathname + location.search);
    },
    enterParty: (room: Room) => set(room),
    live(action: string, fields: object = {}) {
      if (channel.current?.readyState === 1)
        channel.current.send(
          JSON.stringify({ type: "live", code, action, ...fields }),
        );
    },
    channel,
    id,
    act,
    room,
    request,
    status,
    busy,
    error,
  };
}
