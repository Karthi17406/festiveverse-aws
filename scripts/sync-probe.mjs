// Controlled flash/tone diagnostic. This measures decoded tracks, not physical speaker/display timing.
export async function installProbe(page) {
  await page.evaluate(() => {
    const ctx = new AudioContext(),
      canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const draw = canvas.getContext("2d");
    const oscillator = ctx.createOscillator(),
      level = ctx.createGain(),
      dest = ctx.createMediaStreamDestination();
    oscillator.frequency.value = 750;
    oscillator.connect(level).connect(dest);
    oscillator.start();
    function paint() {
      const on = performance.now() % 1200 < 350;
      draw.fillStyle = on ? "white" : "black";
      draw.fillRect(0, 0, 480, 270);
      level.gain.value = on ? 0.35 : 0;
    }
    paint();
    setInterval(paint, 30);
    navigator.mediaDevices.getUserMedia = async ({ audio, video }) => {
      const stream = new MediaStream();
      if (audio) stream.addTrack(dest.stream.getAudioTracks()[0]);
      if (video) stream.addTrack(canvas.captureStream(24).getVideoTracks()[0]);
      return stream;
    };
  });
}
export async function measureProbe(page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("audio")].some(
      (a) => a.srcObject?.getAudioTracks().length,
    ),
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll("figure")].some(
      (f) =>
        f.textContent.includes("Robin") &&
        f.querySelector("video")?.videoWidth > 0,
    ),
  );
  const offsets = await page.evaluate(async () => {
    const video = [...document.querySelectorAll("figure")]
      .find((el) => el.textContent.includes("Robin"))
      .querySelector("video");
    const audio = [...document.querySelectorAll("audio")].find(
      (a) => a.srcObject?.getAudioTracks().length,
    );
    const ctx = new AudioContext();
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(audio.srcObject).connect(analyser);
    const samples = new Float32Array(512);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const draw = canvas.getContext("2d", { willReadFrequently: true });
    const flashes = [],
      tones = [];
    let white = false,
      loud = false;
    const timer = setInterval(() => {
      draw.drawImage(video, 0, 0, 1, 1);
      const on = draw.getImageData(0, 0, 1, 1).data[0] > 160;
      analyser.getFloatTimeDomainData(samples);
      const signal = samples.some((n) => Math.abs(n) > 0.04);
      if (on && !white) flashes.push(performance.now());
      if (signal && !loud) tones.push(performance.now());
      white = on;
      loud = signal;
    }, 12);
    await new Promise((resolve) => setTimeout(resolve, 8500));
    clearInterval(timer);
    await ctx.close();
    return flashes
      .slice(1)
      .map((t) => Math.round(tones.find((v) => Math.abs(t - v) < 550) - t))
      .filter(Number.isFinite);
  });
  console.log("Synthetic decoded tone minus flash onset, ms", offsets);
  if (offsets.length < 3) throw Error("Insufficient matching synthetic pulses");
}
