import { Euler, Quaternion, type Object3D } from "three";
export const danceStyles = [
  "Freestyle",
  "Disco",
  "Hip-hop",
  "Christmas dance",
  "Hands up",
  "Side-to-side sway",
  "Clap dance",
  "Robot dance",
  "Party jump",
];
// Wire order: two arm chains, two legs, spine and head, then depth and palm twist.
const axes = [
  "arm-1",
  "elbow-1",
  "arm1",
  "elbow1",
  "thigh-1",
  "shin-1",
  "thigh1",
  "shin1",
  "chest",
  "head",
  "hips",
];
export function rig(scene: Object3D) {
  const bones = axes.map((name) => scene.getObjectByName(name));
  const last = bones.map((b) => b?.quaternion.clone());
  const q = new Quaternion(),
    e = new Euler();
  const hips = bones[10],
    base = hips?.position.y ?? 0;
  let lift = 0,
    weight = 0;
  return (j: number[] | undefined, dt: number) => {
    const f = 1 - Math.exp(-16 * dt);
    weight = j ? 1 : Math.max(0, weight - dt * 5);
    lift += ((j?.[18] || 0) - lift) * f;
    if (hips && (weight || Math.abs(lift) > 0.001))
      hips.position.y = base + lift;
    bones.forEach((b, i) => {
      if (!b || !last[i]) return;
      if (j) {
        if (i < 8)
          e.set(
            i < 4
              ? j[12 + i]
              : i % 2
                ? -Math.abs(j[16 + (i > 5 ? 1 : 0)]) * 0.7
                : j[16 + (i > 5 ? 1 : 0)],
            i === 1 ? j[19] : i === 3 ? j[20] : 0,
            j[i],
          );
        else if (i === 8) e.set(j[21], j[22], j[8]);
        else if (i === 9) e.set(j[9], j[10], j[11]);
        else e.set(0, j[23], 0);
        b.quaternion.copy(last[i]).slerp(q.setFromEuler(e), f);
      } else if (weight)
        b.quaternion.copy(q.copy(last[i]).slerp(b.quaternion, f));
      last[i].copy(b.quaternion);
    });
  };
}
export function choreography(style: string, beat: number) {
  const j = Array<number>(24).fill(0);
  const t = beat * Math.PI,
    s = Math.sin(t),
    c = Math.cos(t),
    bounce = 1 - c * c;
  j[8] = s * 0.15;
  j[10] = c * 0.22;
  j[18] = 0.055 * bounce;
  j[22] = 0.22 * c;
  for (let i = 0; i < 2; i++) {
    const k = i * 2,
      d = i ? 1 : -1;
    j[k] = d * (0.75 + d * s * 0.5);
    j[k + 1] = d * 0.4;
    j[12 + k] = d * c * 0.55;
    j[16 + i] = Math.max(0, d * s) * 0.42;
    switch (style) {
      case "Disco":
        j[k] = d * (1.55 + d * s * 1.22);
        j[k + 1] = 0;
        j[8] = s * 0.28;
        break;
      case "Hip-hop":
        j[21] = 0.32 + 0.18 * bounce;
        j[12 + k] = 1 + d * s * 0.65;
        j[13 + k] = 0.9;
        j[16 + i] += 0.4;
        break;
      case "Christmas dance":
        j[k] = d * (1.4 + c * 0.7);
        j[k + 1] = d * 0.85;
        j[10] = s * 0.5;
        j[16 + i] *= 2;
        break;
      case "Hands up":
        j[k] = d * 2.6 + s * 0.3;
        j[k + 1] = c * 0.44;
        j[18] = bounce * 0.12;
        break;
      case "Side-to-side sway":
        j[k] = d * 0.4 + s * 0.46;
        j[8] = s * 0.36;
        j[4 + k] = s * 0.22;
        break;
      case "Clap dance":
        j[k] = d * 0.18;
        j[12 + k] = 1.15;
        j[k + 1] = -d * (0.45 + 0.65 * bounce);
        j[13 + k] = 0.45;
        break;
      case "Robot dance":
        j[k] = d * (1.25 + 0.4 * Math.sign(s));
        j[k + 1] = d * 1.57 * Math.sign(c);
        j[12 + k] = 0;
        j[10] = Math.sign(s) * 0.45;
        break;
      case "Party jump":
        j[18] = 0.36 * bounce;
        j[k] = d * (0.35 + 2.25 * bounce);
        j[4 + k] = d * bounce * 0.5;
        break;
    }
  }
  return j;
}
type Point = { x: number; y: number; z: number; visibility?: number };
const clamp = (n: number, r = 1) => Math.min(r, Math.max(-r, n));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export function solve(p: Point[], aspect: number, hands: Point[][]) {
  const ok = (i: number) => p[i] && (p[i].visibility ?? 1) > 0.48;
  if (!ok(11) || !ok(12) || (!ok(13) && !ok(14))) return;
  const j = Array<number>(24).fill(0);
  // The toy faces -Z. It turns toward the lens, so model +X is screen left.
  const angle = (a: number, b: number) =>
    Math.atan2((p[b].x - p[a].x) * aspect, p[b].y - p[a].y);
  j[8] = clamp(
    Math.atan2(p[12].y - p[11].y, (p[11].x - p[12].x) * aspect),
    0.55,
  );
  j[22] = clamp((p[11].z - p[12].z) * 2, 0.6);
  for (const [i, a] of [12, 11, 24, 23].entries()) {
    const b = a + 2,
      c = b + 2,
      k = i * 2;
    if (!ok(a) || !ok(b)) continue;
    const upper = angle(a, b);
    j[k] = wrap(upper - (i < 2 ? j[8] + (i ? 1 : -1) * 0.2 : 0));
    if (ok(c)) j[k + 1] = wrap(angle(b, c) - upper);
    const depth = clamp((p[a].z - p[b].z) * 3);
    if (i >= 2) {
      j[14 + i] = depth;
      continue;
    }
    j[12 + k] = depth;
    if (!ok(c)) continue;
    j[13 + k] = clamp((p[b].z - p[c].z) * 3);
    const hand = hands.find(
      (h) => Math.hypot(h[0].x - p[c].x, h[0].y - p[c].y) < 0.12,
    );
    if (hand) {
      const wave = wrap(
        Math.atan2((hand[9].x - hand[0].x) * aspect, hand[9].y - hand[0].y) -
          angle(b, c),
      );
      j[19 + i] = clamp(wave);
      j[k + 1] = wrap(j[k + 1] + 0.3 * j[19 + i]);
    }
  }
  if (ok(23) && ok(24))
    j[21] = clamp((p[23].z + p[24].z - p[11].z - p[12].z) * 0.8, 0.45);
  return j;
}
