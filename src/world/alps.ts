import * as T from "three";
function hash(x: number, y: number) {
  let a = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  a = Math.imul(a ^ (a >>> 13), 1274126177);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const a = Math.floor(x),
    b = Math.floor(y);
  const u = T.MathUtils.smoothstep(x - a, 0, 1),
    v = T.MathUtils.smoothstep(y - b, 0, 1);
  return T.MathUtils.lerp(
    T.MathUtils.lerp(hash(a, b), hash(a + 1, b), u),
    T.MathUtils.lerp(hash(a, b + 1), hash(a + 1, b + 1), u),
    v,
  );
}
// Continuous polar height fields, with finer tessellation on the nearer ridges.
export function alps(root: T.Group) {
  for (const [base, width, height, segments, rows, haze] of [
    [1850, 1730, 315, 720, 46, 0.26],
    [2680, 2830, 745, 1024, 84, 0.39],
    [4670, 3470, 1270, 960, 62, 0.57],
  ]) {
    const positions = [],
      index = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        r = base + t * width;
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * 2 * Math.PI,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        let f = 1 / 560,
          amp = 1,
          sum = 0;
        const warp = noise(x / 407, z / 407) * 185;
        for (let k = 0; k < 7; k++) {
          const n = 1 - Math.abs(noise((x + warp) * f, (z - warp) * f) * 2 - 1);
          sum += amp * n * n;
          f *= 2.09;
          amp *= 0.51;
        }
        const y =
          height *
          Math.pow(Math.sin(t * Math.PI), 1.4) *
          (0.12 + 0.42 * sum + 0.52 * noise(x / 953, z / 953));
        positions.push(x, y - 18, z);
        if (j) {
          const b = j * segments + i,
            c = j * segments + ((i + 1) % segments);
          index.push(b - segments, c - segments, b, b, c - segments, c);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mat = new T.ShaderMaterial({
      uniforms: { haze: { value: haze }, height: { value: height } },
      vertexShader: `
varying vec3 p,n;
void main(){p=position;n=normal;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p,n;uniform float haze,height;
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
void main(){
vec3 N=normalize(n);
vec2 v=p.xz+p.y*.43;
float grit=noise(v/32.)*.52+noise(v/9.)*.31+noise(v/3.)*.17;
float light=clamp(dot(N,normalize(vec3(-.87,.36,.2))),0.,1.);
float cover=smoothstep(.65,.92,N.y+grit*.38-.17+p.y/height*.13);
vec3 snow=mix(vec3(.48,.55,.69),vec3(1.,.88,.81),light);
vec3 c=mix(vec3(.24,.28,.37)+light*.23,snow,cover)+.14*(grit-.5);
float forest=(1.-smoothstep(.18,.42,p.y/height+.22*(grit-.5)))*smoothstep(.24,.57,noise(v/107.)+.65*(grit-.5));
c=mix(c,vec3(.13,.21,.27)+grit*.14,forest);
float mist=haze+.23*(1.-smoothstep(.0,.55,p.y/height));
gl_FragColor=vec4(mix(c,vec3(.84,.79,.85),mist),1.);}`,
    });
    root.add(new T.Mesh(g, mat));
  }
}
