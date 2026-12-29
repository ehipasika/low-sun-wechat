import { assetUrl, fetchArrayBuffer, fetchLocalFile, resolveAudioSrc, runLimitedRequest } from './wx_assets.js';

const g = globalThis;

function safeDefine(obj, key, val) {
  if (!obj) return false;
  try {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc || desc.configurable) {
      Object.defineProperty(obj, key, {
        value: val,
        writable: true,
        configurable: true,
        enumerable: true
      });
      return true;
    }
    if (desc.writable) {
      obj[key] = val;
      return true;
    }
  } catch (_) {}
  return false;
}

if (typeof g.window === 'undefined') safeDefine(g, 'window', g);
if (typeof g.self === 'undefined') safeDefine(g, 'self', g);
safeDefine(g, 'isSecureContext', true);
safeDefine(g, 'ontouchstart', null);

if (typeof g.matchMedia !== 'function') {
  safeDefine(g, 'matchMedia', (q) => ({
    matches: /coarse/.test(String(q || '')),
    media: String(q || ''),
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {}
  }));
}

const sys = typeof wx.getWindowInfo === 'function'
  ? wx.getWindowInfo()
  : wx.getSystemInfoSync();

const logicalW = sys.windowWidth || 390;
const logicalH = sys.windowHeight || 844;
const dpr = sys.pixelRatio || 2;

safeDefine(g, 'devicePixelRatio', dpr);
safeDefine(g, 'innerWidth', logicalW);
safeDefine(g, 'innerHeight', logicalH);
if (typeof g.screen === 'undefined') {
  safeDefine(g, 'screen', {
    width: logicalW,
    height: logicalH,
    orientation: { angle: 0 }
  });
}

if (typeof g.performance === 'undefined' || typeof g.performance.now !== 'function') {
  const tBoot = Date.now();
  safeDefine(g, 'performance', {
    now: () => Date.now() - tBoot
  });
}

if (typeof g.URLSearchParams !== 'function') {
  safeDefine(g, 'URLSearchParams', class URLSearchParamsPolyfill {
    constructor(init = '') {
      this._map = new Map();
      const s = String(init || '').replace(/^\?/, '');
      if (!s) return;
      for (const part of s.split('&')) {
        if (!part) continue;
        const eq = part.indexOf('=');
        const k = decodeURIComponent(eq >= 0 ? part.slice(0, eq) : part);
        const v = eq >= 0 ? decodeURIComponent(part.slice(eq + 1)) : '';
        this._map.set(k, v);
      }
    }
    has(k) { return this._map.has(k); }
    get(k) { return this._map.has(k) ? this._map.get(k) : null; }
  });
}

g.__wxSearch = '?menu=0&tilt=0';
if (typeof g.location === 'undefined') {
  safeDefine(g, 'location', {
    search: g.__wxSearch,
    hostname: 'wechat.minigame',
    protocol: 'https:',
    href: 'https://wechat.minigame/',
    reload() {}
  });
}

if (typeof g.TextDecoder !== 'function') {
  safeDefine(g, 'TextDecoder', class TextDecoderPolyfill {
    decode(input) {
      const bytes = input instanceof Uint8Array
        ? input
        : new Uint8Array(input.buffer || input, input.byteOffset || 0, input.byteLength || undefined);
      let out = '';
      let i = 0;
      while (i < bytes.length) {
        const b0 = bytes[i++];
        if (b0 < 0x80) {
          out += String.fromCharCode(b0);
        } else if (b0 < 0xe0) {
          const b1 = bytes[i++] & 0x3f;
          out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
        } else if (b0 < 0xf0) {
          const b1 = bytes[i++] & 0x3f;
          const b2 = bytes[i++] & 0x3f;
          out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
        } else {
          const b1 = bytes[i++] & 0x3f;
          const b2 = bytes[i++] & 0x3f;
          const b3 = bytes[i++] & 0x3f;
          let cp = ((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
          cp -= 0x10000;
          out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
        }
      }
      return out;
    }
  });
}

// Local / session storage
safeDefine(g, 'localStorage', {
  getItem(k) {
    try {
      const v = wx.getStorageSync(String(k));
      return v === '' || v === undefined ? null : String(v);
    } catch {
      return null;
    }
  },
  setItem(k, v) {
    try { wx.setStorageSync(String(k), String(v)); } catch {}
  },
  removeItem(k) {
    try { wx.removeStorageSync(String(k)); } catch {}
  }
});

const sessionMap = new Map();
safeDefine(g, 'sessionStorage', {
  getItem(k) { return sessionMap.has(String(k)) ? sessionMap.get(String(k)) : null; },
  setItem(k, v) { sessionMap.set(String(k), String(v)); },
  removeItem(k) { sessionMap.delete(String(k)); }
});

// Event bus for window / global
function makeEmitter() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (typeof fn !== 'function') return;
      let list = listeners.get(type);
      if (!list) { list = new Set(); listeners.set(type, list); }
      list.add(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (list) list.delete(fn);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt && evt.type);
      if (!list) return;
      for (const fn of [...list]) {
        try { fn(evt); } catch (e) { console.error('[wx_adapter] listener err:', e); }
      }
    }
  };
}

