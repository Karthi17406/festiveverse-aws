import type { Object3D } from "three";
import type { Member } from "./useRooms";
export function dance(
  scene: Object3D,
  member?: Pick<Member, "dance" | "dancingUntil">,
) {
  const now = Date.now();
  if (!member || !member.dancingUntil || member.dancingUntil <= now) {
    if (scene.userData.danced) {
      const hips = scene.getObjectByName("hips");
      if (hips) hips.rotation.y = 0;
      scene.userData.danced = false;
    }
    return;
  }
  scene.userData.danced = true;
  const t = (now / 1000) * 5;
  const hips = scene.getObjectByName("hips"),
    chest = scene.getObjectByName("chest");
  if (!hips || !chest) return;
  hips.rotation.y = member.dance === "Twirl" ? t : 0;
  chest.rotation.z =
    member.dance === "Sway" ? 0.38 * Math.sin(t) : 0.09 * Math.cos(t);
  chest.rotation.x = member.dance === "Bounce" ? 0.33 * Math.sin(t * 2) : 0;
  for (const side of [-1, 1]) {
    const arm = scene.getObjectByName("arm" + side);
    if (arm) arm.rotation.z = side * (1.2 + 0.8 * Math.sin(t + side));
  }
}
