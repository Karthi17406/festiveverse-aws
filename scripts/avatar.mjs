import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { writeFile } from "node:fs/promises";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const bones = [],
  positions = [],
  colors = [],
  indices = [],
  joints = [],
  weights = [];
function bone(name, parent, x, y, z = 0) {
  const b = new T.Bone();
  b.name = name;
  b.position.set(x, y, z);
  parent?.add(b);
  bones.push(b);
  return b;
}
// Cross sections in bone space: height, horizontal and depth radii, center offsets.
function tailor(b, color, rows) {
  b.updateWorldMatrix(true, false);
  const c = new T.Color(color);
  for (const [i, [y, w, d = w, x = 0, z = 0]] of rows.entries()) {
    for (let j = 0; j < 14; j++) {
      const a = (j * Math.PI) / 7,
        k = positions.length / 3,
        n = j === 13 ? k - 13 : k + 1;
      positions.push(
        ...new T.Vector3(x + w * Math.cos(a), y, z + d * Math.sin(a))
          .applyMatrix4(b.matrixWorld)
          .toArray(),
      );
      colors.push(...c.toArray());
      joints.push(bones.indexOf(b), 0, 0, 0);
      weights.push(1, 0, 0, 0);
      if (i) indices.push(k - 14, k, n, n, n - 14, k - 14);
    }
  }
}
const hips = bone("hips", null, 0, 0.91),
  chest = bone("chest", hips, 0, 0.13),
  head = bone("head", chest, 0, 0.46);
const red = "#c51937",
  cream = "#fff3d6",
  ink = "#192239",
  leather = "#512736",
  coat = "#178580",
  skin = "#d99162",
  gold = "#ffbe43";
tailor(chest, coat, [
  [-0.26, 0],
  [-0.26, 0.22, 0.16],
  [-0.21, 0.23, 0.16],
  [0, 0.17, 0.135],
  [0.23, 0.208, 0.149],
  [0.31, 0.218, 0.138],
  [0.38, 0.14, 0.105],
  [0.39, 0],
]);
tailor(chest, cream, [
  [-0.26, 0.226, 0.165],
  [-0.215, 0.234, 0.165],
]);
tailor(chest, leather, [
  [-0.085, 0.199, 0.154],
  [-0.03, 0.19, 0.15],
]);
tailor(head, skin, [
  [-0.09, 0.08],
  [0.017, 0.077],
  [0.034, 0.067, 0.095, 0, -0.03],
  [0.086, 0.118, 0.119, 0, -0.015],
  [0.19, 0.126, 0.14],
  [0.25, 0.097],
  [0.29, 0],
]);
tailor(head, leather, [
  [0.047, 0.101, 0.069, 0, 0.066],
  [0.11, 0.144, 0.1, 0, 0.057],
  [0.22, 0.146, 0.147],
  [0.27, 0],
]);
tailor(head, red, [
  [0.194, 0.157, 0.166],
  [0.28, 0.15, 0.16],
  [0.36, 0.115, 0.12, 0.035],
  [0.418, 0.077, 0.071, 0.112],
  [0.432, 0.046, 0.04, 0.177],
  [0.39, 0.024, 0.022, 0.223],
]);
tailor(head, cream, [
  [0.158, 0.148, 0.16],
  [0.18, 0.165, 0.172],
  [0.231, 0.163, 0.17],
  [0.245, 0.15, 0.16],
]);
tailor(head, cream, [
  [0.304, 0, 0, 0.22],
  [0.323, 0.048, 0.047, 0.22],
  [0.38, 0.065, 0.062, 0.22],
  [0.426, 0.046, 0.045, 0.22],
  [0.441, 0, 0, 0.22],
]);
tailor(chest, red, [
  [0.308, 0.178, 0.17],
  [0.334, 0.209, 0.195],
  [0.404, 0.18, 0.162],
  [0.44, 0.112, 0.12],
]);
tailor(chest, red, [
  [-0.019, 0.062, 0.022, -0.147, 0.145],
  [0.19, 0.063, 0.025, -0.087, 0.147],
  [0.36, 0.06, 0.032, 0.01, 0.156],
]);
for (const s of [-1, 1]) {
  const leg = bone("thigh" + s, hips, s * 0.102, 0),
    shin = bone("shin" + s, leg, 0, -0.415);
  tailor(leg, ink, [
    [-0.47, 0.052],
    [-0.39, 0.078],
    [-0.17, 0.098, 0.105],
    [0.025, 0.095, 0.108],
    [0.07, 0],
  ]);
  tailor(shin, ink, [
    [-0.35, 0.062],
    [-0.18, 0.081],
    [-0.01, 0.079],
    [0.054, 0],
  ]);
  tailor(shin, leather, [
    [-0.49, 0.09, 0.146, 0, -0.053],
    [-0.423, 0.095, 0.153, 0, -0.053],
    [-0.38, 0.081, 0.088],
    [-0.184, 0.092, 0.1],
  ]);
  tailor(shin, cream, [
    [-0.22, 0.098, 0.11],
    [-0.17, 0.097, 0.107],
    [-0.16, 0.072],
  ]);
  const arm = bone("arm" + s, chest, s * 0.205, 0.284),
    hand = bone("elbow" + s, arm, 0.06 * s, -0.29);
  tailor(arm, coat, [
    [-0.335, 0.06, 0.06, 0.06 * s],
    [-0.26, 0.074, 0.075, 0.058 * s],
    [-0.1, 0.086, 0.093, 0.027 * s],
    [0.02, 0.082],
    [0.067, 0.04],
    [0.074, 0],
  ]);
  tailor(hand, coat, [
    [-0.236, 0.067],
    [-0.13, 0.081],
    [0, 0.073],
    [0.049, 0],
  ]);
  tailor(hand, cream, [
    [-0.25, 0.075],
    [-0.208, 0.077],
  ]);
  tailor(hand, red, [
    [-0.406, 0],
    [-0.381, 0.049, 0.063],
    [-0.31, 0.062, 0.081],
    [-0.225, 0.054],
  ]);
  tailor(hand, red, [
    [-0.35, 0, 0, 0, -0.089],
    [-0.31, 0.03, 0.036, 0, -0.081],
    [-0.27, 0.028, 0.035, 0, -0.05],
  ]);
  tailor(head, ink, [
    [0.094, 0, 0, s * 0.05, -0.128],
    [0.111, 0.013, 0.012, s * 0.05, -0.128],
    [0.128, 0, 0, s * 0.05, -0.128],
  ]);
}
for (let i = 0; i < 3; i++)
  tailor(chest, gold, [
    [0.026 + i * 0.1, 0, 0, 0, -0.145],
    [0.044 + i * 0.1, 0.018, 0.016, 0, -0.145],
    [0.062 + i * 0.1, 0, 0, 0, -0.145],
  ]);
