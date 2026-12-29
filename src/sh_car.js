// Voiture tracée au rayon dans sa boîte englobante : un coupé fastback original.
import { HEAD, COMMON } from './sh_common.js';

export const SHAPES = [[0, 0.03, 0], [1, 0.04, 0], [2, 0.34, 0], [1, 0.10, 0]];

export const CAR_VS = HEAD + `
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uCarPos;
uniform mat3 uCarRot;
uniform vec3 uBoxC;
uniform vec3 uBoxH;
out vec3 vWorld;
void main(){
  vec3 l = uBoxC + aPos * uBoxH;
  vWorld = uCarPos + uCarRot * l;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

// >>> DÉTAIL outils d'habillage communs aux voitures tracées au rayon et à la voiture du joueur (sh_carmesh.js les importe) :
// traits et rayures anticrénelés, dessous de caisse en relief, verre brisé. Tout se calcule au point touché, rien dans la forme.
export const DETAIL_GLSL = `
float gPx = 0.002;        // taille d'un pixel sur la surface touchée (m) : les motifs plus fins que lui s'effacent au lieu de scintiller
// trait fin de demi-largeur w autour de d = 0, bord adouci sur un pixel
float trait(float d, float w){ return sat((w - abs(d)) / gPx + 0.5) * min(1.0, 2.0 * w / gPx); }
// bord net : 1 du côté d > 0
float bord(float d){ return sat(d / gPx + 0.5); }
// rayures de période 1 en x (pas : la période en mètres, plein : la part pleine), fondues en leur moyenne quand le pixel les dépasse
float raies(float x, float plein, float pas){
  float f = gPx / pas;
  return mix(sat((plein * 0.5 - abs(fract(x) - 0.5)) / f + 0.5), plein, sat(f * 2.2 - 0.5));
}
float sdR2(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdSeg2(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * sat(dot(pa, ba) / dot(ba, ba))); }
float rondH(float d, float r){ return sqrt(max(r * r - d * d, 0.0)); }

// Dessous de caisse : q = (x, z) dans le repère de la voiture. Rend la hauteur (m) de ce qui dépasse du plancher.
// mat : 0 plancher, 1 longerons, traverses et suspension, 2 échappement, 3 fonte (carter, boîte, pont), 4 acier nu (arbre, barres), 5 réservoir.
float dessousH(vec2 q, out float mat){
  float ax = abs(q.x), z = q.y, h, k, d;
  mat = 0.0;
  // tôle de plancher emboutie : nervures sous les pieds
  h = 0.0035 * (0.5 + 0.5 * cos(ax * 90.0)) * smoothstep(0.13, 0.18, ax) * smoothstep(0.47, 0.42, ax) * smoothstep(0.95, 0.80, abs(z + 0.05));
  // longerons, de bout en bout
  k = 0.034 * smoothstep(0.052, 0.040, abs(ax - 0.52)) * smoothstep(2.20, 2.12, abs(z));
  if (k > h) { h = k; mat = 1.0; }
  // traverses
  d = min(min(abs(z - 0.60), abs(z + 0.50)), min(abs(z - 2.02), abs(z + 2.08)));
  k = 0.027 * smoothstep(0.046, 0.034, d) * step(ax, 0.52);
  if (k > h) { h = k; mat = 1.0; }
  // lames de ressort du pont arrière
  k = 0.030 * smoothstep(0.034, 0.026, abs(ax - 0.635)) * step(abs(z + 1.42), 0.56);
  if (k > h) { h = k; mat = 1.0; }
  // triangles de la suspension avant
  d = min(sdSeg2(vec2(ax, z), vec2(0.52, 1.20), vec2(0.76, 1.40)), sdSeg2(vec2(ax, z), vec2(0.52, 1.60), vec2(0.76, 1.40)));
  k = 0.032 * smoothstep(0.034, 0.022, d);
  if (k > h) { h = k; mat = 1.0; }
  // réservoir, entre les longerons, derrière le pont : deux sangles le tiennent
  d = sdR2(vec2(q.x, z + 1.93), vec2(0.40, 0.21), 0.07);
  k = (0.050 + 0.004 * cos(q.x * 44.0)) * smoothstep(0.0, -0.035, d);
  if (k > h) { h = k; mat = abs(ax - 0.22) < 0.022 ? 1.0 : 5.0; }
  // carter d'huile, puis cloche d'embrayage et boîte de vitesses qui s'affine vers l'arrière
  d = sdR2(vec2(q.x, z - 1.52), vec2(0.150, 0.27), 0.05);
  k = (0.078 + 0.004 * cos(z * 70.0)) * smoothstep(0.0, -0.030, d);
  if (k > h) { h = k; mat = 3.0; }
  float lb = mix(0.075, 0.170, smoothstep(0.55, 1.22, z));
  k = (0.058 + 0.004 * cos(z * 55.0)) * sqrt(sat(1.0 - 0.75 * ax * ax / (lb * lb))) * step(ax, lb) * step(abs(z - 0.895), 0.365);
  if (k > h) { h = k; mat = 3.0; }
  // arbre de transmission et ses cardans
  if (z < 0.56 && z > -1.32) {
    float ra = 0.036 + 0.014 * (smoothstep(0.07, 0.04, abs(z - 0.47)) + smoothstep(0.07, 0.04, abs(z + 1.24)));
    k = (0.022 + rondH(q.x, ra)) * step(ax, ra);
    if (k > h) { h = k; mat = 4.0; }
  }
  // échappement double : tubes, traverse en H, silencieux, sorties qui s'écartent vers les angles arrière
  float xe = 0.215 + 0.115 * smoothstep(0.45, -0.30, z) + 0.17 * smoothstep(-1.10, -2.00, z);
  if (z < 1.66 && z > -2.36) {
    k = (0.020 + rondH(ax - xe, 0.027)) * step(abs(ax - xe), 0.027);
    if (k > h) { h = k; mat = 2.0; }
  }
  k = (0.020 + rondH(z - 0.28, 0.022)) * step(abs(z - 0.28), 0.022) * step(ax, 0.24);
  if (k > h) { h = k; mat = 2.0; }
  d = length(vec2((ax - 0.33) / 0.105, (z + 0.66) / 0.33));
  k = (0.022 + 0.062 * sqrt(sat(1.0 - d * d))) * step(d, 1.0);
  if (k > h) { h = k; mat = 2.0; }
  // pont arrière : trompettes et nez de pont
  k = (0.050 + rondH(z + 1.40, 0.046)) * step(abs(z + 1.40), 0.046) * step(ax, 0.77);
  if (k > h) { h = k; mat = 3.0; }
  d = length(vec2(q.x, z + 1.38));
  k = (0.050 + 0.85 * rondH(d, 0.135)) * step(d, 0.135);
  if (k > h) { h = k; mat = 3.0; }
  // barre de direction et barre antiroulis, à l'avant
  d = min(abs(z - 1.68), abs(z - 2.12));
  k = (0.040 + rondH(d, 0.013)) * step(d, 0.013) * step(ax, 0.72);
  if (k > h) { h = k; mat = 4.0; }
  return h;
}
// Couleur du dessous de caisse, éclairé par son relief. rot : repère de la voiture ; V : vers l'œil ; vis : soleil visible ; teinte : la peinture.
vec3 dessousCaisse(vec2 q, mat3 rot, vec3 V, float vis, vec3 teinte){
  float m0;
  float h = dessousH(q, m0);
  // pente du relief : les dérivées d'écran de la hauteur, ramenées dans le plan du plancher (une seule lecture du relief par pixel)
  vec2 qx = dFdx(q), qy = dFdy(q);
  float hx = dFdx(h), hy = dFdy(h), det = qx.x * qy.y - qx.y * qy.x;
  vec2 g = clamp(vec2(hx * qy.y - hy * qx.y, hy * qx.x - hx * qy.x) / (abs(det) < 1e-9 ? 1e-9 : det), -2.2, 2.2);
  vec3 nW = normalize(rot * vec3(-g.x, -1.0, -g.y));
  float ndl = max(dot(nW, uSunDir), 0.0);
  float sale = vnoise(q * 7.0) * 0.6 + vnoise(q * 23.0 + 5.0) * 0.4;
  vec3 alb; float lui;
  if (m0 < 0.5) { alb = mix(vec3(0.072, 0.068, 0.065), teinte * 0.60 + 0.02, smoothstep(0.60, 0.86, abs(q.x)) * 0.75); lui = 0.05; }      // brouillard de peinture sur les bords
  else if (m0 < 1.5) { alb = vec3(0.036, 0.036, 0.038); lui = 0.35; }
  else if (m0 < 2.5) { alb = mix(vec3(0.270, 0.125, 0.050), vec3(0.36, 0.35, 0.33), smoothstep(0.35, 0.65, sale)); lui = 0.25; }      // tubes rouillés par plaques
  else if (m0 < 3.5) { alb = vec3(0.290, 0.290, 0.300); lui = 0.35; }
  else if (m0 < 4.5) { alb = vec3(0.340, 0.340, 0.350); lui = 0.70; }
  else { alb = vec3(0.260, 0.265, 0.275); lui = 0.45; }
  alb = mix(alb, vec3(0.20, 0.165, 0.13), (0.08 + 0.30 * sale * sale) * (1.0 - 0.5 * lui));              // poussière de route
  alb *= 1.0 - 0.50 * smoothstep(0.52, 0.72, vnoise(q * 3.1 + 11.0)) * step(abs(q.x), 0.36);            // suintements d'huile sous la mécanique
  float creux = mix(0.45, 1.0, sat(h / 0.045));                                                         // ce qui dépasse prend plus de lumière que le fond
  vec3 col = alb * (SUN_E * ndl * vis + ambient(nW) * creux * 1.3);
  vec3 Rr = reflect(-V, nW);
  col += lui * (SUN_E * pow(max(dot(Rr, uSunDir), 0.0), 36.0) * 0.5 * vis + ambient(Rr) * 0.10 * creux);
  // de loin, le relief se fond dans sa teinte moyenne
  return mix(col, vec3(0.085, 0.080, 0.076) * (SUN_E * max(dot(normalize(rot[1]), -uSunDir), 0.0) * vis + ambient(-rot[1])), sat(gPx / 0.03 - 0.6));
}

// Local soot is applied after shading, so only the scorched clear coat loses its gloss.
float burnDistance(vec3 delta){
  vec3 q = delta * vec3(1.02,2.45,1.26);
  return dot(q,q);
}
// p is in vehicle space. zone: tank -1, cabin 0, engine 1, several small fires 2.
vec3 sootPaint(vec3 paint, vec3 light, vec3 p, float zone, float soot){
  if (soot <= 0.0) return paint;
  bool blast = zone > 1.5;
  const vec3 engine = vec3(0.08,0.91,1.50), tank = vec3(-0.16,0.89,-1.78), cabin = vec3(0.17,1.31,-0.18);
  float d2 = burnDistance(p - (zone > 0.5 ? engine : zone < -0.5 ? tank : cabin));
  if (blast) d2 = min(d2, min(burnDistance(p - tank), burnDistance(p - cabin)));
  if (d2 >= 1.30) return paint;
  vec2 u = vec2(p.x + p.y * 0.63, p.z - p.y * 0.74);
  float ash = vnoise(u * 4.6) * 0.69 + vnoise(u * 23.0 + 7.6) * 0.31;
  float edge = d2 + (ash - 0.5) * 0.56;
  float k = soot * (1.0 - smoothstep(0.01, blast ? 0.83 : 1.0, edge));
  vec3 carbon = vec3(0.020,0.015,0.012) * light * (0.66 + ash);
  return mix(paint, carbon, k * 0.94);
}

// Fracture channels: scattered light, specular edges, open area.
vec3 laminatedGlass(vec2 uv, float seed, float hitX, float level){
  vec3 h = hash32(vec2(seed * 31.0, seed * 67.0 + 1.0));
  vec2 d = uv - vec2(0.46 * hitX, 0.0) - (h.xy - 0.5) * vec2(0.23, 0.13);
  float r = max(length(d), 0.0001);
  float a = atan(d.y, d.x + 1e-6);
  float severe = step(1.5, level);
  // Vary the angle, length and branching point of each radial fracture.
  const float N = 13.0;
  float ray = (a / 6.2831853 + 0.5) * N + seed * 4.0;
  float id = floor(ray + 0.5);
  vec3 k = hash32(vec2(mod(id, N), 39.1 * seed));
  vec2 jitter = ntex(vec2(r * 29.0, mod(id,N) * 9.0 + seed * 35.0)).rg - 0.5;
  float line = (ray - id + (k.x - 0.5) * 0.53) * r * 0.4833
             + (jitter.x + 0.4 * jitter.y) * min(0.015, r * 0.17)
             + (k.z - 0.5) * 0.26 * max(0.0, r - 0.09 - k.y * 0.12);
  float reach = 0.10 + 0.68 * k.y * k.y + 0.21 * severe;
  float endFade = 1.0 - smoothstep(reach * 0.70, reach, r);
  float w = mix(0.00085, 0.0019, k.z) + severe * 0.00055;
  float mainLine = trait(line, w) * endFade;
  float fork = r - (0.048 + k.z * 0.16);
  float branch = trait(line + (k.x - 0.5) * 0.85 * fork + jitter.y * 0.004, w * 0.64)
               * step(0.0, fork) * (1.0 - smoothstep(0.03, 0.18, fork)) * endFade;
  // Interrupted links between spokes. Vary spacing and inclination by sector.
  float pitch = 0.024 + k.y * 0.034;
  float band = (r + line * (k.z - 0.5) * 1.6 + jitter.y * 0.012) / pitch + k.z;
  vec3 stopAt = hash32(vec2(mod(id,N),floor(band)) + seed);
  float bend = (stopAt.y - 0.5) * 0.51 + (stopAt.z - 0.5) * (ray - id) * 0.85;
  float link = trait((fract(band) - 0.5 + bend) * pitch, 0.00105)
             * step(0.48 - 0.14 * severe, stopAt.x)
             * (1.0 - smoothstep(0.08, 0.26 + 0.11 * severe, r));
  float cut = max(max(mainLine, branch), link);
  float grit = vnoise(uv * 115.0 + seed * 7.0);
  float core = 1.0 - smoothstep(0.005, 0.038 + 0.037 * severe, r + (grit - 0.5) * 0.046);
  float chip = 0.034 * severe * (0.55 + k.x * 0.58 + grit * 0.54);
  float hole = severe * bord(chip - r);
  float rim = severe * trait(r - chip, 0.0025);
  return vec3(sat(0.65 * cut + core * (0.28 + 0.54 * grit)),
              max(rim, cut * (0.23 + 0.77 * k.y)), hole);
}

