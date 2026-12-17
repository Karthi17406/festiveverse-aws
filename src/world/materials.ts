import * as T from "three";
export function surface(id: "snow_02" | "wood_table_001", scale: number) {
  function load(map: string) {
    const t = new T.TextureLoader().load(
      "/textures/" + id + "_" + map + ".jpg",
    );
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.setScalar(scale);
    t.anisotropy = 4;
    if (map === "diff") t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  return new T.MeshStandardMaterial({
    map: load("diff"),
    normalMap: load("nor_gl"),
    roughnessMap: load("rough"),
    normalScale: new T.Vector2(0.51, 0.51),
  });
}
