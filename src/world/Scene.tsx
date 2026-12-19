import type { Coat } from "./outfit";
import { Sky } from "./Sky";
import { Lighting } from "./Lighting";
import { useGLTF } from "@react-three/drei";
import { Mesh, Texture } from "three";
import { Explorer } from "./Explorer";
import { usePlayer } from "./player";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";

import { village } from "./village";
import {
  Points,
  BufferGeometry,
  Float32BufferAttribute,
  PointsMaterial,
} from "three";
export function Scene({
  dancer,
  coat,
  entered,
  ready,
}: {
  dancer?: import("../rooms/useRooms").Member;
  coat: Coat;
  entered: boolean;
  ready: () => void;
}) {
  useGLTF("/robin.glb");

  const square = useMemo(() => village(true), []);
  const quality = usePlayer((s) => s.quality);
  const snow = useMemo(
    () =>
      new Points(
        new BufferGeometry().setAttribute(
          "position",
          new Float32BufferAttribute(
            Array.from(
              { length: 5100 },
              (_, i) =>
                Math.random() * [42, 20, 36][i % 3] - [21, 0, 16][i % 3],
            ),
            3,
          ),
        ),
        new PointsMaterial({ size: 0.042, transparent: true, opacity: 0.8 }),
      ),
    [],
  );
  useEffect(
    () => () => {
      for (const group of [square, snow]) {
        group.traverse((o) => {
          if (!(o instanceof Mesh || o instanceof Points)) return;
          o.geometry.dispose();
          for (const mat of Array.isArray(o.material)
            ? o.material
            : [o.material]) {
            for (const texture of Object.values(mat))
              if (texture instanceof Texture) texture.dispose();
            mat.dispose();
          }
          if ("isInstancedMesh" in o) o.dispose();
        });
      }
    },
    [square, snow],
  );
  useEffect(() => {
    const id = requestAnimationFrame(ready);
    return () => cancelAnimationFrame(id);
  }, [ready]);
  useFrame(({ camera, clock }, delta) => {
    if (!entered) return;
    const t = clock.elapsedTime;
    snow.position.copy(camera.position);
    snow.position.y -= 6;
    snow.geometry.setDrawRange(0, [600, 1100, 1500, 1700][quality]);
    const p = snow.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, (p.getY(i) + 20 - delta * (0.5 + (i % 7) * 0.11)) % 20);
      p.setX(i, p.getX(i) + delta * 0.23 * Math.sin(t + i));
    }
    p.needsUpdate = true;
  });
  if (!entered) return null;
  return (
    <>
      <Lighting entered={entered} />
      <primitive object={square} />
      {entered && <Explorer dancer={dancer} coat={coat} square={square} />}
      <primitive object={snow} />
      <Sparkles
        count={160}
        position={[0, 4, 3]}
        scale={[11, 8, 6]}
        color="#ffd561"
        size={4}
        speed={0.7}
      />
      <Sky />
    </>
  );
}
