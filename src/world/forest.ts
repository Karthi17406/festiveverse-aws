import * as T from "three";
import { noise } from "./alps";
import { clearing, creek, ground, places, road, block } from "./layout";
// An evergreen atlas generated from drooping boughs and snow-laden twigs.
function firTexture(random: () => number) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1024;
  const pen = c.getContext("2d")!;
  function stroke(
    x: number,
    y: number,
    u: number,
    v: number,
    w: number,
    color: string,
  ) {
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(u, v);
    pen.strokeStyle = color;
    pen.lineWidth = w;
    pen.stroke();
  }
  stroke(256, 1024, 256, 30, 14, "#402e31");
  for (let j = 0; j < 125; j++) {
    const y = 858 - j * 6.8,
      s = j % 2 ? 1 : -1,
      w = (y * 0.237 + 15) * (0.65 + random() * 0.45);
    stroke(256, y, 256 + s * w, y + w * 0.31, w * 0.08 + 1, "#243b41");
    for (let i = 0; i < 65; i++) {
      const t = random(),
        x = 256 + t * s * w,
        v = y + t * w * 0.31,
        l = (1 - t * 0.68) * (0.25 + random() * 0.29) * w;
      stroke(
        x,
        v,
        x + l * 0.38 * s,
        v + l * 0.74,
        2 + l * 0.13,
        random() < 0.52 ? "#122d33" : "#284742",
      );
      stroke(
        x,
        v - 1,
        x + s * l * 0.36,
        v - l * 0.25,
        2 + l * 0.12,
        random() < 0.38 ? "#8197a3" : "#365456",
      );
      if (random() < 0.55)
        stroke(
          x,
          v - l * 0.07,
          x + s * l * 0.36,
          v - l * 0.25,
          1 + l * 0.11,
          random() < 0.52 ? "#d3dfeb" : "#a1b5ce",
        );
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
export function forest(root: T.Group) {
  let seed = 778;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tex = firTexture(random),
    wind = { value: 0 };
  root.userData.wind = wind;
  // Fade obstructing foliage in the material. The camera retains its own radius.
  const observer = { value: new T.Vector3() };
  root.userData.observer = observer;
  const mat = new T.MeshBasicMaterial({
    map: tex,
    alphaTest: 0.36,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.wind = wind;
    s.uniforms.observer = observer;
    s.fragmentShader =
      "varying float conceal;\n" +
      s.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
      #include <alphatest_fragment>
      if(conceal>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<conceal) discard;
    `,
      );
    s.vertexShader =
      "uniform float wind;uniform vec3 observer;varying float conceal;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed.x+=.008*position.y*position.y*sin(wind+instanceMatrix[3].x);
        vec2 delta=observer.xz-cameraPosition.xz;
        vec2 tree=(modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz;
        float along=dot(tree,delta)/max(.001,dot(delta,delta));
        float gap=length(tree-delta*clamp(along,0.,1.));
        conceal=(1.-smoothstep(2.6,4.4,gap))*(1.-smoothstep(.88,1.13,along));`,
      );
  };
  function crossed(count: number) {
    const g = new T.BufferGeometry(),
      vertices = [],
      uv = [],
      idx = [];
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI) / count,
        x = 0.245 * Math.cos(a),
        z = 0.245 * Math.sin(a),
        k = i * 4;
      vertices.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  const patches = new Map<string, T.Matrix4[]>();
  for (let i = 0; i < 52000; i++) {
    const x = random() * 2020 - 1010,
      z = random() * 2020 - 1010,
      r = Math.hypot(x, z);
    if (
      r > 953 ||
      clearing(x, z) ||
      creek(x, z) > 0 ||
      ground(x, z) < -2 ||
      r < 97 ||
      road(x, z) < 7 ||
      places.some((l) => Math.hypot(l.x - x, l.z - z) < 32)
    )
      continue;
    if (noise(x / 110, z / 110) + 0.19 * random() < (r < 333 ? 0.84 : 0.34))
      continue;
    // Open up the shoreline into meadow rather than placing trees in the surf.
    if (r > 810 && noise(x / 41, z / 41) < 0.35 + 0.006 * (r - 810)) continue;
    if (r > 836 && Math.abs(x) < 36) continue;
    const h = 6 + random() * 15;
    const key = Math.floor(x / 164) + "," + Math.floor(z / 164);
    if (!patches.has(key)) patches.set(key, []);
    patches.get(key)!.push(
      new T.Matrix4()
        .makeRotationY(random() * Math.PI)
        .scale(
          new T.Vector3(
            h * (0.72 + random() * 0.5),
            h,
            h * (0.73 + random() * 0.48),
          ),
        )
        .setPosition(x, ground(x, z) - 0.45, z),
    );
    if (r < 970) block(x, z, 1.1, 1.1, h);
  }
  const models = [crossed(4), crossed(2)];
  const cores = new T.InstancedMesh(models[0], mat, 96);
  cores.count = 0;
  root.add(cores);
  root.userData.cores = cores;
  for (const trees of patches.values()) {
    const center = new T.Vector3().setFromMatrixPosition(trees[0]),
      lod = new T.LOD();
    lod.position.copy(center);
    models.forEach((g, i) => {
      const mesh = new T.InstancedMesh(g, mat, trees.length);
      trees.forEach((m, j) => {
        mesh.setMatrixAt(
          j,
          new T.Matrix4()
            .makeTranslation(-center.x, -center.y, -center.z)
            .multiply(m),
        );
        mesh.setColorAt(j, new T.Color().setScalar(0.56 + 0.43 * random()));
      });
      lod.addLevel(mesh, i * 240, 0.08);
    });
    lod.addLevel(new T.Group(), 1190);
    root.add(lod);
  }
}
// Layered radial branch fans for the landmark and close forest.
export function firGeometry(layers = 23) {
  const verts: number[] = [],
    colors: number[] = [];
  let seed = 132;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function triangle(a: number[], b: number[], c: number[], color: string) {
    verts.push(...a, ...b, ...c);
    const tint = new T.Color(color).multiplyScalar(0.62 + 0.38 * rand());
    for (let i = 0; i < 3; i++) colors.push(...tint.toArray());
  }
  for (let i = 0; i < layers; i++) {
    const y = 0.095 + (0.895 * i) / layers,
      r = (1 - y) * 0.216;
    for (let j = 0; j < 16; j++) {
      const a = (j + 0.7 * rand()) * 0.393 + i * 0.55,
        w = r * (0.84 + 0.26 * rand());
      const pt = (t: number, offset: number, h: number) => [
        w * (Math.cos(a) * t - Math.sin(a) * offset),
        y + h * w,
        w * (Math.sin(a) * t + Math.cos(a) * offset),
      ];
      const start = pt(0, 0, 0.44);
      triangle(start, pt(1, 0, -0.16), pt(0.67, 0.34, 0.02), "#13382e");
      triangle(start, pt(1, 0, -0.16), pt(0.67, -0.34, 0.02), "#0e2b2b");
      for (let k = 1; k < 8; k++) {
        const t = k * 0.119;
        for (const d of [-1, 1]) {
          const tip = t + 0.175,
            span = d * (1 - t * 0.77) * (0.21 + 0.17 * rand());
          triangle(
            pt(t, 0, 0.4 - t * 0.48),
            pt(tip, span, -t * 0.23),
            pt(tip + 0.04, 0, 0.27 - t * 0.46),
            rand() < 0.52 ? "#174537" : "#285646",
          );
          if (rand() < 0.44)
            triangle(
              pt(t, 0, 0.44 - t * 0.46),
              pt(tip, span, -t * 0.13),
              pt(tip, 0, 0.33 - t * 0.41),
              "#bed2db",
            );
        }
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}
