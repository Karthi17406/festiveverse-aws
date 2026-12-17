// Original layered illustration. All drawing coordinates are in CSS pixels.
export function postcard(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(2, devicePixelRatio);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  let seed = 402;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function wash(top: number, bottom: number, ...colors: string[]) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  function haze(x: number, y: number, r: number, c: string) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, c.slice(0, 7) + "00");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function poly(c: string, ...points: number[]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let j = 0; j < points.length; j += 2)
      ctx.lineTo(points[j], points[j + 1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = wash(
    0,
    h * 0.67,
    "#0b1939",
    "#18335e",
    "#295b80",
    "#507493",
    "#8094af",
  );
  ctx.fillRect(0, 0, w, h);
  haze(w / 2, 0.58 * h, h * 0.39, "#ffd48560");
  for (let i = 0; i < (w * h) / 3100; i++) {
    const x = w * rnd(),
      y = h * 0.59 * rnd(),
      r = 0.25 + 1.94 * rnd() ** 3;
    const tint = rnd() > 0.87 ? "#ffe0a4" : "#eef5ff";
    ctx.globalAlpha = 0.25 + rnd() * 0.73;
    haze(x, y, r * 4.85, tint + "88");
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.68);
  for (let i = 0; i <= w + 1; i++) {
    const u = i / w;
    ctx.lineTo(
      i,
      h *
        (0.559 +
          0.016 * Math.sin(u * 19) +
          0.011 * Math.sin(u * 49 + 1) +
          0.005 * Math.cos(u * 121) +
          0.003 * Math.sin(u * 214) +
          0.018 * Math.cos(u * 12 + 1.5)),
    );
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fillStyle = wash(h * 0.527, h * 0.66, "#adbee0", "#7996bd", "#1b3058");
  ctx.fill();
  for (let i = 0; i < w * 0.32; i++) {
    const x = rnd() * w,
      y = 0.661 * h,
      height =
        h *
        (0.012 + 0.085 * rnd() ** 2) *
        Math.min(1, 0.09 + Math.abs(x / w - 0.5) * 3.7);
    const color = "#0b1b36";
    ctx.fillStyle = color;
    ctx.fillRect(
      x - height * 0.017,
      y - height * 0.91,
      height * 0.034,
      height * 0.91,
    );
    for (let j = 0; j < 9; j++) {
      const t = j / 9,
        l = height * (0.026 + 0.23 * t),
        a = y - height + height * t * 0.84;
      poly(
        color,
        x,
        a,
        x - l,
        a + height * 0.22,
        x,
        a + height * 0.19,
        x + l,
        a + height * 0.22,
      );
    }
  }
  ctx.fillStyle = wash(
    0.655 * h,
    h,
    "#0b1c38",
    "#a0aec9",
    "#79849e",
    "#5c6783",
    "#495673",
    "#3e4a66",
    "#344059",
  );
  ctx.fillRect(0, h * 0.655, w, h * 0.345);
  for (let i = 0; i < 5000; i++) {
    const y = 0.671 + rnd() * 0.329;
    ctx.fillStyle = rnd() > 0.4 ? "#fff1" : "#0a214712";
    ctx.globalAlpha = rnd() * 0.48;
    ctx.fillRect(rnd() * w, y * h, 1 + rnd() * 76, 0.25 + rnd());
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(w * 0.5, h * 0.704);
  const scale = (h * 0.354) / 300;
  ctx.scale(scale, scale);
  haze(0, -149, 216, "#ffe3aa38");
  ctx.fillStyle = "#e2efff";
  ctx.beginPath();
  ctx.ellipse(0, 4, 76, 7, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = "#42567b88";
  ctx.beginPath();
  ctx.ellipse(0, 1, 70, 6, 0, 0, 7);
  ctx.fill();
  poly("#513324", -11, 1, -8, -70, 8, -70, 11, 1);
  for (let j = -9; j < 10; j += 2) {
    ctx.fillStyle = rnd() > 0.5 ? "#281b1b" : "#9b6940";
    ctx.fillRect(j, -38, 1, 37);
  }
  for (let tier = 0; tier < 7; tier++) {
    const r = 88 - tier * 11.1,
      y = -22 - tier * 32.4;
    const arc = (t: number) => y - 27 * t * t;
    for (const d of [1, -1]) {
      poly("#0b302d", 0, y - 72, d * r, y - 26, 0, y + 1);
      for (let k = 45; k >= 0; k--) {
        const t = k / 45,
          x = t * r * d,
          b = arc(t) + rnd() * 8;
        const dx = d * (2 + t * 10),
          len = 24 + rnd() * 13;
        if (k > 40 || k % 13 === 0)
          poly(
            "#f1fbff",
            x - dx * 1.8,
            b - len - 10,
            x + dx * 0.34,
            b + 1,
            x - dx * 1.1,
            b - 15,
          );
        poly(
          ["#0f483d", "#185849", "#113c33", "#246751"][Math.floor(rnd() * 4)],
          x - dx * 1.8,
          b - len - 4,
          x,
          b,
          x - dx * 2.7 - d * 3,
          b - 11,
        );
        for (let q = 0; q < 4; q++) {
          const v = rnd() * 13;
          poly(
            rnd() > 0.56 ? "#32816a" : "#0e392e",
            x - dx * 0.95,
            b - v - 12,
            x - dx * 0.06,
            b - v,
            x - dx * 1.3,
            b - v - 5,
          );
        }
      }
    }
    const radius = r * 0.9;
    ctx.strokeStyle = "#392f20";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = -radius; i <= radius; i++) ctx.lineTo(i, arc(i / r) - 13);
    ctx.stroke();
    for (let j = -Math.floor(radius / 9); j <= Math.floor(radius / 9); j++) {
      const x = j * 9,
        b = arc(x / r) - 10;
      haze(x, b, 14, "#ffb53f85");
      ctx.fillStyle = rnd() > 0.24 ? "#ffdf93" : "#eda652";
      ctx.beginPath();
      ctx.arc(x, b, 1.3 + rnd() * 0.82, 0, 7);
      ctx.fill();
    }
  }
  haze(0, -294, 38, "#ffbb4cee");
  const points = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 5 : 11;
    points.push(
      Math.sin((i * Math.PI) / 5) * r,
      -294 - Math.cos((i * Math.PI) / 5) * r,
    );
  }
  poly("#ffcc50", ...points);
  ctx.strokeStyle = "#855317";
  ctx.lineWidth = 0.86;
  ctx.stroke();
  poly("#fff9e3", 0, -303, 2, -295, 0, -291, -2, -295);
  ctx.restore();
}
