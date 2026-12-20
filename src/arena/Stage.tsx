import { Racers } from "./Racers";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useRef, useEffect } from "react";
import { Group, MathUtils } from "three";
import { arrowHeight, offset } from "../../backend/frostPhysics.mjs";
import type { Block, Run, Game } from "./model";
function Ice({
  b,
  n,
  mode,
  elapsed,
}: {
  b: Block;
  n: number;
  mode?: "cut" | "move";
  elapsed?: () => number;
}) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g || !elapsed) return;
    const t = Math.max(0, elapsed());
    if (mode === "move") {
      const d = offset(n - 1, t);
      g.position.x = b.x + (n % 2 ? d : 0);
      g.position.z = b.z + (n % 2 ? 0 : d);
    } else {
      g.position.y = n * 0.56 - 12 * (t / 1000) ** 2;
      g.rotation.z = t * 0.003;
      g.rotation.x = t * 0.002;
      g.visible = t < 1100;
    }
  });
  return (
    <group ref={ref} position={[b.x, n * 0.56, b.z]}>
      <mesh>
        <boxGeometry args={[b.w, 0.54, b.d]} />
        <meshStandardMaterial color={`hsl(${(170 + n * 12) % 360},75%,62%)`} />
      </mesh>
    </group>
  );
}
function Tower({ a, elapsed }: { a: Run; elapsed: () => number }) {
  const height = a.original ?? a.score;
  const top = a.blocks.at(-1)!;
  const focus = useRef(height * 0.56);
  useFrame(({ camera, size }, dt) => {
    focus.current = MathUtils.damp(focus.current, height * 0.56, 6, dt);
    camera.zoom = Math.min(size.width / 13, size.height / 10);
    camera.position.set(12, focus.current + 10, 12);
    camera.lookAt(0, focus.current - 0.8, 0);
    camera.updateProjectionMatrix();
  });
  return (
    <>
      {a.blocks.map((b, i) => {
        const n = height + i - a.blocks.length + 1;
        return <Ice key={n} b={b} n={n} />;
      })}
      {a.status === "Playing" && (
        <Ice b={top} n={height + 1} mode="move" elapsed={elapsed} />
      )}
      {a.cut && a.cut.w * a.cut.d > 0 && (
        <Ice
          key={"cut" + a.steps}
          b={a.cut}
          n={height + (a.steps > height ? 1 : 0)}
          mode="cut"
          elapsed={elapsed}
        />
      )}
    </>
  );
}
const launchX = 0.37,
  targetX = -0.74;
