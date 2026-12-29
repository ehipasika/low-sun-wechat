// Shared road paint masks. U goes right, V points along the lane.
// 4 padded 32 x 64 cells in a single R8 texture. No image or Canvas API.
export const PAINT = {dash:2, period:6, line:.15, stop:.4, zebra:.45, crossing:4};
export const PAVING = {width:.8,depth:.6};
export const CURB_LENGTH = 2*PAVING.width;
export function roadAtlas(){
  const pixels=new Uint8Array(128*64);
  for(let v=0;v<64;v++)for(let u=0;u<32;u++){
    const i=v*128+u;
    for(const du of [.25,.75])for(const dv of [.25,.75]){
      const x=(u+du-16)/14,y=(v+dv-2)/60,a=Math.abs(x);
      if(y<0||y>1)continue;
      const stem=a<.156&&y<.68;
      const straight=stem||(y>.59+.09*(1-a)&&a<(1-y)*2.4);
      const left=(a<.156&&y<.59)||(x<=0&&x>-.55&&Math.abs(y-.55)<.04)||
        (x<-.42&&Math.abs(y-.55)<.29*(1+x));
      const d=Math.abs(y*2-1)+a;
      if(straight)pixels[i]+=63;
      if(d<1&&d>.79)pixels[i+32]+=63;
      if(left)pixels[i+64]+=63;
      if(straight||left)pixels[i+96]+=63;
    }
  }
  return pixels;
}

// Four weathered stones per repeat. The two padded rows carry directional
// bars and warning studs. All relief is sampled, never instanced geometry.
export function tactileAtlas(){
  const width=512,height=256,n=width*height;
  const color=new Uint8ClampedArray(n*4),normal=new Uint8ClampedArray(n*4);
  const roughness=new Uint8ClampedArray(n*4),heightField=new Float32Array(n);
  const sat=t=>Math.min(1,Math.max(0,t));
  const smooth=t=>{t=sat(t);return t*t*(3-2*t)};
  const mix=(a,b,t)=>a+(b-a)*t;
  let seed=7231;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const noise=Float32Array.from({length:4096},random);
  function patch(x,y,size){
    const i=Math.floor(x/size),j=Math.floor(y/size);
    const u=smooth(x/size-i),v=smooth(y/size-j);
    const row=k=>mix(noise[(i+79*k)&4095],noise[(i+1+79*k)&4095],u);
    return mix(row(j),row(j+1),v);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x%128+.5)/128,v=sat((y%128-8+.5)/112),pixel=y*width+x,i=pixel*4;
    const border=Math.min(u,1-u,v,1-v);
    const dust=patch(x,y,31),grit=patch(x,y,5),grain=random()-.5;
    const wear=sat(.45*dust+.22*grit+.22*patch(x,y,13)+.13*[.9,.2,.7,.1][x>>7]);
    const chip=smooth((grit+.13*grain-.74)*5);
    const edge=border-.025*chip;
    const joint=1-smooth((edge-.003)/.014);
    const dx=(u*4%1-.5)/4,dv=(v*4%1-.5)/4;
    const sdf=(y<128?Math.hypot(Math.max(0,Math.abs(u-.5)-.365),dv):Math.hypot(dx,dv))-.068;
    const relief=smooth((.012-sdf-.013*chip)/.038);
    const pit=grain<-.475?1:0;
    heightField[pixel]=relief*(.022-.009*wear)-.01*joint-.004*pit+.0019*grain;
    // Worn aggregate shows through the ochre on the ridges. Dirt settles
    // around the feet of the ribs and in chipped mortar joints.
    const fade=sat(.12+.65*wear+.19*relief+.18*chip);
    const shade=grain*19+(grit-.5)*13+(dust-.5)*20-49*joint-24*pit
      -22*Math.exp(-Math.abs(sdf-.009)*66)+relief*8-chip*11;
    color[i]=mix(181,155,fade)+shade;
    color[i+1]=mix(152,148,fade)+shade;
    color[i+2]=mix(94,135,fade)+shade;
    color[i+3]=255;
    roughness[i]=roughness[i+3]=255;
    roughness[i+1]=224+grain*17-43*relief*wear+13*joint;
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=y*width+x,i=4*p;
    const du=(heightField[x?p-1:p+width-1]-heightField[x+1<width?p+1:p-width+1])*64;
    const dv=(heightField[y?p-width:p]-heightField[y+1<height?p+width:p])*56;
    const scale=127/Math.hypot(du,dv,1);
    normal[i]=128+du*scale;normal[i+1]=128+dv*scale;normal[i+2]=128+scale;normal[i+3]=255;
  }
  return {width,height,color:new Uint8Array(color.buffer),normal:new Uint8Array(normal.buffer),
    roughness:new Uint8Array(roughness.buffer)};
}

