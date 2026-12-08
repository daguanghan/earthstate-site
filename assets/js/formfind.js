/* Form-finding teaching example: minimum-compliance topology optimisation of a
   cantilever (SIMP, sensitivity filter, optimality-criteria update).
   Written for this page from the published method:
   Andreassen, Clausen, Schevenels, Lazarov & Sigmund (2011),
   Struct. Multidiscip. Optim. 43, 1-16, doi:10.1007/s00158-010-0594-7. */
(function (root) {
  'use strict';

  var NU = 0.3, PENAL = 3, EMIN = 1e-9, MOVE = 0.2;

  /* 8x8 stiffness of a unit square, four-node, plane-stress element (E = 1),
     by 2x2 Gauss integration. Node order: lower-left, lower-right,
     upper-right, upper-left; two freedoms (x, y) per node. */
  function elementStiffness() {
    var xi = [-1, 1, 1, -1], et = [-1, -1, 1, 1], g = 1 / Math.sqrt(3);
    var c = 1 / (1 - NU * NU);
    var D = [[c, c * NU, 0], [c * NU, c, 0], [0, 0, c * (1 - NU) / 2]];
    var K = [], a, b, p, q, r, s;
    for (a = 0; a < 8; a++) { K.push([0, 0, 0, 0, 0, 0, 0, 0]); }
    for (p = 0; p < 2; p++) for (q = 0; q < 2; q++) {
      var x = p ? g : -g, y = q ? g : -g, B = [[], [], []];
      for (a = 0; a < 4; a++) {
        var dx = 2 * xi[a] * (1 + y * et[a]) / 4, dy = 2 * et[a] * (1 + x * xi[a]) / 4;
        B[0][2 * a] = dx; B[0][2 * a + 1] = 0;
        B[1][2 * a] = 0;  B[1][2 * a + 1] = dy;
        B[2][2 * a] = dy; B[2][2 * a + 1] = dx;
      }
      for (a = 0; a < 8; a++) for (b = 0; b < 8; b++) {
        var v = 0;
        for (r = 0; r < 3; r++) for (s = 0; s < 3; s++) { v += B[r][a] * D[r][s] * B[s][b]; }
        K[a][b] += v * 0.25;
      }
    }
    return K;
  }

  function create(nelx, nely, volfrac, loadPos) {
    var KE = elementStiffness();
    var ne = nelx * nely, nn = (nelx + 1) * (nely + 1);
    var nfix = 2 * (nely + 1);               // left edge clamped
    var n = 2 * nn - nfix;                   // free freedoms
    var hb = 2 * nely + 5, w = hb + 1;       // half bandwidth of the stiffness matrix
    var band = new Float64Array(n * w), f = new Float64Array(n), u = new Float64Array(n);
    var x = new Float64Array(ne), dc = new Float64Array(ne), dcf = new Float64Array(ne), xn = new Float64Array(ne);
    var rmin = Math.max(1.5, 0.03 * nelx), R = Math.ceil(rmin) - 1;
    var edof = new Int32Array(ne * 8), i, j, e;
    for (i = 0; i < nelx; i++) for (j = 0; j < nely; j++) {
      e = i * nely + j;
      var ul = (nely + 1) * i + j, ll = ul + 1, ur = ul + nely + 1, lr = ur + 1;
      var nd = [ll, lr, ur, ul];
      for (var a = 0; a < 4; a++) { edof[e * 8 + 2 * a] = 2 * nd[a] - nfix; edof[e * 8 + 2 * a + 1] = 2 * nd[a] + 1 - nfix; }
    }
    for (e = 0; e < ne; e++) { x[e] = volfrac; }
    var loadRow = Math.round(Math.min(1, Math.max(0, loadPos)) * nely);
    f[2 * ((nely + 1) * nelx + loadRow) + 1 - nfix] = -1;     // unit load, downwards, on the free edge

    function solve() {
      var a, b, gi, gj, k, s, t;
      band.fill(0);
      for (e = 0; e < ne; e++) {
        var E = EMIN + Math.pow(x[e], PENAL) * (1 - EMIN);
        for (a = 0; a < 8; a++) {
          gi = edof[e * 8 + a]; if (gi < 0) { continue; }
          for (b = 0; b < 8; b++) {
            gj = edof[e * 8 + b]; if (gj < 0 || gj > gi) { continue; }
            band[gi * w + gi - gj] += E * KE[a][b];
          }
        }
      }
      for (j = 0; j < n; j++) {                                 // banded Cholesky, in place
        s = band[j * w];
        for (k = Math.max(0, j - hb); k < j; k++) { t = band[j * w + j - k]; s -= t * t; }
        var d = Math.sqrt(s); band[j * w] = d;
        var imax = Math.min(n - 1, j + hb);
        for (i = j + 1; i <= imax; i++) {
          t = band[i * w + i - j];
          for (k = Math.max(0, i - hb); k < j; k++) { t -= band[i * w + i - k] * band[j * w + j - k]; }
          band[i * w + i - j] = t / d;
        }
      }
      for (i = 0; i < n; i++) {
        s = f[i];
        for (k = Math.max(0, i - hb); k < i; k++) { s -= band[i * w + i - k] * u[k]; }
        u[i] = s / band[i * w];
      }
      for (i = n - 1; i >= 0; i--) {
        s = u[i];
        var kmax = Math.min(n - 1, i + hb);
        for (k = i + 1; k <= kmax; k++) { s -= band[k * w + k - i] * u[k]; }
        u[i] = s / band[i * w];
      }
    }

    function step() {
      var a, b, c = 0, ue = [0, 0, 0, 0, 0, 0, 0, 0];
      solve();
      for (e = 0; e < ne; e++) {
        for (a = 0; a < 8; a++) { var g = edof[e * 8 + a]; ue[a] = g < 0 ? 0 : u[g]; }
        var ce = 0;
        for (a = 0; a < 8; a++) for (b = 0; b < 8; b++) { ce += ue[a] * KE[a][b] * ue[b]; }
        c += (EMIN + Math.pow(x[e], PENAL) * (1 - EMIN)) * ce;
        dc[e] = -PENAL * Math.pow(x[e], PENAL - 1) * (1 - EMIN) * ce;
      }
      for (i = 0; i < nelx; i++) for (j = 0; j < nely; j++) {   // sensitivity filter
        var sum = 0, hs = 0;
        for (var k = Math.max(0, i - R); k <= Math.min(nelx - 1, i + R); k++) {
          for (var l = Math.max(0, j - R); l <= Math.min(nely - 1, j + R); l++) {
            var h = rmin - Math.sqrt((i - k) * (i - k) + (j - l) * (j - l));
            if (h > 0) { var m = k * nely + l; hs += h; sum += h * x[m] * dc[m]; }
          }
        }
        e = i * nely + j;
        dcf[e] = sum / hs / Math.max(1e-3, x[e]);
      }
      var l1 = 0, l2 = 1e9, target = volfrac * ne, change = 0;  // optimality-criteria update
      while ((l2 - l1) / (l1 + l2) > 1e-3) {
        var lm = 0.5 * (l1 + l2), tot = 0;
        for (e = 0; e < ne; e++) {
          var v = x[e] * Math.sqrt(-dcf[e] / lm);
          v = Math.max(0, Math.max(x[e] - MOVE, Math.min(1, Math.min(x[e] + MOVE, v))));
          xn[e] = v; tot += v;
        }
        if (tot > target) { l1 = lm; } else { l2 = lm; }
      }
      for (e = 0; e < ne; e++) { change = Math.max(change, Math.abs(xn[e] - x[e])); x[e] = xn[e]; }
      return { compliance: c, change: change };
    }

    return { x: x, nelx: nelx, nely: nely, loadRow: loadRow, step: step };
  }

  var api = { create: create, elementStiffness: elementStiffness };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.FormFind = api;

  /* ---- page glue ---- */
  if (typeof document === 'undefined') { return; }
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.querySelector('[data-formfind]');
    if (!box) { return; }
    var cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
    var sLoad = box.querySelector('[data-load]'), sVol = box.querySelector('[data-vol]');
    var oVol = box.querySelector('[data-vol-out]'), oLoad = box.querySelector('[data-load-out]'), oStat = box.querySelector('[data-status]');
    var again = box.querySelector('[data-again]');
    var NX = 72, NY = 24, MAXIT = 90, sim = null, it = 0, timer = null;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function size() {
      var wcss = cv.clientWidth, ratio = window.devicePixelRatio || 1;
      cv.width = Math.round(wcss * ratio); cv.height = Math.round(wcss * ratio * (NY + 4) / (NX + 10));
    }
    function draw() {
      var W = cv.width, H = cv.height, cell = W / (NX + 10), ox = 4 * cell, oy = 2 * cell, i, j;
      ctx.clearRect(0, 0, W, H);
      for (i = 0; i < NX; i++) for (j = 0; j < NY; j++) {
        var d = sim.x[i * NY + j];
        if (d < 0.02) { continue; }
        ctx.fillStyle = 'rgba(246,215,166,' + d.toFixed(3) + ')';
        ctx.fillRect(ox + i * cell, oy + j * cell, cell + 0.6, cell + 0.6);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = Math.max(1, cell * 0.08);
      ctx.strokeRect(ox, oy, NX * cell, NY * cell);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1.5, cell * 0.14);   // clamped edge
      ctx.beginPath(); ctx.moveTo(ox, oy - cell * 0.6); ctx.lineTo(ox, oy + NY * cell + cell * 0.6); ctx.stroke();
      ctx.lineWidth = Math.max(1, cell * 0.08);
      for (j = -0.5; j < NY + 0.6; j += 1.5) {
        ctx.beginPath(); ctx.moveTo(ox, oy + j * cell); ctx.lineTo(ox - cell * 1.6, oy + (j + 1.4) * cell); ctx.stroke();
      }
      var lx = ox + NX * cell, ly = oy + sim.loadRow * cell;                                    // load arrow
      ctx.strokeStyle = ctx.fillStyle = '#5fd0bd'; ctx.lineWidth = Math.max(2, cell * 0.22);
      ctx.beginPath(); ctx.moveTo(lx + cell * 2.2, ly - cell * 3.4); ctx.lineTo(lx + cell * 2.2, ly); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lx + cell * 2.2, ly + cell * 1.1); ctx.lineTo(lx + cell * 1.3, ly - cell * 0.5); ctx.lineTo(lx + cell * 3.1, ly - cell * 0.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(lx, ly, cell * 0.45, 0, 6.3); ctx.fill();
    }
    function tick() {
      var r = sim.step(); it++;
      draw();
      var done = it >= MAXIT || (it > 12 && r.change < 0.01);
      oStat.textContent = done ? 'Settled after ' + it + ' steps' : 'Step ' + it;
      if (!done) { timer = window.setTimeout(tick, reduce ? 0 : 55); } else { timer = null; }
    }
    function restart() {
      if (timer) { window.clearTimeout(timer); }
      var vol = Number(sVol.value) / 100, pos = Number(sLoad.value) / 100;
      oVol.textContent = Math.round(vol * 100) + '%';
      oLoad.textContent = pos < 0.2 ? 'top' : pos > 0.8 ? 'bottom' : pos > 0.4 && pos < 0.6 ? 'mid-height' : pos < 0.5 ? 'upper part' : 'lower part';
      sim = create(NX, NY, vol, pos); it = 0; size(); draw();
      oStat.textContent = 'Step 0';
      timer = window.setTimeout(tick, 120);
    }
    sLoad.addEventListener('input', restart); sVol.addEventListener('input', restart);
    again.addEventListener('click', restart);
    window.addEventListener('resize', function () { if (sim) { size(); draw(); } });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); restart(); } }, { threshold: 0.2 });
      io.observe(box);
    } else { restart(); }
  });
})(typeof window !== 'undefined' ? window : globalThis);
