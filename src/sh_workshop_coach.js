import { HEAD } from './sh_common.js';
import { COACH_FINISH } from './sh_coach_finish.js';

// Key light through the open bay. The coach and its turntable share the
// player's existing depth texture, in vehicle coordinates.
export const BAY_SHADOW = `
uniform highp sampler2DShadow uKeyDepth;
uniform mat4 uKeyVP;
uniform float uKeyOn;
float keyVisibility(vec3 p,float radius){
  if(uKeyOn<.5)return 1.;
  vec3 q=(uKeyVP*vec4(p,1.)).xyz*.5+.5;
  if(any(greaterThan(abs(q-.5),vec3(.499))))return 1.;
  q.z-=.0014;
  vec2 d=vec2(.41,.91)*radius/1024.;
  vec2 e=vec2(-d.y,d.x);
  return (2.*texture(uKeyDepth,q)+texture(uKeyDepth,q+vec3(d,0.))+
    texture(uKeyDepth,q-vec3(d,0.))+texture(uKeyDepth,q+vec3(e,0.))+
    texture(uKeyDepth,q-vec3(e,0.)))/6.;
}
`;

// Local dimensions on the 095 coach are in metres. Light and reflections
// are combined in linear space, then mapped into the bay's RGBA8 target.
export const COACH_FS = HEAD + BAY_SHADOW + COACH_FINISH + `
in vec3 vLocal, vNrm, vWorld;
in vec2 vMg, vUv;
uniform vec3 uCam, uPaint, uKeyDir;
uniform mat3 uCarRot;
uniform sampler2D uDecal;
uniform vec4 uRoue;
uniform vec4 uKits;
out vec4 o;

float sat(float a){return clamp(a,0.,1.);}
float strip(float x,float w,float s){return 1.-smoothstep(w,w+s,abs(x));}
float fresnel(float v){float f=1.-sat(v);return f*f*f*f*f;}
float mountAO(vec3 p){
  vec2 a=abs(p.xz);
  if(p.z>1. && uKits.x>0.){
    float x=abs(a.x-uKits.y);
    return 1.-.63*strip(x,uKits.x+.018,.076)*strip(p.z-1.56,.305,.094);
  }
  if(p.z< -1.75 && uKits.z>0.){
    float dish=strip(p.z+2.034,.153,.148)*strip(p.x,uKits.z-.01,.107);
    float shoe=strip(a.x-uKits.z*.726,.059,.061)*strip(abs(p.z+2.034)-.142,.053,.06);
    return 1.-.33*dish-.43*shoe;
  }
  if(p.y>1.33 && uKits.w>0.){
    float feet=strip(a.x-uKits.w*.734,.051,.05);
    return 1.-(.37*strip(p.x,uKits.w,.112)+.43*feet)*strip(p.z+.828,.112,.072);
  }
  return 1.;
}
vec3 displayRGB(vec3 c){
  // Preserve saturation on the plate and the school's red lettering.
  c=max(c,vec3(0.));
  vec3 h=max(c-.62,0.);
  return sqrt(min(c,vec3(.62))+.38*h/(h+.38));
}

// Finite walls and roof, so the glazing reflects different parts of a
// light as the car turns. Steel gets the same lights with wider edges.
vec3 bay(vec3 p,vec3 r,float blur){
  vec3 t=(vec3(5.4,5.7,5.6)-sign(r)*p)/max(abs(r),vec3(.0001));
  float wall=min(t.x,t.z);
  vec3 hit=p+r*wall;
  float x=t.x<t.z?hit.z:hit.x;
  float s=.05+.37*blur;
  float h=hit.y;
  vec3 env=mix(vec3(.09,.088,.095),vec3(.26,.32,.41),smoothstep(-.2,.95,h));
  env+=vec3(.8,.93,1.1)*strip(h-1.08,.08,.15+s);
  float mullion=smoothstep(.027,.062+.08*blur,abs(fract(x*.61)-.5));
  float panel=strip(h-3.45,1.12,s+.21)*strip(x,4.67,s);
  env+=vec3(1.75,2.25,2.94)*panel*mix(mullion,.83,blur);
  if(hit.z>5.48){
    float door=smoothstep(.06,.45,hit.x)*strip(h-1.92,1.74,.28+s);
    env+=vec3(1.69,2.44,3.2)*door;
    env+=vec3(.46,.026,.011)*strip(h-.78,.42,.18+s)*strip(x+2.38,1.26,s);
  }
  if(r.y>0.){
    vec2 roof=p.xz+r.xz*((5.7-p.y)/max(.001,r.y));
    vec3 ceiling=vec3(.105,.122,.158);
    float beams=smoothstep(.012,.061+.067*blur,abs(fract(roof.y*.48)-.5));
    float glass=strip(abs(roof.x)-2.12,.83,s+.095)*strip(roof.y,4.8,s);
    ceiling+=vec3(2.75,3.62,4.88)*glass*mix(beams,.88,blur);
    ceiling+=vec3(4.1,4.03,3.86)*strip(abs(roof.y)-3.23,.086,s+.055)*strip(roof.x,3.64,.29);
    env=mix(env,ceiling,smoothstep(5.2,5.73,h));
  }
  float floorMix=1.-smoothstep(-.28,.02,r.y);
  return mix(env,vec3(.11,.105,.106)+.12*strip(r.y+.26,.09,.16),floorMix);
}

vec3 headlight(vec3 p,float px,vec3 env){
  // Stamped reflector behind the fluted glass. Fall back to broad
  // highlights when the ribs get narrower than one pixel.
  vec2 q=(vec2(abs(p.x),p.y)-vec2(.632,.760))/vec2(.175,.082);
  float edge=max(abs(q.x),abs(q.y));
  float flute=cos(p.x*347.)*(1.-smoothstep(.008,.019,px));
  vec2 lamp=vec2((abs(q.x)-.49)*2.,q.y);
  float ring=length(lamp);
  float cut=strip(q.x,.015,.059);
  float pool=.055+.36*strip(ring-.72,.045,.42)+.18*strip(q.y+.42,.11,.36);
  pool+=.72*strip(ring,0.,.39)+.36*strip(q.y-.53,.049,.12);
  pool*=1.-.58*cut;
  pool*=1.-.67*smoothstep(.78,1.,edge);
  pool+=.28*strip(edge-.84,.014,.065);
  return vec3(.94,.978,1.)*pool*(1.+.24*flute)+.085*env;
}

void main(){
  vec3 p=vLocal, N=normalize(vNrm), V=normalize(uCam-vWorld);
  float m=mod(floor(vMg.x+.5),32.);
  float ao=clamp(vMg.y,.08,1.);
  vec3 fw=fwidth(p);
  float px=clamp(max(fw.x,max(fw.y,fw.z)),.001,.05);
  float side=abs(N.x);
  if(m<.5){
    // Bend the paint normals around the beltline, not the decal colour.
    float door=smoothstep(.79,.98,side)*strip(p.y-.669,.257,.105);
    N.y+=door*(.037+.128*(p.y-.58)+.074*smoothstep(.82,.92,p.y));
    N.x+=max(0.,N.y)*p.x*.043;
    N.z+=max(0.,N.y)*p.z*.035;
    N=normalize(N);
  }
  vec3 n=normalize(uCarRot*N);
  if(dot(n,V)<0.){n=-n; N=-N;}
  vec3 r=reflect(-V,n);
  float nv=sat(dot(n,V)),f=fresnel(nv);
  float gloss=m<.5?.31:(m<2.5?.07:(m>17.5?.28:.66));
  vec3 env=bay(vWorld,r,gloss);
  float ndl=sat(dot(n,uKeyDir));
  float vis=keyVisibility(p+N*.014,1.35);
  vec3 sky=mix(vec3(.24,.214,.203),vec3(.86,.99,1.16),.5+.5*n.y);
  vec3 fill=vec3(.48,.479,.47)*sat(dot(n,normalize(vec3(-.8,.39,-.69))));
  vec3 key=vec3(1.21,1.11,.94)*ndl*vis;
  float spec=sat(dot(r,uKeyDir));
  vec3 glint=vec3(1.,.955,.84)*(3.6*pow(spec,285.)+.27*pow(spec,35.))*vis;
  float ground=smoothstep(.015,.57,p.y);
  vec3 light=(sky+fill+key)*(.54+.46*ao)*(.56+.44*ground);
  vec3 c;
  float alpha=1.;
  if(m<.5){
    vec4 d=texture(uDecal,vUv);
    vec3 base=mix(uPaint,d.rgb*d.rgb*.79,d.a);
    float coat=.046+.70*f;
    float bounce=.69+.31*smoothstep(.32,.93,p.y);
    c=base*light*bounce*(1.-.43*coat);
    c+=(env*coat+glint)*(.45+.55*ao)*(1.-.68*d.a);
    if(N.y>.69)c*=mountAO(p);
  }else if(m<1.5){
    c=env*vec3(.68,.72,.76)*(.36+.64*ao)+glint;
  }else if(m<2.5){
    // Smoked blue-green side glass, with a brighter reflected sky at grazing angles.
    float strength=.032+.19*f;
    c=vec3(.011,.033,.048)+env*strength+glint*.29;
    alpha=.57+.29*f;
  }else if(m<3.5){
    c=vec3(.016,.017,.021)*light+env*(.003+.021*f)*ao;
  }else if(m<4.5){
    c=vec3(.0165,.019,.022)*light+env*(.008+.049*f)*ao+glint*.046;
    if(p.z>2.19 && p.y>.55 && p.y<.82 && abs(p.x)<.454){
      float slat=strip(fract((p.y-.564)*19.)-.5,.045,.16);
      c=c*.54+vec3(.026,.031,.037)*slat;
    }
  }else if(m<7.5){
    float detail=1.-smoothstep(.009,.024,px);
    float pattern=1.+.16*detail*(cos(p.x*270.)+cos(p.y*278.));
    if(m==6. && p.z>2.)c=headlight(p,px,env);
    else {
      vec3 dye=m==5.?vec3(.54,.012,.008):(m==7.?vec3(.91,.214,.009):vec3(.63,.691,.71));
      float convex=strip(p.y-.90,.016,.061);
      c=dye*pattern*(.42+.37*convex+.23*ndl)+env*(.023+.085*f)+glint*.33;
      if(p.z< -2.2 && p.y>.825 && p.y<.957){
        c+=vec3(.30,.217,.165)*strip(p.y-.932,.001,.009);
        c*=1.-.44*strip(abs(p.x)-.54,.002,.008);
      }
    }
  }else if(m<8.5)c=env*.69+glint;
  else if(m<9.5)c=vec3(.124,.069,.037)*light;
  else if(m<10.5)c=vec3(.028,.03,.037)*light*.6;
  else if(m<11.5)c=vec3(.235,.248,.259)*light+env*.18+glint*.6;
  else if(m<13.5)c=vec3(.012,.013,.016)*light;
  else if(m<15.5)c=vec3(.24,.158,.101)*light;
  else if(m>17.5)c=kitFinish(m,p,light,env*ao,glint,nv);
  else {
    vec3 ink=texture(uDecal,vUv).rgb;
    c=ink*ink*(m==16.?(.75+.29*light):(.36+.56*light))+.007*env;
  }
  if(uRoue.w>.5){
    vec2 q=p.yz-uRoue.yz;
    float rad=length(q);
    float arch=1.-.68*smoothstep(.09,.36,q.x);
    if(m==12.){
      float wear=.5+.5*sin(rad*390.);
      c=(.089+.033*wear)*light+env*.042;
      float a=atan(q.y,q.x);
      float drill=length(vec2(rad-.144,.021*sin(12.*a)));
      c*=.16+.84*smoothstep(.002,.006,drill);
    }else if(m==3. && side>.54){
      c+=vec3(.009)*strip(rad-.288,.002,.006);
      c+=vec3(.007)*strip(rad-.243,.001,.004);
      float rib=abs(sin(67.*atan(q.y,q.x)));
      c*=1.-.24*rib*strip(rad-.312,.008,.009);
      c*=.63+.37*smoothstep(.202,.26,rad);
    }else if(m==20.){
      c*=vec3(.83,.75,.65);
      c+=env*vec3(.17,.108,.058)+glint*.27;
    }
    if(m!=3.)c*=.54+.46*smoothstep(.027,.084,abs(p.x)-abs(uRoue.x));
    c*=arch*(.41+.59*smoothstep(.001,.14,p.y));
  }
  o=vec4(displayRGB(c),alpha);
}
`;

// A straight copy also serves as the accumulation pass. Source alpha is
// unrelated to coverage on the glass layer, so replace it with the weight.
export const COACH_COPY_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform float uWeight;
out vec4 o;
void main(){o=vec4(texture(uTex,vUv).rgb,uWeight);}
`;
