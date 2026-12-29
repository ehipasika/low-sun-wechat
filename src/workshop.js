// The garage has its own local space. +Z looks into the shop, Y=0 is the concrete.
import { Program, makeTarget, freeTarget, perspective, viewFromBasis, mul4 } from './glx.js';
import { FS_VS } from './sh_post.js';
import { CARMESH_VS } from './sh_carmesh.js';
import { ROOM_FS, DECK_FS, COACH_DECK_FS, SHOW_CAR_FS, PRESENT_FS } from './sh_workshop.js';
import { COACH_FS, COACH_COPY_FS } from './sh_workshop_coach.js';
import { coachFootprints } from './coach_kits.js';

const FRONT = -2.44, DIST = 9.6, RADIUS = 2.69, DECK = 0.14;
const parked = { wheel: 0, steer: 0 };
const CAR_X = .18; // Compensate for perspective on the front three-quarter view.
const KEY_DIR = [.565, .76, .321];
// Part centre (Y,Z), field width and best inspection angle.
const VIEWS = {
  leftGuard:[.475,0,4.38,-Math.PI/2,-.925],
  rightGuard:[.475,0,4.38,Math.PI/2,.925],
  frontRim:[.426,1.4,1.86,-1.77,-.92],
  rearRim:[.426,-1.42,1.86,-1.35,-.92],
  armor:[.54,2.4,3.08,-2.84], engine:[1.142,1.61,1.98,-2.65],
  tank:[1.28,-2.045,2.49,-.47], insurance:[1.63,-.83,1.96,-.53],
};
// Rotated grid, in pixels. Only a stationary coach receives extra samples.
const OFFSETS = [[-.375,-.125],[.375,.125],[.125,-.375],[-.125,.375]];

function signTexture(gl) {
  // Paint the characters on the wall in world coordinates, including in WeChat.
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, 512, 128);
  c.font = 'bold 108px "STXingkai","KaiTi","Microsoft YaHei",sans-serif';
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  [...'东豪修车'].forEach((a,i) => c.fillText(a, 67 + i * 126, 65));
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return tex;
}

export class Workshop {
  constructor(gl) {
    this.gl = gl;
    this.active = false;
    this.flash = 0;
    this.rotation = new Float32Array(9);
  }

  open(layout) {
    this.active = true;
    this.layout = layout;
    this.faceFront();
  }

  faceFront() { this.yaw = this.target = FRONT; this.detail = null; }
  inspect(part, closeUp) {
    this.detail = closeUp && VIEWS[part] ? part : null;
    if (VIEWS[part]) this.target = VIEWS[part][3];
    this.lastYaw = null;
  }
  drag(dx) { this.target -= dx * 0.012; }

  release() {
    freeTarget(this.gl, this.room);
    freeTarget(this.gl, this.stage);
    freeTarget(this.gl, this.accum);
    this.accum = null;
    this.samples = 0;
    this.noAccum = false;
    this.room = this.stage = this.lastMesh = this.lastConfig = null;
  }

  close() {
    this.release();
    this.active = false;
    this.flash = 0;
  }