const winBus = makeEmitter();
const docBus = makeEmitter();
safeDefine(g, 'addEventListener', winBus.addEventListener);
safeDefine(g, 'removeEventListener', winBus.removeEventListener);
safeDefine(g, 'dispatchEvent', winBus.dispatchEvent);

// Main screen canvas (must be created once!)
const mainCanvas = wx.createCanvas();
const canvasBus = makeEmitter();

safeDefine(mainCanvas, 'id', 'c');
if (typeof mainCanvas.clientWidth !== 'number' || !mainCanvas.clientWidth) safeDefine(mainCanvas, 'clientWidth', logicalW);
if (typeof mainCanvas.clientHeight !== 'number' || !mainCanvas.clientHeight) safeDefine(mainCanvas, 'clientHeight', logicalH);
if (!mainCanvas.style) safeDefine(mainCanvas, 'style', {});
safeDefine(mainCanvas, 'focus', () => {});
safeDefine(mainCanvas, 'setPointerCapture', () => {});
safeDefine(mainCanvas, 'releasePointerCapture', () => {});
safeDefine(mainCanvas, 'addEventListener', canvasBus.addEventListener);
safeDefine(mainCanvas, 'removeEventListener', canvasBus.removeEventListener);
safeDefine(mainCanvas, 'dispatchEvent', canvasBus.dispatchEvent);

g.__wxDiag = {
  renderer: '',
  version: '',
  vaoMode: 'virtual',
  ldr: null,
  envOn: null,
  sceneOk: null,
  heroShOk: null,
  hero: 'init',
  glbErr: '',
  pietons: 'init',
  coach: 'init',
  audio: 'init',
  nBoxes: 0,
  nPalms: 0,
  nPeople: 0,
  drawCars: 0,
  nCarBox: 0,
  glErr: 0
};

