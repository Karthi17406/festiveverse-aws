import { rig, choreography, danceStyles } from "../photos/rig";
import { liveFace } from "../photos/liveFace";
import { DanceBar, type Controls } from "./DanceBar";
import type { RootState } from "@react-three/fiber";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useAnimations, Stars, Sparkles } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CanvasTexture,
  SRGBColorSpace,
  Group,
  Vector3,
  PointLight,
} from "three";
import { useOutfit } from "../world/outfit";
import { orbit } from "../world/camera";
import { dance } from "../rooms/dance";
import { api, type Club, type Person } from "./Clubs";
type Pose = {
  joints?: number[];
  crop?: number[];
  received?: number;
  id: string;
  x: number;
  z: number;
  heading: number;
  action: string;
};
export function useLive(club: string) {
  const [socket, set] = useState<WebSocket>(),
    [online, show] = useState<string[]>([]),
    [calling, call] = useState<string[]>([]);
  const motion = useRef<number[] | undefined>(undefined);
  const fallback = useRef(false);
  const crop = useRef<number[] | undefined>(undefined),
    face = useRef(false);
  const poses = useRef(new Map<string, Pose>());
  useEffect(() => {
    if (!club) return;
    let dead = false,
      timer = 0,
      ws: WebSocket | undefined;
    function retry() {
      if (!dead) {
        set(undefined);
        show([]);
        call([]);
        timer = window.setTimeout(connect, 2000);
      }
    }
    async function connect() {
      try {
        const { ticket } = await api("connect", { club });
        if (dead) return;
        const s = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/local/club-live?ticket=" +
            ticket,
        );
        ws = s;
        s.onopen = () => {
          if (!dead) set(s);
        };
        s.onclose = retry;
        s.onmessage = (e) => {
          if (dead) return;
          const m = JSON.parse(e.data);
          if (m.online) {
            for (const id of poses.current.keys())
              if (!m.online.includes(id)) poses.current.delete(id);
            show(m.online);
            call(m.calling);
          }
          if (m.pose)
            poses.current.set(m.pose.id, {
              ...m.pose,
              received: performance.now(),
            });
        };
      } catch {
        retry();
      }
    }
    void connect();
    return () => {
      dead = true;
      clearTimeout(timer);
      ws?.close();
      poses.current.clear();
    };
  }, [club]);
  return {
    socket,
    online,
    calling,
    motion,
    crop,
    face,
    fallback,
    poses: poses.current,
  };
}
export type Live = ReturnType<typeof useLive>;
const styles = ["Sway", "Twirl", "Bounce"];
function Avatar({
  m,
  local,
  live,
  keys,
  move,
  beat,
}: {
  m: Person;
  local: boolean;
  live: Live;
  keys: Set<string>;
  move: React.MutableRefObject<string>;
  beat?: () => number;
}) {
  const { scene, animations } = useOutfit(m.coat),
    { actions } = useAnimations(animations, scene);
  const root = useRef<Group>(null!),
    cam = useMemo(() => orbit(true), []),
    gl = useThree((s) => s.gl);
  const tag = useMemo(() => {
    const label = document.createElement("canvas");
    label.width = 512;
    label.height = 72;
    const ink = label.getContext("2d")!;
    ink.font = "bold 36px sans-serif";
    ink.textAlign = "center";
    ink.lineWidth = 7;
    ink.strokeStyle = "#10162b";
    ink.strokeText("@" + m.name, 256, 49, 500);
    ink.fillStyle = "white";
    ink.fillText("@" + m.name, 256, 49, 500);
    const map = new CanvasTexture(label);
    map.colorSpace = SRGBColorSpace;
    return map;
  }, [m.name]);
  useEffect(() => () => tag.dispose(), [tag]);
  const animate = useMemo(() => rig(scene), [scene]);
  const mask = useMemo(
    () => (beat ? liveFace(scene, m.id) : undefined),
    [scene, m.id, !!beat],
  );
  useEffect(() => () => mask?.close(), [mask]);
  const destination = useMemo(() => new Vector3(), []);
  const last = useRef(""),
    tick = useRef(0);
  useEffect(() => {
    if (local) return cam.attach(gl.domElement);
  }, [local, cam, gl]);
  useFrame(({ camera }, delta) => {
    const dt = Math.min(0.08, delta),
      g = root.current;
    let action = move.current;
    if (local) {
      const yaw = cam.rotate(dt),
        x = +keys.has("d") - +keys.has("a"),
        z = +keys.has("s") - +keys.has("w");
      if (x || z) {
        if (!beat) move.current = "Idle";
        action = keys.has("shift") ? "Run" : "Walk";
        const angle = Math.atan2(x, z) + yaw;
        g.rotation.y = angle;
        const speed = (action === "Run" ? 6 : 3) * dt;
        g.position.x = Math.max(
          -10,
          Math.min(10, g.position.x + Math.sin(angle) * speed),
        );
        g.position.z = Math.max(
          -7,
          Math.min(9, g.position.z + Math.cos(angle) * speed),
        );
      }
      if (
        beat &&
        !x &&
        !z &&
        (live.motion.current ||
          live.crop.current ||
          danceStyles.includes(action))
      )
        g.rotation.y = yaw + Math.PI;
      if (action === "Sit") {
        g.position.set(8, 0.05, 2);
        g.rotation.y = -Math.PI / 2;
      }
      cam.follow(camera, g.position, dt);
      if ((tick.current += dt) >= (beat ? 0.055 : 0.105)) {
        tick.current = 0;
        const p = {
          id: m.id,
          joints: live.motion.current?.map((n) => Math.round(n * 1000) / 1000),
          crop: live.crop.current?.map((n) => Math.round(n * 1000) / 1000),
          x: g.position.x,
          z: g.position.z,
          heading: g.rotation.y,
          action,
        };
        live.poses.set(m.id, p);
        if (live.socket?.readyState === 1 && live.socket.bufferedAmount < 8192)
          live.socket.send(JSON.stringify({ ...p, type: "pose" }));
      }
    } else {
      const p = live.poses.get(m.id);
      g.visible = !!p;
      if (!p) return;
      g.position.lerp(destination.set(p.x, 0, p.z), 1 - Math.exp(-15 * dt));
      g.rotation.y = p.heading;
      action = p.action;
    }
    const remote = live.poses.get(m.id);
    const fresh = remote && performance.now() - (remote.received || 0) < 550;
    const joints = local
      ? live.motion.current
      : fresh
        ? remote?.joints
        : undefined;
    mask?.update(local ? live.crop.current : fresh ? remote?.crop : undefined);
    const custom = beat && danceStyles.includes(action);
    const clipName = custom || joints ? "Idle" : action;
    if (last.current !== clipName) {
      for (const clip of Object.values(actions)) clip?.stop();
      (actions[clipName] || actions.Idle)?.reset().play();
      last.current = clipName;
    }
    dance(scene, {
      dance: action,
      dancingUntil: styles.includes(action) ? Infinity : 0,
    });
    if (beat)
      animate(
        joints ?? (custom ? choreography(action, beat()) : undefined),
        dt,
      );
    if (action === "Sit")
      for (const side of [-1, 1]) {
        const leg = scene.getObjectByName("thigh" + side),
          shin = scene.getObjectByName("shin" + side);
        if (shin) shin.rotation.x = 1.45;
        if (leg) leg.rotation.x = -1.45;
      }
  });
  return (
    <group
      ref={root}
      userData={{ dancer: m.id }}
      position-x={local ? (live.online.indexOf(m.id) % 4) * 2.45 : 0}
    >
      <primitive object={scene} dispose={null} />
      <sprite position={[0, 2.35, 0]} scale={[3.25, 0.46, 1]}>
        <spriteMaterial map={tag} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}
const colors: Record<string, string[]> = {
  "Neon Nightclub": ["#64ffeb", "#231341"],
  "Christmas Party": ["#ffb652", "#113530"],
  "Beach Party": ["#ffbe89", "#35658c"],
  "Birthday Party": ["#ff87bd", "#3b2352"],
  "Rooftop Party": ["#bcabff", "#15203a"],
  "Cozy Friends Lounge": ["#ffbe81", "#382622"],
};
function Skyline() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 384;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0c1124";
    ctx.fillRect(0, 0, 128, 384);
    for (let i = 0; i < 300; i++) {
      const n = Math.sin(i * 765.123);
      ctx.fillStyle = n > 0.72 ? "#ffd59b" : n > 0.48 ? "#92bbc9" : "#18233c";
      ctx.fillRect(3 + (i % 10) * 13, 4 + Math.floor(i / 10) * 13, 7, 6);
    }
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <>
      {Array.from({ length: 42 }, (_, i) => (
        <mesh
          key={i}
          position={[Math.sin(i * 2.4) * 38, -6, Math.cos(i * 2.4) * 38]}
        >
          <boxGeometry args={[4, 11 + ((i * 13) % 21), 4]} />
          <meshBasicMaterial map={texture} />
        </mesh>
      ))}
    </>
  );
}
function AuroraStage({ playing }: { playing: boolean }) {
  const bars = useRef<Group>(null!);
  const sign = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.shadowBlur = 32;
    ctx.shadowColor = "#bc68ff";
    ctx.fillStyle = "#fff6ff";
    ctx.font = "bold 95px Manrope";
    ctx.fillText("A U R O R A", 512, 131);
    ctx.shadowColor = "#54ffec";
    ctx.fillStyle = "#8cfff2";
    ctx.font = "bold 34px Manrope";
    ctx.fillText("C   L   U   B", 512, 202);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => sign.dispose(), [sign]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * (playing ? 5 : 1.2);
    bars.current.children.forEach((m, i) => {
      m.scale.y =
        0.1 +
        (0.5 + 0.5 * Math.sin(i * 0.52 + t) * Math.cos(i * 0.17 - t)) *
          (playing ? 1.25 : 0.55);
      m.position.y = m.scale.y / 2;
    });
  });
  return (
    <group>
      <mesh position={[0, 3.95, -10.6]}>
        <planeGeometry args={[8, 2]} />
        <meshBasicMaterial map={sign} transparent depthWrite={false} />
      </mesh>
      <group position={[0, 1.65, -9.95]} ref={bars}>
        {Array.from({ length: 31 }, (_, i) => (
          <mesh key={i} position-x={(i - 15) * 0.21}>
            <boxGeometry args={[0.13, 1, 0.12]} />
            <meshBasicMaterial
              color={i % 4 === 0 ? "#fb84ea" : i % 2 ? "#9387ff" : "#47ffd9"}
            />
          </mesh>
        ))}
      </group>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 5.8, 2.7, -10.6]}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} position-x={side * i * 0.48} rotation-z={side * 0.25}>
              <boxGeometry args={[0.08, 4.8, 0.07]} />
              <meshBasicMaterial color={i === 1 ? "#53ffdd" : "#fc65dd"} />
            </mesh>
          ))}
        </group>
      ))}
      <Sparkles
        count={110}
        scale={[18, 7, 14]}
        position={[0, 3, -2]}
        size={3}
        speed={0.6}
        color="#e2abff"
      />
    </group>
  );
}
function Venue({ c }: { c: Club }) {
  const [tone, bg] = colors[c.theme],
    color = c.lights || tone;
  const sample = useRef<() => number>(() => 0);
  useEffect(() => {
    const el = document.querySelector<HTMLVideoElement>(".nowPlaying video") as
      (HTMLVideoElement & { captureStream?: () => MediaStream }) | null;
    if (!el?.captureStream || !c.player?.playing || c.reactive === false)
      return;
    const ctx = new AudioContext(),
      meter = ctx.createAnalyser(),
      data = new Uint8Array(64);
    meter.fftSize = 128;
    let source: MediaStreamAudioSourceNode | undefined;
    function start() {
      if (!el?.captureStream || source) return;
      const stream = el.captureStream();
      if (!stream.getAudioTracks().length) return;
      source = ctx.createMediaStreamSource(stream);
      source.connect(meter);
      sample.current = () => {
        meter.getByteFrequencyData(data);
        return data[2] / 255;
      };
    }
    start();
    el.addEventListener("playing", start);
    return () => {
      el.removeEventListener("playing", start);
      source?.disconnect();
      void ctx.close();
      sample.current = () => 0;
    };
  }, [c.player?.key, c.player?.playing, c.reactive]);
  const light = useRef<PointLight>(null!),
    rig = useRef<Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    rig.current.rotation.y = t * 0.35;
    light.current.intensity =
      85 +
      (c.player?.playing && c.reactive !== false
        ? 120 * sample.current() + 15 * Math.sin(t * 10)
        : 0);
  });
  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 22, 85]} />
      <Stars radius={52} depth={20} count={900} />
      <hemisphereLight intensity={1.4} />
      <pointLight ref={light} color={color} position={[0, 5, 0]} />
      <directionalLight position={[5, 9, 5]} intensity={1.6} />
      <mesh position={[0, -0.14, 0]}>
        <boxGeometry args={[32, 0.24, 30]} />
        <meshStandardMaterial color="#263045" roughness={0.24} />
      </mesh>
      <Skyline />
      {c.id.startsWith("aurora:") && (
        <AuroraStage playing={!!c.player?.playing} />
      )}
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[13, 13]} />
        <meshStandardMaterial color="#11162d" roughness={0.19} />
      </mesh>
      <gridHelper position-y={0.01} args={[13, 10, color, "#446180"]} />
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation-y={(i * Math.PI) / 2}>
          <mesh position={[0, 0.015, -6.5]}>
            <boxGeometry args={[13, 0.03, 0.05]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[0, 0.17, -12]}>
            <boxGeometry args={[24, 0.32, 0.3]} />
            <meshStandardMaterial color="#111425" />
          </mesh>
          <mesh position={[0, 5.6, -12]}>
            <boxGeometry args={[24, 0.075, 0.18]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[0, 2.8, -12]}>
            <planeGeometry args={[24, 5.6]} />
            <meshBasicMaterial
              color="#699aba"
              transparent
              opacity={0.075}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 2, -9.4]}>
        <boxGeometry args={[4, 0.16, 1]} />
        <meshStandardMaterial color="#080b12" />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 1.1, 2.1, -9.4]}>
            <cylinderGeometry args={[0.45, 0.45, 0.08, 24]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[side * 7, 0.52, -2]}>
            <cylinderGeometry args={[0.8, 0.8, 0.095, 24]} />
            <meshStandardMaterial color="#784963" />
          </mesh>
          <mesh position={[side * 7, 0.25, -2]}>
            <cylinderGeometry args={[0.13, 0.25, 0.5, 12]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[side * 9, 0.08, 2]}>
            <boxGeometry args={[2.08, 0.06, 6.08]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <pointLight
            position={[side * 4, 2, -6]}
            color={side === 1 ? color : "#ff6aad"}
            intensity={45}
            distance={9}
          />
        </group>
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 9, 0.4, 2]}>
            <boxGeometry args={[2, 0.8, 6]} />
            <meshStandardMaterial color={c.furniture || "#976087"} />
          </mesh>
          <mesh position={[side * 9.9, 1.1, 2]}>
            <boxGeometry args={[0.5, 1.2, 6]} />
            <meshStandardMaterial color={c.furniture || "#976087"} />
          </mesh>
          {[-8, 0, 8].map((z) => (
            <mesh key={z} position={[side * 12, 3, z]}>
              <cylinderGeometry args={[0.08, 0.08, 6]} />
              <meshBasicMaterial color={color} />
            </mesh>
          ))}
          <mesh position={[side * 4, 1.6, -9]}>
            <boxGeometry args={[1.4, 3.2, 1.3]} />
            <meshStandardMaterial color="#101222" />
          </mesh>
          {[0.85, 2.25].map((y) => (
            <mesh key={y} position={[side * 4, y, -8.32]}>
              <torusGeometry args={[0.49, 0.045, 8, 32]} />
              <meshBasicMaterial color={color} />
            </mesh>
          ))}
          {(c.season || c.theme === "Christmas Party") && (
            <group position={[side * 7, 0, -9]}>
              {[1, 2, 3].map((y) => (
                <mesh key={y} position={[0, y, 0]}>
                  <coneGeometry args={[2 - y * 0.35, 2.5, 12]} />
                  <meshStandardMaterial color="#148273" />
                </mesh>
              ))}
              <Sparkles
                count={40}
                size={6}
                scale={[3, 5, 3]}
                position={[0, 2, 0]}
                color="gold"
              />
            </group>
          )}
        </group>
      ))}
      <mesh position={[0, 0.8, -9]}>
        <boxGeometry args={[6, 1.6, 2]} />
        <meshStandardMaterial color="#161429" />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.3 + i * 0.5, -7.97]}>
          <boxGeometry args={[5.6, 0.045, 0.05]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
      <group ref={rig}>
        <mesh position={[0, 6, 0]}>
          <icosahedronGeometry args={[0.85, 2]} />
          <meshStandardMaterial flatShading color={color} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation-y={(i * Math.PI) / 2}>
            <mesh position={[3, 3, 0]} rotation-z={0.72}>
              <coneGeometry args={[1.4, 8, 20]} />
              <meshBasicMaterial
                transparent
                opacity={0.09}
                depthWrite={false}
                color={i % 2 ? color : "#e082ff"}
              />
            </mesh>
          </group>
        ))}
      </group>
      {(c.partyUntil > c.now || c.theme === "Birthday Party") && (
        <Sparkles
          count={300}
          size={7}
          speed={4}
          scale={[18, 9, 18]}
          color={color}
        />
      )}
    </>
  );
}
export function Floor({
  c,
  live,
  id,
  stage,
  controls,
}: {
  c: Club;
  live: Live;
  id: string;
  stage?: React.RefObject<RootState | null>;
  controls?: Controls;
}) {
  const offset = useMemo(() => c.now - Date.now(), [c.now]);
  const beat = () => {
    const p = c.player,
      now = Date.now() + offset;
    const bpm =
      (
        {
          "starter-bells": 126,
          "starter-joy": 120,
          "starter-holly": 132,
          "starter-elise": 116,
          "starter-star": 110,
        } as Record<string, number>
      )[p?.key || ""] || 120;
    return p?.playing
      ? ((p.position + (now - p.at) / 1000) * bpm) / 60
      : now / 500;
  };
  const keys = useMemo(() => new Set<string>(), []),
    move = useRef("Idle"),
    [style, set] = useState("Sway");
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
        if (!(e.target instanceof HTMLInputElement))
          keys.add(e.key.toLowerCase());
      },
      up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase()),
      clear = () => keys.clear();
    function sync(e: MessageEvent) {
      const m = JSON.parse(e.data);
      if (!controls && m.group) move.current = m.group;
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    live.socket?.addEventListener("message", sync);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      live.socket?.removeEventListener("message", sync);
    };
  }, [live.socket]);
  return (
    <>
      <div className="clubStage">
        <Canvas
          onCreated={(state) => {
            if (stage) stage.current = state;
          }}
          dpr={[1, 1.4]}
          camera={{ position: [0, 4, 12], fov: 52 }}
          gl={{ preserveDrawingBuffer: true }}
        >
          <Venue c={c} />
          {stage && (
            <mesh
              name="gather"
              visible={false}
              rotation-x={-Math.PI / 2}
              position-y={0.027}
            >
              <ringGeometry args={[3.65, 3.74, 96]} />
              <meshBasicMaterial color="#ffd691" />
            </mesh>
          )}
          {c.members
            .filter((m) => m.id === id || live.online.includes(m.id))
            .map((m) => (
              <Avatar
                key={m.id}
                local={m.id === id}
                m={m}
                live={live}
                keys={keys}
                move={move}
                beat={controls ? beat : undefined}
              />
            ))}
        </Canvas>
      </div>
      <div className="clubMoves">
        {["a", "w", "s", "d"].map((k, i) => (
          <button
            key={k}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              keys.add(k);
            }}
            onLostPointerCapture={() => keys.delete(k)}
          >
            {"←↑↓→"[i]}
          </button>
        ))}
        {controls ? (
          <DanceBar controls={controls} live={live} move={move} id={id} />
        ) : (
          <>
            <select value={style} onChange={(e) => set(e.target.value)}>
              {styles.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <button onClick={() => (move.current = style)}>Dance</button>
            <button
              onClick={() =>
                live.socket?.send(
                  JSON.stringify({ type: "group", action: style }),
                )
              }
            >
              Group dance
            </button>
            <button onClick={() => (move.current = "Idle")}>Stop</button>
            <button onClick={() => (move.current = "Sit")}>Sit</button>
          </>
        )}
      </div>
    </>
  );
}
