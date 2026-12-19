import { useGLTF } from "@react-three/drei";
import { useMemo, useEffect } from "react";
import { Color, SkinnedMesh } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";

export const coats = {
  Evergreen: "#178580",
  Cranberry: "#c32448",
  Blueberry: "#4563da",
  Honey: "#df8525",
};
export type Coat = keyof typeof coats;

export function useOutfit(coat: Coat) {
  const { scene, animations } = useGLTF("/robin.glb");
  const model = useMemo(() => {
    const copy = clone(scene);
    const base = new Color(coats.Evergreen),
      tint = new Color(coats[coat]);
    copy.traverse((mesh) => {
      if (!(mesh instanceof SkinnedMesh)) return;
      mesh.geometry = mesh.geometry.clone();
      const colors = mesh.geometry.getAttribute("color");
      const v = new Color();
      for (let i = 0; i < colors.count; i++) {
        v.fromBufferAttribute(colors, i);
        if (
          Math.abs(v.r - base.r) +
            Math.abs(v.g - base.g) +
            Math.abs(v.b - base.b) <
          0.001
        )
          colors.setXYZ(i, tint.r, tint.g, tint.b);
      }
    });
    return copy;
  }, [scene, coat]);
  useEffect(
    () => () =>
      model.traverse((m) => {
        if (m instanceof SkinnedMesh) {
          m.geometry.dispose();
          m.skeleton.dispose();
        }
      }),
    [model],
  );
  return { scene: model, animations };
}