function GoldenDart() {
  return (
    <>
      <mesh position={[0.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <coneGeometry args={[0.009, 0.2, 12]} />
        <meshStandardMaterial color="#f0f1f2" />
      </mesh>
      <mesh position={[0.39, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.057, 0.02, 0.38, 20]} />
        <meshStandardMaterial color="#ffb300" emissive="#784000" />
      </mesh>
      <mesh position={[0.64, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.019, 0.01, 0.3, 12]} />
        <meshBasicMaterial color="#ffbd00" />
      </mesh>
      {[-1, 1].map((dir) => (
        <mesh
          key={dir}
          position={[0.64, dir * 0.078, 0]}
          rotation={[0, 0, -dir * 0.4]}
        >
          <boxGeometry args={[0.175, 0.13, 0.018]} />
          <meshStandardMaterial color="#ffc000" emissive="#995500" />
        </mesh>
      ))}
    </>
  );
}
function Arrow({ a, elapsed }: { a: Run; elapsed: () => number }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current!;
    const ms = elapsed(),
      last = a.hits.at(-1);
    const flight = last && ms < 340;
    const t = flight ? MathUtils.clamp(ms / 340, 0, 1) : 0;
    g.visible = !!flight || a.status === "Playing";
    const dest = last && Math.abs(last[1]) > 1 ? -2.4 : targetX;
    g.position.set(
      MathUtils.lerp(launchX, dest, t),
      flight ? last[1] : arrowHeight(ms),
      0.08,
    );
  });
  return (
    <group ref={ref}>
      <GoldenDart />
    </group>
  );
}
function Impact({ y, elapsed }: { y: number; elapsed?: () => number }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const ms = elapsed ? elapsed() - 340 : 1000;
    ref.current!.visible = ms >= 0;
    ref.current!.rotation.z =
      ms > 300 ? 0 : Math.sin(ms / 24) * 0.055 * (1 - ms / 300);
  });
  return (
    <group ref={ref} position={[targetX, y, 0.08]}>
      <mesh>
        <circleGeometry args={[0.026, 20]} />
        <meshBasicMaterial color="#37302c" />
      </mesh>
      <GoldenDart />
    </group>
  );
}
function Board({ a, elapsed }: { a: Run; elapsed: () => number }) {
  const size = useThree((s) => s.size);
  useFrame(({ camera }) => {
    camera.zoom = Math.min(size.width / 2.94, size.height / 2.7);
    camera.updateProjectionMatrix();
  });
  return (
    <>
      <Arrow a={a} elapsed={elapsed} />
      <group position={[targetX, 0, 0]} rotation={[0, 1.14, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.055]}>
          <cylinderGeometry args={[1, 1, 0.11, 112]} />
          <meshStandardMaterial color="#32323a" />
        </mesh>
        {[1, 0.93, 0.79, 0.65, 0.48, 0.35, 0.21, 0.1].map((r, i) => (
          <mesh key={r} position={[0, 0, 0.002 + i * 0.002]}>
            <circleGeometry args={[r, 112]} />
            <meshBasicMaterial color={i % 2 === 0 ? "#fff9f5" : "#f13842"} />
          </mesh>
        ))}
      </group>
      {a.hits.map(
        ([, y], i) =>
          Math.abs(y) <= 1 && (
            <Impact
              key={i}
              y={y}
              elapsed={i === a.hits.length - 1 ? elapsed : undefined}
            />
          ),
      )}
    </>
  );
}
const scenes = { tower: Tower, darts: Board };
export function Stage({
  game,
  a,
  now,
  send,
  disabled,
  spectator = false,
}: {
  game: Game;
  a: Run;
  now: () => number;
  send: (data: object) => void;
  disabled: boolean;
  spectator?: boolean;
}) {
  const Scene = game === "tower" ? scenes.tower : scenes.darts;
  const elapsed = () => (a.paused || now()) - a.at;
  function play() {
    if (
      spectator ||
      disabled ||
      a.status !== "Playing" ||
      a.paused ||
      elapsed() < (game === "tower" ? 105 : 410)
    )
      return;
    send({ action: "move", elapsed: elapsed() });
  }
  useEffect(() => {
    if (spectator) return;
    function key(e: KeyboardEvent) {
      if (
        game !== "racers" &&
        e.code === "Space" &&
        !e.repeat &&
        !(
          e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable=true]")
        )
      ) {
        e.preventDefault();
        play();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (game === "racers")
    return <Racers {...{ a, now, send, disabled, spectator }} />;
  return (
    <div
      className={"iceStage " + game}
      aria-label={
        spectator ? "Live game" : game === "tower" ? "Drop block" : "Throw dart"
      }
      onPointerDown={(e) => {
        if (spectator) return;
        if (game === "tower") e.currentTarget.setPointerCapture(e.pointerId);
        else if (e.isPrimary && e.button === 0) play();
      }}
      onPointerUp={(e) => {
        if (game === "tower" && e.isPrimary && e.button === 0) play();
      }}
    >
      <Canvas
        orthographic
        camera={{ position: [0, 0, 10], near: 0.01, far: 100 }}
        dpr={[1, 1.6]}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[4, 9, 1]} intensity={2.1} />
        <Scene a={a} elapsed={elapsed} />
      </Canvas>
    </div>
  );
}
