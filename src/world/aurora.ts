// The lower edge glows green. Higher rays diffuse into blue and violet.
// Integer angular frequencies keep the curtains continuous around the dome.
export const aurora = `
vec3 northernLights(float az, float elevation, float seconds) {
  float t = seconds * .085;
  vec3 light = vec3(0.);
  for(int i=0;i<3;i++) {
    float layer = float(i);
    float a = az + .18*layer + .042*sin(t*.68+layer);
    float wave = sin(3.*a+t*.72) + .46*sin(5.*a-t*.48+layer);
    float fold = a + .083*wave + .027*sin(9.*a+t);
    float base = .328 + .062*wave + .029*sin(8.*fold-t*.61)
                 + .011*sin(17.*fold+t*.4) + .047*layer;
    float dy = elevation - base;
    float height = .115 + .05*sin(4.*a-t*.42+layer);
    float edge = smoothstep(-.046,.012,dy);
    float veil = edge * exp(-max(dy,0.)/height);
    float rays = fold + .025*dy + .004*sin(31.*a+t);
    float silk = .87 + .078*sin(71.*rays-t) + .047*sin(133.*rays+t*.7)
                     + .028*sin(227.*rays-t*.4);
    float strength = .56 + .28*cos(4.*a-t*.48) + .13*sin(7.*a+t);
    vec3 mint = mix(vec3(.04,.63,.38),vec3(.035,.44,.51),.5+.5*sin(3.*a+t*.3));
    vec3 hue = mix(mint,vec3(.35,.16,.55),smoothstep(.02,.22,dy+.037*layer));
    light += hue * strength * (veil*silk + .14*exp(-95.*dy*dy)) / (1.+1.15*layer);
  }
  return light * (1.-smoothstep(.68,.96,elevation));
}
`;