  setup(width, height, noise, vao) {
    const gl = this.gl;
    if (!this.roomShader) {
      this.roomShader = new Program(gl, FS_VS, ROOM_FS, 'workshop-sdf');
      this.deckShader = new Program(gl, FS_VS, DECK_FS, 'turntable');
      this.carShader = new Program(gl, CARMESH_VS, SHOW_CAR_FS, 'showroom-paint');
      this.present = new Program(gl, FS_VS, PRESENT_FS, 'workshop-resolve');
      this.sign = signTexture(gl);
    }
    this.release();
    const fmt = {internal:gl.RGBA8, format:gl.RGBA, type:gl.UNSIGNED_BYTE};
    this.room = makeTarget(gl, width, height, fmt);
    this.stage = makeTarget(gl, width, height, fmt, true);
    if (!this.room.ok || !this.stage.ok) throw Error('展厅渲染目标创建失败');
    // Off-axis perspective keeps vertical lines straight. Frame the lip of the
    // deck and keep the shop sign below the header on short screens.
    const {bottom, deck, header, screenWidth} = this.layout;
    const span = Math.max(.37, (deck - header) / screenWidth - .074);
    const far = DIST / (DIST + 5.6), near = DIST / (DIST - RADIUS);
    const eye = Math.min(1.87, Math.max(1.38, (span * 6.07 - 3.22 * far) / (near - far)));
    const w = Math.max(6.07, (eye * (near - far) + 3.22 * far) / span);
    const h = w * height / width;
    const horizon = (bottom - deck) / bottom + eye * near / h;
    this.eye = [0, eye, -DIST];
    this.lens = [w, h, horizon, DIST];
    const view = new Float32Array(16), proj = new Float32Array(16);
    perspective(proj, 2 * Math.atan(h / (2 * DIST)), width / height, .4, 40);
    proj[9] = 1 - 2 * horizon;
    viewFromBasis(view, [1,0,0], [0,1,0], [0,0,1], this.eye);
    this.vp = new Float32Array(16);
    mul4(this.vp, proj, view);
    // Tighten depth precision for the thin trim, painted lettering and
    // overlapping panels. This matrix is only used for the parked 095.
    perspective(proj, 2 * Math.atan(h / (2 * DIST)), width / height, DIST-3, DIST+3);
    proj[9] = 1 - 2 * horizon;
    this.coachVP = new Float32Array(16);
    this.shiftedVP = new Float32Array(16);
    mul4(this.coachVP, proj, view);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.room.fb);
    gl.viewport(0, 0, width, height);
    gl.bindVertexArray(vao);
    this.roomShader.use().set('uLens', this.lens).set('uCam', this.eye).set('uNoise',0).set('uSign',1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.sign);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  prepareCoach(w, h) {
    const gl = this.gl;
    if (!this.coachPaint) {
      this.coachPaint = new Program(gl, CARMESH_VS, COACH_FS, '095-paint');
      this.coachDeck = new Program(gl, FS_VS, COACH_DECK_FS, '095-deck');
      this.copy = new Program(gl, FS_VS, COACH_COPY_FS, '095-resolve');
    }
    if (!this.accum && !this.noAccum) {
      this.accum = makeTarget(gl,w,h,{internal:gl.RGBA8,format:gl.RGBA,type:gl.UNSIGNED_BYTE});
      if (!this.accum.ok) {
        freeTarget(gl,this.accum);
        this.accum = null;
        this.noAccum = true;
      }
    }
  }

  framePart(s,c) {
    if (!this.detail) return [0,0,1];
    const [y,z,width,,x=0]=VIEWS[this.detail], [w,h,horizon]=this.lens;
    // Leave room for both the upper lip and the tyre above the view buttons.
    const {screenWidth,header,deck}=this.layout;
    const isArch=this.detail==='frontRim'||this.detail==='rearRim';
    const field=isArch?Math.max(width,1.16*screenWidth/Math.max(1,deck-header)):width;
    const k=DIST/(DIST+c*z-s*x), span=Math.min(1,field/w);
    const mid=1-(this.layout.header+this.layout.deck)*.5/this.layout.bottom;
    const clamp=t=>Math.max(0,Math.min(1-span,t));
    return [clamp(.5+(CAR_X+c*x+s*z)*k/w-span*.5),clamp(horizon+(DECK+y-this.eye[1])*k/h-span*mid),span];
  }

  coachMatrix(refine, w, h, crop) {
    if (!refine && !this.detail) return this.coachVP;
    const m = this.shiftedVP, offset = refine ? OFFSETS[this.samples] : [0,0];
    // Reproject the actual mesh at full buffer resolution, including on close-up.
    m.set(this.coachVP);
    for (let i=0; i<16; i+=4) {
      m[i] = (m[i]+m[i+3]*(1-crop[2]-2*crop[0]))/crop[2];
      m[i+1] = (m[i+1]+m[i+3]*(1-crop[2]-2*crop[1]))/crop[2];
      m[i] += m[i+3] * 2 * offset[0] / w;
      m[i+1] += m[i+3] * 2 * offset[1] / h;
    }
    return m;
  }