function patchWebGL2(gl) {
  if (!gl || gl.__wxPatched) return gl;
  gl.__wxPatched = true;
  try {
    g.__wxDiag.version = String(gl.getParameter(gl.VERSION) || '');
    g.__wxDiag.renderer = String(gl.getParameter(gl.RENDERER) || '');
  } catch (_) {}

  // Keep native WebGL on default VAO 0 so iOS Ejecta never leaks enabled attrib arrays across VAOs.
  if (typeof gl.bindVertexArray === 'function') {
    try { gl.bindVertexArray(null); } catch (_) {}
  }

  const origBindBuffer = gl.bindBuffer.bind(gl);
  const origDeleteBuffer = gl.deleteBuffer.bind(gl);
  const origBufferData = gl.bufferData.bind(gl);
  const origBufferSubData = gl.bufferSubData.bind(gl);
  const origEnableVertexAttribArray = gl.enableVertexAttribArray.bind(gl);
  const origDisableVertexAttribArray = gl.disableVertexAttribArray.bind(gl);
  const origVertexAttribPointer = gl.vertexAttribPointer.bind(gl);
  const origVertexAttribIPointer = typeof gl.vertexAttribIPointer === 'function' ? gl.vertexAttribIPointer.bind(gl) : null;
  const origVertexAttribDivisor = typeof gl.vertexAttribDivisor === 'function' ? gl.vertexAttribDivisor.bind(gl) : null;
  const origDrawArrays = gl.drawArrays.bind(gl);
  const origDrawElements = gl.drawElements.bind(gl);
  const origDrawArraysInstanced = typeof gl.drawArraysInstanced === 'function' ? gl.drawArraysInstanced.bind(gl) : null;
  const origDrawElementsInstanced = typeof gl.drawElementsInstanced === 'function' ? gl.drawElementsInstanced.bind(gl) : null;
  const origDrawRangeElements = typeof gl.drawRangeElements === 'function' ? gl.drawRangeElements.bind(gl) : null;

  const defaultVao = { __wxVao: true, ebo: null, attribs: [], maxLoc: -1 };
  let currentVao = defaultVao;
  let appliedVao = null;
  let vaoDirty = true;
  let boundArrayBuffer = null;
  let nativeArrayBuffer = null;
  let appliedEbo = null;
  const nativeEnabled = new Uint8Array(32);
  let maxNativeLoc = -1;

  function ensureAttr(vao, loc) {
    if (loc < 0 || loc >= nativeEnabled.length) return null;
    let a = vao.attribs[loc];
    if (!a) {
      a = {
        enabled: false,
        buf: null,
        size: 4,
        type: gl.FLOAT,
        normalized: false,
        stride: 0,
        offset: 0,
        isInt: false,
        divisor: 0
      };
      vao.attribs[loc] = a;
    }
    if (loc > vao.maxLoc) vao.maxLoc = loc;
    return a;
  }

  gl.createVertexArray = function virtualCreateVertexArray() {
    return { __wxVao: true, ebo: null, attribs: [], maxLoc: -1 };
  };
  gl.deleteVertexArray = function virtualDeleteVertexArray(vao) {
    if (!vao || !vao.__wxVao) return;
    if (currentVao === vao) {
      currentVao = defaultVao;
      vaoDirty = true;
    }
    if (appliedVao === vao) {
      appliedVao = null;
      vaoDirty = true;
    }
    vao.ebo = null;
    vao.attribs.length = 0;
    vao.maxLoc = -1;
  };
  gl.isVertexArray = function virtualIsVertexArray(vao) {
    return !!(vao && vao.__wxVao);
  };
  gl.bindVertexArray = function virtualBindVertexArray(vao) {
    const next = (vao && vao.__wxVao) ? vao : defaultVao;
    if (currentVao !== next) {
      currentVao = next;
      vaoDirty = true;
    }
  };

  gl.bindBuffer = function virtualBindBuffer(target, buffer) {
    const buf = buffer || null;
    if (target === gl.ARRAY_BUFFER) {
      boundArrayBuffer = buf;
      return;
    }
    if (target === gl.ELEMENT_ARRAY_BUFFER) {
      if (currentVao.ebo !== buf) {
        currentVao.ebo = buf;
        vaoDirty = true;
      }
      return;
    }
    origBindBuffer(target, buf);
  };

  gl.deleteBuffer = function virtualDeleteBuffer(buffer) {
    if (boundArrayBuffer === buffer) boundArrayBuffer = null;
    if (nativeArrayBuffer === buffer) nativeArrayBuffer = null;
    if (appliedEbo === buffer) appliedEbo = null;
    if (currentVao.ebo === buffer) {
      currentVao.ebo = null;
      vaoDirty = true;
    }
    for (let i = 0; i <= currentVao.maxLoc; i++) {
      const a = currentVao.attribs[i];
      if (a && a.buf === buffer) {
        a.buf = null;
        vaoDirty = true;
      }
    }
    origDeleteBuffer(buffer);
  };

  gl.enableVertexAttribArray = function virtualEnableVertexAttribArray(loc) {
    const a = ensureAttr(currentVao, loc);
    if (a && !a.enabled) {
      a.enabled = true;
      vaoDirty = true;
    }
  };

  gl.disableVertexAttribArray = function virtualDisableVertexAttribArray(loc) {
    const a = ensureAttr(currentVao, loc);
    if (a && a.enabled) {
      a.enabled = false;
      vaoDirty = true;
    }
  };

  gl.vertexAttribPointer = function virtualVertexAttribPointer(loc, size, type, normalized, stride, offset) {
    const a = ensureAttr(currentVao, loc);
    if (a) {
      a.buf = boundArrayBuffer;
      a.size = size;
      a.type = type;
      a.normalized = !!normalized;
      a.stride = stride;
      a.offset = offset;
      a.isInt = false;
      vaoDirty = true;
    }
  };

  if (origVertexAttribIPointer) {
    gl.vertexAttribIPointer = function virtualVertexAttribIPointer(loc, size, type, stride, offset) {
      const a = ensureAttr(currentVao, loc);
      if (a) {
        a.buf = boundArrayBuffer;
        a.size = size;
        a.type = type;
        a.stride = stride;
        a.offset = offset;
        a.isInt = true;
        vaoDirty = true;
      }
    };
  }

  if (origVertexAttribDivisor) {
    gl.vertexAttribDivisor = function virtualVertexAttribDivisor(loc, divisor) {
      const a = ensureAttr(currentVao, loc);
      if (a && a.divisor !== divisor) {
        a.divisor = divisor;
        vaoDirty = true;
      }
    };
  }

  function syncTargetBeforeWrite(target) {
    if (target === gl.ARRAY_BUFFER) {
      if (nativeArrayBuffer !== boundArrayBuffer) {
        origBindBuffer(gl.ARRAY_BUFFER, boundArrayBuffer);
        nativeArrayBuffer = boundArrayBuffer;
      }
    } else if (target === gl.ELEMENT_ARRAY_BUFFER) {
      if (appliedEbo !== currentVao.ebo) {
        origBindBuffer(gl.ELEMENT_ARRAY_BUFFER, currentVao.ebo);
        appliedEbo = currentVao.ebo;
      }
    }
  }

  function syncVao() {
    if (!vaoDirty && appliedVao === currentVao) return;
    const limit = Math.max(maxNativeLoc, currentVao.maxLoc);
    for (let i = 0; i <= limit; i++) {
      const a = currentVao.attribs[i];
      if (a && a.enabled && a.buf) {
        if (nativeArrayBuffer !== a.buf) {
          origBindBuffer(gl.ARRAY_BUFFER, a.buf);
          nativeArrayBuffer = a.buf;
        }
        if (a.isInt && origVertexAttribIPointer) {
          origVertexAttribIPointer(i, a.size, a.type, a.stride, a.offset);
        } else {
          origVertexAttribPointer(i, a.size, a.type, a.normalized, a.stride, a.offset);
        }
        if (origVertexAttribDivisor) {
          origVertexAttribDivisor(i, a.divisor || 0);
        }
        if (!nativeEnabled[i]) {
          origEnableVertexAttribArray(i);
          nativeEnabled[i] = 1;
        }
      } else if (nativeEnabled[i]) {
        origDisableVertexAttribArray(i);
        nativeEnabled[i] = 0;
        if (origVertexAttribDivisor) {
          origVertexAttribDivisor(i, 0);
        }
      }
    }
    maxNativeLoc = limit;
    if (appliedEbo !== currentVao.ebo) {
      origBindBuffer(gl.ELEMENT_ARRAY_BUFFER, currentVao.ebo);
      appliedEbo = currentVao.ebo;
    }
    appliedVao = currentVao;
    vaoDirty = false;
  }

  gl.bufferData = function patchedBufferData(target, data, usage, srcOffset, length) {
    syncTargetBeforeWrite(target);
    if (ArrayBuffer.isView(data)) {
      if (arguments.length >= 4) {
        const start = srcOffset || 0;
        const end = length !== undefined ? start + length : data.length;
        return origBufferData(target, data.slice(start, end), usage);
      }
      if (data.byteOffset !== 0 || data.byteLength !== data.buffer.byteLength) {
        return origBufferData(target, data.slice(), usage);
      }
      return origBufferData(target, data, usage);
    }
    return origBufferData(target, data, usage);
  };

  gl.bufferSubData = function patchedBufferSubData(target, dstByteOffset, data, srcOffset, length) {
    syncTargetBeforeWrite(target);
    if (ArrayBuffer.isView(data)) {
      if (arguments.length >= 4) {
        const start = srcOffset || 0;
        const end = length !== undefined ? start + length : data.length;
        return origBufferSubData(target, dstByteOffset, data.slice(start, end));
      }
      if (data.byteOffset !== 0 || data.byteLength !== data.buffer.byteLength) {
        return origBufferSubData(target, dstByteOffset, data.slice());
      }
      return origBufferSubData(target, dstByteOffset, data);
    }
    return origBufferSubData.apply(gl, arguments);
  };

  gl.drawArrays = function virtualDrawArrays(mode, first, count) {
    syncVao();
    return origDrawArrays(mode, first, count);
  };
  gl.drawElements = function virtualDrawElements(mode, count, type, offset) {
    syncVao();
    return origDrawElements(mode, count, type, offset);
  };
  if (origDrawArraysInstanced) {
    gl.drawArraysInstanced = function virtualDrawArraysInstanced(mode, first, count, instanceCount) {
      syncVao();
      return origDrawArraysInstanced(mode, first, count, instanceCount);
    };
  }
  if (origDrawElementsInstanced) {
    gl.drawElementsInstanced = function virtualDrawElementsInstanced(mode, count, type, offset, instanceCount) {
      syncVao();
      return origDrawElementsInstanced(mode, count, type, offset, instanceCount);
    };
  }
  if (origDrawRangeElements) {
    gl.drawRangeElements = function virtualDrawRangeElements(mode, start, end, count, type, offset) {
      syncVao();
      return origDrawRangeElements(mode, start, end, count, type, offset);
    };
  }

  const fPool = new Map();
  function toFloat32(v) {
    if (!Array.isArray(v)) return v;
    let buf = fPool.get(v.length);
    if (!buf) {
      buf = new Float32Array(v.length);
      fPool.set(v.length, buf);
    }
    buf.set(v);
    return buf;
  }

  for (const name of ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv']) {
    if (typeof gl[name] === 'function') {
      const orig = gl[name].bind(gl);
      gl[name] = (loc, v) => orig(loc, toFloat32(v));
    }
  }
  for (const name of ['uniformMatrix3fv', 'uniformMatrix4fv']) {
    if (typeof gl[name] === 'function') {
      const orig = gl[name].bind(gl);
      gl[name] = (loc, tr, v) => orig(loc, tr, toFloat32(v));
    }
  }

  if (typeof gl.texImage2D === 'function') {
    const origTexImage2D = gl.texImage2D.bind(gl);
    gl.texImage2D = function patchedTexImage2D() {
      if (arguments.length >= 9) {
        const px = arguments[8];
        if (ArrayBuffer.isView(px) && (px.byteOffset !== 0 || px.byteLength !== px.buffer.byteLength)) {
          const args = Array.prototype.slice.call(arguments);
          args[8] = px.slice();
          return origTexImage2D.apply(gl, args);
        }
      }
      return origTexImage2D.apply(gl, arguments);
    };
  }
  if (typeof gl.texSubImage2D === 'function') {
    const origTexSubImage2D = gl.texSubImage2D.bind(gl);
    gl.texSubImage2D = function patchedTexSubImage2D() {
      if (arguments.length >= 9) {
        const px = arguments[8];
        if (ArrayBuffer.isView(px) && (px.byteOffset !== 0 || px.byteLength !== px.buffer.byteLength)) {
          const args = Array.prototype.slice.call(arguments);
          args[8] = px.slice();
          return origTexSubImage2D.apply(gl, args);
        }
      }
      return origTexSubImage2D.apply(gl, arguments);
    };
  }
  return gl;
}

