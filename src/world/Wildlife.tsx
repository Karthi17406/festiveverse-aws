import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import { ground, road, clearing } from "./layout";
import { noise } from "./alps";
import { usePlayer } from "./player";

function meadow() {
  const root = new T.Group();
  const grass = new T.BufferGeometry(),
    v: number[] = [];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4,
      h = 0.25 + 0.33 * Math.sin(i * 4) ** 2;
    const x = 0.17 * Math.cos(a),
      z = 0.17 * Math.sin(a);
    v.push(
      x - 0.022,
      0,
      z - 0.017,
      x + 0.022,
      0,
      z + 0.017,
      x * 1.56,
      h,
      z * 1.52,
    );
  }
  grass.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  const wind = { value: 0 };
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.wind = wind;
    s.vertexShader =
      "uniform float wind;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
   float phase=instanceMatrix[3].x*.48+instanceMatrix[3].z*.26;
   transformed.x+=position.y*position.y*(.29*sin(wind*1.6+phase)+.09*sin(wind*3.1+phase*.7));`,
      );
  };
  let seed = 714;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const patches = new Map<string, T.Matrix4[]>();
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 810 - 405,
      z = rand() * 810 - 405;
    if (
      noise(x / 28, z / 28) < 0.48 ||
      Math.hypot(x, z) < 23 ||
      road(x, z) < 5 ||
      clearing(x, z)
    )
      continue;
    const key = Math.floor(x / 84) + "," + Math.floor(z / 84);
    if (!patches.has(key)) patches.set(key, []);
    for (let j = 0; j < 15; j++) {
      const u = x + rand() * 6 - 3,
        w = z + rand() * 6 - 3,
        y = ground(u, w);
      if (y < -0.2 || road(u, w) < 4.3) continue;
      const size = 0.45 + rand() * 0.94;
      patches.get(key)!.push(
        new T.Matrix4()
          .makeRotationY(rand() * 6.28)
          .scale(new T.Vector3(size, size, size))
          .setPosition(u, y - 0.05, w),
      );
    }
  }
  for (const matrices of patches.values()) {
    if (!matrices.length) continue;
    const center = new T.Vector3().setFromMatrixPosition(matrices[0]);
    const lod = new T.LOD(),
      tufts = new T.InstancedMesh(grass, material, matrices.length);
    lod.position.copy(center);
    matrices.forEach((m, i) => {
      tufts.setMatrixAt(
        i,
        new T.Matrix4()
          .makeTranslation(-center.x, -center.y, -center.z)
          .multiply(m),
      );
      tufts.setColorAt(
        i,
        new T.Color("#987956").lerp(new T.Color("#435344"), rand()),
      );
    });
    lod.addLevel(tufts, 0);
    lod.addLevel(new T.Group(), 183, 0.12);
    root.add(lod);
  }
  root.userData.wind = wind;
  return root;
}
export function plantMeadows(root: T.Group) {
  const field = meadow();
  root.add(field);
  root.userData.grass = field;
}

export function Wildlife() {
  const birds = useRef<T.InstancedMesh>(null!);
  const pose = useMemo(() => new T.Object3D(), []);
  const quality = usePlayer((s) => s.quality);
  const wing = useMemo(() => {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [
          0, 0, -0.35, 0, 0, 0.37, 0.62, 0.08, 0.12, 0.62, 0.08, 0.12, 0, 0,
          -0.35, 0.54, 0.09, -0.18, 0.54, 0.09, -0.18, 0.62, 0.08, 0.12, 1.03,
          0.04, 0.38,
        ],
        3,
      ),
    );
    return g;
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < 21; i++) {
      const flock = Math.floor(i / 7),
        k = i % 7,
        side = k % 2 ? 1 : -1;
      const a = t * 0.052 + flock * 2.1 - k * 0.027;
      const r = 119 + side * k * 2.6;
      pose.position.set(
        Math.sin(a) * r,
        37 + 5 * flock + 2 * Math.sin(t * 0.5 + i) + 0.5 * k,
        Math.cos(a) * r,
      );
      const flap =
        0.14 +
        0.46 * Math.sin(12 * t + i) * Math.max(0, Math.sin(t * 0.86 + i));
      for (let j = 0; j < 2; j++) {
        pose.rotation.set(0, a - Math.PI / 2, j ? Math.PI - flap : flap, "YXZ");
        pose.updateMatrix();
        birds.current.setMatrixAt(2 * i + j, pose.matrix);
      }
    }
    birds.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={birds}
      args={[wing, undefined, 42]}
      count={quality === 0 ? 14 : 42}
      frustumCulled={false}
    >
      <meshBasicMaterial color="#374152" side={T.DoubleSide} />
    </instancedMesh>
  );
}
