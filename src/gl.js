// Small WebGL2 helpers.

export function createGL(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: false, ...opts,
  });
  if (!gl) throw new Error('This browser has no WebGL2. Open the page in a recent Chrome, Edge or Firefox.');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
    throw new Error('This graphics card cannot render to 16-bit float textures, which the eyes need.');
  }
  return gl;
}

function compile(gl, type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) || '';
    const line = Number((log.match(/ERROR: \d+:(\d+)/) || [])[1] || 0);
    const near = src.split('\n').slice(Math.max(0, line - 3), line + 2).join('\n');
    throw new Error(`Shader "${name}" failed to compile:\n${log}\n--- near line ${line} ---\n${near}`);
  }
  return s;
}

// Starts building programs in the background and resolves when they are done, so a page
// can keep moving meanwhile. `program` then picks up the finished ones. A shader that
// fails is simply built again there, which reports the error properly.
const early = new WeakMap();
export async function prepare(gl, pairs) {
  const done = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
  if (!early.has(gl)) early.set(gl, new Map());
  const made = pairs.map(([vert, frag]) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    early.get(gl).set(vert + frag, p);
    return p;
  });
  while (done && !made.every((p) => gl.getProgramParameter(p, done))) await new Promise((r) => setTimeout(r, 60));
}

export function program(gl, name, vert, frag) {
  let p = early.get(gl)?.get(vert + frag);
  early.get(gl)?.delete(vert + frag);
  if (!p || !gl.getProgramParameter(p, gl.LINK_STATUS)) {
    p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert, name + '.vert'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag, name + '.frag'));
    gl.linkProgram(p);
  }
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program "${name}": ${gl.getProgramInfoLog(p)}`);

  // Look the uniforms up once; `set` then picks the right gl.uniform* call by type.
  const info = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  let unit = 0;
  for (let i = 0; i < n; i++) {
    const u = gl.getActiveUniform(p, i);
    const key = u.name.replace(/\[0\]$/, '');
    const sampler = u.type === gl.SAMPLER_2D || u.type === gl.UNSIGNED_INT_SAMPLER_2D;
    info[key] = { loc: gl.getUniformLocation(p, u.name), type: u.type, unit: sampler ? unit++ : -1 };
  }
  return {
    handle: p,
    use() { gl.useProgram(p); return this; },
    set(values) {
      for (const k in values) {
        const u = info[k];
        if (!u) continue; // optimised out by the driver
        const v = values[k];
        if (u.unit >= 0) {
          gl.activeTexture(gl.TEXTURE0 + u.unit);
          gl.bindTexture(gl.TEXTURE_2D, v.tex || v);
          gl.uniform1i(u.loc, u.unit);
        } else if (u.type === gl.FLOAT) {
          if (v.length) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v);
        } else if (u.type === gl.INT || u.type === gl.BOOL) gl.uniform1i(u.loc, v);
        else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, v);
        else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.loc, v);
        else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.loc, v);
        else if (u.type === gl.INT_VEC2) gl.uniform2iv(u.loc, v);
        else if (u.type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(u.loc, false, v);
      }
      return this;
    },
  };
}

export function target(gl, w, h, { float = false, mips = false, samples = 0 } = {}) {
  const internal = float ? gl.RGBA16F : gl.RGBA8;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, internal, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  let msFbo = null, rb = null;
  if (samples) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(samples, gl.getParameter(gl.MAX_SAMPLES)), internal, w, h);
    msFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
  }
  return {
    tex, w, h,
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo || fbo);
      gl.viewport(0, 0, w, h);
    },
    // Resolve antialiasing and rebuild the smaller mip levels.
    finish() {
      if (msFbo) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      if (mips) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); }
    },
    dispose() {
      gl.deleteTexture(tex); gl.deleteFramebuffer(fbo);
      if (rb) { gl.deleteRenderbuffer(rb); gl.deleteFramebuffer(msFbo); }
    },
  };
}

export function canvasTexture(gl, canvas, { mips = true, tex = null } = {}) {
  const t = tex || gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

// One triangle that covers the whole viewport; v_uv runs 0..1.
export const FULLSCREEN_VERT = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export function fullscreen(gl, emptyVao) {
  gl.bindVertexArray(emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
