import { block, bridges, districts, ground } from "./layout";

type Shape = (
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  angle?: number,
  lit?: boolean,
) => void;
type Builders = {
  box: Shape;
  ball: Shape;
  light: (x: number, y: number, z: number, s?: number, c?: string) => void;
  house: (x: number, z: number, h: number, c: string) => void;
  lamp: (x: number, z: number) => void;
};
const oak = "#75462f",
  dark = "#45282b",
  snow = "#cfddf1",
  gold = "#ffc671";
export function neighborhoods({ box, ball, light, house, lamp }: Builders) {
  function seat(x: number, z: number) {
    block(x, z, 2.56, 0.75, 1.02);
    for (const side of [-1, 1])
      box(dark, x + side * 0.92, 0.24, z, 0.13, 0.48, 0.62);
    box(oak, x, 0.48, z, 2.56, 0.12, 0.75);
    box(snow, x, 0.56, z, 2.55, 0.07, 0.72);
    for (const h of [0.75, 0.97]) box(oak, x, h, z - 0.34, 2.55, 0.16, 0.12);
    for (const d of [-1, 1])
      box(dark, x + d * 1.1, 0.73, z - 0.32, 0.12, 0.66, 0.12);
  }
  function garden(x: number, z: number) {
    block(x, z, 4.2, 1.18, 0.76);
    box(oak, x, 0.19, z, 4.2, 0.38, 1.18);
    for (let j = 0; j < 13; j++) {
      const u = x - 1.82 + j * 0.3,
        y = 0.61 + 0.12 * Math.sin(j * 5 + x);
      ball(j % 2 ? "#265846" : "#194a38", u, y, z, 0.41, 0.43, 0.52);
      ball(snow, u, y + 0.31, z, 0.38, 0.18, 0.48);
      for (let k = 0; k < 3; k++)
        ball(
          "#bf2032",
          u + k * 0.06,
          y + 0.04 * k,
          z + 0.48,
          0.045,
          0.055,
          0.04,
        );
    }
  }
  function booth(x: number, z: number, c: string) {
    block(x, z, 4.4, 2.35, 3.45);
    box(dark, x, 0.5, z, 4.4, 1, 2.35);
    for (const side of [-1, 1]) {
      box(oak, x + side * 2.03, 1.62, z, 0.14, 3.24, 0.16);
      box(snow, x + side * 1.14, 3.16, z, 2.59, 0.18, 2.96, -side * 0.32);
    }
    for (let i = 0; i < 17; i++) {
      const u = x + (i - 8) * 0.27;
      box(i % 2 ? c : snow, u, 2.65, z, 0.274, 0.32, 2.92);
      light(u, 2.42, z + 1.47, 0.04);
      if (i > 1 && i < 15) {
        box(i % 3 ? c : gold, u, 1.17, z + 0.65, 0.25, 0.34, 0.35);
        box(gold, u, 1.18, z + 0.65, 0.045, 0.39, 0.37);
      }
    }
  }
  for (const x of bridges) {
    // Sample the same arc used for walking at both ends of each plank.
    for (let i = 0; i < 70; i++) {
      const u = x - 14 + (i + 0.5) * 0.4,
        y = ground(u, 0);
      const a = Math.atan2(ground(u + 0.2, 0) - ground(u - 0.2, 0), 0.4);
      box(i % 3 ? oak : "#845238", u, y - 0.105, 0, 0.397, 0.21, 6.38, a);
      for (const d of [-1, 1]) {
        box(dark, u, y - 0.26, d * 2.94, 0.42, 0.44, 0.31, a);
        box(snow, u, y + 0.012, d * 2.77, 0.407, 0.048, 0.36, a);
      }
    }
    for (const d of [-1, 1]) {
      const z = d * 3.01;
      for (let i = -5; i <= 5; i++) {
        const u = x + i * 2.8,
          y = ground(u, z);
        box(dark, u, y + 0.32, z, 0.22, 1.43, 0.22);
        box(snow, u, y + 1.08, z, 0.29, 0.1, 0.29);
        if (i % 2 === 0) {
          box(dark, u, y + 1.32, z, 0.31, 0.52, 0.31);
          box(gold, u, y + 1.32, z, 0.33, 0.34, 0.33, 0, true);
          light(u, y + 1.32, z, 0.15);
          box(snow, u, y + 1.6, z, 0.44, 0.1, 0.44);
        }
        if (i === 5) continue;
        const dy = ground(u + 2.8, z) - y;
        for (const h of [0.48, 0.93])
          box(
            oak,
            u + 1.4,
            y + dy / 2 + h,
            z,
            2.82,
            0.13,
            0.14,
            Math.atan2(dy, 2.8),
          );
        block(u + 1.4, z, 2.82, 0.25, 1.0);
      }
    }
  }
  const paint = ["#985335", "#3e6c72", "#8d3545", "#755346", "#476150"];
  districts.forEach(({ x, z, homes }, k) => {
    homes.forEach(([dx, dz], i) => {
      house(
        x + dx,
        z + dz,
        2.65 + ((i * 3 + k) % 5) * 0.28,
        paint[(k * 3 + i) % paint.length],
      );
      garden(x + dx - 4, z + dz + 3);
      if (i !== 1) seat(x + dx + 4, z + dz + 4);
    });
    for (const d of [-1, 1]) {
      lamp(x + 12 * d, z + 5);
      block(x + 12 * d, z + 5, 0.42, 0.42, 3.8);
    }
    if (k === 1)
      for (let i = -1; i <= 1; i++)
        booth(x + 7 * i, z + 12, i ? "#a2253e" : "#257258");
  });
  // Light strings span the public square, leaving a clear entry along every spoke.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4,
      b = a + Math.PI / 4;
    const x = 16 * Math.sin(a),
      z = 16 * Math.cos(a);
    box(dark, x, 2.97, z, 0.14, 5.94, 0.14);
    block(x, z, 0.16, 0.16, 6);
    light(x, 6, z, 0.135);
    for (let j = 0; j < 66; j++) {
      const t = j / 66,
        u = x + (16 * Math.sin(b) - x) * t,
        v = z + (16 * Math.cos(b) - z) * t,
        y = 5.93 - 1.14 * 4 * t * (1 - t);
      ball("#184131", u, y, v, 0.145, 0.078, 0.145);
      if (j % 3 === 0)
        light(u, y - 0.11, v, 0.057, j % 9 ? "#ffdf9a" : "#ff8265");
    }
  }
  for (const side of [-1, 1]) {
    seat(side * 12, 4);
    seat(side * 12, -5);
    garden(side * 14, 3);
    booth(side * 19, -9, side === 1 ? "#26604d" : "#9b253c");
  }
}