// R = sRGB value, GB = tangent normal XY, A = roughness. One sample per
// surface on mobile. Height is only needed while generating the normal.
export function roadsideTile(iron){
  const out=new Uint8Array(128*64*4),h=new Float32Array(128*64);
  let seed=381;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const clamp=x=>Math.max(0,Math.min(1,x));
  for(let i=0;i<h.length;i++){
    const x=i%128,y=i>>7,u=Math.min(x,127-x),v=Math.min(y,63-y);
    const grain=(rand()+rand()-1),pit=rand()<.065?rand():0;
    let shade,rough,z;
    if(iron){
      // Recessed frame, two rows of radiused openings and four fasteners.
      const r=Math.min(u,v),bolt=Math.hypot(u-6,v-6);
      const slot=Math.hypot(Math.max(0,Math.abs((u+2)%12-6)-1.1),Math.max(0,Math.abs(v-18.5)-7.5))-2.6;
      const cut=u>=10?clamp(.65-slot):0;
      const gap=r===3||r===0,lip=r===2||r===5||Math.abs(slot-.7)<.55;
      z=gap?-1.3:lip?.32:0;
      shade=gap?35:lip?167:124+grain*22-pit*30;
      if(bolt<2.4){z=bolt<1?-.3:.6;shade=bolt<1?49:146}
      z-=cut*2.8;shade+=(18-shade)*cut;
      rough=gap||cut>.5?246:lip?92:158+grain*31;
    }else{
      // One full stone per repeat. The two outer texels straddle its joint.
      const joint=u,wear=clamp((10-v)/10);
      const chip=joint<2?pit:0;
      z=grain*.09-pit*.25-(joint===0?.68:0)-chip;
      shade=169+grain*28-pit*46-wear*46-(joint===0?49:joint===1?-9:0)-chip*39;
      rough=201+grain*19+wear*20;
    }
    h[i]=z;
    out[i*4]=Math.round(255*clamp(shade/255));
    out[i*4+3]=Math.round(rough);
  }
  for(let i=0;i<h.length;i++){
    const x=i%128;
    const a=(h[i+(x?-1:127)]-h[i+(x<127?1:-127)])*.5;
    const b=(h[i<128?i:i-128]-h[i>=8064?i:i+128])*.5;
    const k=127/Math.sqrt(1+a*a+b*b);
    out[i*4+1]=Math.round(128+a*k);out[i*4+2]=Math.round(128+b*k);
  }
  return out;
}

// Shared linear-space road finish. s follows the road, d is lateral, in metres.
export const ASPHALT = `
float lineAA(float x, float hw, float fw){ return 1.0 - smoothstep(hw - fw, hw + fw, abs(x)); }
float rectAA(vec2 p, vec2 h, vec2 fw){ vec2 a = 1.0 - smoothstep(h - fw, h + fw, abs(p)); return a.x * a.y; }
void asphaltSurface(float s,float d,float stretch,float fwd,float fws,
                    out vec3 alb,out float gloss,out float grain,out float grain2){
  float patches = fbm(vec2(d * 0.22, s * 0.05));
  grain = vnoise(vec2(d * 11.0, s * 11.0 / stretch));
  grain2 = vnoise(vec2(d * 37.0 + 5.0, s * 37.0 / stretch));
  alb = vec3(0.052, 0.049, 0.046) * (0.78 + 0.44 * patches) * (0.86 + 0.28 * grain);
  float lane = abs(d);
  // Dry aggregate varies with the paving, independent of lane width and
  // local road origins. A periodic polish mask produces ribbons at low sun.
  gloss = 0.50 + 0.12 * (patches - 0.5) - 0.22 * (grain2 - 0.5);
  float seam = 1.0 - smoothstep(0.010, 0.028 + fwd, abs(vnoise(vec2(d * 0.33 + 3.0, s * 0.11)) - 0.5));
  alb *= 1.0 - 0.45 * seam;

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
}
`;

// Stable pigment loss in metre space. Fade chips below pixel size so distant
// dashed lines remain legible in motion. Reuse the game's existing noise.
export const PAINT_WEAR = `
float paintWear(vec2 sd,float footprint){
  footprint=max(footprint,.0001);
  // Explicit mip levels also work under the conditional paint mask.
  float mottling = textureLod(uNoise,(sd*vec2(.9,3.)+.5)/256.,max(0.,log2(footprint*3.))).r;
  float wear = .61 + .33*smoothstep(.19,.74,mottling);
  float closeUp = 1.-smoothstep(.025,.14,footprint);
  if(closeUp>0.){
    float streak = textureLod(uNoise,(sd*vec2(2.4,19.)+13.5)/256.,0.).r;
    float grit = textureLod(uNoise,(sd*vec2(38.,47.)+7.5)/256.,max(0.,log2(footprint*38.))).r;
    float chip = 1.-smoothstep(.19,.34,grit*.62+streak*.23+mottling*.15);
    wear *= mix(1.,(.9+.2*streak)*(1.-.86*chip),closeUp);
  }
  return min(.98,wear);
}
`;
