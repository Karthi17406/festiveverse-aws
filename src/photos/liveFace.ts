import {
  CanvasTexture,
  CircleGeometry,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  type Object3D,
} from "three";
import { cameraFeed } from "./render";
export function liveFace(scene: Object3D, id: string) {
  const head = scene.getObjectByName("head");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const mask = new Mesh(
    new CircleGeometry(0.117, 48),
    new MeshBasicMaterial({ map }),
  );
  mask.name = "liveFace";
  mask.rotation.y = Math.PI;
  mask.position.set(0, 0.106, -0.15);
  mask.visible = false;
  head?.add(mask);
  let last = -1;
  return {
    update(rect?: number[]) {
      const video = rect && cameraFeed(id);
      if (!rect || !video) {
        mask.visible = false;
        return;
      }
      if (last === video.currentTime && mask.visible) return;
      last = video.currentTime;
      const [x, y, right, bottom] = rect,
        w = right - x,
        h = bottom - y;
      if (w < 0.02 || h < 0.03 || x < 0 || right > 1 || y < 0 || bottom > 1) {
        mask.visible = false;
        return;
      }
      ctx.drawImage(
        video,
        (x + w * 0.07) * video.videoWidth,
        (y + h * 0.05) * video.videoHeight,
        w * 0.86 * video.videoWidth,
        h * 0.9 * video.videoHeight,
        0,
        0,
        192,
        192,
      );
      map.needsUpdate = true;
      mask.visible = true;
    },
    close() {
      mask.removeFromParent();
      map.dispose();
      mask.geometry.dispose();
      mask.material.dispose();
    },
  };
}
