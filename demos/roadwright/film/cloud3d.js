/* The laser points themselves, drawn live: WebGL2, depth shading from the points' own depth (no light, no texture, no model). */
(function () {
  "use strict";
  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec2 a;
  uniform mat4 m; uniform vec3 o, eye, plane; uniform float px, m0, m1, mix1, big;
  out vec3 col; out float lz; out float sz;
  vec3 cls(float c){
    if(c<1.5) return vec3(.62,.63,.62);
    if(c<2.5) return vec3(.80,.74,.64);
    if(c<3.5) return vec3(.56,.72,.42);
    if(c<4.5) return vec3(.33,.62,.36);
    if(c<5.5) return vec3(.12,.47,.31);
    return vec3(.93,.46,.22);
  }
  vec3 inten(float i){ float v=pow(i,.8); return mix(vec3(.07,.08,.09),vec3(.97,.96,.92),v); }
  vec3 high(float h){                       /* blue under the road, grey at its level, orange above it */
    float t=clamp(h/12.,-1.,1.); vec3 g=vec3(.50,.51,.50);
    return t<0. ? mix(g,vec3(.20,.55,.95),pow(-t,.7)) : mix(g,vec3(.95,.45,.14),pow(t,.7));
  }
  vec3 pick(float k){ return k<.5 ? cls(a.x) : k<1.5 ? inten(a.y/255.) : high(p.z*.02+o.z-(plane.x+plane.y*p.x*.02+plane.z*p.y*.02)); }
  void main(){
    vec3 w=p*.02+o; gl_Position=m*vec4(w,1.); float d=gl_Position.w;
    gl_PointSize=sz=clamp(big*px/max(d,1.),1.35,10.);
    lz=d; col=mix(pick(m0),pick(m1),mix1);
  }`;
  const FS = `#version 300 es
  precision highp float; in vec3 col; in float lz; in float sz; out vec4 f;
  void main(){ if(sz>2.5){ vec2 q=gl_PointCoord-.5; if(dot(q,q)>.25) discard; } f=vec4(col,1.); }`;
  const VQ = `#version 300 es
  out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
  const FQ = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D c; uniform highp sampler2D d; uniform vec2 px; uniform vec2 nf; uniform float r; out vec4 f;
  float L(vec2 q){ float z=texture(d,q).r; if(z>=1.) return 99.; float n=z*2.-1.; return log2(2.*nf.x*nf.y/(nf.y+nf.x-n*(nf.y-nf.x))); }
  void main(){
    float z=L(uv); vec3 bg=mix(vec3(.058,.075,.066),vec3(.115,.145,.135),smoothstep(0.,1.,uv.y));
    float s=0.;
    for(int i=0;i<8;i++){ float a=float(i)*.7853982; vec2 q=vec2(cos(a),sin(a))*px; s+=max(0.,min(z,30.)-L(uv+q*r)); s+=.5*max(0.,min(z,30.)-L(uv+q*r*2.2)); }
    if(z>=99.){ f=vec4(bg,1.); return; }
    f=vec4(texture(c,uv).rgb*exp(-min(s,1.3)*1.7),1.);
  }`;
  const rad = v => v * Math.PI / 180;

  function Cloud(canvas, D) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    this.ok = !!gl; if (!gl) return;
    const self = this, prog = (v, f) => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); });
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
      return { p, u };
    };
    const A = prog(VS, FS), B = prog(VQ, FQ);
    const line = D.line;
    this.n = D.n; this.drawn = 0; this.quality = 1; this.ready = false; this.m0 = this.m1 = 0; this.mix = 1;
    this.cam = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 30, dist: 5000 };

    /* the road by chainage: a point and a compass bearing every 25 m */
    this.road = ch => {
      const q = Math.max(0, Math.min(line.length - 1.001, ch / 25)), i = Math.floor(q), f = q - i, a = line[i], b = line[i + 1], l = Math.max(0, i - 1), r = Math.min(line.length - 1, i + 2);
      return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, yaw: Math.atan2(line[r][0] - line[l][0], line[r][1] - line[l][1]) * 180 / Math.PI + 180 };
    };
    this.at = (ch, off, up, dyaw, pitch, dist) => { const r = self.road(ch), h = rad(r.yaw - 180); return { tx: r.x - Math.cos(h) * off, ty: r.y + Math.sin(h) * off, tz: r.z + up, yaw: r.yaw + dyaw, pitch, dist }; };

    /* the level of the road as a plane over each slice, for the colours by height */
    const planes = D.slices.map(s => {
      let best = 0, bd = 1e18; line.forEach((q, i) => { const d = (q[0] - s[0]) ** 2 + (q[1] - s[1]) ** 2; if (d < bd) { bd = d; best = i; } });
      const i0 = Math.max(0, best - 3), i1 = Math.min(line.length - 1, best + 3), a = line[i0], b = line[i1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, g = (b[2] - a[2]) / l2;
      return [a[2] + ((s[0] - a[0]) * dx + (s[1] - a[1]) * dy) * g, dx * g, dy * g];
    });

    const buf = gl.createBuffer(), vaos = [];
    this.load = async () => {
      /* base64 to bytes, a part at a time so that the page stays alive */
      const b = D.b64, N = D.n * 8; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, N, gl.STATIC_DRAW);
      const step = 4 * 600000;
      for (let i = 0, at = 0; i < b.length; i += step) {
        const s = atob(b.slice(i, i + step)), u = new Uint8Array(s.length); for (let j = 0; j < s.length; j++) u[j] = s.charCodeAt(j);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, at, u); at += u.length; self.progress = at / N;
        await new Promise(r => setTimeout(r, 0));
      }
      D.b64 = null; let first = 0;
      D.slices.forEach(s => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, first * 8); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 8, first * 8 + 6); vaos.push(v); first += s[3]; });
      gl.bindVertexArray(null); self.ready = true;
    };

    let W = 0, H = 0, fb = null, tc = null, td = null; const empty = gl.createVertexArray();
    this.size = (w, h) => {
      if (w === W && h === H) return; W = w; H = h; canvas.width = w; canvas.height = h;
      [tc, td].forEach(t => t && gl.deleteTexture(t)); fb = fb || gl.createFramebuffer();
      const tex = (i, f, t) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null); ["MIN_FILTER", "MAG_FILTER"].forEach(k => gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], gl.NEAREST)); ["WRAP_S", "WRAP_T"].forEach(k => gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + k], gl.CLAMP_TO_EDGE)); return x; };
      tc = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); td = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tc, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, td, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    this.draw = () => {
      if (!self.ready || !W) return;
      const c = self.cam, y = rad(c.yaw), p = rad(c.pitch), cp = Math.cos(p), F = [-cp * Math.sin(y), -cp * Math.cos(y), -Math.sin(p)], R = [-Math.cos(y), Math.sin(y), 0], U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], d = c.dist;
      const e = [c.tx - F[0] * d, c.ty - F[1] * d, c.tz - F[2] * d], n = Math.max(1.5, d * .02), f = d + 16000, k = 1 / Math.tan(rad(20)), asp = W / H, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const z1 = (f + n) / (n - f), z2 = 2 * f * n / (n - f), r3 = -dot(R, e), u3 = -dot(U, e), f3 = dot(F, e);
      const m = new Float32Array([k / asp * R[0], k * U[0], -z1 * F[0], F[0], k / asp * R[1], k * U[1], -z1 * F[1], F[1], k / asp * R[2], k * U[2], -z1 * F[2], F[2], k / asp * r3, k * u3, z1 * f3 + z2, -f3]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(A.p); gl.uniformMatrix4fv(A.u.m, false, m); gl.uniform1f(A.u.px, k * H / 2); gl.uniform1f(A.u.m0, self.m0); gl.uniform1f(A.u.m1, self.m1); gl.uniform1f(A.u.mix1, self.mix);
      let total = 0;
      D.slices.forEach((s, i) => {
        const v = [s[0] - e[0], s[1] - e[1], s[2] - e[2]], dz = dot(v, F), rr = 420;                     /* leave out what lies outside the picture */
        if (dz < -rr) return; const lim = (Math.max(dz, 0) / k) * 1.08 + rr * 1.35; if (Math.abs(dot(v, R)) > lim * asp || Math.abs(dot(v, U)) > lim) return;
        const near = Math.max(1, dz - rr), dense = Math.min(1, self.quality * Math.max(.16, 1500 / near)), cnt = Math.max(1, Math.floor(s[3] * dense));
        gl.uniform3f(A.u.o, s[0], s[1], s[2]); gl.uniform3fv(A.u.plane, planes[i]); gl.uniform1f(A.u.big, .86 / Math.sqrt(dense));
        gl.bindVertexArray(vaos[i]); gl.drawArrays(gl.POINTS, 0, cnt); total += cnt;
      });
      self.drawn = total;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.useProgram(B.p); gl.bindVertexArray(empty);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tc); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, td); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(B.u.c, 0); gl.uniform1i(B.u.d, 1); gl.uniform2f(B.u.px, 1 / W, 1 / H); gl.uniform2f(B.u.nf, n, f); gl.uniform1f(B.u.r, Math.max(1, H / 900)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* a path of cameras: keys of [second, ch, off, up, dyaw, pitch, dist] */
    this.path = (keys, t) => {
      const K = keys, n = K.length; let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++;
      const a = K[i], b = K[i + 1], h = b[0] - a[0], s = Math.max(0, Math.min(1, (t - a[0]) / h)), v = [];
      for (let j = 1; j < 7; j++) {
        const g = q => j === 6 ? Math.log(q[j]) : q[j], m0 = i ? (g(b) - g(K[i - 1])) / (b[0] - K[i - 1][0]) : 0, m1 = i < n - 2 ? (g(K[i + 2]) - g(a)) / (K[i + 2][0] - a[0]) : 0, s2 = s * s, s3 = s2 * s;
        const r = (2 * s3 - 3 * s2 + 1) * g(a) + (s3 - 2 * s2 + s) * h * m0 + (3 * s2 - 2 * s3) * g(b) + (s3 - s2) * h * m1; v.push(j === 6 ? Math.exp(r) : r);
      }
      return self.at(...v);
    };
  }
  window.Cloud = Cloud;
})();
