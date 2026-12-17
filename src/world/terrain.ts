import { plantMeadows } from "./Wildlife";
import * as T from "three";
import { snowHeight, road } from "./layout";
import { alps, noise } from "./alps";
import { forest } from "./forest";
import { surface } from "./materials";
export function terrain(root: T.Group) {
  alps(root);
  forest(root);
  plantMeadows(root);
  function water(color: string) {
    const mat = new T.MeshStandardMaterial({ color, roughness: 0.43 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.clock = root.userData.wind;
      s.vertexShader =
        "varying vec2 waterXZ;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n waterXZ=position.xz;",
        );
      s.fragmentShader =
        "uniform float clock; varying vec2 waterXZ;\n" +
        s.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `
        #include <normal_fragment_maps>
        float a=sin(waterXZ.x*1.87+clock*.82+sin(waterXZ.y*3.14+clock));
        float ripple=cos(waterXZ.y*6.1+clock*1.53+a)*.6+.4*sin(waterXZ.y*14.+a+clock*2.);
        normal=normalize(normal+mat3(viewMatrix)*vec3(.056*a,0.,ripple*.11));
        diffuseColor.rgb+=.075*pow(max(0.,ripple),4.)+.03*(a+1.);
      `,
        );
    };
    return mat;
  }
  const sea = new T.Mesh(
    new T.CircleGeometry(3100, 96).rotateX(-Math.PI / 2),
    water("#396580"),
  );
  sea.position.y = -4;
  root.add(sea);
  for (const x of [-146, 146]) {
    const channel = new T.Mesh(
      new T.PlaneGeometry(54, 118).rotateX(-Math.PI / 2),
      water("#367997"),
    );
    channel.position.set(x, -1.15, 0);
    root.add(channel);
  }

  const mat = surface("snow_02", 0.104);
  mat.vertexColors = true;
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `
vec2 u=vMapUv;
vec3 base=texture2D(map,u).rgb;
vec3 broad=texture2D(map,mat2(.31,.27,-.27,.31)*u).rgb;
diffuseColor.rgb*=mix(base,broad,.45)*1.48;
float sparkle=fract(sin(dot(floor(u*720.),vec2(23.12,87.41)))*7631.1);
diffuseColor.rgb+=step(.996,sparkle)*.32*(1.-smoothstep(5.,24.,length(vViewPosition)));
`,
    );
  };
  // Shared edge samples keep the three grid densities stitched at tile boundaries.
  const coord = [0];
  for (let i = 1; i <= 305; i++)
    coord.push(
      i <= 110 ? i : i <= 235 ? 110 + (i - 110) * 4 : 610 + (i - 235) * 11,
    );
  const axis = [
    ...coord
      .slice(1)
      .reverse()
      .map((i) => -i),
    ...coord,
  ];
  for (let a = 0; a < 610; a += 122)
    for (let b = 0; b < 610; b += 122) {
      const g = new T.PlaneGeometry(1, 1, 122, 122).rotateX(-Math.PI / 2),
        p = g.attributes.position,
        uv = g.attributes.uv,
        colors = [];
      for (let i = 0; i < p.count; i++) {
        const x = axis[a + (i % 123)],
          z = axis[b + Math.floor(i / 123)],
          v = noise(x / 13, z / 13);
        p.setXYZ(i, x, snowHeight(x, z), z);
        uv.setXY(i, x, -z);
        const col = new T.Color("#9fb3d2").lerp(
          new T.Color("#d5e3f3"),
          1 - T.MathUtils.smoothstep(road(x, z) + v * 0.88, 2.3, 4.1),
        );
        col.lerp(new T.Color("#7b91ae"), 0.32 * noise(x / 70, z / 70));
        col.multiplyScalar(0.87 + 0.16 * v + 0.07 * noise(x / 3, z / 3));
        colors.push(...col.toArray());
      }
      g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      const m = new T.Mesh(g, mat);
      m.receiveShadow = true;
      root.add(m);
    }
}
