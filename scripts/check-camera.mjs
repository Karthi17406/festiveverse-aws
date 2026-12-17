// Run with Node 24+ from the project root. Exercise the actual TS camera
// without a renderer so every frame can be checked at a fixed timestep.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { PerspectiveCamera, Vector3 } from "three";
registerHooks({
  resolve(id, ctx, next) {
    return next(id === "./layout" ? "./layout.ts" : id, ctx);
  },
});
const { orbit } = await import("../src/world/camera.ts");
const { block, resetColliders, ground } =
  await import("../src/world/layout.ts");
const camera = new PerspectiveCamera(50, 0.8, 0.12, 9500),
  p = new Vector3(0, 0.025, 76),
  pivot = new Vector3();
const view = orbit(),
  canvas = new EventTarget();
canvas.setPointerCapture = () => {};
let detach = view.attach(canvas);
function frame() {
  view.rotate(1 / 60);
  view.follow(camera, p, 1 / 60);
  assert.equal(camera.fov, 50);
  assert.equal(camera.zoom, 1);
  assert.ok(
    camera.position.y >= ground(camera.position.x, camera.position.z) + 0.3,
  );
  return camera.position.distanceTo(pivot.copy(p).setY(p.y + 1.14));
}
function check(d) {
  const actual = frame();
  assert.ok(Math.abs(actual - d) < 0.001, `actual ${actual} expected ${d}`);
}
function settle() {
  for (let i = 0; i < 180; i++) frame();
}
function send(name, data = {}) {
  const event = Object.assign(
    new Event(name, { cancelable: true }),
    { pointerId: 3, button: 0, clientX: 0, clientY: 0, deltaX: 0, deltaY: 0 },
    data,
  );
  canvas.dispatchEvent(event);
  if (name === "wheel" || name.startsWith("gesture"))
    assert.ok(event.defaultPrevented);
}
check(14);
// Measure normalized screen height independent of changing character animation.
function projectedHeight() {
  camera.updateMatrixWorld();
  const top = p.clone();
  top.y += 1.85;
  return top.project(camera).y - p.clone().project(camera).y;
}
const baseline = projectedHeight();
send("pointerdown");
for (let i = 0; i <= 3600; i++) {
  send("pointermove", { clientX: (i * Math.PI) / 180 / 0.006 });
  check(14);
  assert.ok(Math.abs(projectedHeight() - baseline) < 1e-6);
}
send("pointermove");
send("pointerup");
settle();
send("pointerdown");
send("pointermove", { clientY: -41 });
settle();
check(14);
block(6.92, 78, 0.45, 0.45, 3.8);
send("pointermove", { clientX: -215 });
settle();
check(14);
send("pointermove");
send("lostpointercapture");
resetColliders();
settle();
check(14);
send("wheel", { deltaY: 200 });
settle();
check(17);
for (const speed of [4.2, 8, 0, -8, -4.2]) {
  for (let i = 0; i < 100; i++) {
    p.z += speed / 60;
    p.y = 0.025 + Math.max(0, Math.sin((i * Math.PI) / 50));
    check(17);
  }
}
send("pointerdown");
send("wheel", { deltaY: -120 });
for (let i = 0; i <= 720; i++) {
  send("pointermove", {
    clientX: (i * Math.PI) / 180 / 0.006,
    clientY: 175 * Math.sin(i / 40),
  });
  check(17);
}
send("pointermove", { clientY: -1000 });
send("pointermove", { clientY: -959 });
send("lostpointercapture");
settle();
check(17);
detach();
detach = view.attach(canvas);
check(17);
send("wheel", { deltaY: 4, deltaX: 110 });
check(17);
send("wheel", { deltaY: -100 });
settle();
check(15.5);
send("wheel", { deltaY: -25, ctrlKey: true });
settle();
check(13.5);
send("gesturestart");
send("gesturechange", { scale: 1.5 });
send("gesturechange", { scale: 1.5 });
send("gestureend");
settle();
check(9);
block(0, p.z + 6, 10, 1, 22);
settle();
let previous = frame();
assert.ok(previous < 5.5);
resetColliders();
for (let i = 0; i < 180; i++) {
  const current = frame();
  assert.ok(current >= previous - 1e-8 && current <= 9.0001);
  previous = current;
}
check(9);
send("wheel", { deltaY: 2000 });
settle();
check(19);
// Regression: at the gate, the ray crosses a lamp behind the avatar.
// Neither the rendered distance nor the preferred radius should dip.
block(3.2, 81, 0.36, 0.36, 3.4);
send("pointerdown");
send("gesturestart");
send("gesturechange", { scale: 2 });
send("gestureend");
send("pointermove", { clientY: -41 });
settle();
for (let i = 0; i <= 360; i++) {
  send("pointermove", { clientX: (i * Math.PI) / 180 / 0.006, clientY: -41 });
  check(19);
}
send("pointermove");
send("pointerup");
settle();
check(19);
resetColliders();

send("wheel", { deltaY: -2000 });
settle();
check(3.4);
detach();
console.log("Camera regression checks passed");
