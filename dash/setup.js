// Driftpanelens karta (#654, 2026-12-29; the whole panel since 2026-12-30, its stations stand round it): everything Mila is made of as parts one can press, how they talk to each other, and the
// day's scheduled jobs on one clock. This file only draws: every name and text comes from the server (_shared/setup.ts) after the admin's
// sign-in, since the page's own files are public and may name no model and no vendor (dashboard_test.ts). Text only through textContent.
// MilaSetup.draw(host, {setup, at}, {rum, puls, text}) draws; rum = the stations' cards (dash.js), which stand there also when the map does not; the chosen part or walk stays chosen when the panel redraws itself. The clock's sums (dagtider)
// are pure and tested in tests/setup_test.ts.
(function (root) {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg", ZON = "Europe/Stockholm";
  var FARG = ["--s1", "--s2", "--s3", "--s-fyra"];   // one colour per starter of jobs, in the server's order
  var val = null, flode = null, steg = 0;   // the chosen part, or the chosen walk and its step
  // the page redraws itself (every tick, a resize): the reader keeps the panel's scroll and the part that had focus
  var rull = 0, fokusId = null, rumId = null;
  var vy = "karta", spelar = false, timer = 0;   // the living map (rymd.js) or the list; a walk that plays by itself
  var hel = null;   // what a card of the map's own shows in the panel: "modeller" (the whole in numbers) or "vakt" (what is watched)

  // ---- the clock (pure)
  function lista(f, max) {
    if (f === "*") return null;
    var m = /^\*\/(\d+)$/.exec(f), out = [], i;
    if (m) { for (i = 0; i < max; i += Number(m[1])) out.push(i); return out; }
    f.split(",").forEach(function (p) { var r = /^(\d+)(?:-(\d+))?$/.exec(p); if (r) for (var k = Number(r[1]); k <= Number(r[2] || r[1]); k++) out.push(k); });
    return out;
  }
  /** Minutes Stockholm is ahead of UTC at an instant (60 in winter, 120 in summer). */
  var fors = {};
  function forskjutning(ms) {
    var t = Math.floor(ms / 900000); if (fors.t === t) return fors.v; fors.v = forskjut(ms); fors.t = t; return fors.v;
  }
  function forskjut(ms) {
    var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: ZON, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = Number(x.value); });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
  }
  /** A job's times on the Swedish day, as minutes after midnight; null when it goes every hour or oftener (or every few hours). */
  function dagtider(jobb, now) {
    var add = jobb.tid === "UTC" ? forskjutning(now) : 0, out = [];
    for (var i = 0; i < jobb.cron.length; i++) {
      var f = jobb.cron[i].trim().split(/\s+/), m = lista(f[0], 60), h = lista(f[1], 24);
      if (!m || !h || /\*\//.test(f[0] + f[1])) return null;
      h.forEach(function (x) { m.forEach(function (y) { out.push(((x * 60 + y + add) % 1440 + 1440) % 1440); }); });
    }
    return out.sort(function (a, b) { return a - b; });
  }
  /** Whether one of a job's cron lines goes on this day (day of the month, month, weekday; the Swedish date). */
  function idag(jobb, now) {
    var d = new Date(now + forskjutning(now) * 60000), v = [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCDay()];
    return jobb.cron.some(function (c) { return c.trim().split(/\s+/).slice(2).every(function (f, i) { var l = lista(f, 32); return !l || l.indexOf(v[i]) >= 0; }); });
  }
  /** Whether a job's schedule says this very minute. */
  function gar(jobb, ms) {
    var d = new Date(jobb.tid === "UTC" ? ms : ms + forskjutning(ms) * 60000), v = [d.getUTCMinutes(), d.getUTCHours(), d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCDay()];
    return jobb.cron.some(function (c) { return c.trim().split(/\s+/).every(function (f, i) { var l = lista(f, i ? 32 : 60); return !l || l.indexOf(v[i]) >= 0; }); });
  }
  function kl(min) { var h = Math.floor(min / 60), m = min % 60; return (h < 10 ? "0" : "") + h + "." + (m < 10 ? "0" : "") + m; }

  // ---- small helpers
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; }
  function sv(tag, a) { var e = document.createElementNS(SVGNS, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function knapp(cls, text, fn) { var b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  /** A model the map no longer holds, by its id: the family and the version ("x-name-5-5" → "Name 5.5"). */
  function modellnamn(id) { var p = id.split("-").slice(1), v = p.slice(1).filter(function (x) { return /^\d{1,2}$/.test(x); }); return p[0] ? p[0].charAt(0).toUpperCase() + p[0].slice(1) + (v.length ? " " + v.join(".") : "") : id; }
  function lugnt() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function tidpunkt(iso) { return new Date(iso).toLocaleString("sv-SE", { timeZone: ZON, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/(\d{2}):(\d{2})$/, "$1.$2"); }
  var tal = new Intl.NumberFormat("sv-SE"), pris = new Intl.NumberFormat("sv-SE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function draw(host, svar, o) {
    if (timer) { clearTimeout(timer); timer = 0; }
    o = o || {}; var rum = (o.rum || []).slice();
    if (!svar) return vantar(host, rum, o.text);
    host.textContent = ""; var R = null, K = svar.setup, nu = Date.now(), delar = K.delar, byId = {}, knappar = {}, hit = {}, AV = K.startare.map(function (s, i) { return [s.id, s.namn, FARG[i % FARG.length]]; });
    delar.forEach(function (d) { byId[d.id] = d; });
    delar.forEach(function (d) { (d.till || []).forEach(function (t) { if (byId[t[0]]) (hit[t[0]] = hit[t[0]] || []).push([d.id, t[1]]); }); });
    // What is not known now is never shown as if it were: an answer that could not be renewed says its time, and after ten minutes the
    // watched things lose their colour; without production's own word they stand as unknown.
    var live = K.live || null, jobbLive = {}, modellLive = {}, varningar = [], gammal = !!o.kom && nu - o.kom > 10 * 60e3;
    var vakt = live && live.vakt && live.vakt.length ? live.vakt.map(function (x) { return gammal ? { del: x.del, namn: x.namn, klass: "vila", text: "Okänt nu. Senast: " + x.text, fakta: x.fakta } : x; }) : null;
    if (o.fel && o.kom) varningar.push("Läget är från " + tidpunkt(new Date(o.kom).toISOString()) + ". Ett nytt kunde inte hämtas.");
    if (!live) varningar.push("Läget i driften kunde inte läsas just nu. Kartan visas ändå.");
    if (live) {
      live.jobb.forEach(function (j) { jobbLive[j.namn] = j; }); live.modeller.forEach(function (m) { modellLive[m.modell] = m; });
      // the map against production: what one knows and the other does not
      var kanda = {}; delar.forEach(function (d) { if (d.jobb && d.jobb.namn) kanda[d.jobb.namn] = d; if (d.modell) kanda[d.modell] = d; });
      live.jobb.forEach(function (j) { if (!kanda[j.namn]) varningar.push("Jobbet " + j.namn + " går i driften men finns inte i kartan."); });
      if (live.jobb.length) delar.forEach(function (d) {
        if (!d.jobb || !d.jobb.namn) return; var j = jobbLive[d.jobb.namn];
        if (!j) varningar.push(d.namn + " finns i kartan men inte i driften."); else if (d.jobb.cron.indexOf(j.cron) < 0) varningar.push(d.namn + " går på en annan tid i driften än i kartan.");
      });
      live.modeller.forEach(function (m) { if (!kanda[m.modell] && m.senast && nu - Date.parse(m.senast) < 24 * 3600e3) varningar.push("Modellen " + modellnamn(m.modell) + " används men finns inte i kartan."); });
    }
    /** What is watched on this part (live.vakt), if anything. */
    function vakten(d) { return (vakt || []).filter(function (x) { return x.del === d.id; })[0]; }
    /** A part's state right now: [class, text] or null when nothing measures it. */
    function lage(d) {
      var w = vakten(d); if (w) return [w.klass, w.text];
      if (d.lage === "bygge") return ["warn", "Byggs"];
      if (d.lage === "vilar") return ["vila", "Pausad"];
      if (d.jobb && d.jobb.namn && live) {
        var j = jobbLive[d.jobb.namn]; if (!j) return live.jobb.length ? ["warn", "Finns inte i driften"] : null;
        if (!j.aktiv) return ["vila", "Avstängt"];
        if (j.ok === false) return ["bad", "Senaste starten misslyckades"];
        return j.senast ? ["ok", "Startade " + tidpunkt(j.senast)] : ["vila", "Har inte gått på ett tag"];
      }
      if (d.modell && live) { var m = modellLive[d.modell]; return m ? ["ok", tal.format(m.anrop) + " anrop på 7 dagar"] : ["vila", "Inga anrop på 7 dagar"]; }
      return null;
    }

    var rot = add(host, el("div", "setup")).lastChild, karta = el("div", "s-karta"), panel = el("aside", "s-panel"), linjer = sv("svg", { class: "s-linjer", "aria-hidden": "true" });
    panel.setAttribute("aria-live", "polite"); panel.setAttribute("aria-label", "Mer om delen");
    if (live) rum.splice(rum.filter(function (x) { return x.sida === "v"; }).length, 0, modellkort());
    if (!rum.some(function (x) { return x.id === "vakt"; })) rum.push(vaktkort());
    var topp = el("div", "s-topp"); add(topp, el("p", "s-ingress", rum.length ? (vy === "karta" && root.MilaRymd.smal() ? "Tryck på en cirkel för alla siffror" : "Tryck på ett kort för alla siffror") + ", på en del för att se vad den gör, eller följ ett flöde steg för steg." : "Tryck på en del för att se vad den gör och vad den pratar med, eller följ ett flöde steg för steg."));
    var val1 = el("div", "s-floden"); val1.setAttribute("role", "group"); val1.setAttribute("aria-label", "Flöden");
    K.floden.forEach(function (f) { var b = knapp("s-flode", f.namn, function () { if (flode === f.id) valj(null); else { flode = f.id; steg = 0; val = null; hel = null; spelar = !lugnt(); visa(true); } }); b.setAttribute("data-f", f.id); val1.appendChild(b); });
    var vaxla = el("div", "s-vyer"); vaxla.setAttribute("role", "group"); vaxla.setAttribute("aria-label", "Visning");
    [["karta", "Karta"], ["lista", "Lista"]].forEach(function (x) { var b = knapp("s-vy", x[1], function () { if (vy === x[0]) return; vy = x[0]; draw(host, svar, o); var n = host.querySelector('.s-vy[aria-pressed="true"]'); if (n) n.focus({ preventScroll: true }); }); b.setAttribute("aria-pressed", vy === x[0] ? "true" : "false"); vaxla.appendChild(b); });
    add(topp, vaxla, val1); rot.appendChild(topp);
    if (varningar.length) { var v = el("div", "s-varning"); v.setAttribute("role", "status"); varningar.forEach(function (t) { v.appendChild(el("p", null, t)); }); rot.appendChild(v); }
    var yta = el("div", "s-yta"); add(rot, yta); add(yta, karta, panel);
    if (vy === "karta") {
      rot.classList.add("rymd"); var namn = {}; K.grupper.forEach(function (g) { namn[g.id] = g.namn; });
      R = root.MilaRymd.bygg(karta, { delar: delar, namn: namn, lage: lage, valj: function (id) { valj(!id || (val === id && !flode) ? null : id); }, dagtider: dagtider, idag: idag, gar: gar, kl: kl, forskjutning: forskjutning, rum: rum, puls: o.puls });
      knappar = R.knappar;
    } else { if (rum.length) yta.parentNode.insertBefore(rad(rum), yta); karta.appendChild(linjer); }

    function del(d, tid) {
      var b = knapp("s-del", null, function () { valj(val === d.id ? null : d.id); }), rad = el("span", "s-namn"), l = lage(d), p = null;
      b.setAttribute("data-id", d.id);
      if (tid) rad.appendChild(el("span", "s-tid", tid));
      rad.appendChild(document.createTextNode(d.namn));
      if (l) { p = el("span", "s-prick " + l[0]); p.title = l[1]; rad.appendChild(el("span", "s-dold", ", " + l[1])); }
      add(b, rad, el("span", "s-kort", d.kort), p);
      knappar[d.id] = b; return b;
    }
    function grupp(g) {
      var s = el("section", "s-grupp g-" + g.id), h = el("h3", null, g.namn); add(s, h, el("p", "s-om", g.om)); s.setAttribute("aria-label", g.namn); return s;
    }
    if (!R) K.grupper.forEach(function (g) {
      var s = grupp(g), mina = delar.filter(function (d) { return d.g === g.id; });
      if (g.id === "jobb") jobben(s, mina);
      else { var r = el("div", "s-delar"); mina.forEach(function (d) { r.appendChild(del(d)); }); s.appendChild(r); }
      if (g.id === "ai" && live) {
        var ovr = live.modeller.filter(function (m) { return !delar.some(function (d) { return d.modell === m.modell; }); });
        if (ovr.length) s.appendChild(el("p", "s-fot", "Också använda de senaste 7 dagarna: " + ovr.map(function (m) { return modellnamn(m.modell) + (m.senast ? " (sist " + tidpunkt(m.senast) + ")" : ""); }).join(", ") + "."));
      }
      karta.appendChild(s);
    });

    // ---- the jobs: a day's clock with a row per starter, then every job by name
    function jobben(s, mina) {
      var klocka = el("div", "s-dygn"), axel = el("div", "s-axel"); klocka.setAttribute("role", "group"); klocka.setAttribute("aria-label", "Dygnet, svensk tid");
      axel.appendChild(el("span", "s-rad", "Svensk tid"));
      var skala = el("div", "s-spar");
      [0, 3, 6, 9, 12, 15, 18, 21, 24].forEach(function (h) { var t = el("span", "s-tim" + (h % 6 ? " liten" : ""), (h < 10 ? "0" : "") + h); t.style.left = h / 24 * 100 + "%"; skala.appendChild(t); });
      axel.appendChild(skala); klocka.appendChild(axel);
      var nuMin = Math.floor(nu / 60000 + forskjutning(nu)) % 1440;
      AV.forEach(function (a) {
        var rad = el("div", "s-dygnsrad"), spar = el("div", "s-spar"), ofta = 0, upptagen = [];
        rad.appendChild(el("span", "s-rad", a[1]));
        var prickar = [];
        mina.forEach(function (d) {
          if (!d.jobb || d.jobb.av !== a[0]) return; var t = dagtider(d.jobb, nu);
          if (!t) { ofta++; return; } if (idag(d.jobb, nu)) t.forEach(function (m) { prickar.push([m, d]); });
        });
        prickar.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (p) {
          // marks closer than 26 minutes stand on top of each other instead of over each other
          var niva = 0; while (upptagen[niva] !== undefined && p[0] - upptagen[niva] < 26) niva++; upptagen[niva] = p[0];
          var b = knapp("s-mark", null, function () { valj(val === p[1].id ? null : p[1].id); });
          b.style.left = p[0] / 1440 * 100 + "%"; b.style.bottom = 5 + niva * 16 + "px"; b.style.setProperty("--f", "var(" + a[2] + ")"); if (p[1].lage === "vilar") b.classList.add("vilar");
          b.setAttribute("data-m", p[1].id); b.title = "kl. " + kl(p[0]) + " " + p[1].namn; b.setAttribute("aria-label", "Klockan " + kl(p[0]) + ", " + p[1].namn); spar.appendChild(b);
        });
        spar.style.height = Math.max(1, upptagen.length) * 16 + 12 + "px";
        if (ofta) { var o = el("span", "s-ofta"); o.style.setProperty("--f", "var(" + a[2] + ")"); o.title = ofta + " jobb går minst varannan timme, dygnet runt"; spar.insertBefore(o, spar.firstChild); }
        var n = el("span", "s-nu"); n.style.left = nuMin / 1440 * 100 + "%"; spar.appendChild(n);
        rad.appendChild(spar); klocka.appendChild(rad);
      });
      s.appendChild(klocka);
      s.appendChild(el("p", "s-fot", "Varje märke är ett jobb som går i dag, ihåligt om det är pausat. Strecket längs botten är de som går dygnet runt, den lodräta linjen är nu."));
      AV.forEach(function (a) {
        var ms = mina.filter(function (d) { return d.jobb && d.jobb.av === a[0]; }); if (!ms.length) return;
        var tid = function (d) { var t = d.jobb && dagtider(d.jobb, nu); return t ? (t.length ? t[0] : 1441) : -1; };
        var h = el("h4"), f = el("span", "s-farg"); f.style.background = "var(" + a[2] + ")"; add(h, f); h.appendChild(document.createTextNode(a[1])); s.appendChild(h);
        var r = el("div", "s-delar"); ms.slice().sort(function (x, y) { return tid(x) - tid(y); }).forEach(function (d) { var t = d.jobb && dagtider(d.jobb, nu); r.appendChild(del(d, t && t.length ? kl(t[0]) : null)); }); s.appendChild(r);
      });
      s.appendChild(el("p", "s-fot", live ? "Serverns jobb läses direkt ur driften. De andra är kontrollerade för hand " + K.kollad + "." : "Läget i driften kunde inte läsas just nu. Kartan visas ändå."));
    }

    // ---- the panel beside the map
    /** The models as a card among the stations; it opens the whole in numbers in the panel. */
    function modellkort() {
      var b = knapp("k-kort", null, function () { oppna("modeller"); }), h = el("span", "k-stor"), ai = delar.filter(function (d) { return d.modell; }), n = 0, usd = 0;
      live.modeller.forEach(function (m) { n += m.anrop; usd += m.usd; }); b.setAttribute("data-rum", "modeller"); b.style.setProperty("--k", "#e8703a");
      add(b, el("span", "k-namn", "Modellerna"), add(h, el("b", null, tal.format(n)), el("span", null, "anrop på 7 dagar")), add(el("span", "k-sma"), add(el("span"), el("b", null, tal.format(ai.length)), document.createTextNode(" i bruk")), add(el("span"), el("b", null, "cirka " + tal.format(Math.round(usd))), document.createTextNode(" dollar"))));
      return { id: "modeller", namn: "Modellerna", till: ai.map(function (d) { return d.id; }), utanTrad: true, sida: "v", farg: "#e8703a", bagar: live.modeller.map(function (m) { return [m.anrop, "#e8703a"]; }), el: b };
    }
    /** The owner's few watched things as a card, each with its dot, the ones that need a look in bold. It opens them all in the panel. */
    function vaktkort() {
      var v = vakt || [], b = knapp("k-kort", null, function () { oppna("vakt"); }), l = el("span", "k-vakt");
      b.setAttribute("data-rum", "vakt"); b.style.setProperty("--k", "#4fb3a5");
      v.forEach(function (x) { l.appendChild(add(el("span", "status " + (x.klass === "vila" ? "" : x.klass), x.namn), el("span", "s-dold", ", " + x.text))); });
      // the circle has no room for four names: there the ring shows the four states and this says how many need a look
      if (!vakt) l.appendChild(el("span", "status", "Läget är okänt just nu"));
      add(b, el("span", "k-namn", "Bevakning"), add(el("span", "k-stor rund"), el("b", null, !vakt || gammal ? "–" : tal.format(v.filter(function (x) { return x.klass === "warn" || x.klass === "bad"; }).length)), el("span", null, !vakt || gammal ? "okänt nu" : "att titta på")), l);
      return { id: "vakt", namn: "Bevakning", till: v.map(function (x) { return x.del; }), utanTrad: true, sida: "h", farg: "#4fb3a5", bagar: v.map(function (x) { return [1, { ok: "#199e70", warn: "#fab219", bad: "#ff6b61" }[x.klass] || "#60708f"]; }), el: b };
    }
    function oppna(vad) { var pa = hel === vad; valj(null); hel = pa ? null : vad; visa(true); }
    function panelVakt() {
      add(panel, rubrik("Bevakning"), el("p", "s-vad", vakt ? "Bara webbplatsen mejlar dig när något är fel. De andra tre visas här." : "Läget kunde inte läsas just nu. Ett nytt försök görs om en stund."));
      var r = el("div", "s-lankar"); (vakt || []).forEach(function (x) { if (!byId[x.del]) return; var b = lank(x.del, x.text); b.firstChild.className = "status " + (x.klass === "vila" ? "" : x.klass); b.firstChild.textContent = x.namn; r.appendChild(b); }); panel.appendChild(r);
    }
    function valj(id, fokus) { val = id; hel = null; flode = null; steg = 0; spelar = false; visa(true); if (R && id) fram(); if (fokus && knappar[id]) { knappar[id].focus({ preventScroll: true }); fram(knappar[id]); } }
    function fram(b) {
      // on a phone the panel covers the lower half: the map moves up above it
      if (R) { var q = R.scen.getBoundingClientRect(); if (innerWidth < 1100 && q.bottom > innerHeight * .54) scrollBy({ top: q.top - 66, behavior: lugnt() ? "auto" : "smooth" }); return; }
      var r = b.getBoundingClientRect(), ner = innerWidth < 1100 && !panel.hidden ? innerHeight * .5 : innerHeight; if (r.top < 70 || r.bottom > ner) b.scrollIntoView({ block: innerWidth < 1100 ? "start" : "center", behavior: lugnt() ? "auto" : "smooth" });
    }
    function lank(id, text) { var b = knapp("s-lank", null, function () { valj(id, true); }); add(b, el("b", null, byId[id].namn), el("span", null, text)); return b; }
    function rubrik(t, under) { var h = el("div", "s-ph"); add(h, add(el("div"), el("h3", null, t), under ? el("p", "s-om", under) : null), knapp("s-stang", "Stäng", function () { var f = hel ? rot.querySelector('[data-rum="' + hel + '"]') : knappar[val]; valj(null); if (f) f.focus({ preventScroll: true }); })); return h; }
    function panelDel(d) {
      add(panel, rubrik(d.namn, d.kort)); var l = lage(d);
      if (l) panel.appendChild(el("p", "status " + (l[0] === "vila" ? "" : l[0]), l[1]));
      panel.appendChild(el("p", "s-vad", d.vad));
      var f = ((vakten(d) || {}).fakta || []).concat(d.fakta || []), m = d.modell && modellLive[d.modell], j = d.jobb && d.jobb.namn && jobbLive[d.jobb.namn];
      if (m) { f.unshift(["Kostnad, 7 dagar", "cirka " + pris.format(m.usd) + " dollar"], ["Till halva priset", tal.format(m.batch) + " av " + tal.format(m.anrop) + " anrop"]); }
      if (d.jobb) { var t = dagtider(d.jobb, nu); f.unshift(["Går", (d.kort || "") + (t && t.length ? ", kl. " + t.map(kl).join(", ").replace(/, ([^,]*)$/, " och $1") : "")]); f.push(["Startas av", AV.filter(function (a) { return a[0] === d.jobb.av; })[0][1]]); }
      if (j && j.fel24) f.push(["Misslyckade starter, 24 timmar", tal.format(j.fel24)]);
      if (d.kod) f.push(["Finns i", d.kod]);
      rum.forEach(function (x) { if (!x.utanTrad && x.till.indexOf(d.id) >= 0) panel.appendChild(knapp("s-oppna", "Öppna " + x.namn, function () { x.el.click(); })); });
      if (f.length) { var dl = el("dl", "s-fakta"); f.forEach(function (x) { add(dl, el("dt", null, x[0]), el("dd", null, x[1])); }); panel.appendChild(dl); }
      [["Pratar med", d.till], ["Används av", hit[d.id]]].forEach(function (x) {
        var ls = (x[1] || []).filter(function (t) { return byId[t[0]]; }); if (!ls.length) return;
        panel.appendChild(el("h4", null, x[0])); var r = el("div", "s-lankar"); ls.forEach(function (t) { r.appendChild(lank(t[0], t[1])); }); panel.appendChild(r);
      });
    }
    function panelFlode(f) {
      add(panel, rubrik(f.namn, "Steg " + (steg + 1) + " av " + f.steg.length));
      var nav = el("div", "s-nav"), bak = knapp("s-steg", "Föregående", function () { spelar = false; steg--; visa(true); }), nasta = knapp("s-steg nasta", steg === f.steg.length - 1 ? "Från början" : "Nästa", function () { spelar = false; steg = (steg + 1) % f.steg.length; visa(true); });
      bak.disabled = steg === 0; add(nav, bak, nasta); panel.appendChild(nav);
      panel.appendChild(knapp("s-spela", spelar ? "Pausa" : "Spela upp", function () { spelar = !spelar; if (spelar && steg === f.steg.length - 1) steg = 0; visa(true); }));
      var ol = el("ol", "s-stegen");
      f.steg.forEach(function (x, i) { var li = el("li", i === steg ? "nu" : i < steg ? "klar" : null), b = knapp(null, null, function () { spelar = false; steg = i; visa(true); }); if (i === steg) b.setAttribute("aria-current", "step"); add(b, el("b", null, byId[x[0]].namn), el("span", null, x[1])); add(li, b); ol.appendChild(li); });
      panel.appendChild(ol);
    }
    function panelVila() {
      add(panel, hel ? rubrik("Hela Mila i siffror") : add(el("div", "s-ph"), el("h3", null, "Hela Mila i siffror"))); var dl = el("dl", "s-antal");
      K.grupper.forEach(function (g) { add(dl, el("dt", null, g.namn), el("dd", null, delar.filter(function (d) { return d.g === g.id; }).length)); }); panel.appendChild(dl);
      if (live && live.modeller.length) {
        panel.appendChild(el("h4", null, "Anrop per modell, 7 dagar"));
        var max = Math.max.apply(null, live.modeller.map(function (m) { return m.anrop; })), b = el("div", "s-staplar");
        live.modeller.slice().sort(function (x, y) { return y.anrop - x.anrop; }).forEach(function (m) {
          var d = delar.filter(function (x) { return x.modell === m.modell; })[0], r = el("div", "s-stapel"), s = el("i"); s.style.width = Math.max(1.5, m.anrop / max * 100) + "%"; if (!d) s.className = "forr";
          add(r, el("span", null, d ? d.namn : modellnamn(m.modell)), add(el("span", "s-bana"), s), el("span", "s-varde", tal.format(m.anrop))); r.title = "cirka " + pris.format(m.usd) + " dollar"; b.appendChild(r);
        });
        panel.appendChild(b);
        if (live.modeller.some(function (m) { return !delar.some(function (d) { return d.modell === m.modell; }); })) panel.appendChild(el("p", "s-fot", "Grå staplar är modeller som inte längre används till nya texter."));
      }
    }

    // ---- what is lit, and the lines
    function visa(flytta) {
      var f = flode && K.floden.filter(function (x) { return x.id === flode; })[0]; if (flode && !f) flode = null; if (val && !byId[val]) val = null;
      if (f && steg >= f.steg.length) steg = 0;
      var tanda = {}, nar = f ? f.steg[steg][0] : val;
      if (f) f.steg.forEach(function (s) { tanda[s[0]] = 1; });
      else if (val) { tanda[val] = 1; (byId[val].till || []).concat(hit[val] || []).forEach(function (t) { tanda[t[0]] = 1; }); }
      rot.classList.toggle("vald", !!nar);
      Object.keys(knappar).forEach(function (id) { var b = knappar[id]; b.classList.toggle("tand", !!tanda[id]); b.classList.toggle("nu", id === nar); b.setAttribute("aria-pressed", id === val ? "true" : "false"); });
      Array.prototype.forEach.call(karta.querySelectorAll(".s-mark"), function (b) { var id = b.getAttribute("data-m"); b.classList.toggle("tand", !!tanda[id]); b.classList.toggle("nu", id === nar); });
      Array.prototype.forEach.call(val1.children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-f") === flode ? "true" : "false"); });
      if (timer) { clearTimeout(timer); timer = 0; }
      // the panel is written anew: the button that had focus gets it back
      var hade = panel.contains(document.activeElement) && document.activeElement.className.split(" ").pop();
      panel.textContent = ""; panel.classList.toggle("oppen", !!nar || !!hel); if (flytta) rull = 0; panel.scrollTop = rull;
      if (f) panelFlode(f); else if (val) panelDel(byId[val]); else if (hel === "vakt") panelVakt(); else panelVila();
      if (!flytta) panel.scrollTop = rull;
      if (hade) { var igen = panel.querySelector("." + hade + ":not(:disabled)"); if (igen) igen.focus({ preventScroll: true }); }
      if (R) {
        Object.keys(R.marken).forEach(function (id) { R.marken[id].forEach(function (p) { p.g.classList.toggle("tand", !!tanda[id]); p.g.classList.toggle("nu", id === nar); }); });
        R.visa(val, f && f.steg, steg);
      } else strecka(f);
      // a walk plays itself to its end, one step at a time, for as long as it takes to read
      if (f && spelar) { if (steg < f.steg.length - 1) timer = setTimeout(function () { if (!rot.isConnected) return; steg++; visa(true); }, 2200 + f.steg[steg][1].length * 32); else { spelar = false; var sp = panel.querySelector(".s-spela"); if (sp) sp.textContent = "Spela upp"; } }
      if (f && flytta) { fram(knappar[nar]); var p = panel.querySelector("li.nu"); if (p && panel.scrollHeight > panel.clientHeight) panel.scrollTop = p.offsetTop - 60; }
    }
    function strecka(f) {
      while (linjer.firstChild) linjer.removeChild(linjer.firstChild);
      var K0 = karta.getBoundingClientRect(), q = K0.width ? karta.offsetWidth / K0.width : 1; linjer.setAttribute("width", karta.clientWidth); linjer.setAttribute("height", karta.clientHeight);
      var defs = sv("defs", {}), m = sv("marker", { id: "s-pil", viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 11, markerHeight: 11, markerUnits: "userSpaceOnUse", orient: "auto" }); m.appendChild(sv("path", { d: "M0 0L8 4L0 8Z", class: "s-pil" })); defs.appendChild(m); linjer.appendChild(defs);
      function lada(id) { var r = knappar[id].getBoundingClientRect(); return { l: (r.left - K0.left) * q, r: (r.right - K0.left) * q, t: (r.top - K0.top) * q, b: (r.bottom - K0.top) * q, x: ((r.left + r.right) / 2 - K0.left) * q, y: ((r.top + r.bottom) / 2 - K0.top) * q }; }
      function linje(fran, till, cls) {
        if (fran === till) return; var a = lada(fran), b = lada(till), d, k;
        if (b.l > a.r + 8 || a.l > b.r + 8) { var h = b.l > a.r, x1 = h ? a.r : a.l, x2 = h ? b.l - 2 : b.r + 2; k = Math.max(24, Math.abs(x2 - x1) * .45) * (h ? 1 : -1); d = "M" + x1 + " " + a.y + "C" + (x1 + k) + " " + a.y + " " + (x2 - k) + " " + b.y + " " + x2 + " " + b.y; }
        else if (Math.abs(b.y - a.y) < 160) { var x = Math.min(a.l, b.l), ut = x - 18; d = "M" + a.l + " " + a.y + "C" + ut + " " + a.y + " " + ut + " " + b.y + " " + (b.l - 2) + " " + b.y; }
        else { var n = b.t > a.b, y1 = n ? a.b : a.t, y2 = n ? b.t - 2 : b.b + 2; k = Math.max(24, Math.abs(y2 - y1) * .4) * (n ? 1 : -1); d = "M" + a.x + " " + y1 + "C" + a.x + " " + (y1 + k) + " " + b.x + " " + (y2 - k) + " " + b.x + " " + y2; }
        linjer.appendChild(sv("path", { d: d, class: "s-linje" + (cls ? " " + cls : ""), "marker-end": "url(#s-pil)" }));
      }
      if (f) for (var i = 1; i < f.steg.length; i++) linje(f.steg[i - 1][0], f.steg[i][0], i === steg ? "nu" : i < steg ? "klar" : "sen");
      else if (val) { (byId[val].till || []).forEach(function (t) { if (byId[t[0]]) linje(val, t[0]); }); (hit[val] || []).forEach(function (t) { linje(t[0], val, "in"); }); }
    }
    visa(false);
    panel.addEventListener("scroll", function () { if (rot.isConnected) rull = panel.scrollTop; });
    rot.addEventListener("focusin", function (ev) { fokusId = ev.target.getAttribute("data-id"); rumId = ev.target.getAttribute("data-rum"); });
    if (fokusId && fokusId === val && knappar[val] && document.activeElement === document.body) knappar[val].focus({ preventScroll: true });
    if (rumId && document.activeElement === document.body) { var fk = rot.querySelector('[data-rum="' + rumId + '"]'); if (fk) fk.focus({ preventScroll: true }); }
    rot.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && (val || flode || hel)) { ev.stopPropagation(); valj(null); } });
    // fonts and wrapping can move the parts after the first drawing
    if (root.ResizeObserver) new ResizeObserver(function () { if (!R && rot.isConnected) strecka(flode && K.floden.filter(function (x) { return x.id === flode; })[0]); }).observe(karta);
  }
  function rad(rum) { var k = el("div", "k-rad"); rum.forEach(function (x) { var s = x.el.style; s.width = s.height = s.left = s.top = ""; x.el.classList.remove("mitt"); k.appendChild(x.el); }); return k; }
  /** Before the map has come, or when it cannot: the stations all the same, and one line about the map. */
  function vantar(host, rum, text) { host.textContent = ""; add(host, add(el("div", "setup rymd vantar"), el("p", "s-ingress", text || ""), root.MilaRymd.smal() ? null : rad(rum)));
    if (rum.length && root.MilaRymd.smal()) root.MilaRymd.siffror(host.lastChild, rum, true); }
  root.MilaSetup = { draw: draw, dagtider: dagtider, idag: idag, gar: gar, kl: kl };
})(self);