  accumulate(vao) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.accum.fb);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.stage.tex);
    // Sample zero overwrites every pixel. No colour survives a drag,
    // GLB load, configuration change or upgrade flash.
    if (this.samples) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    }
    this.copy.use().set('uTex',0).set('uWeight',1/(this.samples+1));
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disable(gl.BLEND);
    this.samples++;
  }

  render(dt, canvas, mesh, cfg, noise, vao) {
    const gl = this.gl, layout = this.layout;
    const visible = Math.round(canvas.height * layout.bottom / layout.screenHeight);
    const w = Math.min(800, Math.max(canvas.width, Math.round(layout.screenWidth * 1.65)));
    const h = Math.round(visible * w / canvas.width);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (!this.stage || this.stage.w !== w || this.stage.h !== h) this.setup(w, h, noise, vao);
    this.yaw += (this.target - this.yaw) * (1 - Math.exp(-dt * 17));
    if (Math.abs(this.target - this.yaw) < .0004) this.yaw = this.target;
    const coach = cfg.vehicleId === 'santana_coach' && mesh.ready;
    if (coach) this.prepareCoach(w,h);
    // Both the procedural preview and a later GLB replace the VAO.
    const changed = this.lastYaw !== this.yaw || this.lastMesh !== mesh.va || this.lastConfig !== cfg || this.flash > 0;
    if (changed) this.samples = 0;
    const refine = coach && this.accum && this.yaw === this.target && !this.flash;
    if (changed || (refine && this.samples < OFFSETS.length)) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const crop = coach ? this.framePart(s,c) : null;
      this.rotation.set([c,0,-s, 0,1,0, s,0,c]);
      if (coach) {
        if (changed && mesh.shOk) mesh.renderShadow(parked, KEY_DIR, this.rotation, pr=>pr.set('uDmgOn',0), null);
        gl.disable(gl.DEPTH_TEST);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D,mesh.shTex);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.stage.fb);
      gl.viewport(0, 0, w, h);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(vao);
      const deck = (coach ? this.coachDeck : this.deckShader).use();
      if (coach) deck.set('uCrop',crop).set('uKeyDepth',4).set('uKeyVP',mesh.shMat).set('uKeyOn',mesh.shOk?1:0);
      deck.set('uRoom',0).set('uCam',this.eye).set('uLens',this.lens)
        .set('uDeck', RADIUS, DECK).set('uCenter',CAR_X).set('uCarRot', this.rotation).set('uFlash',this.flash);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.room.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (mesh.ready) {
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
        const pr = (coach ? this.coachPaint : this.carShader).use();
        if (coach) pr.set('uKeyDepth',4).set('uKeyVP',mesh.shMat).set('uKeyOn',mesh.shOk?1:0)
          .set('uKeyDir',KEY_DIR).set('uKits',coachFootprints(cfg.attachments?.coachLevels));
        pr.set('uViewProj',coach ? this.coachMatrix(refine,w,h,crop) : this.vp).set('uCarRot',this.rotation)
          .set('uCarPos',CAR_X,DECK,0).set('uCam',this.eye).set('uPaint',cfg.paint)
          .set('uDecal',0).set('uMarked',cfg.vehicleId === 'santana_coach' || cfg.vehicleId === 'crown_taxi' ? 1 : 0);
        gl.bindTexture(gl.TEXTURE_2D, mesh.decalTex || this.sign);
        mesh.drawOpaque(parked, null, pr);
        gl.depthMask(false); gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        mesh.drawGlass(null, pr);
        gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
      }
      if (refine) this.accumulate(vao);
      this.lastYaw = this.flash > 0 ? null : this.yaw;
      this.flash = Math.max(0, this.flash - dt * 2);
      this.lastMesh = mesh.va; this.lastConfig = cfg;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0, canvas.height - visible, canvas.width, visible);
    gl.clearColor(.035,.05,.09,1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(vao);
    this.present.use().set('uTex',0).set('uTexel',1/w,1/h).set('uDetail',coach ? .72 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,refine ? this.accum.tex : this.stage.tex);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindVertexArray(null);
  }
}
