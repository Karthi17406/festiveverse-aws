import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as T from "three";
import { ground } from "../world/layout";
import { useHunt, type Site } from "./state";

const gold = "#ffc453";
function shape(id: number) {
  const path = new T.Shape();
  if (id === 0) {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        r = i % 2 ? 0.2 : 0.46;
      if (i === 0) path.moveTo(0, r);
      else path.lineTo(Math.sin(a) * r, Math.cos(a) * r);
    }
  } else {
    path.moveTo(-0.31, -0.24);
    path.lineTo(-0.23, -0.12);
    path.quadraticCurveTo(-0.23, 0.34, 0, 0.34);
    path.quadraticCurveTo(0.23, 0.34, 0.23, -0.12);
    path.lineTo(0.31, -0.24);
  }
  path.closePath();
  return path;
}
function ObjectModel({ id }: { id: number }) {
  const outline = useMemo(() => shape(id), [id]);
  if (id === 1)
    return (
      <group>
        {[
          [0.62, 0.55, 0.6],
          [0.1, 0.57, 0.62],
          [0.64, 0.1, 0.62],
        ].map(([x, y, z], i) => (
          <mesh key={i}>
            <boxGeometry args={[x, y, z]} />
            <meshStandardMaterial color={i ? gold : "#c51845"} />
          </mesh>
        ))}
        {[-1, 1].map((k) => (
          <mesh key={k} position={[k * 0.11, 0.34, 0]} rotation-z={k * -0.6}>
            <torusGeometry args={[0.1, 0.032, 6, 14]} />
            <meshStandardMaterial color={gold} />
          </mesh>
        ))}
      </group>
    );
  if (id === 2)
    return (
      <group>
        {Array.from({ length: 6 }, (_, i) => (
          <mesh
            key={i}
            rotation-z={(i * Math.PI) / 3}
            position={[
              Math.sin((-i * Math.PI) / 3) * 0.22,
              Math.cos((i * Math.PI) / 3) * 0.22,
              0,
            ]}
            scale={[0.085, 0.26, 0.09]}
          >
            <octahedronGeometry />
            <meshStandardMaterial
              color="#bfffff"
              emissive="#137cab"
              flatShading
            />
          </mesh>
        ))}
      </group>
    );
  if (id === 4)
    return (
      <group rotation-z={-0.25}>
        {Array.from({ length: 15 }, (_, i) => {
          const a = (Math.max(0, i - 8) * Math.PI) / 6;
          return (
            <mesh
              key={i}
              position={[
                -0.14 * Math.cos(a),
                Math.min(i, 8) * 0.083 - 0.43 + 0.14 * Math.sin(a),
                0,
              ]}
            >
              <sphereGeometry args={[0.08, 8, 6]} />
              <meshStandardMaterial color={i % 2 ? "#ff2649" : "#fff9df"} />
            </mesh>
          );
        })}
      </group>
    );
  return (
    <group>
      <mesh position-z={-0.08}>
        <extrudeGeometry
          args={[
            outline,
            {
              depth: 0.16,
              bevelSize: 0.025,
              bevelThickness: 0.025,
              bevelSegments: 2,
            },
          ]}
        />
        <meshStandardMaterial
          color={gold}
          emissive="#9d5004"
          metalness={0.38}
          roughness={0.26}
        />
      </mesh>
      {id === 3 && (
        <mesh position-y={-0.28}>
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshStandardMaterial color={gold} />
        </mesh>
      )}
    </group>
  );
}
function Treasure({ site, body }: { site: Site; body: T.Object3D }) {
  const ref = useRef<T.Group>(null!),
    glow = useRef<T.MeshBasicMaterial>(null!);
  useFrame(({ clock }) => {
    const d = Math.hypot(site.x - body.position.x, site.z - body.position.z);
    ref.current.visible = d < 42;
    if (d >= 42) return;
    const t = clock.elapsedTime + site.id;
    ref.current.position.y = 1 + 0.09 * Math.sin(2 * t);
    ref.current.rotation.y = t * 0.9;
    glow.current.opacity =
      Math.max(0, 1 - d / 9) * (0.23 + 0.06 * Math.sin(4 * t));
  });
  return (
    <group position={[site.x, ground(site.x, site.z), site.z]}>
      <group ref={ref}>
        <ObjectModel id={site.id} />
        <mesh>
          <icosahedronGeometry args={[0.62, 1]} />
          <meshBasicMaterial
            ref={glow}
            transparent
            depthWrite={false}
            blending={T.AdditiveBlending}
            color={site.id === 2 ? "#94ecff" : gold}
          />
        </mesh>
      </group>
    </group>
  );
}
function Burst({ site, complete }: { site: Site; complete: boolean }) {
  const group = useRef<T.Group>(null!);
  const started = useRef(-1);
  useFrame(({ clock }) => {
    if (started.current < 0) started.current = clock.elapsedTime;
    const t = clock.elapsedTime - started.current;
    group.current.visible = t < 1.65;
    if (!group.current.visible) return;
    group.current.children.forEach((m, i) => {
      const a = i * 2.4,
        r = t * (0.8 + (i % 6) * 0.37);
      m.position.set(
        Math.sin(a) * r,
        (2 + (i % 7) * 0.58) * t - 3.6 * t * t,
        Math.cos(a) * r,
      );
      m.rotation.z = a + t * 5;
      m.scale.setScalar(1 - t / 1.65);
    });
  });
  return (
    <group position={[site.x, ground(site.x, site.z) + 1.6, site.z]}>
      <group ref={group}>
        {Array.from({ length: complete ? 48 : 18 }, (_, i) => (
          <mesh key={i}>
            <octahedronGeometry args={[0.065]} />
            <meshBasicMaterial color={[gold, "#fff7b0", "#a8ffff"][i % 3]} />
          </mesh>
        ))}
      </group>
      <Html center zIndexRange={[3, 2]} style={{ pointerEvents: "none" }}>
        <div className="huntXP">+10 XP</div>
      </Html>
    </group>
  );
}
export function Treasures({ body }: { body: T.Object3D }) {
  const { name, data, sites, win } = useHunt();
  const tag = useRef<T.Group>(null!);
  useFrame(() => tag.current.position.copy(body.position));
  return (
    <>
      <group ref={tag}>
        {name && data && (
          <Html
            center
            position={[0, 2.24, 0]}
            zIndexRange={[2, 1]}
            style={{ pointerEvents: "none" }}
          >
            <div className="huntName">
              {name} · Lv {data.level}
            </div>
          </Html>
        )}
      </group>
      {sites.map((s) => (
        <Treasure key={s.id} site={s} body={body} />
      ))}
      {win && <Burst key={win.id} site={win} complete={!sites.length} />}
    </>
  );
}
