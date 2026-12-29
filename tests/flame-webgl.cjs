// Run with the same PW_LIB and CHROME_EXE as crash-replay-webgl.cjs.
// Check flame pixels before bloom or the background can hide a cut sprite.
const { chromium } = require(process.env.PW_LIB || 'playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']
  });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:'<canvas width="200" height="200"></canvas>'});
      if (!/^\/(glx|sh_fx|sh_common)\.js$/.test(url.pathname)) return route.abort();
      return route.fulfill({path:path.resolve(__dirname, '../src', url.pathname.slice(1))});
    });
    await page.goto('http://localhost/');
    const result = await page.evaluate(async () => {
      const { Program, makeTexture } = await import('./glx.js');
      const { FX_VS, FX_FS } = await import('./sh_fx.js');
      const gl = document.querySelector('canvas').getContext('webgl2', {antialias:false, premultipliedAlpha:false});
      const fx = new Program(gl, FX_VS, FX_FS, 'fire');
      const shape = new Program(gl, FX_VS, `#version 300 es
        precision highp float;
        out vec4 o;
        void main() { o = vec4(1.0); }`, 'fire footprint');
      for (const p of [shape, fx]) {
        p.use().set('uViewProj', new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]));
        p.set('uCam', 0, 0, 4).set('uNoise', 0).set('uDepth', 1);
      }
      let seed = 12345;
      const data = Uint8Array.from({length:256*256*4}, () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 24);
      const fmt = {internal:gl.RGBA8, format:gl.RGBA, type:gl.UNSIGNED_BYTE};
      makeTexture(gl, 256, 256, {...fmt, wrap:gl.REPEAT, data, mips:true});
      gl.activeTexture(gl.TEXTURE1);
      makeTexture(gl, 1, 1, {...fmt, data:new Uint8Array(4)}); // occluder in front
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, 1,1, -1,1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      // Orthographic projection: the emitter is at pixel (100,75), half-width 50, length 100.
      gl.vertexAttrib4f(1, 0, -0.25, 0, 0.5);
      gl.vertexAttrib4f(3, 0, 1, 0, 4);
      const pixels = new Uint8Array(200*200*4);
      function draw(id, type, age, soft, program = fx) {
        program.use().set('uSoft', 1/200, 1/200, soft);
        gl.vertexAttrib4f(4, id, age, type, 1.24);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
        gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      }
      let peakEdge = 0, below = 0, lit = 0, stray = 0;
      const footprint = [];
      for (const ldr of [0,1]) for (const type of [0,1]) {
        // Measure the rasterized edges, including the two sloping sides.
        draw(0, type, 0.35, 0, shape);
        const mask = pixels.slice();
        if (!ldr) footprint.push(mask.reduce((n, value) => n + (value > 0), 0) / 4);
        fx.use().set('uLdr', ldr);
        for (const id of [0.03,0.16,0.41,0.63,0.9]) {
          draw(id, type, 0.35, 0);
          for (let i = 0; i < pixels.length; i += 4) {
            const y = Math.floor(i/800), r = pixels[i], a = pixels[i+3];
            if (!mask[i-4] || !mask[i+4] || !mask[i-800] || !mask[i+800]) peakEdge = Math.max(peakEdge, r, a);
            if (a > 32) { lit++; if (y < 75) below++; }
            if (!a && r) stray++;
          }
        }
        for (const [age,soft] of [[0,0],[1,0],[0.35,1]]) {
          draw(0.4, type, age, soft);
          if (pixels.some(Boolean)) throw Error('Visible at zero life or behind a surface');
        }
      }
      return {lit, below, peakEdge, stray, footprint, gl:gl.getError()};
    });
    console.log(result);
    assert.equal(result.gl, 0);
    assert.ok(result.footprint.every(n => n < 9000), 'too much overdraw for a 100x100 flame');
    assert.ok(result.lit > 0 && result.below > result.lit * 0.03, 'missing rounded foot below emitter');
    assert.equal(result.peakEdge, 0, 'visible quad border');
    assert.equal(result.stray, 0, 'emission with no coverage');
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
