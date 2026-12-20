import {
  Box3,
  CanvasTexture,
  CircleGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { RootState } from "@react-three/fiber";

export type Participant = {
  id: string;
  name: string;
  face: boolean;
  align: boolean;
};
export type Lens = {
  yaw: number;
  pitch: number;
  zoom: number;
  wide: boolean;
  pose?: string;
};
export const defaults: Lens = { yaw: 0, pitch: 9, zoom: 1, wide: false };
export function cameraFeed(id: string) {
  const video = document.querySelector<HTMLVideoElement>(
    '[data-feed="' + CSS.escape(id) + '"] video',
  );
  const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
  if (
    video &&
    video.readyState >= 2 &&
    video.videoWidth &&
    !video.paused &&
    track?.enabled &&
    track.readyState === "live" &&
    !track.muted
  )
    return video;
}
function faceMesh(p: Participant) {
  const video = cameraFeed(p.id);
  if (!video)
    throw Error(
      p.name +
        "’s call camera is unavailable. Enable the camera or choose cartoon faces.",
    );
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const size = Math.min(video.videoWidth, video.videoHeight) * 0.88;
  canvas
    .getContext("2d")!
    .drawImage(
      video,
      (video.videoWidth - size) / 2,
      (video.videoHeight - size) / 2,
      size,
      size,
      0,
      0,
      256,
      256,
    );
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new CircleGeometry(0.126, 48),
    new MeshBasicMaterial({ map: texture }),
  );
  mesh.scale.y = 0.88;
  mesh.position.set(0, 0.087, -0.148);
  mesh.rotation.y = Math.PI;
  return mesh;
}

