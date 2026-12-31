// Site plan: satellite-style top-down render (from the 3D model) + annotation overlay + live truck.
(function (global) {
  'use strict';
  const D = global.SITE_DATA;
  const NS = 'http://www.w3.org/2000/svg';
  const VB = (() => { const h = D.DP + 210, w = h * 1080 / 905, cx = (D.X0 + D.X1) / 2; return [cx - w / 2, -(D.DP + 90), w, h]; })();            // svg units = feet; svg y = -plan y
  const WIN = { x0: VB[0], x1: VB[0] + VB[2], y0: -(VB[1] + VB[3]), y1: -VB[1] };
  const P = (p) => `${(+p[0]).toFixed(1)},${(-p[1]).toFixed(1)}`;
  const path = (a, close) => 'M' + a.map(P).join(' L') + (close ? ' Z' : '');
  function plineAt(pl, y) { for (let i = 1; i < pl.length; i++) { const a = pl[i - 1], b = pl[i]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); } return null; }
  function text(x, y, s, cls, extra) { return `<text x="${x}" y="${-y}" class="${cls}" ${extra || ''}>${s}</text>`; }

  function build(el) {
    const o = [];
    o.push(`<svg xmlns="${NS}" viewBox="${VB.join(' ')}" class="plan" preserveAspectRatio="xMidYMid meet">`);
    o.push(`<defs>
      <clipPath id="cVB"><rect id="cVBr" x="${VB[0]}" y="${VB[1]}" width="${VB[2]}" height="${VB[3]}"/></clipPath>
      <radialGradient id="gLed"><stop offset="0" stop-color="#ff3a2a" stop-opacity="1"/><stop offset="1" stop-color="#ff3a2a" stop-opacity="0"/></radialGradient>
      <linearGradient id="gCone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7fd8ff" stop-opacity=".30"/><stop offset="1" stop-color="#7fd8ff" stop-opacity="0"/></linearGradient>
      <linearGradient id="gRoof" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9dadb"/><stop offset=".5" stop-color="#f4f4f3"/><stop offset="1" stop-color="#cfd0d1"/></linearGradient>
      <marker id="mIn" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ff5623"/></marker>
      <marker id="mOut" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#2aa3ff"/></marker>
      <filter id="fSh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="2.2" dy="1.6" stdDeviation="1.2" flood-color="#000" flood-opacity=".38"/></filter>
    </defs><g clip-path="url(#cVB)">`);
    o.push(`<rect x="${VB[0]}" y="${VB[1]}" width="${VB[2]}" height="${VB[3]}" class="base-bg"/>`);
    o.push(`<image id="baseImg" x="${VB[0]}" y="${VB[1]}" width="${VB[2]}" height="${VB[3]}" preserveAspectRatio="none" href=""/>`);
    o.push(`<image id="zoomImg" x="0" y="0" width="1" height="1" preserveAspectRatio="none" href="" style="display:none"/>`);   // sharper detail, rendered for the zoomed-in area
    // annotations
    o.push(`<path d="${path(D.boundary, true)}" class="prop"/>`);
    const S = global.SiteSim.paths; const thinP = (pp, k) => pp.p.filter((_, i) => i % k === 0).concat([pp.p[pp.p.length - 1]]);
    o.push(`<g class="routes"><path d="${path(thinP(S.inbound, 6).filter(p => p[0] > -230))}" class="route route-in" marker-end="url(#mIn)"/>`);
    o.push(`<path d="${path(thinP(S.reverse, 6))}" class="route route-rev" marker-end="url(#mIn)"/>`);
    o.push(`<path d="${path(thinP(S.orangeShop, 4))}" class="route route-in" marker-end="url(#mIn)"/>`);
    o.push(`<path d="${path(thinP(S.blueShop, 4))}" class="route route-out" marker-end="url(#mOut)"/>`);
    o.push(`<path d="${path(thinP(S.blueRev, 4))}" class="route route-rev route-rev-b" marker-end="url(#mOut)"/>`);
    if (S.blueBack) o.push(`<path d="${path(thinP(S.blueBack, 4))}" class="route route-rev route-rev-b" marker-end="url(#mOut)"/>`);
    o.push(`<path d="${path(thinP(S.outbound, 6).filter(p => p[0] < 900))}" class="route route-out" marker-end="url(#mOut)"/></g>`);
    // cameras (coverage cones at night + blinking LEDs)
    const cams = [];
    D.cams.forEach(([x, y, z, yaw], i) => { cams.push(`<g transform="translate(${x} ${-y}) rotate(${yaw - 90})"><path d="M0,0 L70,-26 A75,75 0 0 1 70,26 Z" class="cam-cone"/><circle cx="2.4" cy="0" r="3.4" fill="url(#gLed)" class="led" style="animation-delay:${(-i * 0.37).toFixed(2)}s"/></g>`); });
    o.push(`<g class="cams">${cams.join('')}</g>`);
    // live trucks (top view): two trailers each for the orange and blue trucks, two tractors
    o.push(`<g id="fleet" filter="url(#fSh)"><g id="tr_orange" style="display:none"><rect x="-4.25" y="-53" width="8.5" height="53" rx=".6" fill="url(#gRoof)" stroke="#9a9b9c" stroke-width=".35"/>${Array.from({ length: 12 }, (_, i) => `<line x1="-4.1" x2="4.1" y1="${-3 - i * 4.2}" y2="${-3 - i * 4.2}" class="roofrib"/>`).join('')}</g><g id="tr_orangeTrl" style="display:none"><rect x="-4.25" y="-53" width="8.5" height="53" rx=".6" fill="url(#gRoof)" stroke="#9a9b9c" stroke-width=".35"/>${Array.from({ length: 12 }, (_, i) => `<line x1="-4.1" x2="4.1" y1="${-3 - i * 4.2}" y2="${-3 - i * 4.2}" class="roofrib"/>`).join('')}</g><g id="tr_blue" style="display:none"><rect x="-4.25" y="-53" width="8.5" height="53" rx=".6" fill="url(#gRoof)" stroke="#9a9b9c" stroke-width=".35"/>${Array.from({ length: 12 }, (_, i) => `<line x1="-4.1" x2="4.1" y1="${-3 - i * 4.2}" y2="${-3 - i * 4.2}" class="roofrib"/>`).join('')}</g><g id="tr_blueTrl" style="display:none"><rect x="-4.25" y="-53" width="8.5" height="53" rx=".6" fill="url(#gRoof)" stroke="#9a9b9c" stroke-width=".35"/>${Array.from({ length: 12 }, (_, i) => `<line x1="-4.1" x2="4.1" y1="${-3 - i * 4.2}" y2="${-3 - i * 4.2}" class="roofrib"/>`).join('')}</g><g id="cab_orange" style="display:none"><rect x="-4" y="-16.3" width="8" height="22.6" rx="1.4" fill="#d9481c" stroke="#7a2a10" stroke-width=".35"/><rect x="-3.6" y="-9.6" width="7.2" height="2.0" rx=".5" fill="#1d2630"/><rect x="-3.2" y="-16" width="6.4" height="5.6" rx="1" fill="#c43f17"/><rect x="-3.9" y="-2" width="7.8" height="8" rx="1" fill="#b83a14"/></g><g id="cab_blue" style="display:none"><rect x="-4" y="-16.3" width="8" height="22.6" rx="1.4" fill="#21477e" stroke="#10223e" stroke-width=".35"/><rect x="-3.6" y="-9.6" width="7.2" height="2.0" rx=".5" fill="#1d2630"/><rect x="-3.2" y="-16" width="6.4" height="5.6" rx="1" fill="#1c3d6c"/><rect x="-3.9" y="-2" width="7.8" height="8" rx="1" fill="#183660"/></g><g id="bm_orange" style="display:none"><path d="M -2.8,-16 L -10,-64 L 2,-64 Z" class="beam"/><path d="M 2.8,-16 L -2,-64 L 10,-64 Z" class="beam"/></g><g id="bm_blue" style="display:none"><path d="M -2.8,-16 L -10,-64 L 2,-64 Z" class="beam"/><path d="M 2.8,-16 L -2,-64 L 10,-64 Z" class="beam"/></g></g>`);
    // labels
    o.push(`<g class="row-labels">${D.rows.map(r => text((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2 - 5, String(r.n), 'lbl-row')).join('')}</g>`);
    if (D.aisles) o.push(D.aisles.map(a => text(a[0], a[1], a[2], 'lbl-aisle')).join(''));
    else o.push(text(190, 116, "60' DRIVE AISLE", 'lbl-aisle') + text((D.X0 + D.X1) / 2, 326, "60' DRIVE AISLE", 'lbl-aisle') + (D.rows.length > 5 ? text((D.X0 + D.X1) / 2, 536, "60' DRIVE AISLE", 'lbl-aisle') : ''));
    if (D.existing) o.push(D.existing.map(b => text((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2 + 4, 'EXISTING', 'lbl-pemb') + text((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2 - 8, 'BUILDING', 'lbl-pemb')).join(''));
    else o.push(text((D.pemb.x0 + D.pemb.x1) / 2, (D.pemb.y0 + D.pemb.y1) / 2 - 4, 'PEMB', 'lbl-pemb'));
    o.push(text(323, 30, 'OPEN ENTRY', 'lbl-gate', 'text-anchor="start"'));
    if (D.detention.length) { const dc = D.detention.reduce((s, p) => [s[0] + p[0] / D.detention.length, s[1] + p[1] / D.detention.length], [0, 0]);
    o.push(text(dc[0], dc[1] + 2, 'DETENTION', 'lbl-det') + text(dc[0], dc[1] - 11, D.stats.detAc.toFixed(2) + ' AC', 'lbl-det-sub')); }
    o.push(text((D.X0 + D.X1) / 2 - 260, -44, 'PUBLIC STREET', 'road-label') + text((D.X0 + D.X1) / 2 + 260, -44, 'PUBLIC STREET', 'road-label'));
    // frontage dimension
    if (D.site !== 'photo') { const fx0 = D.front ? D.front[0] : D.X0, fx1 = D.front ? D.front[1] : D.X1;
      o.push(`<g class="dim"><line x1="${fx0}" y1="10" x2="${fx1}" y2="10"/><line x1="${fx0}" y1="4" x2="${fx0}" y2="16"/><line x1="${fx1}" y1="4" x2="${fx1}" y2="16"/></g>`);
      o.push(`<text x="${(fx0 + fx1) / 2}" y="23.5" class="dim-t">${Math.round(fx1 - fx0)}' FRONTAGE</text>`); }
    if (D.site !== 'photo') o.push(`<g class="dim"><line x1="${D.X1 + 14}" y1="0" x2="${D.X1 + 14}" y2="${-D.DP}"/><line x1="${D.X1 + 8}" y1="0" x2="${D.X1 + 20}" y2="0"/><line x1="${D.X1 + 8}" y1="${-D.DP}" x2="${D.X1 + 20}" y2="${-D.DP}"/></g>`);
    if (D.site !== 'photo') o.push(`<text class="dim-t" transform="translate(${D.X1 + 27} ${-D.DP / 2}) rotate(90)">${Math.round(D.DP)}' DEPTH</text>`);
    // north arrow + scale
    o.push(`<g transform="translate(${VB[0] + VB[2] - 45} ${VB[1] + 52})" class="north"><circle r="20"/><path d="M0,-14 L6.5,7 L0,2.5 L-6.5,7 Z"/><text y="-26">N</text></g>`);
    o.push(`<g transform="translate(${VB[0] + 30} ${VB[1] + 32})" class="scale"><rect x="-8" y="-10" width="226" height="34" rx="5" class="scale-bg"/><rect x="0" y="0" width="50" height="5" class="s1"/><rect x="50" y="0" width="50" height="5" class="s2"/><rect x="100" y="0" width="100" height="5" class="s1"/><text x="0" y="17">0</text><text x="50" y="17">50</text><text x="100" y="17">100</text><text x="200" y="17">200 FT</text></g>`);
    o.push('</g></svg>');
    el.innerHTML = `<div class="plan-loading" id="planLoading"><span></span>Rendering site plan…</div>` + o.join('');
    return {
      svg: el.querySelector('svg'), img: el.querySelector('#baseImg'), zimg: el.querySelector('#zoomImg'), loading: el.querySelector('#planLoading'),
      q: (s) => el.querySelector(s),
      cache: {}
    };
  }

  // the drawn area: the site rectangle grown to cover the whole fitted view (so no empty border shows)
  function baseWin(h) {
    let x0 = VB[0], y0 = VB[1], x1 = VB[0] + VB[2], y1 = VB[1] + VB[3];
    const F = h.z && h.z.full;
    if (F) { x0 = Math.min(x0, F.x); y0 = Math.min(y0, F.y); x1 = Math.max(x1, F.x + F.w); y1 = Math.max(y1, F.y + F.h); }
    const m = 0.015 * Math.max(x1 - x0, y1 - y0); x0 -= m; y0 -= m; x1 += m; y1 += m;
    const q = (v) => Math.round(v / 10) * 10;                         // round so small resizes reuse the same picture
    return { x: q(x0) - 10, y: q(y0) - 10, w: q(x1 - x0) + 20, h: q(y1 - y0) + 20 };
  }
  function setBase(h, renderer, night) {
    h.baseCtx = { renderer, night };
    const B = baseWin(h), key = (night ? 'n' : 'd') + [B.x, B.y, B.w, B.h].join(',');
    const apply = (url) => {
      h.img.setAttribute('x', B.x); h.img.setAttribute('y', B.y); h.img.setAttribute('width', B.w); h.img.setAttribute('height', B.h);
      const r = h.svg.querySelector('#cVBr'); if (r) { r.setAttribute('x', B.x); r.setAttribute('y', B.y); r.setAttribute('width', B.w); r.setAttribute('height', B.h); }
      h.img.setAttribute('href', url); h.loading.style.display = 'none'; h.baseKey = key; };
    if (h.baseKey === key) return;
    if (h.cache[key]) return apply(h.cache[key]);
    h.loading.style.display = 'flex';
    clearTimeout(h.baseTimer);
    h.baseTimer = setTimeout(() => {
      try {
        const dens = 1728 / VB[2], cap = renderer.lowPower ? 2048 : 3200;   // same sharpness as before, capped for big screens
        let pw = Math.round(B.w * dens), ph = Math.round(B.h * dens); const sc = Math.min(1, cap / Math.max(pw, ph)); pw = Math.round(pw * sc); ph = Math.round(ph * sc);
        const url = renderer.renderTop({ x0: B.x, x1: B.x + B.w, y0: -(B.y + B.h), y1: -B.y }, pw, ph, night);
        h.cache[key] = url; apply(url);
      } catch (e) { console.error(e); h.loading.textContent = 'Plan render unavailable on this device'; }
    }, 30);
  }

  function update(h, pose, arm, night, veh) {
    if (!h) return;
    const deg = (r) => r * 180 / Math.PI;
    if (!h.els) { h.els = {}; for (const id of ['tr_orange', 'tr_orangeTrl', 'tr_blue', 'tr_blueTrl', 'cab_orange', 'cab_blue', 'bm_orange', 'bm_blue']) h.els[id] = h.q('#' + id); }
    const seen = {};
    const P = (D.existing ? D.existing[0] : D.pemb), inside = (fw) => fw[0] > P.x0 && fw[0] < P.x1 && fw[1] > P.y0 + 4 && fw[1] < P.y1 - 4;   // under the PEMB roof
    for (const v of (veh || [])) {
      const op = String(Math.max(0, Math.min(1, v.fade == null ? 1 : v.fade)));
      if (v.trailer) { const e = h.els['tr_' + v.id]; seen['tr_' + v.id] = 1; e.style.display = ''; e.style.opacity = op;
        e.setAttribute('transform', `translate(${v.trailer.rear[0].toFixed(2)} ${(-v.trailer.rear[1]).toFixed(2)}) rotate(${deg(v.trailer.heading).toFixed(2)})`); }
      if (v.tractor && !inside(v.tractor.fw)) { const ct = `translate(${v.tractor.fw[0].toFixed(2)} ${(-v.tractor.fw[1]).toFixed(2)}) rotate(${deg(v.tractor.heading).toFixed(2)})`;
        const c = h.els['cab_' + v.id], b = h.els['bm_' + v.id]; seen['cab_' + v.id] = 1; c.style.display = ''; c.style.opacity = op; c.setAttribute('transform', ct);
        if (night && v.lights && v.lights.moving && !v.lights.reversing) { seen['bm_' + v.id] = 1; b.style.display = ''; b.style.opacity = op; b.setAttribute('transform', ct); } }
    }
    for (const id in h.els) if (!seen[id]) h.els[id].style.display = 'none';
  }
  // ---------- zoom & pan (wheel / pinch / drag / double-click / buttons) ----------
  function attachZoom(h, el, opt) {
    const svg = h.svg; svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const Z = h.z = { full: null, view: null, anim: null, tileKey: '', tileTimer: 0, opt };
    const ui = document.createElement('div'); ui.className = 'pz';
    ui.innerHTML = '<button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" aria-label="Show the whole site" class="pz-reset">Reset</button>';
    el.appendChild(ui);
    { const ph = document.createElement('div'); ph.className = 'phint'; ph.textContent = 'Drag to pan · Scroll or pinch to zoom · Double-click to zoom in'; el.appendChild(ph); }
    ui.addEventListener('pointerdown', e => e.stopPropagation());
    // north arrow pinned to the corner of the screen
    { for (const g of svg.querySelectorAll('.north, .scale')) g.style.display = 'none';
      const pm = document.createElement('div'); pm.className = 'pmeta';
      pm.innerHTML = '<svg class="pm-n" viewBox="-22 -36 44 60" width="30" height="40" aria-label="North"><circle r="20" cy="0"/><path d="M0,-14 L6.5,7 L0,2.5 L-6.5,7 Z"/><text y="-25">N</text></svg>';
      el.appendChild(pm); Z.meta = pm; }
    ui.querySelector('[data-z=in]').onclick = () => zoomBy(h, 1.6);
    ui.querySelector('[data-z=out]').onclick = () => zoomBy(h, 1 / 1.6);
    ui.querySelector('[data-z=reset]').onclick = () => animTo(h, Object.assign({}, Z.full));
    const toSvg = (cx, cy) => { const r = el.getBoundingClientRect(), v = Z.view; return [v.x + (cx - r.left) / r.width * v.w, v.y + (cy - r.top) / r.height * v.h]; };
    el.addEventListener('wheel', e => {
      if (!Z.view) return; e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      const f = Math.exp(-Math.max(-0.5, Math.min(0.5, dy * ((e.ctrlKey && Math.abs(dy) < 40) ? 0.01 : 0.0018))));
      zoomAround(h, f, toSvg(e.clientX, e.clientY)); }, { passive: false });
    const ptrs = new Map(); let last = null, moved = 0;
    el.addEventListener('pointerdown', e => { if (!Z.view) return; el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); Z.anim = null; moved = 0; el.classList.add('grab'); });
    el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      const r = el.getBoundingClientRect(), k = Z.view.w / r.width;
      if (ptrs.size >= 2) {
        const other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
        const d1 = Math.hypot(prev[0] - other[0], prev[1] - other[1]), d2 = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
        if (d1 > 0 && d2 > 0) zoomAround(h, d2 / d1, toSvg((e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2));
        setView(h, { x: Z.view.x - (e.clientX - prev[0]) / 2 * k, y: Z.view.y - (e.clientY - prev[1]) / 2 * k, w: Z.view.w, h: Z.view.h });
      } else { setView(h, { x: Z.view.x - (e.clientX - prev[0]) * k, y: Z.view.y - (e.clientY - prev[1]) * k, w: Z.view.w, h: Z.view.h }); }
      moved += Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]);
    });
    const up = e => { ptrs.delete(e.pointerId); if (!ptrs.size) el.classList.remove('grab'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('dblclick', e => { if (!Z.view) return; const p = toSvg(e.clientX, e.clientY), v = Z.view, k = 0.5; animTo(h, { x: p[0] - (p[0] - v.x) * k, y: p[1] - (p[1] - v.y) * k, w: v.w * k, h: v.h * k }); });
    if (window.ResizeObserver) new ResizeObserver(() => refit(h)).observe(el);
    refit(h);
  }
  const MAXZ = 6;
  function fitView(h) {
    const el = h.svg.parentNode, W = el.clientWidth, H = el.clientHeight; if (!W || !H) return null;
    const padB = h.z.opt.padBottom ? h.z.opt.padBottom() : 24, padT = 14, padX = 12;
    const aw = Math.max(80, W - 2 * padX), ah = Math.max(80, H - padB - padT);
    // tall screens (phones): fit the yard and its streets, not the whole wide surroundings
    const FX0 = W < H * 0.9 ? Math.max(VB[0], D.X0 - 70) : VB[0], FX1 = W < H * 0.9 ? Math.min(VB[0] + VB[2], D.X1 + 70) : VB[0] + VB[2];
    const s = Math.min(aw / (FX1 - FX0), ah / VB[3]);                       // px per foot when the whole site is shown
    const vw = Math.max(W / s, 1), vh = H / s;
    return { x: (FX0 + FX1) / 2 - vw / 2, y: VB[1] - (padT + (ah - VB[3] * s) / 2) / s, w: vw, h: vh };
  }
  function refit(h) {
    if (!h || !h.z) return; const Z = h.z, f = fitView(h); if (!f) return;
    const old = Z.full, v = Z.view; Z.full = f;
    if (h.baseCtx) { clearTimeout(h.refitTimer); h.refitTimer = setTimeout(() => setBase(h, h.baseCtx.renderer, h.baseCtx.night), 250); }
    if (!v || !old || Math.abs(v.w - old.w) < 1e-6 * old.w) setView(h, Object.assign({}, f));   // not zoomed: show the whole site
    else { const z = old.w / v.w, cx = v.x + v.w / 2, cy = v.y + v.h / 2, nw = f.w / z, nh = f.h / z; setView(h, { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh }); }
  }
  function clampView(h, v) {
    const F = h.z.full; v.w = Math.min(F.w, Math.max(F.w / MAXZ, v.w)); v.h = v.w * F.h / F.w;
    const B = baseWin(h), bx0 = Math.min(F.x, B.x), bx1 = Math.max(F.x + F.w, B.x + B.w), by0 = Math.min(F.y, B.y), by1 = Math.max(F.y + F.h, B.y + B.h);
    v.x = Math.max(bx0, Math.min(bx1 - v.w, v.x)); v.y = Math.max(by0, Math.min(by1 - v.h, v.y)); return v;
  }
  function setView(h, v) {
    const Z = h.z; if (!Z.full) return; Z.view = clampView(h, v);
    h.svg.setAttribute('viewBox', [Z.view.x, Z.view.y, Z.view.w, Z.view.h].map(n => n.toFixed(2)).join(' '));
    const zoomed = Z.full.w / Z.view.w > 1.02; h.svg.parentNode.classList.toggle('zoomed', zoomed);
    clearTimeout(Z.tileTimer); Z.tileTimer = setTimeout(() => tile(h), 260);
  }
  function zoomAround(h, f, p) { const v = h.z.view, nw = v.w / f, k = nw / v.w; setView(h, { x: p[0] - (p[0] - v.x) * k, y: p[1] - (p[1] - v.y) * k, w: nw, h: v.h * k }); }
  function zoomBy(h, f) { const v = h.z.view; const target = clampView(h, { x: v.x + v.w / 2 - v.w / f / 2, y: v.y + v.h / 2 - v.h / f / 2, w: v.w / f, h: v.h / f }); animTo(h, target); }
  function animTo(h, to) {
    const Z = h.z, from = Object.assign({}, Z.view), t0 = performance.now(); to = clampView(h, Object.assign({}, to)); Z.anim = true;
    (function step(now) { if (!Z.anim) return; const k = Math.min(1, (now - t0) / 260), e = 1 - Math.pow(1 - k, 3);
      setView(h, { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (k < 1) requestAnimationFrame(step); else Z.anim = null; })(t0);
  }
  // when zoomed in, render the visible part of the site again at screen resolution so it stays sharp
  function tile(h) {
    const Z = h.z, R = Z.opt.renderer && Z.opt.renderer(), night = Z.opt.night ? Z.opt.night() : false;
    if (!R || !Z.view || Z.full.w / Z.view.w < 1.45) return;
    const v = Z.view, B = baseWin(h), x0 = Math.max(B.x, v.x), x1 = Math.min(B.x + B.w, v.x + v.w), y0 = Math.max(B.y, v.y), y1 = Math.min(B.y + B.h, v.y + v.h);
    if (x1 - x0 < 5 || y1 - y0 < 5) return;
    const el = h.svg.parentNode, dpr = Math.min(window.devicePixelRatio || 1, R.lowPower ? 1.5 : 2);
    const pxPerU = el.clientWidth / v.w * dpr, cap = R.lowPower ? 1600 : 2600;
    let pw = Math.round((x1 - x0) * pxPerU), ph = Math.round((y1 - y0) * pxPerU); const sc = Math.min(1, cap / Math.max(pw, ph)); pw = Math.max(64, Math.round(pw * sc)); ph = Math.max(64, Math.round(ph * sc));
    const key = [x0, x1, y0, y1, pw, ph, night].map(n => typeof n === 'number' ? n.toFixed(1) : n).join(',');
    if (key === Z.tileKey) return;
    try {
      const url = R.renderTop({ x0, x1, y0: -y1, y1: -y0 }, pw, ph, night);
      Z.tileKey = key; const z = h.zimg; z.setAttribute('x', x0); z.setAttribute('y', y0); z.setAttribute('width', x1 - x0); z.setAttribute('height', y1 - y0); z.setAttribute('href', url); z.style.display = '';
    } catch (e) { console.error(e); }
  }
  function nightChanged(h) { if (!h || !h.z) return; h.zimg.style.display = 'none'; h.z.tileKey = ''; tile(h); }
  global.Plan2D = { build, update, setBase, WIN, attachZoom, refit, nightChanged };
})(window);
