import { Box3, Vector3, MathUtils } from "three";
export const places = [
  "Frozen Lake",
  "Wishing Tree",
  "WonderGift",
  "Personal Homes",
  "Celebration Arena",
  "Frost Arena",
  "Aurora Club",
].map((name, i) => {
  const angle = ((i - 3) * Math.PI) / 4;
  return {
    name,
    x: Math.sin(angle) * 240,
    z: -Math.cos(angle) * 240,
    color: [
      "#7cedff",
      "#abffab",
      "#ff8996",
      "#ffbc67",
      "#ffeb99",
      "#8bbfff",
      "#df93ff",
    ][i],
  };
});
export const bridges = [-146, 146];
export const districts = [
  {
    name: "Lantern Row",
    x: 60,
    z: -137,
    homes: [
      [-21, -6],
      [4, -14],
      [26, 9],
    ],
  },
  {
    name: "Holly Market",
    x: -73,
    z: 141,
    homes: [
      [-26, 6],
      [-2, -13],
      [21, -3],
    ],
  },
  {
    name: "Orchard Lane",
    x: 137,
    z: 86,
    homes: [
      [-16, 3],
      [8, -11],
      [29, 6],
    ],
  },
];
export function trailRadius(a: number) {
  return 155 + 11 * Math.sin(a * 3) + 6 * Math.sin(a * 5);
}
export function road(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r > 206 && r < 272) return Math.min(Math.abs(r - 240), spoke(x, z));
  if (r >= 272) {
    const a = Math.atan2(z, x);
    return Math.min(
      Math.abs(r - 481 - 36 * Math.sin(a * 5) - 19 * Math.sin(a * 7)),
      (r * Math.abs(Math.sin(4 * a + 0.32 * Math.sin((r - 272) / 51)))) / 4,
    );
  }
  return Math.min(
    Math.abs(r - 49),
    spoke(x, z),
    Math.abs(r - trailRadius(Math.atan2(z, x))),
  );
}
function spoke(x: number, z: number) {
  return Math.min(
    Math.abs(x),
    Math.abs(z),
    Math.abs(Math.abs(x) - Math.abs(z)) * 0.707,
  );
}
export function clearing(x: number, z: number) {
  return districts.some(
    (d) => Math.abs(x - d.x) < 39 && Math.abs(z - d.z) < 24,
  );
}
export function creek(x: number, z: number) {
  if (Math.abs(z) > 57 || Math.abs(Math.abs(x) - 146) > 30) return 0;
  const bend =
    9 * Math.sin(z * 0.083) * MathUtils.smoothstep(Math.abs(z), 5, 28);
  return (
    (1 - MathUtils.smoothstep(Math.abs(Math.abs(x) - 146 - bend), 3, 11)) *
    (1 - MathUtils.smoothstep(Math.abs(z), 40, 56))
  );
}
function height(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r < 94) return 0;
  if (r < 210) {
    const cut = creek(x, z);
    if (cut > 0) return -2.3 * cut;
    let field =
      MathUtils.smoothstep(r, 95, 150) *
      MathUtils.smoothstep(road(x, z), 4, 32) *
      MathUtils.smoothstep(210 - r, 0, 30);
    for (const d of districts)
      field *= MathUtils.smoothstep(
        Math.max(Math.abs(x - d.x) - 37, Math.abs(z - d.z) - 22),
        0,
        16,
      );
    return (
      field *
      (2.9 +
        1.75 * Math.sin(x * 0.044) * Math.cos(z * 0.065) +
        1.1 * Math.sin(z * 0.1 + x * 0.04))
    );
  }
  if (r < 274) return 0;
  const edge =
    r +
    31 * Math.sin(x * 0.014) * Math.sin(z * 0.018) +
    12 * Math.sin(z * 0.037);
  const ridge = MathUtils.smoothstep(r, 275, 655);
  const folds =
    39 +
    17 * Math.sin(x * 0.015) * Math.cos(z * 0.014) +
    14 * Math.cos(z * 0.016) +
    6 * Math.sin((x - z) * 0.034) +
    4 * Math.cos((x + z) * 0.048);
  return (
    ridge * folds * (1 - MathUtils.smoothstep(edge, 727, 950)) -
    MathUtils.smoothstep(edge, 914, 1020) * 18
  );
}
// Keep rendering and collision on exactly the same piecewise-linear surface.
function interval(v: number) {
  if (Math.abs(v) < 110) return [Math.floor(v), 1];
  const step = Math.abs(v) < 610 ? 4 : 11;
  const anchor = Math.sign(v) * (step === 4 ? 110 : 610);
  return [anchor + Math.floor((v - anchor) / step) * step, step];
}
export function snowHeight(x: number, z: number) {
  const [a, dx] = interval(x),
    [b, dz] = interval(z);
  const tx = (x - a) / dx,
    tz = (z - b) / dz;
  if (tx === 0 && tz === 0) return height(x, z);
  if (tx + tz <= 1)
    return (
      (1 - tx - tz) * height(a, b) +
      tx * height(a + dx, b) +
      tz * height(a, b + dz)
    );
  return (
    (tx + tz - 1) * height(a + dx, b + dz) +
    (1 - tz) * height(a + dx, b) +
    (1 - tx) * height(a, b + dz)
  );
}
export function onBridge(x: number, z: number) {
  return Math.abs(z) <= 3.2 && Math.abs(Math.abs(x) - 146) <= 14;
}
export function ground(x: number, z: number) {
  if (onBridge(x, z))
    return 0.52 * Math.cos(((Math.abs(x) - 146) * Math.PI) / 28);
  return snowHeight(x, z);
}
export function waterLevel(x: number, z: number) {
  return Math.hypot(x, z) > 700 ? -4 : -1.15;
}
const cells = new Map<number, Box3[]>();
export function resetColliders() {
  solids.length = 0;
  cells.clear();
}
export const solids: Box3[] = [];
export function block(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  bottom = 0,
) {
  const y = ground(x, z);
  const volume = new Box3(
    new Vector3(x - w / 2, y + bottom, z - d / 2),
    new Vector3(x + w / 2, y + h, z + d / 2),
  );
  solids.push(volume);
  for (
    let i = Math.floor((volume.min.x - 0.32) / 12);
    i <= Math.floor((volume.max.x + 0.32) / 12);
    i++
  )
    for (
      let j = Math.floor((volume.min.z - 0.32) / 12);
      j <= Math.floor((volume.max.z + 0.32) / 12);
      j++
    ) {
      const key = i * 500 + j;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(volume);
    }
}
export function nearby(x: number, z: number) {
  return cells.get(Math.floor(x / 12) * 500 + Math.floor(z / 12)) ?? [];
}
export function blocked(x: number, z: number) {
  const floor = ground(x, z);
  return (
    floor < waterLevel(x, z) ||
    nearby(x, z).some(
      (b) =>
        x > b.min.x - 0.31 &&
        x < b.max.x + 0.31 &&
        z > b.min.z - 0.31 &&
        z < b.max.z + 0.31 &&
        b.min.y < floor + 1.99,
    )
  );
}
