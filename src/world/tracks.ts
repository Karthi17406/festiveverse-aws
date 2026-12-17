import * as T from "three";
import { ground } from "./layout";
export function tracks() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.shadowBlur = 6;
  ctx.shadowColor = "white";
  ctx.beginPath();
  ctx.roundRect(11, 6, 42, 72, 19);
  ctx.roundRect(15, 86, 34, 34, 8);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = 0.45;
  for (let j = 0; j < 10; j++) ctx.fillRect(14, j * 11 + 13, 36, 4);
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(0.21, 0.39).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      color: "#243960",
      opacity: 0.61,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    96,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  let index = 0,
    phase = -1;
  const last = new T.Vector3(),
    obj = new T.Object3D();
  function step(p: T.Vector3, yaw: number, cycle: number) {
    const foot = Math.floor(cycle * 2);
    if (foot === phase || last.distanceToSquared(p) < 0.1) return;
    last.copy(p);
    phase = foot;
    const side = foot % 2 ? 0.12 : -0.12,
      x = p.x + side * Math.cos(yaw),
      z = p.z - side * Math.sin(yaw);
    obj.position.set(x, ground(x, z) + 0.026, z);
    const normal = new T.Vector3(
      ground(x - 0.1, z) - ground(x + 0.1, z),
      0.2,
      ground(x, z - 0.1) - ground(x, z + 0.1),
    ).normalize();
    obj.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, normal);
    obj.rotateY(yaw + side * 0.6);
    obj.updateMatrix();
    mesh.setMatrixAt(index++ % 96, obj.matrix);
    mesh.count = Math.min(index, 96);
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    step,
    mesh,
    dispose() {
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
      mesh.dispose();
    },
  };
}