if (typeof mainCanvas.getContext === 'function') {
  const origGetContext = mainCanvas.getContext.bind(mainCanvas);
  safeDefine(mainCanvas, 'getContext', function patchedGetContext(kind, opts) {
    const ctx = origGetContext(kind, opts);
    if (ctx && (kind === 'webgl2' || kind === 'webgl')) {
      return patchWebGL2(ctx);
    }
    return ctx;
  });
}

if (typeof g.requestAnimationFrame !== 'function') {
  if (typeof mainCanvas.requestAnimationFrame === 'function') {
    g.requestAnimationFrame = (cb) => mainCanvas.requestAnimationFrame(cb);
    g.cancelAnimationFrame = (id) => mainCanvas.cancelAnimationFrame && mainCanvas.cancelAnimationFrame(id);
  } else {
    g.requestAnimationFrame = (cb) => setTimeout(() => cb(g.performance.now()), 16);
    g.cancelAnimationFrame = (id) => clearTimeout(id);
  }
}

// Map wx touch events to canvas pointer events, allowing HUD to intercept taps cleanly
const hudCapturedPointers = new Set();

function makePointerEvent(type, touch) {
  const id = touch && touch.identifier !== undefined ? touch.identifier : 0;
  const x = touch ? (touch.clientX !== undefined ? touch.clientX : touch.pageX || 0) : 0;
  const y = touch ? (touch.clientY !== undefined ? touch.clientY : touch.pageY || 0) : 0;
  return {
    type,
    pointerId: id,
    clientX: x,
    clientY: y,
    preventDefault() {},
    stopPropagation() {}
  };
}

