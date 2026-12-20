import { Treasures } from "../hunt/Treasures";
import { dance } from "../rooms/dance";
import { useOutfit, type Coat } from "./outfit";
import { Wildlife } from "./Wildlife";
import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { character, controls, usePlayer } from "./player";
import * as T from "three";
useGLTF.preload("/robin.glb");
export function Explorer({
  dancer,
  square,
  coat,
}: {
  dancer?: import("../rooms/useRooms").Member;
  square: T.Group;
  coat: Coat;
}) {
  const { scene, animations } = useOutfit(coat);
  const { gl, setDpr } = useThree();
  const actor = useMemo(
    () => character(scene, animations),
    [scene, animations],
  );
  const quality = usePlayer((s) => s.quality);
  const smoke = useMemo(() => {
    const coords = square.userData.chimneys as number[];
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(Array(9).fill(coords).flat(), 3),
    );
    return new T.Points(
      g,
      new T.PointsMaterial({
        size: 0.62,
        color: "#ffedf5",
        opacity: 0.09,
        transparent: true,
        depthWrite: false,
        map: new T.CanvasTexture(puff()),
      }),
    );
  }, [square]);
  useEffect(() => {
    const off = controls(gl.domElement, actor.view);
    return () => {
      off();
      actor.dispose();
      smoke.geometry.dispose();
      smoke.material.map?.dispose();
      smoke.material.dispose();
      setDpr(Math.min(1.4, devicePixelRatio));
    };
  }, [actor, gl, smoke, setDpr]);
  const budget = useMemo(
    () => ({
      frames: 0,
      elapsed: 0,
      ratio: Math.min(devicePixelRatio, [0.78, 1, 1.35, 1.75][quality]),
    }),
    [quality],
  );
  useEffect(() => setDpr(budget.ratio), [budget, setDpr]);
  useFrame(({ camera, clock }, delta) => {
    const t = clock.elapsedTime;
    actor.update(camera, Math.min(0.085, delta));
    dance(scene, dancer);
    square.userData.wind.value = t;
    square.userData.observer.value.copy(actor.body.position);
    square.userData.grass.userData.wind.value = t;
    square.userData.grass.visible = quality > 0;
    const pos = smoke.geometry.attributes.position,
      src = square.userData.chimneys;
    for (let i = 0; i < pos.count; i++) {
      const k = (i * 3) % src.length,
        a = (t * 0.34 + i * 0.618) % 1;
      pos.setXYZ(
        i,
        src[k] + a * a * 1.8,
        src[k + 1] + a * 3,
        src[k + 2] + 0.23 * Math.sin(t + i),
      );
    }
    pos.needsUpdate = true;
    budget.frames++;
    if ((budget.elapsed += delta) > 1.5) {
      const fps = Math.round(budget.frames / budget.elapsed);
      usePlayer.setState({ fps });
      budget.frames = budget.elapsed = 0;
      budget.ratio = T.MathUtils.clamp(
        budget.ratio + (fps < 38 ? -0.1 : fps > 56 ? 0.05 : 0),
        0.65,
        Math.min(devicePixelRatio, [0.78, 1, 1.35, 1.75][quality]),
      );
      setDpr(budget.ratio);
    }
  });
  return (
    <>
      <Wildlife />
      <Treasures body={actor.body} />
      <primitive object={actor.body} />
      <primitive object={actor.shadow} />
      <primitive object={actor.footprints} />
      {quality > 0 && <primitive object={smoke} />}
    </>
  );
}
function puff() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!,
    gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "white");
  gradient.addColorStop(1, "transparent");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}