// A second pass over the live rig, never a screenshot of the page.
export function renderPhoto(
  { gl, scene }: RootState,
  people: Participant[],
  lens: Lens,
  width: number,
) {
  if (gl.getContext().isContextLost())
    throw Error("Graphics unavailable. Please retry.");
  const height = (width * 9) / 16;
  const camera = new PerspectiveCamera(lens.wide ? 68 : 44, 16 / 9, 0.05, 180);
  const target = new WebGLRenderTarget(width, height, {
    colorSpace: SRGBColorSpace,
    samples: width > 800 ? 2 : 0,
  });
  const previous = gl.getRenderTarget();
  const restore: (() => void)[] = [];
  const bounds = new Box3();
  const yaw = (lens.yaw * Math.PI) / 180,
    pitch = (lens.pitch * Math.PI) / 180;
  const aligned = people.filter((p) => p.align);
  try {
    const avatars = scene.children.filter((o) => o.userData.dancer);
    const marker = scene.getObjectByName("gather");
    if (marker) {
      const visible = marker.visible;
      marker.visible = false;
      restore.push(() => {
        marker.visible = visible;
      });
    }
    // Only volunteers move in the photo pass. Keep a projected slot free
    // for everyone who chose to stay at their dance-floor position.
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const occupied = avatars
      .filter((o) => people.some((p) => !p.align && p.id === o.userData.dancer))
      .map((o) => o.position.dot(right));
    const slots = new Map<string, number>();
    for (const [i, p] of aligned.entries()) {
      let x = (i - (aligned.length - 1) / 2) * 1.18;
      if (occupied.some((other) => Math.abs(x - other) < 1.1)) {
        let n = 1;
        do {
          x = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.18;
          n++;
        } while (occupied.some((other) => Math.abs(x - other) < 1.1));
      }
      occupied.push(x);
      slots.set(p.id, x);
    }
    for (const avatar of avatars) {
      const visible = avatar.visible,
        position = avatar.position.clone(),
        rotation = avatar.rotation.clone();
      restore.push(() => {
        avatar.visible = visible;
        avatar.position.copy(position);
        avatar.rotation.copy(rotation);
      });
      const p = people.find((p) => p.id === avatar.userData.dancer);
      if (!p) {
        avatar.visible = false;
        continue;
      }
      if (p.align) {
        avatar.position.copy(right).multiplyScalar(slots.get(p.id)!);
        if (lens.pose)
          for (const side of [-1, 1]) {
            const arm = avatar.getObjectByName("arm" + side);
            const elbow = avatar.getObjectByName("elbow" + side);
            if (!arm || !elbow) continue;
            const shoulder = arm.quaternion.clone(),
              forearm = elbow.quaternion.clone();
            const up = lens.pose === "Cheer" || side === 1;
            arm.rotation.set(0.15, 0, side * (up ? 2.1 : 0.4));
            elbow.rotation.set(0.12, 0, side * (up ? 0.8 : 0.2));
            restore.push(() => {
              arm.quaternion.copy(shoulder);
              elbow.quaternion.copy(forearm);
            });
          }
      }
      avatar.rotation.y = yaw + Math.PI;
      bounds.expandByPoint(avatar.position);
      const tag = avatar.children.find((o) => o.type === "Sprite");
      if (tag) {
        const was = tag.visible;
        tag.visible = false;
        restore.push(() => {
          tag.visible = was;
        });
      }
      // The dance-floor opt-in never grants photo permission.
      const overlay = avatar.getObjectByName("liveFace");
      const useCrop = p.face && overlay?.visible;
      if (overlay && !useCrop) {
        const was = overlay.visible;
        overlay.visible = false;
        restore.push(() => {
          overlay.visible = was;
        });
      }
      if (p.face && !useCrop) {
        const head = avatar.getObjectByName("head");
        if (!head) throw Error("Avatar is still loading");
        const face = faceMesh(p);
        head.add(face);
        restore.push(() => {
          head.remove(face);
          face.geometry.dispose();
          face.material.map?.dispose();
          face.material.dispose();
        });
      }
    }
    if (
      !people.length ||
      people.some(
        (p) => !avatars.some((o) => o.userData.dancer === p.id && o.visible),
      )
    )
      throw Error("Waiting for participating avatars…");
    const center = bounds.getCenter(new Vector3());
    center.y = 1.03;
    const direction = new Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );

    const tangent = Math.tan((camera.fov * Math.PI) / 360);
    let distance = 0;
    for (const o of avatars.filter((o) => o.visible)) {
      const delta = o.position.clone().sub(center);
      delta.y = 0;
      const horizontal =
        (Math.abs(delta.dot(right)) + 0.75) / (tangent * camera.aspect);
      const vertical =
        (1.3 + Math.abs(delta.dot(direction) * Math.tan(pitch))) / tangent;
      distance = Math.max(
        distance,
        delta.dot(direction) + Math.max(horizontal, vertical) + 0.25,
      );
    }
    camera.position
      .copy(center)
      .addScaledVector(direction, distance / lens.zoom);
    camera.lookAt(center);
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, camera);
    const bytes = new Uint8Array(width * height * 4);
    gl.readRenderTargetPixels(target, 0, 0, width, height, bytes);
    if (!bytes.some((n) => n))
      throw Error("Could not read the stage. Retry at a lower resolution.");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!,
      data = ctx.createImageData(width, height);
    const stride = width * 4;
    for (let y = 0; y < height; y++)
      data.data.set(
        bytes.subarray(y * stride, (y + 1) * stride),
        (height - y - 1) * stride,
      );
    ctx.putImageData(data, 0, 0);
    return canvas;
  } finally {
    gl.setRenderTarget(previous);
    target.dispose();
    for (const reset of restore) reset();
    scene.updateMatrixWorld();
  }
}
export const filters = {
  Original: "none",
  "Aurora Neon": "saturate(1.75) contrast(1.12) hue-rotate(16deg)",
  Cinematic: "contrast(1.24) saturate(.8)",
  "Christmas Celebration": "saturate(1.45) sepia(.22)",
  Vintage: "sepia(.66) contrast(.9)",
  Polaroid: "brightness(1.13) saturate(.84)",
};
export function decorate(
  original: HTMLCanvasElement,
  style: keyof typeof filters,
  border: boolean,
  label: string,
) {
  const output = document.createElement("canvas"),
    w = (output.width = original.width),
    h = (output.height = original.height);
  const ctx = output.getContext("2d")!;
  ctx.filter = filters[style];
  ctx.drawImage(original, 0, 0);
  ctx.filter = "none";
  if (style === "Cinematic") {
    ctx.fillStyle = "#050611";
    ctx.fillRect(0, 0, w, h * 0.075);
    ctx.fillRect(0, h * 0.925, w, h * 0.075);
  }
  if (style === "Polaroid") {
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = w * 0.045;
    ctx.strokeRect(0, 0, w, h);
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
  }
  if (border || style === "Christmas Celebration") {
    ctx.strokeStyle = style === "Christmas Celebration" ? "#bf2241" : "#f4d490";
    ctx.lineWidth = w * 0.007;
    ctx.strokeRect(w * 0.012, w * 0.012, w * 0.976, h - w * 0.024);
    ctx.font = w * 0.034 + "px serif";
    ctx.fillStyle = "#fff0c6";
    for (const x of [0.019, 0.951])
      for (const y of [0.091, 0.95]) ctx.fillText("❄", x * w, y * h);
  }
  if (label) {
    ctx.fillStyle = style === "Polaroid" ? "#17213d" : "white";
    ctx.shadowColor = "#101029";
    ctx.shadowBlur = style === "Polaroid" ? 0 : 8;
    ctx.font = "bold " + w * 0.021 + "px Manrope";
    ctx.textAlign = "center";
    ctx.fillText(label, w / 2, h * 0.935, w * 0.8);
  }
  return output;
}
export const png = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(Error("PNG export failed"))), "image/png"),
  );
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.download = name + ".png";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
