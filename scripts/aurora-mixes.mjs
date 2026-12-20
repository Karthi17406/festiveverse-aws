// Regenerate the five original instrumental arrangements on macOS with node scripts/aurora-mixes.mjs.
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scores = [
  [
    "bells",
    "Jingle Bells · Polar House",
    126,
    "CCFGCCFC",
    "EEE-EEE- EGCDE--- FFFFFEEE EDDED-G- EEE-EEE- EGCDE--- FFFFFEEE GGFDC---",
  ],
  [
    "joy",
    "Ode to Joy · Northern Lights",
    120,
    "CGCGCGGC",
    "E-E-F-G- G-F-E-D- C-C-D-E- E--DD--- E-E-F-G- G-F-E-D- C-C-D-E- D--CC---",
  ],
  [
    "holly",
    "Deck the Halls · Holly Disco",
    132,
    "CGCCCGCC",
    "G--FE-DC D-E-C--- DEFGE--D C-B-C--- G--FE-DC D-E-C--- DEFGE--D C-B-C---",
  ],
  [
    "elise",
    "Für Elise · Midnight Pulse",
    116,
    "aaEaaaEa",
    "eXeXebdc a---CEab E---Eabc a---E-eX eXeXebdc a---CEab E---Ecba a-------",
  ],
  [
    "star",
    "Twinkle Twinkle · Starlight Bounce",
    110,
    "CFFCCGCG",
    "C-C-G-G- a-a-G--- F-F-E-E- D-D-C--- G-G-F-F- E-E-D--- G-G-F-F- E-E-D---",
  ],
];
const notes = {
  A: 57,
  B: 59,
  C: 60,
  D: 62,
  E: 64,
  F: 65,
  G: 67,
  a: 69,
  b: 71,
  c: 72,
  d: 74,
  X: 75,
  e: 76,
};
const chords = {
  C: [48, 52, 55],
  F: [41, 45, 48],
  G: [43, 47, 50],
  a: [45, 48, 52],
  E: [40, 44, 47],
};
const rate = 44100,
  tau = 2 * Math.PI,
  sin = Math.sin;
const dir = mkdtempSync(join(tmpdir(), "aurora-"));
const catalog = [];
for (const [index, [slug, name, bpm, harmony, score]] of scores.entries()) {
  const beat = 60 / bpm,
    duration = 132 * beat,
    n = Math.round(duration * rate);
  const left = new Float32Array(n),
    right = new Float32Array(n);
  let seed = 19;
  function voice(start, midi, len, volume, pan, kind) {
    const offset = Math.round(start * beat * rate),
      seconds = len * beat;
    const w = tau * 440 * 2 ** ((midi - 69) / 12);
    let last = 0;
    for (let i = 0; i < seconds * rate && offset + i < n; i++) {
      const t = i / rate,
        p = w * t;
      let x;
      if (kind === "kick")
        x = sin(48 * tau * t + 34 * (1 - Math.exp(-38 * t))) * Math.exp(-9 * t);
      else if (kind === "hat" || kind === "clap") {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        x = (noise - last) * Math.exp(-t * (kind === "hat" ? 43 : 20));
        last = kind === "hat" ? noise : noise * 0.35;
      } else if (kind === "bass")
        x = (sin(p) + 0.25 * sin(2 * p)) * Math.exp(-3 * t);
      else if (kind === "pad")
        x =
          (sin(p) + sin(p * 1.004)) * 0.5 * Math.min(1, t * 14) * Math.exp(-t);
      else
        x =
          (sin(p + (1.6 - index * 0.26) * sin(2 * p) * Math.exp(-9 * t)) +
            0.24 * sin(3.006 * p)) *
          Math.exp(-t * (2 + index * 0.4));
      x *= volume * Math.min(1, i / 100, (seconds - t) * 35);
      left[offset + i] += x * (1 - pan);
      right[offset + i] += x * (1 + pan);
    }
  }
  for (let bar = 0; bar < 32; bar++) {
    const b = bar * 4,
      full = bar >= 4 && (bar < 16 || bar >= 20);
    const chord = chords[harmony[bar % 8]];
    const line = score.split(" ")[bar % 8];
    if (line.length !== 8) throw Error(line);
    for (let j = 0; j < 8; j++) {
      if (line[j] === "-") continue;
      let end = j + 1;
      while (line[end] === "-") end++;
      const pitch = notes[line[j]] + (index === 3 ? 0 : 12);
      voice(b + j / 2, pitch, (end - j) * 0.5 + 0.18, 0.27, 0, "lead");
      voice(b + j / 2 + 0.75, pitch, 0.53, 0.061, j % 2 ? 0.6 : -0.6, "lead");
      if (bar >= 20) voice(b + j / 2, pitch - 12, 0.48, 0.12, 0.2, "lead");
    }
    for (let k = 0; k < 4; k++) {
      const t = b + k;
      if (full || (bar >= 2 && bar < 4)) voice(t, 0, 0.84, 0.64, 0, "kick");
      if (full && k % 2) voice(t, 0, 0.42, 0.24, -0.12, "clap");
      if (full || bar === 19) voice(t + 0.5, 0, 0.33, 0.13, 0.32, "hat");
      if (full) voice(t + 0.5, chord[0] - 12, 0.49, 0.43, 0, "bass");
      if (!k || full)
        chord.forEach((m, i) =>
          voice(
            t + (full ? 0.37 : 0),
            m + 12,
            full ? 0.6 : 3.8,
            0.1,
            (i - 1) * 0.55,
            "pad",
          ),
        );
      if ((bar >= 8 && bar < 16) || bar >= 24)
        voice(
          t + 0.75,
          chord[(k + bar) % 3] + 24,
          0.25,
          0.094,
          k % 2 ? 0.63 : -0.63,
          "lead",
        );
    }
  }
  voice(128, index === 3 ? 69 : 60, 3, 0.25, 0, "pad");
  const wav = Buffer.alloc(44 + n * 4);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    wav.writeInt16LE(30000 * Math.tanh(left[i] * 1.6), 44 + i * 4);
    wav.writeInt16LE(30000 * Math.tanh(right[i] * 1.6), 46 + i * 4);
  }
  const id = "starter-" + slug,
    path = join(dir, id + ".wav");
  writeFileSync(path, wav);
  execFileSync("afconvert", [
    "-f",
    "m4af",
    "-d",
    "aac",
    "-b",
    "160000",
    path,
    "public/music/" + id + ".m4a",
  ]);
  unlinkSync(path);
  catalog.push({ id, name, duration: n / rate });
}
rmdirSync(dir);
writeFileSync(
  "backend/starterTracks.json",
  JSON.stringify(catalog, null, 2) + "\n",
);
