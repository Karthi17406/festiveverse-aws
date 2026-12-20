import { create } from "zustand";
import { usePlayer } from "./player";

type Channel = "music" | "nature";
export const levels = create(() => ({ music: 0.68, nature: 0.56 }));
let sound: ReturnType<typeof setup> | undefined;
function setup() {
  const ctx = new AudioContext();
  const music = ctx.createGain(),
    nature = ctx.createGain();
  for (const [key, node] of Object.entries({ music, nature })) {
    node.gain.value = levels.getState()[key as Channel];
    node.connect(ctx.destination);
  }
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 7, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function breeze(freq: number, volume: number, rate: number) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = "lowpass";
    filter.frequency.value = freq;
    const gust = ctx.createOscillator(),
      depth = ctx.createGain();
    gust.frequency.value = rate;
    depth.gain.value = freq * 0.44;
    gust.connect(depth).connect(filter.frequency);
    gust.start();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(nature);
    source.start(0, Math.random() * 6);
    return gain;
  }
  breeze(280, 0.102, 0.073);
  breeze(950, 0.027, 0.113);
  const stream = breeze(2900, 0, 0.47);
  let beat = 0;
  function bell() {
    if (ctx.state !== "running") return;
    const { x, z } = usePlayer.getState();
    const distance = Math.hypot(
      Math.abs(x) - 146,
      Math.max(0, Math.abs(z) - 40),
    );
    stream.gain.setTargetAtTime(
      0.058 * Math.max(0, 1 - distance / 28),
      ctx.currentTime,
      0.38,
    );
    const n = [0, 7, 12, 16, 14, 7, 4, 7, -3, 4, 9, 12, 11, 7, 2, 7][
      beat++ % 16
    ];
    const o = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime;
    o.frequency.value = 261.63 * 2 ** (n / 12);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.064, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3);
    o.connect(gain).connect(music);
    o.start();
    o.stop(now + 3);
  }
  const interval = window.setInterval(bell, 550);
  return { ctx, music, nature, interval };
}
export function volume(channel: Channel, value: number) {
  levels.setState({ [channel]: value });
  if (sound)
    sound[channel].gain.setTargetAtTime(value, sound.ctx.currentTime, 0.035);
}
export function quietVillage() {
  const ctx = sound?.ctx;
  if (ctx?.state !== "running") return;
  void ctx.suspend();
  return () => {
    void ctx.resume();
  };
}
export async function toggleSound() {
  if (!sound) {
    sound = setup();
    await sound.ctx.resume();
  } else if (sound.ctx.state === "running") await sound.ctx.suspend();
  else await sound.ctx.resume();
  return sound.ctx.state === "running";
}
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    if (sound) {
      window.clearInterval(sound.interval);
      void sound.ctx.close();
    }
  });

export function chime() {
  if (sound && sound.ctx.state !== "running") return;
  const ctx = sound?.ctx ?? new AudioContext();
  const start = ctx.currentTime;
  [659, 988, 1318, 1976].forEach((hz, i) => {
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain(),
      at = start + i * 0.065;
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0.055 * levels.getState().nature, at);
    gain.gain.linearRampToValueAtTime(0, at + 0.45);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.46);
  });
  if (!sound) window.setTimeout(() => void ctx.close(), 900);
}
