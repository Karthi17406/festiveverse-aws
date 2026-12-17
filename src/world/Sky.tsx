import { aurora } from "./aurora";
import { BackSide, ShaderMaterial } from "three";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
export function Sky() {
  const material = useRef<ShaderMaterial>(null!);
  useFrame((_, dt) => {
    material.current.uniforms.time.value += Math.min(dt, 0.08);
  });
  return (
    <mesh renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[8000, 48, 32]} />
      <shaderMaterial
        ref={material}
        uniforms={{ time: { value: 0 } }}
        side={BackSide}
        depthWrite={false}
        vertexShader={`varying vec3 dir;
void main(){dir=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w;}`}
        fragmentShader={`${aurora}
varying vec3 dir;uniform float time;
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
void main(){
vec3 d=normalize(dir);float h=max(0.,d.y),t=time*.031;
vec3 horizon=mix(vec3(1.,.81,.69),vec3(.61,.74,.88),smoothstep(-.6,.75,d.x));
vec3 c=mix(horizon,mix(vec3(.6,.46,.65),vec3(.21,.38,.6),.5+.5*d.x),smoothstep(.05,.39,h));
c=mix(c,vec3(.037,.083,.22),smoothstep(.23,.72,h));
vec2 u=d.xz/(h+.08);
float clouds=noise(u*.84+t)*.55+noise(u*2.-t)*.28+noise(u*6.)*.17;
float cirrus=noise(u*vec2(1.5,5.)+vec2(t,-.34*t))*.4+.6*clouds;
c=mix(c,vec3(.97,.83,.8),.37*smoothstep(.42,.78,cirrus)*(1.-smoothstep(.12,.59,h)));
float sun=max(dot(d,normalize(vec3(-.91,.17,.38))),0.);
c+=vec3(.31,.16,.064)*pow(sun,22.)+vec3(.47,.31,.22)*pow(sun,450.);
c*=1.-.28*smoothstep(.12,.44,h);
vec3 glow=northernLights(atan(d.x,-d.z),h,time);
c+=glow*(1.-c*.64);
vec2 uv=d.xz/(1.+h)*410.;
float k=hash(floor(uv));c+=step(.975,k)*(.6+.24*sin(t*40.+k*800.))*(1.-smoothstep(.0,.18,length(fract(uv)-.5)))*smoothstep(.06,.33,h);
gl_FragColor=vec4(c,1.);
}`}
      />
    </mesh>
  );
}