// Toughened windows break into small, non-periodic cells. Only compute the
// cell boundaries up close and on glass still attached to the frame.
vec3 sideGlass(vec2 uv, float seed, float level, float seal){
  vec2 q = uv + seed * vec2(17.0, 9.0);
  float cluster = 0.68 * vnoise(q * 7.0) + 0.32 * vnoise(q * 35.0);
  float broken = step(1.5, level);
  float edge = seal - (0.009 + 0.108 * cluster * cluster * cluster);
  float hole = broken * bord(edge);
  if (hole >= 1.0) return vec3(0.0,0.0,1.0);
  float rim = broken * trait(edge, 0.003);
  float lod = 1.0 - smoothstep(0.008,0.024,gPx);
  float seam = 0.0, facet = 0.5;
  if (lod > 0.0) {
    vec2 site = q * 39.0;
    vec2 cell = floor(site), f = fract(site);
    float nearD = 5.0, nextD = 5.0;
    for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
      vec2 off = vec2(float(i),float(j));
      vec3 h = hash32(cell + off);
      vec2 delta = off + 0.13 + 0.74 * h.xy - f;
      float d2 = dot(delta,delta);
      nextD = min(nextD, max(nearD,d2));
      if (d2 < nearD) { nearD = d2; facet = h.z; }
    }
    seam = trait((nextD - nearD) * 0.013, 0.0009) * lod;
  }
  float frost = (0.025 + 0.14 * cluster + 0.46 * seam) * (0.42 + 0.83 * facet);
  return vec3(sat(frost + rim * 0.5), max(rim,seam * facet + 0.22 * step(0.93,facet) * lod), hole);
}

