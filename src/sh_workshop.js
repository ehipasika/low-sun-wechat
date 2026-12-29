// Donghao repair bay. Distances in metres, colours in display space. Only the
// rear service bay needs tracing. The floor and distant riverside are analytic.
import { HEAD, SURFACE_NOISE } from './sh_common.js';
import { BAY_SHADOW } from './sh_workshop_coach.js';

const CAMERA = HEAD + `
in vec2 vUv;
uniform vec4 uLens;
uniform vec3 uCam;
out vec4 o;
vec3 ray(){ return normalize(vec3((vUv-vec2(.5,uLens.z))*uLens.xy,uLens.w)); }
float rect(vec2 p, vec2 b){
  vec2 q=abs(p)-b;
  return length(max(q,0.))+min(max(q.x,q.y),0.);
}
float stripe(float x,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(x));}
float repeatLine(float x,float pitch){return abs(mod(x+.5*pitch,pitch)-.5*pitch);}

`;

export const ROOM_FS = CAMERA + `
uniform sampler2D uNoise;
uniform sampler2D uSign;
` + SURFACE_NOISE + `
float box(vec3 p, vec3 b){
  vec3 q=abs(p)-b;
  return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);
}
void add(inout vec2 m,float d,float material){ if(d<m.x)m=vec2(d,material); }
vec3 post(vec3 p){return vec3(abs(p.x+2.25)-1.43,p.y,p.z-3.74);}

vec2 shop(vec3 p){
  // Plastered back wall, a cut-through shutter opening and steel door jamb.
  float wall=box(p-vec3(0.,4.,5.78),vec3(7.,4.5,.18));
  float door=rect(p.xy-vec2(3.08,1.72),vec2(2.93,2.08));
  vec2 m=vec2(max(wall,-door),1.);
  add(m,box(p-vec3(-.12,2.5,5.42),vec3(.215,2.6,.22)),2.);
  add(m,box(p-vec3(3.,3.99,5.35),vec3(3.1,.195,.25)),3.);
  add(m,box(p-vec3(0.,4.37,5.31),vec3(6.,.092,.25)),2.);
  add(m,box(p-vec3(0.,5.69,5.28),vec3(6.,.105,.28)),2.);
  // Tubular steel roof truss, top chord and cross members.
  vec3 r=p-vec3(0.,5.32,3.03);
  float ridge=abs(r.x)*.39;
  add(m,box(vec3(r.x,r.y-.93+ridge,r.z),vec3(6.,.09,.12))*.9,2.);
  add(m,box(r,vec3(6.,.076,.12)),2.);
  float brace=abs(mod(r.x+1.,2.)-1.);
  add(m,max(abs(r.z)-.056,max(abs(r.y-brace*.95)*.71-.037,max(-r.y,r.y-.93+ridge))),2.);
  // Shop equipment, recessed power track, sliding shoe and yellow safety guards.
  vec3 q=post(p);
  add(m,box(q-vec3(0.,1.73,0.),vec3(.142,1.72,.157))-.012,4.);
  add(m,box(q-vec3(0.,.058,0.),vec3(.24,.053,.246)),2.);
  add(m,box(q-vec3(0.,1.75,-.172),vec3(.084,1.60,.015)),5.);
  add(m,box(q-vec3(-.115,.64,-.195),vec3(.074,.54,.062))-.012,6.);
  add(m,box(q-vec3(-.40,.155,-.08),vec3(.33,.059,.094)),6.);
  add(m,box(q-vec3(.155,1.43,-.102),vec3(.088,.188,.116))-.008,7.);
  // Cabinet, work bench, tool wall, light bar, roll-away drawer chest.
  add(m,box(p-vec3(-3.31,.51,5.07),vec3(1.61,.47,.369)),8.);
  add(m,box(p-vec3(-3.31,1.,5.06),vec3(1.66,.046,.41)),2.);
  add(m,box(p-vec3(-3.21,1.805,5.52),vec3(1.51,.618,.055)),9.);
  add(m,box(p-vec3(-3.21,2.48,5.29),vec3(1.39,.034,.05)),10.);
  add(m,box(p-vec3(-1.48,.79,4.59),vec3(.39,.717,.325))-.012,8.);
  add(m,box(p-vec3(-1.48,1.52,4.59),vec3(.414,.024,.34)),2.);
  vec3 can=p-vec3(-2.37,1.19,4.89);
  can.x=abs(can.x)-.19;
  add(m,max(length(can.xz)-.087,abs(can.y)-.151),11.);
  add(m,max(length(can.xz)-.055,abs(can.y-.17)-.02),2.);
  return m;
}
vec3 normalAt(vec3 p){
  vec2 d=vec2(.006,0.);
  return normalize(vec3(shop(p+d.xyy).x-shop(p-d.xyy).x,shop(p+d.yxy).x-shop(p-d.yxy).x,shop(p+d.yyx).x-shop(p-d.yyx).x)+1e-6);
}

vec3 river(vec2 p){
  // Haizhu Bridge, the Pearl River and the opposite embankment beyond the bay.
  vec3 c=mix(vec3(.98,.973,.9),vec3(.31,.68,.99),smoothstep(1.35,4.12,p.y));
  c+=vec3(.32,.24,.14)*smoothstep(.49,.74,fbm(p*vec2(2.,6.)));
  float k=floor(p.x*3.2);
  float roof=1.42+.48*hash11(k)+.22*hash11(floor(k*.5));
  if(p.y<roof) {
    float windows=step(.27,fract(p.x*17.))*step(.3,fract(p.y*19.));
    c=mix(vec3(.66,.74,.82),vec3(.96,.91,.83),hash11(k))-.066*windows;
  }
  if(p.y<1.35) {
    float wave=fbm(p*vec2(4.,57.));
    c=mix(vec3(.20,.49,.69),vec3(.83,.92,.94),wave);
  }
  float x=mod(p.x-1.27,2.)-1.;
  float y=p.y-1.84;
  float arch=.65*(1.-x*x);
  float truss=abs(fract((p.x-1.27)*5.)-.5)*2.;
  float web=min(abs(y-arch*truss)*.5,repeatLine(p.x-1.27,.20));
  float shadow=min(abs(y+.064)-.073,abs(y-arch)-.043);
  if(y>0. && y<arch) shadow=min(shadow,web-.017);
  c=mix(c,vec3(.145,.29,.43)+.125*step(arch,y),1.-smoothstep(-.007,.01,shadow));
  c=mix(c,vec3(.66,.79,.83),stripe(y+.082,.012,.01));
  if(y<-.13 && abs(x)>.895) c=vec3(.62,.57,.53)+.18*step(.975,abs(x));
  // Embankment rail and a banyan at the door.
  if(p.y<.36)c=vec3(.73,.74,.73);
  if(p.y<.92 && (repeatLine(p.x,.128)<.017 || p.y>.84))
    c=vec3(.27,.32,.37)+.32*step(.89,p.y);
  if(p.y<1.05 && repeatLine(p.x,.94)<.087)c=vec3(.78,.76,.7)-.23*step(.055,repeatLine(p.x,.94));
  float trunk=p.x-.71-.058*sin(p.y*2.5);
  float branch=abs(trunk)-max(0.,p.y-1.43)*.54;
  if(abs(branch)<.12-.025*p.y && p.y<3.1)c=vec3(.24,.215,.15)+.13*vnoise(p*vec2(42.,6.));
  float leaves=.62*fbm(p*11.)+.38*fbm(p*38.);
  float canopy=length((p-vec2(.64,3.37))*vec2(.85,1.28))+.54*fbm(p*4.)+.33*leaves;
  if(canopy<1.55) c=mix(vec3(.091,.232,.105),vec3(.79,.89,.31),sat(leaves*2.6-.90+.23*(p.x-.55)));
  if(p.y<.315)c=mix(vec3(.50,.50,.53),vec3(.86,.83,.79),smoothstep(.0,.31,p.y));
  return mix(c,vec3(.73,.84,.92),.12);
}

vec3 wallPaint(vec2 p, float wear) {
  vec3 c=mix(vec3(.31,.34,.37),vec3(.84,.815,.76),smoothstep(2.53,2.55,p.y));
  c+=.13*wear-.035*stripe(repeatLine(p.x,1.08),.012,.008);
  c-=.12*exp(-abs(p.y-2.5)*6.);
  vec2 uv=(p-vec2(-2.54,3.22))*vec2(.378,-1.43)+.5;
  float ink=textureLod(uSign,clamp(uv,0.,1.),1.2).r;
  c=mix(c,vec3(.58,.064,.031)+wear*.13,ink);
  // Conduit, wall seams and shadows below the steel beam.
  c-=.25*exp(-abs(p.y-4.27)*4.)+.19*exp(-abs(p.x+.36)*6.);
  if(stripe(p.x+.54,.033,.012)>.5)c=vec3(.33,.29,.25)+(.54+p.x)*4.;
  if(p.y>4.43){
    vec2 grid=vec2(repeatLine(p.x,.55),repeatLine(p.y-.14,.46));
    c=mix(vec3(.51,.74,.93),vec3(.93,.95,.98),fbm(p*vec2(1.,4.)));
    c=mix(c,vec3(.17,.18,.18),1.-smoothstep(.012,.036,min(grid.x,grid.y)));
    if(p.y>5.77) {
      // Skylight strips between pitched rafters.
      float slope=p.y+.35*abs(p.x);
      float beam=repeatLine(p.x,1.9);
      c=vec3(.53,.48,.44)+.14*wear-.13*stripe(repeatLine(slope,.18),.023,.015);
      if(beam<.62)c=vec3(.82,.87,.93)+.07*wear;
      if(abs(beam-.63)<.037 || repeatLine(slope,.82)<.042)c=vec3(.19,.18,.18);
    }
  }
  return c;
}

vec3 surface(vec3 p,vec3 n,float id){
  vec2 xy=p.xy;
  float wear=fbm(xy*3.)-.5+.53*(vnoise(xy*64.)-.5);
  float edge=pow(1.-abs(n.z),3.);
  vec3 c=vec3(.22,.225,.245);
  if(id==1.) c=wallPaint(xy,wear);
  if(id==2.){
    c=vec3(.22,.205,.20)+.12*wear+.15*edge;
    if(p.y<4.3 && p.z>5.1)c+=.25+.08*sin(52.*p.x);
    if(p.y<1.7 && p.z>5.1)c=mix(vec3(.1),vec3(.97,.63,.04),step(.5,fract((p.y-p.x)*3.)));
  }
  if(id==3.)c=vec3(.38,.37,.36)+.085*cos(p.y*85.)-.23*stripe(p.y-3.84,.035,.018);
  if(id==4. || id==5.){
    vec3 q=post(p);
    c=vec3(.047,.32,.78)+.26*stripe(abs(q.x)-.126,.008,.012)+.085*wear;
    if(id==5.) c=vec3(.026,.134,.37)+.37*stripe(q.x,.016,.01)+.19*stripe(repeatLine(q.y,.19),.009,.01);
    if(q.y>3.35)c*=.52;
  }
  if(id==6.) c=vec3(1.,.72,.02);
  if(id==7.){
    vec2 q=post(p).xy-vec2(.155,1.43);
    c=vec3(.82,.81,.75);
    if(length(q-vec2(0,.064))<.041)c=vec3(.89,.02,.01);
    if(length(q+vec2(0,.064))<.032)c=vec3(.16,.2,.15);
  }
  if(id==8.){
    float dx=repeatLine(p.x+1.48,.77), dy=repeatLine(p.y-.04,.162);
    c=vec3(.68,.092,.074)+.13*wear;
    if(dx>.36 || dy<.019)c*=.31;
    if(dx<.265 && abs(dy-.037)<.013)c=vec3(.81,.78,.77);
  }
  if(id==9.){
    c=vec3(.157,.16,.17)+.06*wear;
    float dx=mod(p.x,.215)-.1075;
    float l=.44+.65*hash11(floor(p.x/.215));
    float y=(p.y-2.24)/l;
    float a=length(vec2(dx,y));
    if(abs(a-.048)<.018 || (abs(dx)<.021 && y<0. && y>-.73) || (length(vec2(dx,y+.73))<.067 && (y>-.73 || abs(dx)>.037)))
      c=vec3(.72,.70,.67)-dx*4.;
    if(p.y<1.44 && abs(dx)<.038 && l<.91)c=mix(vec3(.84,.18,.03),vec3(.98,.76,.05),step(.77,l));
  }
  if(id==10.) return vec3(1.45,1.36,1.2);
  if(id==11.)c=p.x< -2.37?vec3(.96,.65,.02):vec3(.82,.12,.05);
  float ao=clamp(shop(p+n*.22).x/.22,.0,1.);
  float lit=.69+.31*max(0.,dot(n,normalize(vec3(.72,.77,-.50))));
  c*=lit*(.67+.33*ao)*(.79+.21*smoothstep(0.,.65,p.y));
  c+=vec3(.17,.155,.115)*exp(-abs(p.y-2.48)*3.)*step(p.x,-1.65)*step(5.,p.z);
  return c;
}
vec3 concrete(vec3 p) {
  float wet=fbm(p.xz*vec2(11.,38.));
  float rough=fbm(p.xz*3.)-.5;
  vec3 c=vec3(.35,.346,.37)+.13*rough+.1*(wet-.5);
  float line=min(repeatLine(p.x,1.55),repeatLine(p.z-.22,1.55));
  c-=.088*stripe(line,.008,.008);
  float lane=stripe(abs(p.x)-2.89,.045,.014)*step(.0,p.z);
  c=mix(c,vec3(.86,.60,.13),lane*(.6+rough));
  float x=p.x*(uCam.z-5.6)/(uCam.z-p.z)+.18*rough;
  float shine=smoothstep(-.2,1.8,x)*(.55+.45*wet);
  c+=shine*vec3(.38,.46,.62);
  c+=exp(-abs(x+3.95)*3.)*vec3(-.08,.072,.38);
  c+=vec3(.28,.08,.06)*exp(-abs(x+2.1)*2.);
  c+=vec3(.31,.29,.22)*stripe(repeatLine(x+.17*p.z,.93),.11,.13)*(.3+wet);
  c*=.66+.34*smoothstep(2.65,3.06,length(p.xz));
  c*=1.-.58*smoothstep(3.1,4.9,p.z)*step(p.x,.1);
  return c;
}
void main(){
  vec3 rd=ray();
  float floorT=rd.y<0.?-uCam.y/rd.y:1000.;
  float end=min(floorT,(6.06-uCam.z)/rd.z);
  float t=(2.8-uCam.z)/rd.z;
  vec3 col;
  vec2 m=vec2(1.,0.);
  for(int i=0;i<56;i++){
    if(t>end)break;
    m=shop(uCam+t*rd);
    if(m.x<.0035)break;
    t+=m.x;
  }
  vec3 p=uCam+t*rd;
  vec2 rear=(uCam+(5.6-uCam.z)/rd.z*rd).xy;
  if(t<=end && m.x<.0035)col=surface(p,normalAt(p),m.y);
  else if(floorT<=(5.73-uCam.z)/rd.z)col=concrete(uCam+rd*floorT);
  else col=river(rear);
  // Sun shafts from the clerestory, split by the window mullions.
  float x=rear.x-.55*rear.y;
  float light=exp(-1.34*abs(x-1.13))*(.19+.81*stripe(repeatLine(x,.55),.145,.102));
  col+=vec3(1.,.85,.65)*(.22*light*smoothstep(-1.,4.9,rear.y)+.30*exp(-1.25*length(rear-vec2(3.88,4.93))));
  col*=1.-.18*smoothstep(.25,.72,length(vUv-.5));
  o=vec4(col,1.);
}
`;

