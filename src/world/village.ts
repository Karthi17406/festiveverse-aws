import { neighborhoods } from "./districts";
import { surface } from "./materials";
import { firGeometry } from "./forest";
import { terrain } from "./terrain";
import { block, places, solids, resetColliders } from "./layout";
import * as T from "three";
export function village(play = false) {
  const root = new T.Group(),
    obj = new T.Object3D();
  const shapes = {
    siding: new T.BoxGeometry(),
    box: new T.BoxGeometry(),
    ball: new T.SphereGeometry(1, 10, 7),
    pine: new T.ConeGeometry(1, 1, 14),
    peak: new T.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4),
    halo: new T.PlaneGeometry(),
  };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  [1, 0.48, 0.21, 0.09, 0.03, 0].forEach((v, i) =>
    g.addColorStop(i / 5, "rgba(255,255,255," + v + ")"),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const batches = new Map<
    string,
    { shape: keyof typeof shapes; lit: boolean; items: [T.Matrix4, T.Color][] }
  >();
  let gate = false;
  function put(
    shape: keyof typeof shapes,
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    lit = false,
    flat = false,
  ) {
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(flat ? -Math.PI / 2 : 0, 0, r);
    if (gate) {
      obj.position.set(x * 1.5, y * 1.5, 59 + (z - 17) * 1.5);
      obj.scale.multiplyScalar(1.5);
    }
    obj.updateMatrix();
    const key =
      shape +
      lit +
      (play
        ? [
            Math.round(obj.position.x / 168),
            Math.round(obj.position.z / 168),
          ].join(",")
        : "");
    if (!batches.has(key)) batches.set(key, { shape, lit, items: [] });
    batches.get(key)!.items.push([obj.matrix.clone(), new T.Color(c)]);
  }
  const box = (
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    lit = false,
  ) => put("box", c, x, y, z, w, h, d, r, lit);
  const glow = (
    x: number,
    y: number,
    z: number,
    s: number,
    c = "#ff902a",
    floor = false,
  ) => put("halo", c, x, y, z, s, s, 1, 0, true, floor);
  const snow = "#c9dcff",
    wood = "#422337",
    gold = "#ffe697",
    pi = Math.PI;
  let seed = 19;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function light(x: number, y: number, z: number, s = 0.055, c = gold) {
    put("ball", c, x, y, z, s, s, s, 0, true);
    glow(x, y, z + s, s * 10, c === gold ? "#ff9c27" : c);
  }
  const chimneys: number[] = [];
  if (!play) box("#98b4e4", 0, -0.2, 0, 150, 0.4, 150);
  const landmark = firGeometry(33),
    spruce = firGeometry(16),
    needles = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    });
  function lamp(x: number, z: number) {
    const iron = "#241f2a";
    box(iron, x, 1.41, z, 0.105, 2.82, 0.105);
    for (const [y, r, h] of [
      [0.3, 0.22, 0.6],
      [0.05, 0.37, 0.1],
      [0.62, 0.26, 0.08],
      [2.46, 0.17, 0.21],
      [2.64, 0.53, 0.09],
      [3.36, 0.56, 0.07],
    ])
      box(iron, x, y, z, r, h, r);
    box("#ffc56c", x, 3, z, 0.387, 0.68, 0.387, 0, true);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        box(iron, x + 0.204 * a, 3, z + 0.204 * b, 0.042, 0.7, 0.042);
    put("peak", iron, x, 3.54, z, 0.52, 0.35, 0.52);
    put("peak", snow, x, 3.61, z, 0.445, 0.28, 0.445);
    put("ball", iron, x, 3.76, z, 0.07, 0.1, 0.07);
    glow(x, 3, z + 0.22, 2.8, "#e98a32");
    glow(x, 3, z - 0.22, 2.8, "#e98a32");
    glow(x, 0.048, z, 7, "#d88b49", true);
  }
  if (play) {
    resetColliders();
    terrain(root);
    neighborhoods({
      box,
      ball: (c, x, y, z, w, h, d) => put("ball", c, x, y, z, w, h, d),
      light,
      house,
      lamp,
    });
    const shade = new T.InstancedMesh(
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(canvas),
        color: "#172856",
        opacity: 0.64,
        transparent: true,
        depthWrite: false,
      }),
      128,
    );
    shade.count = 0;
    root.add(shade);
    root.userData.shade = shade;

    block(0, 0, 12, 12, 27);
    block(0, 59, 8, 0.75, 5.7, 3.35);
    for (const d of [-1, 1]) {
      for (const [u, v, h] of [
        [42, 29, 12],
        [52, 61, 9],
        [43, 66, 15],
        [71, 27, 14],
        [18, -15, 9],
        [79, 7, 12],
        [72, 54, 14],
        [38, -42, 18],
        [55, -51, 12],
        [11, 93, 9],
        [19, 91, 15],
      ]) {
        const x = d * u,
          z = v + d * 2;
        tree(x, z, h + d);
        block(x, z, h * 0.16, h * 0.16, h + 1);
      }
      block(3.825 * d, 59, 0.39, 0.39, 4.6);
      block(5.7 * d, 59, 1.5, 1.05, 3.75);
      for (const z of [11, 21, 31, 41, 51, 78])
        block(d * (z === 78 ? 6.92 : 3.7), z, 0.45, 0.45, 3.8);
      house(d * 30, 18, 3.1, "#76384a");
      house(d * 52, -12, 3.6, "#613442");
      house(d * 18, -36, 2.9, "#386079");
      house(d * 25, 51, 2.8, "#674029");
      house(d * 60, 39, 3.4, "#aa8068");
      house(d * 32, 81, 3.2, "#ac7456");
      for (const z of [-13, 12]) {
        const x = d * 9;
        block(x, z, 4, 2, 3);
        box(wood, x, 0.5, z, 3.8, 1, 1.7);
        for (const s of [-1, 1]) box(wood, x + 1.8 * s, 1.5, z, 0.13, 3, 0.14);
        for (let j = 0; j < 11; j++) {
          box(j % 2 ? "#a61639" : snow, x - 2 + j * 0.4, 2.7, z, 0.4, 0.3, 2.5);
          light(x - 2 + j * 0.4, 2.48, z + 1.29);
          box(
            j % 2 ? gold : "#d92548",
            x - 1.5 + j * 0.3,
            1.19,
            z,
            0.27,
            0.36,
            0.33,
          );
        }
      }
      const x = d * 7;
      block(x, 16, 1.2, 1.2, 2);
      for (let i = 0; i < 3; i++)
        put(
          "ball",
          snow,
          x,
          0.49 + i * 0.66,
          16,
          0.63 - i * 0.13,
          0.62 - i * 0.12,
          0.63 - i * 0.13,
        );
      for (const a of [-1, 1])
        put("ball", wood, x + a * 0.13, 1.88, 16.34, 0.04, 0.04, 0.04);
      box("#ed6921", x, 1.76, 16.42, 0.1, 0.1, 0.32);
      box(wood, x, 2.21, 16, 0.49, 0.38, 0.47);
      for (let j = 0; j < 3; j++) {
        const z = 25 + j * 10;
        block(d * 4, z, 0.25, 0.25, 1.5);
        for (let k = 0; k < 13; k++)
          box(k % 2 ? snow : "#cc1737", d * 4, k * 0.106, z, 0.14, 0.11, 0.14);
        for (let k = 0; k < 9; k++)
          put(
            "ball",
            k % 2 ? snow : "#cc1737",
            d * (4.24 - 0.24 * Math.cos(k * 0.39)),
            1.32 + 0.24 * Math.sin(k * 0.39),
            z,
            0.084,
            0.084,
            0.084,
          );
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      for (let j = 1; j < 10; j++) {
        const r = 64 + 17 * j,
          x = Math.sin(a) * r + 3.2 * Math.cos(a),
          z = Math.cos(a) * r - 3.2 * Math.sin(a);
        if (Math.abs(Math.abs(x) - 146) < 17 && Math.abs(z) < 6) continue;
        block(x, z, 0.36, 0.36, 3.4);
        lamp(x, z);
      }
    }
    places.forEach(({ x, z, name, color }, i) => {
      const signCanvas = document.createElement("canvas");
      signCanvas.width = 768;
      signCanvas.height = 128;
      const ctx = signCanvas.getContext("2d")!;
      ctx.fillStyle = "#171830";
      ctx.fillRect(0, 0, 768, 128);
      ctx.strokeStyle = color;
      ctx.lineWidth = 9;
      ctx.strokeRect(6, 6, 756, 116);
      ctx.fillStyle = color;
      ctx.font = "bold 74px Georgia";
      ctx.textAlign = "center";
      ctx.fillText(name, 384, 89);
      const texture = new T.CanvasTexture(signCanvas);
      texture.colorSpace = T.SRGBColorSpace;
      for (const d of [-1, 1]) {
        const board = new T.Mesh(
          new T.PlaneGeometry(6, 1),
          new T.MeshBasicMaterial({ map: texture }),
        );
        board.position.set(x, 3.7, z + d * 5);
        board.rotation.y = d < 0 ? Math.PI : 0;
        root.add(board);
        if (i === 5 || i === 1) {
          const sideSign = board.clone();
          sideSign.position.set(x + d * 7.9, 4.24, z);
          sideSign.rotation.y = (d * Math.PI) / 2;
          root.add(sideSign);
          block(x + d * 7.9, z, 0.2, 6, 4.8, 3.74);
          for (const side of [-1, 1]) {
            box(wood, x + d * 7.9, 2, z + side * 2.85, 0.18, 4, 0.18);
            block(x + d * 7.9, z + side * 2.85, 0.18, 0.18, 4);
          }
        }
        block(x, z + d * 5, 6, 0.2, 4.3, 3.2);
        for (const side of [-1, 1]) {
          box(wood, x + side * 2.9, 1.9, z + d * 5, 0.15, 3.8, 0.15);
          block(x + side * 2.9, z + d * 5, 0.19, 0.19, 4);
        }
        const bx = x + 9 * d;
        block(bx, z + 6, 3, 0.9, 1.1);
        box(wood, bx, 0.48, z + 6, 3, 0.28, 0.9);
        box(snow, bx, 0.65, z + 6, 3, 0.13, 0.91);
        box(wood, bx, 0.88, z + 5.6, 3, 0.54, 0.12);
        for (const s of [-1, 1])
          box(wood, bx + s, 0.23, z + 6, 0.18, 0.48, 0.7);
      }
      if (i === 0) {
        put("ball", "#6ebfef", x, 0, z, 13, 0.038, 11);
        for (let k = 0; k < 15; k++) {
          const a = k * 0.42;
          const u = x + 14 * Math.sin(a),
            v = z + 12 * Math.cos(a);
          tree(u, v, 4 + (k % 4));
          block(u, v, 1, 1, 7);
        }
      } else if (i === 1) {
        tree(x, z, 10);
        block(x, z, 5, 5, 10);
        for (let j = 0; j < 90; j++)
          light(
            x + 2.6 * Math.sin(j),
            1 + (j % 5),
            z + 2.6 * Math.cos(j),
            0.09,
            color,
          );
      } else if (i === 3 || i === 2) {
        house(x, z + 2, 4, i === 2 ? "#922247" : "#693749");
        for (const d of [-1, 1])
          house(
            x + 22 * d,
            z - 3,
            3 + d * 0.5,
            d === 1 ? "#87462c" : "#235550",
          );
        if (i === 2) {
          // Ribboned window displays frame the WonderGift doorway.
          for (const side of [-1, 1]) {
            const u = x + side * 2.35;
            box("#19534b", u, 1.05, z + 2.21, 1.9, 0.2, 0.78);
            for (let j = -1; j <= 1; j++) {
              const v = u + j * 0.56,
                h = j === 0 ? 0.78 : 0.49;
              box(
                j === 0 ? "#cb2644" : "#22786e",
                v,
                1.15 + h / 2,
                z + 2.25,
                0.49,
                h,
                0.45,
              );
              box(gold, v, 1.15 + h / 2, z + 2.25, 0.09, h + 0.03, 0.49);
              box(gold, v, 1.12 + h, z + 2.25, 0.52, 0.08, 0.48);
            }
            glow(u, 2, z + 2.6, 1.3, "#ffcc79");
          }
          box(gold, x, 9, z, 1.7, 1.6, 1.7);
          box("#cb2644", x, 9, z, 0.31, 1.74, 1.74);
        }
      } else {
        for (let j = 0; j < 20; j++) {
          const a = (j * Math.PI) / 10,
            u = x + 7 * Math.sin(a),
            v = z + 7 * Math.cos(a),
            h = i === 6 ? 5 + Math.sin(a * 3) : i === 5 ? 4 : 2.4;
          if (Math.abs(u - x) < 2 || Math.abs(v - z) < 2) continue;
          box(i === 5 ? "#6eabd9" : "#35234b", u, h / 2, v, 1.5, h, 1.5);
          block(u, v, 1.5, 1.5, h + 0.4);
          box(color, u, h, v, 1.6, 0.4, 1.6, 0, true);
          glow(u, h, v + 0.8, 3, color);
        }
        // Crown the ice rink with spires, the club with a neon canopy,
        // and the open countdown stage with radiating strings of bulbs.
        for (let j = 0; j < 48; j++) {
          const a = (j * Math.PI) / 24,
            u = x + Math.sin(a) * 7,
            v = z + Math.cos(a) * 7;
          if (i === 5 && j % 6 === 3) {
            put("peak", "#d4faff", u, 5.1, v, 1.2, 2.2, 1.2);
            light(u, 6.25, v, 0.14, color);
          }
          if (i === 6) {
            light(u, 5.43, v, 0.12, j % 2 ? color : "#47eadd");
            light(x + 3 * Math.sin(a), 7.33, z + 3 * Math.cos(a), 0.1, color);
          }
          if (i === 4) {
            light(u, 4.2, v, 0.105, j % 3 === 0 ? "#ff7575" : gold);
            if (j % 6 === 3) {
              box(wood, u, 3.2, v, 0.13, 2, 0.13);
              for (let k = 1; k <= 8; k++)
                light(
                  x + Math.sin(a) * k * 0.77,
                  6.2 - 0.25 * k,
                  z + Math.cos(a) * k * 0.77,
                  0.075,
                  color,
                );
            }
          }
        }
        if (i === 4) {
          put("ball", gold, x, 6.3, z, 0.55, 0.55, 0.55, 0, true);
          glow(x, 6.3, z + 0.46, 4);
        }
        if (i === 5) {
          put("ball", "#74b2ee", x, 0, z, 6, 0.046, 6);
          for (let k = 0; k < 80; k++) {
            const a = (k * Math.PI) / 40;
            put(
              "ball",
              snow,
              x + Math.sin(a) * 4.9,
              0.054,
              z + Math.cos(a) * 4.9,
              0.22,
              0.016,
              0.22,
            );
          }
          for (const side of [-1, 1])
            for (const offset of [-1, 1]) {
              const u = x + side * 4.94,
                v = z + offset * 4.94;
              for (let j = 0; j < 4; j++)
                box("#e0edff", u, 0.6 + j, v, 1.59, 0.12, 1.59);
            }
        }
        if (i === 6) {
          put("pine", "#341c54", x, 6.9, z, 8, 3, 8);
          block(x, z, 12, 12, 8.5, 5.3);
        }
        if (i === 4)
          for (let j = 0; j < 60; j++)
            light(
              x + Math.sin(j * 0.105) * 4,
              0.18,
              z + Math.cos(j * 0.105) * 4,
              0.09,
              color,
            );
      }
    });
    for (const side of [-1, 1]) {
      gate = true;
      box(wood, side * 2.55, 1.45, 17, 0.22, 2.9, 0.24);
      box("#103a27", side * 1.3, 3.23, 17, 2.73, 0.21, 0.25, -side * 0.28);
      for (let i = 0; i < 18; i++)
        light(
          side * (i + 0.5) * 0.148,
          3.44 - i * 0.043,
          17.16,
          0.069,
          [gold, "#ff4530", "#79ffc0", "#679cff"][i % 4],
        );
      const x = side * 3.8;
      for (const d of [-1, 1]) {
        box("#18172b", x + d * 0.14, 0.35, 17, 0.23, 0.7, 0.28);
        box("#c82936", x + d * 0.39, 1, 17, 0.18, 0.64, 0.27);
        box(gold, x + d * 0.39, 1.3, 17, 0.23, 0.13, 0.32);
        box("#251421", x + d * 0.12, 1.65, 17.29, 0.055, 0.08, 0.04);
      }
      box("#ac142b", x, 1, 17, 0.58, 0.72, 0.36);
      box(wood, x, 0.8, 17, 0.61, 0.09, 0.4);
      box("#ffbc86", x, 1.6, 17, 0.56, 0.5, 0.56);
      box(wood, x, 1.52, 17.3, 0.27, 0.06, 0.03);
      box("#16172a", x, 2.1, 17, 0.65, 0.56, 0.6);
      box(gold, x, 1.9, 17, 0.68, 0.09, 0.62);
    }
    const label = document.createElement("canvas");
    label.width = 1024;
    label.height = 256;
    const pen = label.getContext("2d")!;
    pen.fillStyle = "#62152a";
    pen.fillRect(0, 0, 1024, 256);
    pen.strokeStyle = "#efbf71";
    pen.lineWidth = 10;
    pen.strokeRect(10, 10, 1004, 236);
    pen.textAlign = "center";
    pen.fillStyle = "#fff2c5";
    pen.font = "italic 56px Georgia";
    pen.fillText("Welcome to", 512, 84);
    pen.font = "bold 120px Georgia";
    pen.fillText("FestiveVerse", 512, 207);
    const map = new T.CanvasTexture(label);
    map.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(
      new T.PlaneGeometry(2.6, 0.65),
      new T.MeshBasicMaterial({ map }),
    );
    sign.scale.setScalar(1.5);
    sign.position.set(0, 3.99, 59.3);
    root.add(sign);
    box(wood, 0, 2.66, 17, 2.69, 0.74, 0.3);
    for (const d of [-1, 1]) box(wood, d, 0.0 + 3.15, 17, 0.04, 0.38, 0.06);
    gate = false;
  }
  if (!play)
    for (let i = 0; i < 46; i++) {
      let x = rand() * 110 - 55,
        h = 5 + rand() * 10;
      put("pine", "#506496", x, h / 2, -34, 10, h, 10);
      put("pine", snow, x, h * 0.83, -34, 3.5, h * 0.35, 3.5);
    }
  function tree(x: number, z: number, h: number, hero = false) {
    if (play) {
      const fir = new T.Mesh(hero ? landmark : spruce, needles);
      fir.scale.setScalar(h);
      fir.position.set(x, 0, z);
      fir.castShadow = true;
      root.add(fir);
      const cores = root.userData.cores as T.InstancedMesh;
      const crown = h * (hero ? 0.84 : 0.86 + 0.13 * rand());
      cores.setMatrixAt(
        cores.count++,
        new T.Matrix4().makeScale(crown, h, crown).setPosition(x, 0, z),
      );
      box("#362520", x, h * 0.52, z, h * 0.011, h * 0.91, h * 0.011);
      if (hero) box("#654320", x, h * 0.968, z, 0.09, h * 0.08, 0.09);

      box("#392925", x, h * 0.092, z, h * 0.038, h * 0.185, h * 0.038);
      if (hero) {
        for (let j = 0; j < 998; j++) {
          const t = j / 998,
            r = 5.32 * (1 - t) + 0.19,
            a = 78 * t;
          const u = r * Math.sin(a),
            v = r * Math.cos(a),
            y = 1.69 + t * 23.32;
          light(
            u,
            y,
            v,
            0.066,
            j % 11 ? gold : ["#ff5c47", "#82dcee", "#ffd672"][j % 3],
          );
          if (j % 5 === 0)
            put(
              "ball",
              j % 2 ? "#bc1631" : "#e9a935",
              u,
              y + 0.23,
              v,
              0.155,
              0.18,
              0.155,
            );
          put("ball", "#ac2338", u, y - 0.26, v, 0.216, 0.072, 0.216);
        }
      }
      return;
    }
    const n = hero ? 8 : 4;
    for (let j = 0; j < n; j++) {
      const t = j / n,
        y = h * (0.08 + 0.77 * t),
        a = h * (0.32 - 0.19 * t),
        b = h * (0.31 - 0.26 * t);
      put("pine", j % 2 ? "#105467" : "#0d4354", x, y + a / 2, z, b, a, b);
      if (!hero || !play)
        put("pine", snow, x, y + a * 0.61, z, b * 0.81, a * 0.81, b * 0.81);
      if (hero)
        for (let k = 0; k < 42; k++) {
          const angle = (k * pi) / 21 + j * 0.38,
            px = Math.sin(angle) * b * 1.025,
            pz = Math.cos(angle) * b * 1.025,
            py = y + 0.09 * Math.cos(angle * 5 + j);
          light(
            px,
            py,
            pz,
            0.054,
            play ? [gold, "#ff5137", "#40ffcb", "#69aeff"][k % 4] : gold,
          );
          if (k % 3 === 0)
            put(
              "ball",
              ["#ef2247", "#ffc135", "#ff5149"][(k / 3) % 3],
              px,
              py + 0.19,
              pz,
              0.135,
              0.15,
              0.135,
            );
        }
    }
    box(wood, x, 0.4, z, 0.45, 0.8, 0.45);
  }
  if (!play)
    for (let i = 0; i < 95; i++)
      tree(rand() * 58 - 29, -9 - rand() * 15, 2 + rand() * 7);
  tree(0, 0, play ? 26 : 8.3, true);
  const star = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 5,
      r = i % 2 ? 0.217 : 0.51;
    star[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
  }
  const topper = new T.Mesh(
    new T.ShapeGeometry(star),
    new T.MeshBasicMaterial({ color: "#fff4bd", side: T.DoubleSide }),
  );
  const height = play ? 26.1 : 8.14;
  if (play) topper.scale.setScalar(2.34);
  if (play)
    topper.onBeforeRender = (_r, _s, c) => {
      topper.quaternion.copy(c.quaternion);
      topper.updateMatrixWorld();
    };
  topper.position.y = height;
  root.add(topper);
  glow(0, height, 0.1, play ? 6 : 3.6);
  if (!play) glow(0, height, 0.2, 1.7, gold);
  for (let i = 0; i < 28; i++) {
    const x = rand() * 5 - 2.5,
      z = 1 + rand() * 1.7,
      s = 0.28 + rand() * 0.55;
    box(["#c62942", "#ffad28", "#178781"][i % 3], x, s / 2, z, s, s, s);
    box(gold, x, s / 2, z, s * 0.16, s + 0.04, s + 0.04);
    box(gold, x, s, z, s + 0.02, 0.09, s + 0.02);
  }
  function house(x: number, z: number, h: number, color: string) {
    if (play) {
      const W = 3.7 + 0.58 * Math.sin(x * 17),
        H = h + 1.12,
        D = 6.8 + Math.sin(z),
        rise = 3.2 + 0.58 * Math.cos(z),
        mid = z - D / 2;
      block(x, mid, W * 2 + 0.45, D + 0.7, H + rise + 0.36);
      put("siding", color, x, H / 2, mid, W * 2, H, D);
      for (let i = 0; i < 21; i++)
        put(
          "siding",
          color,
          x,
          H + (rise * i) / 21,
          mid,
          W * 2 * (1 - i / 21),
          rise / 21 + 0.04,
          D,
        );
      const angle = Math.atan2(rise, W),
        len = Math.hypot(W, rise);
      for (const d of [-1, 1]) {
        const u = x + (d * W) / 2;
        box(wood, u, H + rise / 2, mid, len + 1.87, 0.36, D + 1.98, -d * angle);
        box(
          snow,
          u,
          H + rise / 2 + 0.32,
          mid,
          len + 1.96,
          0.46,
          D + 2.09,
          -d * angle,
        );
        for (let j = 0; j <= 16; j++) {
          const t = j / 14,
            fx = x + d * W * t,
            fy = H + rise * (1 - t);
          light(fx, fy - 0.13, z + 1.09, 0.046, j % 6 ? gold : "#ff9f69");
          const icicle = 0.12 + rand() * 0.52;
          put(
            "pine",
            "#c6e6ff",
            fx,
            fy - icicle / 2 - 0.18,
            z + 1.01,
            0.04,
            icicle,
            0.04,
            Math.PI,
          );
        }
        for (const end of [z + 0.08, z - D - 0.08]) {
          box(wood, x + d * (W - 0.09), H / 2, end, 0.24, H, 0.23);
          box(wood, x + d * 1.52, H + 0.52, end, 0.17, 2, 0.18, -d * 0.71);
        }
        for (let j = 0; j < 4; j++) {
          const v = mid + (j % 2 ? 1 : -1) * 1.69,
            y = j < 2 ? 1.6 : H - 0.8;
          box(wood, x + d * W, y, v, 0.18, 1.39, 1.26);
          box("#ffbb67", x + d * (W + 0.11), y, v, 0.05, 1.1, 1, 0, true);
          box(wood, x + d * (W + 0.16), y, v, 0.09, 1.1, 0.064);
          box(wood, x + d * (W + 0.16), y, v, 0.09, 0.064, 1.1);
        }
        put("ball", "#acbfdd", x + d * W, 0.02, mid, 1.52, 0.59, D * 0.65);
        box(wood, x + d * 1.06, 1.25, z + 0.92, 0.16, 2.5, 0.16);
        light(x + d * 0.87, 1.96, z + 0.55, 0.13);
        for (let j = 0; j < 2; j++) {
          const u = x + d * (W - 0.91),
            v = j ? z - D - 0.18 : z + 0.18;
          for (const y of [1.53, H - 0.66]) {
            box(wood, u, y, v, 1.52, 1.65, 0.25);
            box("#ffb658", u, y, v, 1.22, 1.34, 0.29, 0, true);
            box(wood, u, y, v, 0.076, 1.4, 0.34);
            box(wood, u, y, v, 1.29, 0.067, 0.34);
            box(snow, u, y - 0.8, v, 1.63, 0.13, 0.47);
            glow(u, y, v + (j ? -0.21 : 0.21), 3.7, "#dc7121");
          }
        }
      }
      for (const v of [z + 0.1, z - D - 0.1]) {
        box(wood, x, H, v, W * 2, 0.24, 0.27);
        box(wood, x, H + rise / 2, v, 0.2, rise, 0.18);
        box(wood, x, 2.61, v, W * 2, 0.16, 0.25);
      }
      box("#622619", x, 1.14, z + 0.11, 1.46, 2.27, 0.24);
      box(wood, x, 2.49, z + 0.53, 2.66, 0.24, 1.54);
      box(snow, x, 2.67, z + 0.53, 2.75, 0.16, 1.59);
      for (let j = 0; j < 26; j++) {
        const a = j * 0.242;
        put(
          "ball",
          j % 6 ? "#195438" : "#ae2534",
          x + 0.32 * Math.sin(a),
          1.53 + 0.32 * Math.cos(a),
          z + 0.27,
          0.09,
          0.085,
          0.092,
        );
        put(
          "ball",
          j % 5 ? "#145233" : "#d44329",
          x - 1.28 + j * 0.1,
          2.46 - 0.18 * Math.sin(j * 0.125),
          z + 1.33,
          0.1,
          0.11,
          0.1,
        );
      }
      glow(x, 0.05, z + 1.6, 6, "#d08338", true);
      box(wood, x + 1.78, H + rise - 0.72, mid, 0.72, 3.18, 0.8);
      box(snow, x + 1.78, H + rise + 0.84, mid, 0.92, 0.21, 0.96);
      chimneys.push(x + 1.78, H + rise + 0.94, mid);
      block(x, z - D - 1, 9, 0.23, 1);
      for (let j = -4; j <= 4; j++)
        box(wood, x + j, 0.5, z - D - 1, 0.15, 1, 0.15);
      box(wood, x, 0.75, z - D - 1, 9, 0.16, 0.13);
      box(snow, x, 0.89, z - D - 1, 9, 0.14, 0.16);
      return;
    }
    box(color, x, h / 2, z - 2, 4, h, 4);
    box(wood, x, h, z, 4, 0.2, 0.26);
    box(wood, x + 1.35, h + 1.3, z - 2, 0.56, 2, 0.62);
    box(snow, x + 1.35, h + 2.3, z - 2, 0.7, 0.2, 0.8);
    for (const side of [-1, 1]) {
      if (side === 1)
        for (let i = 0; i < 11; i++)
          box(color, x, h + i * 0.2, z - 2, 4 - i * 0.36, 0.21, 4);
      box(wood, x + side * 1.19, h + 1, z - 2, 3.65, 0.32, 5, -side * 0.79);
      box(snow, x + side * 1.19, h + 1.24, z - 2, 3.7, 0.38, 5, -side * 0.79);
      for (let i = 0; i < 10; i++)
        light(
          x + side * i * 0.262,
          h + 2 - i * 0.262,
          z + 0.55,
          0.048,
          i % 4 ? gold : "#ff4855",
        );
    }
    box(wood, x, 1, z, 1, 2, 0.24);
    for (const dx of [-1.32, 0, 1.32]) {
      const y = dx ? 1.38 : h + 0.78,
        u = x + dx;
      box(wood, u, y, z, 0.99, 1.21, 0.25);
      box("#ffbe51", u, y, z + 0.14, 0.8, 1, 0.04, 0, true);
      box(wood, u, y, z + 0.2, 0.07, 1, 0.05);
      box(wood, u, y, z + 0.2, 0.8, 0.07, 0.05);
      box(snow, u, y - 0.58, z + 0.22, 1.12, 0.14, 0.22);
      glow(u, y, z + 0.3, 3, "#ff7923");
      glow(u, 0.04, z + 0.6, 4, "#db6925", true);
    }
  }
  for (const side of [-1, 1]) {
    if (!play) {
      house(side * 4.5, -4, 2.6, "#794452");
      house(side * 8, 2, 3.15, side > 0 ? "#853743" : "#554052");
      house(side * 11, 7, 3.6, "#753746");
      tree(side * 5.8, 3, 5);
      tree(side * 8, 8, 6.5);
      tree(side * 3.3, -1, 3.7);
    }
    for (const z of play ? [11, 21, 31, 41, 51, 78] : [4, 10]) {
      const x = side * (play ? (z === 78 ? 6.92 : 3.7) : z === 4 ? 4.5 : 5.9);
      if (play) {
        lamp(x, z);
        continue;
      }
      box(wood, x, 1.45, z, 0.12, 2.9, 0.12);
      box(wood, x, 0.35, z, 0.28, 0.7, 0.28);
      box(gold, x, 3, z, 0.42, 0.64, 0.42, 0, true);
      for (const d of [-1, 1])
        box(wood, x + d * 0.22, 3, z + 0.23, 0.045, 0.69, 0.05);
      put("peak", wood, x, 3.53, z, 0.61, 0.48, 0.61);
      box(wood, x, 2.66, z, 0.6, 0.1, 0.6);
      glow(x, 3, z + 0.31, 4);
      glow(x, 0.05, z, 6, "#ff9846", true);
    }
    if (!play)
      for (let i = 0; i < 70; i++)
        put(
          "ball",
          snow,
          side * (3.6 + rand() * 8),
          0,
          rand() * 16,
          1.3,
          rand() * 0.65,
          1,
        );
  }
  for (const { shape, lit, items } of batches.values()) {
    const mat =
      shape === "siding"
        ? surface("wood_table_001", 1)
        : shape === "halo"
          ? new T.MeshBasicMaterial({
              map: new T.CanvasTexture(canvas),
              transparent: true,
              depthWrite: false,
              blending: T.AdditiveBlending,
            })
          : lit
            ? new T.MeshBasicMaterial()
            : new T.MeshStandardMaterial({ flatShading: true });
    const mesh = new T.InstancedMesh(shapes[shape], mat, items.length);
    items.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = play && !lit && shape !== "ball";
    mesh.receiveShadow = mesh.castShadow;
    root.add(mesh);
  }
  if (play) {
    const shadow = root.userData.shade as T.InstancedMesh;
    for (const b of solids) {
      const c = b.getCenter(new T.Vector3()),
        size = b.getSize(new T.Vector3());
      if (Math.hypot(c.x, c.z) > 107 || b.min.y > 0.1 || shadow.count === 128)
        continue;
      obj.position.set(c.x + 0.24, 0.05, c.z - 0.15);
      obj.rotation.set(-Math.PI / 2, 0, 0);
      obj.scale.set(size.x * 2 + 2, size.z * 2 + 2, 1);
      obj.updateMatrix();
      shadow.setMatrixAt(shadow.count++, obj.matrix);
    }
  }
  root.userData.chimneys = chimneys;
  return root;
}