// Bright cut edges catch light selectively. Leave the original reflection
// and cabin visible between cracks instead of covering them in white.
vec3 glassEdges(vec3 base, vec3 fracture, vec3 light, float sun, float facing){
  float glint = fracture.y * (0.12 + 0.43 * (1.0 - facing) + 1.6 * sun);
  return mix(base, vec3(0.62,0.77,0.79) * light * 0.60, fracture.x)
       + vec3(0.91,0.99,1.0) * glint;
}
`;
// <<< DÉTAIL

export const CAR_FS = HEAD + COMMON + `
in vec3 vWorld;
uniform mat4 uViewProj;
uniform vec3 uCarPos;
uniform mat3 uCarRot;
uniform vec3 uBoxC;
uniform vec3 uBoxH;
uniform vec4 uCarRoad;    // s, d, cap de la route, angle des roues
uniform vec4 uCarState;   // frein, braquage, vitesse, 1 = voiture du joueur
uniform vec3 uPaint;
uniform vec3 uPaint2;
uniform float uStripes;
uniform vec3 uShape;
uniform highp samplerCube uEnv;
uniform float uEnvOn;
// >>> CRASH dégâts de la voiture, dans son repère : enfoncements, zones de froissement, pièces qui pendent ou arrachées
uniform float uDmgOn;     // 0 : voiture intacte, rien de ce qui suit n'est lu
uniform vec4 uDmgA;       // quatre enfoncements : position locale, profondeur
uniform vec4 uDmgB;
uniform vec4 uDmgC;
uniform vec4 uDmgD;
uniform vec4 uDmgR;       // leur étalement (1 / m²)
uniform vec4 uCrush;      // raccourcissement avant, arrière ; décalage du choc avant, arrière (-1 gauche … 1 droite)
uniform vec4 uCrush2;     // pavillon affaissé, capot gondolé, coffre gondolé
uniform vec4 uWheel;      // roue pliée : AVG, AVD, ARG, ARD
uniform vec4 uCrashC;     // pare-chocs arrière (0 en place, 0 à 1 il pend, 2 arraché), vitres (1 étoilées, 2 tombées), feux arrière cassés (1 gauche, 2 droit), pare-chocs avant
uniform vec4 uCrashD;     // feux de détresse, côté du pare-chocs avant qui pend, côté de l'arrière
uniform vec4 uParts;      // pièces parties : capot, coffre, portière gauche, portière droite
uniform vec4 uParts2;     // rétroviseur gauche, rétroviseur droit
uniform vec4 uWheelOff;   // roue arrachée : AVG, AVD, ARG, ARD
float gWz = 0.0, gShF = 0.0, gShR = 0.0, gStep = 1.0, gZo = 0.0, gYo = 0.0, gTrou = 0.0;
// <<< CRASH
float gEnvLod = 0.0;      // 0 fastback, 1 berline à coffre, 2 break ; hauteur en plus
out vec4 o;
// >>> DÉTAIL
${DETAIL_GLSL}
float gCarId = 0.0;       // tirage propre à la voiture : sellerie, plaque, enjoliveurs (peinture et forme ; plus uShape.z si le jeu y met un tirage par voiture)
// Plaque d'immatriculation : sept cases, des chiffres à segments tirés au hasard (aucun texte réel). u : position sur la plaque (m). Rend l'encre.
const int SEG7[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
float plaqueEncre(vec2 u, float graine){
  float k = floor(u.x / 0.038 + 3.5);
  if (k < 0.0 || k > 6.0 || k == 3.0) return 0.0;
  vec2 c = vec2((fract(u.x / 0.038 + 3.5) - 0.5) * 0.038, u.y);
  int s = SEG7[int(hash21(vec2(k * 7.3 + 1.0, graine * 53.0)) * 9.99)];
  const float W = 0.0095, H = 0.019, E = 0.0030;
  float dh = abs(c.x) - W, dv = abs(abs(c.x) - W) - E, d = 1.0;
  if ((s & 1) != 0) d = min(d, max(dh, abs(c.y - H) - E));
  if ((s & 64) != 0) d = min(d, max(dh, abs(c.y) - E));
  if ((s & 8) != 0) d = min(d, max(dh, abs(c.y + H) - E));
  if ((s & (c.x > 0.0 ? 2 : 32)) != 0) d = min(d, max(dv, abs(c.y - H * 0.5) - H * 0.5));
  if ((s & (c.x > 0.0 ? 4 : 16)) != 0) d = min(d, max(dv, abs(c.y + H * 0.5) - H * 0.5));
  return sat(0.5 - d / gPx) * min(1.0, 2.5 * E / gPx);
}
// 1990s Guangzhou 92-style license plates (blue, yellow, black Z-plate)
vec3 plaqueCouleur(vec2 u, vec3 lum, vec3 env){
  float kp = fract(gCarId * 11.3);
  float van = step(1.5, uShape.x), crown = step(0.06, uShape.y) * step(0.5, uShape.x) * (1.0 - van);
  float taxi = (1.0 - step(0.5, uShape.x)) * (1.0 - step(0.5, uCarState.w));
  float bCut = mix(mix(0.84, 0.46, crown), 0.58, van) * (1.0 - taxi) + 0.94 * taxi;
  float yCut = mix(mix(0.95, 0.52, crown), 0.94, van) * (1.0 - taxi) + 0.99 * taxi;
  vec3 fond = kp < bCut ? vec3(0.020, 0.105, 0.380) : (kp < yCut ? vec3(0.560, 0.380, 0.025) : vec3(0.022, 0.022, 0.026));
  vec3 encre = kp < bCut ? vec3(0.72, 0.72, 0.70) : (kp < yCut ? vec3(0.02, 0.02, 0.025) : vec3(0.72, 0.72, 0.70));
  float e = max(plaqueEncre(u, gCarId), 0.8 * trait(sdR2(u, vec2(0.143, 0.036), 0.006), 0.0022));
  return mix(fond, encre, e) * lum + env * 0.05;
}
// <<< DÉTAIL

float gMat;
float sdBox3(vec3 p, vec3 b, float r){
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float smin(float a, float b, float k){
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float smax(float a, float b, float k){ return -smin(-a, -b, k); }

float map(vec3 p){
  // >>> CRASH zones de froissement : l'avant et l'arrière se raccourcissent, le pavillon s'affaisse
  gWz = p.z; gStep = 1.0; gShF = 0.0; gShR = 0.0;
  if (uDmgOn > 0.5) {
    const float ZF = 1.10, LF = 1.32, ZR = -1.68, LR = 0.74;   // devant le pare-brise ; derrière la lunette et les roues arrière
    float cf = uCrush.x * clamp(1.0 + uCrush.z * p.x * 0.8, 0.30, 1.0), cr = uCrush.y * clamp(1.0 + uCrush.w * p.x * 0.8, 0.30, 1.0);
    gShF = uCrush.x * clamp(1.0 + uCrush.z * sign(p.x) * 0.66, 0.30, 1.0) * (1.40 - ZF) / LF;
    gShR = 0.0;
    if (p.z > ZF && cf > 0.0) { float k = LF / (LF - cf); p.z = ZF + (p.z - ZF) * k; gStep = 1.0 / (k * (1.0 + 1.4 * abs(uCrush.z) * uCrush.x)); }
    else if (p.z < ZR && cr > 0.0) { float k = LR / (LR - cr); p.z = ZR + (p.z - ZR) * k; gStep = 1.0 / (k * (1.0 + 1.4 * abs(uCrush.w) * uCrush.y)); }
    if (uCrush2.x > 0.0 && p.y > 0.86) { float k = 0.46 / (0.46 - uCrush2.x); p.y = 0.86 + (p.y - 0.86) * k; gStep = min(gStep, 1.0 / k); }
  }
  gZo = p.z; gYo = p.y;
  // <<< CRASH
  float ax = abs(p.x);
  float van = step(1.5, uShape.x);
  float taper = 1.0 - (p.z > 0.0 ? 0.055 : 0.025) * smoothstep(1.10, 2.4, abs(p.z));
  float hip = 0.012 * exp(-pow((p.z + 1.30) / 0.60, 2.0)) * smoothstep(0.35, 0.75, p.y);
  float shoulder = 0.022 * smoothstep(0.72, 0.82, p.y) + 0.032 * smoothstep(0.42, 0.26, p.y);
  float zfw = min(abs(p.z - 1.40), abs(p.z + 1.42));
  float flare = 0.022 * exp(-pow(zfw / 0.50, 2.0)) * smoothstep(0.82, 0.55, p.y);
  float sx = ax / (taper + hip + flare - shoulder);
  float body = sdBox3(vec3(sx, p.y - 0.555 + 0.015 * ax * ax - 0.008 * exp(-pow(ax / 0.30, 2.0)) - 0.010 * exp(-pow((ax - 0.74) / 0.13, 2.0)), p.z + 0.01), vec3(0.950, 0.335, 2.365 - 0.045 * ax * ax), 0.125);
  float ws = mix(0.72, 1.65, van), wz = mix(1.15, 2.22, van), rp = mix(-1.06, -2.06, van), wn = mix(0.8115, 0.5182, van);
  float cab = p.y - (1.292 + uShape.y - 0.075 * ax * ax);
  cab = smax(cab, ((p.y - 0.90) + ws * (p.z - wz) + 0.05 * ax * ax) * wn, 0.07);
  cab = smax(cab, ((p.y - 1.30 - uShape.y) - ws * (p.z - rp) + 0.06 * ax * ax) * wn, 0.08);
  cab = smax(cab, ((ax - 0.835) + 0.20 * (p.y - 0.90)) * 0.96, 0.06);
  cab = smax(cab, 0.82 - p.y, 0.02);
  cab = smax(cab, -(p.z + 2.33), 0.04);
  float d = smin(body, cab, 0.055);
  float rec = sdBox3(vec3(ax, p.y - 0.70, p.z + 2.400), vec3(0.82, 0.105, 0.04), 0.015);
  d = smax(d, -rec, 0.008);
  vec2 tOff = mix(vec2(0.60, 0.70), vec2(0.76, 0.62), van);
  vec2 tHalf = mix(vec2(0.220, 0.075), vec2(0.072, 0.165), van);
  vec3 tq = abs(vec3(ax - tOff.x, p.y - tOff.y, p.z + 2.365)) - vec3(tHalf, 0.022);
  float lensD = max(tq.x, max(tq.y, tq.z));
  float zf = p.z - 1.40, zr = p.z + 1.42;
  // >>> CRASH les roues reculent d'un bloc, sans s'écraser avec la tôle
  if (uDmgOn > 0.5) { zf = gWz - 1.40 + gShF; zr = gWz + 1.42 - gShR; }
  // <<< CRASH
  bool front = abs(zf) < abs(zr);
  float zw = front ? zf : zr;
  vec2 wc = vec2(p.y - 0.335, zw);
  float arch = max(length(wc) - 0.405, 0.50 - ax);
  d = smax(d, -arch, 0.03);
  gMat = 1.0;
  if (lensD < d) { d = lensD; gMat = 5.0; }
  float bump = sdBox3(vec3(sx, p.y - 0.455, abs(p.z + 0.01) - 2.385), vec3(0.960, 0.048, 0.055), 0.04);
  // >>> CRASH pare-chocs qui pend d'un côté, puis arraché
  if (uDmgOn > 0.5) {
    float hg = p.z < 0.0 ? uCrashC.x : uCrashC.w, sd = 0.5 + 0.5 * p.x * (p.z < 0.0 ? uCrashD.z : uCrashD.y) / 0.96;
    if (hg > 1.5) bump = 1e3;
    else if (hg > 0.0) bump = sdBox3(vec3(p.x, p.y - 0.455 + hg * 0.26 * sd, abs(p.z + 0.01) - 2.385 - hg * 0.05 * sd), vec3(0.960, 0.048, 0.055), 0.04) * 0.9;
  }
  // <<< CRASH
  if (bump < d) { d = bump; gMat = 3.0; }
  float st = front ? uCarState.y * 0.32 * sign(p.x) : 0.0;
  vec3 pw = vec3(ax - 0.830, wc.x, wc.y);
  float cs = cos(st), sn = sin(st);
  pw.xz = vec2(pw.x * cs - pw.z * sn, pw.x * sn + pw.z * cs);
  // >>> CRASH roue pliée : elle braque de travers et se couche
  if (uDmgOn > 0.5) {
    float wb = front ? (p.x < 0.0 ? uWheel.x : uWheel.y) : (p.x < 0.0 ? uWheel.z : uWheel.w);
    if ((front ? (p.x < 0.0 ? uWheelOff.x : uWheelOff.y) : (p.x < 0.0 ? uWheelOff.z : uWheelOff.w)) > 0.5) pw.x += 40.0;     // roue arrachée : il ne reste que le passage de roue
    if (wb > 0.0) {
      float c1 = cos(wb * 0.42), s1 = sin(wb * 0.42), c2 = cos(wb * 0.30), s2 = sin(wb * 0.30);
      pw.xz = vec2(pw.x * c1 - pw.z * s1, pw.x * s1 + pw.z * c1);
      pw.xy = vec2(pw.x * c2 - pw.y * s2, pw.x * s2 + pw.y * c2);
    }
  }
  // <<< CRASH
  float rw = length(pw.yz);
  float wheel = length(max(vec2(rw - 0.285, abs(pw.x) - 0.075), 0.0)) - 0.05;
  wheel = smax(wheel, -max(rw - 0.205, 0.082 - pw.x), 0.012);
  wheel = min(wheel, max(rw - 0.052, abs(pw.x - 0.090) - 0.028));
  if (wheel < d) { d = wheel; gMat = 2.0; }
  float mir = (length(vec3(ax - 1.000, p.y - 1.005, p.z - 0.62) / vec3(0.052, 0.046, 0.080)) - 1.0) * 0.046;
  mir = min(mir, sdBox3(vec3(ax - 0.955, p.y - 0.985, p.z - 0.62), vec3(0.045, 0.011, 0.011), 0.008));
  // >>> CRASH rétroviseur arraché
  if (uDmgOn > 0.5 && (p.x < 0.0 ? uParts2.x : uParts2.y) > 0.5) mir = 1e3;
  // <<< CRASH
  if (mir < d) { d = mir; gMat = 3.0; }
  float handle = sdBox3(vec3(ax - 0.945 + 0.022 * smoothstep(0.72, 0.82, p.y) - 0.95 * hip, p.y - 0.812, mix(abs(p.z + 0.615) - 0.305, abs(p.z - 0.30) - 0.85, van)), vec3(0.014, 0.011, 0.062), 0.009);
  if (handle < d) { d = handle; gMat = 3.0; }
  float plateD = sdBox3(vec3(ax, p.y - 0.345, p.z + 2.372), vec3(0.165, 0.052, 0.007), 0.006);
  if (plateD < d) { d = plateD; gMat = 6.0; }
  float tSign = max(max(ax - 0.22, abs(p.y - (1.365 + uShape.y)) - 0.052), abs(p.z - 0.20) - 0.062) + step(0.5, uShape.x + uCarState.w) * 1e3;
  if (tSign < d) { d = tSign; gMat = 7.0; }
  float ex = max(length(vec2(ax - 0.50, p.y - 0.275)) - 0.036, abs(p.z + 2.33) - 0.075);
  if (ex < d) { d = ex; gMat = 4.0; }
  // >>> CRASH tôle enfoncée, plis des zones froissées, capot et coffre qui gondolent ; ouvertures laissées par les pièces parties
  gTrou = 0.0;
  if (uDmgOn > 0.5 && uParts.x + uParts.y + uParts.z + uParts.w > 0.5) {
    // capot parti : la baie moteur à nu, avec le bloc au fond ; coffre parti : la malle ouverte ; portière partie : l'habitacle béant
    float trou = 1e3;
    if (uParts.x > 0.5) trou = sdBox3(vec3(p.x, p.y - 1.02, p.z - 1.66), vec3(0.70, 0.34, 0.50), 0.09);
    if (uParts.y > 0.5) trou = min(trou, sdBox3(vec3(p.x, p.y - 1.04, p.z + 2.02), vec3(0.66, 0.26, 0.26), 0.08));
    if ((p.x < 0.0 ? uParts.z : uParts.w) > 0.5) trou = min(trou, sdBox3(vec3(abs(p.x) - 1.02, p.y - 0.80, p.z + 0.02), vec3(0.30, 0.42, 0.52), 0.09));
    if (-trou > d) { d = -trou; gMat = 1.0; gTrou = 1.0; }
    if (uParts.x > 0.5) {
      float bloc = min(sdBox3(vec3(p.x, p.y - 0.70, p.z - 1.62), vec3(0.30, 0.10, 0.28), 0.04), sdBox3(vec3(abs(p.x) - 0.47, p.y - 0.72, p.z - 1.50), vec3(0.07, 0.07, 0.16), 0.05));
      // >>> DÉTAIL moteur à nu : filtre à air rond et deux cache-culbuteurs en relief (évalués seulement quand le capot est parti)
      bloc = min(bloc, max(length(vec2(p.x, p.z - 1.60)) - 0.165, abs(p.y - 0.835) - 0.034) - 0.008);
      bloc = min(bloc, sdBox3(vec3(abs(p.x) - 0.215, p.y - 0.812, p.z - 1.62), vec3(0.050, 0.030, 0.240), 0.022));
      // <<< DÉTAIL
      if (bloc < d) { d = bloc; gMat = 3.0; gTrou = 0.0; }
    }
  }
  // loin de la tôle, pas besoin du détail des dégâts : on retire seulement ce que les plis et le capot soulevé peuvent ajouter,
  // AVANT de réduire le pas (sinon une fausse coque apparaît autour des zones froissées)
  if (uDmgOn > 0.5 && d > 0.18) d = (d - 0.07 * (uCrush2.y + uCrush2.z) - 0.035) * gStep;
  else if (uDmgOn > 0.5) {
    vec3 qa = p - uDmgA.xyz, qb = p - uDmgB.xyz, qc = p - uDmgC.xyz, qd = p - uDmgD.xyz;
    vec4 dq = vec4(dot(qa, qa), dot(qb, qb), dot(qc, qc), dot(qd, qd)) * uDmgR, dw = vec4(uDmgA.w, uDmgB.w, uDmgC.w, uDmgD.w);
    // une cuvette de tôle : fond plat, bord franc (même loi que la forme de collision, pour que les caisses s'emboîtent)
    vec4 e4 = exp(-dq * dq);
    float creux = dot(dw, e4);
    // plis à arêtes vives : en travers des zones froissées, en facettes dans les cuvettes. Ce sont eux qui cassent les reflets.
    float zf2 = smoothstep(1.10, 1.36, p.z) * uCrush.x, zr2 = smoothstep(-1.68, -1.90, p.z) * uCrush.y * 1.6, fr = zf2 + zr2;
    // des plis irréguliers : espacement et relief changent d'un endroit à l'autre, comme de la tôle chiffonnée et non un soufflet
    float pli = abs(fract(p.z * 3.0 + 0.85 * sin(p.x * 2.3 + p.y * 3.7 + 1.3) + 0.45 * sin(p.z * 7.1 + p.x * 5.0)) - 0.5) * 2.0;
    float relief = 0.55 + 0.45 * abs(sin(p.x * 2.9 + p.z * 1.7 + p.y * 2.1));
    float pli3 = abs(fract((p.z + p.y * 0.9) * 2.1 + 0.4 * sin(p.x * 3.3)) - 0.5) * 2.0;
    float pli2 = abs(fract((p.x * 0.8 + p.y) * 2.3 + 0.31 * sin(p.z * 5.0)) - 0.5) * 2.0;
    d += creux * (0.80 + 0.20 * pli2) + min(fr, 0.6) * (0.045 * relief * (pli - 0.5) + 0.022 * (pli3 - 0.5) + 0.012 * (pli2 - 0.5)) + min(creux * 4.0, 1.0) * 0.016 * (pli - 0.5);
    float top = smoothstep(0.74, 0.86, p.y) * (1.0 - smoothstep(0.55, 0.95, abs(p.x)));
    d -= top * (uCrush2.y * 0.070 * exp(-pow((p.z - 1.55) / 0.26, 2.0)) + uCrush2.z * 0.060 * exp(-pow((p.z + 1.95) / 0.22, 2.0)));
    // pas de marche réduit seulement là où la tôle est déformée, à la mesure de sa pente : ailleurs la distance reste exacte
    d *= gStep / (1.0 + dot(dw * sqrt(uDmgR), 6.6 * e4 * (1.0 - e4)) + 1.3 * creux + 2.2 * fr + 0.4 * (uCrush2.y + uCrush2.z) * top);
  }
  // <<< CRASH
  return d * 0.9;
}

// Ce que la carrosserie reflète : ciel, sol, immeubles à gauche, palmiers à droite, qui défilent avec la route.
vec3 envCar(vec3 R){
  if (uEnvOn > 0.5) {
    vec3 e = textureLod(uEnv, R, gEnvLod).rgb;
    if (uLdr > 0.5) e = e * e * 16.0;
    return e;
  }
  float c = cos(uCarRoad.z), s = sin(uCarRoad.z);
  float Rl = R.x * c - R.z * s;
  float Rf = R.x * s + R.z * c;
  vec3 col;
  if (R.y > 0.0) {
    col = skyBase(R);
    vec2 uv = R.xz / (R.y + 0.16) * 2.3 + vec2(uTime * 0.0035, 3.7);
    float n = fbm2(uv) * 0.62 + vnoise(uv * 3.3 + 7.0) * 0.38;
    vec3 cc = mix(vec3(0.44, 0.40, 0.40), vec3(4.6, 3.9, 3.0), pow(max(dot(R, uSunDir), 0.0), 2.2));
    col = mix(col, cc, smoothstep(0.40, 0.62, n) * 0.85);
    // couronnes de palmiers qui glissent sur le toit, la lunette et les ailes
    if (Rl > 0.03) {
      float tC = 2.6 / Rl;
      float sC = uCarRoad.x + Rf * tC, hC = 0.8 + R.y * tC;
      float kc = floor(sC / 13.0 + 0.5);
      vec4 pc = palmInfo(kc, 0.0);
      vec2 c2 = vec2(sC - (kc * 13.0 + (pc.r - 0.5) * 4.0), hC - (9.5 + pc.g * 4.5) - 0.4);
      float fr = 0.45 + 0.55 * abs(sin(atan(c2.y, c2.x) * 5.5 + kc));
      float crownR = 1.0 - smoothstep(1.6 * fr, 3.5 * fr, length(c2));
      col = mix(col, vec3(0.055, 0.050, 0.030), crownR * 0.92 * smoothstep(0.03, 0.10, Rl));
    }
  } else {
    col = mix(vec3(0.040, 0.038, 0.036), vec3(0.34, 0.265, 0.20), smoothstep(0.25, 0.85, Rl));
    col = mix(col, hazeColor(R), smoothstep(-0.030, 0.0, R.y) * 0.55);
  }
  if (Rl < -0.04) {
    float tW = (21.0 + uCarRoad.y) / (-Rl);
    float sHit = uCarRoad.x + Rf * tW;
    float hHit = 0.8 + R.y * tW;
    float cell = floor(sHit / 26.0);
    float hB = 9.0 + 26.0 * hash11(cell * 1.7 + 3.0);
    float gap = smoothstep(0.40, 0.47, abs(fract(sHit / 26.0) - 0.5));
    if (hHit < hB && hHit > -1.0) {
      vec3 bc = 0.22 + 0.42 * hash32(vec2(cell, 7.0));
      bc = mix(bc, vec3(0.45), 0.35) * (0.60 + 0.30 * step(0.5, fract(hHit / 3.3)));
      col = mix(col, bc, 0.92 * (1.0 - gap * 0.7) * smoothstep(-0.04, -0.12, Rl));
    }
  } else if (Rl > 0.04) {
    float tW = max(9.4 - uCarRoad.y, 1.0) / Rl;
    float sHit = uCarRoad.x + Rf * tW;
    float hHit = 0.8 + R.y * tW;
    float k = floor(sHit / 13.0 + 0.5);
    vec4 pi = palmInfo(k, 0.0);
    float sk = k * 13.0 + (pi.r - 0.5) * 4.0;
    float Hp = 9.5 + pi.g * 4.5;
    float dx = abs(sHit - sk);
    float trunk = (1.0 - smoothstep(0.14, 0.42, dx)) * step(hHit, Hp) * step(0.0, hHit);
    float crown = 1.0 - smoothstep(1.1, 3.3, length(vec2(dx, hHit - Hp - 0.4)));
    col = mix(col, vec3(0.10, 0.085, 0.055), max(trunk, crown * 0.85));
  }
  return col;
}

vec3 interior(vec3 p, vec3 rd, vec3 rdW){
  vec3 dark = vec3(0.020, 0.020, 0.022);
  if (rd.z <= 0.02) return dark;
  // plage arrière
  if (rd.y < -0.01) {
    float th = (0.925 - p.y) / rd.y;
    vec3 q = p + rd * th;
    if (th > 0.0 && q.z > -1.66 && q.z < -0.96 && abs(q.x) < 0.66) return vec3(0.060, 0.058, 0.055) * (0.7 + 0.5 * smoothstep(-1.66, -0.96, q.z));
  }
  // dossier de la banquette
  float tb = (-0.96 - p.z) / rd.z;
  if (tb > 0.0) {
    vec3 q = p + rd * tb;
    if (q.y < 0.985 - 0.04 * smoothstep(0.3, 0.6, abs(q.x))) return vec3(0.17, 0.105, 0.060) * (0.22 + 0.50 * smoothstep(0.55, 0.985, q.y)) * (0.86 + 0.14 * step(0.5, fract(q.x * 6.0)));
  }
  // au-delà : pare-brise clair, sièges avant, appuie-tête et conducteur en silhouette
  vec3 col = dark;
  float den = rd.y + 0.62 * rd.z;
  float tw = abs(den) > 1e-4 ? -((p.y - 0.90) + 0.62 * (p.z - 1.13)) / den : -1.0;
  vec3 qw = p + rd * tw;
  if (tw > 0.0 && abs(qw.x) < 0.62 && qw.y > 0.92 && qw.y < 1.28)
    col = hazeColor(rdW) * 0.20 + skyBase(normalize(rdW + vec3(0.0, 0.3, 0.0))) * 0.05;
  // volant et haut de planche de bord, en silhouette devant le pare-brise
  float tv = (0.46 - p.z) / rd.z;
  if (tv > 0.0) {
    vec3 qv = p + rd * tv;
    float wheelR = abs(length(vec2(qv.x + 0.36, (qv.y - 1.00) * 1.25)) - 0.165) - 0.017;
    float spoke = max(abs(qv.y - 1.00) - 0.014, abs(qv.x + 0.36) - 0.16);
    float dash = qv.y - (0.945 + 0.012 * cos(qv.x * 4.0));
    col = mix(vec3(0.014), col, smoothstep(-0.003, 0.010, min(min(wheelR, spoke), dash)));
  }
  float ts = (-0.05 - p.z) / rd.z;
  if (ts > 0.0) {
    vec3 ps = p + rd * ts;
    float axs = abs(ps.x);
    float seat = max(abs(axs - 0.36) - 0.22, ps.y - 1.03);
    float rest = max(abs(axs - 0.36) - 0.095, abs(ps.y - 1.11) - 0.085) - 0.015;
    float head = length(vec2(ps.x + 0.36, (ps.y - 1.135) * 0.9)) - 0.105;
    col = mix(vec3(0.17, 0.105, 0.060) * 0.42, col, smoothstep(-0.004, 0.014, min(seat, rest)));
    col = mix(vec3(0.018, 0.015, 0.013), col, smoothstep(-0.004, 0.014, head));
  }
  return col;
}

// >>> DÉTAIL habitacle en volume derrière les vitres, lisible sous tous les angles : sièges et appuie-tête, banquette, plage arrière,
// planche de bord, volant, garnitures de portes, ciel de toit ; le rayon qui ressort par une autre vitre montre le décor.
// (remplace interior(), qui ne dessinait l'intérieur que vu de l'arrière.) p : point sur la vitre, rd : rayon, repère de la voiture intacte.
vec3 sellerie(){
  float ks = fract(gCarId * 5.3);
  return ks < 0.30 ? vec3(0.30, 0.165, 0.075) : (ks < 0.55 ? vec3(0.050, 0.046, 0.044) : (ks < 0.80 ? vec3(0.24, 0.040, 0.030) : vec3(0.40, 0.35, 0.26)));
}
float tBoite(vec3 o, vec3 iv, vec3 c, vec3 h, out vec3 nb){
  vec3 a = (c - o) * iv, b = abs(iv) * h, t0 = a - b, t1 = a + b;
  float tn = max(t0.x, max(t0.y, t0.z)), tf = min(t1.x, min(t1.y, t1.z));
  nb = step(vec3(tn), t0);
  return (tn < tf && tn > 0.0) ? tn : 1e9;
}
vec3 habitacle(vec3 p, vec3 rd, vec3 rdW){
  float sy = uShape.y, quatre = step(0.5, uShape.x), brk = step(1.5, uShape.x);
  vec3 r = rd + step(abs(rd), vec3(1e-4)) * 2e-4, iv = 1.0 / r;
  vec3 o = p + r * 0.015;
  vec3 cuir = sellerie(), garn = cuir * 0.40 + 0.010;
  float tM = 1e9, quoi = 0.0, t;
  vec3 nb, nH = vec3(0.0, 1.0, 0.0), cuH = vec3(0.0);
  // dossiers inclinés : on cisaille le rayon (z glisse avec la hauteur) ; dans ce repère les coussins restent des boîtes droites
  vec3 oS = o + vec3(0.0, 0.0, 0.20 * (o.y - 0.70)), rS = r + vec3(0.0, 0.0, 0.20 * r.y);
  rS += step(abs(rS), vec3(1e-4)) * 2e-4;
  vec3 ivS = 1.0 / rS, cB = vec3(0.0), hB = vec3(1.0);                       // centre et demi-tailles du coussin touché, pour l'arrondir
  for (int i = 0; i < 2; i++) {
    float sx = i == 0 ? -0.36 : 0.36;
    cB = vec3(sx, 0.86, -0.10); t = tBoite(oS, ivS, cB, vec3(0.225, 0.235, 0.065), nb); if (t < tM) { tM = t; nH = nb; quoi = 1.0; cuH = cB; hB = vec3(0.225, 0.235, 0.065); }          // dossier
    cB = vec3(sx, 1.150, -0.105); t = tBoite(oS, ivS, cB, vec3(0.105, 0.062, 0.042), nb); if (t < tM) { tM = t; nH = nb; quoi = 1.0; cuH = cB; hB = vec3(0.105, 0.062, 0.042); }      // appuie-tête
  }
  cB = vec3(0.0, 0.84, -1.04); t = tBoite(oS, ivS, cB, vec3(0.66, 0.215, 0.07), nb); if (t < tM) { tM = t; nH = nb; quoi = 1.0; cuH = cB; hB = vec3(0.66, 0.215, 0.07); }             // banquette
  t = tBoite(o, iv, vec3(0.0, 0.615 - 0.065 * brk, -1.72), vec3(0.70, 0.315 - 0.065 * brk, 0.60), nb); if (t < tM) { tM = t; nH = nb; quoi = 2.0; }   // plage arrière ; plancher de chargement du break
  t = tBoite(o, iv, vec3(0.0, 0.795, 0.80), vec3(0.72, 0.150, 0.34), nb); if (t < tM) { tM = t; nH = nb; quoi = 3.0; }            // planche de bord
  t = tBoite(o, iv, vec3(-0.36, 1.00, 0.37), vec3(0.172, 0.172, 0.011), nb);                                                       // volant : jante, moyeu, trois branches
  if (t < tM) {
    vec3 qv = o + r * t;
    float rv = length(qv.xy - vec2(-0.36, 1.00));
    if (nb.z < 0.5 || abs(rv - 0.156) < 0.016 || rv < 0.036 || (rv < 0.156 && (abs(qv.y - 1.00) < 0.014 || (abs(qv.x + 0.36) < 0.014 && qv.y < 1.00)))) { tM = t; nH = nb; quoi = 4.0; }
  }
  if (r.y < 0.0) { t = (0.71 - o.y) * iv.y; if (t > 0.0 && t < tM) { tM = t; nH = vec3(0.0, 1.0, 0.0); quoi = 5.0; } }           // assises, moquette
  // par où le rayon ressort : flanc d'en face, pavillon, pare-brise, lunette
  float rs = mix(0.72, 1.65, brk), rp = mix(-1.06, -2.06, brk), wz = mix(1.15, 2.22, brk);
  float tS = (sign(r.x) * 0.755 - o.x) * iv.x;
  float tR = r.y > 0.0 ? (1.262 + sy - o.y) * iv.y : 1e9;
  float fW = (o.y - 0.90) + rs * (o.z - wz), dW = r.y + rs * r.z;
  float tW = dW > 1e-4 && fW < 0.0 ? -fW / dW : 1e9;
  float fL = (o.y - 1.30 - sy) - rs * (o.z - rp), dL = r.y - rs * r.z;
  float tL = dL > 1e-4 && fL < 0.0 ? -fL / dL : 1e9;
  if (tS <= 0.0) tS = 1e9;
  float tX = min(min(tS, tR), min(tW, tL));
  vec3 col;
  if (tM < tX) {
    vec3 q = o + r * tM;
    vec3 nFW = normalize(uCarRot * (-sign(r) * nH));
    vec3 lumH = ambient(nFW) * 0.34 + SUN_E * max(dot(nFW, uSunDir), 0.0) * (0.11 - 0.08 * nH.y);
    lumH *= mix(0.35, 1.0, smoothstep(0.66, 1.10, q.y));                    // le bas de l'habitacle reste dans l'ombre
    if (quoi < 1.5) {
      // sellerie à côtes ; le coussin s'arrondit : ses flancs tournent et s'assombrissent, ses angles hauts s'effacent
      vec3 lq = (oS + rS * tM - cuH) / hB;
      float rc = min(hB.x, hB.z) * 0.85;                                    // rayon des angles hauts
      vec2 coin = max(vec2(mix(abs(lq.x) * hB.x - hB.x, abs(lq.z) * hB.z - hB.z, nH.x), lq.y * hB.y - hB.y) + rc, 0.0);
      float galbe = 1.0 - 0.45 * pow(mix(max(abs(lq.x), max(lq.y, 0.0)), abs(lq.z), max(nH.x, nH.y)), 3.0);
      col = cuir * mix(1.0, 0.91 + 0.09 * raies(q.x / 0.085, 0.80, 0.085), nH.z) * galbe;
      col = mix(col, vec3(0.02), (1.0 - nH.y) * bord(length(coin) - rc));
    }
    else if (quoi < 2.5) col = garn * 0.8;
    else if (quoi < 3.5) {
      col = vec3(0.020, 0.019, 0.018);
      if (nH.z > 0.5) {
        // la face de la planche : bandeau de bois, deux cadrans derrière le volant
        col = mix(col, vec3(0.20, 0.075, 0.026), step(abs(q.y - 0.885), 0.030));
        float rc = length(vec2(abs(q.x + 0.36) - 0.085, q.y - 0.885));
        col = mix(col, vec3(0.45, 0.44, 0.40), step(abs(rc - 0.046), 0.006));
        col = mix(col, vec3(0.012), step(rc, 0.040));
      }
    } else if (quoi < 4.5) col = vec3(0.016, 0.015, 0.015);
    else {
      float av = step(abs(abs(q.x) - 0.36), 0.225) * step(abs(q.z - 0.16), 0.26), ar = step(abs(q.x), 0.66) * step(abs(q.z + 0.74), 0.26);
      col = mix(garn * 0.5, cuir, max(av, ar));
    }
    col *= lumH;
  } else {
    vec3 q = o + r * tX;
    bool ouvert = false;
    col = vec3(0.028, 0.026, 0.024);                                        // montants, baies
    if (tX == tS) {
      float zfb = rp + (q.y - 1.30 - sy) / rs, zws = wz - (q.y - 0.90) / rs, zB = mix(-0.27, -0.40, quatre);
      ouvert = q.y > 0.955 && q.y < 1.225 + sy && q.z > zfb + 0.45 && q.z < zws - 0.165 && abs(q.z - zB) > 0.027 && (brk < 0.5 || abs(q.z + 1.10) > 0.036);
      if (q.y < 0.955) col = garn * (0.70 + 0.30 * step(abs(q.y - 0.85), 0.028));     // garniture de porte et son accoudoir
    } else if (tX == tW) ouvert = abs(q.x) < 0.62 && q.y > 0.93;
    else if (tX == tL) ouvert = abs(q.x) < 0.60 && q.y > 0.96 && (uShape.x > 0.5 || (q.z > -1.66 && q.z < -0.50));
    else col = vec3(0.17, 0.16, 0.14);                                      // ciel de toit
    col *= ambient(-rdW) * 0.55;
    if (ouvert) {
      // à travers l'autre vitre : le décor, assombri par une seconde épaisseur de verre teinté
      gEnvLod = 1.5;
      col = envCar(rdW);
      gEnvLod = 0.0;
      col = col / (1.0 + 0.45 * max(col.r, max(col.g, col.b))) * vec3(0.60, 0.70, 0.65);
    }
  }
  // de loin, l'intérieur se fond dans une pénombre moyenne
  return mix(col, vec3(0.035, 0.035, 0.036), sat(gPx / 0.05 - 0.4));
}
// <<< DÉTAIL

void main(){
  vec3 rdW = normalize(vWorld - uCam);
  vec3 ro = (uCam - uCarPos) * uCarRot;
  vec3 rd = rdW * uCarRot;
  vec3 inv = 1.0 / rd;
  vec3 t0 = (uBoxC - uBoxH - ro) * inv, t1 = (uBoxC + uBoxH - ro) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float tN = max(max(tn.x, tn.y), max(tn.z, 0.0));
  float tF = min(min(tf.x, tf.y), tf.z);
  if (tN >= tF) discard;
  // >>> DÉTAIL le rayon ne parcourt que les volumes qui contiennent la voiture, et non toute la boîte : la caisse sur toute la longueur,
  // l'habitacle au-dessus, les roues en dessous. Au-dessus du capot et de la malle, sous le plancher entre les roues, plus de marche
  // rasante qui n'aboutit à rien. (voiture abîmée : la caisse descend jusqu'au sol, un pare-chocs peut pendre)
  {
    float yB = uDmgOn > 0.5 ? uBoxC.y - uBoxH.y : 0.20;
    vec2 tA = vec2(1e9, -1e9), tB;
    vec3 c0, c1, cn, cf;
    c0 = (vec3(-uBoxH.x, yB, -uBoxH.z) + vec3(uBoxC.x, 0.0, uBoxC.z) - ro) * inv; c1 = (vec3(uBoxH.x, 1.07, uBoxH.z) + vec3(uBoxC.x, 0.0, uBoxC.z) - ro) * inv;
    cn = min(c0, c1); cf = max(c0, c1); tB = vec2(max(max(cn.x, cn.y), max(cn.z, 0.0)), min(min(cf.x, cf.y), cf.z));
    if (tB.x < tB.y) tA = vec2(min(tA.x, tB.x), max(tA.y, tB.y));
    c0 = (vec3(-0.94, 1.07, uShape.x > 1.5 ? -2.45 : -1.80) - ro) * inv; c1 = (vec3(0.94, uBoxC.y + uBoxH.y, uShape.x > 1.5 ? 2.42 : 1.30) - ro) * inv;
    cn = min(c0, c1); cf = max(c0, c1); tB = vec2(max(max(cn.x, cn.y), max(cn.z, 0.0)), min(min(cf.x, cf.y), cf.z));
    if (tB.x < tB.y) tA = vec2(min(tA.x, tB.x), max(tA.y, tB.y));
    if (uDmgOn < 0.5) {
      c0 = (vec3(-uBoxH.x, uBoxC.y - uBoxH.y, 0.93) - ro) * inv; c1 = (vec3(uBoxH.x, 0.20, 1.87) - ro) * inv;
      cn = min(c0, c1); cf = max(c0, c1); tB = vec2(max(max(cn.x, cn.y), max(cn.z, 0.0)), min(min(cf.x, cf.y), cf.z));
      if (tB.x < tB.y) tA = vec2(min(tA.x, tB.x), max(tA.y, tB.y));
      c0 = (vec3(-uBoxH.x, uBoxC.y - uBoxH.y, -1.89) - ro) * inv; c1 = (vec3(uBoxH.x, 0.20, -0.95) - ro) * inv;
      cn = min(c0, c1); cf = max(c0, c1); tB = vec2(max(max(cn.x, cn.y), max(cn.z, 0.0)), min(min(cf.x, cf.y), cf.z));
      if (tB.x < tB.y) tA = vec2(min(tA.x, tB.x), max(tA.y, tB.y));
    }
    if (tA.x >= tA.y) discard;
    tN = tA.x; tF = tA.y;
  }
  // <<< DÉTAIL
  float t = tN;
  bool hit = false;
  // >>> DÉTAIL la marche garde la distance lue au point touché : la forme n'est plus relue après coup (matière et repères sont déjà à jour),
  // et la normale se contente de trois lectures au lieu de quatre. Ces deux évaluations rendues paient l'habillage.
  float dHit = 0.0;
  int nMax = 48 + int(min(uEnvOn, 0.0));
  for (int i = 0; i < nMax; i++) {
    float dd = map(ro + rd * t);
    if (dd < 0.0012 * (1.0 + t * 0.03)) { hit = true; dHit = dd; break; }
    t += dd;
    if (t > tF) break;
  }
  if (!hit) discard;
  vec3 p = ro + rd * t;
  { vec3 fw = fwidth(p); gPx = 0.5 * (fw.x + fw.y + fw.z) + 1e-5; }
  gCarId = fract(dot(uPaint, vec3(12.9898, 78.233, 37.719)) * 43.758 + uShape.x * 0.37 + uShape.y * 3.1 + uShape.z * 0.618);
  // <<< DÉTAIL
  float m = gMat;
  // >>> CRASH ce que la forme sait du point touché : intérieur d'une ouverture, position dans la voiture intacte
  float mTrou = gTrou, mZo = gZo, mYo = gYo;
  // <<< CRASH
  // >>> DÉTAIL normale par différences avant, à partir de la distance déjà connue
  vec3 n = normalize(vec3(map(p + vec3(0.0022, 0.0, 0.0)), map(p + vec3(0.0, 0.0022, 0.0)), map(p + vec3(0.0, 0.0, 0.0022))) - dHit);
  // <<< DÉTAIL
  vec3 nW = normalize(uCarRot * n);
  vec3 wp = uCarPos + uCarRot * p;
  float ax = abs(p.x);
  float hero = uCarState.w;

  vec3 V = -rdW;
  float ndv = max(dot(nW, V), 0.0);
  vec3 R = reflect(rdW, nW);
  float F = 0.065 + 0.935 * pow(1.0 - ndv, 5.0);
  vec2 sunL = sunLocal(uCarRoad.z);
  float tEl = sunTanEl();
  float vis = 1.0 - palmShadow(vec2(uCarRoad.x + p.z, uCarRoad.y + p.x), p.y, sunL, tEl);
  float ndl = max(dot(nW, uSunDir), 0.0);
  float aoY = mix(0.35, 1.0, smoothstep(0.18, 0.80, p.y));
  // occlusion ambiante : la forme elle-même bouche le ciel dans les creux
  // >>> DÉTAIL deux lectures de la forme au lieu de trois, coefficients recalés (même assombrissement dans un creux à angle droit)
  float a1 = map(p + n * 0.045) / 0.9, a2 = map(p + n * 0.17) / 0.9;
  float aoS = sat(1.0 - (max(0.045 - a1, 0.0) * 6.5 + max(0.17 - a2, 0.0) * 2.1));
  vec3 fwN = fwidth(n);      // courbure de la tôle, pour faire sauter le vernis sur les arêtes des plis
  // <<< DÉTAIL
  aoY *= mix(0.40, 1.0, aoS);
  float sunSpec = pow(max(dot(R, uSunDir), 0.0), 900.0) * 55.0 + pow(max(dot(R, uSunDir), 0.0), 60.0) * 1.1;
  // >>> CRASH la matière se lit dans le repère de la voiture intacte : calandre, feux, bandes et vitres suivent la tôle froissée
  if (uDmgOn > 0.5 && (m < 1.5 || m > 2.5)) { p.z = mZo; p.y = mYo; }
  // <<< CRASH
  vec3 col;

  if (m < 1.5) {
    // carrosserie, vitres, feux
    vec3 alb = uPaint;
    float up = smoothstep(0.30, 0.60, n.y);
    float st = smoothstep(0.075, 0.092, ax) * (1.0 - smoothstep(0.345, 0.362, ax)) * up * uStripes;
    st = max(st, smoothstep(0.075, 0.092, ax) * (1.0 - smoothstep(0.345, 0.362, ax)) * step(p.z, -2.20) * step(0.80, p.y) * uStripes);
    alb = mix(alb, uPaint2, st);
    float pin = max(1.0 - smoothstep(0.004, 0.009, abs(ax - 0.052)), 1.0 - smoothstep(0.004, 0.009, abs(ax - 0.385))) * up * uStripes;
    alb = mix(alb, uPaint2, pin * 0.9);
    float dust = smoothstep(0.66, 0.26, p.y) * (0.45 + 0.55 * vnoise(vec2(p.z * 5.0, p.y * 9.0))) * 0.40 + smoothstep(-2.05, -2.36, p.z) * 0.10;
    alb = mix(alb, vec3(0.19, 0.16, 0.125), dust * 0.55);
    // 1990s Guangzhou liveries (0: Red Taxi / 1: Santana & 505 / 2: Hiace Van / 3: Crown 133)
    float quatre = 1.0, brk = step(1.5, uShape.x);
    float sty = uShape.x + step(0.05, uShape.y) * step(uShape.x, 1.5) * step(0.5, uShape.x) * 2.0;
    bool isTaxi = uShape.x < 0.5 && hero < 0.5;
    bool isVan = brk > 0.5;
    bool isCrown = sty > 2.5;
    float zB = isVan ? 0.55 : -0.40;
    float coteM = smoothstep(0.70, 0.90, abs(n.x));
    float zRoue = abs(p.z - 1.40) < abs(p.z + 1.42) ? p.z - 1.40 : p.z + 1.42;
    float rRoue = length(vec2(p.y - 0.335, zRoue));
    float proj = smoothstep(0.64, 0.32, p.y) * smoothstep(0.05, -0.30, zRoue) * smoothstep(1.00, 0.50, -zRoue) * coteM;
    alb = mix(alb, vec3(0.19, 0.16, 0.125), proj * 0.50 * (0.35 + 0.65 * vnoise(vec2(p.z * 8.0, p.y * 44.0))));
    float lustre = 1.0;
    if (isTaxi) {
      // Guangzhou Red Taxi silver skirt + yellow/white waist stripe
      float skirt = (1.0 - smoothstep(0.495, 0.510, p.y)) * smoothstep(0.26, 0.30, p.y);
      alb = mix(alb, vec3(0.24, 0.25, 0.27), skirt);
      float wStripe = (1.0 - smoothstep(0.020, 0.026, abs(p.y - 0.535))) * step(abs(p.z + 0.05), 2.15) * coteM;
      alb = mix(alb, vec3(0.56, 0.42, 0.03), wStripe);
      float wWhite = (1.0 - smoothstep(0.006, 0.011, abs(p.y - 0.568))) * step(abs(p.z + 0.05), 2.15) * coteM;
      alb = mix(alb, vec3(0.45, 0.45, 0.43), wWhite);
      lustre = mix(0.95, 0.78, skirt);
    } else if (isVan && fract(gCarId * 3.7) > 0.25) {
      // Flat-nose minibus two-tone lower skirt
      float vSkirt = (1.0 - smoothstep(0.555, 0.572, p.y)) * smoothstep(0.26, 0.30, p.y);
      alb = mix(alb, mix(uPaint * 0.35 + 0.09, vec3(0.16, 0.18, 0.20), 0.55), vSkirt);
      lustre = mix(0.92, 0.72, vSkirt);
    } else if (isCrown) {
      // Crown 133 / Cedric lower cladding
      float cSkirt = (1.0 - smoothstep(0.510, 0.525, p.y)) * smoothstep(0.26, 0.30, p.y);
      alb = mix(alb, mix(uPaint * 0.35 + 0.04, vec3(0.11, 0.115, 0.125), 0.65), cSkirt);
      lustre = mix(1.0, 0.76, cSkirt);
    }
    // Windows: 3-pane van greenhouse & tall front screen, 4-door sedan greenhouse
    float rsl = isVan ? 1.65 : (isCrown ? 0.74 : 0.72);
    float rpv = isVan ? -2.06 : -1.06;
    float wsS = isVan ? 1.65 : (isCrown ? 0.74 : 0.72);
    float wsZ = isVan ? 2.22 : (isCrown ? 1.16 : 1.15);
    float zfb = rpv + (p.y - 1.30 - uShape.y) / rsl;
    float zws = wsZ - (p.y - 0.90) / wsS;
    float wsP = (p.y - 0.90) + wsS * (p.z - wsZ);
    float rearP = (p.y - 1.30 - uShape.y) - rsl * (p.z - rpv);
    float wsh = (1.0 - smoothstep(0.03, 0.06, abs(wsP))) * smoothstep(0.955, 0.985, p.y) * (1.0 - smoothstep(1.22 + uShape.y, 1.26 + uShape.y, p.y)) * (1.0 - smoothstep(0.62, 0.66, ax)) * step(wsZ - 0.72, p.z) * smoothstep(0.20, 0.45, n.z);
    float rwin = (1.0 - smoothstep(0.03, 0.06, abs(rearP))) * smoothstep(0.96, 0.99, p.y) * (1.0 - smoothstep(1.20 + uShape.y, 1.24 + uShape.y, p.y)) * (1.0 - smoothstep(0.62, 0.66, ax)) * step(p.z, rpv + 0.25) * step(n.z, -0.20);
    float side = smoothstep(0.50, 0.62, abs(n.x)) * smoothstep(0.945, 0.965, p.y) * (1.0 - smoothstep(1.215 + uShape.y, 1.235 + uShape.y, p.y))
      * smoothstep(zfb + (isVan ? 0.18 : 0.42), zfb + (isVan ? 0.23 : 0.47), p.z) * (1.0 - smoothstep(zws - 0.16, zws - 0.11, p.z));
    side *= smoothstep(0.024, 0.036, abs(p.z - zB));
    if (isVan) side *= smoothstep(0.024, 0.036, abs(p.z + 0.65)) * smoothstep(0.024, 0.036, abs(p.z + 1.80));
    else side *= smoothstep(0.004, 0.010, abs(p.z - 0.40));
    float gl = max(rwin, max(wsh, side));
    float trim = smoothstep(0.03, 0.30, gl) * (1.0 - smoothstep(0.70, 0.97, gl));
    float tp = step(p.z, -2.355) * (1.0 - smoothstep(0.32, 0.36, ax)) * (1.0 - smoothstep(0.075, 0.088, abs(p.y - 0.69)));
    // Door seams: 4-door sedans / cab + sliding door on minibus
    float zP2 = isVan ? 0.55 : -0.42;
    float dPorte = isVan
      ? min(abs(sdR2(vec2(p.z - 1.18, p.y - 0.80), vec2(0.64, 0.485), 0.05)), abs(sdR2(vec2(p.z + 0.16, p.y - 0.80), vec2(0.71, 0.485), 0.05)))
      : min(abs(sdR2(vec2(p.z - 0.14, p.y - 0.80), vec2(0.56, 0.485), 0.05)), abs(sdR2(vec2(p.z + 0.72, p.y - 0.80), vec2(0.30, 0.485), 0.05)));
    float seam = trait(dPorte, 0.0042) * smoothstep(0.6, 0.8, abs(n.x)) * step(p.y, 0.945);
    float sill = 1.0 - smoothstep(0.27, 0.31, p.y);

    vec3 dif = alb * (SUN_E * ndl * vis + ambient(nW) * aoY) * (0.72 + 0.28 * ndv);
    gEnvLod = 1.0;
    vec3 env = envCar(R);
    env = env / (1.0 + 0.28 * max(env.r, max(env.g, env.b)));
    gEnvLod = 0.0;
    vec3 envN = envCar(R);
    envN = envN / (1.0 + 0.16 * max(envN.r, max(envN.g, envN.b)));
    col = dif + (env * F * aoY * 1.15 + SUN_E * sunSpec * vis) * lustre;
    vec3 fc = floor(p * 380.0);
    float fk = hash21(fc.xz + fc.y * 17.0);
    vec3 fn = normalize(nW + (hash32(fc.xz + fc.y * 5.0) - 0.5) * 0.55);
    float flake = step(0.955, fk) * pow(max(dot(fn, normalize(V + uSunDir)), 0.0), 26.0);
    col += SUN_E * flake * 0.9 * vis * mix(0.12, 1.0, hero) * lustre * (1.0 - st) * (1.0 - smoothstep(0.0025, 0.0060, fwidth(p.x) + fwidth(p.z)));
    col *= 1.0 - 0.75 * seam;
    if (uDmgOn > 0.5) col = sootPaint(col, SUN_E * ndl * vis + ambient(nW), p, uCrush2.w, uCrashD.w);
    col = mix(col, envN * 0.7, (1.0 - smoothstep(0.011, 0.016, length(vec2(p.x, p.z + 2.19)))) * up);
    // Hood & trunk seams on sedans / rear hatch on minibus
    float lidL = trait(abs(sdR2(vec2(p.x, p.z - 1.735), vec2(0.775, 0.545), 0.07)), 0.0045) * (1.0 - brk);
    float lidF = trait(abs(sdR2(vec2(p.x, p.z + 1.995), vec2(0.705, 0.275), 0.06)), 0.0045) * (1.0 - brk) * step(p.y, 0.945);
    col *= 1.0 - 0.66 * max(lidL, lidF) * up;
    col *= 1.0 - 0.60 * raies((p.z - 1.085) / 0.017, 0.45, 0.017) * step(abs(p.z - 1.137), 0.044) * (1.0 - smoothstep(0.60, 0.64, ax)) * up * (1.0 - smoothstep(0.03, 0.20, gl)) * (1.0 - brk);
    if (isVan && p.z < -2.25 && n.z < -0.5) {
      col *= 1.0 - 0.66 * trait(abs(sdR2(vec2(p.x, p.y - 1.05), vec2(0.80, 0.50), 0.05)), 0.0045) * step(p.y, 0.95);
      col = mix(col, env * 0.7, bord(-sdR2(vec2(p.x, p.y - 0.885), vec2(0.075, 0.012), 0.008)));
    }
    float sideM = smoothstep(0.70, 0.90, abs(n.x));
    float crease = (1.0 - smoothstep(0.003, 0.011, abs(p.y - 0.775))) * sideM * step(abs(p.z), 2.1);
    col *= 1.0 - 0.35 * crease;
    // Handle plates, lock cylinder & 90s side moldings (van rail / Crown chrome / Santana rub-strip)
    float handle = (1.0 - smoothstep(0.055, 0.062, abs(isVan ? abs(p.z - 0.30) - 0.85 : abs(p.z + 0.615) - 0.305))) * (1.0 - smoothstep(0.013, 0.018, abs(p.y - 0.815))) * sideM;
    float dSer = length(vec2(p.z + (isVan ? 0.55 : 0.215), p.y - 0.768));
    handle = max(handle, bord(0.0105 - dSer) * sideM);
    col = mix(col, isCrown ? env * 0.7 : vec3(0.018) + env * 0.05, handle);
    if (isVan) {
      float rail = trait(p.y - 0.905, 0.0065) * step(-1.95, p.z) * step(p.z, -0.88) * sideM;
      col *= 1.0 - 0.78 * rail;
    } else if (isCrown) {
      float cmold = trait(p.y - 0.525, 0.012) * sideM * step(abs(p.z + 0.02), 2.12) * smoothstep(0.445, 0.470, rRoue);
      col = mix(col, env * 0.72, cmold);
    } else {
      float rub = trait(p.y - 0.585, 0.016) * sideM * step(abs(p.z + 0.02), 2.08) * smoothstep(0.445, 0.470, rRoue);
      col = mix(col, vec3(0.018, 0.018, 0.020) * (ambient(nW) + SUN_E * ndl * vis) + env * 0.04, rub);
    }
    col = mix(col, vec3(0.012) + env * 0.03, sill);
    col = mix(col, vec3(0.014) + env * 0.03, step(p.z, -2.22) * (1.0 - smoothstep(0.36, 0.40, p.y)));
    float zfa = p.z - 1.40, zra = p.z + 1.42;
    float inArch = step(length(vec2(p.y - 0.335, abs(zfa) < abs(zra) ? zfa : zra)), 0.430) * step(0.52, ax) * step(ax, 0.93);
    col = mix(col, vec3(0.030, 0.027, 0.024) * (ambient(nW) * 0.55 + SUN_E * ndl * vis * 0.5) * (0.6 + 0.8 * vnoise(vec2(p.z * 14.0, p.y * 14.0 + ax * 9.0))), inArch);
    float lipA = (1.0 - smoothstep(0.004, 0.013, abs(length(vec2(p.y - 0.335, abs(zfa) < abs(zra) ? zfa : zra)) - 0.418))) * step(0.90, ax) * step(0.30, p.y);
    col = mix(col, envN * 0.75, lipA * 0.85);
    if (tp > 0.5) {
      // Rear deck center garnish / emblem bar
      vec3 gCol = isCrown ? vec3(0.16, 0.010, 0.012) * (ambient(nW) + SUN_E * 0.35) + env * 0.08 : vec3(0.018, 0.018, 0.020) * (SUN_E * ndl + ambient(nW)) + env * 0.03;
      float band = isCrown ? step(abs(p.y - 0.70), 0.068) * step(ax, 0.32) : step(abs(p.y - 0.70), 0.022) * step(ax, 0.28);
      col = mix(col, gCol, band * (1.0 - brk));
      float cap = 1.0 - smoothstep(0.022, 0.028, length(vec2(p.x, p.y - 0.64)));
      col = mix(col, env * 0.55, cap * (1.0 - brk));
    }
    // 1990s Guangzhou front fascias: dark grilles + rectangular lamps (or chrome grille for Crown 133)
    if (p.z > 2.08 && n.z > 0.25) {
      float gy = isVan ? 0.670 : 0.635;
      vec2 f2 = vec2(ax, p.y - gy);
      vec3 lumF = SUN_E * ndl * vis + ambient(nW) * aoY;
      gEnvLod = 2.0;
      vec3 chr = envCar(reflect(rdW, normalize(nW + vec3(0.0, 0.55, 0.0))));
      gEnvLod = 0.0;
      chr = mix(chr, vec3(dot(chr, vec3(0.30, 0.50, 0.20))), 0.45) * 0.70 + SUN_E * sunSpec * vis * 0.4;
      vec3 darkPlast = vec3(0.042, 0.043, 0.046) * lumF + env * 0.05;
      vec3 fond = vec3(0.010, 0.010, 0.011) * lumF + env * 0.02;
      float gw = isCrown ? 0.420 : (isVan ? 0.450 : 0.435);
      float dG = sdR2(f2, vec2(gw, isVan ? 0.088 : 0.084), 0.018);
      float bar = isCrown
        ? max(raies(p.y / 0.024, 0.36, 0.024), raies(ax / 0.046 + 0.5, 0.24, 0.046))
        : (isVan ? max(raies(p.y / 0.028, 0.32, 0.028), bord(0.015 - ax)) : raies(p.y / 0.024, 0.34, 0.024));
      vec3 slatCol = isCrown ? chr : darkPlast;
      col = mix(col, mix(fond, slatCol, bar * 0.92), bord(-dG));
      // Front grille emblem
      float emblem = bord(0.029 - length(vec2(ax, p.y - gy)));
      col = mix(col, chr, max(emblem * 0.95, trait(dG - 0.006, 0.006) * (isCrown ? 1.0 : 0.25)));
      // 90s rectangular headlamps and amber corner turn signals
      vec2 hC = isVan ? vec2(0.655, 0.0) : (isCrown ? vec2(0.640, 0.0) : vec2(0.640, 0.0));
      vec2 hH = isVan ? vec2(0.140, 0.068) : (isCrown ? vec2(0.165, 0.066) : vec2(0.160, 0.064));
      vec2 lp = (f2 - hC) / hH;
      float dL = sdR2(f2 - hC, hH, 0.014);
      if (dL < 0.03) {
        float sg = p.x < 0.0 ? -1.0 : 1.0, rl = min(length(lp), 1.0);
        vec3 bombe = vec3(lp.x * sg, lp.y, 0.0);
        vec3 nG = normalize(uCarRot * normalize(n + bombe * 0.38));
        vec3 nB = normalize(uCarRot * normalize(n - bombe * 0.90));
        vec3 RG = reflect(rdW, nG);
        float FG = 0.05 + 0.95 * pow(1.0 - max(dot(nG, V), 0.0), 5.0), sG = max(dot(RG, uSunDir), 0.0);
        vec3 bol = envCar(reflect(rdW, nB));
        bol = bol / (1.0 + 0.35 * max(bol.r, max(bol.g, bol.b)));
        float stries = (0.72 + 0.28 * raies(lp.x * 5.0, 0.5, 0.016)) * (1.0 - 0.25 * trait((abs(lp.y) - 0.45) * 0.07, 0.0035));
        vec3 lampe = (bol * 0.80 + vec3(0.62, 0.60, 0.54) * lumF * 0.22) * stries * mix(1.0, 0.52, smoothstep(0.50, 1.0, rl));
        lampe = mix(lampe, vec3(0.03) + bol * 0.30, bord((0.16 - length(lp)) * 0.07));
        lampe += vec3(0.90, 0.86, 0.72) * 0.14 * (1.0 - rl);
        lampe += envCar(RG) * FG * 0.9 + SUN_E * (pow(sG, 500.0) * 30.0 + pow(sG, 40.0) * 0.6) * vis;
        col = mix(col, lampe, bord(-dL));
        col = mix(col, isCrown ? chr : darkPlast, trait(dL - 0.006, 0.006));
      }
      float dCorner = sdR2(f2 - vec2(isVan ? 0.835 : 0.840, 0.0), vec2(0.032, hH.y - 0.004), 0.010);
      vec3 ambL = vec3(0.55, 0.19, 0.012) * (ambient(nW) + SUN_E * (0.25 + ndl * vis)) * 0.58 * (0.72 + 0.28 * raies(p.y / 0.012, 0.5, 0.012)) + env * 0.06;
      col = mix(col, ambL, bord(-dCorner));
      col = mix(col, isCrown ? chr : darkPlast, trait(dCorner - 0.004, 0.004));
      float dPl = sdR2(vec2(p.x, p.y - 0.347), vec2(0.152, 0.043), 0.008);
      if (dPl < 0.01) col = mix(col, plaqueCouleur(vec2(-p.x, p.y - 0.347), lumF, env), bord(-dPl));
    }
    vec3 habV = vec3(0.0);
    if (gl > 0.01) {
      float Fg = 0.115 + 0.885 * pow(1.0 - ndv, 5.0);
      vec3 eg = envN * envN / (envN + vec3(0.75));
      habV = habitacle(p, rd, rdW);
      vec3 tv = vec3(0.86, 0.96, 0.90) * mix(vec3(1.0), vec3(0.42, 0.70, 0.60), wsh * smoothstep(1.185 + uShape.y, 1.265 + uShape.y, p.y));
      vec3 g = habV * (1.0 - Fg) * tv + eg * Fg + SUN_E * sunSpec * vis * 0.6;
      if (wsh > 0.5) {
        float wzOff = isVan ? 0.96 : 0.0;
        vec2 qe = vec2(p.x < -0.04 ? p.x + 0.50 : p.x, p.z - wzOff);
        float dBal = sdSeg2(qe, vec2(-0.02, 1.040), vec2(0.44, 0.975));
        float bras = trait(sdSeg2(qe, vec2(-0.02, 1.085), vec2(0.21, 1.008)), 0.0040);
        g = mix(g, vec3(0.012) * (SUN_E * ndl * vis + ambient(nW)) + envN * 0.02, trait(dBal, 0.0095));
        g = mix(g, isCrown ? envN * 0.65 + SUN_E * sunSpec * vis * 0.4 : vec3(0.018), max(bras, trait(dBal, 0.0032)));
      } else if (rwin > 0.5 && !isVan) g *= 1.0 - 0.22 * raies(p.y / 0.026, 0.14, 0.026) * step(ax, 0.50);
      // <<< DÉTAIL
      col = mix(col, g, smoothstep(0.5, 0.95, gl));
      col = mix(col, envN * 0.60, trim * 0.8);
    }
    // >>> CRASH tôle froissée et rayée, vitres étoilées ou tombées
    if (uDmgOn > 0.5) {
      vec3 qa = p - uDmgA.xyz, qb = p - uDmgB.xyz, qc = p - uDmgC.xyz, qd = p - uDmgD.xyz;
      vec4 dq = vec4(dot(qa, qa), dot(qb, qb), dot(qc, qc), dot(qd, qd)) * uDmgR * 0.75;
      float dz = dot(vec4(uDmgA.w, uDmgB.w, uDmgC.w, uDmgD.w), exp(-dq * dq));
      dz += 0.22 * (smoothstep(1.12, 1.5, p.z) * uCrush.x + smoothstep(-1.70, -1.95, p.z) * uCrush.y * 1.6);
      // là où la tôle a travaillé, le vernis a sauté : peinture ternie, quelques griffures jusqu'au métal. Pas de motif plaqué :
      // c'est la forme pliée qui se lit, par ses reflets cassés.
      float use = smoothstep(0.03, 0.20, dz) * (1.0 - smoothstep(0.5, 0.95, gl));
      vec3 lum = SUN_E * ndl * vis + ambient(nW);
      float grain = vnoise(vec2(p.x * 83.0 + p.y * 61.0, p.z * 79.0));
      float griffe = smoothstep(0.86, 0.97, vnoise(vec2((p.x + p.y * 0.7) * 140.0, p.z * 5.0 + p.y * 3.0)));
      col = mix(col, uPaint * lum * 0.9 + col * 0.25, use * 0.42);
      col = mix(col, vec3(0.40, 0.41, 0.43) * lum, use * griffe * 0.75);
      col *= 1.0 - 0.16 * use * grain;
      // >>> DÉTAIL la tôle froissée garde sa couleur : le vernis saute sur les arêtes des plis (apprêt gris, puis métal à nu qui brille),
      // et de longues rayures filent dans le sens du choc
      {
        col = mix(col, uPaint * lum * 0.9 + col * 0.25, use * 0.30);            // un vernis plus terne encore : les plis ne zèbrent plus la caisse de reflets
        // où ça s'écaille : les arêtes vives (courbure de la tôle, en 1/m), les crêtes des plis des zones froissées, le bord des cuvettes
        float arete = smoothstep(12.0, 34.0, length(fwN) / gPx);
        float pliP = abs(fract(p.z * 3.0 + 0.85 * sin(p.x * 2.3 + p.y * 3.7 + 1.3) + 0.45 * sin(p.z * 7.1 + p.x * 5.0)) - 0.5) * 2.0;
        float frP = smoothstep(1.10, 1.36, p.z) * uCrush.x + smoothstep(-1.68, -1.90, p.z) * uCrush.y * 1.6;
        arete = max(arete, (1.0 - smoothstep(0.02, 0.17, min(pliP, 1.0 - pliP))) * sat(frP / 0.30));
        vec4 e4s = exp(-dq * dq);
        arete = max(arete, sat(5.0 * dot(step(vec4(0.03), vec4(uDmgA.w, uDmgB.w, uDmgC.w, uDmgD.w)), e4s * (1.0 - e4s)) - 0.55)) * use;
        float ecaille = smoothstep(0.30, 0.62, vnoise(vec2(p.x * 31.0 + p.y * 17.0, p.z * 29.0 - p.y * 11.0)) * 0.6 + vnoise(vec2(p.x * 97.0 - p.y * 61.0, p.z * 89.0 + p.y * 43.0)) * 0.4);
        col = mix(col, vec3(0.20, 0.19, 0.18) * lum, arete * 0.65 * (0.35 + 0.65 * ecaille));
        col = mix(col, vec3(0.40, 0.41, 0.43) * lum + env * 0.32, arete * smoothstep(0.45, 0.85, ecaille) * 0.80);
        float raye = smoothstep(0.66, 0.80, vnoise(vec2(p.z * 2.4 + p.y * 1.2, p.y * 90.0 + ax * 55.0))) * smoothstep(0.30, 0.60, vnoise(vec2(p.z * 1.3 + 4.0, p.y * 2.1)));
        col = mix(col, mix(vec3(0.20, 0.19, 0.18), vec3(0.40, 0.41, 0.43), raye) * lum + env * 0.18 * raye, raye * use * 0.65);
      }
      // <<< DÉTAIL
      // intérieur mis à nu par une pièce partie : tôle brute sombre, éclairée comme le reste (pas un trou noir)
      // >>> DÉTAIL ce qu'une pièce partie laisse voir (au lieu d'une tôle brute uniforme) : baie moteur aux ailes couleur caisse, radiateur
      // et tablier ; malle garnie et sa roue de secours ; habitacle en coupe. Le dessous de caisse est traité plus bas, pour toutes les voitures.
      if (mTrou > 0.5) {
        vec3 lumT = SUN_E * ndl * vis * 0.9 + ambient(nW) * 1.4;
        float sal = vnoise(vec2(p.x * 11.0 + p.y * 8.0, p.z * 11.0));
        vec3 ct = vec3(0.050, 0.052, 0.056) * (0.55 + 0.75 * sal);
        if (p.z > 1.05) {
          ct = mix(uPaint * 0.50 + 0.008, vec3(0.035, 0.033, 0.030), 0.25 + 0.50 * sal);                 // ailes intérieures : peinture mate, cambouis
          if (n.z < -0.5) {
            // radiateur : faisceau à fines ailettes, boîte à eau, bouchon
            float dRd = sdR2(vec2(p.x, p.y - 0.800), vec2(0.40, 0.105), 0.015);
            ct = mix(ct, vec3(0.012) + vec3(0.085, 0.080, 0.070) * raies(p.x / 0.009, 0.5, 0.009), bord(-dRd));
            ct = mix(ct, vec3(0.030, 0.030, 0.032), bord(-dRd) * bord(p.y - 0.865));
            ct = mix(ct, vec3(0.30, 0.30, 0.31), bord(0.022 - length(vec2(p.x + 0.20, p.y - 0.895))));
          } else if (n.z > 0.5) {
            // tablier : servofrein rond, faisceau qui court
            float rb = length(vec2(p.x + 0.36, p.y - 0.86));
            ct = vec3(0.034, 0.034, 0.037) * (0.7 + 0.5 * sal);
            ct = mix(ct, vec3(0.014), bord(0.115 - rb));
            ct = mix(ct, vec3(0.22, 0.22, 0.23), trait(rb - 0.075, 0.004));
            ct = mix(ct, vec3(0.010), trait(p.y - 0.80 - 0.03 * sin(p.x * 9.0), 0.006) * step(-0.2, p.x));
          } else if (n.y > 0.5) ct = vec3(0.022, 0.021, 0.020) * (0.6 + 0.8 * sal);
        } else if (p.z < -1.6) {
          ct = vec3(0.045, 0.043, 0.040) * (0.70 + 0.60 * vnoise(p.xz * 110.0 + p.y * 60.0));           // moquette de malle
          if (n.y > 0.5) {
            float rr = length(vec2(p.x - 0.14, p.z + 2.02));
            ct = mix(ct, vec3(0.016, 0.016, 0.017) * (0.75 + 0.25 * raies(rr / 0.012, 0.5, 0.012)), bord(0.245 - rr));       // roue de secours à plat
            ct = mix(ct, vec3(0.17, 0.17, 0.18) * (0.6 + 0.4 * bord(length(vec2(abs(p.x - 0.14) - 0.055, abs(p.z + 2.02) - 0.055)) - 0.018)), bord(0.135 - rr));
          }
        } else {
          // portière partie : le siège avant de profil, la planche de bord, le seuil
          vec3 cuir = sellerie();
          ct = cuir * 0.16 + 0.006;
          if (abs(n.x) > 0.5) {
            float dSg = min(sdR2(vec2(p.z + 0.11 + (p.y - 0.86) * 0.20, p.y - 0.86), vec2(0.070, 0.250), 0.040), sdR2(vec2(p.z - 0.15, p.y - 0.600), vec2(0.270, 0.085), 0.050));
            dSg = min(dSg, sdR2(vec2(p.z + 0.170, p.y - 1.165), vec2(0.042, 0.062), 0.030));
            ct = mix(ct, cuir * (0.85 + 0.15 * raies((p.z + p.y) / 0.07, 0.8, 0.07)), bord(-dSg));
            ct = mix(ct, vec3(0.020, 0.019, 0.018), bord(p.z - 0.43) * bord(0.945 - p.y));
            ct = mix(ct, vec3(0.014), trait(sdSeg2(vec2(p.z, p.y), vec2(0.30, 0.84), vec2(0.385, 1.15)), 0.013));
          } else if (n.y > 0.5) ct = mix(cuir * 0.12 + 0.01, vec3(0.30, 0.30, 0.31), trait(ax - 0.90, 0.02));
        }
        col = ct * lumT;
      }
      if (uCrashC.y > 0.5 && gl > 0.5) {
        bool lat = side >= max(rwin, wsh);
        if (lat && (p.x < 0.0 ? uParts.z : uParts.w) > 0.5 && p.z > zP2 - 0.03) col = habV;
        else {
          float seed = uParts2.z + (lat ? 0.37 + 0.11 * sign(p.x) : (wsh >= rwin ? 0.0 : 0.71));
          float seal = min(p.y - 0.95, abs(p.z - zB) - 0.03);
          vec2 uv = vec2(p.x, (p.y - 1.10 - 0.5 * uShape.y) * (isVan ? 1.15 : 1.68));
          vec3 fracture = lat ? sideGlass(p.zy, seed, uCrashC.y, seal)
                              : laminatedGlass(uv, seed, uParts2.w, uCrashC.y);
          vec3 light = ambient(nW) + SUN_E * (0.16 + ndl * vis);
          col = mix(glassEdges(col, fracture, light, pow(max(dot(R,uSunDir),0.0),14.0)*vis, ndv), habV, fracture.z);
        }
      }
      // <<< DÉTAIL
    }
    // <<< CRASH
    // >>> DÉTAIL dessous de caisse en relief : ligne d'échappement et silencieux, arbre de transmission, pont, longerons, carter, réservoir
    if (n.y < -0.55 && p.y < 0.31 && mTrou < 0.5) col = dessousCaisse(p.xz, uCarRot, V, vis, uPaint);
    // <<< DÉTAIL
  } else {
    vec3 env = envCar(R);
    if (m < 2.5) {
      // roue
      float zf = p.z - 1.40, zr = p.z + 1.42;
      // >>> CRASH les roues reculent d'un bloc
      if (uDmgOn > 0.5) { zf += gShF; zr -= gShR; }
      // <<< CRASH
      float zw = abs(zf) < abs(zr) ? zf : zr;
      vec2 q = vec2(p.y - 0.335, zw);
      float aoWheel = mix(0.30, 1.0, smoothstep(0.50, 0.20, p.y));
      float r = length(q);
      float ang = atan(q.x, q.y) + uCarRoad.w * sign(p.x);
      float a5 = abs(fract(ang * 0.79577) - 0.5) * 2.0;
      float spoke = 1.0 - smoothstep(0.26, 0.40, a5 * (0.55 + r * 2.6));
      spoke = mix(spoke, 0.42, sat(uCarState.z / 7.0));
      vec3 tire = vec3(0.016, 0.016, 0.017) * (SUN_E * ndl * vis + ambient(nW) * aoY) + env * 0.025 * F;
      tire *= 1.0 + 0.5 * (1.0 - smoothstep(0.004, 0.009, abs(r - 0.262)));
      vec3 chrome = vec3(0.40, 0.40, 0.42) * (SUN_E * ndl * vis + ambient(nW)) * 0.75 + env * 0.45 + SUN_E * sunSpec * 0.5;
      float still = 1.0 - sat(uCarState.z / 6.0);
      vec3 disc = vec3(0.16, 0.155, 0.15) * (SUN_E * ndl * vis + ambient(nW)) * (0.75 + 0.25 * step(0.5, fract(r * 70.0))) * step(0.062, r) * step(r, 0.175) + vec3(0.010);
      vec3 rim = mix(disc, chrome, spoke);
      float nut = (1.0 - smoothstep(0.009, 0.013, length(vec2(r - 0.088, a5 * 0.628 * r)))) * still;
      rim = mix(rim, vec3(0.02), nut);
      rim = mix(rim, chrome, smoothstep(0.180, 0.188, r));
      rim = mix(chrome * 0.9, rim, smoothstep(0.050, 0.058, r));
      float tread = (1.0 - smoothstep(0.004, 0.010, abs(abs(ax - 0.830) - 0.045))) * smoothstep(0.315, 0.330, r);
      tire *= 1.0 - 0.6 * tread;
      {
        float flou = sat(uCarState.z / 7.0);
        vec3 lumR = SUN_E * ndl * vis + ambient(nW);
        float flanc = smoothstep(0.55, 0.85, abs(n.x));
        float tour = 6.2832 * max(r, 0.02);
        float sty = uShape.x + step(0.05, uShape.y) * step(uShape.x, 1.5) * step(0.5, uShape.x) * 2.0;
        vec3 rdir = vec3(0.0, q / max(r, 1e-3));
        if (sty > 0.5 && sty < 1.5) {
          float ao2 = (fract(ang * 10.0 / 6.2832) - 0.5) * tour / 10.0;
          float ouie = mix(bord(0.012 - length(vec2(r - 0.148, ao2 * 0.5))), 0.25, flou);
          rim = mix(mix(uPaint, vec3(0.03), 0.2) * lumR * 0.9 + env * 0.08 * F, vec3(0.004), ouie * 0.92);
          vec3 RE = reflect(rdW, normalize(uCarRot * normalize(n + rdir * (r / 0.105) * 0.9)));
          vec3 calotte = envCar(RE) * 0.85 + SUN_E * pow(max(dot(RE, uSunDir), 0.0), 200.0) * 12.0 * vis;
          rim = mix(rim, calotte, bord(0.105 - r));
          rim = mix(rim, vec3(0.008), trait(r - 0.109, 0.0035));
          rim = mix(rim, chrome, bord(r - 0.178));
        } else if (sty > 1.5 && sty < 2.5) {
          float ail = mix(raies(ang * 30.0 / 6.2832, 0.5, tour / 30.0), 0.5, flou);
          rim = chrome * mix(1.0, 0.35 + 0.65 * ail, bord(r - 0.070) * bord(0.186 - r));
          rim = mix(rim, uPaint * lumR * 0.9 + env * 0.08 * F, bord(0.052 - r));
          rim = mix(rim, vec3(0.008), max(trait(r - 0.066, 0.003), trait(r - 0.190, 0.003)));
        } else if (sty > 2.5) {
          float ka = ang * 26.0 / 6.2832;
          float fil = mix(max(raies(ka + r * 21.0, 0.24, tour / 26.0), raies(ka - r * 21.0, 0.24, tour / 26.0)), 0.40, flou);
          rim = mix(vec3(0.010) + env * 0.03, chrome, fil);
          vec3 RE = reflect(rdW, normalize(uCarRot * normalize(n + rdir * (r / 0.062) * 0.9)));
          rim = mix(rim, envCar(RE) * 0.85 + SUN_E * pow(max(dot(RE, uSunDir), 0.0), 200.0) * 12.0 * vis, bord(0.062 - r));
          rim = mix(rim, chrome, bord(r - 0.186));
        }
        float fl = flanc * smoothstep(0.214, 0.220, r);
        tire *= 1.0 + 0.40 * trait(r - 0.233, 0.004) * fl - 0.30 * trait(r - 0.299, 0.0025) * fl;
        tire *= 1.0 - 0.20 * raies(r / 0.0055, 0.5, 0.0055) * smoothstep(0.302, 0.306, r) * step(r, 0.326) * fl;
        if (sty > 0.5) tire = mix(tire, vec3(0.40, 0.39, 0.35) * lumR, trait(r - 0.266, sty > 2.5 ? 0.011 : 0.0045) * fl);
        float pave = mix(raies(ang * 44.0 / 6.2832 + step(ax, 0.830) * 0.5, 0.56, tour / 44.0), 0.56, flou);
        tire *= 1.0 - 0.45 * (1.0 - pave) * (1.0 - flanc) * smoothstep(0.310, 0.325, r);
      }
      col = mix(rim, tire, smoothstep(0.208, 0.216, r));
      col *= mix(0.35, 1.0, smoothstep(0.84, 0.95, ax)) * mix(0.62, 1.0, aoWheel);
    } else if (m < 3.5) {
      bool isCrownB = uShape.x > 0.5 && uShape.x < 1.5 && uShape.y > 0.06;
      vec3 lumC = SUN_E * ndl * vis + ambient(nW) * aoY;
      if (abs(p.z) > 2.25 && p.y < 0.56) {
        // 1990s bumpers: matte dark urethane for Santana/Hiace/Taxi, chrome-trimmed for Crown 133
        col = isCrownB
          ? (env * 0.72 * aoY * mix(0.30, 1.0, smoothstep(0.430, 0.475, p.y)) + SUN_E * sunSpec * vis)
          : (vec3(0.030, 0.032, 0.035) * lumC + env * 0.06 * F);
        bool pend = uDmgOn > 0.5 && (p.z < 0.0 ? uCrashC.x : uCrashC.w) > 0.0;
        if (abs(p.z) > 2.30 && !pend) {
          float jonc = trait(p.y - 0.455, 0.009) * step(0.70, abs(n.z)) * step(ax, 0.90);
          col = mix(col, vec3(0.014, 0.014, 0.015) * lumC + env * 0.02, jonc);
        }
      } else {
        col = env * 0.86 * aoY + SUN_E * sunSpec * vis;
      }
      if (p.y > 0.93 && ax > 0.90 && abs(p.z - 0.62) < 0.11 && n.z < -0.45) {
        float dMi = (length(vec2((ax - 1.000) / 0.043, (p.y - 1.005) / 0.037)) - 1.0) * 0.037;
        col = mix(col, env * 0.95 + SUN_E * sunSpec * vis, bord(-dMi));
        col = mix(col, vec3(0.010), trait(dMi, 0.0028));
      }
      if (uDmgOn > 0.5 && uParts.x > 0.5 && p.z > 1.15 && p.z < 2.00 && ax < 0.60 && p.y > 0.55 && p.y < 0.90) {
        float rf = length(vec2(p.x, p.z - 1.60));
        vec3 teinteM = fract(gCarId * 4.3) < 0.5 ? vec3(0.42, 0.085, 0.015) : vec3(0.020, 0.085, 0.24);
        vec3 cm;
        if (p.y > 0.793 && rf < 0.185) {
          if (n.y > 0.6) cm = env * 0.80 * (1.0 - 0.55 * max(trait(rf - 0.128, 0.004), trait(rf - 0.050, 0.003))) * (1.0 - 0.8 * bord(0.016 - rf)) + SUN_E * sunSpec * vis;
          else cm = vec3(0.50, 0.40, 0.24) * lumC * (0.50 + 0.50 * raies(atan(p.x, p.z - 1.60) * 64.0 / 6.2832, 0.5, 6.2832 * 0.165 / 64.0));
        } else if (abs(ax - 0.215) < 0.078 && p.y > 0.772) {
          cm = teinteM * lumC * (0.78 + 0.22 * raies(p.z / 0.045, 0.6, 0.045)) + env * 0.10 * F;
          cm = mix(cm, env * 0.6, bord(0.009 - length(vec2(ax - 0.215, mod(p.z - 1.54, 0.16) - 0.08))) * step(0.5, n.y));
        } else if (ax > 0.385) {
          if (p.x < 0.0) {
            cm = vec3(0.016, 0.016, 0.017) * lumC + env * 0.04 * F;
            if (n.y > 0.6) {
              cm = vec3(0.085, 0.085, 0.090) * lumC;
              cm = mix(cm, vec3(0.42, 0.34, 0.08) * lumC, bord(0.011 - length(vec2(ax - 0.47, mod(p.z - 1.50 + 0.02, 0.04) - 0.02))) * step(abs(p.z - 1.50), 0.118));
              cm = mix(cm, vec3(0.30, 0.30, 0.31) * lumC + env * 0.2, bord(0.013 - length(vec2(ax - 0.425, abs(p.z - 1.50) - 0.125))));
            }
          } else cm = mix(vec3(0.05, 0.16, 0.26), vec3(0.42, 0.44, 0.40), smoothstep(0.715, 0.725, p.y)) * lumC + env * 0.07 * F;
        } else cm = mix(vec3(0.095, 0.095, 0.100), teinteM * 0.75, step(p.y, 0.735)) * lumC * (0.70 + 0.30 * raies(p.z / 0.090, 0.6, 0.090)) + env * 0.04 * F;
        col = cm;
      }
    } else if (m > 6.5) {
      // Red Taxi illuminated roof TAXI box
      float frame = max(bord(abs(p.x) - 0.195), bord(p.y - (1.395 + uShape.y)));
      vec3 signCol = vec3(1.0, 0.60, 0.12) * (1.20 + 0.35 * (1.0 - step(0.35, fract(p.x * 16.0)) * step(abs(p.y - (1.365 + uShape.y)), 0.022)));
      vec3 lumS = SUN_E * ndl * vis + ambient(nW);
      col = mix(signCol + vec3(0.32, 0.16, 0.03) * lumS, vec3(0.03, 0.03, 0.032) * lumS, frame * 0.75) + env * 0.16 * F;
    } else if (m > 5.5) {
      vec2 pu = vec2(p.x, p.y - 0.345);
      col = mix(plaqueCouleur(pu, SUN_E * ndl * vis + ambient(nW) * aoY, env), env * 0.6, max(bord(abs(pu.x) - 0.152), bord(abs(pu.y) - 0.042)));
    } else if (m > 4.5) {
      // 1990s 3-zone rectangular tail lamps (red brake / amber turn / white reverse)
      bool isVanL = uShape.x > 1.5, isCrownL = uShape.x > 0.5 && uShape.x < 1.5 && uShape.y > 0.06;
      vec2 tOff = mix(vec2(0.60, 0.70), vec2(0.76, 0.62), step(1.5, uShape.x));
      vec2 tHalf = mix(vec2(0.220, 0.075), vec2(0.072, 0.165), step(1.5, uShape.x));
      float ux = (ax - tOff.x) / tHalf.x, uy = (p.y - tOff.y) / tHalf.y;
      vec3 lumT = ambient(nW) + SUN_E * (0.25 + ndl * vis);
      float rib = 0.75 + 0.25 * raies(p.y / 0.011, 0.5, 0.011);
      bool isAmb = isVanL ? (uy > 0.12 && uy < 0.58) : (ux > 0.42);
      bool isRev = isVanL ? (uy >= 0.58) : (ux < -0.34 && uy > 0.02);
      vec3 baseL = isAmb ? vec3(0.52, 0.18, 0.012) * lumT * 0.55 : (isRev ? vec3(0.62, 0.60, 0.55) * lumT * 0.52 : vec3(0.22, 0.012, 0.010) * lumT);
      if (!isAmb && !isRev) baseL += vec3(1.0, 0.045, 0.02) * (0.018 + 5.8 * uCarState.x) * (0.65 + 0.35 * (1.0 - abs(uy)));
      float sep = isVanL ? max(trait(uy - 0.12, 0.05), trait(uy - 0.58, 0.05)) : max(trait(ux - 0.42, 0.04), step(ux, -0.34) * trait(uy - 0.02, 0.06));
      col = mix(baseL * rib, vec3(0.015), sep * 0.85);
      float rimB = max(bord(abs(ux) - 0.90), bord(abs(uy) - 0.86));
      col = mix(col, isCrownL ? env * 0.72 : vec3(0.015), rimB * 0.9);
      vec3 envL = env / (1.0 + 0.3 * max(env.r, max(env.g, env.b)));
      col += envL * (0.04 + 0.32 * pow(1.0 - ndv, 4.0)) + SUN_E * sunSpec * vis * 0.6;
      if (uDmgOn > 0.5) {
        if (uCrashD.x > 0.0 && isAmb) col += vec3(1.0, 0.38, 0.02) * 7.0 * uCrashD.x;
        if (mod(floor(uCrashC.z / (p.x < 0.0 ? 1.0 : 2.0)), 2.0) > 0.5) col = vec3(0.020, 0.012, 0.012) * lumT * (0.5 + 0.8 * hash21(floor(p.xy * 60.0)));
      }
    } else {
      float core = length(vec2(ax - 0.50, p.y - 0.275));
      col = mix(vec3(0.004), env * 0.62, smoothstep(0.022, 0.028, core)) * (0.45 + 0.55 * aoY);
    }
  }
  // >>> DÉTAIL le dessous n'est sombre que tourné vers le sol et près de lui : une voiture sur le toit ou en plein vol montre le sien éclairé
  if (n.y < -0.6) col *= mix(0.12, 1.0, max(smoothstep(-0.55, 0.15, nW.y), smoothstep(0.35, 1.30, wp.y)));
  // <<< DÉTAIL

  vec4 cp = uViewProj * vec4(wp, 1.0);
  gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 1.0);
  o = enc(applyHaze(col, rdW, length(wp - uCam)), 1.0 - hero);
}
`;
