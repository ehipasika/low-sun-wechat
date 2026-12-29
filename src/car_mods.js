// Procedural 3D Garage Modification Attachments & Multi-Vehicle Builder for WeChat Mini Game
// The 095 and the legacy fleet share the same interleaved CarMesh layout and VAO.

import { MAT_ID, UV_BLANK, buildJetta95 } from './jetta95.js';
import { buildSantana } from './santana.js';
import { buildCoachKits } from './coach_kits.js';

function makeModBuilder() {
  const verts = [];
  const idx = [];

  const pushV = (x, y, z, nx, ny, nz, mat, ao = 0.9) => {
    const i = verts.length / 10;
    verts.push(x, y, z, nx, ny, nz, mat, ao, UV_BLANK[0], UV_BLANK[1]);
    return i;
  };

  // Axis-aligned or sloped box centered at (cx, cy, cz) with half-extents (hx, hy, hz)
  const addBox = (cx, cy, cz, hx, hy, hz, mat, ao = 0.88) => {
    const faces = [
      { n: [1, 0, 0], pts: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
      { n: [-1, 0, 0], pts: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
      { n: [0, 1, 0], pts: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
      { n: [0, -1, 0], pts: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
      { n: [0, 0, 1], pts: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
      { n: [0, 0, -1], pts: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
    ];
    for (const f of faces) {
      const [nx, ny, nz] = f.n;
      const base = verts.length / 10;
      for (const p of f.pts) {
        pushV(cx + p[0] * hx, cy + p[1] * hy, cz + p[2] * hz, nx, ny, nz, mat, ao);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  // Low-poly cylinder along Y axis (e.g., LPG gas tank) or X/Z axis
  const addCylinderY = (cx, cy, cz, r, hh, segs, mat, ao = 0.9) => {
    const ringBot = [];
    const ringTop = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      ringBot.push(pushV(cx + ca * r, cy - hh, cz + sa * r, ca, 0, sa, mat, ao * 0.9));
      ringTop.push(pushV(cx + ca * r, cy + hh, cz + sa * r, ca, 0, sa, mat, ao));
    }
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      idx.push(ringBot[i], ringBot[ni], ringTop[ni], ringBot[i], ringTop[ni], ringTop[i]);
    }
    const topC = pushV(cx, cy + hh, cz, 0, 1, 0, mat, ao);
    const botC = pushV(cx, cy - hh, cz, 0, -1, 0, mat, ao * 0.75);
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      const a0 = (i / segs) * Math.PI * 2, a1 = (ni / segs) * Math.PI * 2;
      const t0 = pushV(cx + Math.cos(a0) * r, cy + hh, cz + Math.sin(a0) * r, 0, 1, 0, mat, ao);
      const t1 = pushV(cx + Math.cos(a1) * r, cy + hh, cz + Math.sin(a1) * r, 0, 1, 0, mat, ao);
      idx.push(topC, t1, t0);
      const b0 = pushV(cx + Math.cos(a0) * r, cy - hh, cz + Math.sin(a0) * r, 0, -1, 0, mat, ao * 0.75);
      const b1 = pushV(cx + Math.cos(a1) * r, cy - hh, cz + Math.sin(a1) * r, 0, -1, 0, mat, ao * 0.75);
      idx.push(botC, b0, b1);
    }
  };

  return { verts, idx, addBox, addCylinderY };
}

export function buildModAttachments(attachments = null, procedural = false) {
  if (attachments?.coachLevels) {
    const kit = buildCoachKits(attachments.coachLevels, procedural);
    if (!attachments.cosmeticId) return kit;
    const skin = buildModAttachments({ cosmeticId: attachments.cosmeticId });
    const verts = new Float32Array(kit.verts.length + skin.verts.length);
    verts.set(kit.verts);
    verts.set(skin.verts,kit.verts.length);
    for (const i of skin.idx) kit.idx.push(kit.verts.length / 10 + i);
    return { verts, idx:kit.idx, rims:kit.rims };
  }
  const b = makeModBuilder();
  if (!attachments) return { verts: new Float32Array(0), idx: [] };

  const bullbarTier = attachments.bullbarTier || 0;
  const engineTier = attachments.engineTier || 0;
  const tankTier = attachments.tankTier || 0;
  const cosmeticId = attachments.cosmeticId || null;

  // 1. Armor: Welded front bullbar & side steel rails (Lv.3 / Lv.6 / Lv.9)
  if (bullbarTier >= 1) {
    // Tier 1: twin steel push-bars + crossbeams in front of front bumper
    b.addBox(0, 0.44, 2.48, 0.88, 0.042, 0.042, MAT_ID.wheel_metal, 0.92);
    b.addBox(0, 0.62, 2.46, 0.74, 0.035, 0.035, MAT_ID.wheel_metal, 0.92);
    b.addBox(-0.46, 0.52, 2.45, 0.042, 0.17, 0.055, MAT_ID.black, 0.82);
    b.addBox(0.46, 0.52, 2.45, 0.042, 0.17, 0.055, MAT_ID.black, 0.82);
  }
  if (bullbarTier >= 2) {
    // Tier 2: thicker I-beam ramming plow + headlight protection bars
    b.addBox(0, 0.35, 2.52, 0.94, 0.06, 0.06, MAT_ID.wheel_metal, 0.90);
    b.addBox(-0.78, 0.56, 2.47, 0.14, 0.13, 0.024, MAT_ID.chrome, 0.92);
    b.addBox(0.78, 0.56, 2.47, 0.14, 0.13, 0.024, MAT_ID.chrome, 0.92);
    b.addBox(0, 0.74, 2.45, 0.58, 0.028, 0.028, MAT_ID.chrome, 0.94);
  }
  if (bullbarTier >= 3) {
    // Tier 3: heavy bulldozer wedge + welded side skirt steel beams
    b.addBox(0, 0.27, 2.57, 0.97, 0.048, 0.07, MAT_ID.chrome, 0.94);
    b.addBox(-0.96, 0.32, 0.0, 0.045, 0.055, 1.82, MAT_ID.wheel_metal, 0.85);
    b.addBox(0.96, 0.32, 0.0, 0.045, 0.055, 1.82, MAT_ID.wheel_metal, 0.85);
  }

  // 2. Engine: Hood intake scoop, exposed blower & dual exhausts (Lv.3 / Lv.6 / Lv.9)
  if (engineTier >= 1) {
    // Hood intake scoop + dual rear chrome tailpipes
    b.addBox(0, 0.91, 1.56, 0.24, 0.036, 0.28, MAT_ID.black, 0.84);
    b.addBox(-0.46, 0.24, -2.42, 0.042, 0.042, 0.12, MAT_ID.chrome, 0.95);
    b.addBox(-0.34, 0.24, -2.42, 0.042, 0.042, 0.12, MAT_ID.chrome, 0.95);
  }
  if (engineTier >= 2) {
    // Exposed chrome twin-carb / supercharger block through hood
    b.addBox(0, 0.98, 1.58, 0.20, 0.072, 0.22, MAT_ID.chrome, 0.96);
    b.addBox(0, 1.00, 1.81, 0.17, 0.045, 0.025, MAT_ID.lens_red, 0.95);
  }
  if (engineTier >= 3) {
    // Quad exhaust
    b.addBox(0.46, 0.24, -2.42, 0.042, 0.042, 0.12, MAT_ID.chrome, 0.95);
    b.addBox(0.34, 0.24, -2.42, 0.042, 0.042, 0.12, MAT_ID.chrome, 0.95);
  }

  // 3. Auxiliary Fuel Tank: 90s red LPG gas cylinders strapped on rear deck (Lv.3 / Lv.6 / Lv.9)
  if (tankTier >= 1) {
    b.addBox(0, 0.56, -2.44, 0.52, 0.03, 0.14, MAT_ID.black, 0.82);
    b.addCylinderY(tankTier >= 2 ? -0.22 : 0.0, 0.76, -2.44, 0.14, 0.20, 10, MAT_ID.lens_red, 0.92);
    b.addCylinderY(tankTier >= 2 ? -0.22 : 0.0, 0.99, -2.44, 0.05, 0.04, 8, MAT_ID.chrome, 0.95);
  }
  if (tankTier >= 2) {
    b.addCylinderY(0.22, 0.76, -2.44, 0.14, 0.20, 10, MAT_ID.lens_red, 0.92);
    b.addCylinderY(0.22, 0.99, -2.44, 0.05, 0.04, 8, MAT_ID.chrome, 0.95);
    b.addBox(0, 0.92, -2.35, 0.26, 0.022, 0.04, MAT_ID.chrome, 0.92);
  }
  if (tankTier >= 3) {
    // Reinforced steel tank cage + glowing amber pressure beacon
    b.addBox(-0.42, 0.78, -2.44, 0.025, 0.22, 0.16, MAT_ID.wheel_metal, 0.88);
    b.addBox(0.42, 0.78, -2.44, 0.025, 0.22, 0.16, MAT_ID.wheel_metal, 0.88);
    b.addBox(0, 1.03, -2.44, 0.10, 0.045, 0.06, MAT_ID.lens_amber, 0.98);
  }

  // 4. Roof cosmetics
  if (cosmeticId === 'skin_neon_sign') {
    // 90s Guangzhou neon roof lightbox
    b.addBox(0, 1.33, 0.08, 0.42, 0.024, 0.16, MAT_ID.black, 0.82);
    b.addBox(0, 1.44, 0.08, 0.40, 0.095, 0.09, MAT_ID.lens_amber, 0.98);
    b.addBox(0, 1.54, 0.08, 0.42, 0.022, 0.10, MAT_ID.lens_red, 0.96);
  } else if (cosmeticId === 'skin_speaker_horn') {
    // Roof rack + twin street-stall megaphone horns
    b.addBox(0, 1.33, 0.04, 0.56, 0.022, 0.24, MAT_ID.black, 0.82);
    b.addBox(-0.24, 1.43, 0.06, 0.08, 0.08, 0.16, MAT_ID.wheel_metal, 0.92);
    b.addBox(-0.24, 1.44, 0.22, 0.13, 0.12, 0.05, MAT_ID.chrome, 0.96);
    b.addBox(0.24, 1.43, 0.06, 0.08, 0.08, 0.16, MAT_ID.wheel_metal, 0.92);
    b.addBox(0.24, 1.44, 0.22, 0.13, 0.12, 0.05, MAT_ID.chrome, 0.96);
  }

  return {
    verts: new Float32Array(b.verts),
    idx: b.idx,
  };
}

// The original tyres are material 3 in both sources. Replace the metal
// centre in each wheel draw range, never attach a rigid disc to the body.
export function fitCoachRims(vertices, wheels, rims) {
  const offset=(vertices.length-rims.verts.length)/10;
  vertices.set(rims.verts,offset*10);
  return wheels.map(w=>{
    const idx=[];
    for(let i=0;i<w.idx.length;i+=3){
      if(vertices[w.idx[i]*10+6]%32===3)idx.push(w.idx[i],w.idx[i+1],w.idx[i+2]);
    }
    for(const v of (w.piv[0]<0?rims.left:rims.right))idx.push(offset+v);
    return {...w,idx};
  });
}

export function mergeAttachmentsIntoProcedural(baseData, attachments) {
  const mod = buildModAttachments(attachments, true);
  if (!mod.idx.length) return baseData;
  const baseV = baseData.verts;
  const baseCount = baseV.length / 10;
  const mergedV = new Float32Array(baseV.length + mod.verts.length + (mod.rims?.verts.length||0));
  mergedV.set(baseV, 0);
  mergedV.set(mod.verts, baseV.length);

  const opaque = baseData.opaque.slice();
  for (const i of mod.idx) {
    const g = mod.verts[i * 10 + 6] >> 5;
    if (opaque[g] === baseData.opaque[g]) opaque[g] = Array.from(opaque[g]);
    opaque[g].push(baseCount + i);
  }

  return {
    verts: mergedV,
    opaque,
    verre: baseData.verre,
    wheels: mod.rims ? fitCoachRims(mergedV,baseData.wheels,mod.rims) : baseData.wheels,
    decalCanvas: baseData.decalCanvas,
  };
}

export function buildVehicleProceduralMesh(cfg, showroom = false) {
  // Unmarked showroom variants need neither a school sign nor a 1024² decal atlas.
  const roofSign = !showroom || cfg?.vehicleId === 'santana_coach' || cfg?.vehicleId === 'crown_taxi';
  const build = cfg?.meshKind === 'jetta95' ? buildJetta95 : buildSantana;
  return mergeAttachmentsIntoProcedural(build(roofSign, cfg?.decal), cfg?.attachments);
}
