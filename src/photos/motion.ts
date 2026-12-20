import { cameraFeed } from "./render";
import type { Live } from "../clubs/Floor";
import { solve } from "./rig";
import { Euler, Matrix4 } from "three";
export async function trackDance(
  id: string,
  live: Live,
  status: (s: string) => void,
  signal: AbortSignal,
  overlay?: HTMLCanvasElement | null,
) {
  const { PoseLandmarker, FaceLandmarker, HandLandmarker } =
    await import("@mediapipe/tasks-vision");
  const files = {
    wasmLoaderPath: new URL(
      "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js",
      import.meta.url,
    ).href,
    wasmBinaryPath: new URL(
      "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm",
      import.meta.url,
    ).href,
  };
  const models: { close: () => void }[] = [];
  let timer = 0;
  function cleanup() {
    clearTimeout(timer);
    models.splice(0).forEach((m) => m.close());
    live.motion.current = undefined;
    live.crop.current = undefined;
  }
  signal.addEventListener("abort", cleanup, { once: true });
  async function load<T extends { close: () => void }>(
    create: (delegate: "GPU" | "CPU") => Promise<T>,
  ) {
    if (signal.aborted) throw Error("Cancelled");
    const model = await create("GPU").catch(() => create("CPU"));
    if (signal.aborted) {
      model.close();
      throw Error("Cancelled");
    }
    models.push(model);
    return model;
  }
  const options = (model: string, delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: "/" + model + ".task", delegate },
    runningMode: "VIDEO" as const,
  });
  try {
    const pose = await load((d) =>
      PoseLandmarker.createFromOptions(
        files,
        options("pose_landmarker_lite", d),
      ),
    );
    const face = await load((d) =>
      FaceLandmarker.createFromOptions(files, {
        ...options("face_landmarker", d),
        outputFacialTransformationMatrixes: true,
      }),
    ).catch(() => undefined);
    const hand = await load((d) =>
      HandLandmarker.createFromOptions(files, {
        ...options("hand_landmarker", d),
        numHands: 2,
      }),
    ).catch(() => undefined);
    if (signal.aborted) return;
    let last = -1,
      frame = 0,
      seen = 0;
    let head = [0, 0, 0],
      hands: ReturnType<typeof handDetect> = [];
    function handDetect(video: HTMLVideoElement, t: number) {
      return hand?.detectForVideo(video, t).landmarks || [];
    }
    const draw = overlay?.getContext("2d");
    function loop() {
      if (signal.aborted) return;
      const now = performance.now(),
        v = cameraFeed(id);
      try {
        if (!v || (v.currentTime === last && now - seen > 550)) {
          live.motion.current = undefined;
          live.crop.current = undefined;
          head = [0, 0, 0];
          hands = [];
          status("Camera disabled");
        } else if (v && v.currentTime !== last) {
          last = v.currentTime;
          seen = now;
          const points = pose.detectForVideo(v, now).landmarks[0];
          if (frame++ % 2 === 0) {
            const result = face?.detectForVideo(v, now);
            const mat = result?.facialTransformationMatrixes[0]?.data;
            const e =
              mat &&
              new Euler().setFromRotationMatrix(
                new Matrix4().fromArray(mat),
                "YXZ",
              );
            head = e
              ? [e.x, -e.y, -e.z].map((x) => Math.max(-1, Math.min(1, x)))
              : [0, 0, 0];
            const f = result?.faceLandmarks[0];
            live.crop.current =
              f && live.face.current
                ? [f[234].x, f[10].y, f[454].x, f[152].y]
                : undefined;
          } else hands = handDetect(v, now);
          const body =
            points && solve(points, v.videoWidth / v.videoHeight, hands);
          const joints =
            body ||
            (head.some(Boolean) && !live.fallback.current
              ? Array<number>(24).fill(0)
              : undefined);
          if (joints) joints.splice(9, 3, ...head);
          live.motion.current = joints;
          status(
            (body ? "Tracking active" : "Body not visible") +
              (!face ? " · face unavailable" : "") +
              (!hand ? " · hands unavailable" : ""),
          );
          if (draw) {
            draw.clearRect(0, 0, 320, 200);
            draw.strokeStyle = "#68ffcd";
            draw.lineWidth = 3;
            if (points)
              for (const link of PoseLandmarker.POSE_CONNECTIONS) {
                const a = points[link.start],
                  b = points[link.end];
                if (a.visibility < 0.45 || b.visibility < 0.45) continue;
                draw.beginPath();
                draw.moveTo(320 * (1 - a.x), 200 * a.y);
                draw.lineTo(320 * (1 - b.x), 200 * b.y);
                draw.stroke();
              }
          }
        }
      } catch {
        cleanup();
        status("Tracking unavailable");
        return;
      }
      timer = window.setTimeout(
        loop,
        Math.max(16, 56 - (performance.now() - now)),
      );
    }
    loop();
  } catch (e) {
    cleanup();
    throw e;
  }
}