wx.onTouchStart((res) => {
  const touches = (res && res.changedTouches) || [];
  for (const t of touches) {
    const id = t.identifier !== undefined ? t.identifier : 0;
    const x = t.clientX !== undefined ? t.clientX : (t.pageX || 0);
    const y = t.clientY !== undefined ? t.clientY : (t.pageY || 0);
    let intercepted = false;
    if (typeof g.__wxHudOnTouchStart === 'function') {
      try { intercepted = !!g.__wxHudOnTouchStart(x, y, id); }
      catch (e) { console.warn('[wx_hud] touch err:', e); }
    }
    if (intercepted) {
      hudCapturedPointers.add(id);
      continue;
    }
    canvasBus.dispatchEvent(makePointerEvent('pointerdown', t));
  }
});

wx.onTouchMove((res) => {
  const touches = (res && res.changedTouches) || [];
  for (const t of touches) {
    const id = t.identifier !== undefined ? t.identifier : 0;
    const x = t.clientX !== undefined ? t.clientX : (t.pageX || 0);
    const y = t.clientY !== undefined ? t.clientY : (t.pageY || 0);
    if (hudCapturedPointers.has(id)) {
      if (typeof g.__wxHudOnTouchMove === 'function') {
        try { g.__wxHudOnTouchMove(x, y, id); } catch (e) { console.warn('[wx_hud] move err:', e); }
      }
      continue;
    }
    canvasBus.dispatchEvent(makePointerEvent('pointermove', t));
  }
});

function handleTouchEnd(type, res) {
  const touches = (res && res.changedTouches) || [];
  for (const t of touches) {
    const id = t.identifier !== undefined ? t.identifier : 0;
    const x = t.clientX !== undefined ? t.clientX : (t.pageX || 0);
    const y = t.clientY !== undefined ? t.clientY : (t.pageY || 0);
    if (hudCapturedPointers.delete(id)) {
      if (typeof g.__wxHudOnTouchEnd === 'function') {
        try { g.__wxHudOnTouchEnd(x, y, id); } catch (e) { console.warn('[wx_hud] end err:', e); }
      }
      continue;
    }
    canvasBus.dispatchEvent(makePointerEvent(type, t));
  }
}

wx.onTouchEnd((res) => handleTouchEnd('pointerup', res));
wx.onTouchCancel((res) => handleTouchEnd('pointercancel', res));

// Shared HUD state bus written by main.js / coach.js / audio.js stubs
g.__wxHudState = {
  hint: '',
  hintOn: false,
  subBadge: '',
  subText: '',
  subTone: '',
  subOn: false,
  radioStation: '',
  radioTitle: '',
  radioOn: false,
  error: ''
};

function makeClassList(onChange) {
  const set = new Set();
  return {
    add(...args) { args.forEach(a => set.add(a)); if (onChange) onChange(set); },
    remove(...args) { args.forEach(a => set.delete(a)); if (onChange) onChange(set); },
    toggle(k, force) {
      if (force === undefined) { if (set.has(k)) set.delete(k); else set.add(k); }
      else if (force) set.add(k); else set.delete(k);
      if (onChange) onChange(set);
    },
    contains(k) { return set.has(k); }
  };
}

const hintEl = {
  style: {},
  _text: '',
  get textContent() { return this._text; },
  set textContent(v) { this._text = String(v || ''); g.__wxHudState.hint = this._text; },
  classList: makeClassList((s) => { g.__wxHudState.hintOn = s.has('on'); })
};

const errEl = {
  style: {},
  _text: '',
  get textContent() { return this._text; },
  set textContent(v) {
    this._text = String(v || '');
    g.__wxHudState.error = this._text;
    if (this._text) console.error('[LowSun ERR]', this._text);
  }
};

const subEl = {
  firstChild: {
    _t: '',
    get textContent() { return this._t; },
    set textContent(v) {
      this._t = String(v || '');
      g.__wxHudState.subBadge = this._t;
      if (typeof g.__wxHudMarkDirty === 'function') g.__wxHudMarkDirty();
    }
  },
  lastChild: {
    _t: '',
    get textContent() { return this._t; },
    set textContent(v) {
      this._t = String(v || '');
      g.__wxHudState.subText = this._t;
      if (typeof g.__wxHudMarkDirty === 'function') g.__wxHudMarkDirty();
    }
  },
  set innerHTML(_) {},
  classList: makeClassList((s) => {
    g.__wxHudState.subOn = s.has('on');
    let tone = '';
    for (const c of s) if (c.startsWith('tone-')) { tone = c.slice(5); break; }
    g.__wxHudState.subTone = tone;
    if (typeof g.__wxHudMarkDirty === 'function') g.__wxHudMarkDirty();
  })
};

