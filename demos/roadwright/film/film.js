/* Roadwright, the film. Every scene is a function of its own second, so that one can stop, go back and jump at will. */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s), stage = $("#stage"), scenesEl = $("#scenes"), capEl = $("#cap"), capH = $("#cap h2"), capP = $("#cap p");
  const el = (tag, cls, html, par) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (par) par.appendChild(e); return e; };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = u => { u = clamp(u); return u * u * (3 - 2 * u); }, ramp = (t, a, d = .6) => ease((t - a) / d), lerp = (a, b, u) => a + (b - a) * u;
  const nf = (v, d = 0) => Number(v).toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }), gbp = v => "£" + nf(v);
  const NS = "http://www.w3.org/2000/svg";
  const sv = (tag, at, par, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; if (par) par.appendChild(e); return e; };
  const show = (e, v) => { e.style.opacity = v; };
  const tipOn = (e, t) => { e.dataset.tip = t; e.style.pointerEvents = "all"; };
  const clips = D.clips, M = (n, k) => { const m = (clips[n].marks || []).find(q => q[0] === k); return m ? m[1] : 0; };
  const GREY = "fill:#78827b", SOFT = "fill:#a9b2ac", BLUE = "#338ced", ORANGE = "#e76624";

  /* ---------- the pieces scenes are made of */
  const video = (par, name) => { const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = name === "opening" ? "auto" : "metadata"; v.src = "film/media/" + name + ".mp4"; par.appendChild(v); return v; };
  function scenic(name, label, dur, cues, make, tick) {
    return { name, label, dur: dur || clips[name].s, cues, build(r) { this.video = video(el("div", "full shade", null, r), name); if (make) make.call(this, r); }, update(t) { if (tick) tick.call(this, t); } };
  }
  /* the program in a frame, with a camera over it: keys of [second, x, y, scale] in the window's own pixels */
  function screen(name, label, cues, zoom, tag) {
    return {
      name, label, dur: clips[name].s, cues, ui: true,
      build(r) { const f = el("div", "screen", null, r); this.in = el("div", "in", null, f); this.video = video(this.in, name); if (tag) el("div", "tag", tag, r); },
      update(t) {
        let i = 0; while (i < zoom.length - 1 && t >= zoom[i + 1][0]) i++;
        const a = i ? zoom[i - 1] : zoom[0], b = zoom[i], u = ease((t - b[0]) / 1.1), s = Math.exp(lerp(Math.log(a[3]), Math.log(b[3]), u)), x = lerp(a[1], b[1], u), y = lerp(a[2], b[2], u);
        this.in.style.transform = `translate(${clamp(800 - x * s, 1600 * (1 - s), 0)}px,${clamp(450 - y * s, 900 * (1 - s), 0)}px) scale(${s})`;
      }
    };
  }

  /* ---------- the laser points, live */
  let cloud = null;
  const PATH = [[0, 4750, 0, 0, 72, 44, 9900], [7, 3650, 0, 0, 38, 30, 2500], [14, 3845, 0, 0, -8, 25, 760], [20.5, 4800, 0, 0, 6, 19, 380], [24.5, 5950, 0, 0, 26, 24, 560], [29, 6330, 0, 0, 34, 22, 470], [38, 5180, 0, 2, 22, 17, 300]];
  const cloudScene = {
    name: "cloud", label: "Laser points", dur: 38,
    cues: [[.3, 7, "This part is not a video. These are the laser points themselves", "Environment Agency airborne laser scan, 2018, drawn live by the browser. Drag with the mouse to turn it."],
      [7, 14, "Along 9.5 km, every point has a position, a class and an intensity", "Noise removed, then thinned: points at least 0.5 m apart within 40 m of the road, 1.2 m beyond."],
      [14, 21, "By intensity: asphalt is dark, grass is bright", "Intensity is the strength of the returned pulse, as the instrument read it. No image is laid over the points."],
      [21, 30, "By height against the road: orange is above, blue is below", "The orange length is a cutting 18 m deep. Beyond chainage (ch) 6,200 m the road runs on embankment."],
      [31, 38, "This overbridge is at ch 5,308 m", "Next, the same view inside the program."]],
    build(r) {
      this.c = el("canvas", null, null, r); this.c.id = "gl"; el("div", "foot", null, r); this.want = this.from = 0; this.mix = 1;
      this.n = $("b", el("div", "count", "<b>0</b><span>laser points in this corridor</span>", r));
      this.key = el("div", "key", null, r); this.k = -1;
      const f = this.free = el("div", "free", null, r);
      [["Class", 0], ["Intensity", 1], ["Height against road", 2]].forEach(([t, m]) => { const b = el("button", null, t, f); b.onclick = () => this.turn(m); b.dataset.m = m; });
      el("button", "go", "Go on", f).onclick = () => play();
      const c = this.c; let last = null;
      c.addEventListener("pointerdown", e => { if (!cloud || !cloud.ready) return; c.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY, e.button || e.shiftKey]; this.take(); });
      c.addEventListener("pointermove", e => {
        if (!last) return; const dx = e.clientX - last[0], dy = e.clientY - last[1], q = cloud.cam; last[0] = e.clientX; last[1] = e.clientY;
        if (last[2]) { const s = q.dist * .0011, y = q.yaw * Math.PI / 180; q.tx += (Math.cos(y) * dx - Math.sin(y) * dy) * s; q.ty += (-Math.sin(y) * dx - Math.cos(y) * dy) * s; }
        else { q.yaw += dx * .25; q.pitch = clamp(q.pitch + dy * .2, 1, 89); }
      });
      c.addEventListener("pointerup", () => { last = null; }); c.addEventListener("contextmenu", e => e.preventDefault());
      c.addEventListener("wheel", e => { if (cur() !== this || !cloud || !cloud.ready) return; e.preventDefault(); this.take(); cloud.cam.dist = clamp(cloud.cam.dist * Math.exp(e.deltaY * .0012), 30, 14000); }, { passive: false });
    },
    turn(m) { if (m !== this.want) { this.from = this.want; this.want = m; this.mix = 0; } },
    take() { if (!this.held) { this.held = true; pause(); stage.classList.add("isfree"); } },
    release() { this.held = false; stage.classList.remove("isfree"); },
    legend(m) {
      if (this.k === m) return; this.k = m; const C = cloud.classes, row = (c, t, n) => `<div><i style="background:${c}"></i>${t}<span class="num">${nf(n)}</span></div>`;
      this.key.innerHTML = m === 0 ? row("#ccbda3", "Ground", C[2]) + row("#8fb86b", "Low vegetation", C[3]) + row("#549e5c", "Medium vegetation", C[4]) + row("#1f784f", "High vegetation", C[5]) + row("#ed7538", "Buildings and decks", C[6]) + row("#9ea19e", "Unclassified", C[1])
        : m === 1 ? `<div class="ramp" style="background:linear-gradient(90deg,#131518,#f7f5eb)"></div><div class="ends"><span>Weak return</span><span>Strong return</span></div>`
          : `<div class="ramp" style="background:linear-gradient(90deg,#338cf2,#808280,#f27324)"></div><div class="ends"><span>12 m below</span><span>Road</span><span>12 m above</span></div>`;
    },
    update(t) {
      const q = cloud, w8 = $("#wait"); if (q && !q.ok) return;
      w8.style.display = q && q.ready ? "none" : "block"; if (!q || !q.ready) { w8.textContent = "Reading the laser points " + Math.round((q && q.progress || 0) * 100) + "%"; return; }
      this.n.textContent = nf(Math.round(q.n * ease(t / 3.2)));
      if (!this.held) { q.cam = q.path(PATH, t); const b = [14, 21, 30].filter(v => t >= v).pop(); [this.from, this.want] = { 14: [0, 1], 21: [1, 2], 30: [2, 0] }[b] || [0, 0]; this.mix = b ? clamp((t - b) / .9) : 1; }
      else this.mix = Math.min(1, this.mix + .04); q.m0 = this.from; q.m1 = this.want; q.mix = ease(this.mix); this.legend(this.mix < .5 ? this.from : this.want);
      this.free.querySelectorAll("[data-m]").forEach(b => b.classList.toggle("sel", +b.dataset.m === this.want));
      const w = Math.round(Math.min(2560, 1920 * scale * Math.min(window.devicePixelRatio || 1, 1.5))); q.size(w, Math.round(w * 9 / 16)); q.draw();
    }
  };

  /* ---------- measured from the points */
  const CL = { 1: "#9ea19e", 2: "#ccbda3", 3: "#8fb86b", 4: "#549e5c", 5: "#2f9463", 6: "#ed7538" };
  const sectionScene = {
    name: "section", label: "Measured", dur: 33, cues: [],
    build(r) {
      const S = D.section, p = this.a = el("div", "paper", null, r);
      el("div", "lead", "Measuring a slope from the laser points", p); el("div", "sublead", `Cross-section at ch ${nf(S.ch)} m, points within 2.5 m either side. Same scale both ways; the height is not stretched.`, p);
      const W = 1728, H = 640, g = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "margin-top:26px" }, p), x0 = -19, x1 = 68, k = W / (x1 - x0), X = v => (v - x0) * k, Y = v => H - 120 - v * k;
      for (let v = 0; v <= 15; v += 5) { sv("line", { x1: 0, x2: W, y1: Y(v), y2: Y(v), stroke: "#222925" }, g); sv("text", { x: 0, y: Y(v) - 8, "font-size": 21, class: "n", style: GREY }, g, (v ? "+" + v : "0") + " m"); }
      this.pts = sv("g", {}, g);
      S.pts.filter(q => q[0] > x0 && q[0] < x1 && q[1] > -4 && q[1] < 17).forEach(q => { const c = sv("circle", { cx: X(q[0]), cy: Y(q[1]), r: q[2] === 2 ? 4.2 : 3.4, fill: CL[q[2]] || CL[1], opacity: q[2] === 2 ? 1 : .75 }, this.pts); c._x = (q[0] - x0) / (x1 - x0); });
      this.road = sv("g", {}, g); [["Northbound", -9], ["Southbound", 9]].forEach(q => sv("text", { x: X(q[1]), y: Y(0) + 52, "text-anchor": "middle", "font-size": 25, style: SOFT }, this.road, q[0]));
      const [a0, h0, a1, h1] = S.two, R = 250, an = Math.atan2(h1 - h0, a1 - a0); this.ang = sv("g", {}, g);
      sv("line", { x1: X(a0), y1: Y(h0), x2: X(a1), y2: Y(h1), stroke: BLUE, "stroke-width": 5, "stroke-linecap": "round" }, this.ang);
      sv("line", { x1: X(a0), y1: Y(h0), x2: X(a0) + 330, y2: Y(h0), stroke: BLUE, "stroke-width": 2, "stroke-dasharray": "7 7" }, this.ang);
      sv("path", { d: `M${X(a0) + R},${Y(h0)} A${R},${R} 0 0 0 ${X(a0) + R * Math.cos(an)},${Y(h0) - R * Math.sin(an)}`, fill: "none", stroke: BLUE, "stroke-width": 3 }, this.ang);
      sv("text", { x: X(a0) + R + 22, y: Y(h0) - 30, "font-size": 54, class: "n" }, this.ang, S.this[1].toFixed(1) + "°");
      [[a0, h0, "20% of the height", 46, 14, "start"], [a1, h1, "80% of the height", -26, -18, "end"]].forEach(q => { sv("circle", { cx: X(q[0]), cy: Y(q[1]), r: 10, fill: BLUE, stroke: "#0f1311", "stroke-width": 3 }, this.ang); sv("text", { x: X(q[0]) + q[4], y: Y(q[1]) + q[3], "text-anchor": q[5], "font-size": 24 }, this.ang, q[2]); });
      this.hi = sv("g", {}, g); const hx = X(64.5), yt = Y(S.this[0]);
      sv("line", { x1: hx, x2: hx, y1: Y(0), y2: yt, stroke: "#eef1ed", "stroke-width": 2 }, this.hi); [Y(0), yt].forEach(y => sv("line", { x1: hx - 12, x2: hx + 12, y1: y, y2: y, stroke: "#eef1ed", "stroke-width": 2 }, this.hi));
      sv("text", { x: hx - 18, y: (Y(0) + yt) / 2 + 10, "text-anchor": "end", "font-size": 34, class: "n" }, this.hi, S.this[0].toFixed(1) + " m");

      const q = this.b = el("div", "paper", null, r); el("div", "lead", "The same method, over the whole file", q); el("div", "sublead", "Values measured in the laser points, beside the values on record in the program.", q);
      const T = el("div", "three", null, q); T.style.marginTop = "44px"; this.f = [];
      const fig = (h, big, note) => { const f = el("div", "fig", `<h3>${h}</h3><div class="big">${big}</div>`, T), s = sv("svg", { width: 538, height: 300, viewBox: "0 0 538 300", style: "margin:20px 0 12px" }, f); el("p", null, note, f); this.f.push(f); return s; };
      { /* the angle of 30 profiles */
        const A = S.angles, s = fig("Slope angle", S.slope.slope_deg.toFixed(1) + "°<small>record " + S.record.slope_deg.toFixed(1) + "°</small>", `${S.slope.profiles} cross-sections, one every 10 m; the middle value. Slope height ${S.slope.height_m} m, as on record.`);
        const lo = 19, hi = 27, X = v => 60 + (v - A[0][0]) / (A[A.length - 1][0] - A[0][0]) * 460, Y = v => 252 - (v - lo) / (hi - lo) * 236;
        for (let v = 19; v <= 27; v += 2) { sv("line", { x1: 44, x2: 538, y1: Y(v), y2: Y(v), stroke: "#222925" }, s); sv("text", { x: 34, y: Y(v) + 7, "text-anchor": "end", "font-size": 19, class: "n", style: GREY }, s, v + "°"); }
        sv("line", { x1: 44, x2: 538, y1: Y(S.record.slope_deg), y2: Y(S.record.slope_deg), stroke: ORANGE, "stroke-width": 3, "stroke-dasharray": "9 7" }, s);
        A.forEach(v => tipOn(sv("circle", { cx: X(v[0]), cy: Y(clamp(v[1], lo, hi)), r: 6, fill: BLUE, stroke: "#0f1311", "stroke-width": 2 }, s), `ch ${nf(v[0])} m: ${v[1].toFixed(1)}°`));
        sv("text", { x: 50, y: 290, "font-size": 19, class: "n", style: GREY }, s, "5,400"); sv("text", { x: 530, y: 290, "text-anchor": "end", "font-size": 19, class: "n", style: GREY }, s, "5,700 m");
        sv("circle", { cx: 176, cy: 284, r: 6, fill: BLUE }, s); sv("text", { x: 190, y: 290, "font-size": 19, style: SOFT }, s, "points"); sv("line", { x1: 276, x2: 312, y1: 284, y2: 284, stroke: ORANGE, "stroke-width": 3, "stroke-dasharray": "9 7" }, s); sv("text", { x: 320, y: 290, "font-size": 19, style: SOFT }, s, "record");
      }
      { /* what is left of the plane of a carriageway */
        const L = D.lane, s = fig("Carriageway surface", L.sd.toFixed(0) + " mm<small>spread of points</small>", `A plane fitted to ${nf(L.n)} points over 100 m. Gradient ${L.gradient.toFixed(2)}%, record ${L.record.toFixed(2)}%; crossfall ${L.crossfall}%.`);
        const w = 5, B = {}; L.res.forEach(v => { const b = Math.floor(v / w) * w; B[b] = (B[b] || 0) + 1; }); const ks = Object.keys(B).map(Number), m = Math.max(...Object.values(B)), X = v => 269 + v / 50 * 255;
        sv("line", { x1: 8, x2: 530, y1: 252, y2: 252, stroke: "#474747" }, s);
        ks.forEach(b => { const h = B[b] / m * 222; tipOn(sv("rect", { x: X(b) + 1, width: X(b + w) - X(b) - 2, y: 252 - h, height: h, fill: BLUE, rx: 3 }, s), `${b} to ${b + w} mm: ${nf(B[b])} points`); });
        [-40, -20, 0, 20, 40].forEach(v => sv("text", { x: X(v), y: 290, "text-anchor": "middle", "font-size": 19, class: "n", style: GREY }, s, (v > 0 ? "+" : "") + v)); sv("text", { x: 538, y: 20, "text-anchor": "end", "font-size": 19, style: SOFT }, s, "distance from the fitted plane, mm");
      }
      { /* the deck */
        const K = D.deck, s = fig("Deck level", K.level.toFixed(2) + " m<small>record " + K.record.toFixed(2) + " m</small>", `Overbridge at ch 5,308 m. Middle value of ${K.n} points on the deck, parapets left out.`);
        const lo = 69.6, hi = 72, w = .1, B = {}; K.z.forEach(v => { if (v >= lo && v < hi) { const b = Math.floor((v - lo) / w + 1e-6); B[b] = (B[b] || 0) + 1; } }); const m = Math.max(...Object.values(B)), Y = v => 280 - (v - lo) / (hi - lo) * 262;
        [70, 71, 72].forEach(v => { sv("text", { x: 34, y: Y(v) + 7, "text-anchor": "end", "font-size": 19, class: "n", style: GREY }, s, v); sv("line", { x1: 44, x2: 538, y1: Y(v), y2: Y(v), stroke: "#222925" }, s); });
        Object.keys(B).map(Number).forEach(b => { const v = lo + b * w, y = Y(v + w), on = Math.abs(v + w / 2 - K.level) < .35; tipOn(sv("rect", { x: 46, y: y + 1, height: Y(v) - y - 2, width: Math.max(4, B[b] / m * 390), fill: on ? BLUE : "#46514b", rx: 3 }, s), `${v.toFixed(1)} to ${(v + w).toFixed(1)} m: ${B[b]} points`); });
        sv("line", { x1: 44, x2: 538, y1: Y(K.record), y2: Y(K.record), stroke: ORANGE, "stroke-width": 3, "stroke-dasharray": "9 7" }, s); sv("text", { x: 538, y: Y(K.record) + 28, "text-anchor": "end", "font-size": 19, style: SOFT }, s, "record"); sv("text", { x: 538, y: Y(71.42) + 6, "text-anchor": "end", "font-size": 19, style: SOFT }, s, "top of parapets"); sv("text", { x: 538, y: 298, "text-anchor": "end", "font-size": 19, style: SOFT }, s, "bar length: number of points");
      }
      this.note = el("div", "note", "<b>Note:</b> The values on record come from the Environment Agency 1 m terrain model; the laser points come from the same agency’s 2018 scan. Both share one origin, so the comparison shows that reading and calculation agree. It is not an independent survey. The spread reflects instrument noise and an uneven surface, not the absolute error.", r);
    },
    update(t) {
      const A = 1 - ramp(t, 14.2, .7), B = ramp(t, 14.8, .7); show(this.a, A); show(this.b, B); this.a.style.visibility = A > 0 ? "" : "hidden"; this.b.style.visibility = B > 0 ? "" : "hidden";
      const u = ease((t - .6) / 4.5) * 1.05; if (this.u !== u) { this.u = u; for (const c of this.pts.children) c.style.opacity = u > c._x ? "" : 0; }
      show(this.road, ramp(t, 2)); show(this.ang, ramp(t, 6)); show(this.hi, ramp(t, 8.5)); this.f.forEach((f, i) => show(f, ramp(t, 15.2 + i * 2.6, .8))); show(this.note, ramp(t, 23.5));
    }
  };

  /* ---------- the road with its clauses */
  const standards = scenic("standards", "Standards", 22, [], function (r) {
    const s = sv("svg", { width: 1920, height: 1080, viewBox: "0 0 1920 1080", style: "position:absolute;left:0;top:0;z-index:3" }, r); this.d = [];
    const dim = (a, b, txt, t0, v) => { const g = sv("g", {}, s); this.d.push({ a, b, t0, v, g, bar: sv("path", { stroke: "#fff", "stroke-width": 4, fill: "none" }, g), t: sv("text", { "text-anchor": "middle", "font-size": 34, class: "n", style: "paint-order:stroke;stroke:rgba(10,13,11,.75);stroke-width:7px" }, g, txt) }); };
    dim("l1a", "l1b", "3.65", 1); dim("l2a", "l2b", "3.70", 1.4); dim("l3a", "l3b", "3.65", 1.8); dim("hsa", "hsb", "3.30", 4.6); dim("h0", "h1", "6.41 m", 12.6, true);
    const c = el("div", "clauses", null, r); this.items = [[1, "Lane widths 3.65 / 3.70 / 3.65 m", "DMRB CD 127 cl. 2.2, Figure 2.1.1N1a"], [4.6, "Hard shoulder 3.30 m", "CD 127 cl. 2.7"], [7.2, "Lane lines: 2 m mark, 7 m gap, 150 mm", "Traffic Signs Manual Chapter 5, Tables 2-2 and 7-3"], [9.9, "Barrier in the central reserve, H1", "CD 377 cl. 3.77; England national appendix E/1.5"], [12.6, "Headroom under the bridge 6.41 m", "CD 127 Table 4.1 requires 5.03 m. Laser data, ±0.5 m"]].map(q => { const e = el("div", null, `<b>${q[1]}</b><span>${q[2]}</span>`, c); e._t = q[0]; return e; });
    this.h = el("div", "lead", "Drawn to current UK standards, each dimension with its clause", r); Object.assign(this.h.style, { position: "absolute", left: "96px", bottom: "136px", zIndex: 4 });
    this.foot = el("div", "note", "Lane widths and markings follow the standard section. As-built drawings are not public, so the program labels them “Representative”.", r); this.foot.style.zIndex = 4; this.foot.style.color = "#d3dad5";
  }, function (t) {
    const A = clips.standards.anchors, f = clamp(Math.round((t < clips.standards.s ? this.video.currentTime : clips.standards.s) * 30), 0, clips.standards.n - 1), P = k => { const q = A[k][f]; return q && [q[0] * 1920, q[1] * 1080]; };
    this.d.forEach(o => {
      const a = P(o.a), b = P(o.b), v = ramp(t, o.t0, .7); if (!a || !b) return show(o.g, 0); show(o.g, v); const m = [lerp(a[0], b[0], v), lerp(a[1], b[1], v)];
      if (o.v) { o.bar.setAttribute("d", `M${a[0] - 12},${a[1]}h24M${a[0]},${a[1]}L${m[0]},${m[1]}m-12,0h24`); o.t.setAttribute("x", a[0] + 78); o.t.setAttribute("y", (a[1] + b[1]) / 2 + 12); }
      else { o.bar.setAttribute("d", `M${a[0]},${a[1] - 13}v26M${a[0]},${a[1]}L${m[0]},${m[1]}m0,-13v26`); o.t.setAttribute("x", (a[0] + b[0]) / 2); o.t.setAttribute("y", (a[1] + b[1]) / 2 - 22); }
    });
    this.items.forEach(e => show(e, ramp(t, e._t))); show(this.h, ramp(t, .2)); show(this.foot, ramp(t, 15.4));
  });

  /* ---------- the chain of one amount */
  const trace = {
    name: "trace", label: "One cost traced", dur: 34, cues: [],
    build(r) {
      const T = D.trace, p = el("div", "paper", null, r); p.style.bottom = "60px"; const sub = T.base + T.prelim + T.tm, P = T.parts;
      el("div", "lead", `How the program arrives at ${gbp(Math.round(T.mid / 1000))}k`, p); el("div", "sublead", `Need ${T.need.id}: resurfacing, southbound, ch 5,000–6,000 m. Every step has a public source.`, p);
      const W = 1728, s = sv("svg", { width: W, height: 660, viewBox: `0 0 ${W} 660`, style: "margin-top:40px" }, p), X = v => 620 + v / 215000 * 960; this.rows = []; this.X = v => v / 215000 * 960;
      const row = (i, name, txt, src, a, b, col, t0) => { const g = sv("g", {}, s), y = i * 106; sv("text", { x: 0, y: y + 30, "font-size": 28, "font-weight": 600 }, g, name); sv("text", { x: 0, y: y + 62, "font-size": 21, style: SOFT }, g, src); const bar = sv("rect", { x: X(a), y: y + 8, height: 40, width: 1, fill: col, rx: 4 }, g), f = sv("text", { x: X(b) + 14, y: y + 38, "font-size": 27, class: "n" }, g, txt); if (i && i < 4) sv("line", { x1: X(a), x2: X(a), y1: y - 58, y2: y + 8, stroke: "#46514b", "stroke-width": 2 }, g); this.rows.push({ g, bar, f, a, b, t0 }); tipOn(bar, `${name}: ${gbp(Math.round(b - a))}`); };
      row(0, "Quantity × rate", gbp(Math.round(T.base)), `11.00 m × 1,000 m = ${nf(T.qty)} m²; £${T.rate.toFixed(2)} per m²`, 0, T.base, BLUE, 1.2);
      row(1, "Preliminaries 6.13%", "+" + gbp(Math.round(T.prelim)), "Same return, as a share of construction cost", T.base, T.base + T.prelim, BLUE, 7.5);
      row(2, "Traffic management 15.27%", "+" + gbp(Math.round(T.tm)), "Same return, as a share of construction cost", T.base + T.prelim, sub, BLUE, 9.6);
      row(3, "Carried to September 2026 prices", "+" + gbp(Math.round(T.mid - sub)), `ONS price index ${T.index.base_avg.toFixed(1)} → ${T.index.latest}, × ${T.index.factor.toFixed(3)}`, sub, T.mid, BLUE, 12);
      row(4, "Total", gbp(Math.round(T.mid)), "", 0, T.mid, "#e9eeea", 16);
      const g = this.range = sv("g", {}, s), y = 536, XR = v => 620 + v / 350000 * 960;
      sv("line", { x1: XR(T.low), x2: XR(T.high), y1: y + 30, y2: y + 30, stroke: "#a9b2ac", "stroke-width": 6, "stroke-linecap": "round" }, g); sv("circle", { cx: XR(T.mid), cy: y + 30, r: 11, fill: "#e9eeea", stroke: "#0f1311", "stroke-width": 3 }, g);
      sv("text", { x: 0, y: y + 30, "font-size": 28, "font-weight": 600 }, g, "Low to high"); sv("text", { x: 0, y: y + 62, "font-size": 21, style: SOFT }, g, "Worked again with the return’s 10% and 90% rates"); [T.low, T.mid, T.high].forEach(q => sv("text", { x: XR(q), y: y + 74, "text-anchor": "middle", "font-size": 25, class: "n" }, g, gbp(Math.round(q / 1000)) + "k"));
      this.note = el("div", "note", `<b>Source of the rate:</b> Highways England, performance monitoring statements 2017–18, Statement F5.2. Planing £${P[0].row.p50}/m³ (middle value of ${P[0].row.schemes} schemes) plus surface course £${P[1].row.p50}/m³ (${P[1].row.schemes} schemes), 30 mm thick.<br><b>Limit:</b> these are published national figures for renewals, not contract rates for this road, so the program also gives a low and a high.`, r); this.note.style.bottom = "64px";
    },
    update(t) { this.rows.forEach(o => { show(o.g, ramp(t, o.t0)); o.bar.setAttribute("width", Math.max(1, this.X(o.b - o.a) * ramp(t, o.t0 + .3, 1.1))); show(o.f, ramp(t, o.t0 + 1)); }); show(this.range, ramp(t, 19.5)); show(this.note, ramp(t, 23)); }
  };

  const checks = {
    name: "check", label: "Checks and limits", dur: 30, cues: [],
    build(r) {
      const p = el("div", "paper", null, r); el("div", "lead", "Every number says what kind it is, and gaps stay gaps", p);
      const I = el("div", "ids", null, p); this.i = [["#00a888", "Measured", "Taken from the public laser data: slope height and angle, gradient, deck level, headroom."], [BLUE, "Public data", "Taken straight from official publications: traffic, collisions, flood zones, unit rates, price index, clauses of standards."], [ORANGE, "Representative", "Where no public record exists, a stated rule gives the value, marked “not an inspection result”. The condition of 927 of the 980 assets is of this kind."]].map(q => el("div", null, `<h3><i style="background:${q[0]}"></i>${q[1]}</h3><p>${q[2]}</p>`, I));
      const L = el("div", "limits", null, p); this.x = el("div", null, '<div class="big">3,828</div><p style="margin-top:16px">results, each worked out by two programs written separately and then compared. <b style="color:var(--ink)">None differ.</b></p>', L);
      this.u = el("ul", null, "<li><b>No inspection reports are public.</b> Condition scores can support decisions only after real inspection data is added.</li><li><b>Rates are national figures.</b> Where no public rate exists no amount is given; 12 needs are like this now.</li><li><b>The laser points are from 2018.</b> Later works and tree growth are not in them.</li>", L);
    },
    update(t) { this.i.forEach((e, i) => show(e, ramp(t, 1 + i * 2.4))); show(this.x, ramp(t, 9.5)); [...this.u.children].forEach((e, i) => show(e, ramp(t, 13 + i * 2.4))); }
  };

  const ending = {
    name: "end", label: "Sources", dur: 16, cues: [],
    build(r) {
      const p = el("div", "paper", null, r); el("div", "lead", "Sources", p); el("div", "sublead", "All public. The program’s Sources screen lists each one with its publisher, licence and date.", p);
      const S = [["Environment Agency", "LIDAR terrain model, 2018 laser points, flood zones"], ["Department for Transport", "Annual average daily flow, STATS19 collisions, road traffic projections 2022, TAG data book"], ["National Highways", "WebTRIS traffic data, DMRB standards, unit cost return 2017–18"], ["Office for National Statistics", "Construction output price index"], ["British Geological Survey", "Geology at 1:625,000"], ["Department for Energy Security and Net Zero", "Greenhouse gas conversion factors 2026"], ["OpenStreetMap contributors", "Route, bridge positions, building outlines, names of places and roads (ODbL)"], ["EOX / Copernicus Sentinel-2", "Colour of the land, 2016 (CC BY 4.0)"]];
      const g = el("div", "src", null, p); this.s = S.map(q => el("div", null, `${q[0]}<span>${q[1]}</span>`, g));
      this.note = el("div", "note", "All views of the program are recorded from the program itself. The laser points are drawn live by the browser. Dimensions and charts are added by this page.<br>Contains public sector information licensed under the Open Government Licence v3.0. Research prototype, indicative figures.", r);
    },
    update(t) { this.s.forEach((e, i) => show(e, ramp(t, .4 + i * .25))); show(this.note, ramp(t, 3)); }
  };

  /* ---------- the film */
  const R = 1354, rc = k => M("record", k), dr = k => M("drop", k), rs = k => M("result", k), pl = k => M("plan", k);
  const film = [
    scenic("opening", "Opening", 15, [], function (r) { this.t = el("div", "title", `<h1>Roadwright</h1><div class="a">Evidence-led investment planning for motorways</div><div class="b">M5 motorway, junctions 16 to 18, 9.5 km. Built from public survey and map data; the program renders every view. A research prototype.</div>`, r); }, function (t) { show(this.t, Math.min(ramp(t, 1.2, 1.2), 1 - ramp(t, 14.2, .7))); }),
    scenic("country", "Names on the map", 0, [[.2, 6.8, "Towns, places and roads carry their names", "Names from OpenStreetMap: 50 places, 479 roads and railways."], [6.8, 13.4, "Number plates in the colours of British signs", "Motorways on blue, primary routes on green, other A and B roads on white."], [13.4, 20.2, "The nearer the view, the more small roads are named", "Important names come first, and names never cover one another."]]),
    screen("places", "Find a place", [[.1, M("places", "fly"), "Type a place to find its length of road", "Hallen is nearest to the motorway at ch 6,650 m. The assets close by are listed below."], [M("places", "fly"), 99, "One click, and the view flies there", "Place, chainage and asset records go together."]], [[0, 800, 450, 1], [1.2, R, 260, 1.5], [M("places", "fly") + .3, 800, 450, 1]]),
    cloudScene,
    scenic("wipe", "Same view", 0, [[.2, 3.4, "The same view, inside the program", "First, the laser points."], [3.4, 11.5, "Laser points on the left, the model on the right", "The laser data sets the place and height of ground, slopes and trees, so the two sides meet."], [11.5, 17.6, "The bridge is placed from the public map, its deck level from the laser data", "Two separate sources, one place."], [17.6, 22.2, "No drawing of this bridge is public, so its type is illustrative", "What is known is drawn as it is. What is not known is labelled as illustrative."]]),
    sectionScene, standards,
    scenic("weather", "Rain", 0, [[.2, 2.6, "Light follows the date, the hour and the place", "Traffic density and the share of lorries follow official counts."], [2.6, 7.2, "Rain: the road turns wet and starts to reflect", "Vehicle lights come on as the sky darkens."], [7.2, 12.2, "Morning mist: shorter sight, low sun", "Weather changes only the picture, never a calculation."]]),
    screen("record", "Asset record", [[.1, rc("click"), "Click a length of lane", "Each part of the scene has its own asset record, 980 in all."], [rc("click"), rc("s1"), "From measurement to decision, on one line", "Scan, model, record, condition, need, cost, year."], [rc("s1"), rc("s2"), "Condition 3, stated as a representative value from a rule", "No survey is public, so it is not written as a finding."], [rc("s2"), rc("s3"), "The take-off shows its sum, so anyone can repeat it", "100 m × 3.65 m = 365 m². The width is from CD 127 cl. 2.2."], [rc("s3"), 99, "Last, the source, the licence and the date", "Each figure leads back to a public source or a stated rule."]],
      [[0, 800, 450, 1], [rc("click") + .6, R, 300, 1.75], [rc("s1") - .2, R, 560, 1.75]]),
    screen("drop", "Drop a file", [[.1, dr("drop"), "Drop a point cloud file onto the window", "An extract of the 2018 scan, 92,646 points."], [dr("drop"), dr("read") + 2.4, "The program reads, places, matches and measures it", "Its coordinates put it at ch 5,253–5,748 m, where it matches 61 assets."], [dr("read") + 2.4, dr("deck"), "Slopes and lanes are measured and set beside the record", "Where sections are too few or a slope is too low, it says so and does not use them."], [dr("deck"), 99, "No difference from the record, so no number changes", "The program proposes. Nothing counts until a person confirms."]],
      [[0, 800, 450, 1], [dr("drop") + 1.4, 690, 720, 1.6], [dr("read") + 3, R, 250, 1.75], [dr("measured") - .9, R, 395, 1.75], [dr("deck") - .9, R, 640, 1.75]]),
    screen("result", "Cost and needs", [[.1, rs("read"), "Now drop in an inspection table", "This table is an example made for the demonstration, and the file says so."], [rs("read"), rs("means"), "Three rows, each matched to its asset", "The overbridge and two lanes. The scores are worse, and the scene marks the places."], [rs("means"), rs("years"), "Condition, need, cost and budget together on the right", "Resurfacing moves from 2029/30 to 2026/27. A concrete repair at the bridge is added, £51k."], [rs("years"), rs("confirm"), "The ten-year budget is worked out as well", "Dark bars: years that change. Dashed outline: before the change."], [rs("confirm"), rs("register"), "A person confirms, then all figures are worked out again", "It can be withdrawn at any time, and the figures return as they were."], [rs("register"), 99, "The needs register follows", "Each line opens to its evidence."]],
      [[0, 800, 450, 1], [rs("read") + .5, R, 420, 1.6], [rs("means") - .6, R, 560, 1.75], [rs("register") - .8, 800, 450, 1]], "Example table, not an inspection result"),
    trace,
    screen("plan", "Ten-year plan", [[.1, pl("programme"), "Programme desk: the whole process on one page", "Needs come in on the left, the programme goes out on the right."], [pl("programme"), pl("cut"), "Ten years, each within its budget line", "Weights are set first, ranking follows. Click any block for the reason."], [pl("cut"), pl("outputs") - .9, "Cut the budget by a fifth, and the programme is set out again", "Orange outlines: schemes that moved, and those sent back to the pipeline."], [pl("outputs") - .9, pl("sources"), "Export a workbook, a PDF report or CSV", "Views for finance, asset delivery and partners."], [pl("sources"), 99, "Every source, line by line", "Publisher, licence, date, number of records."]],
      [[0, 800, 450, 1], [pl("cut") - 1, 930, 260, 1.22], [pl("outputs") - .8, 800, 450, 1]]),
    checks, ending
  ];
  const CH = [["Map", ["opening", "country", "places"]], ["Laser survey", ["cloud", "wipe", "section"]], ["Standards", ["standards", "weather"]], ["Assets and cost", ["record", "drop", "result", "trace"]], ["Plan", ["plan"]], ["Checks, sources", ["check", "end"]]];
  film.forEach(s => { s.root = el("div", "scene", null, scenesEl); s.build(s.root); });
  let total = 0; film.forEach(s => { s.at = total; total += s.dur; });

  /* ---------- the clock */
  let scale = 1, i = -1, t = 0, playing = false, started = false, last = 0, slow = .016; const cur = () => film[i];
  const mmss = v => Math.floor(v / 60) + ":" + String(Math.floor(v % 60)).padStart(2, "0"); $("#len").textContent = `${Math.floor(total / 60)} min ${Math.floor(total % 60)} s`;
  const vlen = s => clips[s.name].s;
  let asked = false, askCloud = () => { };
  function enter(k, sec) {
    askCloud();
    const s = film[k];
    if (k !== i) { const o = film[i]; if (o) { o.root.classList.remove("on"); o.root.style.opacity = 0; if (o.video) o.video.pause(); if (o.release) o.release(); } i = k; s.root.classList.add("on"); const n = film[k + 1]; if (n && n.video && n.video.readyState < 3) { n.video.preload = "auto"; n.video.load(); } }
    t = clamp(sec, 0, s.dur - .001); if (s.release) s.release(); $("#wait").style.display = "none";
    if (s.video) { try { s.video.currentTime = Math.min(t, vlen(s) - .04); } catch (e) { /* not there yet */ } if (playing && t < vlen(s)) s.video.play().catch(() => { }); }
    draw();
  }
  function seek(T) { T = clamp(T, 0, total - .01); let k = film.length - 1; while (k && film[k].at > T) k--; enter(k, T - film[k].at); }
  function play() { started = true; $("#start").style.display = "none"; let s = cur(); playing = true; if (!s || (i === film.length - 1 && t >= s.dur - .05)) return enter(0, 0); if (s.release) s.release(); if (s.video && t < vlen(s) - .05) s.video.play().catch(() => { }); poke(); }
  function pause() { playing = false; const s = cur(); if (s && s.video) s.video.pause(); poke(); }
  function draw() {
    const s = cur(); if (!s) return; s.update(t); s.root.style.opacity = Math.min(i ? ramp(t, 0, .45) : 1, i === film.length - 1 ? 1 : 1 - ramp(t, s.dur - .3, .3));
    const c = s.cues.find(q => t >= q[0] && t < q[1]), key = c ? c[2] : ""; if (capEl.dataset.k !== key) { capEl.dataset.k = key; if (c) { capH.textContent = c[2]; capP.textContent = c[3]; capEl.className = s.ui ? "ui" : ""; } }
    capEl.style.opacity = c && !s.held && started ? Math.min(ramp(t, c[0], .4), 1 - ramp(t, Math.min(c[1], s.dur) - .3, .3)) : 0;
    const T = s.at + t; $("#thin").style.width = T / total * 1920 + "px"; $("#ctl .t").textContent = s.label + "   " + mmss(T) + " / " + mmss(total); $("#pp").textContent = playing ? "Pause" : "Play"; segs.forEach((b, k) => { b.classList.toggle("now", k === i); if (k === i) CH.forEach(c => c.el.classList.toggle("now", c.el === b.parentNode.parentNode)); b.fill.style.width = (k < i ? 100 : k > i ? 0 : t / s.dur * 100) + "%"; });
  }
  function step(dt) {
    const s = cur();
    if (s.video && t < vlen(s) - .06) { const v = s.video; if (v.ended) t = vlen(s); else if (v.readyState >= 2 && !v.seeking) t = Math.max(t - .5, v.currentTime); if (v.paused && !v.ended) v.play().catch(() => { }); }
    else if (s === cloudScene && cloud && !cloud.ok) t = s.dur;                    /* no WebGL 2 here: the next scene shows the points as well */
    else if (s !== cloudScene || (cloud && cloud.ready)) t += dt;
    if (t >= s.dur - .02) { if (i < film.length - 1) return enter(i + 1, 0); t = s.dur - .01; pause(); }
  }
  function tick(now) {
    requestAnimationFrame(tick); if (innerWidth !== iw || innerHeight !== ih) fit(); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    if (i < 0) { const h = /^#t=([\d.]+)$/.exec(location.hash); if (h) { started = true; $("#start").style.display = "none"; return seek(+h[1]); } if (film[0].video.readyState >= 2) { enter(0, 0); show(film[0].t, 0); } return; }
    if (!started) return; if (playing) step(dt);
    if (cur() === cloudScene && cloud && cloud.ready) { slow = slow * .92 + dt * .08; if (slow > .036) cloud.quality = Math.max(.12, cloud.quality * .97); else if (slow < .021) cloud.quality = Math.min(1, cloud.quality * 1.01); }
    draw();
  }

  /* ---------- controls */
  CH.forEach(c => { c.el = el("div", "chap", `<span>${c[0]}</span><div></div>`, $("#segs")); const of = film.filter(s => c[1].includes(s.name)); c.el.style.flexGrow = of.reduce((a, s) => a + s.dur, 0); $("span", c.el).onclick = () => { started = true; $("#start").style.display = "none"; enter(film.indexOf(of[0]), 0); poke(); }; });
  const segs = film.map((s, k) => { const b = el("button", null, null, $("div", CH.find(c => c[1].includes(s.name)).el)); b.style.flexGrow = s.dur; b.fill = el("i", null, null, b); b.dataset.tip = s.label; b.setAttribute("aria-label", s.label); b.onclick = () => { started = true; $("#start").style.display = "none"; enter(k, 0); poke(); }; return b; });
  let hide = 0; function poke() { $("#bar").classList.add("show"); stage.style.cursor = ""; clearTimeout(hide); hide = setTimeout(() => { if (playing) { $("#bar").classList.remove("show"); stage.style.cursor = "none"; } }, 2200); }
  const fs = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => { }); };
  const nextOne = () => enter(Math.min(film.length - 1, i + 1), 0), prevOne = () => enter(Math.max(0, t > 2 ? i : i - 1), 0);
  $("#go").onclick = play; $("#gofs").onclick = () => { fs(); play(); }; $("#pp").onclick = () => playing ? pause() : play(); $("#fs").onclick = fs; $("#prev").onclick = prevOne; $("#next").onclick = nextOne;
  document.addEventListener("mousemove", e => { if (started && (e.movementX || e.movementY)) poke(); const q = e.target.closest && e.target.closest("[data-tip]"), p = $("#tip"); if (q) { p.textContent = q.dataset.tip; p.style.display = "block"; p.style.left = Math.min(innerWidth - 350, e.clientX + 14) + "px"; p.style.top = e.clientY + 16 + "px"; } else p.style.display = "none"; });
  scenesEl.addEventListener("click", e => { if (started && cur() !== cloudScene && !e.target.closest("button,[data-tip]")) playing ? pause() : play(); });
  document.addEventListener("keydown", e => {
    const k = e.key; if (k === "f" || k === "F") return fs(); if (!started) { if (k === " " || k === "Enter" || k === "PageDown") { e.preventDefault(); play(); } return; }
    if (k === " ") { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); playing ? pause() : play(); } else if (k === "ArrowRight") seek(cur().at + t + 5); else if (k === "ArrowLeft") seek(cur().at + t - 5);
    else if (k === "PageDown" || k === "ArrowDown") { e.preventDefault(); nextOne(); } else if (k === "PageUp" || k === "ArrowUp") { e.preventDefault(); prevOne(); } else if (k === "Home") enter(0, 0); else if (k === "End") enter(film.length - 1, 0);
  });
  let iw = 0, ih = 0; function fit() { iw = innerWidth; ih = innerHeight; scale = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `translate(${(innerWidth - 1920 * scale) / 2}px,${(innerHeight - 1080 * scale) / 2}px) scale(${scale})`; } addEventListener("resize", fit); fit();

  /* the points are a large file: fetched once the film starts */
  askCloud = () => { if (asked) return; asked = true; const sc = document.createElement("script"); sc.src = "film/data/cloud.js"; sc.onload = () => { cloud = new Cloud(cloudScene.c, D.cloud); cloud.classes = D.cloud.classes; if (cloud.ok) cloud.load(); }; document.body.appendChild(sc); };
  window.FILM = { film, seek, play, pause, enter, get cloud() { return cloud; }, get t() { return cur() ? cur().at + t : 0; }, get playing() { return playing; }, total };
  requestAnimationFrame(tick);
})();
