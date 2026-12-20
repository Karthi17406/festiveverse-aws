import type { Object3D } from "three";
import { cameraFeed } from "./render";
import type { Live } from "../clubs/Floor";

const bones = [
  "arm-1",
  "elbow-1",
  "arm1",
  "elbow1",
  "thigh-1",
  "shin-1",
  "thigh1",
  "shin1",
  "chest",
];
export function poseRig(scene: Object3D, joints: number[]) {
  bones.forEach((name, i) => {
    const bone = scene.getObjectByName(name);
    if (bone) bone.rotation.z = joints[i];
  });
}
export async function trackDance(
  id: string,
  live: Live,
  status: (msg: string) => void,
  signal: AbortSignal,
) {
  const { PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const loader = new URL(
    "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js",
    import.meta.url,
  );
  const wasm = new URL(
    "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm",
    import.meta.url,
  );
  const detector = await PoseLandmarker.createFromOptions(
    { wasmLoaderPath: loader.href, wasmBinaryPath: wasm.href },
    {
      baseOptions: { modelAssetPath: "/pose_landmarker_lite.task" },
      runningMode: "VIDEO",
      numPoses: 1,
    },
  );
  if (signal.aborted) {
    detector.close();
    return;
  }
  const timer = setInterval(() => {
    const video = cameraFeed(id);
    const points =
      video && detector.detectForVideo(video, performance.now()).landmarks[0];
    if (!video || !points) {
      live.motion.current = undefined;
      status("Show your body in the enabled call camera");
      return;
    }
    const angle = (a: number, b: number) =>
      Math.atan2(
        (points[b].x - points[a].x) * video.videoWidth,
        (points[b].y - points[a].y) * video.videoHeight,
      );
    const relative = (a: number, b: number, c: number) => {
      const d = angle(b, c) - angle(a, b);
      return Math.atan2(Math.sin(d), Math.cos(d));
    };
    const joints: number[] = [];
    for (const root of [11, 12, 23, 24]) {
      const visible = points[root + 2].visibility > 0.45;
      joints.push(
        visible ? angle(root, root + 2) : 0,
        visible && points[root + 4].visibility > 0.45
          ? relative(root, root + 2, root + 4)
          : 0,
      );
    }
    joints.push(
      Math.max(-0.5, Math.min(0.5, (points[11].y - points[12].y) * 3)),
    );
    live.motion.current = joints;
    status("Live motion on");
  }, 125);
  signal.addEventListener(
    "abort",
    () => {
      clearInterval(timer);
      detector.close();
      live.motion.current = undefined;
    },
    { once: true },
  );
}