const radioEl = {
  firstChild: {
    _t: '',
    get textContent() { return this._t; },
    set textContent(v) { this._t = String(v || ''); g.__wxHudState.radioStation = this._t; }
  },
  lastChild: {
    _t: '',
    get textContent() { return this._t; },
    set textContent(v) { this._t = String(v || ''); g.__wxHudState.radioTitle = this._t; }
  },
  set innerHTML(_) {},
  classList: makeClassList((s) => { g.__wxHudState.radioOn = s.has('on'); })
};

const noopClassList = makeClassList(null);

if (typeof g.document === 'undefined') {
  safeDefine(g, 'document', {});
}
const doc = g.document;
safeDefine(doc, 'hidden', false);
safeDefine(doc, 'activeElement', null);
if (!doc.body) safeDefine(doc, 'body', { classList: noopClassList });
else if (!doc.body.classList) safeDefine(doc.body, 'classList', noopClassList);

safeDefine(doc, 'addEventListener', docBus.addEventListener);
safeDefine(doc, 'removeEventListener', docBus.removeEventListener);
safeDefine(doc, 'createElement', function wxCreateElement(tag) {
  if (String(tag).toLowerCase() === 'canvas') {
    const off = wx.createCanvas();
    if (!off.style) safeDefine(off, 'style', {});
    return off;
  }
  return {
    style: {},
    classList: makeClassList(null),
    addEventListener() {},
    removeEventListener() {},
    click() {},
    remove() {}
  };
});
safeDefine(doc, 'getElementById', function wxGetElementById(id) {
  if (id === 'c') return mainCanvas;
  if (id === 'hint') return hintEl;
  if (id === 'err') return errEl;
  if (id === 'sub') return subEl;
  if (id === 'radio') return radioEl;
  return null;
});

wx.onHide(() => {
  safeDefine(doc, 'hidden', true);
  docBus.dispatchEvent({ type: 'visibilitychange' });
});

wx.onShow(() => {
  safeDefine(doc, 'hidden', false);
  docBus.dispatchEvent({ type: 'visibilitychange' });
});

// Image wrapper that returns raw wx.createImage() so WebGL texImage2D accepts it natively
g.__wxAssetUrl = assetUrl;
safeDefine(g, 'Image', function WxImageAdapter() {
  const img = wx.createImage();
  const proto = Object.getPrototypeOf(img);
  const protoDesc = proto && Object.getOwnPropertyDescriptor(proto, 'src');
  let curSrc = '';
  try {
    const ownDesc = Object.getOwnPropertyDescriptor(img, 'src');
    if ((!ownDesc || ownDesc.configurable) && protoDesc && protoDesc.set) {
      Object.defineProperty(img, 'src', {
        configurable: true,
        enumerable: true,
        get() { return curSrc; },
        set(val) {
          curSrc = String(val || '');
          const clean = curSrc.split('?')[0];
          const resolved = /^https?:\/\//i.test(clean) ? curSrc : assetUrl(clean);
          protoDesc.set.call(img, resolved);
        }
      });
    }
  } catch (_) {}
  return img;
});

// fetch() router -> CloudBase CDN (+ local cache for .glb/.bin)
safeDefine(g, 'fetch', async function wxFetch(input, _init) {
  const raw = typeof input === 'string' ? input : (input && input.url) || '';
  const clean = raw.split('?')[0].replace(/^\.?\//, '');

  if (clean.startsWith('api/')) {
    return {
      ok: false,
      status: 503,
      async json() { return {}; },
      async text() { return ''; },
      async arrayBuffer() { return new ArrayBuffer(0); }
    };
  }

  const isBinaryCache = /\.(glb|bin)$/i.test(clean);
  if (isBinaryCache) {
    // Keep the old URL intact for older clients. The content hash also keys
    // the on-device cache, even if a CDN ignores URL query parameters.
    const asset = clean === 'car/santana.glb' ? 'car/santana-4d4ae8ab.glb' : clean;
    const res = await fetchArrayBuffer(asset, { cache: true, version: 'v1' });
    return {
      ok: true,
      status: 200,
      async arrayBuffer() { return res.buffer; },
      async text() { return ''; },
      async json() { return {}; }
    };
  }

  const url = /^https?:\/\//i.test(raw) ? raw : assetUrl(clean);
  const isJson = /\.json$/i.test(clean);

  return runLimitedRequest(() => new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      dataType: isJson ? 'text' : 'arraybuffer',
      responseType: isJson ? 'text' : 'arraybuffer',
      success(res) {
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        resolve({
          ok,
          status: res.statusCode,
          async arrayBuffer() {
            return res.data instanceof ArrayBuffer ? res.data : new ArrayBuffer(0);
          },
          async text() {
            return typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {});
          },
          async json() {
            if (typeof res.data === 'string') return JSON.parse(res.data);
            return res.data;
          }
        });
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || `fetch failed: ${clean}`));
      }
    });
  }));
});

// Allow audio playback even when iPhone hardware mute switch is engaged
if (typeof wx.setInnerAudioOption === 'function') {
  try { wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true }); } catch (_) {}
}