const g = new T.BufferGeometry();
for (const [name, array, size] of [
  ["position", positions, 3],
  ["color", colors, 3],
  ["skinWeight", weights, 4],
])
  g.setAttribute(name, new T.Float32BufferAttribute(array, size));
g.setAttribute("skinIndex", new T.Uint16BufferAttribute(joints, 4));
g.setIndex(indices);
g.computeVertexNormals();
const mesh = new T.SkinnedMesh(
  g,
  new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
);
mesh.add(hips);
mesh.bind(new T.Skeleton(bones));
const animations = ["Idle", "Walk", "Run", "Jump", "Turn"].map((name, i) => {
  const t = Array.from(
    { length: 25 },
    (_, k) => (k / 24) * [3, 1, 0.66, 0.84, 0.6][i],
  );
  const tracks = bones.map(
    (b) =>
      new T.QuaternionKeyframeTrack(
        b.name + ".quaternion",
        t,
        t.flatMap((_, k) => {
          const a = (k * Math.PI) / 12,
            s = b.name.endsWith("-1") ? -1 : 1,
            m = Math.sin(a) * s * [0, 0.55, 0.94, 0, 0.24][i],
            jump = i === 3 ? Math.sin(a / 2) : 0;
          let x = 0,
            y = 0,
            z = 0;
          if (b.name.startsWith("thigh")) x = m + jump * (0.64 + s * 0.31);
          if (b.name.startsWith("shin"))
            x =
              -Math.max(0, -Math.cos(a) * s) * [0, 0.55, 1.1, 0, 0.2][i] -
              0.67 * jump;
          if (b.name.startsWith("arm")) {
            x = -m * 0.8 + 0.05 * Math.sin(a);
            z = s * (0.04 + jump * 0.95);
          }
          if (b.name.startsWith("elbow")) x = 0.15 + (i === 2 ? 0.84 : 0.09);
          if (b === chest) {
            y = Math.sin(a) * [0.04, 0.16, 0.25, 0.04, 0.21][i];
            x = i === 2 ? -0.17 : -0.03;
          }
          if (b === head) y = 0.09 * Math.sin(a);
          return new T.Quaternion()
            .setFromEuler(new T.Euler(x, y, z))
            .toArray();
        }),
      ),
  );
  tracks.push(
    new T.VectorKeyframeTrack(
      "hips.position",
      t,
      t.flatMap((_, k) => [
        0,
        0.91 +
          Math.sin((k * Math.PI) / 12) ** 2 *
            [0.009, 0.045, 0.085, 0, 0.018][i],
        0,
      ]),
    ),
  );
  return new T.AnimationClip(name, -1, tracks);
});
await writeFile(
  "public/robin.glb",
  new Uint8Array(
    await new GLTFExporter().parseAsync(mesh, { binary: true, animations }),
  ),
);
