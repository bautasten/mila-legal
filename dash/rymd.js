// Driftpanelens levande karta (#654, 2026-12-29, the owner: "gör den mer futuristisk och animerad"). The coach's function is
// the core; the models, the server's functions, and the app, the services and the workshop stand in rings around it, and the scheduled
// jobs on a ring that is the day's own clock. What moves means something: the hand is the time in Sweden, a job lights up in the minute
// its schedule says (the schedule, not a measurement: the text says so), and light runs the way a part talks to another. The rest is
// calm; the panel's stations (o.rum, dash.js) stand on both sides, each on a thread to its part of the map; where there is no room for
// that they are a circle of their own under it (siffror, the owner 2026-12-30: "en till cirkelkarta istället för korten under"). Everything can be stopped, and nothing moves for a reader who has asked their computer for less motion.
// setup.js owns what is chosen, the panel and every text; this file only draws and hands back one button per part. Text only through
// textContent; the names come from the server.
(function (root) {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg", TAU = Math.PI * 2;
  var FARG = { app: "#4f93ff", server: "#4f93ff", ai: "#e8703a", jobb: "#1fa67c", ute: "#9d86f0", bygge: "#9d86f0" }, KARNA = "#ff8a4c";
  var R = { ai: 104, server: 182, runt: 238, dygn: 270, klocka: 288, ute: 362 };
  var inne = false, lugn = null, vantar = 0;   // the entrance is shown once; the reader's choice of stillness; the running frame

  function sv(tag, a, text) { var e = document.createElementNS(SVGNS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function grad(d) { return d * Math.PI / 180; }
  function tva(n) { return (n < 10 ? "0" : "") + n; }

  /** Angles for marks on the clock: each as near its own time as it can be with room to press it (at least `minst` apart). Pure. */
  function sprid(v, minst) {
    var ut = v.slice(), i, varv;
    for (varv = 0; varv < 200; varv++) {
      var rord = false;
      for (i = 1; i < ut.length; i++) { var fel = minst - (ut[i] - ut[i - 1]); if (fel > .01) { ut[i - 1] -= fel / 2; ut[i] += fel / 2; rord = true; } }
      if (!rord) break;
    }
    return ut;
  }

  /** Whether the stations stand under the map (dash.css puts them beside it from the same width). */
  function smalt() { return !matchMedia("(min-width: 1400px)").matches; }

  /** The stations as a circle of their own: the first, the live app, is the core with its last thirty days as rays, the others stand
   *  round it with their latest number. A ring round a station is its own numbers: days, the calls per model, the states that are
   *  watched. They are the same buttons as the cards (dash.css makes them round), so each opens what it always has. Hands back what
   *  starts the drawing again. `stilla`: one still picture (there is no map yet, and so no button that stops it). */
  function siffror(host, rum, stilla) {
    if (lugn === null) lugn = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var scen = el("div", "c-scen"), duk = el("canvas"), c = duk.getContext("2d"), noder = [], M = {}, het = null, ljusen = [], vantar = 0, dpr = 1, forst = inne ? -1e6 : performance.now();
    duk.setAttribute("aria-hidden", "true"); scen.setAttribute("role", "group"); scen.setAttribute("aria-label", "Siffrorna"); scen.appendChild(duk); host.appendChild(scen);
    rum.forEach(function (x, i) {
      var n = { x: x, i: i, px: 0, py: 0, r: 0 }; noder.push(n); scen.appendChild(x.el); if (!i) x.el.classList.add("mitt");
      function pa(ja) { het = ja ? n : null; if (lugn || stilla) igang(); }
      x.el.addEventListener("pointerenter", function () { pa(true); }); x.el.addEventListener("pointerleave", function () { pa(false); }); x.el.addEventListener("focus", function () { pa(true); }); x.el.addEventListener("blur", function () { pa(false); });
    });
    function matt() {
      var B = scen.clientWidth; if (!B) return; var hog = B < 640, H, d, D;
      // a phone gets a standing oval, so that every circle keeps room for its words
      if (hog) { H = B * 1.74; d = B * .285; D = B * .345; } else { H = Math.min(B * .86, 820); d = Math.min(154, H * .2); D = Math.min(226, H * .285); }
      scen.style.height = Math.round(H) + "px"; M = { B: B, H: H, rx: hog ? B / 2 - d / 2 - 7 : H / 2 - d / 2 - 14, ry: H / 2 - d / 2 - (hog ? 7 : 14) };
      noder.forEach(function (n) {
        var v = n.i ? -Math.PI / 2 + (n.i - 1) / (noder.length - 1) * TAU : 0, s = n.i ? d : D; if (hog) v -= .09 * Math.sin(2 * v); n.r = s / 2; n.px = n.i ? Math.cos(v) * M.rx : 0; n.py = n.i ? Math.sin(v) * M.ry : 0;
        n.x.el.style.width = n.x.el.style.height = Math.round(s) + "px"; n.x.el.style.left = (B / 2 + n.px).toFixed(1) + "px"; n.x.el.style.top = (H / 2 + n.py).toFixed(1) + "px";
      });
      scen.style.setProperty("--d", d.toFixed(1) + "px"); scen.style.setProperty("--dd", D.toFixed(1) + "px");
      dpr = Math.min(2, root.devicePixelRatio || 1); duk.width = Math.round(B * dpr); duk.height = Math.round(H * dpr); if (!vantar) igang();
    }
    function rita(t) {
      var still = lugn || stilla, u = still ? 1 : Math.max(0, Math.min(1, (t - forst) / 1300)), in1 = 1 - Math.pow(1 - u, 3), K = noder[0], i;
      c.setTransform(dpr, 0, 0, dpr, duk.width / 2, duk.height / 2); c.clearRect(-M.B / 2, -M.H / 2, M.B, M.H); c.lineCap = "round";
      var puls = still ? .5 : .5 + .5 * Math.sin(t / 1300), gl = c.createRadialGradient(0, 0, K.r * .5, 0, 0, K.r * 1.75 + puls * 10);
      gl.addColorStop(0, "rgba(79,147,255," + (.3 + puls * .1) + ")"); gl.addColorStop(1, "rgba(79,147,255,0)"); c.fillStyle = gl; c.beginPath(); c.arc(0, 0, K.r * 1.75 + 10, 0, TAU); c.fill();
      // the orbit the stations stand on, and one between
      [[1, .2, null], [.6, .1, [2, 7]]].forEach(function (x) { if (x[2] && M.rx * x[0] < K.r + 14) return; c.beginPath(); c.ellipse(0, 0, M.rx * x[0], M.ry * x[0], 0, -Math.PI / 2, -Math.PI / 2 + TAU * in1); c.strokeStyle = "rgba(140,175,235," + x[1] + ")"; c.lineWidth = 1; if (x[2]) c.setLineDash(x[2]); c.stroke(); c.setLineDash([]); });
      noder.forEach(function (n) {
        if (n.i) {
          var L = Math.hypot(n.px, n.py), ex = n.px / L, ey = n.py / L, a = K.r + 2, b = a + (L - n.r - 2 - a) * in1, g = c.createLinearGradient(ex * a, ey * a, ex * b, ey * b);
          g.addColorStop(0, "rgba(79,147,255,.5)"); g.addColorStop(1, n.x.farg); c.beginPath(); c.moveTo(ex * a, ey * a); c.lineTo(ex * b, ey * b); c.strokeStyle = g; c.globalAlpha = het === n ? 1 : .4; c.lineWidth = het === n ? 2 : 1.1; c.stroke(); c.globalAlpha = 1;
        }
        matning(n, in1, t, still);
      });
      if (still) return;
      if (u === 1 && ljusen.length < 4 && Math.random() < .02) ljusen.push({ n: noder[1 + Math.floor(Math.random() * (noder.length - 1))], t: t });
      ljusen = ljusen.filter(function (x) {
        var n = x.n, w = (t - x.t) / 1500, L = Math.hypot(n.px, n.py), a = K.r + 4, b = L - n.r - 4, k; if (w > 1) return false;
        for (k = 0; k < 9; k++) { var p = w - k * .022; if (p < 0) break; p = b - (b - a) * p; c.globalAlpha = 1 - k / 9; c.fillStyle = k ? n.x.farg : "#e6f0ff"; c.beginPath(); c.arc(n.px / L * p, n.py / L * p, 2.5 * (1 - k / 11), 0, TAU); c.fill(); }
        c.globalAlpha = 1; return true;
      });
    }
    /** A station's own numbers round it: a ray per day, an arc per part of a whole, or a plain ring. */
    function matning(n, in1, t, still) {
      var s = n.x.serie, b = n.x.bagar, r = n.r + 4, i, lang = n.i ? Math.min(13, n.r * .2) : Math.min(24, n.r * .24);
      c.strokeStyle = n.x.farg;
      if (s && s.length > 1) {
        var max = Math.max.apply(null, s.concat(1));
        for (i = 0; i < s.length; i++) { var v = -Math.PI / 2 + (i + .5) / s.length * TAU, h = 1.5 + (Number(s[i]) || 0) / max * lang * in1; c.beginPath(); c.moveTo(n.px + Math.cos(v) * r, n.py + Math.sin(v) * r); c.lineTo(n.px + Math.cos(v) * (r + h), n.py + Math.sin(v) * (r + h)); c.globalAlpha = i === s.length - 1 ? 1 : .32 + .4 * i / s.length; c.lineWidth = n.i ? 2.2 : 3.4; c.stroke(); }
      } else if (b && b.length) {
        var sum = b.reduce(function (a, x) { return a + x[0]; }, 0) || 1, fran = -Math.PI / 2, glipa = b.length > 1 ? .11 : 0;
        b.forEach(function (x, k) { var del = x[0] / sum * TAU * in1; if (del > glipa + .01) { c.beginPath(); c.arc(n.px, n.py, r + 1.5, fran + glipa / 2, fran + del - glipa / 2); c.strokeStyle = x[1]; c.globalAlpha = x[1] === n.x.farg ? Math.max(.35, 1 - k * .22) : .95; c.lineWidth = 3; c.stroke(); } fran += del; });
      } else { var v0 = still ? 0 : t / 16000 * TAU * (n.i % 2 ? 1 : -1); for (i = 0; i < 3; i++) { c.beginPath(); c.arc(n.px, n.py, r + 1, v0 + i * TAU / 3, v0 + i * TAU / 3 + 1.2 * in1); c.globalAlpha = .55; c.lineWidth = 1.4; c.stroke(); } }
      c.globalAlpha = 1;
    }
    function steg(t) { vantar = 0; if (!duk.isConnected || !M.B) return; rita(t); if (!lugn && !stilla) vantar = requestAnimationFrame(steg); }
    function igang() { if (vantar) cancelAnimationFrame(vantar); vantar = requestAnimationFrame(steg); }
    if (root.ResizeObserver) new ResizeObserver(matt).observe(scen); matt();
    return igang;
  }

  function bygg(host, o) {
    if (lugn === null) lugn = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var smal = host.clientWidth < 700, W = smal ? 790 : 1070, H = smal ? 790 : 736, skala = 1, dpr = 1;
    var scen = el("div", "r-scen"), duk = el("canvas"), svg = sv("svg", { viewBox: [-W / 2, -H / 2, W, H].join(" "), role: "group", "aria-label": "Karta över delarna" }), c = duk.getContext("2d");
    duk.setAttribute("aria-hidden", "true"); scen.style.aspectRatio = W + " / " + H; scen.appendChild(duk); scen.appendChild(svg); host.appendChild(scen);
    var plats = {}, marken = {}, knappar = {}, satelliter = [], delar = o.delar;
    function av(g) { return delar.filter(function (d) { return d.g === g; }); }

    // ---- the parts
    function mark(d, v, r, storlek, etikett, namn) {
      var g = sv("g", { class: "r-del g-" + d.g + (d.lage === "vilar" ? " vilar" : d.lage === "bygge" ? " byggs" : ""), "data-id": d.id, role: "button", tabindex: 0 }), l = o.lage(d);
      g.setAttribute("aria-label", d.namn + ", " + d.kort + (l ? ", " + l[1] : ""));
      g.style.setProperty("--c", FARG[d.g]); g.appendChild(sv("circle", { class: "r-traff", r: smal ? 19 : 13 })); g.appendChild(sv("circle", { class: "r-ring", r: storlek + 5 })); g.appendChild(sv("circle", { class: "r-prick" + (l && (l[0] === "bad" || l[0] === "warn") ? " " + l[0] : ""), r: storlek }));
      var t = sv("text", { class: "r-namn", "text-anchor": etikett[2] || "middle", x: etikett[0], y: etikett[1] }, namn || d.namn); g.appendChild(t);
      function tryck() { o.valj(d.id); }
      g.addEventListener("click", function (ev) { ev.stopPropagation(); tryck(); });
      g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); tryck(); } });
      g.addEventListener("pointerenter", function () { stanna = true; }); g.addEventListener("pointerleave", function () { stanna = false; });
      svg.appendChild(g); var p = { x: 0, y: 0, v: v, r: r, g: g, d: d }; (marken[d.id] = marken[d.id] || []).push(p);
      if (!plats[d.id]) { plats[d.id] = p; knappar[d.id] = g; }
      flytta(p, v); return p;
    }
    function flytta(p, v) { p.v = v; p.x = Math.cos(v) * p.r; p.y = Math.sin(v) * p.r; p.g.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")"); }
    var stanna = false;
    function rubrik(text, x, y, anchor, g) { var t = sv("text", { class: "r-rubrik", x: x, y: y, "text-anchor": anchor || "middle" }, text); t.style.fill = FARG[g]; svg.appendChild(t); }
    /** A ring of parts with its name in a gap at the foot; names above or below by turns where the ring runs level. */
    function ring(g, lista, r, gap) {
      rubrik(o.namn[g], 0, r + 4, "middle", g);
      lista.forEach(function (d, i) {
        var v = grad(90 + gap + (360 - 2 * gap) * i / (lista.length - 1)), plan = Math.abs(Math.cos(v)) < .5;
        mark(d, v, r, 6, [0, plan && i % 2 ? -13 : 20]);
      });
    }
    var karna = delar.filter(function (d) { return d.id === "coach"; })[0];
    ring("server", av("server").filter(function (d) { return d !== karna; }), R.server, 21);
    ring("ai", av("ai"), R.ai, 50);
    /** Half a circle of parts, read from the top down, with each group's name on a place of its own. */
    function halva(grupper, sida) {
      var platser = []; grupper.forEach(function (g, i) { if (i) platser.push(null); platser.push(g); av(g).forEach(function (d) { platser.push(d); }); });
      platser.forEach(function (x, i) {
        var a = -61 + 122 * i / (platser.length - 1), v = grad(sida > 0 ? a : 180 - a), ut = smal ? -1 : 1, anchor = sida * ut > 0 ? "start" : "end";
        // on a phone the names of the groups stand in the corners, where the circle leaves room
        if (typeof x === "string") { if (smal) rubrik(o.namn[x], sida * (W / 2 - 2), i ? H / 2 - 6 : 24 - H / 2, sida > 0 ? "end" : "start", x); else rubrik(o.namn[x], Math.cos(v) * R.ute - sida * 5, Math.sin(v) * R.ute + 4, anchor, x); }
        else if (x) mark(x, v, R.ute, 5.5, [sida * ut * 13, 4, anchor]);
      });
    }
    halva(["app", "ute"], -1); halva(["bygge"], 1);

    // the jobs: those with a time of day at that time, those that go around the clock in an orbit of their own
    var klockade = [], runt = [];
    av("jobb").forEach(function (d) { var t = o.dagtider(d.jobb, Date.now()); if (t && t.length) t.forEach(function (m) { klockade.push([m, d]); }); else runt.push(d); });
    klockade.sort(function (a, b) { return a[0] - b[0]; });
    var spritt = sprid(klockade.map(function (k) { return k[0] / 4; }), 3.2), ledare = [];
    klockade.forEach(function (k, i) {
      var v = grad(spritt[i] - 90), hoger = Math.cos(v) >= 0, p = mark(k[1], v, R.dygn, 4.5, [hoger === !smal ? 11 : -11, 4, hoger === !smal ? "start" : "end"], o.kl(k[0]) + " " + k[1].namn);
      if (!o.idag(k[1].jobb, Date.now())) p.g.classList.add("vilar");
      ledare.push([v, grad(k[0] / 4 - 90)]);
    });
    runt.forEach(function (d, i) { satelliter.push(mark(d, 0, R.runt, 4.5, [0, -11])); satelliter[i].fas = i / runt.length * TAU; });
    for (var h = 0; h < 24; h += 3) { var hv = grad(h * 15 - 90); svg.appendChild(sv("text", { class: "r-timme", x: Math.cos(hv) * 309, y: Math.sin(hv) * 309 + 4, "text-anchor": "middle" }, tva(h))); }
    if (!smal) rubrik("Jobben på dygnets klocka, svensk tid", 0, 343, "middle", "jobb");
    if (karna) { mark(karna, 0, 0, 21, [0, 41]); knappar.coach.classList.add("karna"); if (o.puls) knappar.coach.appendChild(sv("text", { class: "r-puls", "text-anchor": "middle", y: 57 }, o.puls)); }

    // ---- the stations: a column on each side where there is room, below the map where there is not (dash.css); the thread's end at the
    // card is measured, since the cards are the page's own
    var tradar = [], varm = null, kolumner = null, cirkel = null;
    if (o.rum && o.rum.length) {
      var under = smalt(), sidor = { v: el("div", "k-sida v"), h: el("div", "k-sida h") };
      if (under) cirkel = siffror(host, o.rum); else { kolumner = el("div", "k-rad"); kolumner.appendChild(sidor.v); kolumner.appendChild(sidor.h); host.appendChild(kolumner); host.classList.add("med-rum"); }
      o.rum.forEach(function (x) {
        if (!under) sidor[x.sida].appendChild(x.el); x.p = { x: 0, y: 0 };
        function pa(ja) { varm = ja ? x : null; x.till.forEach(function (id) { (marken[id] || []).forEach(function (p) { p.g.classList.toggle("pekad", ja); }); }); if (lugn) igang(); }
        x.el.addEventListener("pointerenter", function () { pa(true); }); x.el.addEventListener("pointerleave", function () { pa(false); }); x.el.addEventListener("focus", function () { pa(true); }); x.el.addEventListener("blur", function () { pa(false); });
        if (!x.utanTrad && plats[x.till[0]]) tradar.push(x);
      });
    }
    function trad(x) { var a = plats[x.till[0]], b = x.p; return { a: a, b: b, kx: a.x + (b.x - a.x) * .45, ky: b.y }; }
    /** What an animation scales the page by right now (the view grows in): measured rects are divided by it, the drawing is in the page's own pixels. */
    function vuxen() { var b = scen.getBoundingClientRect().width; return b ? scen.offsetWidth / b : 1; }
    function matTradar() {
      var q = vuxen(), s = scen.getBoundingClientRect(); sidovis = !!kolumner && getComputedStyle(kolumner).position === "absolute"; if (!sidovis) return;
      tradar.forEach(function (x) { var r = x.el.getBoundingClientRect(); x.p.x = ((x.sida === "v" ? r.right : r.left) - s.left - s.width / 2) * q / skala; x.p.y = (r.top + r.height / 2 - s.top - s.height / 2) * q / skala; });
    }
    var sidovis = false;

    // ---- the lines, bent towards the core
    var banor = [], idelar = {};
    delar.forEach(function (d) { (d.till || []).forEach(function (t) { if (plats[d.id] && plats[t[0]]) banor.push({ a: plats[d.id], b: plats[t[0]] }); }); idelar[d.id] = d; });
    function bana(a, b) { var m = a === plats.coach || b === plats.coach ? .5 : .3; return { a: a, b: b, kx: (a.x + b.x) / 2 * m * 2 * .5 - (b.y - a.y) * .1, ky: (a.y + b.y) / 2 * m * 2 * .5 + (b.x - a.x) * .1 }; }
    function punkt(k, u) { var w = 1 - u; return [w * w * k.a.x + 2 * w * u * k.kx + u * u * k.b.x, w * w * k.a.y + 2 * w * u * k.ky + u * u * k.b.y]; }
    function linje(k, u0, u1) { var p = punkt(k, u0), n = 22; c.moveTo(p[0], p[1]); if (u0 === 0 && u1 === 1) return c.quadraticCurveTo(k.kx, k.ky, k.b.x, k.b.y); for (var i = 1; i <= n; i++) { p = punkt(k, u0 + (u1 - u0) * i / n); c.lineTo(p[0], p[1]); } }
    /** A light on its way along a line, with a tail. */
    function ljus(k, u, farg, tjock, styrka) {
      c.strokeStyle = farg; c.fillStyle = farg; var n = 12, fore = null;
      for (var i = n; i >= 0; i--) {
        var x = u - i * .013, p = x < 0 || x > 1 ? null : punkt(k, x);
        if (p && fore) { c.globalAlpha = styrka * Math.pow(1 - i / (n + 1), 2); c.lineWidth = tjock * 1.5 * (1 - i / (n + 2)); c.beginPath(); c.moveTo(fore[0], fore[1]); c.lineTo(p[0], p[1]); c.stroke(); }
        fore = p;
      }
      if (fore) { c.globalAlpha = styrka * .22; c.beginPath(); c.arc(fore[0], fore[1], tjock * 2.6, 0, TAU); c.fill(); c.globalAlpha = styrka; c.beginPath(); c.arc(fore[0], fore[1], tjock, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
    }
    var gnistor = [], ringar = [], valda = null, minut = -1, start = performance.now(), bytt = start;
    function gnista(k, t, farg) { gnistor.push({ k: k, t: t, tid: 1500 + Math.random() * 1700, farg: farg }); }
    function eka(p, t, farg) { ringar.push({ p: p, t: t, farg: farg }); }

    // ---- the clock's words
    var hud = el("div", "r-hud"), tid = el("p", "r-tid"), nasta = el("p", "r-nasta"), stopp = el("button", "r-stopp"); stopp.type = "button";
    hud.appendChild(tid); hud.appendChild(nasta); scen.appendChild(hud); scen.appendChild(stopp);
    function stoppText() { stopp.textContent = lugn ? "Starta rörelsen" : "Stoppa rörelsen"; scen.classList.toggle("lugn", lugn); }
    stopp.addEventListener("click", function () { lugn = !lugn; stoppText(); if (!lugn) start = performance.now() - 5000; igang(); if (cirkel) cirkel(); }); stoppText();
    function schema(now, t) {
      var m = Math.floor(now / 60000); if (m === minut) return; var forsta = minut < 0; minut = m;
      var mina = av("jobb").filter(function (d) { return d.lage !== "vilar"; }), gar = mina.filter(function (d) { return o.gar(d.jobb, m * 60000); });
      if (!forsta) gar.forEach(function (d) { marken[d.id].forEach(function (p) { eka(p, t, FARG.jobb); }); banor.forEach(function (b) { if (b.a.d === d) gnista(bana(b.a, b.b), t, "#7be0bd"); }); });
      // the next job that has a time of its own, looked for a day ahead
      var kvar = mina.filter(function (d) { return d.jobb.cron.length && o.dagtider(d.jobb, now); }), n = null;
      for (var i = 1; i <= 1440 && !n; i++) for (var j = 0; j < kvar.length; j++) if (o.gar(kvar[j].jobb, (m + i) * 60000)) { n = [kvar[j], i]; break; }
      nasta.textContent = n ? "Härnäst enligt schemat: " + n[0].namn + " om " + (n[1] >= 60 ? Math.floor(n[1] / 60) + " tim " : "") + n[1] % 60 + " min" : "";
    }

    // ---- one picture
    function rita(t) {
      var now = Date.now(), lokal = now + o.forskjutning(now) * 60000, s = Math.floor(lokal / 1000) % 86400, ny = Math.min(1, (t - start) / 1500), in1 = inne || lugn ? 1 : 1 - Math.pow(1 - ny, 3);
      if (ny >= 1) inne = true;
      var text = tva(Math.floor(s / 3600)) + "." + tva(Math.floor(s / 60) % 60) + (lugn ? "" : "." + tva(s % 60)); if (tid.textContent !== text) tid.textContent = text;
      schema(now, t);
      // the orbit stands still while a part is chosen or pointed at, so that it can be hit
      if (!valda && !stanna && !lugn) varvat += Math.min(60, t - forra); forra = t;
      satelliter.forEach(function (p) { flytta(p, p.fas + varvat / 200000 * TAU - Math.PI / 2); });
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, duk.width, duk.height); c.setTransform(skala * dpr, 0, 0, skala * dpr, duk.width / 2, duk.height / 2); c.lineCap = "round";
      var dov = valda ? .5 : 1;
      // the core's light
      var puls = lugn ? .5 : .5 + .5 * Math.sin(t / 1100), gl = c.createRadialGradient(0, 0, 6, 0, 0, 92 + puls * 14);
      gl.addColorStop(0, "rgba(255,138,76," + (.42 + puls * .16) + ")"); gl.addColorStop(.35, "rgba(255,120,60,.13)"); gl.addColorStop(1, "rgba(255,120,60,0)"); c.fillStyle = gl; c.beginPath(); c.arc(0, 0, 110, 0, TAU); c.fill();
      // the rings, drawn from the core outwards the first time
      [R.ai, R.server, R.runt, R.klocka].forEach(function (r, i) {
        var u = Math.max(0, Math.min(1, in1 * 1.6 - i * .15)); c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * u); c.strokeStyle = "rgba(140,175,235," + (r === R.klocka ? .34 : .15) * dov + ")"; c.lineWidth = 1; if (r === R.runt) c.setLineDash([2, 7]); c.stroke(); c.setLineDash([]);
      });
      [[34, 1, 9000, .9], [43, -1, 14000, .5], [51, 1, 23000, .3]].forEach(function (x) { var v = lugn ? 0 : x[1] * t / x[2] * TAU; for (var i = 0; i < 3; i++) { c.beginPath(); c.arc(0, 0, x[0], v + i * TAU / 3, v + i * TAU / 3 + 1.25); c.strokeStyle = "rgba(255,150,95," + x[3] * .75 + ")"; c.lineWidth = 1.4; c.stroke(); } });
      [[-61, 61], [119, 241]].forEach(function (x) { c.beginPath(); c.arc(0, 0, R.ute, grad(x[0]), grad(x[0]) + grad(x[1] - x[0]) * in1); c.strokeStyle = "rgba(140,175,235," + .15 * dov + ")"; c.lineWidth = 1; c.stroke(); });
      // the clock: the hours, the last hour's sweep, the hand, the second
      for (var i = 0; i < 96; i++) { var a = i / 96 * TAU, lang = i % 12 === 0 ? 8 : i % 4 === 0 ? 5 : 2; c.beginPath(); c.moveTo(Math.cos(a) * R.klocka, Math.sin(a) * R.klocka); c.lineTo(Math.cos(a) * (R.klocka + lang), Math.sin(a) * (R.klocka + lang)); c.strokeStyle = "rgba(160,190,240," + (lang > 2 ? .55 : .28) * dov * in1 + ")"; c.lineWidth = 1; c.stroke(); }
      ledare.forEach(function (x) { c.beginPath(); c.moveTo(Math.cos(x[0]) * (R.dygn + 6), Math.sin(x[0]) * (R.dygn + 6)); c.lineTo(Math.cos(x[1]) * R.klocka, Math.sin(x[1]) * R.klocka); c.strokeStyle = "rgba(60,200,155," + .5 * dov * in1 + ")"; c.stroke(); });
      var nu = s / 86400 * TAU - Math.PI / 2; if (c.createConicGradient) { var kon = c.createConicGradient(nu - .5, 0, 0); kon.addColorStop(0, "rgba(120,190,255,0)"); kon.addColorStop(.5 / TAU, "rgba(120,190,255," + .22 * dov + ")"); kon.addColorStop(.5 / TAU + .0001, "rgba(120,190,255,0)"); kon.addColorStop(1, "rgba(120,190,255,0)"); c.fillStyle = kon; c.beginPath(); c.arc(0, 0, R.klocka, 0, TAU); c.arc(0, 0, 216, 0, TAU, true); c.fill(); }
      c.beginPath(); c.moveTo(Math.cos(nu) * 216, Math.sin(nu) * 216); c.lineTo(Math.cos(nu) * (R.klocka + 12), Math.sin(nu) * (R.klocka + 12)); c.strokeStyle = "#cfe3ff"; c.lineWidth = 1.8; c.stroke();
      if (!lugn) { var sek = (lokal % 60000) / 60000 * TAU - Math.PI / 2; for (i = 0; i < 14; i++) { c.beginPath(); c.arc(Math.cos(sek - i * .012) * R.klocka, Math.sin(sek - i * .012) * R.klocka, 2.2 * (1 - i / 16), 0, TAU); c.fillStyle = "rgba(207,227,255," + (1 - i / 14) * .9 + ")"; c.fill(); } }
      // the stations' threads, and the light that carries the numbers out to them
      if (sidovis) tradar.forEach(function (x) {
        var k = trad(x), het = varm === x || (valda && x.till.indexOf(valda.nyckel) >= 0); c.beginPath(); linje(k, 0, in1); c.strokeStyle = x.farg; c.globalAlpha = het ? .95 : valda ? .1 : .34; c.lineWidth = het ? 1.8 : 1; c.stroke();
        c.globalAlpha = het ? 1 : valda ? .2 : .7; c.fillStyle = x.farg; c.beginPath(); c.arc(x.p.x, x.p.y, 3, 0, TAU); c.fill(); c.globalAlpha = 1;
        if (!lugn && !valda && in1 === 1 && gnistor.length < 18 && Math.random() < (het ? .04 : .0022)) gnista(k, t, x.farg);
      });
      // every connection as a breath, and now and then a light along one of them
      if (!valda) {
        c.beginPath(); banor.forEach(function (b) { linje(bana(b.a, b.b), 0, in1); }); c.strokeStyle = "rgba(120,165,240,.085)"; c.lineWidth = 1; c.stroke();
        if (!lugn && gnistor.length < 16 && Math.random() < .09) { var b = banor[Math.floor(Math.random() * banor.length)]; gnista(bana(b.a, b.b), t, b.a.d.g === "ai" || b.b.d.g === "ai" ? "#ffb48a" : "#a9cbff"); }
      } else valda.forEach(function (x, i) {
        // the chosen part's lines grow out of it, and light runs the way they talk
        var k = bana(x.a, x.b), u = lugn ? 1 : Math.min(1, (t - bytt - i * 28) / 420); if (u <= 0) return;
        c.beginPath(); if (x.lage === "sen") c.setLineDash([2, 7]); linje(k, x.in ? 1 - u : 0, x.in ? 1 : u); c.setLineDash([]);
        c.strokeStyle = x.farg; c.globalAlpha = x.lage === "sen" ? .3 : x.lage === "klar" ? .5 : x.lage === "nu" ? 1 : x.in ? .4 : .75; c.lineWidth = x.lage === "nu" ? 2.4 : 1.4; c.stroke(); c.globalAlpha = 1;
        if (lugn || u < 1 || x.lage === "sen" || x.lage === "klar") return;
        ljus(k, ((t - bytt) / (x.lage === "nu" ? 1300 : 2300) + i * .37) % 1.2, x.lage === "nu" ? "#fff" : x.farg, x.lage === "nu" ? 4 : 2.8, 1);
      });
      gnistor = gnistor.filter(function (g) { var u = (t - g.t) / g.tid; if (u > 1.16) { eka(g.k.b, t, g.farg); return false; } if (!valda) ljus(g.k, u, g.farg, 2.4, .9); return true; });
      ringar = ringar.filter(function (r) { var u = (t - r.t) / 1100; if (u > 1) return false; c.beginPath(); c.arc(r.p.x, r.p.y, 6 + u * 22, 0, TAU); c.strokeStyle = r.farg; c.globalAlpha = (1 - u) * .7; c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1; return true; });
    }
    var varvat = Date.now() % 200000, forra = start;
    function steg(t) { vantar = 0; if (!duk.isConnected) return; rita(t); if (!lugn) vantar = requestAnimationFrame(steg); }
    function igang() { if (vantar) cancelAnimationFrame(vantar); vantar = requestAnimationFrame(steg); }
    // still: the time and the hand move on once a minute all the same
    var klocka = setInterval(function () { if (!duk.isConnected) return clearInterval(klocka); if (lugn) igang(); }, 20000);

    function matcha() {
      var b = scen.clientWidth, h = scen.clientHeight, yta = svg.getBoundingClientRect(); if (!b) return; skala = Math.min(yta.width / W, yta.height / H) * vuxen(); dpr = Math.min(2, root.devicePixelRatio || 1); duk.width = Math.round(b * dpr); duk.height = Math.round(h * dpr);
      // names never below 11 points on the screen: where the map is smaller they show for what is chosen only
      scen.classList.toggle("trang", skala < .8); scen.classList.toggle("minst", skala < .6); scen.style.setProperty("--t", Math.max(10.5, 11.5 / skala).toFixed(1) + "px"); scen.style.setProperty("--t2", Math.max(12, 11.5 / skala).toFixed(1) + "px");
      matTradar(); if (lugn) igang();
    }
    if (root.ResizeObserver) { var ro = new ResizeObserver(matcha); ro.observe(scen); if (kolumner) ro.observe(kolumner); }
    // a finger near a part means that part
    svg.addEventListener("click", function (ev) {
      var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left - r.width / 2) / skala, y = (ev.clientY - r.top - r.height / 2) / skala, bast = null, langd = 24 / skala;
      Object.keys(marken).forEach(function (id) { marken[id].forEach(function (p) { var l = Math.hypot(p.x - x, p.y - y); if (l < langd) { langd = l; bast = id; } }); }); o.valj(bast);
    });
    matcha(); if (!inne && !lugn) scen.classList.add("intrade"); igang();

    /** What is chosen: a part (its lines both ways) or a walk (its steps), or nothing. */
    function visa(val, steglista, nr) {
      var fore = valda && valda.nyckel, nyckel = steglista ? "f" + steglista[0][0] + nr : val; valda = null;
      if (steglista) { valda = []; for (var i = 1; i < steglista.length; i++) if (steglista[i][0] !== steglista[i - 1][0]) valda.push({ a: plats[steglista[i - 1][0]], b: plats[steglista[i][0]], farg: KARNA, lage: i === nr ? "nu" : i < nr ? "klar" : "sen" }); }
      else if (val) { valda = []; banor.forEach(function (b) { if (b.a.d.id === val) valda.push({ a: b.a, b: b.b, farg: FARG[b.b.d.g === "ai" ? "ai" : b.a.d.g] }); else if (b.b.d.id === val) valda.push({ a: b.a, b: b.b, farg: FARG[b.a.d.g], in: true }); }); }
      if (valda) valda.nyckel = nyckel;
      if (nyckel !== fore) { bytt = performance.now(); var id = steglista ? steglista[nr][0] : val; if (id && plats[id] && !lugn) eka(plats[id], bytt, KARNA); }
      if (lugn) igang();
    }
    return { knappar: knappar, marken: marken, visa: visa, scen: scen };
  }
  root.MilaRymd = { bygg: bygg, siffror: siffror, smal: smalt, sprid: sprid };
})(self);