// WebAudio adapter for src/audio.js & src/coach.js
function patchParam(p, defVal = 0) {
  if (!p || typeof p !== 'object') p = { value: defVal };
  if (typeof p.cancelScheduledValues !== 'function') {
    safeDefine(p, 'cancelScheduledValues', function () {});
  }
  if (typeof p.setTargetAtTime !== 'function') {
    safeDefine(p, 'setTargetAtTime', function (v) { this.value = v; });
  }
  if (typeof p.setValueAtTime !== 'function') {
    safeDefine(p, 'setValueAtTime', function (v) { this.value = v; });
  }
  if (typeof p.linearRampToValueAtTime !== 'function') {
    safeDefine(p, 'linearRampToValueAtTime', function (v) { this.value = v; });
  }
  if (typeof p.exponentialRampToValueAtTime !== 'function') {
    safeDefine(p, 'exponentialRampToValueAtTime', function (v) { this.value = v; });
  }
  return p;
}

function patchWebAudioContext(ctx) {
  if (!ctx) return ctx;
  try {
    const origCreateGain = ctx.createGain ? ctx.createGain.bind(ctx) : null;
    if (origCreateGain) {
      safeDefine(ctx, 'createGain', () => {
        const node = origCreateGain();
        if (node && node.gain) patchParam(node.gain, 1);
        return node;
      });
    }

    if (typeof ctx.createDynamicsCompressor !== 'function') {
      safeDefine(ctx, 'createDynamicsCompressor', () => {
        const node = origCreateGain ? origCreateGain() : { connect() {}, disconnect() {} };
        safeDefine(node, 'threshold', patchParam(null, -14));
        safeDefine(node, 'knee', patchParam(null, 12));
        safeDefine(node, 'ratio', patchParam(null, 4));
        safeDefine(node, 'attack', patchParam(null, 0.004));
        safeDefine(node, 'release', patchParam(null, 0.22));
        return node;
      });
    }

    if (typeof ctx.createBiquadFilter !== 'function') {
      safeDefine(ctx, 'createBiquadFilter', () => {
        const node = origCreateGain ? origCreateGain() : { connect() {}, disconnect() {} };
        safeDefine(node, 'type', 'lowpass');
        safeDefine(node, 'frequency', patchParam(null, 20000));
        safeDefine(node, 'Q', patchParam(null, 0.5));
        safeDefine(node, 'gain', patchParam(null, 0));
        return node;
      });
    } else {
      const origFilter = ctx.createBiquadFilter.bind(ctx);
      safeDefine(ctx, 'createBiquadFilter', () => {
        const node = origFilter();
        if (node) {
          if (node.frequency) patchParam(node.frequency, 20000);
          if (node.Q) patchParam(node.Q, 0.5);
          if (node.gain) patchParam(node.gain, 0);
        }
        return node;
      });
    }

    // Always shim createMediaElementSource because Audio() is backed by wx.createInnerAudioContext
    safeDefine(ctx, 'createMediaElementSource', () => {
      const node = origCreateGain ? origCreateGain() : { connect() {}, disconnect() {} };
      if (node.gain) node.gain.value = 0;
      return node;
    });

    if (typeof ctx.createBufferSource === 'function') {
      const origSrc = ctx.createBufferSource.bind(ctx);
      safeDefine(ctx, 'createBufferSource', () => {
        const s = origSrc();
        if (s && s.playbackRate) patchParam(s.playbackRate, 1);
        return s;
      });
    }

    let virtualState = (ctx.state === 'suspended' || ctx.state === 'closed') ? ctx.state : 'running';
    if (typeof ctx.state !== 'string' || !ctx.state) {
      try {
        Object.defineProperty(ctx, 'state', {
          configurable: true,
          enumerable: true,
          get() { return virtualState; }
        });
      } catch (_) {}
    }

    const origResume = typeof ctx.resume === 'function' ? ctx.resume.bind(ctx) : null;
    safeDefine(ctx, 'resume', async () => {
      virtualState = 'running';
      if (origResume) return origResume();
    });
    const origSuspend = typeof ctx.suspend === 'function' ? ctx.suspend.bind(ctx) : null;
    safeDefine(ctx, 'suspend', async () => {
      virtualState = 'suspended';
      if (origSuspend) return origSuspend();
    });

    if (typeof ctx.decodeAudioData === 'function') {
      const origDecode = ctx.decodeAudioData.bind(ctx);
      safeDefine(ctx, 'decodeAudioData', function patchedDecodeAudioData(arr, onOk, onErr) {
        return new Promise((resolve, reject) => {
          let settled = false;
          const finish = (ok, val) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (ok) {
              if (typeof onOk === 'function') onOk(val);
              resolve(val);
            } else {
              if (typeof onErr === 'function') {
                onErr(val);
                resolve(null);
              } else {
                reject(val);
              }
            }
          };
          const timer = setTimeout(() => finish(false, new Error('decodeAudioData timeout')), 10000);
          try {
            const ret = origDecode(arr, (b) => finish(true, b), (e) => finish(false, e));
            if (ret && typeof ret.then === 'function') {
              ret.then((b) => finish(true, b), (e) => finish(false, e));
            }
          } catch (e) {
            finish(false, e);
          }
        });
      });
    }
  } catch (e) {
    console.warn('[wx_adapter] audio patch warn:', e);
  }
  return ctx;
}