// Analytic capped cylinder. Intersect its cap and its gold lip separately to
// keep the thin edge stable at grazing angles. Contact shadows follow the car.
const DECK_BODY = `
uniform sampler2D uRoom;
uniform mat3 uCarRot;
uniform vec2 uDeck;
uniform float uFlash, uCenter;
  #ifdef COACH_SHADOW
    uniform vec3 uCrop;
  #endif
void main(){
  #ifdef COACH_SHADOW
    vec2 uv=vUv*uCrop.z+uCrop.xy;
    vec3 col=texture(uRoom,uv).rgb;
    vec3 rd=normalize(vec3((uv-vec2(.5,uLens.z))*uLens.xy,uLens.w));
  #else
  vec3 col=texture(uRoom,vUv).rgb;
  vec3 rd=ray();
  #endif
  vec2 p=uCam.xz+rd.xz*((uDeck.y-uCam.y)/min(-.0001,rd.y));
  float r=length(p);
  vec2 v=normalize(rd.xz);
  float d=dot(uCam.xz,v);
  float disc=d*d-dot(uCam.xz,uCam.xz)+uDeck.x*uDeck.x;
  float t=-d-sqrt(max(0.,disc));
  float y=uCam.y+t*rd.y/length(rd.xz);
  vec2 side=uCam.xz+v*t;
  if(disc>0. && y>=0. && y<uDeck.y){
    float shine=.34+.26*cos(side.x*5.)+.23*cos(side.x*14.);
    col=vec3(.74,.49,.045)+vec3(.34,.34,.18)*shine;
    if(y<.023 || y>.116)col=vec3(.17,.165,.19)+.15*shine;
    if(y>.128)col+=.28;
    if(repeatLine(atan(side.x,-side.y),.195)<.005)col*=.5;
    col*=.72+.28*smoothstep(.021,.06,y);
  }
  if(r<uDeck.x && rd.y<0.){
    vec2 q=(vec3(p.x-uCenter,0.,p.y)*uCarRot).xz;
    vec2 radial=(vec3(p.x,0.,p.y)*uCarRot).xz;
    float a=atan(radial.x,radial.y);
    float rad=uDeck.x-r;
    float streak=.5+.5*cos(a*8.+.35*sin(a*16.));
    vec3 metal=vec3(.48,.49,.53)+.075*streak+.1*rd.x+.013*sin(136.*r);
    metal+=vec3(.165,.18,.19)*smoothstep(.29,.72,streak)*smoothstep(1.,2.45,r);
    metal-=.22*stripe(rad-.113,.009,.006)+.065*stripe(repeatLine(a,.7854),.002,.002);
    if(rad<.043)metal=vec3(.9,.83,.68);
    if(rad<.084 && repeatLine(a,.19635)<.009)metal*=.52;
    float body=rect(q,vec2(.81,2.01));
    float foot=length((abs(q)-vec2(.82,1.41))*vec2(1.,.76));
    float castShadow=rect((vec3(p.x-uCenter+.27,0.,p.y+.12)*uCarRot).xz,vec2(.84,1.98));
    metal*=.29+.71*smoothstep(-.31,.37,body);
#ifdef COACH_SHADOW
    float shape=keyVisibility(vec3(q.x,0.,q.y),3.);
    float shade=1.-smoothstep(-.05,.4,castShadow);
    metal*=1.-.24*shade-.29*(1.-shape);
#else
    metal*=.54+.46*smoothstep(-.05,.4,castShadow);
#endif
    metal*=.14+.86*smoothstep(.06,.34,foot);
    col=metal+vec3(1.,.55,.08)*uFlash*stripe(rad-.16,.03,.018);
  }
  o=vec4(col,1.);
}
`;


