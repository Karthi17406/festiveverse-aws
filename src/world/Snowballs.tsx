import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Snowflake } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Group, Vector3 } from "three";
import type { Social } from "../rooms/Activities";
import { usePeers } from "../rooms/useRooms";
import { usePlayer } from "./player";
import "./snowballs.css";

const range = 18;
function position(key: string, self: string) {
  const pose = usePeers.getState().poses[key];
  const p =
    key === self
      ? usePlayer.getState()
      : pose && Date.now() - pose.received < 5500
        ? pose
        : null;
  return p && new Vector3(p.x, p.y + 1.25, p.z);
}
function closest(s: Social) {
  if (!s.id || s.channel.current?.readyState !== 1) return;
  const origin = position(s.id, s.id)!;
  let best = range,
    target;
  for (const m of s.room?.members ?? []) {
    if (m.id === s.id || !m.online) continue;
    const distance = position(m.id, s.id)?.distanceTo(origin);
    if (distance !== undefined && distance <= best) {
      best = distance;
      target = m;
    }
  }
  return target;
}
export function SnowButton({ social }: { social: Social }) {
  const [target, setTarget] = useState(() => closest(social));
  const [cooling, cool] = useState(false);
  const until = useRef(0);
  function toss() {
    const peer = closest(social);
    if (
      !peer ||
      performance.now() < until.current ||
      usePlayer.getState().panel ||
      document.querySelector("dialog[open],.clubShell")
    )
      return;
    social.channel.current?.send(
      JSON.stringify({ type: "snowball", to: peer.id }),
    );
    until.current = performance.now() + 1500;
    cool(true);
  }
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTarget(closest(social));
      if (performance.now() >= until.current) cool(false);
    }, 180);
    function key(e: KeyboardEvent) {
      if (
        e.code !== "KeyF" ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      toss();
    }
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
    };
  }, [social]);
  return target ? (
    <button
      className="snowToss"
      aria-label={"Throw snowball at " + target.name}
      title={"Throw at " + target.name + " (F)"}
      disabled={cooling}
      onClick={toss}
    >
      <Snowflake size={21} />
      <span>{target.name}</span>
      <kbd>F</kbd>
    </button>
  ) : null;
}

type Shot = {
  from: Vector3;
  to: Vector3;
  start: number;
  duration: number;
  target: string;
};
export function Snowballs({ id }: { id: string }) {
  const [shots, update] = useState<Shot[]>([]);
  useEffect(() => {
    function receive(e: Event) {
      const { from, to } = (e as CustomEvent).detail;
      const a = position(from, id),
        b = position(to, id);
      if (!a || !b || a.distanceTo(b) > range + 2) return;
      const shot = {
        from: a,
        to: b,
        start: performance.now(),
        duration: 420 + 26 * a.distanceTo(b),
        target: to,
      };
      update((prev) => [...prev, shot]);
    }
    window.addEventListener("village-snowball", receive);
    return () => window.removeEventListener("village-snowball", receive);
  }, [id]);
  return shots.map((s) => (
    <Flight
      key={s.start + "-" + s.target}
      shot={s}
      id={id}
      done={() => update((prev) => prev.filter((v) => v !== s))}
    />
  ));
}
function Flight({
  shot: s,
  id,
  done,
}: {
  shot: Shot;
  id: string;
  done: () => void;
}) {
  const ball = useRef<Group>(null!),
    powder = useRef<Group>(null!);
  const [hit, setHit] = useState(false);
  const landed = useRef(false);
  useFrame(() => {
    const elapsed = performance.now() - s.start;
    const t = elapsed / s.duration;
    if (t < 1) {
      ball.current.position.lerpVectors(s.from, s.to, t);
      ball.current.position.y +=
        4 * t * (1 - t) * (0.6 + 0.000001 * s.duration ** 2);
      return;
    }
    if (!landed.current) {
      landed.current = true;
      ball.current.visible = false;
      const target = position(s.target, id);
      setHit(!!target && target.distanceTo(s.to) < 1.15);
    }
    const u = (elapsed - s.duration) / 800;
    if (u >= 1) {
      done();
      return;
    }
    powder.current.visible = true;
    powder.current.children.forEach((flake, i) => {
      const angle = i * 2.4,
        r = (0.6 + (i % 5) * 0.35) * u;
      flake.position.set(
        Math.cos(angle) * r,
        (1.4 + (i % 7) * 0.5) * u - 3.6 * u * u,
        Math.sin(angle) * r,
      );
      flake.scale.setScalar(1 - u);
    });
  });
  return (
    <>
      <group ref={ball} position={s.from}>
        <mesh>
          <sphereGeometry args={[0.18, 16, 12]} />
          <meshStandardMaterial
            color="#f7ffff"
            emissive="#9ad8ff"
            emissiveIntensity={0.55}
          />
        </mesh>
      </group>
      <group ref={powder} visible={false} position={s.to}>
        {Array.from({ length: 22 }, (_, i) => (
          <mesh key={i}>
            <icosahedronGeometry args={[0.05 + (i % 4) * 0.025]} />
            <meshBasicMaterial color={i % 3 ? "white" : "#acf1ff"} />
          </mesh>
        ))}
      </group>
      {hit && (
        <Html
          center
          position={[s.to.x, s.to.y + 1.45, s.to.z]}
          zIndexRange={[4, 3]}
          style={{ pointerEvents: "none" }}
        >
          <span className="snowSplat">Splat!</span>
        </Html>
      )}
    </>
  );
}
