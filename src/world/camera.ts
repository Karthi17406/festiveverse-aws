import { Box3, Camera, MathUtils, Ray, Vector3 } from "three";
import { ground, solids } from "./layout";

const MIN_DISTANCE = 3.4,
  MAX_DISTANCE = 19;
const clampDistance = (d: number) =>
  MathUtils.clamp(d, MIN_DISTANCE, MAX_DISTANCE);
function converge(current: number, target: number, rate: number, dt: number) {
  const value = MathUtils.damp(current, target, rate, dt);
  return Math.abs(value - target) < 0.0001 ? target : value;
}

export function orbit(indoor = false) {
  const ray = new Ray(),
    hit = new Vector3(),
    box = new Box3();
  const target = ray.origin;
  const input = { yaw: 0, pitch: 0.125, radius: 14 };
  let yaw = input.yaw,
    pitch = input.pitch;
  // Only input handlers change input.radius. Obstructions affect the boom, never the lens.
  let zoom = input.radius,
    boom = zoom;

  function attach(canvas: HTMLCanvasElement) {
    let id = -1,
      x = 0,
      y = 0,
      pinchStart: number | null = null;
    function start(e: PointerEvent) {
      if (id !== -1 || e.button !== 0 || pinchStart !== null) return;
      id = e.pointerId;
      canvas.setPointerCapture(id);
      x = e.clientX;
      y = e.clientY;
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== id) return;
      if (pinchStart === null) {
        input.yaw -= (e.clientX - x) * 0.006;
        input.pitch = MathUtils.clamp(
          input.pitch + (e.clientY - y) * 0.005,
          -0.08,
          1.12,
        );
      }
      x = e.clientX;
      y = e.clientY;
    }
    function end(e: PointerEvent) {
      if (e.pointerId === id) id = -1;
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (pinchStart !== null || id !== -1 || !e.deltaY) return;
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      input.radius = clampDistance(
        input.radius + e.deltaY * unit * (e.ctrlKey ? 0.08 : 0.015),
      );
    }
    // Safari emits cumulative GestureEvent.scale. Chromium uses Ctrl+wheel.
    function gesture(e: Event) {
      e.preventDefault();
      if (id !== -1) return;
      if (e.type === "gesturestart") pinchStart = input.radius;
      else if (e.type === "gestureend") pinchStart = null;
      else if (
        pinchStart !== null &&
        "scale" in e &&
        typeof e.scale === "number" &&
        e.scale > 0
      )
        input.radius = clampDistance(pinchStart / e.scale);
    }
    const controller = new AbortController();
    const options = { passive: false, signal: controller.signal };
    canvas.addEventListener("pointerdown", start, options);
    canvas.addEventListener("pointermove", move, options);
    canvas.addEventListener("lostpointercapture", end, options);
    canvas.addEventListener("pointercancel", end, options);
    canvas.addEventListener("pointerup", end, options);
    canvas.addEventListener("wheel", wheel, options);
    for (const name of ["gesturestart", "gesturechange", "gestureend"])
      canvas.addEventListener(name, gesture, options);
    return () => controller.abort();
  }

  function rotate(dt: number) {
    yaw = converge(yaw, input.yaw, 17, dt);
    pitch = converge(pitch, input.pitch, 17, dt);
    return yaw;
  }

  const endpoint = new Vector3();
  function clearance(angle: number, range: number) {
    ray.direction.setFromSphericalCoords(1, Math.PI / 2 - angle, yaw);
    ray.at(range, endpoint);
    let limit = range;
    for (const b of solids) {
      if (b.distanceToPoint(target) > limit + 0.4) continue;
      box.copy(b).expandByScalar(0.12);
      // A post crossing the sightline is not a wall. Keep the lens outside
      // its padded bounds, but allow the orbit to pass behind it.
      const narrow = b.max.x - b.min.x <= 2.5 && b.max.z - b.min.z <= 2.5;
      const overhead = b.min.y > target.y + 0.85;
      if ((narrow || overhead) && !box.containsPoint(endpoint)) continue;
      if (!box.containsPoint(target) && ray.intersectBox(box, hit))
        limit = Math.min(limit, hit.distanceTo(target));
    }
    return limit;
  }

  // Resolve ground clearance by changing elevation on the orbit sphere, not its radius.
  function terrainPitch(range: number) {
    let angle = pitch;
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    for (let d = 0.35; d < range + 0.35; d += 0.35) {
      const r = Math.min(d, range);
      const rise =
        ground(target.x + sx * r, target.z + sz * r) + 0.36 - target.y;
      angle = Math.max(angle, Math.atan2(rise, r));
    }
    return angle;
  }

  function follow(camera: Camera, p: Vector3, dt: number) {
    // Player velocity already has damping. Filtering this position again makes
    // the orbit centre trail behind the character during motion and jumps.
    target.copy(p);
    target.y += 1.14;
    zoom = converge(zoom, input.radius, 10, dt);
    if (indoor) {
      ray.direction.setFromSphericalCoords(
        1,
        Math.PI / 2 - Math.max(0.04, pitch),
        yaw,
      );
      ray.at(zoom, camera.position);
    } else {
      const angle = terrainPitch(zoom);
      // Start every frame at the user orbit. Only recovery from a real
      // obstruction uses last frame's effective radius.
      let limit = clearance(angle, zoom);
      if (limit < 2.95) {
        const high = Math.acos(Math.min(1, (limit * Math.cos(angle)) / 2.95));
        const raised = clearance(Math.min(1.55, high), 2.95);
        if (raised > limit) limit = raised;
        else clearance(angle, zoom);
      }
      boom = limit < boom ? limit : converge(boom, limit, 7, dt);
      ray.at(boom, camera.position);
    }
    camera.lookAt(target);
    if (indoor) return;
    // Frame the avatar below centre independently of pitch and collision recovery.
    camera.rotateX(Math.atan((0.202 * Math.max(0, zoom - 3)) / zoom));
  }
  return { attach, rotate, follow };
}
