// Sol (route, promenade, plage, côté ville), mer et ciel.
import { HEAD, COMMON } from './sh_common.js';

export const STRIP_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aSDT;
uniform mat4 uViewProj;
out vec3 vPos;
out vec3 vSDT;
void main(){
  vPos = aPos;
  vSDT = aSDT;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const OCEAN = `
vec3 oceanShade(vec3 P, vec3 I, float shallow, float foam){
  vec2 wp = P.xz + uOriginXZ;
  float t = uTime;
  vec2 g1 = ntex(wp * 1.0 + vec2(t * 0.6, t * 0.25)).rg - 0.5;
  vec2 g2 = ntex(wp * 2.75 + vec2(-t * 0.5, t * 0.7)).gb - 0.5;
  vec2 g3 = ntex(wp * 0.25 + vec2(t * 0.11, -t * 0.07)).br - 0.5;
  vec2 g = g1 * 0.9 + g2 * 0.6 + g3 * 1.4;
  vec3 N = normalize(vec3(g.x * 0.5, 1.0, g.y * 0.5));
  float ndv = max(dot(N, -I), 0.02);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(I, N);
  R.y = abs(R.y) + 0.02;
  R = normalize(R);
  vec3 refl = skyBase(R);
  vec3 body = mix(vec3(0.13, 0.17, 0.13), vec3(0.045, 0.082, 0.075), sat(shallow));
  vec3 col = mix(body, refl, F);
  float caz = max(dot(normalize(R.xz), normalize(uSunDir.xz)), 0.0);
  float sparkle = ntex(wp * 6.0 + vec2(t * 1.3, -t * 0.9)).a;
  float path = pow(caz, 260.0) * 7.0 + pow(caz, 36.0) * 1.3;
  path += pow(caz, 24.0) * smoothstep(0.80, 0.97, sparkle) * 9.0;
  col += SUN_E * path * (0.25 + 0.75 * F);
  col = mix(col, vec3(1.25, 1.2, 1.12), foam);
  return col;
}
`;

export const ROAD_FS = HEAD + COMMON + `
in vec3 vPos;
in vec3 vSDT;
uniform vec4 uHero;
out vec4 o;
float lineAA(float x, float hw, float fw){ return 1.0 - smoothstep(hw - fw, hw + fw, abs(x)); }
float rectAA(vec2 p, vec2 h, vec2 fw){ vec2 a = 1.0 - smoothstep(h - fw, h + fw, abs(p)); return a.x * a.y; }
void main(){
  float s = vSDT.x, d = vSDT.y;
  vec3 toF = vPos - uCam;
  float dist = length(toF);
  vec3 I = toF / dist;
  vec3 V = -I;
  vec2 sunL = sunLocal(vSDT.z);
  float tEl = sunTanEl();
  float fwd = max(fwidth(d), 1e-4), fws = max(fwidth(s), 1e-4);

  float stretch = 1.0 + uSpeed * 0.10;
  float patches = fbm(vec2(d * 0.22, s * 0.05));
  float grain = vnoise(vec2(d * 11.0, s * 11.0 / stretch));
  float grain2 = vnoise(vec2(d * 37.0 + 5.0, s * 37.0 / stretch));
  vec3 alb = vec3(0.052, 0.049, 0.046) * (0.78 + 0.44 * patches) * (0.86 + 0.28 * grain);
  float lane = abs(d);
  float lc = mod(lane - 0.2, 3.65);
  float track = exp(-pow((abs(lc - 1.82) - 0.82) / 0.32, 2.0));
  alb *= 1.0 + 0.25 * track;
  float gloss = sat(0.50 + 0.35 * track - 0.3 * (grain2 - 0.5));
  float seam = 1.0 - smoothstep(0.010, 0.028 + fwd, abs(vnoise(vec2(d * 0.33 + 3.0, s * 0.11)) - 0.5));
  alb *= 1.0 - 0.45 * seam;
  alb *= 1.0 - 0.20 * exp(-pow((lc - 1.82) / 0.35, 2.0)) * smoothstep(0.3, 0.7, vnoise(vec2(d * 0.2, s * 0.03)));

  float sgn = d < 0.0 ? 7.0 : 0.0;
  vec3 pr = hash32(vec2(floor(lane / 3.65) + sgn, floor(s / 11.0)));
  vec2 pq = vec2(mod(lane, 3.65), mod(s, 11.0)) - vec2(0.9 + pr.y * 1.9, 2.5 + pr.z * 6.0);
  float repair = step(0.84, pr.x) * rectAA(pq, vec2(0.5 + pr.z * 0.8, 1.2 + pr.y * 2.4), vec2(fwd, fws)) * step(lane, 7.1);
  alb = mix(alb, alb * 0.62 + vec3(0.003), repair * 0.9);
  gloss = mix(gloss, gloss * 0.65, repair);
  float crack = (1.0 - smoothstep(0.0, 0.010 + fwd * 0.6, abs(vnoise(vec2(d * 0.9 + 7.0, s * 0.5)) - 0.5))) * smoothstep(0.50, 0.68, vnoise(vec2(d * 0.11, s * 0.07)));
  alb *= 1.0 - 0.5 * crack;
  vec3 kr = hash32(vec2(floor(lane / 3.65) + sgn, floor(s / 37.0) + 11.0));
  float ks = fract(s / 37.0);
  float kx = mod(lane, 3.65) - (1.3 + kr.y) - (ks - 0.5) * (kr.z - 0.5) * 1.6;
  float skid = step(0.70, kr.x) * (lineAA(kx - 0.72, 0.10, fwd) + lineAA(kx + 0.72, 0.10, fwd)) * smoothstep(0.15, 0.40, ks) * (1.0 - smoothstep(0.55, 0.90, ks)) * step(lane, 7.0);
  alb *= 1.0 - 0.42 * skid * (0.6 + 0.4 * grain);
  float mk = floor((s + 13.0) / 53.0);
  float ms = mod(s + 13.0, 53.0) - 26.5;
  float md = mix(1.6, 5.9, hash11(mk)) * (hash11(mk + 0.5) > 0.5 ? 1.0 : -1.0);
  float mr = length(vec2(d - md, ms));
  float fwr = max(fwd, fws);
  float cover = 1.0 - smoothstep(0.36 - fwr, 0.36 + fwr, mr);
  float grid = step(0.5, fract((d - md) * 7.0)) * step(0.5, fract(ms * 7.0)) * (1.0 - sat(fwr * 8.0));
  alb = mix(alb, vec3(0.030, 0.029, 0.028) * (0.8 + 0.5 * grid), cover);
  alb = mix(alb, vec3(0.055), cover * smoothstep(0.30 - fwr, 0.30 + fwr, mr));
  gloss = mix(gloss, 0.85, cover);
  // caniveau en béton le long des bordures, avec ses grilles
  float gut = smoothstep(7.16 - fwd, 7.16 + fwd, lane);
  vec3 gcol = vec3(0.19, 0.18, 0.165) * (0.82 + 0.36 * grain) * (1.0 - 0.3 * lineAA(mod(s, 3.0) - 1.5, 0.012, fws));
  float grate = rectAA(vec2(lane - 7.38, mod(s, 40.0) - 20.0), vec2(0.16, 0.34), vec2(fwd, fws));
  gcol = mix(gcol, vec3(0.02) + 0.05 * step(0.5, fract(s * 13.0)) * (1.0 - sat(fws * 10.0)), grate);
  alb = mix(alb, gcol, gut);

  // marquages
  float wear = 0.50 + 0.50 * smoothstep(0.22, 0.7, vnoise(vec2(d * 3.0, s * 0.9)));
  float fwm = fwd * 0.8;
  float yel = max(lineAA(d - 0.17, 0.06, fwm), lineAA(d + 0.17, 0.06, fwm));
  float ph = mod(s, 12.0);
  float dash = smoothstep(0.0, fws, ph) * (1.0 - smoothstep(3.0, 3.0 + fws, ph));
  dash = mix(dash, 0.25, sat(fws / 8.0));
  float wht = lineAA(lane - 3.65, 0.065, fwm) * dash;
  float edge = lineAA(lane - 6.95, 0.07, fwm) * 0.95;
  float cs = mod(s + 240.0, 480.0) - 240.0;
  float zb = (1.0 - smoothstep(1.9, 1.9 + fws, abs(cs))) * (1.0 - smoothstep(7.0, 7.1, lane));
  zb *= 1.0 - smoothstep(0.25 - fwd / 1.2, 0.25 + fwd / 1.2, abs(fract(d / 1.2) - 0.5));
  zb *= 1.0 - sat(fwd / 0.9) * 0.6;
  alb = mix(alb, vec3(0.50, 0.33, 0.045), yel * wear * 0.92);
  alb = mix(alb, vec3(0.50, 0.49, 0.46), max(max(wht, edge), zb * 0.9) * wear);
  float paint = max(yel, max(wht, max(edge, zb)));
  gloss = mix(gloss, 0.75, paint * 0.6);

  // ombres
  float shP = palmShadow(vec2(s, d), 0.0, sunL, tEl);
  float shC = carShadows(vec2(s, d), 0.0, sunL, tEl);
  float vis = (1.0 - shP) * (1.0 - shC);
  float ao = 1.0 - 0.88 * carContact(vec2(s, d));

  vec3 N = normalize(vec3((grain - 0.5) * 0.09, 1.0, (grain2 - 0.5) * 0.09));
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 col = alb * (SUN_E * ndl * vis + ambient(N) * ao * (1.0 - 0.38 * shC));

  // reflet rasant : le soleil et le ciel devant, les immeubles sombres côté ville
  float ndv = max(dot(N, V), 0.0);
  float Fr = (0.015 + 0.25 * pow(1.0 - ndv, 3.0)) * gloss;
  vec3 R = reflect(I, N);
  R.y = abs(R.y);
  float c = cos(vSDT.z), sn = sin(vSDT.z);
  float Rl = R.x * c - R.z * sn;
  float bl = smoothstep(0.10, -0.30, Rl) * smoothstep(0.50, 0.08, R.y);
  vec3 env = mix(skyBase(R), vec3(0.20, 0.17, 0.155), bl);
  float nearSun = pow(max(dot(R, uSunDir), 0.0), 5.0);
  env *= 1.0 - max(shP, shC) * (0.40 + 0.58 * nearSun);
  col = mix(col, env, Fr * ao);
  vec3 Hh = normalize(V + uSunDir);
  float nh = max(dot(N, Hh), 0.0);
  float speck = step(0.90, ntex(vec2(d, s / stretch) * 41.0).b);
  col += SUN_E * (pow(nh, 90.0) * 1.3 + pow(nh, 22.0) * 0.26) * gloss * vis * (0.25 + 0.75 * pow(1.0 - ndv, 2.0)) * (1.0 + 0.7 * speck);

  // 骑楼港风霓虹在北侧沥青路面的微弱反光
  float neonRoad = smoothstep(-2.0, -7.2, d) * gloss * (0.55 + 0.45 * sin(s * 0.14));
  vec3 nA = dot(uNeonA, uNeonA) > 0.001 ? uNeonA : vec3(0.55, 0.08, 0.08);
  vec3 nB = dot(uNeonB, uNeonB) > 0.001 ? uNeonB : vec3(0.55, 0.36, 0.06);
  col += mix(nA, nB, step(0.5, fract(s * 0.041))) * neonRoad * 0.085;

  // feux stop sur l'asphalte
  vec2 hp = vec2(d - uHero.y, s - (uHero.x - 3.6));
  col += vec3(0.9, 0.04, 0.02) * uHero.w * exp(-dot(hp * vec2(0.55, 0.42), hp * vec2(0.55, 0.42))) * 0.05;

  o = enc(applyHaze(col, I, dist), 1.0);
}
`;

export const RIGHT_FS = HEAD + COMMON + OCEAN + `
in vec3 vPos;
in vec3 vSDT;
out vec4 o;
void main(){
  float s = vSDT.x, d = vSDT.y;
  vec3 toF = vPos - uCam;
  float dist = length(toF);
  vec3 I = toF / dist;
  vec3 V = -I;
  vec3 Ng = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (dot(Ng, V) < 0.0) Ng = -Ng;
  vec2 sunL = sunLocal(vSDT.z);
  float tEl = sunTanEl();
  float cosEl = length(uSunDir.xz);
  float fwd = max(fwidth(d), 1e-4), fws = max(fwidth(s), 1e-4);
  vec3 col;
  if (d < 19.62) {
    vec3 alb;
    float y = max(vPos.y, 0.0);
    if (d < 7.97) {
      alb = vec3(0.30, 0.285, 0.27) * (0.8 + 0.4 * vnoise(vec2(s * 2.0, d * 9.0 + vPos.y * 30.0)));
      alb *= mix(0.55, 1.0, smoothstep(0.02, 0.12, vPos.y));
    } else {
      // 广州沿江长堤花岗岩麻石条石铺装
      float rowIdx = floor((d - 7.95) / 1.2);
      vec2 uv = vec2((d - 7.95) / 1.2, (s + mod(rowIdx, 2.0) * 1.2) / 2.4);
      vec2 cell = floor(uv), f = fract(uv);
      float tone = texture(uNoise, (cell + 0.5) / 256.0).g;
      float jx = smoothstep(0.0, 0.008 + fwd / 1.2, min(f.x, 1.0 - f.x));
      float jy = smoothstep(0.0, 0.008 + fws / 2.4, min(f.y, 1.0 - f.y));
      float joint = (1.0 - min(jx, jy)) * (1.0 - sat(max(fwd, fws) / 0.9));
      alb = vec3(0.42, 0.405, 0.385) * (0.91 + 0.16 * tone) * (0.88 + 0.22 * fbm2(vec2(d * 0.6, s * 0.25)));
      alb *= 1.0 - 0.24 * joint;
      float far = sat(max(fwd, fws) * 1.6);
      float bord = max(1.0 - smoothstep(8.56 - fwd, 8.56 + fwd, d), smoothstep(18.30 - fwd, 18.30 + fwd, d));
      alb = mix(alb, vec3(0.33, 0.315, 0.295) * (0.9 + 0.2 * tone), bord * 0.85);
      alb *= 1.0 - 0.14 * smoothstep(0.62, 0.80, vnoise(vec2(d, s) * 0.9)) - 0.20 * step(0.992, ntex(vec2(d, s) * 9.0).a) * (1.0 - far);
      // 长堤临江花岗岩压顶石条
      alb = mix(alb, vec3(0.48, 0.46, 0.43), smoothstep(18.95, 19.05, d));
      // 两排大王椰树的麻石树池
      vec4 pa = uPalmA.x > 0.1 ? uPalmA : vec4(9.4, 13.0, 4.0, 9.5);
      vec4 pb = uPalmB.x > 0.1 ? uPalmB : vec4(17.2, 21.0, 6.0, 12.0);
      float jct = uJct > 1.0 ? uJct : 960.0;
      float halfJ = jct * 0.5;
      float kA = floor(s / pa.y + 0.5);
      float sA = kA * pa.y + (palmInfo(kA, 0.0).r - 0.5) * pa.z;
      vec2 qa = abs(vec2(d - pa.x, s - sA)) - vec2(0.80, 0.80);
      float da = max(qa.x, qa.y);
      float kB = floor(s / pb.y + 0.5);
      float sB = kB * pb.y + (palmInfo(kB, 1.0).r - 0.5) * pb.z;
      vec2 qb = abs(vec2(d - pb.x, s - sB)) - vec2(1.25, 2.6);
      float db = max(qb.x, qb.y);
      if (sA > halfJ && abs(mod(sA + halfJ, jct) - halfJ) < 12.0) da = 9.0;
      if (sB > halfJ && abs(mod(sB + halfJ, jct) - halfJ) < 12.0) db = 9.0;
      if (palmInfo(kA, 0.0).a == 0.0) da = 9.0;
      if (palmInfo(kB, 1.0).a == 0.0) db = 9.0;
      float dp = min(da, db);
      float fwp = max(fwd, fws);
      vec3 grass = vec3(0.065, 0.095, 0.032) * (0.6 + 0.9 * vnoise(vec2(d, s) * 6.0));
      alb = mix(alb, vec3(0.42, 0.40, 0.37), 1.0 - smoothstep(0.14, 0.14 + fwp, dp));
      alb = mix(alb, grass, 1.0 - smoothstep(0.0, fwp, dp));
    }
    // >>> CARREFOUR 十字路口过街沥青与斑马线（衔接海珠桥）
    {
      float jct = uJct > 1.0 ? uJct : 960.0;
      float halfJ = jct * 0.5;
      float cj = mod(s + halfJ, jct) - halfJ;
      float voie = (1.0 - smoothstep(5.15, 5.45, abs(cj))) * step(halfJ, s);
      if (voie > 0.0) {
        vec3 asph = vec3(0.052, 0.049, 0.046) * (0.80 + 0.40 * vnoise(vec2(s * 1.7, d * 1.7))) * (0.86 + 0.28 * ntex(vec2(s, d) * 2.5).r);
        float med = (1.0 - smoothstep(0.05, 0.05 + fws, abs(cj))) * step(0.5, fract(d / 6.0)) * step(9.0, d);
        float zeb = step(12.2, d) * step(d, 15.0) * (1.0 - smoothstep(0.26 - fws, 0.26 + fws, abs(fract(cj / 1.1) - 0.5))) * (1.0 - smoothstep(4.6, 4.8, abs(cj)));
        asph = mix(asph, vec3(0.50, 0.49, 0.46), max(med * 0.85, zeb * 0.8));
        alb = mix(alb, asph, voie);
      }
    }
    // <<< CARREFOUR
    float vis = 1.0 - palmShadow(vec2(s, d), y, sunL, tEl);
    float visH = 1.0 - heroShadow(vec2(s, d), vPos.y, sunL, tEl);
    float ndl = max(dot(Ng, uSunDir), 0.0);
    col = alb * (SUN_E * ndl * vis * visH + ambient(Ng) * (0.55 + 0.45 * visH));
    vec3 Hh = normalize(V + uSunDir);
    col += SUN_E * pow(max(dot(Ng, Hh), 0.0), 60.0) * 0.12 * vis * step(7.97, d);
  } else if (vPos.y > -1.82) {
    // 珠江垂直花岗岩条石防洪堤立面（近水处浸湿变深）
    float wetW = 1.0 - smoothstep(-1.75, -0.95, vPos.y);
    float blk = vnoise(vec2(floor(s / 1.5), floor(vPos.y / 0.45)) * 7.3);
    vec3 wall = vec3(0.28, 0.27, 0.25) * (0.86 + 0.28 * blk) * (0.88 + 0.24 * fbm2(vec2(s * 0.8, vPos.y * 2.2)));
    wall *= mix(1.0, 0.42, wetW);
    float ndl = max(dot(Ng, uSunDir), 0.0);
    col = wall * (SUN_E * ndl + ambient(Ng) * 0.75);
  } else {
    // 珠江江面与拍岸微澜
    float wd = max(0.0, d - 19.68);
    float n = vnoise(vec2(s * 0.4, d * 1.1 - uTime * 0.35));
    float foam = (1.0 - smoothstep(0.0, 0.75, wd)) * (0.30 + 0.45 * n) * (1.0 - sat(fwd * 0.5) * 0.5);
    col = oceanShade(vPos, I, sat(wd * 0.035), sat(foam));
  }
  o = enc(applyHaze(col, I, dist), 1.0);
}
`;

export const LEFT_FS = HEAD + COMMON + `
in vec3 vPos;
in vec3 vSDT;
out vec4 o;
void main(){
  float s = vSDT.x, d = vSDT.y;
  vec3 toF = vPos - uCam;
  float dist = length(toF);
  vec3 I = toF / dist;
  vec3 V = -I;
  vec3 Ng = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (dot(Ng, V) < 0.0) Ng = -Ng;
  vec2 sunL = sunLocal(vSDT.z);
  float tEl = sunTanEl();
  float fwd = max(fwidth(d), 1e-4), fws = max(fwidth(s), 1e-4);
  float cs = abs(mod(s + 240.0, 480.0) - 240.0);
  float street = 1.0 - smoothstep(6.6, 7.0, cs);
  float a = -d;
  vec3 alb;
  if (a < 7.97) {
    alb = vec3(0.30, 0.285, 0.27) * (0.8 + 0.4 * vnoise(vec2(s * 2.0, d * 9.0 + vPos.y * 30.0)));
    alb *= mix(0.55, 1.0, smoothstep(0.02, 0.12, vPos.y));
  } else if (a < 14.3) {
    // 骑楼廊下水磨石 / 阶砖人行道
    vec2 uv = vec2(a - 7.95, s) / 0.85;
    vec2 cell = floor(uv), f = fract(uv);
    float tone = texture(uNoise, (cell + 0.5) / 256.0).b;
    float jx = smoothstep(0.0, 0.018 + fwd / 0.85, min(f.x, 1.0 - f.x));
    float jy = smoothstep(0.0, 0.018 + fws / 0.85, min(f.y, 1.0 - f.y));
    float joint = (1.0 - min(jx, jy)) * (1.0 - sat(max(fwd, fws) / 0.9));
    alb = vec3(0.36, 0.345, 0.325) * (0.86 + 0.22 * tone) * (0.84 + 0.30 * fbm2(vec2(d * 0.6, s * 0.25)));
    alb *= 1.0 - 0.36 * joint;
    alb *= mix(1.0, 0.72, smoothstep(8.9, 10.2, a));
  } else {
    float lot = vnoise(vec2(s * 0.035, d * 0.035));
    alb = mix(vec3(0.085, 0.082, 0.08), vec3(0.20, 0.185, 0.17), smoothstep(0.35, 0.65, lot));
    alb *= 0.8 + 0.4 * vnoise(vec2(d, s) * 0.8);
  }
  vec3 asph = vec3(0.040, 0.038, 0.037) * (0.75 + 0.5 * fbm2(vec2(d * 0.3, s * 0.3)));
  alb = mix(alb, asph, street);
  float vis = 1.0 - palmShadow(vec2(s, d), max(vPos.y, 0.0), sunL, tEl);
  float visH = 1.0 - heroShadow(vec2(s, d), vPos.y, sunL, tEl);      // CASSE : ombre de la voiture du joueur sur le trottoir
  float ndl = max(dot(Ng, uSunDir), 0.0);
  vec3 col = alb * (SUN_E * ndl * vis * visH + ambient(Ng) * (0.55 + 0.45 * visH));
  o = enc(applyHaze(col, I, dist), 1.0);
}
`;

export const OCEAN_VS = HEAD + `
layout(location=0) in vec2 aPos;
uniform mat4 uViewProj;
uniform vec3 uCam;
out vec3 vPos;
void main(){
  vPos = vec3(uCam.x + aPos.x * 26000.0, -1.9, uCam.z + aPos.y * 26000.0);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}
`;

export const OCEAN_FS = HEAD + COMMON + OCEAN + `
in vec3 vPos;
out vec4 o;
void main(){
  vec3 toF = vPos - uCam;
  float dist = length(toF);
  vec3 I = toF / dist;
  vec3 col = oceanShade(vPos, I, 1.0, 0.0);
  o = enc(applyHaze(col, I, min(dist, 2600.0)), 1.0);
}
`;

export const SKY_VS = HEAD + `
out vec2 vNdc;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 1.0, 1.0);
}
`;

export const SKY_FS = HEAD + COMMON + `
in vec2 vNdc;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform vec2 uTanFov;
out vec4 o;
void main(){
  vec3 d = normalize(uCamF + uCamR * vNdc.x * uTanFov.x + uCamU * vNdc.y * uTanFov.y);
  vec3 col = d.y > 0.0 ? skyFull(d) : hazeColor(d);
  o = enc(col, 1.0);
}
`;
