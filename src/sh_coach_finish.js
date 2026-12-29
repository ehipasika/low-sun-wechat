// Material slots 18..27 belong to the 095 assemblies. Inputs and output are linear.
export const COACH_FINISH = `
vec3 kitFinish(float id, vec3 p, vec3 light, vec3 reflected, vec3 highlight, float facing){
  float F=pow(1.-clamp(facing,0.,1.),5.);
  if(id==18.){
    float grain=.96+.04*sin(1070.*p.y+93.*p.z)*sin(p.x*157.+p.z*61.);
    return grain*(vec3(.046,.058,.076)*light+reflected*(.113+.29*F))+highlight*.65;
  }
  if(id==19.)return vec3(.461,.012,.007)*light+reflected*(.032+.29*F)+highlight*.51;
  if(id==20.)return vec3(.73,.36,.055)*(.78*light+.44*reflected)+highlight*.72;
  if(id==21.)return vec3(.009,.013,.023)*light+reflected*(.02+.085*F)+highlight*.22;
  if(id==22.){
    // Staggered expanded metal. Fade subpixel wires to their mean coverage.
    vec2 q=p.xy*vec2(51.,65.);
    vec2 d=abs(fract(q+.5)-.5);
    float t=min(d.x+d.y,1.-d.x-d.y);
    float web=smoothstep(.34,.49,t);
    web=mix(web,.23,smoothstep(.22,.92,max(fwidth(q.x),fwidth(q.y))));
    return (.004+.068*web)*light+reflected*.027*web;
  }
  if(id==23.)return vec3(.004,.014,.022)*light+vec3(.11,.59,1.)*(reflected*(.18+.52*F)+highlight);
  if(id==24.){
    float ribs=.79+.21*cos(330.*p.x);
    float bowl=.52+.23*cos(p.x*81.)+.25*cos(p.y*94.);
    float roll=pow(max(0.,cos((p.y-.019)*96.)),8.);
    return vec3(.96,.25,.006)*(.21+.63*light)*ribs*(.53+bowl)+vec3(.61,.343,.12)*roll
      +reflected*(.063+.24*F)+highlight*.44;
  }
  if(id==25.){
    float s=fract(((p.z>2.0?abs(p.x):p.z)-p.y*.63)*10.);
    return mix(vec3(.86,.44,.012),vec3(.013,.017,.018),smoothstep(.45,.51,s)*(1.-smoothstep(.94,1.,s)))*light+reflected*.026;
  }
  if(id==26.)return vec3(.68,.72,.73)*light+reflected*(.04+.19*F)+highlight*.43;
  return vec3(.012,.051,.179)*light+reflected*(.036+.24*F)+highlight*.4;
}
`;
