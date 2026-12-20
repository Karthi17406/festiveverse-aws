import { tracks } from "./tracks";
import * as T from "three";
import { create } from "zustand";
import { blocked, ground, places, nearby } from "./layout";
import { orbit } from "./camera";
const walkSpeed = 5.5;
export const keys = new Set<string>();
export const jump = () => keys.add("Space");
const spawn = {
  x: 0,
  z: 76,
  y: 0,
  heading: 0,
  cameraYaw: 0,
  action: "Idle",
  near: "",
};
export const usePlayer = create(() => ({
  ...spawn,
  quality: 1,
  panel: "",
  fps: 0,
}));
export const panel = (name: string) => {
  keys.clear();
  usePlayer.setState({ panel: name });
};
export function interact() {
  const { near } = usePlayer.getState();
  if (near) panel(near);
}
export function controls(
  canvas: HTMLCanvasElement,
  view: ReturnType<typeof orbit>,
) {
  const detach = view.attach(canvas);
  // A tournament invitation can open the arena while the village mounts.
  usePlayer.setState(({ panel }) => ({
    ...spawn,
    panel: panel === "Frost Arena" ? panel : "",
  }));
  function press(e: KeyboardEvent) {
    if (e.repeat || document.querySelector(".clubShell")) return;
    if (e.code === "Escape") return panel("");
    if (usePlayer.getState().panel) return;
    if (e.code === "KeyE") return interact();
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    keys.add(e.code);
  }
  const release = (e: KeyboardEvent) =>
    e.code !== "Space" && keys.delete(e.code);
  const clear = () => keys.clear();
  window.addEventListener("keydown", press);
  window.addEventListener("keyup", release);
  window.addEventListener("blur", clear);
  return () => {
    detach();
    clear();
    window.removeEventListener("keydown", press);
    window.removeEventListener("keyup", release);
    window.removeEventListener("blur", clear);
  };
}
export function character(body: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(body),
    view = orbit();
  const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
  actions.get("Walk")?.setEffectiveTimeScale(walkSpeed / 2);
  actions.get("Run")?.setEffectiveTimeScale(1.48);
  const v = new T.Vector3(),
    desired = new T.Vector3(),
    p = body.position;
  p.set(0, 0, 76);
  body.scale.setScalar(0.955);
  const trail = tracks();
  body.rotation.y = 0;
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.42, 24),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.28,
      color: "#152139",
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  let vy = 0,
    jumpHeight = 0,
    previous = "",
    tick = 0;
  function update(camera: T.Camera, dt: number) {
    const yaw = view.rotate(dt);
    const down = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
    desired
      .set(
        down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft"),
        0,
        down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp"),
      )
      .normalize()
      .multiplyScalar(down("ShiftLeft", "ShiftRight") ? 8 : walkSpeed)
      .applyAxisAngle(T.Object3D.DEFAULT_UP, yaw);
    v.lerp(desired, 1 - Math.exp(-12 * dt));
    const oldX = p.x,
      oldZ = p.z;
    const steps = Math.ceil(dt * 60);
    for (let i = 0; i < steps; i++) {
      const dx = (v.x * dt) / steps,
        dz = (v.z * dt) / steps;
      if (!blocked(p.x + dx, p.z)) p.x += dx;
      if (!blocked(p.x, p.z + dz)) p.z += dz;
    }
    const speed = Math.hypot(p.x - oldX, p.z - oldZ) / Math.max(dt, 0.001),
      angle = speed > 0.1 ? Math.atan2(-v.x, -v.z) : body.rotation.y;
    const turn = Math.atan2(
      Math.sin(angle - body.rotation.y),
      Math.cos(angle - body.rotation.y),
    );
    body.rotation.y += turn * (1 - Math.exp(-13 * dt));
    if (keys.delete("Space") && !jumpHeight) vy = 5.6;
    vy -= 13 * dt;
    jumpHeight = Math.max(0, jumpHeight + vy * dt);
    const floor = ground(p.x, p.z);
    if (!jumpHeight) vy = 0;
    else
      for (const b of nearby(p.x, p.z)) {
        if (
          b.min.y > floor + 2 &&
          p.x > b.min.x - 0.24 &&
          p.x < b.max.x + 0.24 &&
          p.z > b.min.z - 0.24 &&
          p.z < b.max.z + 0.24 &&
          jumpHeight > b.min.y - floor - 2
        ) {
          jumpHeight = b.min.y - floor - 2;
          vy = Math.min(0, vy);
        }
      }
    p.y = floor + jumpHeight + 0.025;
    view.follow(camera, p, dt);
    shadow.position.set(p.x, floor + 0.06, p.z);
    const action = jumpHeight
      ? "Jump"
      : Math.abs(turn) > 1
        ? "Turn"
        : speed > walkSpeed + 0.5
          ? "Run"
          : speed > 0.18
            ? "Walk"
            : "Idle";
    if (action !== previous) {
      actions.get(previous)?.fadeOut(0.14);
      actions.get(action)?.reset().fadeIn(0.14).play();
      previous = action;
    }
    mixer.update(dt);
    const active = actions.get(action);
    if (active && (action === "Run" || action === "Walk"))
      trail.step(p, body.rotation.y, active.time / active.getClip().duration);
    if ((tick += dt) > 0.066) {
      tick = 0;
      const near =
        places.find((l) => Math.hypot(l.x - p.x, l.z - p.z) < 13)?.name ??
        (Math.hypot(p.x, p.z) < 8 ? "Christmas Plaza" : "");
      usePlayer.setState({
        x: p.x,
        z: p.z,
        y: p.y,
        heading: body.rotation.y,
        cameraYaw: yaw,
        action,
        near,
      });
    }
  }
  return {
    view,
    body,
    shadow,
    footprints: trail.mesh,
    update,
    dispose() {
      trail.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(body);
      shadow.geometry.dispose();
      shadow.material.dispose();
    },
  };
}
