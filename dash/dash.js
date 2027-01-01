// Driftpanelen (milacoach.app/dash/): Mila's numbers for the admins only. Sign-in with a code by e-mail (Supabase Auth's e-mail OTP; no
// account is ever created here); the session stays on this browser while it is used, at most 30 days after the code (session.js: the
// refresh token kept on this device under one key, the access token in memory, renewed before it runs out; a network error never logs out,
// it shows "Offline" and retries), then the function `dashboard` answers aggregates only (_shared/dashboard.ts). Everything is drawn with the
// DOM's own text nodes and hand-made SVG: never markup from strings, no script from anywhere else. The living
// map (setup.js, rymd.js) is the page itself (2026-12-30, the owner: "ta bort alla flikar och bara ha detta"): the figures stand round it
// as stations, Produktion, Kod (when the server sends it), Vägar, Morgonrapport, Grind, TestFlight and Övrigt, each with its latest number
// and a way in to everything its tab held. The address names the open one (#flik=tf, #dag=), so the browser's Back leads to the map again.
(function () {
  "use strict";
  var SUPABASE = "https://vfjofaniwtudzvadxpsd.supabase.co";
  // the project's public (anon) key, as the app ships it; written in by publish_legal.sh from Secrets.plist (never in git)
  var ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZmam9mYW5pd3R1ZHp2YWR4cHNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MDk2NzIsImV4cCI6MjEwNzI4NTY3Mn0.uENQuzKYjhjoy5XUydXC5mz_HmpIIxGCw4exqJxGBnc";
  var FN = SUPABASE + "/functions/v1/dashboard";
  var LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  var DEMO = LOCAL && /^#demo\b/.test(location.hash);
  var SVGNS = "http://www.w3.org/2000/svg";
  var ENVS = [["as", "App Store", "--s1"], ["tf", "TestFlight", "--s2"], ["gr", "Granskning", "--s3"], ["okand", "Okänd", "--s4"]];
  var nf = new Intl.NumberFormat("sv-SE"), nf1 = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 1 }), nf2 = new Intl.NumberFormat("sv-SE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var $ = function (id) { return document.getElementById(id); };
  var data = null, mail = "", timer = null, retryT = null, lastLoad = 0, chosenDay = null, cardW = 600;

  // ---- small helpers (text only through textContent)
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; }
  function sv(tag, attrs) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function num(x) { var v = Number(x); return isFinite(v) ? v : 0; }
  function has(x) { return x !== null && x !== undefined && isFinite(Number(x)); }
  function f0(x) { return has(x) ? nf.format(Math.round(num(x))) : "–"; }
  function f1(x) { return has(x) ? nf1.format(num(x)) : "–"; }
  function usd(x) { return has(x) ? "$" + nf2.format(num(x)) : "–"; }
  function pct(x) { return has(x) ? nf.format(Math.round(num(x) * 100)) + " %" : "–"; }
  function kr(x) { return has(x) ? nf.format(Math.round(num(x))) + " kr" : "–"; }
  function sum(o) { var s = 0; for (var k in (o || {})) s += num(o[k]); return s; }
  function envColor(e) { for (var i = 0; i < ENVS.length; i++) if (ENVS[i][0] === e) return css(ENVS[i][2]); return css("--s4"); }
  function short(d) { return typeof d === "string" && d.length === 10 ? d.slice(8, 10) + "/" + String(Number(d.slice(5, 7))) : String(d); }
  function ratio(a, b) { return num(b) > 0 ? num(a) / num(b) : null; }

  // ---- the tooltip
  var tip = $("tip");
  function showTip(ev, head, rows) {
    while (tip.firstChild) tip.removeChild(tip.firstChild);
    tip.appendChild(el("div", "h", head));
    rows.forEach(function (r) {
      var row = el("div", "r"), name = el("span");
      if (r.color) { var i = el("i"); i.style.background = r.color; name.appendChild(i); }
      name.appendChild(document.createTextNode(r.label));
      row.appendChild(name); row.appendChild(el("b", null, r.value)); tip.appendChild(row);
    });
    tip.hidden = false;
    var x = ev.clientX + 14, y = ev.clientY + 14, w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function hideTip() { tip.hidden = true; }

  // ---- charts (hand-made SVG; thin marks, one axis, hairline grid, a crosshair with every series)
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  /** Columns per x (stacked when several series) or lines; series: [{label, color, values[]}]. */
  function chart(xs, series, o) {
    o = o || {};
    var W = Math.max(240, cardW), H = o.h || 150, L = 34, R = 8, T = 8, B = 20, pw = W - L - R, ph = H - T - B;
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, class: "chart", role: "img", "aria-label": o.label || "" });
    var max = 0;
    xs.forEach(function (_, i) {
      if (o.kind === "line") series.forEach(function (s) { max = Math.max(max, num(s.values[i])); });
      else max = Math.max(max, series.reduce(function (a, s) { return a + num(s.values[i]); }, 0));
    });
    max = o.max || niceMax(max);
    var y = function (v) { return T + ph - (v / max) * ph; }, step = pw / Math.max(xs.length, 1);
    for (var g = 0; g <= 4; g++) {
      var gv = max * g / 4, gy = y(gv);
      svg.appendChild(sv("line", { x1: L, x2: W - R, y1: gy, y2: gy, class: g === 0 ? "base" : "grid" }));
      var t = sv("text", { x: L - 5, y: gy + 3.5, "text-anchor": "end" }); t.textContent = o.fmt ? o.fmt(gv, true) : (max < 4 ? f1(gv) : f0(gv)); svg.appendChild(t);
    }
    var every = Math.ceil(xs.length / 10);
    xs.forEach(function (x, i) {
      if (i % every !== 0 && i !== xs.length - 1) return;
      var t = sv("text", { x: L + step * i + step / 2, y: H - 5, "text-anchor": "middle" }); t.textContent = o.xfmt ? o.xfmt(x) : short(x); svg.appendChild(t);
    });
    if (o.kind === "line") {
      series.forEach(function (s) {
        var d = xs.map(function (_, i) { return (i ? "L" : "M") + (L + step * i + step / 2).toFixed(1) + " " + y(num(s.values[i])).toFixed(1); }).join(" ");
        svg.appendChild(sv("path", { d: d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        var li = xs.length - 1;
        if (li >= 0) svg.appendChild(sv("circle", { cx: L + step * li + step / 2, cy: y(num(s.values[li])), r: 4, fill: s.color, stroke: css("--surface"), "stroke-width": 2 }));
      });
    } else {
      var bw = Math.min(24, Math.max(2, step - 2));
      xs.forEach(function (_, i) {
        var base = 0, cx = L + step * i + (step - bw) / 2, segs = series.filter(function (s) { return num(s.values[i]) > 0; });
        segs.forEach(function (s, j) {
          var v = num(s.values[i]), y0 = y(base), y1 = y(base + v), top = j === segs.length - 1, h = Math.max(0, y0 - y1 - (j ? 2 : 0));
          var r = top ? Math.min(4, bw / 2, h) : 0;
          var p = "M" + cx + " " + (y0 - (j ? 2 : 0)) + "V" + (y1 + r) + (r ? "Q" + cx + " " + y1 + " " + (cx + r) + " " + y1 : "") + "H" + (cx + bw - r) + (r ? "Q" + (cx + bw) + " " + y1 + " " + (cx + bw) + " " + (y1 + r) : "") + "V" + (y0 - (j ? 2 : 0)) + "Z";
          svg.appendChild(sv("path", { d: p, fill: s.color, class: "bar" }));
          base += v;
        });
      });
    }
    // the crosshair: the nearest x, every series' value
    var hair = sv("line", { y1: T, y2: T + ph, class: "hair", visibility: "hidden" }); svg.appendChild(hair);
    var hit = sv("rect", { x: L, y: T, width: pw, height: ph, class: "hit" }); svg.appendChild(hit);
    hit.addEventListener("pointermove", function (ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width, i = Math.max(0, Math.min(xs.length - 1, Math.floor((px - L) / step)));
      var hx = L + step * i + step / 2; hair.setAttribute("x1", hx); hair.setAttribute("x2", hx); hair.setAttribute("visibility", "visible");
      var rows = series.map(function (s) { return { label: s.label, color: s.color, value: o.fmt ? o.fmt(num(s.values[i])) : f1(s.values[i]) }; });
      if (series.length > 1 && o.kind !== "line") rows.push({ label: "Totalt", value: o.fmt ? o.fmt(series.reduce(function (a, s) { return a + num(s.values[i]); }, 0)) : f1(series.reduce(function (a, s) { return a + num(s.values[i]); }, 0)) });
      showTip(ev, o.xfmt ? o.xfmt(xs[i]) : String(xs[i]), rows);
    });
    hit.addEventListener("pointerleave", function () { hair.setAttribute("visibility", "hidden"); hideTip(); });
    return svg;
  }
  /** Horizontal bars, largest first: [{label, value, note}]. */
  function hbars(items, o) {
    o = o || {};
    items = items.filter(function (x) { return num(x.value) > 0; }).sort(function (a, b) { return num(b.value) - num(a.value); }).slice(0, o.top || 10);
    if (!items.length) return el("p", "empty", "Inget än.");
    var W = Math.max(240, cardW), row = 18, LW = o.lw || 130, H = items.length * row + 2, max = niceMax(num(items[0].value));
    var reserve = 16 + 6 * Math.max.apply(null, items.map(function (it) { return ((o.fmt ? o.fmt(it.value) : f0(it.value)) + (it.note ? " · " + it.note : "")).length; }));
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, class: "chart", role: "img", "aria-label": o.label || "" });
    items.forEach(function (it, i) {
      var yy = i * row + 3, w = Math.max(2, (num(it.value) / max) * (W - LW - reserve));
      var t = sv("text", { x: LW - 6, y: yy + 11, "text-anchor": "end" }); t.textContent = it.label; svg.appendChild(t);
      svg.appendChild(sv("path", { d: "M" + LW + " " + yy + "H" + (LW + w - 4) + "Q" + (LW + w) + " " + yy + " " + (LW + w) + " " + (yy + 4) + "V" + (yy + 10) + "Q" + (LW + w) + " " + (yy + 14) + " " + (LW + w - 4) + " " + (yy + 14) + "H" + LW + "Z", fill: o.color || css("--s1"), class: "bar" }));
      var v = sv("text", { x: LW + w + 6, y: yy + 11 }); v.textContent = (o.fmt ? o.fmt(it.value) : f0(it.value)) + (it.note ? " · " + it.note : ""); svg.appendChild(v);
      var hit = sv("rect", { x: 0, y: yy - 3, width: W, height: row, class: "hit" }); svg.appendChild(hit);
      hit.addEventListener("pointermove", function (ev) { showTip(ev, it.label, [{ label: o.unit || "Antal", value: o.fmt ? o.fmt(it.value) : f0(it.value) }].concat(it.note ? [{ label: "", value: it.note }] : [])); });
      hit.addEventListener("pointerleave", hideTip);
    });
    return svg;
  }
  function legend(series, line) {
    var l = el("div", "legend");
    series.forEach(function (s) { var k = el("span", "key"), sw = el("span", line ? "ln" : "sw"); sw.style.background = s.color; k.appendChild(sw); k.appendChild(document.createTextNode(s.label)); l.appendChild(k); });
    return l;
  }
  function envSeries(days, key) {
    return ENVS.map(function (e) { return { label: e[1], color: css(e[2]), values: days.map(function (d) { return num((d[key] || {})[e[0]]); }) }; })
      .filter(function (s) { return s.values.some(function (v) { return v > 0; }); });
  }

  // ---- cards
  var board;
  function card(title, tag, w) {
    var c = el("section", "card" + (w ? " w" + w : "")), h = el("h2");
    h.appendChild(el("span", null, title)); if (tag) h.appendChild(el("span", "tag", tag));
    c.appendChild(h); board.appendChild(c); cardW = c.clientWidth - 30; return c;
  }
  function tiles(parent, list) {
    var t = el("div", "tiles");
    list.forEach(function (x) {
      var d = el("div", "tile"); d.title = x.title || "";
      d.appendChild(el("div", "v", x.v)); d.appendChild(el("div", "l", x.l));
      if (x.d) d.appendChild(el("div", "d" + (x.dir ? " " + x.dir : ""), x.d));
      t.appendChild(d);
    });
    parent.appendChild(t); return t;
  }
  function note(parent, text) { parent.appendChild(el("p", "note", text)); }
  function missing(parent) { parent.appendChild(el("p", "empty", "Kunde inte hämtas just nu.")); }
  function envSplit(o) { return ENVS.filter(function (e) { return num((o || {})[e[0]]) > 0; }).map(function (e) { return e[1] + " " + f0(o[e[0]]); }).join(" · ") || "inga"; }
  function table(parent, head, rows) {
    var t = el("table", "t"), tr = el("tr");
    head.forEach(function (h) { tr.appendChild(el("th", null, h)); }); t.appendChild(tr);
    rows.forEach(function (r) { var row = el("tr"); r.forEach(function (c) { var td = el("td", c && c.cls ? c.cls : null, c && typeof c === "object" ? c.t : c); if (c && c.bg) td.style.background = c.bg; row.appendChild(td); }); t.appendChild(row); });
    var wrap = el("div", "tw"); wrap.appendChild(t); parent.appendChild(wrap);
  }

  // the names of the server's own vocabulary, in plain Swedish where the page shows them
  var NAMES = {
    daily: "Dagens pass", review: "Veckogenomgång", plan: "Veckoplan", challenge: "Utmaning", gait: "Löpteknik", support: "Support", raceplan: "Loppplan",
    racereadiness: "Loppberedskap", patterns: "Mönster", year: "Året", shoelife: "Skoliv", racepicks: "Loppförslag", mealplan: "Matplan", recipe: "Recept",
    recipesaved: "Sparade recept", cookbook: "Milas kokbok", avoidtags: "Kokboken: allergiorden", meal: "Måltid", runpair: "Duo: passpar", dailyprerun: "Duo: före passet", racejourney: "Loppresan", followq: "Följdfrågor",
    workout: "Pass", race: "Lopp", show: "Visa för någon", moment_shoe: "Sko", moment_milestone: "Milstolpe", moment_record: "Bästa insats", moment_mountain: "VO₂max-berget",
    moment_group: "Gruppmål", moment_journey: "Din resa", shopping: "Inköpslista", invite_buddy: "Kompisinbjudan", invite_group: "Gruppinbjudan", racepage: "Loppsida",
    year_link: "Årslänk", dish: "Rätt", year_food: "Årets favoriter", heatmap: "Värmekarta",
    en_mila: "En mil – en Mila", pi: "π-löparen", stjarnfall: "Stjärnfall", soluppgang: "Soluppgång", nyar: "Årets första km", logo: "Solen över fjällen", pheidippides: "Pheidippides",
    polar: "Polar", file: "Fil", manual: "Manuellt", strava: "Strava", coros: "COROS",
    sick: "Sjuk", injured: "Skadad", travel: "Resa", busy: "Upptagen", recovered: "Frisk igen", other: "Annat",
    unchanged: "Oförändrade", corrected: "Rättade", rejected: "Stoppade", error: "Utan svar",
    heavy: "Konton som drar mycket", tokens: "Nära tokenbudgeten", cap80: "AI-taket 80 %", support_form_cap: "Formulärets tak", support_reserved_cap: "Reserverat tak",
    support_mail_cap: "Supportmejlens tak", support_reserved_mail: "Reserverade mejl", billing_iap_key: "Betalning: nyckel", billing_iap_auth: "Betalning: inloggning", billing_notify_sig: "Betalning: signatur",
    production: "Produktion", development: "Utveckling", queued: "I kö", submitting: "Skickas", submitted: "Skickade", collecting: "Hämtas", done: "Klara", failed: "Misslyckade",
    new: "Nya", skipped: "Hoppade över", pending: "Väntar", course: "Bana", url: "Länk", asking: "Frågar", open: "Öppna",
    health: "Hälsodata", ai: "Coachen", social: "Kompisregler", statistik: "Anonym statistik", okand: "Okänd", "övriga": "Övriga"
  };
  var nm = function (k) { return NAMES[k] || String(k).replace(/_/g, " "); };
  // tratt-konton (#577, Patrik 2026-12-26, decisions/2026-12-26-tratten-raknar-konton.md): Första veckan's steps, in the order a runner
  // meets them (OnboardingGuide). The server counts accounts, each once at every step up to the furthest it reached (dash_tratt), so no
  // bar is longer than the one before. A step is marked when it shows, so the names are the screens', never an answer given there.
  // "Coachen läser / Om dig" is one step on two ways: the coach's reading of what was written before the account (new) and Om dig after it
  // (old). The start and the guide's end are green.
  var TRATT = [["accounts", "Nya konton"], ["consent", "Godkänna coachen"], ["told", "Coachen läser / Om dig"], ["questions", "Coachens frågor"],
    ["plan", "Coachens plan"], ["offer", "Erbjudandet"], ["started", "Startat Mila Coach"], ["done", "Introduktionen klar"]];
  var NOT_MEASURED = { watch_sends: "pass skickade till klockan", lock_screen_taps: "knapptryck på låsskärmen", results_views: "visningar av Mina resultat", duo_device_use: "Duo-skärmens användning",
    call_latency: "svarstid för direkta coachanrop", push_failures: "misslyckade pushnotiser", function_errors: "fel i funktionerna (bara larmen syns)", auto_renew_off: "avstängd förnyelse",
    installs: "installationer (finns i App Store Connect)", eval_runs: "busfröets utvärdering (körs lokalt)", deploys: "senaste driftsättningar" };

  // ---- the stations (dash-flikar, 2026-10-19; round the map since 2026-12-30): Produktion (the App Store's runners), TestFlight (the
  // testers'), Morgonrapport (the daily report, both builds side by side) and Övrigt (App Review's likely accounts and the unknown build).
  // Every per-runner number in one is its builds' only (the server asks per build); what has no runner behind it is shown once in each
  // under "Gemensamt". "setup" is the map itself.
  var TABS = [["as", "Produktion", "App Store"], ["kod", "Kod", "Kod"], ["tf", "TestFlight", "TestFlight"], ["rapport", "Morgonrapport", ""], ["ovr", "Övrigt", "Granskning och okänd"], ["vagar", "Vägar", ""], ["gate", "Grind", ""], ["setup", "Kartan", ""]];
  function tabColor(t) { return css(t === "tf" ? "--s2" : t === "ovr" || t === "kod" ? "--s4" : "--s1"); }
  // Kod exists only when the server sends envs.kod
  function shownTabs() { var k = !!(data && data.envs && data.envs.kod); return TABS.filter(function (x) { return x[0] !== "kod" || k; }); }
  // a link may name the station (#flik=tf); the mail's #dag= opens the report; else the map
  function hashTab() { var m = /[#&]flik=(as|kod|tf|rapport|ovr|vagar|gate|setup)\b/.exec(location.hash); return m ? m[1] : /#dag=/.test(location.hash) ? "rapport" : "setup"; }
  var tab = hashTab(), kartRull = 0, vaxlar = null;   // where the map was scrolled; the change of view that is about to be drawn
  /** Open a station or go back to the map; `fran` is the card pressed, so that the view grows out of it. */
  function setTab(t, fran) {
    if (t === tab) return;
    history.pushState(null, "", location.pathname + (t === "setup" ? (DEMO ? "#demo" : "") : (DEMO ? "#demo&" : "#") + "flik=" + t)); byt(t, fran);
  }
  function byt(t, fran) {
    var fore = tab, r = fran && fran.getBoundingClientRect(); if (fore === "setup") kartRull = scrollY;
    tab = t; hideTip(); vaxlar = { fran: fore, x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 2 : innerHeight / 2 };
    render(); scrollTo(0, t === "setup" ? kartRull : 0);
    var f = t === "setup" ? document.querySelector('[data-rum="' + fore + '"]') : $("tillbaka"); if (f) f.focus({ preventScroll: true });
  }
  addEventListener("popstate", function () { var t = hashTab(); if (t !== tab && data) byt(t); });
  /** A station's own head: its name and the way back. */
  function rumTopp(root) {
    var h = el("div", "rumtopp"), b = el("button", null, "Tillbaka till kartan"); b.type = "button"; b.id = "tillbaka"; b.addEventListener("click", function () { setTab("setup"); });
    h.appendChild(b); h.appendChild(el("h2", null, TABS.filter(function (x) { return x[0] === tab; })[0][1])); root.appendChild(h);
  }
  // keys 1–8 open the stations and the map, Escape goes back to it (not while typing)
  addEventListener("keydown", function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || !data || $("app").hidden || /input|textarea|select/i.test((ev.target && ev.target.tagName) || "")) return;
    if (ev.key === "Escape" && tab !== "setup") return setTab("setup");
    var st = shownTabs(), i = "12345678".indexOf(ev.key); if (i >= 0 && i < st.length) setTab(st[i][0]);
  });

  // ---- the stations' cards beside the map: the latest number, never a verdict of the page's own
  /** A small line of the latest days; the numbers stand in the card and in the station. */
  function gnist(v, farg) {
    var svg = sv("svg", { viewBox: "0 0 200 40", preserveAspectRatio: "none", class: "k-linje", "aria-hidden": "true" }), max = Math.max.apply(null, v.concat(1));
    var d = v.map(function (x, i) { return (i ? "L" : "M") + (i / Math.max(1, v.length - 1) * 200).toFixed(1) + " " + (37 - num(x) / max * 33).toFixed(1); }).join("");
    svg.appendChild(sv("path", { d: d + "L200 40L0 40Z", fill: farg, opacity: .14 })); svg.appendChild(sv("path", { d: d, fill: "none", stroke: farg, "stroke-width": 1.8, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" })); return svg;
  }
  /** One card: o = {v, l, sma: [[value, label]], text, status: [class, text], linje: values}. */
  function rumKort(id, till, sida, o) {
    var namn = TABS.filter(function (x) { return x[0] === id; })[0][1], farg = { as: "--s1", tf: "--s2", ovr: "--s4", kod: "--s4", vagar: "--s1", rapport: "--s3", gate: "--s4" }[id], b = el("button", "k-kort"); b.type = "button"; b.setAttribute("data-rum", id); b.style.setProperty("--k", css(farg));
    b.appendChild(el("span", "k-namn", namn));
    if (o.v !== undefined) { var h = el("span", "k-stor"); h.appendChild(el("b", null, o.v)); h.appendChild(el("span", null, o.l)); b.appendChild(h); }
    if (o.status) b.appendChild(el("span", "status " + o.status[0], o.status[1]));
    if (o.text) b.appendChild(el("span", "k-text", o.text));
    if (o.linje && o.linje.length > 1) b.appendChild(gnist(o.linje, css(farg)));
    if (o.sma) { var s = el("span", "k-sma"); o.sma.forEach(function (x) { var y = el("span"); y.appendChild(el("b", null, x[0])); y.appendChild(document.createTextNode(" " + x[1])); s.appendChild(y); }); b.appendChild(s); }
    b.addEventListener("click", function () { setTab(id, b); });
    return { id: id, namn: namn, till: till, sida: sida, farg: css(farg), serie: o.linje, el: b };
  }
  /** Produktion's free periods now, told apart: { week, code }. dash_money's trial counts both. Under KOD_MIN code accounts they are still
   *  in Produktion (envs.kod.in_prod) and come off here; from there on the server has already moved them to Kod. Every code gives a free
   *  period today; one with a price would count as paying and must then be told apart in dash_money instead. */
  function gratisNu(m) {
    var kod = (((data || {}).envs) || {}).kod || {}, alla = sum(m.trial), code = kod.in_prod ? Math.min(alla, num(kod.in_code)) : 0;
    return { week: alla - code, code: code };
  }
  /** Every station with what it has to say now, in the order they stand: the left side, then the right. */
  function rummen() {
    var d = data || {}, E = d.envs || {}, ut = [], as = E.as || {}, tf = E.tf || {}, ov = E.ovr || {}, g = as.growth || {}, m = as.money, c = as.coach || {}, v, r;
    // the day that is not over yet would look like a fall
    var idag = new Date(d.at || Date.now()).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
    var dau = function (e) { return (((e || {}).growth || {}).daily || []).filter(function (x) { return x.d < idag; }).slice(-30).map(function (x) { return sum(x.dau); }); }, tal = function (o) { return o ? f0(sum(o)) : "–"; };
    ut.push(rumKort("as", ["iphone", "appstore"], "v", { v: tal(g.active_1d), l: "aktiva senaste dygnet", linje: dau(as), status: num(c.stuck) ? ["warn", "Coachjobb som fastnat: " + f0(c.stuck)] : null,
      sma: [[m ? tal(m.active) : "–", "betalar"], [m ? f0(gratisNu(m).week) : "–", "i gratisveckan"], [tal(g.new_7d), "nya på 7 dagar"]] }));
    if (E.kod) { var ko = E.kod.outcome || {}; ut.push(rumKort("kod", ["appstore"], "v", { v: f0(E.kod.in_code), l: "i kodperiod nu", sma: [[f0(ko.paying), "betalar efter koden"], [f0(ko.ended), "koden slut"]] })); }
    v = (((d.vagar || {}).spans || []).filter(function (s) { return num(s.weeks) === 4; })[0] || {}).all;
    ut.push(rumKort("vagar", ["vagar"], "v", !d.vagar ? { text: "Kunde inte hämtas just nu." } : !d.vagar.open && !(v && (v.visits === null || num(v.visits))) ? { text: "Räkningen börjar när fler löpare har sagt ja." }
      : { v: v && v.visits !== null ? f0(v.visits) : "Färre än 100", l: "besök på 4 veckor", sma: ((v && v.pages) || []).filter(function (x) { return x.p !== "ovrigt"; }).slice(0, 2).map(function (x) { return [few(x.n), pg(x.p)]; }) }));
    r = (d.reports || [])[0];
    ut.push(rumKort("rapport", ["j-dagsrapport"], "h", !d.reports ? { text: "Kunde inte hämtas just nu." } : !r ? { text: "Den första sparas nästa morgon kl 07." } : { status: ["", "Dygnet " + short(r.day)], text: r.analysis || "Ingen analys den dagen." }));
    ut.push(rumKort("gate", ["grind"], "h", gateKort(d.gate)));
    ut.push(rumKort("tf", ["testflight"], "h", { v: tal((tf.growth || {}).active_7d), l: "aktiva på 7 dagar", linje: dau(tf), sma: [[tal((tf.growth || {}).new_7d), "nya på 7 dagar"]] }));
    ut.push(rumKort("ovr", ["appreview"], "h", { v: tal((ov.growth || {}).accounts), l: "från granskning och okänt bygge" }));
    return ut;
  }
  function gateKort(g) {
    if (!g) return { text: "Kunde inte hämtas just nu." };
    var runs = g.runs || [], r = runs.filter(function (x) { return x.status === "running" && !stale(x); })[0] || runs[0]; if (!r) return { text: "Inga körningar rapporterade än." };
    var st = stale(r) ? "lost" : r.status, s = GSTATUS[st] || [st, ""], ton = { ok: "ok", bad: "bad", warn: "warn", run: "run" }[s[1]] || "";
    return { status: [ton, s[0] + (st === "running" && r.step ? ": " + stepLabel(r.step) : st === "failed" && r.failed_step ? " i " + stepLabel(r.failed_step) : "")], text: (r.branch || "–") + ", " + (st === "running" ? "startade " : "") + when(st === "lost" ? r.beat_at : r.ended_at && st !== "running" ? r.ended_at : r.started_at) };
  }

  /** A section: its heading, then its own grid (so dense packing never pulls a card above its heading). */
  function section(title, tag) {
    var root = $("board"), h = el("h3", "section"); h.appendChild(el("span", null, title)); if (tag) h.appendChild(el("span", "tag", tag)); root.appendChild(h);
    board = el("div", "grid"); root.appendChild(board);
  }

  // ---- the panels
  function render() {
    var root = $("board"), y = scrollY;
    while (root.firstChild) root.removeChild(root.firstChild);
    var d = data || {}, envs = d.envs || {};
    $("asof").textContent = d.at ? "Uppdaterad " + new Date(d.at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" }) : "";
    if (tab === "kod" && !envs.kod) tab = "setup";
    if (tab === "setup") { setupTab(y); return vaxla(root); }
    rumTopp(root); rum(d, envs); if (scrollY !== y) scrollTo(0, y); vaxla(root);
  }
  /** The view just opened grows out of the card that was pressed; the map comes back from a little closer. */
  function vaxla(root) {
    var v = vaxlar; vaxlar = null; if (!v || !root.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.style.transformOrigin = v.x + "px " + (v.y - 50) + "px";
    root.animate([{ opacity: 0, transform: tab === "setup" ? "scale(1.05)" : "scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  function rum(d, envs) {
    board = el("div", "grid"); $("board").appendChild(board);
    if (tab === "rapport") return reportTab(d.reports);
    if (tab === "vagar") return vagarTab(d.vagar);
    if (tab === "gate") { gateTab(d.gate); return gatePollSoon(); }
    var e = envs[tab] || {}, name = TABS.filter(function (t) { return t[0] === tab; })[0][2];
    if (tab === "ovr") {
      var o = card("Övrigt", "granskning och okänd byggtyp", 2);
      note(o, "Granskning = troliga konton från Apples granskning (bara sandlådeköp, versioner som inte släppts). Okänd = kontot har inte rapporterat någon byggtyp än. Ingen av dem räknas i Produktion eller TestFlight; här finns allt om dem, så inget försvinner.");
    }
    if (tab === "kod") return kodTab(e);
    section(name, tab === "ovr" ? "bara dessa konton" : "bara " + name + "s löpare");
    growthPanels(e.growth, e.tratt);
    moneyPanels(e.money, e.est);
    aiPanels(e.ai, e.est, e.cost_runner, d.common, d.reports);
    coachPanels(e.coach);
    usagePanels(e.usage);
    racesPanel(e.races);
    supportPanels(e.support);
    systemPanels(e.system);
    section("Gemensamt", "samma för alla byggen: utan löpare bakom");
    commonPanels(d.common || null, d.not_measured);
  }

  // the Kod tab: accounts in an offer-code period that do not pay after it; the small form (fewer than KOD_MIN accounts) is only the count
  // KOD_MIN is the server's (_shared/kod.ts), sent with the data; 5 only for days stored before it was sent (b42-laga-fynd, #165)
  function kodMin(x) { return num(x && x.min) || 5; }
  // kod-erbjudande (Patrik 2026-12-07, "vilka koder som används"): one row per offer the code accounts' latest code was in, named as in App
  // Store Connect; how they split only when the server sends it (every offer from KOD_MIN accounts). No list from the server: no card.
  function kodOffers(e) {
    if (!Array.isArray(e.offers)) return;
    var c = card("Erbjudanden som används", "namnet i App Store Connect", 2), min = kodMin(e);
    if (!e.offers.length) { c.appendChild(el("p", "empty", "Ingen kod inlöst ännu.")); return; }
    var dash = function (x, k) { return x.split ? f0(x.split[k]) : "–"; };
    table(c, ["Erbjudande", "Konton", "I kodperiod", "Koden slut", "Betalar efter", "Slutade betala"], e.offers.map(function (x) {
      return [x.offer ? x.offer : { t: "Namn saknas", cls: "empty" }, f0(x.used), dash(x, "in_code"), dash(x, "ended"), dash(x, "paying"), dash(x, "left")];
    }));
    note(c, "Apple säger vilket erbjudande en kod hör till, inte vilken enskild kod som löstes in: alla engångskoder i ett erbjudande räknas ihop. Konton = de vars senaste kod var i erbjudandet, även de som betalar nu. Namn saknas = Apple har inte sagt namnet än. Hur det gått visas bara när varje erbjudande har minst " + f0(min) + " konton.");
  }
  function kodTab(e) {
    var o = e.outcome || {}, pay = num(o.paying), left = num(o.left), end = num(o.ended);
    section("Kod", "konton vars senaste transaktion fortfarande är en erbjudandekod");
    var c = card("Koder", "", 2);
    tiles(c, [{ v: f0(e.in_code), l: "I kodperiod nu" }, { v: f0(end), l: "Koden slut, inget betalt efter" },
      { v: f0(pay), l: "Betalar efter koden", d: "räknas i Produktion" }, { v: f0(left), l: "Gick vidare efter koden, betalar inte nu", d: "räknas i Produktion" },
      { v: pay + left + end > 0 ? pct((pay + left) / (pay + left + end)) : "–", l: "Andel som gick vidare efter koden" }]);
    if (e.small) { note(c, "Kod = konton som löst in en erbjudandekod i App Store och inte har betalat efter den. Färre än " + f0(kodMin(e)) + " konton: bara antal visas, och de räknas fortfarande i Produktion."); kodOffers(e); return; }
    note(c, "Kod = konton som löst in en erbjudandekod i App Store och inte har betalat efter den. De räknas inte i Produktion.");
    kodOffers(e);
    growthPanels(e.growth, e.tratt);
    moneyPanels(e.money, e.est);
    aiPanels(e.ai, e.est, e.cost_runner, (data || {}).common, (data || {}).reports);
    coachPanels(e.coach);
    usagePanels(e.usage);
    racesPanel(e.races);
    supportPanels(e.support);
    systemPanels(e.system);
  }

  // the report's counts: a cell per build ({tf, as, okand, gr, na}); "na" has no account and is common
  function cellOf(r, k) { return (((r || {}).numbers || {}).counts || {})[k] || {}; }
  var KEYS = [["active_day", "Aktiva löpare, dygnet"], ["active_7d", "Aktiva löpare, 7 dagar"], ["active_30d", "Aktiva löpare, 30 dagar"], ["accounts_new", "Nya konton"],
    ["accounts_total", "Konton totalt"], ["subs_active", "Aktiva prenumerationer"], ["subs_trial_active", "I gratisveckan nu"], ["subs_trial_started", "Gratisveckor startade"],
    ["subs_code_started", "Startade med erbjudandekod"], ["subs_started", "Prenumerationer startade"], ["subs_cancelled", "Avslutade eller utgångna"], ["texts_total", "Coachtexter skrivna"], ["texts_failed", "Misslyckade coachjobb"],
    ["calls_total", "AI-anrop (liggaren)"], ["queue_stuck", "Coachjobb som fastnat"], ["support_chat_threads", "Supporttrådar i appen"], ["support_escalations", "Eskaleringar"],
    ["support_form", "Supportformuläret (webben)"], ["shares_total", "Delningar"], ["consent_ai_given", "Coachen: godkänt"], ["consent_ai_withdrawn", "Coachen: återkallat"]];

  function reportTab(reports) {
    if (!reports) return missing(card("Morgonrapporten", null, 2));
    if (!reports.length) { var e0 = card("Morgonrapporten", null, 2); e0.appendChild(el("p", "empty", "Ingen sparad rapport än: den första sparas nästa morgon kl 07.")); return; }
    var hashDay = /#dag=(\d{4}-\d{2}-\d{2})/.exec(location.hash);
    var day = chosenDay || (hashDay && hashDay[1]) || reports[0].day, idx = 0;
    reports.forEach(function (x, i) { if (x.day === day) idx = i; });
    var r = reports[idx], prev = reports[idx + 1] || null;
    // the conclusions, large, with the day picker
    var c = card("Coachens slutsatser", "dygnet " + r.day, 4); c.classList.add("lead");
    var days = el("div", "days");
    reports.slice(0, 21).forEach(function (x) {
      var b = el("button", x.day === r.day ? "on" : null, short(x.day)); b.type = "button"; b.title = x.day;
      b.addEventListener("click", function () { chosenDay = x.day; history.replaceState(null, "", "#dag=" + x.day); render(); });
      days.appendChild(b);
    });
    c.appendChild(days);
    c.appendChild(el("p", "analysis big", r.analysis || "Ingen analys den dagen (coachen kunde inte tillfrågas)."));
    note(c, "Dygnet " + r.day + " i svensk tid. Coachen skrev slutsatserna från siffrorna för båda byggena; de gäller hela rapporten (gemensamt). Admin- och granskarkonton är inte med. Önskemålens citat och korrläsningens exempel står bara i mejlet.");
    // b41-kod-dash: the day's Kod as kept with the report (from KOD_MIN accounts not in App Store's numbers below; fewer: counts only)
    var kd = (r.numbers || {}).kod;
    if (kd) {
      var kn = num(kd.in_code) + num(kd.ended), km = kodMin(kd), kc = card("Kod", kn >= km ? "erbjudandekoder: inte med i App Store nedan" : "erbjudandekoder: färre än " + f0(km) + ", räknas i App Store nedan", 4);
      kc.appendChild(el("p", "sub", "I kodperiod nu " + f0(kd.in_code) + " · koden slut, inget betalt efter " + f0(kd.ended) + " · betalar efter koden " + f0(kd.paying) + " · gick vidare efter koden, betalar inte nu " + f0(kd.left)));
      if (kd.today) kc.appendChild(el("p", "sub", "Under dygnet: " + Object.keys(kd.today).map(function (k) { var l = KEYS.filter(function (x) { return x[0] === k; })[0]; return (l ? l[1] : k) + " " + f0(kd.today[k]); }).join(", ")));
      else if (kd.failed) kc.appendChild(el("p", "sub", "Kods dygn kunde inte räknas (App Store är ändå utan dem)."));
    }
    // the key numbers, App Store and TestFlight side by side
    [["as", "App Store", "Produktion"], ["tf", "TestFlight", "testare, inte marknaden"]].forEach(function (b) {
      var k = card(b[1], b[2], 2); k.classList.add("env-" + b[0]);
      var v = function (key) { return num(cellOf(r, key)[b[0]]); }, pv = function (key) { return prev ? num(cellOf(prev, key)[b[0]]) : null; };
      var delta = function (key) { var p = pv(key); if (p === null) return ""; var dd = v(key) - p; return (dd > 0 ? "+" : dd < 0 ? "−" : "±") + f0(Math.abs(dd)) + " mot dagen före"; };
      var cost = (((r.numbers || {}).aiCost) || {})[b[0]];
      tiles(k, [{ v: f0(v("active_day")), l: "Aktiva löpare", d: delta("active_day") }, { v: f0(v("accounts_new")), l: "Nya konton", d: delta("accounts_new") },
        { v: f0(v("subs_trial_started")), l: "Gratisveckor startade", d: delta("subs_trial_started") }, { v: f0(v("subs_started")), l: "Prenumerationer startade", d: delta("subs_started") },
        { v: f0(v("subs_active")), l: "Aktiva prenumerationer", d: b[0] === "tf" ? "sandlåda" : delta("subs_active") }, { v: f0(v("texts_total")), l: "Coachtexter", d: delta("texts_total") },
        { v: f0(v("texts_failed")), l: "Misslyckade jobb", dir: v("texts_failed") ? "down" : "" }, { v: f0(v("support_escalations")), l: "Eskaleringar i appen" },
        { v: cost ? usd(cost.total) : "–", l: "AI-kostnad (uppsk.)", d: cost ? f0(cost.users) + " löpare · median " + usd(cost.median) : "" }]);
    });
    // every key number in one table: the builds as columns, what has no account as "gemensamt"
    var t = card("Nyckeltal", "per bygge", 2), rows = [];
    KEYS.forEach(function (k) {
      var x = cellOf(r, k[0]); if (!Object.keys(x).length) return;
      rows.push([k[1], f0(x.as), f0(x.tf), f0(num(x.okand) + num(x.gr)), num(x.na) ? f0(x.na) : "–"]);
    });
    var ac = (r.numbers || {}).aiCost || {};
    rows.push(["AI-kostnad (USD, uppsk.)", ac.as ? usd(ac.as.total) : "–", ac.tf ? usd(ac.tf.total) : "–", ac.okand ? usd(ac.okand.total) : "–", usd((r.numbers || {}).costUsd)]);
    table(t, ["Mått", "App Store", "TestFlight", "Övrigt", "Gemensamt"], rows);
    note(t, "Gemensamt = sådant utan konto bakom (webbformuläret, appens larm) och dygnets hela AI-kostnad. Övrigt = okänd byggtyp och granskning.");
    var all = Object.keys(((r.numbers || {}).counts) || {}).filter(function (k) { return !KEYS.some(function (x) { return x[0] === k; }); }).sort();
    if (all.length) {
      var det = el("details", "more"); det.appendChild(el("summary", null, "Alla " + all.length + " övriga mått"));
      var holder = el("div"); det.appendChild(holder); t.appendChild(det);
      table(holder, ["Mått", "App Store", "TestFlight", "Övrigt", "Gemensamt"], all.map(function (k) { var x = cellOf(r, k); return [nm(k), f0(x.as), f0(x.tf), f0(num(x.okand) + num(x.gr)), num(x.na) ? f0(x.na) : "–"]; }));
    }
    // the history, both builds
    var hist = reports.slice(0, 60).slice().reverse(), xs = hist.map(function (x) { return x.day; });
    var per = function (key, b) { return hist.map(function (x) { return num(cellOf(x, key)[b]); }); };
    var two = function (key) { return [{ label: "App Store", color: tabColor("as"), values: per(key, "as") }, { label: "TestFlight", color: tabColor("tf"), values: per(key, "tf") }]; };
    [["active_day", "Aktiva löpare per dygn", "line"], ["accounts_new", "Nya konton per dygn", "bar"], ["texts_total", "Coachtexter per dygn", "line"], ["subs_trial_started", "Gratisveckor startade per dygn", "bar"]].forEach(function (h) {
      var k = card(h[1], hist.length + " dagar", 2), s = two(h[0]);
      k.appendChild(legend(s, h[2] === "line")); k.appendChild(chart(xs, s, { kind: h[2] === "line" ? "line" : null, label: h[1] }));
    });
    var cc = card("AI-kostnad per dygn", "USD, uppskattning", 2);
    var cs = [{ label: "App Store", color: tabColor("as"), values: hist.map(function (x) { return num((((x.numbers || {}).aiCost || {}).as || {}).total); }) },
      { label: "TestFlight", color: tabColor("tf"), values: hist.map(function (x) { return num((((x.numbers || {}).aiCost || {}).tf || {}).total); }) },
      { label: "Hela appen (gemensamt)", color: css("--s4"), values: hist.map(function (x) { return num((x.numbers || {}).costUsd); }) }];
    cc.appendChild(legend(cs, true)); cc.appendChild(chart(xs, cs, { kind: "line", fmt: function (v, axis) { return axis ? "$" + f0(v) : usd(v); }, label: "AI-kostnad per dygn" }));
    note(cc, "Per bygge: löparnas kostnad enligt rapporten (per inloggning, admin och granskning inte med). Hela appen: allt, även det utan löpare bakom.");
    var fj = card("Misslyckade jobb och eskaleringar", hist.length + " dagar", 2);
    var fs = [{ label: "Misslyckade, App Store", color: tabColor("as"), values: per("texts_failed", "as") }, { label: "Misslyckade, TestFlight", color: tabColor("tf"), values: per("texts_failed", "tf") },
      { label: "Eskaleringar (alla)", color: css("--s3"), values: hist.map(function (x) { var o = cellOf(x, "support_escalations"); return num(o.as) + num(o.tf) + num(o.okand) + num(o.gr) + num(o.na); }) }];
    fj.appendChild(legend(fs)); fj.appendChild(chart(xs, fs, { label: "Misslyckade jobb och eskaleringar" }));
  }

  /** tratt-konton (#577): Första veckan. Up to the guide's end each bar is new accounts, never longer than the one before, with how many were
   *  lost since it; after the start the shares are of those who started and whose day has passed. The rest stands behind Så räknas det. */
  function trattCard(t) {
    var c = card("Första veckan", "nya konton, 30 dagar", 1);
    if (!t) return missing(c);
    var gone = t.deleted || {}, n = function (k) { return num(t[k]) + num(gone[k]); }, acc = n("accounts");
    var rows = TRATT.map(function (r, i) { return { key: r[0], label: r[1], value: n(r[0]), lost: i ? n(TRATT[i - 1][0]) - n(r[0]) : 0 }; });
    // a deleted account's steps are least numbers (dash_tratt), so with any of them in the bars a loss is not exact
    var worst = 0, ca = num(gone.accounts) ? "ca " : "";
    rows.forEach(function (r, i) { if (r.lost > rows[worst].lost) worst = i; });
    if (worst) c.appendChild(el("p", "lead", "Flest faller bort före ”" + rows[worst].label + "”: " + ca + f0(rows[worst].lost) + " av " + f0(rows[worst - 1].value) + "."));
    var W = Math.max(240, cardW), row = 22, X = 156, svg = sv("svg", { viewBox: "0 0 " + W + " " + rows.length * row, class: "chart", role: "img",
      "aria-label": "Tratten: " + rows.map(function (r) { return r.label + " " + f0(r.value); }).join(", ") });
    rows.forEach(function (r, i) {
      var y = i * row + 2, w = Math.max(r.value ? 2 : 0, r.value / Math.max(1, acc) * Math.max(20, W - X - 136));
      var l = sv("text", { x: X - 8, y: y + 13, "text-anchor": "end" }); l.textContent = r.label; svg.appendChild(l);
      if (w) svg.appendChild(sv("rect", { x: X, y: y, width: w, height: 18, rx: 3, fill: r.key === "started" || r.key === "done" ? css("--s3") : tabColor(tab), class: "bar" }));
      var v = sv("text", { x: X + 6 + w, y: y + 13 }); v.textContent = f0(r.value) + (i && acc ? " · " + pct(r.value / acc) : ""); svg.appendChild(v);
      if (r.lost > 0) { var d = sv("text", { x: W, y: y + 13, "text-anchor": "end" }); d.textContent = ca + "−" + f0(r.lost); svg.appendChild(d); }
    });
    c.appendChild(svg);
    note(c, "Startat Mila Coach: första veckan utan köp " + f0(n("week")) + ", gratisvecka i App Store " + f0(n("trial")) + ", betalt direkt " + f0(n("paid")) + ", kod " + f0(n("code")) + "."
      + (num(t.started_early) ? " Därtill " + f0(t.started_early) + " som startat utan att komma till erbjudandet i introduktionen." : ""));
    var after = function (label, k) { var of = num(t[k + "_of"]); return [label, of ? f0(t[k]) + " av " + f0(of) : { t: "för tidigt", cls: "empty" }, of ? pct(num(t[k]) / of) : ""]; };
    // an account with a code is never counted in the payment (dash_tratt), so on Kod's tab the row could only ever say "för tidigt"
    table(c, ["Efter starten", "Konton", "Andel"], [after("Tillbaka dag 2", "back_d2"), after("Tillbaka dag 7", "back_d7")].concat(tab === "kod" ? [] : [after("Betalat efter första veckan eller gratisveckan", "converted")]));
    var det = el("details", "more"); det.appendChild(el("summary", null, "Så räknas det"));
    note(det, "Bara konton som skapats de senaste 30 dagarna. Varje konto räknas en gång per steg, fram till det steg det kommit längst. Ett steg räknas när skärmen visas, inte när löparen svarat. Procenten är av nya konton, och siffran med minus är hur många som föll bort sedan steget före.");
    note(det, "Den som gått förbi ett steg räknas dit också: den som löst in en kod ser aldrig erbjudandet, och den som inte godkänner coachen går direkt till erbjudandet utan frågor och plan. Utan att godkänna coachen har " + f0(t.declined) + " konton gått vidare.");
    note(det, "Coachen läser är den nya vägen, där löparen skrev före kontot. Om dig är samma steg på den äldre vägen, efter kontot.");
    note(det, "Dag 1 är dagen då introduktionen kom till väntan på första veckan, eller dagen då coachen godkändes om det var senare. Dag 2 och dag 7 räknas bara för dem vars dag har gått, och betalningen från åtta dagar efter att första veckan eller gratisveckan började. Konton med kod räknas inte i betalningen.");
    note(det, "På den äldre vägen kom Apple Hälsa och klockor efter kontot: " + f0(t.old_health) + " konton nådde Apple Hälsa och " + f0(t.old_sources) + " klockorna. En ny installation tar dem före kontot, och de räknas då utan konto i Morgonrapporten.");
    if (t.deleted) note(det, "Raderade konton räknas med i staplarna" + (num(gone.accounts) >= 3 ? " (" + f0(gone.accounts) + " av de nya)" : "") + ", men inte i tabellen. För dem finns bara antal per steg, så siffrorna är ungefärliga när de är med." + (num(gone.code_unknown) ? " Ett raderat konto med kod räknas som startat bara när det går att se att det kom till väntan på första veckan." : ""));
    note(det, "Installationer syns bara i App Store Connect.");
    c.appendChild(det);
  }

  function growthPanels(g, tratt) {
    var c = card("Tillväxt", "konton och aktiva", 1);
    if (!g) return missing(c);
    var dau = sum(g.active_1d), wau = sum(g.active_7d), mau = sum(g.active_30d), split = Object.keys(g.accounts || {}).length > 1;
    tiles(c, [{ v: f0(sum(g.accounts)), l: "Konton totalt", d: split ? envSplit(g.accounts) : "" }, { v: f0(sum(g.new_1d)), l: "Nya, 24 h", d: "7 d: " + f0(sum(g.new_7d)) },
      { v: f0(dau), l: "Aktiva 1 d (DAU)", d: split ? envSplit(g.active_1d) : "" }, { v: f0(wau), l: "Aktiva 7 d (WAU)" },
      { v: f0(mau), l: "Aktiva 30 d (MAU)" }, { v: pct(ratio(dau, mau)), l: "DAU / MAU", d: "WAU/MAU " + pct(ratio(wau, mau)) }]);
    var since = g.active_from ? " Öppnandet räknas från " + g.active_from + " (app 1.8 och senare). Före det, och för äldre appar, räknas bara den som gjorde något i Mila, så de siffrorna är minst så många." : " Appar äldre än 1.8 säger inte när de öppnas; där räknas bara den som gjorde något i Mila.";
    note(c, "Aktiv = löparen öppnade Mila eller gjorde något i den (frågade coachen, bockade av ett pass, svarade på ett samtycke, skrev till supporten). En telefon som väcks i bakgrunden räknas inte." + since + " Räknas från och med dagen kontot kom förbi betalväggen: gratisveckan eller köpet startade, även om det sedan gått ut. Konton som inte startat gratisvecka eller köp räknas inte. Konton totalt och Nya räknar alla konton.");
    var days = g.daily || [], xs = days.map(function (x) { return x.d; });
    var n = card("Nya konton per dag", xs.length + " dagar", 2), ns = envSeries(days, "new");
    n.appendChild(legend(ns)); n.appendChild(chart(xs, ns, { label: "Nya konton per dag" }));
    var a = card("Aktiva löpare per dag (förbi betalväggen)", xs.length + " dagar", 2), as = envSeries(days, "dau");
    a.appendChild(legend(as, true)); a.appendChild(chart(xs, as, { kind: "line", label: "Aktiva löpare per dag, förbi betalväggen" }));
    note(a, "Räknar bara konton som startat gratisvecka eller prenumeration den dagen eller tidigare, även om den sedan gått ut. Det löparen gör före betalväggen räknas inte; siffran är samma regel som Aktiva 1 d ovan." + (g.active_from ? " Dagarna före " + g.active_from + " är minst så många." : ""));
    var co = card("Land", "App Store-land, minst 3 per land", 1);
    co.appendChild(hbars((g.countries || []).map(function (x) { return { label: nm(x.c), value: x.n }; }), { label: "Konton per land", lw: 80, color: tabColor(tab) }));
    note(co, "Landet från App Store-kontot vid senaste samtycket, bara de konton som visas här. Länder med färre än 3 konton här ligger i Övriga, som bara visas när de är minst 3.");
    trattCard(tratt);
    var k = card("Kohorter", "tillbaka dag 1, 7 och 30", 1), rows = (g.cohorts || []).slice().reverse().map(function (x) {
      var cell = function (v) { if (!has(v)) return { t: "–" }; var p = ratio(v, x.n); return { t: pct(p), cls: "heat", bg: "color-mix(in srgb, " + tabColor(tab) + " " + Math.round((p || 0) * 70) + "%, transparent)" }; };
      return [x.w, f0(x.n), cell(x.d1), cell(x.d7), cell(x.d30)];
    });
    if (rows.length) table(k, ["Vecka", "Startade", "Dag 1", "Dag 7", "Dag 30"], rows); else k.appendChild(el("p", "empty", "Inga kohorter än."));
    note(k, "Kontots startvecka; andel som öppnade Mila eller gjorde något i den just den dagen (även före betalväggen). – = kohorten är inte gammal nog.");
  }

  function moneyPanels(m, est) {
    var sandbox = tab !== "as" && tab !== "kod", code = tab === "kod";
    var c = card("Pengar", sandbox ? "sandlådeköp, inga riktiga pengar" : code ? "kodperiod, ingen betalning" : "prenumerationer", 2);
    if (!m) return missing(c);
    est = est || {};
    var via = ((((data || {}).envs || {}).as) || {}).via_code;
    var conv = ratio(m.cohort_converted, m.cohort_trials);
    var fri = tab === "as" ? gratisNu(m) : { week: sum(m.trial), code: 0 };
    tiles(c, [{ v: f0(sum(m.active)), l: sandbox ? "Betalande (sandlåda)" : code ? "Kod med pris" : "Betalande nu", d: tab === "as" && num(via) > 0 ? "varav via kod " + f0(via) : "" }, { v: f0(fri.week), l: code ? "Gratis kod" : "I gratisveckan" }].concat(fri.code ? [{ v: f0(fri.code), l: "Gratis med kod" }] : []).concat([
      { v: sandbox || code ? "–" : kr(est.mrr_sek), l: "MRR (uppsk., netto)", d: sandbox ? "sandlådan ger inga pengar" : code ? "kodens pris sparas inte" : "ARR " + kr(est.arr_sek) }, { v: code ? "–" : pct(conv), l: "Gratisvecka → betalt", d: f0(m.cohort_converted) + " av " + f0(m.cohort_trials) },
      { v: f0(m.ended_30d), l: "Avslutade, 30 d" }, { v: f0(m.refunded_30d), l: "Återbetalda, 30 d" }, { v: f0(m.retry), l: "Betalningsproblem nu", d: "grace eller nytt försök" }]));
    var plans = m.by_plan || {}, pl = [["monthly", "Månad"], ["yearly", "År (och år betalt per månad)"], ["other", "Annan"]].map(function (p) {
      return { label: p[1], value: ENVS.reduce(function (a, e) { return a + num(plans[e[0] + ":" + p[0]]); }, 0) };
    });
    c.appendChild(el("p", "sub", "Betalande per plan"));
    c.appendChild(hbars(pl, { label: "Betalande per plan", lw: 190, color: tabColor(tab) }));
    note(c, sandbox ? "TestFlight och granskning köper i sandlådan: siffrorna visar att köpflödet fungerar, inte intäkter."
      : code ? "Koden ger inget listpris här: MRR och marginal visas inte."
      : "Uppskattning: listpris " + f0(est.price_monthly) + " kr/mån och " + f0(est.price_yearly) + " kr/år, minus moms 25 % och Apples 15 %. År betalt per månad kan inte skiljas från år. Betalningslarmen ligger under Gemensamt.");
    var w = m.weekly || [], xs = w.map(function (x) { return x.w; }), xf = function (x) { return String(x).replace(/^\d{4}-/, ""); };
    var s = card("Prenumerationer per vecka", "12 veckor", 1);
    var ser = [{ label: "Gratisveckor", color: css("--s1"), values: w.map(function (x) { return x.trials; }) }, { label: "Betalt direkt", color: css("--s2"), values: w.map(function (x) { return x.paid; }) },
      { label: "Blev betalande", color: css("--s3"), values: w.map(function (x) { return x.converted; }) }, { label: "Avslutade", color: css("--s4"), values: w.map(function (x) { return x.ended; }) }];
    s.appendChild(legend(ser, true)); s.appendChild(chart(xs, ser, { kind: "line", xfmt: xf, label: "Prenumerationer per vecka" }));
    note(s, "Återbetalda per vecka: " + w.slice(-6).map(function (x) { return xf(x.w) + " " + f0(x.refunded); }).join(", ") + ". Avstängd förnyelse sparas inte: avslut syns när perioden gått ut.");
  }

  function aiPanels(ai, est, runner, common, reports) {
    var c = card("AI-kostnad", "löparna här, uppskattning", 2);
    if (!ai) return missing(c);
    est = est || {}; runner = runner || null;
    var cap = num(((common || {}).ai || {}).cap);
    tiles(c, [{ v: runner ? usd(runner.total) : "–", l: "Senaste 24 h (USD)", d: runner ? f0(runner.users) + " löpare använde coachen" : "ingen använde coachen" },
      { v: runner ? usd(runner.median) : "–", l: "Median per löpare, 24 h", d: runner ? "p90 " + usd(runner.p90) + " · max " + usd(runner.max) : "" },
      { v: has(est.ai_usd_per_runner_day) ? usd(est.ai_usd_per_runner_day) : "–", l: "Snitt per löpare och dygn", d: est.ai_window === "days" ? (num(est.ai_days) === 1 ? "senaste hela dygnet" : "senaste " + f0(est.ai_days) + " hela dygnen") + ", exakt per konto" : est.ai_window === "24h" ? "senaste 24 h" : "" },
      { v: kr(est.ai_sek_per_runner_month), l: "Per löpare och månad", d: "dygnet × 30 · " + f1(est.usd_sek) + " kr/USD" },
      tab === "as" ? { v: kr(est.margin_per_payer_sek), l: "Marginal per betalande/mån", d: "netto " + kr(est.rev_per_payer_sek) + " − AI", dir: num(est.margin_per_payer_sek) < 0 ? "down" : "up" }
        : { v: "–", l: "Marginal", d: tab === "kod" ? "kodens pris sparas inte" : "bara i Produktion" },
      { v: f0(ai.calls_24h), l: "AI-anrop, 24 h", d: "liggaren" }, { v: cap ? pct(ratio(ai.cap_used_24h, cap)) : "–", l: "Andel av AI-taket, 24 h", d: f0(ai.cap_used_24h) + " av " + f0(cap) + " (taket är gemensamt)" }]);
    var days = ai.daily || [], xs = days.map(function (x) { return x.d; });
    c.appendChild(el("p", "sub", "AI-anrop per dag (liggaren sparas 9 dagar)"));
    c.appendChild(chart(xs, [{ label: "Anrop", color: tabColor(tab), values: days.map(function (x) { return x.calls; }) }], { h: 110, label: "AI-anrop per dag" }));
    var key = tab === "ovr" ? "okand" : tab, hist = (reports || []).slice(0, 60).slice().reverse();
    // b41-kod-dash: the stored reports keep no cost for Kod (its cost is in the tiles above)
    if (tab === "kod") return;
    var k = card("AI-kostnad per dygn", "enligt morgonrapporten", 1);
    if (hist.length) {
      k.appendChild(chart(hist.map(function (x) { return x.day; }), [{ label: "USD", color: tabColor(tab), values: hist.map(function (x) { return num((((x.numbers || {}).aiCost || {})[key] || {}).total); }) }],
        { fmt: function (v, axis) { return axis ? "$" + f1(v) : usd(v); }, label: "AI-kostnad per dygn" }));
    } else k.appendChild(el("p", "empty", "Ingen sparad rapport än."));
    note(k, "Löparna här, per inloggning, admin- och granskarkonton inte med. Kostnad per anropstyp, cache och batch saknar löpare: se Gemensamt.");
  }

  function coachPanels(co) {
    var c = card("Coachen", "texter och kö", 2);
    if (!co) return missing(c);
    var days = co.daily || [], d7 = days.slice(-7), s = function (k) { return d7.reduce(function (a, x) { return a + num(x[k]); }, 0); }, pr = co.proofread_7d || {}, q = co.queue || {};
    tiles(c, [{ v: f0(s("texts")), l: "Texter, 7 d" }, { v: f0(s("failed")), l: "Misslyckade, 7 d", dir: s("failed") ? "down" : "" }, { v: f0(co.stuck), l: "Fastnat > 6 h", dir: num(co.stuck) ? "down" : "" },
      { v: f0(co.waiting), l: "I kön nu", d: Object.keys(q).map(function (k) { return nm(k) + " " + f0(q[k]); }).join(" · ") }, { v: has(co.queue_min_p50) ? f1(co.queue_min_p50) + " min" : "–", l: "Kötid median", d: "p90 " + (has(co.queue_min_p90) ? f1(co.queue_min_p90) + " min" : "–") },
      { v: f0(co.route_7d), l: "Säg till coachen, 7 d" }, { v: f0(co.notices_30d), l: "Ändrade veckor, 30 d", d: "bara utkast: " + f0(co.notices_outline_30d) },
      { v: f0(co.moves_7d), l: "Flyttade pass, 7 d" }, { v: f0(co.followq_7d), l: "Följdfrågor, 7 d" },
      { v: f0(pr.corrected), l: "Korrläsning rättade, 7 d", d: f0(sum(pr)) + " lästa · " + f0(pr.rejected) + " stoppade" }]);
    var xs = days.map(function (x) { return x.d; }), ser = [{ label: "Texter", color: tabColor(tab), values: days.map(function (x) { return x.texts; }) }, { label: "Misslyckade", color: css("--bad"), values: days.map(function (x) { return x.failed; }) }];
    c.appendChild(legend(ser)); c.appendChild(chart(xs, ser, { label: "Coachtexter per dag" }));
    note(c, "Texter räknas per text: en omskrivning flyttar textens dag. Kötid gäller batchkön (från köad till klar); direkta anrops svarstid sparas inte.");
    var k = card("Texter per slag", "7 dagar", 1), kinds = co.kinds_7d || {};
    k.appendChild(hbars(Object.keys(kinds).map(function (x) { return { label: nm(x), value: kinds[x] }; }), { top: 14, color: tabColor(tab) }));
    var f = card("Misslyckade och veckoändringar", "7 / 30 dagar", 1), fk = co.failed_kinds_7d || {}, nr = co.notice_reasons_30d || {};
    f.appendChild(el("p", "sub", "Misslyckade jobb per slag, 7 d"));
    f.appendChild(hbars(Object.keys(fk).map(function (x) { return { label: nm(x), value: fk[x] }; }), { color: css("--bad") }));
    f.appendChild(el("p", "sub", "Ändrade veckor per skäl, 30 d"));
    f.appendChild(hbars(Object.keys(nr).map(function (x) { return { label: nm(x), value: nr[x] }; }), { color: css("--s3") }));
  }

  function usagePanels(u) {
    var c = card("Användning", "det servern ser", 2);
    if (!u) return missing(c);
    var days = u.daily || [], t30 = u.texts_30d || {}, s = function (k) { return days.reduce(function (a, x) { return a + num(x[k]); }, 0); };
    tiles(c, [{ v: f0(s("workouts")), l: "Synkade pass, 30 d" }, { v: f0(s("ticks")), l: "Avbockade pass, 30 d" }, { v: f0(sum(u.shares_30d)), l: "Delningar, 30 d", d: f0(u.sharers_30d) + " löpare" },
      { v: f0(t30.mealplan), l: "Matplaner, 30 d" }, { v: f0(u.recipes_saved), l: "Sparade recept", d: "30 d: " + f0(t30.recipesaved) }, { v: f0(u.meals_30d), l: "Måltider loggade, 30 d" },
      { v: f0(u.lock_screen_phones), l: "Dagens pass på låsskärmen", d: "telefoner med den på" }, { v: f0(num(t30.runpair) + num(t30.dailyprerun)), l: "Duo-texter, 30 d" },
      { v: f0(t30.racejourney), l: "Loppresor, 30 d" }, { v: f0(u.buddies), l: "Löparkompisar", d: "grupper " + f0(u.groups) + " · medlemmar " + f0(u.group_members) },
      { v: f0(sum(u.connections)), l: "Kopplingar", d: Object.keys(u.connections || {}).map(function (k) { return nm(k) + " " + f0(u.connections[k]); }).join(" · ") || "inga" },
      { v: f0(u.year_shares), l: "Delade årssidor" }]);
    var xs = days.map(function (x) { return x.d; }), ser = [{ label: "Synkade pass", color: css("--s1"), values: days.map(function (x) { return x.workouts; }) }, { label: "Avbockade pass", color: css("--s2"), values: days.map(function (x) { return x.ticks; }) }];
    c.appendChild(legend(ser, true)); c.appendChild(chart(xs, ser, { kind: "line", label: "Pass per dag" }));
    var sh = card("Delningar per slag", "30 dagar", 1), so = u.shares_30d || {};
    sh.appendChild(hbars(Object.keys(so).map(function (k) { return { label: nm(k), value: so[k] }; }), { top: 14, color: tabColor(tab) }));
    var e = card("Påskägg hittade", "totalt", 1), eg = u.eggs || {};
    e.appendChild(hbars(Object.keys(eg).map(function (k) { return { label: nm(k), value: eg[k] }; }), { color: css("--s3") }));
    var w = card("Passkällor", "30 dagar", 1), ws = u.workouts_by_source_30d || {};
    w.appendChild(hbars(Object.keys(ws).map(function (k) { return { label: nm(k), value: ws[k] }; }), { color: tabColor(tab) }));
    note(w, "Pass från Apple Hälsa stannar på telefonen och syns inte här.");
  }

  function racesPanel(r) {
    var c = card("Lopp", "löparna här", 1);
    if (!r) return missing(c);
    tiles(c, [{ v: f0(r.user_races), l: "Lopp i löparnas planer", d: "från registret " + f0(r.user_races_register) }, { v: f0(r.results_30d), l: "Resultat hämtade, 30 d", d: "totalt " + f0(r.results) }]);
    note(c, "Registret och upptäckten har inga löpare bakom: se Gemensamt.");
  }

  function supportPanels(s) {
    var c = card("Support och trygghet", "räknat, aldrig läst", 2);
    if (!s) return missing(c);
    var wi = s.wishes || {};
    tiles(c, [{ v: f0(s.threads_7d), l: "Supporttrådar, 7 d", d: f0(s.messages_7d) + " meddelanden" }, { v: f0(s.escalations_30d), l: "Eskaleringar, 30 d" }, { v: f0(s.form_30d), l: "Formuläret inloggad, 30 d" },
      { v: f0(s.reports_30d), l: "Anmälningar, 30 d", d: "obehandlade " + f0(s.reports_open), dir: num(s.reports_open) ? "down" : "" },
      { v: f0(s.ugc_held_now), l: "Fri text som hålls nu" }, { v: f0(s.crisis_7d), l: "Krisstöd visat, 7 d", d: "högst så många gånger" },
      { v: f0(num(wi.open) + num(wi.asking)), l: "Öppna önskemål", d: "klara " + f0(wi.done) }]);
    var days = s.daily || [], xs = days.map(function (x) { return x.d; });
    var ser = [{ label: "Meddelanden i appen", color: css("--s1"), values: days.map(function (x) { return x.messages; }) }, { label: "Formuläret inloggad", color: css("--s2"), values: days.map(function (x) { return x.form; }) },
      { label: "Eskaleringar", color: css("--s3"), values: days.map(function (x) { return x.escalations; }) }];
    c.appendChild(legend(ser)); c.appendChild(chart(xs, ser, { label: "Support per dag" }));
    note(c, "Anmälningar räknas på den som anmälde. Webbformuläret utan konto och granskningen av fri text per dag ligger under Gemensamt.");
  }

  function systemPanels(sy) {
    var c = card("Telefoner", "notiser", 1);
    if (!sy) return missing(c);
    var ph = sy.phones || {};
    tiles(c, [{ v: f0(sum(ph)), l: "Telefoner med notiser", d: Object.keys(ph).map(function (k) { return nm(k) + " " + f0(ph[k]); }).join(" · ") || "inga" }, { v: f0(sy.push_held), l: "Notiser som väntar" }]);
    var k = card("Samtycken", "per slag och version", 1), rows = (sy.consent || []).map(function (x) { return [nm(x.kind) + " v" + x.version, f0(x.given_30d), f0(x.withdrawn_30d), f0(x.given), f0(x.withdrawn)]; });
    if (rows.length) table(k, ["Slag", "Ja 30 d", "Nej 30 d", "Ja totalt", "Nej totalt"], rows); else k.appendChild(el("p", "empty", "Inga samtycken än."));
    var now = sy.consent_now || {};
    note(k, "Ja = godkänt, nej = återkallat. Gäller nu: " + ["ai", "health", "social"].map(function (x) { var o = now[x] || {}; return nm(x) + " " + (Object.keys(o).map(function (v) { return v + ": " + f0(o[v]); }).join(", ") || "0"); }).join(" · "));
  }

  // ---- gemensamt: what has no runner behind it, the same on every tab
  function commonCard(title, tag, w) { var c = card(title, tag ? tag + " · gemensamt" : "gemensamt", w); c.classList.add("common"); return c; }
  function commonPanels(cm, notMeasured) {
    if (!cm) return missing(commonCard("Gemensamt", null, 1));
    var ai = cm.ai;
    var c = commonCard("AI, hela appen", "listpris, uppskattning", 2);
    if (!ai) missing(c);
    else {
      var days = ai.daily || [], last = days[days.length - 1] || {}, d7 = days.slice(-7), d30 = days.slice(-30);
      var s = function (arr, k) { return arr.reduce(function (a, x) { return a + num(x[k]); }, 0); }, calls7 = s(d7, "calls"), usd7 = s(d7, "usd");
      tiles(c, [{ v: usd(last.usd), l: "I dag (USD)", d: f0(last.calls) + " anrop" }, { v: usd(usd7), l: "7 dagar (USD)" }, { v: usd(s(d30, "usd")), l: "30 dagar (USD)" },
        { v: calls7 ? "$" + (usd7 / calls7).toFixed(4).replace(".", ",") : "–", l: "Per anrop, 7 d" },
        { v: pct(ratio(s(d7, "tok_read"), s(d7, "tok_all"))), l: "Cache-träff, 7 d", d: "i dag " + pct(ratio(last.tok_read, last.tok_all)) },
        { v: pct(ratio(s(d7, "batch_calls"), calls7)), l: "Batch-andel, 7 d" }, { v: pct(ratio(ai.cap_used_24h, ai.cap)), l: "AI-taket, 24 h", d: f0(ai.cap_used_24h) + " av " + f0(ai.cap) },
        { v: f0(ai.cap80_30d), l: "Taket 80 %, 30 d" }, { v: f0(ai.heavy_7d), l: "Tunga konton, 7 d", d: "nära tokenbudget: " + f0(ai.tokens_7d) }]);
      var xs = days.map(function (x) { return x.d; });
      c.appendChild(chart(xs, [{ label: "USD", color: css("--s4"), values: days.map(function (x) { return x.usd; }) }], { h: 120, fmt: function (v, axis) { return axis ? "$" + f1(v) : usd(v); }, label: "AI-kostnad per dag, hela appen" }));
      var ch = [{ label: "Cache-träff", color: css("--s1"), values: days.map(function (x) { return ratio(x.tok_read, x.tok_all) || 0; }) }, { label: "Batch-andel", color: css("--s2"), values: days.map(function (x) { return ratio(x.batch_calls, x.calls) || 0; }) }];
      c.appendChild(legend(ch, true)); c.appendChild(chart(xs, ch, { kind: "line", h: 100, max: 1, fmt: pct, label: "Cache-träff och batch-andel" }));
      note(c, "Kostnaden per anropstyp sparas utan löpare, för alla byggen och admin tillsammans; taket och larmen gäller hela appen.");
      var t = commonCard("Dyraste anropstyperna", "7 dagar", 1);
      t.appendChild(hbars((ai.kinds_7d || []).map(function (x) { return { label: x.kind, value: x.usd, note: f0(x.calls) + " anrop · cache " + pct(x.cache) }; }), { fmt: usd, unit: "USD", top: 12, lw: 120, color: css("--s4") }));
    }
    var al = cm.alerts_30d || {}, alarms = sum(al);
    var a = commonCard("Larm", "30 dagar", 1);
    var st = el("p"); st.appendChild(el("span", "status " + (alarms ? "warn" : "ok"), alarms ? f0(alarms) + " larm de senaste 30 dagarna" : "Inga larm de senaste 30 dagarna")); a.appendChild(st);
    a.appendChild(hbars(Object.keys(al).map(function (k) { return { label: nm(k), value: al[k] }; }), { color: css("--s2"), lw: 170 }));
    tiles(a, [{ v: f0(cm.billing_alerts_30d), l: "Betalningslarm, 30 d" }]);
    // suunto-ops-32: Suunto's answers Mila could not read and passes Suunto did not take (ops_counts), never hidden
    var so = cm.ops_30d;
    tiles(a, [{ v: so ? f0(so.suunto_unparsed) : "–", l: "Suunto: svar som inte gick att läsa, 30 d" }, { v: so ? f0(so.suunto_push_failed) : "–", l: "Suunto: pass som inte gick att skicka, 30 d" }]);
    var pend = cm.pending || {}, seeds = cm.seeds || {};
    var r = commonCard("Loppregistret", null, 1);
    tiles(r, [{ v: f0(cm.register), l: "Lopp i registret", d: f0(cm.countries) + " länder" }, { v: f0(cm.with_course), l: "Med arrangörens bana" }, { v: f0(cm.coming), l: "Kommande" },
      { v: f0(sum(pend) + num(cm.unapproved)), l: "Väntar på granskning", d: "banor " + f0(pend.course) + " · länkar " + f0(pend.url) + " · lopp " + f0(cm.unapproved) }]);
    r.appendChild(el("p", "sub", "Upptäckten (pausad tills Mila drar in pengar): frön per läge"));
    r.appendChild(hbars(Object.keys(seeds).map(function (k) { return { label: nm(k), value: seeds[k] }; }), { color: css("--s4"), lw: 110 }));
    var u = cm.ugc_30d || {}, pn = cm.proofread_noaccount_7d || {};
    var f = commonCard("Utan konto", "webbformuläret och granskningen", 1);
    tiles(f, [{ v: f0(cm.form_30d), l: "Webbformuläret, 30 d", d: "utan inloggning" }, { v: f0(cm.escalations_30d), l: "Eskaleringar utan konto, 30 d" },
      { v: f0(u.held), l: "Stoppad fri text, 30 d", d: f0(u.reviewed) + " granskade · " + f0(u.released) + " släppta · " + f0(u.removed) + " borttagna" },
      { v: f0(sum(pn)), l: "Korrläsning utan konto, 7 d", d: "rättade " + f0(pn.corrected) }]);
    var fd = cm.form_daily || [];
    f.appendChild(chart(fd.map(function (x) { return x.d; }), [{ label: "Webbformuläret", color: css("--s4"), values: fd.map(function (x) { return x.form; }) }], { h: 90, label: "Webbformuläret per dag" }));
    var sy = commonCard("Drift", null, 1);
    tiles(sy, [{ v: cm.migration ? String(cm.migration).slice(0, 8) : "–", l: "Senaste migrering", d: cm.migration ? String(cm.migration) : "" },
      { v: cm.report_sent ? new Date(cm.report_sent).toLocaleDateString("sv-SE") : "–", l: "Morgonrapport mejlad" }, { v: cm.report_kept || "–", l: "Morgonrapport sparad" }]);
    sy.appendChild(el("p", "note", "Mäts inte (ingen ny insamling): " + (notMeasured || []).map(function (x) { return NOT_MEASURED[x] || x; }).join(", ") + "."));
  }

  // ---- Grind (grind-flik, Patrik 2026-11-04): the gate (backend/ci.sh, also through upload.sh and install.sh) followed live, whoever
  // started it and however: the runs going on now at the top (commit, branch, mode, host and worktree, the step it is in, how long), each
  // step of the run in order with its parts and groups (test classes, the Duo's tests, the screenshot checks: green, red, names of what fell),
  // the build disk's locks as the gate last saw them, then the latest runs and where each fell. ci.sh reports itself (gate_report.sh); a run
  // whose heartbeat stopped is said to have stopped reporting, never shown as still going. Polled every 10 s while a run goes, 30 s otherwise.
  var GATE_STEPS = { "Språkregistret": "Språkregistret", "Översättningar": "Översättningar", "Projekt": "Projekt (xcodegen)", "Servertester": "Servertester",
    "Enhets- och gränssnittstester i simulatorn": "Enhets- och UI-tester", "iPhone Duo, hopvikt och öppen": "iPhone Duo", "Skärmbilder mot godkänd version": "Skärmbilder", "Bygge för iPhone": "Bygge för iPhone" };
  var GSTATUS = { running: ["Pågår", "run"], passed: ["Grön", "ok"], failed: ["Röd", "bad"], skipped: ["Hoppad", "skip"], aborted: ["Avbruten", "warn"], waiting: ["Väntar", "wait"], lost: ["Tyst", "warn"], notrun: ["Kördes inte", "wait"] };
  var STALE_S = 180, chosenRun = null, openKeys = {}, gateSkew = 0;
  function gateNow() { return Date.now() - gateSkew; }
  function secs(a, b) { var x = Date.parse(a), y = b ? Date.parse(b) : gateNow(); return isFinite(x) && isFinite(y) ? Math.max(0, Math.round((y - x) / 1000)) : null; }
  function dur(s) {
    if (s === null || s === undefined) return "–";
    if (s < 60) return s + " s";
    var m = Math.floor(s / 60); if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min";
  }
  function clock(t) { var x = Date.parse(t); return isFinite(x) ? new Date(x).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }) : "–"; }
  function when(t) { var x = Date.parse(t); if (!isFinite(x)) return "–"; var d = new Date(x), today = new Date(gateNow()).toDateString() === d.toDateString(); return today ? "i dag " + clock(t) : d.toLocaleString("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function stale(r) { return r.status === "running" && (secs(r.beat_at) || 0) > STALE_S; }
  function badge(st) { var s = GSTATUS[st] || [st, "wait"]; return el("span", "gs " + s[1], s[0]); }
  function stepLabel(n) { return GATE_STEPS[n] || n; }
  function counts(groups) { var p = 0, f = 0, k = 0; (groups || []).forEach(function (g) { p += num(g.passed); f += num(g.failed); k += num(g.skipped); }); return { p: p, f: f, k: k }; }
  function countText(c) { return [c.p ? f0(c.p) + " gröna" : null, c.f ? f0(c.f) + " röda" : null, c.k ? f0(c.k) + " hoppade" : null].filter(Boolean).join(" · ") || "inga resultat än"; }
  function ticking(e, from) { e.className = (e.className ? e.className + " " : "") + "tick"; e.setAttribute("data-from", from); return e; }
  /** The run's steps in the plan's order (a step not in the plan comes where it ran); a planned step that has not begun is waiting. */
  function stepsOf(r) {
    var out = [], seen = {};
    (r.plan || []).forEach(function (name) {
      var s = (r.steps || []).filter(function (x) { return x.name === name; }).pop();
      out.push(s || { name: name, status: r.status === "running" && !stale(r) ? "waiting" : "notrun", unrun: true }); seen[name] = 1;
    });
    (r.steps || []).forEach(function (s) { if (!seen[s.name]) out.push(s); });
    return out.map(function (s) { return s.status === "running" && stale(r) ? Object.assign({}, s, { status: "lost" }) : s; });
  }
  function runFacts(r) {
    var bits = [(r.head || "–").slice(0, 7) + (r.dirty ? " + ej incheckat" : ""), r.branch || "–", r.mode === "quick" ? "--quick" : "full",
      (r.host || "–") + " · " + (r.worktree || "–"), r.launcher === "upload" ? "via upload.sh" : r.launcher === "install" ? "via install.sh" : "ci.sh direkt", r.by_agent ? "startad av en session" : "startad i terminalen"];
    return bits.join("  ·  ");
  }
  function gateCard(r, live) {
    var quiet = stale(r);
    var title = quiet ? "Tyst sedan " + when(r.beat_at) : live ? "Pågår: " + (r.step ? stepLabel(r.step) : "startar") : r.status === "passed" ? "Grön" : r.status === "failed" ? "Röd i " + stepLabel(r.failed_step || "?") : "Avbruten";
    var c = card(title, (r.head || "").slice(0, 7) + " · " + when(r.started_at), 4); c.classList.add("gate", "g-" + (stale(r) ? "lost" : r.status));
    c.appendChild(el("p", "sub", runFacts(r)));
    var t = [];
    t.push({ v: clock(r.started_at), l: "Startad", d: when(r.started_at).replace(/ \d{2}:\d{2}$/, "") });
    if (quiet) t.push({ v: dur(secs(r.started_at, r.beat_at)), l: "Hördes i" });
    else if (r.status === "running") t.push({ v: dur(secs(r.started_at)), l: "Förfluten tid" });
    else t.push({ v: dur(secs(r.started_at, r.ended_at)), l: "Tog" });
    var all = counts([].concat.apply([], (r.steps || []).map(function (s) { return s.groups || []; })));
    t.push({ v: f0(all.f), l: "Röda tester/bilder", d: f0(all.p) + " gröna" + (all.k ? ", " + f0(all.k) + " hoppade" : "") });
    var tl = tiles(c, t);
    if (r.status === "running" && !quiet) ticking(tl.children[1].querySelector(".v"), r.started_at);
    if (stale(r)) c.appendChild(el("p", "warnline", "Inget livstecken sedan " + clock(r.beat_at) + " (" + dur(secs(r.beat_at)) + "): grinden har slutat rapportera. Datorn kan ha somnat eller processen dött."));
    if (r.status === "failed" || r.status === "aborted") c.appendChild(el("p", "warnline", (r.status === "aborted" ? "Avbruten" : "Föll") + (r.failed_step ? " i " + stepLabel(r.failed_step) : "") + (has(r.exit) ? " (slutkod " + r.exit + ")" : "") + "."));
    var list = el("ol", "gsteps");
    stepsOf(r).forEach(function (s) {
      var li = el("li", "gstep " + ((GSTATUS[s.status] || [0, "wait"])[1])), head = el("div", "gh");
      head.appendChild(badge(s.status)); head.appendChild(el("b", null, stepLabel(s.name)));
      var d = el("span", "gd", s.status === "running" ? dur(secs(s.s)) : s.s ? dur(secs(s.s, s.e)) : "");
      if (s.status === "running" && s.s) ticking(d, s.s);
      head.appendChild(d);
      if (s.groups && s.groups.length) head.appendChild(el("span", "gc", countText(counts(s.groups))));
      li.appendChild(head);
      if (s.parts && s.parts.length) {
        var ps = el("div", "gparts");
        s.parts.forEach(function (p) {
          var st = p.status === "running" && stale(r) ? "lost" : p.status;
          var x = el("span", "gpart " + ((GSTATUS[st] || [0, "wait"])[1]), p.name + " · ");
          var pd = el("span", null, st === "running" ? dur(secs(p.s)) : dur(secs(p.s, p.e))); if (st === "running" && p.s) ticking(pd, p.s);
          x.appendChild(pd); ps.appendChild(x);
        });
        li.appendChild(ps);
      }
      var bad = (s.groups || []).filter(function (g) { return num(g.failed) > 0; });
      bad.forEach(function (g) {
        var f = el("div", "gfail"); f.appendChild(el("b", null, g.name + ": " + f0(g.failed) + " röda"));
        if (g.failures && g.failures.length) f.appendChild(el("span", null, " " + g.failures.join(", ")));
        li.appendChild(f);
      });
      if (s.note) li.appendChild(el("pre", "gnote", s.note));
      if (s.groups && s.groups.length > 1) {
        var key = r.id + ":" + s.seq, det = el("details", "more"); det.open = !!openKeys[key];
        det.addEventListener("toggle", function () { openKeys[key] = det.open; });
        det.appendChild(el("summary", null, "Alla grupper (" + s.groups.length + ")"));
        table(det, ["Grupp", "Gröna", "Röda", "Hoppade"], s.groups.map(function (g) { return [g.name, f0(g.passed), num(g.failed) ? { t: f0(g.failed), cls: "bad" } : "0", f0(g.skipped)]; }));
        li.appendChild(det);
      }
      list.appendChild(li);
    });
    c.appendChild(list);
    return c;
  }
  function locksCard(runs) {
    var r = runs.filter(function (x) { return x.locks; })[0], c = card("Byggdisken", r ? "som grinden såg den " + when(r.beat_at) : "", 1);
    if (!r) { c.appendChild(el("p", "empty", "Ingen körning har rapporterat låsen än.")); return; }
    var l = r.locks, slots = l.slots || [];
    tiles(c, [{ v: l.focus ? "På" : "Av", l: "release.focus", d: l.focus ? "slutgrinden äger datorn" : "" },
      { v: slots.length ? slots.join(", ") : "Inga", l: "Byggplatser tagna", d: "av 1–4" }, { v: l.ci_wait ? "Ja" : "Nej", l: "ci.wait", d: l.ci_wait ? "grinden väntar på platser" : "" }]);
    note(c, "Läses av grinden själv vid start och var 30:e sekund medan den kör; mellan körningarna visas det senaste den såg.");
  }
  // ---- Vägar (#503, bygge 49, 2026-12-22, design/anonyma-vagar/README.md): which pages a visit went through, counted without account or id
  // for runners who said yes, per four weeks and version. Visits, never runners; a number under 5 never reaches the page (null)
  var PAGES = { "idag": "Idag", "traning-vecka": "Träning: Vecka", "traning-manad": "Träning: Månad", "traning-alla": "Träning: Alla pass", "traning-fasta": "Träning: Fasta pass",
    "analys-prestation": "Analys: Prestation", "analys-belastning": "Analys: Belastning", "analys-aterhamtning": "Analys: Återhämtning", "analys-kropp": "Analys: Kropp",
    "lopp": "Lopp", "du": "Du", "du-installningar": "Inställningar och hjälp", "coachen": "Säg till coachen", "pass-planerat": "Planerat pass", "pass-gjort": "Pass i efterhand",
    "pass-jamfor": "Jämför pass", "styrkeguide": "Styrkeguiden", "lopbandsguide": "Löpbandsguiden", "pass-lagg-till": "Lägg till pass", "rundor": "Rundor", "lopp-sida": "Ett lopps sida",
    "lopp-register": "Loppregistret", "lopp-lagg-till": "Lägg till lopp", "resultat": "Mina resultat", "milstolpar": "Milstolpar", "mat": "Mat", "mat-veckan": "Veckans mat", "mat-recept": "Ett recept",
    "skor": "Skor", "lopteknik": "Löpteknik", "kompis": "Löparkompis", "grupp": "Löpargrupp", "om-dig": "Om dig och ditt mål", "minne": "Coachens minne", "prenumeration": "Prenumeration",
    "kop": "Erbjudandet", "konto": "Konto", "kopplingar": "Klockor och appar", "notiser": "Notiser", "uppfoljningar": "Uppföljningar", "utseende": "Utseende", "enheter": "Enheter", "hjalp": "Hjälp",
    "support": "Support", "onska": "Önska något", "om": "Om Mila", "annat": "Sida från en nyare app", "ovrigt": "Övrigt", "slut": "Besöket slutade" };
  var ENTRY = { ikonen: "Från ikonen", notis: "Från en notis", widget: "Widget eller låsskärm", annat: "Annat sätt" };
  var pg = function (k) { return PAGES[k] || String(k); }, few = function (x) { return x === null ? "färre än 5" : f0(x); };
  var vagWeeks = 4, vagVer = ["all", ""], vagPage = "idag";
  function pick(label, options, value, set) {
    var l = el("label", "pick"), s = el("select"); l.appendChild(el("span", null, label));
    options.forEach(function (o) { var x = el("option", null, o[1]); x.value = o[0]; if (o[0] === value) x.selected = true; s.appendChild(x); });
    s.addEventListener("change", function () { set(s.value); render(); }); l.appendChild(s); return l;
  }
  function vagarTab(v) {
    if (!v) return missing(card("Vägar", null, 2));
    var span = (v.spans || []).filter(function (s) { return num(s.weeks) === vagWeeks; })[0] || {}, versions = span.versions || [];
    var name = function (k) { return k === "all" ? "Alla versioner" : "Version " + String(k).slice(2); };
    var shown = vagVer.filter(function (k) { return k === "all" || versions.some(function (x) { return x.v === k; }); });
    if (!shown.length) shown = ["all"];
    section("Vägar i appen", "besök, aldrig löpare"); board.classList.add("pair");
    var c = card("Vad som visas", span.from ? "från " + span.from : "", 4), row = el("div", "picks"), opts = [["all", "Alla versioner"]].concat(versions.map(function (x) { return [x.v, name(x.v)]; }));
    row.appendChild(pick("Period", [["4", "4 veckor"], ["8", "8 veckor"], ["12", "12 veckor"]], String(vagWeeks), function (x) { vagWeeks = Number(x); }));
    row.appendChild(pick("Version", opts, shown[0], function (x) { vagVer[0] = x; }));
    row.appendChild(pick("Bredvid", [["", "Ingen"]].concat(opts), shown[1] || "", function (x) { vagVer[1] = x; }));
    c.appendChild(row);
    if (!v.open) c.appendChild(el("p", "warnline", "Räkningen börjar när fler löpare har sagt ja."));
    note(c, "Bara löpare som sagt ja till Anonym statistik, bara App Store. Räknas per fyra veckor, den pågående perioden med. En version får egna tal först när nog många som sagt ja har den; före det räknas dess besök bara i Alla versioner, och inte alls när versionerna utan egna tal tillsammans har för få. Därför kan talen sjunka en tid när en ny version kommer, utan att Mila används mindre. Talen är besök och ungefärliga: funktionen är öppen, talen är avrundade till närmaste femtal, och antal under 5 visas som färre än 5 och slås ihop med Övrigt.");
    var sets = shown.map(function (k) { return { name: name(k), d: (k === "all" ? span.all : versions.filter(function (x) { return x.v === k; })[0]) || {} }; }), w = sets.length === 1 ? 4 : 1;
    if (!sets.some(function (s) { return s.d.visits === null || num(s.d.visits) > 0; })) return;
    sets.forEach(function (s) {
      var f = card("Flödet från start", s.name, w);
      // under 100 the server says only that (visits null)
      tiles(f, [{ v: s.d.visits === null ? "färre än 100" : f0(s.d.visits), l: "Besök" }]);
      if (s.d.visits === null) { f.appendChild(el("p", "warnline", "För få besök för att dra slutsatser.")); return; }
      f.appendChild(flow(s.d.start || []));
      note(f, "Hur besöket började och de första fyra sidorna. Bredden är antal besök; slut är hur många av dem som slutade vid sidan.");
    });
    sets = sets.filter(function (s) { return s.d.visits !== null; });
    sets.forEach(function (s) {
      var p = card("Sidorna", s.name, w), steps = s.d.steps || [];
      var near = function (k, from, to) { var x = steps.filter(function (q) { return q[from] === k && has(q.n) && q[to] !== "ovrigt" && q[to] !== "slut"; })[0]; return x ? pg(x[to]) : "–"; };
      table(p, ["Sida", "Visningar", "Slutade här", "Under 5 s", "5–30 s", "30 s–2 min", "Över 2 min", "Oftast före", "Oftast efter"], (s.d.pages || []).map(function (x) {
        return [pg(x.p), few(x.n), x.end === null ? "färre än 5" : f0(x.end) + (has(x.n) && num(x.n) ? " · " + pct(x.end / x.n) : ""), few(x.t1), few(x.t2), few(x.t3), few(x.t4), near(x.p, "b", "a"), near(x.p, "a", "b")]; }));
    });
    var names = {}; sets.forEach(function (s) { (s.d.pages || []).forEach(function (x) { if (x.p !== "ovrigt") names[x.p] = 1; }); });
    var keys = Object.keys(names); if (!keys.length) return; if (!names[vagPage]) vagPage = keys[0];
    var q = card("Stegen till och från en sida", "", 4), r2 = el("div", "picks");
    r2.appendChild(pick("Sida", keys.map(function (k) { return [k, pg(k)]; }), vagPage, function (x) { vagPage = x; })); q.appendChild(r2);
    [["Hit från", "b", "a"], ["Härifrån till", "a", "b"]].forEach(function (d) { sets.forEach(function (s) {
      var bars = (s.d.steps || []).filter(function (x) { return x[d[1]] === vagPage; }).map(function (x) { return { label: pg(x[d[2]]), value: num(x.n) }; });
      var a = card(d[0], pg(vagPage) + " · " + s.name, 1); a.appendChild(hbars(bars, { label: d[0], lw: 170, unit: "Steg" }));
    }); });
  }
  /** The visits from how they began through their first four pages: a column per step, a band per way, as wide as its visits. */
  function flow(rows) {
    var cols = [{}, {}, {}, {}, {}], links = {}, W = Math.max(940, cardW), top = 26, bar = 10, gap = 8, H = 340;
    rows = rows.filter(function (r) { return num(r.n) > 0; });
    if (!rows.length) return el("p", "empty", "Inget än.");
    var paths = rows.map(function (r) { var p = [r.i, r.s1, r.s2, r.s3, r.s4].filter(Boolean); return { p: p, n: num(r.n), cut: p[p.length - 1] === "ovrigt" }; });
    // the largest seven of a column by name, the rest together
    for (var i = 1; i < 5; i++) {
      var tot = {}; paths.forEach(function (x) { if (x.p[i]) tot[x.p[i]] = (tot[x.p[i]] || 0) + x.n; });
      var keep = Object.keys(tot).filter(function (k) { return k !== "ovrigt"; }).sort(function (a, b) { return tot[b] - tot[a]; }).slice(0, 7);
      paths.forEach(function (x) { if (x.p[i] && keep.indexOf(x.p[i]) < 0) x.p[i] = "ovrigt"; });
    }
    paths.forEach(function (x) {
      x.p.forEach(function (k, j) {
        var n = cols[j][k] = cols[j][k] || { k: k, n: 0, end: 0, i: 0, o: 0 }; n.n += x.n;
        // a way of fewer than four pages ended on its last one; past the fourth nobody can say here
        // (rows put together as Övrigt have lost their pages: where they ended is not known)
        if (j === x.p.length - 1 && j > 0 && j < 4 && !x.cut) n.end += x.n;
        if (j) { var l = j + "|" + x.p[j - 1] + "|" + k; links[l] = links[l] || { c: j, a: x.p[j - 1], b: k, n: 0 }; links[l].n += x.n; }
      });
    });
    var all = paths.reduce(function (a, x) { return a + x.n; }, 0), most = Math.max.apply(null, cols.map(function (c) { return Object.keys(c).length; }));
    var scale = (H - top - most * gap) / all, colW = (W - 150) / 4;
    cols.forEach(function (c, j) {
      var yy = top; Object.keys(c).map(function (k) { return c[k]; }).sort(function (a, b) { return (a.k === "ovrigt") - (b.k === "ovrigt") || b.n - a.n; })
        .forEach(function (n) { n.x = j * colW; n.y = yy; n.h = Math.max(2, n.n * scale); yy += n.h + Math.max(gap, 13 - n.h); });
    });
    var low = Math.max.apply(null, cols.map(function (c) { return Math.max.apply(null, [0].concat(Object.keys(c).map(function (k) { return c[k].y + Math.max(c[k].h, 13); }))); }));
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + (low + 6), class: "chart", role: "img", "aria-label": "Flödet från start" });
    ["Start", "Första sidan", "Andra", "Tredje", "Fjärde"].forEach(function (h, j) { var t = sv("text", { x: j * colW, y: 12 }); t.textContent = h; svg.appendChild(t); });
    Object.keys(links).map(function (k) { return links[k]; }).sort(function (a, b) { return cols[a.c - 1][a.a].y - cols[b.c - 1][b.a].y || cols[a.c][a.b].y - cols[b.c][b.b].y; }).forEach(function (l) {
      var a = cols[l.c - 1][l.a], b = cols[l.c][l.b], h = Math.max(1, l.n * scale), x0 = a.x + bar, x1 = b.x, y0 = a.y + a.o, y1 = b.y + b.i, m = (x0 + x1) / 2;
      a.o += h; b.i += h;
      var path = sv("path", { d: "M" + x0 + " " + y0 + "C" + m + " " + y0 + " " + m + " " + y1 + " " + x1 + " " + y1 + "V" + (y1 + h) + "C" + m + " " + (y1 + h) + " " + m + " " + (y0 + h) + " " + x0 + " " + (y0 + h) + "Z", fill: css("--s1"), "fill-opacity": 0.22, class: "bar" });
      path.addEventListener("pointermove", function (ev) { showTip(ev, (l.c === 1 ? ENTRY[l.a] || l.a : pg(l.a)) + " till " + pg(l.b), [{ label: "Besök", value: f0(l.n) }]); });
      path.addEventListener("pointerleave", hideTip); svg.appendChild(path);
    });
    cols.forEach(function (c, j) { Object.keys(c).forEach(function (k) {
      var n = c[k]; svg.appendChild(sv("rect", { x: n.x, y: n.y, width: bar, height: n.h, rx: 2, fill: css(k === "ovrigt" ? "--gra" : "--s1") }));
      var t = sv("text", { x: n.x + bar + 4, y: n.y + Math.min(n.h / 2 + 4, 11) }); t.textContent = (j ? pg(k) : ENTRY[k] || k) + " " + f0(n.n) + (n.end ? " · slut " + f0(n.end) : ""); t.style.fill = css("--ink"); svg.appendChild(t);
    }); });
    // narrower than the names need: scrolled sideways, never squeezed
    var wrap = el("div", "tw"); if (W > cardW) svg.style.width = W + "px"; wrap.appendChild(svg); return wrap;
  }

  function gateTab(g) {
    if (!g) return missing(card("Grind", null, 2));
    var runs = g.runs || [], live = runs.filter(function (r) { return r.status === "running" && !stale(r); }), silent = runs.filter(stale);
    section("Pågår nu", live.length ? live.length + (live.length === 1 ? " körning" : " körningar") : "ingen körning just nu");
    if (!live.length) { var e = card("Ingen grind kör", null, 2); e.appendChild(el("p", "empty", silent.length ? "Den senaste har slutat rapportera (se nedan)." : "När ci.sh startar syns den här inom några sekunder.")); }
    live.forEach(function (r) { gateCard(r, true); });
    locksCard(runs);
    var pick = runs.filter(function (r) { return r.id === chosenRun; })[0] || silent[0] || runs.filter(function (r) { return r.status !== "running"; })[0];
    if (pick && live.indexOf(pick) < 0) { section("Körning", pick.id === chosenRun ? "vald i listan" : "den senaste"); gateCard(pick, false); }
    section("Senaste körningar", f0(runs.length) + " st");
    var c = card("Historik", "klicka på en rad för detaljerna", 4);
    if (!runs.length) { c.appendChild(el("p", "empty", "Inga körningar rapporterade än.")); return; }
    var t = el("table", "t runs"), tr = el("tr");
    ["Start", "Resultat", "Läge", "Commit", "Branch", "Värd · mapp", "Tid", "Föll i"].forEach(function (h) { tr.appendChild(el("th", null, h)); }); t.appendChild(tr);
    runs.forEach(function (r) {
      var row = el("tr", r === pick ? "on" : null), st = stale(r) ? "lost" : r.status;
      row.tabIndex = 0; row.setAttribute("role", "button");
      row.appendChild(el("td", null, when(r.started_at)));
      var b = el("td"); b.appendChild(badge(st)); row.appendChild(b);
      row.appendChild(el("td", null, r.mode === "quick" ? "--quick" : "full"));
      row.appendChild(el("td", "mono", (r.head || "–").slice(0, 7) + (r.dirty ? "+" : "")));
      row.appendChild(el("td", null, r.branch || "–"));
      row.appendChild(el("td", null, (r.host || "–") + " · " + (r.worktree || "–")));
      row.appendChild(el("td", null, r.status === "running" ? dur(secs(r.started_at)) : dur(secs(r.started_at, r.ended_at))));
      var fell = "";
      if (r.status !== "passed" && r.status !== "running") {
        var bad = [].concat.apply([], (r.steps || []).map(function (s) { return (s.groups || []).filter(function (x) { return num(x.failed) > 0; }).map(function (x) { return (x.failures || [x.name]).slice(0, 2).join(", "); }); }));
        fell = (r.failed_step ? stepLabel(r.failed_step) : "–") + (bad.length ? ": " + bad.slice(0, 2).join("; ") : "");
      }
      row.appendChild(el("td", "fell", fell));
      var go = function () { chosenRun = r.id; render(); };
      row.addEventListener("click", go); row.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } });
      t.appendChild(row);
    });
    var wrap = el("div", "tw"); wrap.appendChild(t); c.appendChild(wrap);
  }
  // the running clocks move every second between the polls
  setInterval(function () {
    if (tab !== "gate") return;
    var xs = document.querySelectorAll(".tick");
    for (var i = 0; i < xs.length; i++) xs[i].textContent = dur(secs(xs[i].getAttribute("data-from")));
  }, 1000);
  /** The Grind tab's own poll (dashboard?gate=1: the runs only): 10 s while a run goes, 30 s otherwise; only while the tab is shown. */
  var gateT = null, gateBusy = false;
  function gatePollSoon() {
    clearTimeout(gateT); gateT = null;
    if (tab !== "gate" || DEMO || $("app").hidden || document.visibilityState === "hidden") return;
    var runs = ((data || {}).gate || {}).runs || [], going = runs.some(function (r) { return r.status === "running" && !stale(r); });
    gateT = setTimeout(gatePoll, going ? 10e3 : 30e3);
  }
  function gatePoll() {
    gateT = null;
    if (gateBusy) return;
    gateBusy = true;
    var done = function () { gateBusy = false; };
    S.fresh(false).then(function (x) {
      if (!x.ok) { done(); return gatePollSoon(); }
      return fetch(FN + "?gate=1", { headers: { Authorization: "Bearer " + x.t, apikey: ANON }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" }).then(function (r) {
        if (!r.ok) { done(); return gatePollSoon(); }
        return r.json().then(function (j) { done(); if (data && j && j.gate) { data.gate = j.gate; gateSkew = j.gate.now ? Date.now() - Date.parse(j.gate.now) : 0; if (tab === "gate") render(); } gatePollSoon(); });
      });
    }).then(done, function () { done(); gatePollSoon(); });
  }

  // The map (#654): everything Mila is made of, asked for when it is shown (dashboard?setup=1) and again when it is older than a tick; its
  // texts are the server's, never this file's (setup.js draws). The stations stand round it also while it is on its way, or cannot come.
  // An answer that is kept while a new one fails says how old it is (setup.js). `y`: where the page stood; an emptied page loses it.
  var setupSvar = null, setupAt = 0, setupBusy = false, setupFel = false, setupKom = 0;
  function setupTab(y) {
    if (y === undefined) y = scrollY;
    var b = $("board"), h = el("div"), envs = (data || {}).envs || {}, live = ["as", "tf", "ovr", "kod"].filter(function (k) { return envs[k] && !envs[k].small; }); b.textContent = ""; b.appendChild(h);
    // one part that did not come makes the sum unknown, never lower
    var anrop = live.length && live.every(function (k) { return envs[k].ai; }) ? live.reduce(function (a, k) { return a + num(envs[k].ai.calls_24h); }, 0) : null;
    MilaSetup.draw(h, setupSvar, { rum: rummen(), fel: setupFel, kom: setupKom, puls: anrop === null ? "" : f0(anrop) + " anrop senaste dygnet", text: setupFel ? "Kartan kunde inte hämtas. Ett nytt försök görs om en stund." : "Hämtar kartan …" });
    if (scrollY !== y) scrollTo(0, y);
    if (!setupBusy && Date.now() - setupAt > (setupFel ? 15e3 : TICK - 5e3)) setupLoad();
  }
  function setupLoad() {
    setupBusy = true; setupAt = Date.now();
    var klar = function (j) { setupBusy = false; setupFel = !(j && j.setup); if (j && j.setup) { setupSvar = j; setupKom = Date.now(); } if (tab === "setup" && data) setupTab(); };
    if (DEMO) return klar(data);
    S.fresh(false).then(function (x) {
      if (!x.ok) return null;
      return fetch(FN + "?setup=1", { headers: { Authorization: "Bearer " + x.t, apikey: ANON }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; });
    }).then(klar, function () { klar(null); });
  }

  // ---- sign-in (Supabase Auth's e-mail OTP; no account is created from here) and the session (session.js)
  var S = MilaDashSession({ url: SUPABASE, anon: ANON, fetch: function (u, i) { return fetch(u, i); }, locks: navigator.locks });
  var TICK = 120e3, RETRY = [15e3, 30e3, 60e3, 120e3], fails = 0;
  function auth(path, body) {
    return fetch(SUPABASE + "/auth/v1/" + path, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer" });
  }
  function offline(on) { $("offline").hidden = !on; }
  function stopTimers() { clearInterval(timer); clearTimeout(retryT); timer = retryT = null; }
  function showLogin(msg) {
    stopTimers(); offline(false); data = null; setupSvar = null; setupAt = 0; $("app").hidden = true; $("login").hidden = false; $("f-mail").hidden = false; $("f-code").hidden = true;
    $("msg1").textContent = msg || ""; $("mail").focus();
  }
  // a refresh that did not give a token: Supabase said no (or 30 days passed) → the login; no network → quiet retries
  function lost(why) {
    if (why === "expired") return showLogin("30 dagar sedan inloggningen med kod: logga in igen.");
    if (why === "auth") return showLogin("Logga in igen.");
    offline(true); retrySoon();
  }
  function retrySoon() { clearTimeout(retryT); retryT = setTimeout(function () { retryT = null; load(); }, RETRY[Math.min(fails++, RETRY.length - 1)]); }
  $("f-mail").addEventListener("submit", function (ev) {
    ev.preventDefault(); mail = $("mail").value.trim(); $("msg1").textContent = "";
    auth("otp", { email: mail, create_user: false }).then(function (r) {
      // the same answer whether the address has an account or not
      if (r.status === 429) { $("msg1").textContent = "För många försök. Vänta en stund."; return; }
      $("f-mail").hidden = true; $("f-code").hidden = false; $("msg2").textContent = ""; $("code").value = ""; $("code").focus();
    }, function () { $("msg1").textContent = "Ingen anslutning."; });
  });
  $("f-code").addEventListener("submit", function (ev) {
    ev.preventDefault(); $("msg2").textContent = "";
    auth("verify", { type: "email", email: mail, token: $("code").value.trim() }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok || !S.signedIn(x.j)) { $("msg2").textContent = "Fel eller för gammal kod."; return; }
      mail = ""; start();
    }, function () { $("msg2").textContent = "Ingen anslutning."; });
  });
  $("logout").addEventListener("click", function () { S.logout(); showLogin("Utloggad."); });
  $("reload").addEventListener("click", function () { load(); });
  function subOf(t) { try { var p = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); return typeof p.sub === "string" ? p.sub : ""; } catch (e) { return ""; } }

  /** Refresh first when due (or after a 401: once, forced), then the numbers. */
  var loading = null;
  function load() {
    if (DEMO) return fetch("demo.json").then(function (r) { return r.json(); }).then(function (j) { data = j; render(); });
    if (loading) return loading;
    loading = fetchData(false).then(function () { loading = null; }, function () { loading = null; });
    return loading;
  }
  function fetchData(retried) {
    return S.fresh(retried).then(function (x) {
      if (!x.ok) return lost(x.why);
      $("board").style.opacity = data ? ".6" : "1";
      return fetch(FN, { headers: { Authorization: "Bearer " + x.t, apikey: ANON }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" }).then(function (r) {
        $("board").style.opacity = "1";
        // a 401 with a token: refresh once (forced) and try again; a 401 after that refresh is real
        if (r.status === 401) return retried ? (S.logout(), showLogin("Logga in igen.")) : fetchData(true);
        if (r.status === 403) { S.logout(); return showLogin("Kontot har inte behörighet. Konto-id att lägga i ADMIN_USER_IDS: " + subOf(x.t)); }
        if (r.status === 429) { return; }
        // the server could not answer: keep what is drawn (or say so when nothing is), mark offline, try again quietly
        if (!r.ok) { if (!data) { var b = $("board"); while (b.firstChild) b.removeChild(b.firstChild); b.appendChild(el("p", "err", "Siffrorna kunde inte hämtas (" + r.status + "). Försöker igen.")); } offline(true); return retrySoon(); }
        return r.json().then(function (j) {
          // the gate's runs from the Grind tab's own poll stay when they are newer than the full answer's (cached up to a minute)
          var old = data && data.gate, neu = j && j.gate;
          if (old && (!neu || Date.parse(old.now) > Date.parse(neu.now))) j.gate = old;
          else if (neu && neu.now) gateSkew = Date.now() - Date.parse(neu.now);
          data = j; lastLoad = Date.now(); fails = 0; offline(false); clearTimeout(retryT); render(); }, function () { offline(true); retrySoon(); });
      }, function () { $("board").style.opacity = "1"; offline(true); retrySoon(); });
    });
  }
  function start() {
    $("login").hidden = true; $("app").hidden = false;
    stopTimers(); load();
    // every load refreshes first when the token is due, so a tick after sleep renews before it asks for the numbers
    timer = setInterval(load, TICK);
  }
  /** Back from a hidden tab, sleep or no network: refresh first, then load, if the numbers are older than a tick or the token is due. */
  function wake() {
    if (DEMO || $("app").hidden || document.visibilityState === "hidden") return;
    if (Date.now() - lastLoad > TICK || S.due()) load();
    else if (tab === "gate" && !gateT) gatePoll();
  }
  document.addEventListener("visibilitychange", wake);
  addEventListener("focus", wake);
  addEventListener("pageshow", wake);
  addEventListener("online", function () { if (!$("app").hidden) load(); });
  // logged out in another tab of this browser: this one follows
  addEventListener("storage", function (ev) { if (ev.key === S.DEVICE && ev.newValue === null && !$("app").hidden && !DEMO) { S.forget(); showLogin("Utloggad."); } });
  var resizeT;
  addEventListener("resize", function () { clearTimeout(resizeT); resizeT = setTimeout(function () { if (data) render(); }, 200); });
  if (DEMO || S.resumable()) start(); else showLogin("");
})();