export const DECK_FS = CAMERA + DECK_BODY;
export const COACH_DECK_FS = CAMERA + BAY_SHADOW + '\n#define COACH_SHADOW\n' + DECK_BODY;

// Reuse the game's mesh, wheels, paint and attachments. The bay has broad
// skylights and strip lights in place of the street's sunset environment.
export const SHOW_CAR_FS = HEAD + `
in vec3 vLocal;
in vec3 vNrm;
in vec3 vWorld;
in vec2 vMg;
in vec2 vUv;
uniform vec3 uCam, uPaint;
uniform mat3 uCarRot;
uniform sampler2D uDecal;
uniform float uMarked;
uniform vec4 uRoue;
out vec4 o;

float band(float x,float w,float blur){ return 1.-smoothstep(w,w+blur,abs(x)); }
vec3 reflection(vec3 p, vec3 r){
  vec3 sky=mix(vec3(.16,.145,.14),vec3(.48,.60,.74),smoothstep(-.08,.02,r.y));
  vec3 uv=p+r*(4.9/max(.01,max(abs(r.x),abs(r.z))));
  float x=abs(r.x)>abs(r.z)?uv.z:uv.x;
  float win=band(uv.y-2.47,1.02,.25)*smoothstep(.04,.13,abs(fract(x*.74)-.5));
  sky+=vec3(.81,.94,1.)*win*.87;
  sky+=vec3(.61,.70,.82)*band(r.y-.05,.031,.022);
  if(r.y>.32){
    vec2 q=p.xz+r.xz*((5.6-p.y)/r.y);
    float skylight=band(abs(q.x)-2.40,.57,.12)*band(q.y,5.,.1);
    float beams=smoothstep(.014,.06,abs(fract(q.y*.49)-.5));
    sky=mix(sky,vec3(.15,.17,.21)+vec3(1.6,1.7,1.8)*skylight*beams,smoothstep(.32,.79,r.y));
    sky+=vec3(1.65)*band(abs(q.y)-2.7,.085,.098)*band(q.x,3.,.24);
  }
  return sky;
}
void main(){
  vec3 p=vLocal;
  vec3 N=normalize(vNrm);
  vec3 V=normalize(uCam-vWorld);
  // Group IDs are multiples of 32. Round before modulo to avoid turning
  // the paint at 31.99999 into the plate material.
  float m=mod(floor(vMg.x+.5),32.);
  float ao=clamp(vMg.y,.1,1.);
  float side=abs(N.x);
  // Crown of the side panels and bonnet. This bends the reflected light strips
  // without changing the collision mesh or hiding the fitted upgrades.
  if(m<.5){
    N.y+=side*(.053+.145*(p.y-.69)+.088*smoothstep(.72,.84,p.y));
    N.z+=N.y*.065*p.z;
    N.x+=N.y*.073*p.x;
  }
  vec3 n=normalize(uCarRot*N);
  if(dot(n,V)<0.)n=-n;
  vec3 R=reflect(-V,n);
  vec3 env=reflection(vWorld,R);
  float f=pow(1.-clamp(dot(n,V),0.,1.),4.);
  float key=max(0.,dot(n,normalize(vec3(-.6,.74,-.47))));
  float rim=max(0.,dot(n,normalize(vec3(.7,.45,.76))));
  float light=(.74+.40*key+.27*rim+.1*n.y)*(.55+.45*ao);
  vec3 c;
  float alpha=1.;
  if(m<.5) {
    vec3 base=pow(uPaint,vec3(.58));
    if(uMarked>.5){
      vec4 sticker=texture(uDecal,vUv);
      base=mix(base,sticker.rgb,sticker.a);
    }
    c=base*light*(.68+.26*smoothstep(.31,.79,p.y));
    c+=env*(.074+.195*f)*ao;
    float line=band(p.y-.757-.018*p.z,.005,.018);
    c+=vec3(.30,.36,.4)*line*side+.27*band(p.y-.866,.006,.013);
    if(p.y>.79 && abs(p.z)>1. && N.y>.55) {
      float rib=band(abs(p.x)-.603,.012,.023);
      c+=vec3(.64,.80,.96)*(.16*rib+.18*band(abs(p.x)-.73,.006,.012));
      c+=vec3(.5,.74,.94)*(.02+.12*band(p.x+.16*p.z,.13,.12));
    }
    c+=vec3(.66,.92,1.)*band(p.y-.806,.004,.016)*side*.25;
    c+=vec3(.16,.22,.24)*band(abs(p.x)-.735,.004,.025)*max(0.,N.y);
    if(side>.85 && p.y<.86){
      float seams=min(abs(p.z+.14),min(abs(p.z-.88),abs(p.z+1.09)));
      c*=1.-.47*band(seams,.004,.012);
      c+=.19*band(p.y-.323,.005,.012);
    }
  } else if(m<1.5)c=(.22+env*.60)*light;
  else if(m<2.5){
    c=vec3(.025,.055,.084)+env*(.26+.17*f);
    alpha=.45+.16*f;
  } else if(m<3.5)c=vec3(.082,.076,.079)*light+.043*env;
  else if(m<4.5){
    c=vec3(.086,.088,.099)*light+.047*env*ao;
    if(p.z>2.19 && p.y>.54 && p.y<.8)c+=.082*band(fract(p.y*18.)-.5,.14,.09);
  } else if(m<5.5)c=vec3(.75,.057,.031)*light+env*.053;
  else if(m<6.5){
    float ribs=.5+.5*cos(p.x*145.);
    c=vec3(.78,.8,.82)*(.78+.13*ribs)+.055*env;
    float panel=length((vec2(abs(p.x),p.y)-vec2(.63,.67))*vec2(5.,7.));
    c*=.71+.4*smoothstep(.10,.76,panel);
    c+=.26*band(p.y-.731,.008,.01)+.1*band(p.y-.62,.013,.01);
    alpha=.95;
  } else if(m<7.5)c=vec3(1.,.47,.044)*light+.053*env;
  else if(m<8.5)c=vec3(.79,.77,.73)+.12*env;
  else if(m<9.5)c=vec3(.33,.29,.26)*light;
  else if(m<10.5)c=vec3(.123,.134,.15)*light;
  else if(m<11.5)c=vec3(.69,.69,.67)*light+.18*env;
  else if(m<13.5)c=vec3(.064,.069,.075)*light;
  else if(m<15.5)c=vec3(.28,.21,.15)*light;
  else if(m<16.5 || uMarked>.5)c=texture(uDecal,vUv).rgb*light;
  else c=vec3(.054,.056,.062);
  if(uRoue.w>.5 && side>.79){
    // Pressed steel hub, ventilation holes and wheel nuts.
    vec2 q=p.yz-uRoue.yz;
    float r=length(q), a=atan(q.y,q.x);
    if(r<.205 && m>3.5){
      c=vec3(.78,.77,.75)*(.86+.13*sin(a)+.12*cos(65.*r));
      c+=.19*band(r-.193,.003,.007);
      c-=.09*band(r-.104,.002,.01);
      float vent=length(vec2(r-.154,.020*sin(a*8.)));
      float nut=length(vec2(r-.069,.052*sin(a*2.)));
      c*=.18+.82*smoothstep(.008,.016,min(nut,vent));
      if(r<.034)c*=.49;
    }else if(m>2.5 && m<3.5){
      c+=.044*band(r-.287,.003,.005)+.065*band(r-.219,.003,.005);
    }
  }
  c*=.58+.42*smoothstep(.055,.39,p.y);
  o=vec4(c,alpha);
}
`;

// The glass pass writes opacity, not the luminance expected by the road FXAA.
// A small resolve in display space keeps the lamp lenses and thin steel trim neutral.
export const PRESENT_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uDetail;
out vec4 o;
void main(){
  vec2 d=uTexel*.62;
  vec3 c=texture(uTex,vUv).rgb;
  vec3 a=texture(uTex,vUv+d).rgb, b=texture(uTex,vUv-d).rgb;
  vec3 e=texture(uTex,vUv+vec2(d.x,-d.y)).rgb, f=texture(uTex,vUv+vec2(-d.x,d.y)).rgb;
  vec3 gap=max(max(a,b),max(e,f))-min(min(a,b),min(e,f));
  c=mix(c,.25*(a+b+e+f),(.24+.26*smoothstep(.08,.40,length(gap)))*(1.-uDetail));
  c*=1.-.18*smoothstep(.18,.52,dot(vUv-.5,vUv-.5));
  o=vec4(c,1.);
}
`;