safeDefine(g, 'AudioContext', function WxAudioContextAdapter() {
  if (typeof wx.createWebAudioContext !== 'function') {
    throw new Error('wx.createWebAudioContext unavailable');
  }
  return patchWebAudioContext(wx.createWebAudioContext());
});
safeDefine(g, 'webkitAudioContext', g.AudioContext);

// HTMLAudioElement adapter for onboard radio (uses wx.createInnerAudioContext)
safeDefine(g, 'Audio', function WxInnerAudioAdapter() {
  const inner = wx.createInnerAudioContext();
  try { inner.obeyMuteSwitch = false; } catch (_) {}
  let curSrc = '';
  let rate = 1;
  return {
    set preload(_) {},
    set crossOrigin(_) {},
    set preservesPitch(_) {},
    set webkitPreservesPitch(_) {},
    set mozPreservesPitch(_) {},
    set volume(v) { try { inner.volume = Math.max(0, Math.min(1, v)); } catch {} },
    get volume() { return inner.volume || 1; },
    set playbackRate(v) {
      rate = v;
      try { inner.playbackRate = v; } catch {}
    },
    get playbackRate() { return rate; },
    set src(val) {
      curSrc = String(val || '');
      const clean = curSrc.split('?')[0];
      inner.src = /^https?:\/\//i.test(clean) ? curSrc : resolveAudioSrc(clean);
    },
    get src() { return curSrc; },
    play() {
      try { inner.play(); } catch {}
      return Promise.resolve();
    },
    pause() {
      try { inner.pause(); } catch {}
    },
    addEventListener(type, fn) {
      if (type === 'ended' && typeof fn === 'function') {
        inner.onEnded(fn);
      }
    }
  };
});

// Native InnerAudioContext bridge for coach voice lines (downloads MP3 to local file & uses a fresh instance to prevent iOS range-streaming restarts)
let coachAudio = null;
let coachVoiceTok = 0;
let coachVoiceTimer = 0;
let coachFinishCb = null;

function destroyCoachAudio() {
  const a = coachAudio;
  coachAudio = null;
  if (a) {
    try { a.stop(); } catch (_) {}
    try { if (typeof a.destroy === 'function') a.destroy(); } catch (_) {}
  }
}

function finishCoachVoice(tok, interrupted) {
  if (tok !== coachVoiceTok) return;
  coachVoiceTok++;
  if (coachVoiceTimer) {
    clearTimeout(coachVoiceTimer);
    coachVoiceTimer = 0;
  }
  destroyCoachAudio();
  const cb = coachFinishCb;
  coachFinishCb = null;
  if (cb) {
    try { cb(!!interrupted); } catch (_) {}
  }
}

g.__wxStopVoice = function wxStopVoice(interrupted = true) {
  coachVoiceTok++;
  if (coachVoiceTimer) {
    clearTimeout(coachVoiceTimer);
    coachVoiceTimer = 0;
  }
  destroyCoachAudio();
  const cb = coachFinishCb;
  coachFinishCb = null;
  if (cb) {
    try { cb(!!interrupted); } catch (_) {}
  }
};

g.__wxPlayVoice = function wxPlayVoice(relPath, opts = {}) {
  if (typeof wx.createInnerAudioContext !== 'function') return null;
  g.__wxStopVoice(true);
  const tok = ++coachVoiceTok;
  const duration = opts.duration || 4;
  coachFinishCb = typeof opts.onEnded === 'function' ? opts.onEnded : null;
  coachVoiceTimer = setTimeout(() => {
    finishCoachVoice(tok, false);
  }, Math.round((duration + 5.0) * 1000));

  const clean = String(relPath || '').split('?')[0];
  const srcPromise = /^https?:\/\//i.test(clean)
    ? Promise.resolve(String(relPath))
    : fetchLocalFile(clean, { cache: true, version: 'v1' });

  srcPromise.then((srcPath) => {
    if (tok !== coachVoiceTok) return;
    destroyCoachAudio();
    const audio = wx.createInnerAudioContext();
    coachAudio = audio;
    try { audio.autoplay = false; } catch (_) {}
    try { audio.loop = false; } catch (_) {}
    try { audio.obeyMuteSwitch = false; } catch (_) {}
    try { audio.volume = opts.volume !== undefined ? Math.max(0, Math.min(1, opts.volume)) : 1; } catch (_) {}
    audio.onEnded(() => {
      finishCoachVoice(tok, false);
    });
    audio.onError((err) => {
      const msg = (err && (err.errMsg || err.errCode)) || 'audio';
      g.__wxDiag.coach = 'err:' + String(msg).slice(0, 28);
      finishCoachVoice(tok, false);
    });
    if (coachVoiceTimer) clearTimeout(coachVoiceTimer);
    coachVoiceTimer = setTimeout(() => {
      finishCoachVoice(tok, false);
    }, Math.round((duration + 2.5) * 1000));
    audio.src = srcPath;
    try { audio.play(); } catch (_) {}
    if (typeof opts.onStart === 'function') {
      try { opts.onStart(); } catch (_) {}
    }
  }).catch(() => {
    finishCoachVoice(tok, false);
  });

  return {
    duration,
    stop() {
      if (tok === coachVoiceTok) g.__wxStopVoice(true);
    }
  };
};
