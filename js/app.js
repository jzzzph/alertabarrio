/* =========================================================
   AlertaBarrio - Lógica de la landing page funcional
   HTML + CSS + JavaScript sin dependencias externas.
   Los datos se guardan en el navegador (localStorage), ya que
   esta versión no cuenta con un servidor.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Utilidades ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const now = () => Date.now();
  const HOUR = 3600 * 1000, DAY = 24 * HOUR;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const icon = (name, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function hash(str) { // Hash simple para la demostración (no reemplaza un almacenamiento seguro en servidor)
    let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return "h" + (h >>> 0).toString(16);
  }
  function timeAgo(iso) {
    const diff = Math.max(0, now() - new Date(iso).getTime());
    const m = Math.round(diff / 60000);
    if (m < 1) return "hace un momento";
    if (m < 60) return `hace ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `hace ${h} ${h === 1 ? "hora" : "horas"}`;
    const d = Math.floor(h / 24);
    return `hace ${d} ${d === 1 ? "día" : "días"}`;
  }
  function timeShort(iso) {
    const diff = Math.max(0, now() - new Date(iso).getTime());
    const m = Math.round(diff / 60000);
    if (m < 60) return `${Math.max(m, 1)} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} h`;
    return `${Math.floor(h / 24)} d`;
  }
  function fmtDateTime(iso) {
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
    let h = d.getHours(); const min = String(d.getMinutes()).padStart(2, "0");
    const ampm = h >= 12 ? "p. m." : "a. m."; h = h % 12 || 12;
    return `${dd}/${mm} a las ${h}:${min} ${ampm}`;
  }
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  function slotOf(iso) {
    const h = new Date(iso).getHours();
    if (h >= 6 && h < 12) return "manana";
    if (h >= 12 && h < 18) return "tarde";
    if (h >= 18) return "noche";
    return "madrugada";
  }
  const SLOT_LABEL = { manana: "Mañana", tarde: "Tarde", noche: "Noche", madrugada: "Madrugada" };

  /* ---------- Almacenamiento ---------- */
  const STORE_KEY = "alertabarrio_db_v1";
  const SESSION_KEY = "alertabarrio_session";
  const memory = {};
  const storage = {
    get(area, key) { try { return window[area].getItem(key); } catch (e) { return memory[area + key] ?? null; } },
    set(area, key, val) { try { window[area].setItem(key, val); } catch (e) { memory[area + key] = val; } },
    del(area, key) { try { window[area].removeItem(key); } catch (e) { delete memory[area + key]; } }
  };

  function freshDb() {
    const reports = seedReports(now());
    // Reportes de la cuenta de prueba (para "Mis reportes")
    ["R-107", "R-113"].forEach((id) => { const r = reports.find((x) => x.id === id); if (r) r.author = "u-demo"; });
    return {
      version: 1,
      reports,
      users: [{ id: "u-demo", name: "Ana Torres", email: "demo@alertabarrio.pe", pass: hash("Barrio2026"),
        routes: [{ id: "rt-1", name: "Casa - Trabajo", origin: "Paradero Av. Brasil / Av. Cuba", dest: "Hospital Rebagliati" }] }],
      messages: []
    };
  }
  let db;
  function loadDb() {
    if (new URLSearchParams(location.search).has("reset")) storage.del("localStorage", STORE_KEY);
    try { db = JSON.parse(storage.get("localStorage", STORE_KEY)); } catch (e) { db = null; }
    if (!db || db.version !== 1) { db = freshDb(); saveDb(); }
  }
  const saveDb = () => storage.set("localStorage", STORE_KEY, JSON.stringify(db));

  /* ---------- Sesión ---------- */
  let session = null;
  function loadSession() {
    const id = storage.get("localStorage", SESSION_KEY) || storage.get("sessionStorage", SESSION_KEY);
    session = id ? db.users.find((u) => u.id === id) || null : null;
  }
  function startSession(user, remember) {
    session = user;
    storage.del("localStorage", SESSION_KEY); storage.del("sessionStorage", SESSION_KEY);
    storage.set(remember ? "localStorage" : "sessionStorage", SESSION_KEY, user.id);
    renderAuth();
  }
  function endSession() {
    session = null;
    storage.del("localStorage", SESSION_KEY); storage.del("sessionStorage", SESSION_KEY);
    renderAuth(); closeAllPanels(); renderMap();
    toast("Cerraste sesión. Puedes seguir consultando el mapa.", "info");
  }

  /* ---------- Reglas de los reportes ---------- */
  const typeOf = (r) => CATEGORIES[r.category].type;
  const lastConfirmAt = (r) => {
    const t = [new Date(r.createdAt).getTime(), ...(r.confirmations || []).map((c) => new Date(c.at).getTime())];
    return Math.max(...t);
  };
  function statusOf(r) { // HU-27 y HU-30
    if (typeOf(r) !== "peligro") return null;
    if (r.status === "solucionado") return "solucionado";
    return now() - lastConfirmAt(r) > 7 * DAY ? "por_confirmar" : "activo";
  }
  const isRecent = (r) => now() - new Date(r.createdAt).getTime() < DAY; // HU-16
  const isOldIncident = (r) => typeOf(r) === "incidente" && now() - new Date(r.createdAt).getTime() > 7 * DAY;
  const distinct = (arr) => new Set((arr || []).map((x) => x.u)).size;
  const isHidden = (r) => distinct(r.flags) >= 3; // HU-26
  function statusUpdatedAt(r) {
    if (r.status === "solucionado" && r.statusChangedAt) return r.statusChangedAt;
    const st = statusOf(r);
    if (st === "por_confirmar") return new Date(lastConfirmAt(r) + 7 * DAY).toISOString();
    return new Date(lastConfirmAt(r)).toISOString();
  }
  function reportTitle(r) { return CATEGORIES[r.category].label; }

  function historyOf(r) { // HU-33 (sin identidades)
    const ev = [{ at: r.createdAt, text: "Reporte publicado" }];
    (r.confirmations || []).forEach((c) => ev.push({ at: c.at, text: "Una persona confirmó que sigue presente" }));
    (r.seen || []).forEach((c) => ev.push({ at: c.at, text: "Una persona indicó que también lo vio" }));
    (r.solvedVotes || []).forEach((c) => ev.push({ at: c.at, text: "Una persona indicó que fue solucionado" }));
    if (r.status === "solucionado" && r.statusChangedAt) ev.push({ at: r.statusChangedAt, text: "El estado cambió a \"Solucionado\"" });
    if (statusOf(r) === "por_confirmar") ev.push({ at: new Date(lastConfirmAt(r) + 7 * DAY).toISOString(), text: "El estado cambió a \"Por confirmar\" por falta de confirmaciones" });
    return ev.sort((a, b) => new Date(a.at) - new Date(b.at));
  }

  /* ---------- Filtros (HU-34 a HU-38) ---------- */
  const DEFAULT_FILTERS = () => ({ types: new Set(["incidente", "peligro"]), cats: new Set(), period: 7, slots: new Set(), statuses: new Set(["activo", "por_confirmar"]) });
  let filters = DEFAULT_FILTERS();
  let layerLights = false;

  function passesFilters(r, f = filters) {
    if (isHidden(r)) return false;
    const type = typeOf(r);
    if (layerLights) { // HU-45: solo alumbrado apagado activo o por confirmar
      return r.category === "poste_apagado" && ["activo", "por_confirmar"].includes(statusOf(r));
    }
    if (!f.types.has(type)) return false;
    if (f.cats.size && !f.cats.has(r.category)) return false;
    if (now() - new Date(r.createdAt).getTime() > f.period * DAY) return false; // HU-35: fecha de publicación
    if (f.slots.size && !f.slots.has(slotOf(r.occurredAt))) return false;
    if (type === "peligro" && !f.statuses.has(statusOf(r))) return false;
    return true;
  }
  function activeFilterCount(f = filters) {
    let n = 0;
    if (f.types.size < 2) n++;
    n += f.cats.size;
    if (f.period !== 7) n++;
    n += f.slots.size;
    const def = ["activo", "por_confirmar"];
    if (f.statuses.size !== 2 || !def.every((s) => f.statuses.has(s))) n++;
    return n;
  }
  const visibleReports = () => db.reports.filter((r) => passesFilters(r));

  /* ---------- Mapa ---------- */
  const canvas = $("#map-canvas"), svg = $("#map-svg"), markersEl = $("#markers");
  const view = { cx: 800, cy: 500, scale: 1 };
  let minScale = 0.5, selectedId = null, userPos = null, searchPin = null, routeLine = null, pickMode = false, pickPos = null;

  function parkLabel(p) {
    const words = p.name.split(" "), lines = [];
    words.forEach((w) => { const l = lines[lines.length - 1]; if (l && (l + " " + w).length <= 16) lines[lines.length - 1] = l + " " + w; else lines.push(w); });
    const x = p.x + p.w / 2, y = p.y + p.h / 2;
    return `<text class="map-label park" x="${x}" y="${y}" text-anchor="middle" fill="#1F7A5A">${lines.map((l, i) => `<tspan x="${x}" dy="${i ? "1.2em" : (-(lines.length - 1) * 0.6 + 0.35) + "em"}">${esc(l)}</tspan>`).join("")}</text>`;
  }
  function buildMapSvg() {
    // Fondo = calles secundarias; encima, manzanas con esquinas redondeadas
    const parts = [`<rect x="-400" y="-400" width="${MAP_W + 800}" height="${MAP_H + 800}" fill="#F7F6FB"/>`];
    const G = 90, gap = 11;
    for (let x = -50 - 5 * G; x < MAP_W + 6 * G; x += G) {
      for (let y = -50 - 5 * G; y < MAP_H + 6 * G; y += G) {
        const k = Math.round((x + 50) / G) * 7 + Math.round((y + 50) / G) * 3;
        const shade = k % 5 === 0 ? "#E5E1F0" : "#EAE7F4";
        parts.push(`<rect x="${x + gap / 2}" y="${y + gap / 2}" width="${G - gap}" height="${G - gap}" rx="9" fill="${shade}"/>`);
      }
    }
    // Parques
    PARKS.forEach((p) => parts.push(`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="16" fill="#CDEBDD" stroke="#B5DFCB" stroke-width="2"/>${parkLabel(p)}`));
    // Avenidas: borde suave y calzada blanca con extremos redondeados
    const ext = (s) => { const dx = s.to[0] - s.from[0], dy = s.to[1] - s.from[1], L = Math.hypot(dx, dy), e = 500 / L; return [s.from[0] - dx * e, s.from[1] - dy * e, s.to[0] + dx * e, s.to[1] + dy * e]; };
    STREETS.forEach((s) => { const [a, b, c, d] = ext(s); parts.push(`<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="#D8D3E8" stroke-width="${s.w + 5}"/>`); });
    STREETS.forEach((s) => { const [a, b, c, d] = ext(s); parts.push(`<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="#FFFFFF" stroke-width="${s.w}"/>`); });
    // Nombres de calles (tamaño constante en pantalla, ver --k en renderMap)
    STREETS.forEach((s, i) => {
      const t = i % 2 ? 0.22 : 0.68;
      const x = s.from[0] + (s.to[0] - s.from[0]) * t, y = s.from[1] + (s.to[1] - s.from[1]) * t;
      let ang = Math.atan2(s.to[1] - s.from[1], s.to[0] - s.from[0]) * 180 / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      parts.push(`<text class="map-label" x="${x}" y="${y}" transform="rotate(${ang} ${x} ${y})" text-anchor="middle" dominant-baseline="central" fill="#5A5280">${esc(s.name)}</text>`);
    });
    parts.push(`<g id="route-layer"></g>`);
    svg.innerHTML = parts.join("");
  }

  function canvasSize() { return { W: canvas.clientWidth || 1, H: canvas.clientHeight || 1 }; }
  function fitScale() {
    const { W, H } = canvasSize();
    minScale = Math.min(W / MAP_W, H / MAP_H); // se puede alejar hasta ver toda la zona piloto
    return minScale;
  }
  function clampView() {
    const { W, H } = canvasSize();
    view.scale = Math.min(Math.max(view.scale, minScale), 3.2);
    const hw = W / 2 / view.scale, hh = H / 2 / view.scale;
    view.cx = Math.min(Math.max(view.cx, hw), MAP_W - hw);
    view.cy = Math.min(Math.max(view.cy, hh), MAP_H - hh);
    if (hw * 2 > MAP_W) view.cx = MAP_W / 2;
    if (hh * 2 > MAP_H) view.cy = MAP_H / 2;
  }
  function toScreen(x, y) {
    const { W, H } = canvasSize();
    return [(x - view.cx) * view.scale + W / 2, (y - view.cy) * view.scale + H / 2];
  }
  function toMap(px, py) {
    const { W, H } = canvasSize();
    return [(px - W / 2) / view.scale + view.cx, (py - H / 2) / view.scale + view.cy];
  }
  function setView(cx, cy, scale) {
    if (cx != null) view.cx = cx; if (cy != null) view.cy = cy; if (scale != null) view.scale = scale;
    clampView(); renderMap();
  }

  function markerHtml(r, pos) {
    const type = typeOf(r), st = statusOf(r), cat = CATEGORIES[r.category];
    const cls = ["marker", type, st ? "st-" + st : "", isOldIncident(r) ? "old" : "", r.id === selectedId ? "selected" : "", layerLights ? "lights-highlight" : ""].join(" ");
    let badge = "";
    if (st === "solucionado") badge = `<span class="badge solved" aria-hidden="true"></span>`;
    else if (isRecent(r)) badge = `<span class="badge recent" aria-hidden="true"></span>`;
    else if (st === "por_confirmar") badge = `<span class="badge pc" aria-hidden="true"></span>`;
    const conf = type === "peligro" ? (r.confirmations || []).length : (r.seen || []).length;
    const label = `${TYPE_LABEL[type]}: ${cat.label}. ${r.address}. Publicado ${timeAgo(r.createdAt)}${st ? ". Estado: " + STATUS_LABEL[st] : ""}${isRecent(r) ? ". Reciente" : ""}. ${conf ? conf + " confirmaciones" : "Sin confirmaciones"}.`;
    const lbl = layerLights ? `Últ. confirmación ${timeShort(new Date(lastConfirmAt(r)).toISOString())}` : timeShort(r.createdAt);
    return `<button type="button" class="${cls}" data-id="${r.id}" style="left:${pos[0]}px;top:${pos[1]}px">
      <span class="shape">${icon(cat.icon, "")}</span>${badge}<span class="sr-only">${esc(label)}</span><span class="mlabel">${esc(lbl)}</span></button>`;
  }

  function renderMap() {
    const { W, H } = canvasSize();
    const vw = W / view.scale, vh = H / view.scale;
    svg.setAttribute("viewBox", `${view.cx - vw / 2} ${view.cy - vh / 2} ${vw} ${vh}`);
    svg.style.setProperty("--k", (1 / view.scale).toFixed(4));
    // Trazado de recorrido
    const rl = $("#route-layer");
    if (rl) rl.innerHTML = routeLine ? `<polyline points="${routeLine.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#fff" stroke-width="${12 / view.scale + 4}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${routeLine.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#3F2A73" stroke-width="${8 / view.scale + 2}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${routeLine.dashed ? "6 6" : "none"}"/>` : "";

    const items = visibleReports().map((r) => ({ r, pos: toScreen(r.x, r.y) }))
      .filter((o) => o.pos[0] > -40 && o.pos[0] < W + 40 && o.pos[1] > -40 && o.pos[1] < H + 40);
    // Agrupación de reportes cercanos (HU-17)
    const groups = [];
    const R = 46;
    items.forEach((o) => {
      if (o.r.id === selectedId) { groups.push([o]); return; }
      const g = groups.find((gr) => gr[0].r.id !== selectedId && Math.hypot(gr[0].pos[0] - o.pos[0], gr[0].pos[1] - o.pos[1]) < R);
      g ? g.push(o) : groups.push([o]);
    });
    let html = "";
    groups.forEach((g) => {
      if (g.length === 1) html += markerHtml(g[0].r, g[0].pos);
      else {
        const cx = g.reduce((s, o) => s + o.r.x, 0) / g.length, cy = g.reduce((s, o) => s + o.r.y, 0) / g.length;
        const p = toScreen(cx, cy);
        html += `<button type="button" class="cluster" data-cluster="${cx},${cy}" style="left:${p[0]}px;top:${p[1]}px" aria-label="Grupo de ${g.length} reportes cercanos. Selecciona para acercar el mapa.">${g.length}</button>`;
      }
    });
    // Paraderos al consultar un recorrido
    if (routeLine && routeLine.stops) routeLine.stops.forEach((s) => { const p = toScreen(s.x, s.y); html += `<span class="stop-pin" style="left:${p[0]}px;top:${p[1]}px" title="${esc(s.name)}">${icon("bus", "")}</span>`; });
    if (userPos) { const p = toScreen(userPos[0], userPos[1]); html += `<span class="user-dot" style="left:${p[0]}px;top:${p[1]}px" role="img" aria-label="Tu ubicación"></span>`; }
    if (searchPin) { const p = toScreen(searchPin.x, searchPin.y); html += `<span class="pick-pin" style="left:${p[0]}px;top:${p[1]}px" role="img" aria-label="Lugar buscado: ${esc(searchPin.name)}"><svg viewBox="0 0 24 24"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg></span>`; }
    if (pickMode && pickPos) { const p = toScreen(pickPos[0], pickPos[1]); html += `<span class="pick-pin" id="pick-pin" style="left:${p[0]}px;top:${p[1]}px" role="img" aria-label="Ubicación del nuevo reporte"><svg viewBox="0 0 24 24"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg></span>`; }
    markersEl.innerHTML = html;
    updateFilterUi();
  }

  /* Vista previa al pasar el puntero o enfocar un marcador (HU-16, HU-32) */
  const preview = $("#preview");
  function showPreview(r, btn) {
    const type = typeOf(r), st = statusOf(r);
    const conf = type === "peligro" ? (r.confirmations || []).length : (r.seen || []).length;
    preview.innerHTML = `<div class="tags">${typeTag(type)}${isRecent(r) ? recentTag() : ""}${st ? statusTag(st) : ""}</div>
      <h4>${esc(reportTitle(r))}</h4><p>${esc(timeAgo(r.createdAt))} · ${conf ? conf + (conf === 1 ? " confirmación" : " confirmaciones") : "Sin confirmaciones"}</p>`;
    const { W } = canvasSize();
    const x = parseFloat(btn.style.left), y = parseFloat(btn.style.top);
    preview.style.left = Math.min(Math.max(x + 30, 10), W - 320) + "px";
    preview.style.top = Math.max(y - 40, 130) + "px";
    preview.hidden = false;
  }
  const hidePreview = () => { preview.hidden = true; };

  const typeTag = (type) => type === "peligro" ? `<span class="tag tag-peligro">${icon("triangle-alert")}Peligro físico</span>` : `<span class="tag tag-incidente">${icon("circle-alert")}Incidente de seguridad</span>`;
  const recentTag = () => `<span class="tag tag-recent">${icon("clock")}Reciente</span>`;
  const statusTag = (st) => st === "activo" ? `<span class="tag tag-activo">Activo</span>` : st === "por_confirmar" ? `<span class="tag tag-porconfirmar">${icon("circle-help")}Por confirmar</span>` : `<span class="tag tag-solucionado">${icon("circle-check")}Solucionado</span>`;

  /* Interacción con el mapa: arrastrar, zoom y teclado */
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".marker, .cluster, .preview-card")) return;
    // En pantallas táctiles un dedo desplaza la página; el mapa se mueve con dos dedos (ver más abajo)
    const touch = e.pointerType === "touch";
    drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, touch };
    if (!touch) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > (drag.touch ? 10 : 4)) { drag.moved = true; hidePreview(); if (!drag.touch) canvas.classList.add("dragging"); }
    if (drag.moved && !drag.touch) setView(drag.cx - dx / view.scale, drag.cy - dy / view.scale);
  });
  canvas.addEventListener("pointercancel", () => { drag = null; canvas.classList.remove("dragging"); });
  canvas.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const wasDrag = drag.moved; drag = null; canvas.classList.remove("dragging");
    if (!wasDrag && pickMode && !e.target.closest(".marker, .cluster")) {
      const rect = canvas.getBoundingClientRect();
      setPick(toMap(e.clientX - rect.left, e.clientY - rect.top), true);
    }
  });

  /* Gestos táctiles cooperativos: un dedo desplaza la página y dos dedos mueven o acercan el mapa */
  const gestureHint = $("#map-gesture-hint");
  let pinch = null, hintTimer = null, oneFinger = null;
  const showGestureHint = () => {
    if (!gestureHint) return;
    gestureHint.hidden = false; requestAnimationFrame(() => gestureHint.classList.add("show"));
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { gestureHint.classList.remove("show"); setTimeout(() => { gestureHint.hidden = true; }, 250); }, 1400);
  };
  const touchInfo = (t) => {
    const rect = canvas.getBoundingClientRect();
    const mx = (t[0].clientX + t[1].clientX) / 2 - rect.left, my = (t[0].clientY + t[1].clientY) / 2 - rect.top;
    return { mx, my, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 };
  };
  canvas.addEventListener("touchstart", (e) => {
    if (e.touches.length >= 2) {
      e.preventDefault(); drag = null; oneFinger = null; hidePreview();
      const i = touchInfo(e.touches);
      pinch = { ...i, scale: view.scale, anchor: toMap(i.mx, i.my) };
    } else if (!e.target.closest(".marker, .cluster")) {
      oneFinger = { x: e.touches[0].clientX, y: e.touches[0].clientY, shown: false };
    }
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    if (pinch && e.touches.length >= 2) {
      e.preventDefault();
      const i = touchInfo(e.touches), { W, H } = canvasSize();
      const ns = Math.min(Math.max(pinch.scale * i.d / pinch.d, minScale), 3.2);
      view.scale = ns;
      setView(pinch.anchor[0] - (i.mx - W / 2) / ns, pinch.anchor[1] - (i.my - H / 2) / ns);
    } else if (oneFinger && !oneFinger.shown && !pickMode) {
      const t = e.touches[0];
      if (Math.abs(t.clientX - oneFinger.x) + Math.abs(t.clientY - oneFinger.y) > 24) { oneFinger.shown = true; showGestureHint(); }
    }
  }, { passive: false });
  canvas.addEventListener("touchend", (e) => { if (e.touches.length < 2) pinch = null; if (!e.touches.length) oneFinger = null; });
  canvas.addEventListener("touchcancel", () => { pinch = null; oneFinger = null; });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const [mx, my] = toMap(e.clientX - rect.left, e.clientY - rect.top);
    const ns = Math.min(Math.max(view.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), minScale), 3.2);
    const k = view.scale / ns;
    setView(mx - (mx - view.cx) * k, my - (my - view.cy) * k, ns);
  }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    if (e.target !== canvas) return;
    const step = 80 / view.scale;
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      if (pickMode && !e.shiftKey) { const p = pickPos || [view.cx, view.cy]; setPick([p[0] + moves[e.key][0] * 10, p[1] + moves[e.key][1] * 10], true); }
      else setView(view.cx + moves[e.key][0] * step, view.cy + moves[e.key][1] * step);
    } else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoom(1.4); }
    else if (e.key === "-") { e.preventDefault(); zoom(1 / 1.4); }
  });
  markersEl.addEventListener("click", (e) => {
    const m = e.target.closest(".marker");
    if (m) { openDetail(m.dataset.id); return; }
    const c = e.target.closest(".cluster");
    if (c) { const [x, y] = c.dataset.cluster.split(",").map(Number); setView(x, y, view.scale * 2); announce("Mapa acercado para mostrar los reportes por separado."); }
  });
  markersEl.addEventListener("pointerover", (e) => { const m = e.target.closest(".marker"); if (m) showPreview(db.reports.find((r) => r.id === m.dataset.id), m); });
  markersEl.addEventListener("pointerout", (e) => { if (e.target.closest(".marker")) hidePreview(); });
  markersEl.addEventListener("focusin", (e) => { const m = e.target.closest(".marker"); if (m) showPreview(db.reports.find((r) => r.id === m.dataset.id), m); });
  markersEl.addEventListener("focusout", hidePreview);

  function zoom(f) { setView(null, null, view.scale * f); }
  $("#zoom-in").addEventListener("click", () => zoom(1.4));
  $("#zoom-out").addEventListener("click", () => zoom(1 / 1.4));
  window.addEventListener("resize", () => { fitScale(); clampView(); renderMap(); });

  /* ---------- Ubicación del usuario (HU-13, HU-23, HU-48) ---------- */
  const PILOT_BOX = { latN: -12.062, latS: -12.092, lonW: -77.062, lonE: -77.030 };
  const DEMO_POINT = [760, 548]; // Av. Brasil y Av. Cuba
  function locate() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve({ ok: false, reason: "unsupported" });
      navigator.geolocation.getCurrentPosition((pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        const inside = lat <= PILOT_BOX.latN && lat >= PILOT_BOX.latS && lon >= PILOT_BOX.lonW && lon <= PILOT_BOX.lonE;
        if (inside) {
          const x = (lon - PILOT_BOX.lonW) / (PILOT_BOX.lonE - PILOT_BOX.lonW) * MAP_W;
          const y = (PILOT_BOX.latN - lat) / (PILOT_BOX.latN - PILOT_BOX.latS) * MAP_H;
          resolve({ ok: true, pos: [x, y], inside: true });
        } else resolve({ ok: true, pos: DEMO_POINT.slice(), inside: false });
      }, () => resolve({ ok: false, reason: "denied" }), { timeout: 8000, maximumAge: 60000 });
    });
  }
  async function centerOnUser(fromCta) {
    const res = await locate();
    if (res.ok) {
      userPos = res.pos;
      setView(res.pos[0], res.pos[1], Math.max(view.scale, 1.1));
      toast(res.inside ? "Mapa centrado en tu ubicación." : "Estás fuera de la zona piloto. Te mostramos un punto de referencia en Jesús María.", "info");
      return res.pos;
    }
    toast("No pudimos acceder a tu ubicación. Busca una dirección para consultar los reportes.", "error");
    if (fromCta !== "silent") $("#search-input").focus();
    return null;
  }
  $("#btn-locate").addEventListener("click", () => centerOnUser());
  $("#cta-start").addEventListener("click", () => { setTimeout(() => centerOnUser("cta"), 450); });

  /* Cerca de mí (HU-48) */
  $("#btn-near").addEventListener("click", async () => {
    let pos = userPos;
    if (!pos) pos = await centerOnUser();
    if (!pos) return;
    setView(pos[0], pos[1], Math.max(view.scale, 1.2));
    const near = db.reports.filter((r) => !isHidden(r) && statusOf(r) !== "solucionado")
      .map((r) => ({ r, d: Math.hypot(r.x - pos[0], r.y - pos[1]) }))
      .filter((o) => o.d <= 300).sort((a, b) => a.d - b.d);
    openList(near, "Cerca de mí", `Reportes a menos de 300 m de tu ubicación, del más cercano al más lejano.`);
  });

  /* ---------- Búsqueda (HU-18) ---------- */
  const searchInput = $("#search-input"), searchResults = $("#search-results");
  let searchIndex = -1, searchItems = [];
  function searchSource() {
    const streets = STREETS.map((s) => {
      const x = (s.from[0] + s.to[0]) / 2, y = (s.from[1] + s.to[1]) / 2;
      return { name: s.name, detail: "Calle o avenida", x, y };
    });
    return [...PLACES, ...streets];
  }
  function runSearch() {
    const q = norm(searchInput.value);
    searchIndex = -1;
    if (q.length < 2) { searchResults.hidden = true; searchInput.setAttribute("aria-expanded", "false"); return; }
    searchItems = searchSource().filter((p) => norm(p.name + " " + p.detail).includes(q)).slice(0, 7);
    if (!searchItems.length) {
      searchResults.innerHTML = `<li class="empty" role="option" aria-disabled="true">No encontramos resultados para "${esc(searchInput.value)}". Prueba con una calle, avenida, paradero o distrito.</li>`;
    } else {
      searchResults.innerHTML = searchItems.map((p, i) => `<li role="option" id="sr-${i}" data-i="${i}" aria-selected="false">${icon(p.stop ? "bus" : "map-pin")}<span>${esc(p.name)}<small>${esc(p.detail)}</small></span></li>`).join("");
    }
    searchResults.hidden = false; searchInput.setAttribute("aria-expanded", "true");
  }
  function chooseSearch(i) {
    const p = searchItems[i]; if (!p) return;
    searchInput.value = p.name; searchResults.hidden = true; searchInput.setAttribute("aria-expanded", "false");
    searchInput.removeAttribute("aria-activedescendant");
    searchPin = p;
    setView(p.x, p.y, Math.max(view.scale, 1.3));
    const near = db.reports.filter((r) => passesFilters(r) && Math.hypot(r.x - p.x, r.y - p.y) < 150).length;
    announce(`Mapa centrado en ${p.name}. ${near} reportes cerca.`);
    if (p.stop) openStopReports(p);
  }
  searchInput.addEventListener("input", runSearch);
  searchInput.addEventListener("keydown", (e) => {
    const lis = $$("li[data-i]", searchResults);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!lis.length) return; e.preventDefault();
      searchIndex = (searchIndex + (e.key === "ArrowDown" ? 1 : -1) + lis.length) % lis.length;
      lis.forEach((li, i) => li.setAttribute("aria-selected", i === searchIndex));
      searchInput.setAttribute("aria-activedescendant", "sr-" + searchIndex);
    } else if (e.key === "Enter") {
      e.preventDefault(); chooseSearch(searchIndex >= 0 ? searchIndex : 0);
    } else if (e.key === "Escape") { searchResults.hidden = true; searchInput.setAttribute("aria-expanded", "false"); }
  });
  searchResults.addEventListener("click", (e) => { const li = e.target.closest("li[data-i]"); if (li) chooseSearch(+li.dataset.i); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) { searchResults.hidden = true; searchInput.setAttribute("aria-expanded", "false"); } });

  /* Reportes cerca de un paradero (HU-47, complementaria) */
  function openStopReports(stop) {
    const list = db.reports.filter((r) => !isHidden(r) && now() - new Date(r.createdAt).getTime() <= 7 * DAY)
      .map((r) => ({ r, d: Math.hypot(r.x - stop.x, r.y - stop.y) })).filter((o) => o.d <= 100).sort((a, b) => a.d - b.d);
    openList(list, stop.name, "Reportes de los últimos 7 días a menos de 100 m del paradero.");
  }

  /* ---------- Paneles ---------- */
  let lastFocus = null;
  function openPanel(id, focusEl) {
    const p = document.getElementById(id);
    const isRight = p.classList.contains("panel-right");
    $$(".panel").forEach((x) => {
      if (x === p) return;
      if (isRight ? x.classList.contains("panel-right") : !x.classList.contains("panel-right")) closePanel(x.id, true);
    });
    if (p.hidden) lastFocus = document.activeElement;
    p.hidden = false;
    hidePreview();
    const target = focusEl || $("h3", p) || p;
    if (!target.hasAttribute("tabindex") && !/BUTTON|INPUT|A|TEXTAREA|SELECT/.test(target.tagName)) target.setAttribute("tabindex", "-1");
    setTimeout(() => target.focus({ preventScroll: true }), 30);
    const mapSec = $("#mapa"); const r = mapSec.getBoundingClientRect();
    if (r.top > 80 || r.bottom < 300) mapSec.scrollIntoView({ behavior: "smooth" });
  }
  function closePanel(id, silent) {
    const p = document.getElementById(id); if (!p || p.hidden) return;
    p.hidden = true;
    if (id === "detail-panel") { selectedId = null; renderMap(); }
    if (id === "create-panel") { pickMode = false; pickPos = null; canvas.classList.remove("picking"); renderMap(); }
    if (id === "routes-panel") { routeLine = null; renderMap(); }
    if (!silent && lastFocus && document.body.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  function closeAllPanels() { $$(".panel").forEach((p) => closePanel(p.id, true)); }
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-close-panel]");
    if (c) closePanel(c.closest(".panel").id);
  });

  /* Lista de reportes (alternativa accesible al mapa y "Cerca de mí") */
  function reportItem(r, extra = "") {
    const type = typeOf(r), st = statusOf(r);
    return `<li><button type="button" class="report-item" data-open-report="${r.id}">
      <span class="mk mk-${type} ${type === "peligro" ? "tri" : ""}" aria-hidden="true">${icon(CATEGORIES[r.category].icon, "")}</span>
      <span class="ri-text"><strong>${esc(reportTitle(r))}${isRecent(r) ? ' <span class="tag tag-recent">Reciente</span>' : ""}</strong>
      <small>${esc(TYPE_LABEL[type])}${st ? " · " + STATUS_LABEL[st] : ""} · ${esc(timeAgo(r.createdAt))}</small>
      <small>${esc(r.address)}</small></span>${extra}</button></li>`;
  }
  function openList(entries, title, sub) {
    $("#list-title").textContent = title;
    $("#list-sub").textContent = sub;
    $("#report-list").innerHTML = entries.length ? entries.map((o) => reportItem(o.r, o.d != null ? `<span class="dist">${Math.round(o.d)} m</span>` : "")).join("")
      : `<li class="empty-state"><strong>No hay reportes en esta zona.</strong>Esto no garantiza que la zona sea segura. Mantente atento a tu entorno.</li>`;
    openPanel("list-panel");
  }
  $("#btn-list").addEventListener("click", () => {
    const { W, H } = canvasSize();
    const [x0, y0] = toMap(0, 0), [x1, y1] = toMap(W, H);
    const list = visibleReports().filter((r) => r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((r) => ({ r }));
    openList(list, "Reportes en la vista", `${list.length} reportes visibles con los filtros actuales, del más reciente al más antiguo.`);
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-open-report]");
    if (b) {
      const r = db.reports.find((x) => x.id === b.dataset.openReport);
      if (r) { setView(r.x, r.y); openDetail(r.id); }
    }
  });

  /* ---------- Detalle del reporte (HU-14, HU-27 a HU-33, HU-26) ---------- */
  let showHistory = false;
  function openDetail(id, keepHistory) {
    const r = db.reports.find((x) => x.id === id); if (!r) return;
    if (selectedId !== id && !keepHistory) showHistory = false;
    selectedId = id;
    const type = typeOf(r), st = statusOf(r);
    $("#detail-tags").innerHTML = typeTag(type) + (st ? statusTag(st) : "") + (isRecent(r) ? recentTag() : "") + (isOldIncident(r) ? `<span class="tag tag-old">Más de 7 días</span>` : "");
    let box = "", actions = "", note = "";
    if (type === "peligro") {
      const n = (r.confirmations || []).length, sv = distinct(r.solvedVotes);
      const days = Math.floor((now() - lastConfirmAt(r)) / DAY);
      box = `<div class="box" id="confirm-box">${icon("user-check")} <strong>${n ? `${n} ${n === 1 ? "confirmación" : "confirmaciones"}` : "Sin confirmaciones"}</strong>
        <p>${n ? `Última confirmación: ${timeAgo(new Date(lastConfirmAt(r)).toISOString())}` : "Nadie ha confirmado este reporte todavía."}</p>
        <p>${days >= 1 ? `Han pasado ${days} ${days === 1 ? "día" : "días"} desde la última confirmación.` : "Confirmado en las últimas 24 horas."}</p>
        ${sv && st !== "solucionado" ? `<p>${sv} ${sv === 1 ? "persona indicó" : "personas indicaron"} que fue solucionado</p>` : ""}</div>
        <p class="state-line" id="state-line">Estado actualizado el ${fmtDateTime(statusUpdatedAt(r))}</p>`;
      if (st !== "solucionado") {
        const confirmedToday = session && (r.confirmations || []).some((c) => c.u === session.id && sameDay(c.at, now()));
        const votedSolved = session && (r.solvedVotes || []).some((c) => c.u === session.id);
        actions = `<div class="actions">
          <button type="button" class="btn btn-primary" id="btn-still" ${confirmedToday ? 'data-done="1"' : ""}>${icon("check")} ${confirmedToday ? "Ya lo confirmaste hoy" : "Sigue presente"}</button>
          <button type="button" class="btn btn-secondary" id="btn-solved" ${votedSolved ? 'data-done="1"' : ""}>${icon("circle-check")} ${votedSolved ? "Ya indicaste que fue solucionado" : "Ya fue solucionado"}</button></div>`;
        note = `<p class="box-dashed">${icon("info")} Si no recibe confirmaciones en 7 días, pasará a "Por confirmar".</p>`;
      } else {
        note = `<p class="box-dashed">${icon("circle-check")} La comunidad indicó que este peligro fue solucionado. Si vuelve a presentarse, crea un nuevo reporte.</p>`;
      }
    } else {
      const n = distinct(r.seen);
      const within24 = now() - new Date(r.createdAt).getTime() <= DAY;
      const seenByMe = session && (r.seen || []).some((c) => c.u === session.id);
      box = `<div class="box" id="confirm-box">${icon("users")} <strong>${n ? `${n} ${n === 1 ? "persona también lo vio" : "personas también lo vieron"}` : "Sin confirmaciones"}</strong>
        <p>${n ? `Última confirmación: ${timeAgo(r.seen[r.seen.length - 1].at)}` : "Nadie más ha indicado haberlo presenciado."}</p></div>`;
      actions = within24 ? `<div class="actions"><button type="button" class="btn btn-primary" id="btn-seen" ${seenByMe ? 'data-done="1"' : ""}>${icon("users")} ${seenByMe ? "Ya indicaste que lo viste" : "Yo también lo vi"}</button></div>`
        : `<p class="box-dashed">${icon("info")} La opción "Yo también lo vi" solo está disponible durante las 24 horas posteriores a la publicación.</p>`;
    }
    const hist = historyOf(r);
    $("#detail-body").innerHTML = `
      <h3 class="detail-title" id="detail-title">${esc(reportTitle(r))}</h3>
      <ul class="meta">
        <li>${icon("map-pin")}<span>${esc(r.address)}</span></li>
        <li>${icon("clock")}<span>Ocurrió el ${fmtDateTime(r.occurredAt)} (${SLOT_LABEL[slotOf(r.occurredAt)].toLowerCase()})</span></li>
        <li>${icon("calendar")}<span>Publicado ${timeAgo(r.createdAt)}</span></li>
      </ul>
      ${r.description ? `<p class="desc">${esc(r.description)}</p>` : `<p class="hint">Sin descripción.</p>`}
      ${box}${actions}
      <div class="links-row">
        <button type="button" class="link" id="btn-history" aria-expanded="${showHistory}" aria-controls="history-list">${icon("history")} ${showHistory ? "Ocultar historial" : "Ver historial"}</button>
        <button type="button" class="link" id="btn-flag">${icon("flag")} Reportar contenido</button>
      </div>
      <ol class="history" id="history-list" ${showHistory ? "" : "hidden"} aria-label="Historial del reporte">${hist.map((h) => `<li><time datetime="${h.at}">${fmtDateTime(h.at)}</time>${esc(h.text)}</li>`).join("")}</ol>
      ${note}
      <p class="notice">${icon("info")} Este reporte es un aporte de la comunidad y no un hecho verificado. Para una denuncia formal, acude a las autoridades.</p>`;
    openPanel("detail-panel", $("#detail-title"));
    renderMap();
  }

  function requireAuth(reason, then) {
    if (session) return true;
    pendingAction = then || null;
    openModal("login", reason || "Necesitas una cuenta para publicar o confirmar reportes. Así evitamos confirmaciones duplicadas y cuidamos la calidad de la información.");
    return false;
  }
  let pendingAction = null;

  $("#detail-panel").addEventListener("click", (e) => {
    const r = db.reports.find((x) => x.id === selectedId); if (!r) return;
    const t = e.target.closest("button"); if (!t) return;
    if (t.id === "btn-history") { showHistory = !showHistory; openDetail(r.id, true); $("#btn-history").focus(); return; }
    if (t.id === "btn-flag") { if (!requireAuth(undefined, () => openDetailAndFlag(r.id))) return; openFlag(r.id); return; }
    if (t.id === "btn-still") { // HU-28
      if (!requireAuth(undefined, () => openDetail(r.id))) return;
      if ((r.confirmations || []).some((c) => c.u === session.id && sameDay(c.at, now()))) { toast("Ya confirmaste este reporte hoy. Podrás volver a hacerlo mañana.", "error"); return; }
      const wasPc = statusOf(r) === "por_confirmar";
      r.confirmations.push({ u: session.id, at: new Date().toISOString() }); saveDb();
      openDetail(r.id, true); $("#btn-still").focus();
      toast(wasPc ? "Confirmación registrada. El peligro volvió a estado \"Activo\"." : "Confirmación registrada. Gracias por mantener la información al día.");
    }
    if (t.id === "btn-solved") { // HU-29
      if (!requireAuth(undefined, () => openDetail(r.id))) return;
      if ((r.solvedVotes || []).some((c) => c.u === session.id)) { toast("Ya indicaste que este peligro fue solucionado.", "error"); return; }
      r.solvedVotes.push({ u: session.id, at: new Date().toISOString() });
      if (distinct(r.solvedVotes) >= 2) { r.status = "solucionado"; r.statusChangedAt = new Date().toISOString(); saveDb(); openDetail(r.id, true); toast("El peligro se marcó como \"Solucionado\" porque dos personas lo indicaron."); }
      else { saveDb(); openDetail(r.id, true); toast("Registramos tu indicación. Cambiará a \"Solucionado\" cuando otra persona también lo indique.", "info"); }
    }
    if (t.id === "btn-seen") { // HU-31
      if (!requireAuth(undefined, () => openDetail(r.id))) return;
      if (now() - new Date(r.createdAt).getTime() > DAY) { toast("Esta opción solo está disponible durante las 24 horas posteriores a la publicación.", "error"); return; }
      if ((r.seen || []).some((c) => c.u === session.id)) { toast("Ya indicaste que presenciaste este incidente.", "error"); return; }
      r.seen.push({ u: session.id, at: new Date().toISOString() }); saveDb();
      openDetail(r.id, true); toast("Gracias. Registramos que también presenciaste este incidente.");
    }
  });
  function openDetailAndFlag(id) { openDetail(id); openFlag(id); }

  /* Reportar contenido (HU-26) */
  let flagId = null;
  function openFlag(id) {
    const r = db.reports.find((x) => x.id === id);
    if ((r.flags || []).some((f) => f.u === session.id)) { toast("Ya reportaste este contenido. Lo revisaremos.", "info"); return; }
    flagId = id; $("#flag-form").reset(); $("#flag-err").hidden = true; openModal("flag");
  }
  $("#flag-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const reason = $("input[name=reason]:checked", e.target);
    if (!reason) { showError("flag-err", "Selecciona un motivo para continuar."); return; }
    const r = db.reports.find((x) => x.id === flagId);
    r.flags.push({ u: session.id, reason: reason.value }); saveDb();
    closeModal();
    if (isHidden(r)) { closePanel("detail-panel", true); renderMap(); toast("Gracias. El reporte se ocultó hasta ser revisado porque tres personas lo señalaron."); }
    else toast("Gracias. Revisaremos este reporte.");
  });

  /* ---------- Filtros: interfaz ---------- */
  const catChips = $("#cat-chips");
  catChips.innerHTML = Object.entries(CATEGORIES).map(([k, c]) => `<label class="chip-check"><input type="checkbox" name="cat" value="${k}"><span>${icon(c.icon)}${esc(c.label)}</span></label>`).join("");
  const filtersForm = $("#filters-form");
  function readFilters() {
    const f = DEFAULT_FILTERS();
    f.types = new Set($$("input[name=type]:checked", filtersForm).map((i) => i.value));
    f.cats = new Set($$("input[name=cat]:checked", filtersForm).map((i) => i.value));
    f.period = +($("input[name=period]:checked", filtersForm)?.value || 7);
    f.slots = new Set($$("input[name=slot]:checked", filtersForm).map((i) => i.value));
    f.statuses = new Set($$("input[name=status]:checked", filtersForm).map((i) => i.value));
    return f;
  }
  function writeFilters(f) {
    $$("input[name=type]", filtersForm).forEach((i) => i.checked = f.types.has(i.value));
    $$("input[name=cat]", filtersForm).forEach((i) => i.checked = f.cats.has(i.value));
    $$("input[name=period]", filtersForm).forEach((i) => i.checked = +i.value === f.period);
    $$("input[name=slot]", filtersForm).forEach((i) => i.checked = f.slots.has(i.value));
    $$("input[name=status]", filtersForm).forEach((i) => i.checked = f.statuses.has(i.value));
  }
  filtersForm.addEventListener("change", () => {
    filters = readFilters();
    if (layerLights) { layerLights = false; $("#layer-lights").checked = false; }
    renderMap(); // El mapa se actualiza inmediatamente (HU-35 CA03)
  });
  $("#clear-filters").addEventListener("click", () => { // HU-38
    filters = DEFAULT_FILTERS(); writeFilters(filters); renderMap();
    announce("Filtros restablecidos a la configuración predeterminada.");
  });
  function updateFilterUi() {
    const n = activeFilterCount();
    const fc = $("#filter-count"); fc.hidden = n === 0; fc.textContent = n;
    $("#btn-filters").setAttribute("aria-label", n ? `Filtros, ${n} activos` : "Filtros");
    $("#filter-result-count").textContent = visibleReports().length;
    const pl = { 1: "Últimas 24 horas", 7: "Últimos 7 días", 30: "Últimos 30 días" };
    $("#chip-period span").textContent = layerLights ? "Capa: alumbrado apagado" : pl[filters.period];
    const ct = $("#chip-time");
    if (filters.slots.size && !layerLights) { ct.hidden = false; $("span", ct).textContent = [...filters.slots].map((s) => SLOT_LABEL[s]).join(", "); } else ct.hidden = true;
  }
  $("#btn-filters").addEventListener("click", () => { writeFilters(filters); openPanel("filters-panel"); });
  $("#btn-layers").addEventListener("click", () => openPanel("layers-panel"));
  $("#layer-lights").addEventListener("change", (e) => { // HU-45
    layerLights = e.target.checked; renderMap();
    announce(layerLights ? `Capa de alumbrado apagado activada: ${visibleReports().length} postes reportados como apagados.` : "Capa de alumbrado apagado desactivada.");
  });
  const legend = $("#legend");
  function setLegend(open) { legend.hidden = !open; $("#btn-legend").setAttribute("aria-expanded", open); }
  $("#btn-legend").addEventListener("click", () => setLegend(legend.hidden));
  $("#legend-close").addEventListener("click", () => { setLegend(false); $("#btn-legend").focus(); });

  /* ---------- Crear reporte en tres pasos (HU-20 a HU-23, HU-25) ---------- */
  let step = 1;
  const createForm = $("#create-form");
  $("#places-list").innerHTML = PLACES.map((p) => `<option value="${esc(p.name)}">`).join("");
  function nearestRef(x, y) {
    let best = null, bd = Infinity;
    PLACES.forEach((p) => { if (p.name === "Jesús María") return; const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } });
    return best ? `Cerca de ${best.name} (a ${Math.round(bd)} m)` : "Punto seleccionado en el mapa";
  }
  let addressAuto = true;
  function setPick(p, fromMap) {
    pickPos = [Math.min(Math.max(p[0], 0), MAP_W), Math.min(Math.max(p[1], 0), MAP_H)];
    if (fromMap && (addressAuto || !$("#create-address").value.trim())) { $("#create-address").value = nearestRef(pickPos[0], pickPos[1]); addressAuto = true; }
    $("#loc-status").textContent = "Marcador ubicado. Puedes ajustarlo haciendo clic en otro punto del mapa.";
    renderMap();
  }
  async function useMyLocation() {
    $("#loc-status").textContent = "Obteniendo tu ubicación...";
    const res = await locate();
    if (res.ok) {
      userPos = res.pos; setPick(res.pos, true); setView(res.pos[0], res.pos[1], Math.max(view.scale, 1.2));
      $("#loc-status").textContent = res.inside ? "Usamos tu ubicación actual. Ajusta el marcador si es necesario." : "Estás fuera de la zona piloto: usamos un punto de referencia. Ajusta el marcador o busca la dirección.";
    } else {
      $("#loc-status").textContent = "No pudimos obtener tu ubicación. Escribe la dirección o selecciona el punto en el mapa.";
      $("#create-address").focus();
    }
  }
  $("#use-location").addEventListener("click", useMyLocation);
  $("#create-address").addEventListener("input", (e) => {
    addressAuto = false;
    const p = PLACES.find((pl) => norm(pl.name) === norm(e.target.value));
    if (p) { setPick([p.x, p.y]); setView(p.x, p.y, Math.max(view.scale, 1.2)); }
  });
  function openCreate() {
    if (!requireAuth("Necesitas una cuenta para publicar reportes. Así cuidamos la calidad de la información y evitamos reportes duplicados.", openCreate)) return;
    createForm.reset(); step = 1; addressAuto = true;
    $$(".field-error", createForm).forEach((x) => x.hidden = true);
    $$("[aria-invalid]", createForm).forEach((x) => x.removeAttribute("aria-invalid"));
    $("#ccat-fieldset").hidden = true; $("#when-block").hidden = true; $("#when-fields").hidden = true; $("#desc-warn").hidden = true; $("#desc-count").textContent = "0/280";
    pickMode = true; canvas.classList.add("picking");
    pickPos = [view.cx, view.cy];
    $("#create-address").value = nearestRef(pickPos[0], pickPos[1]);
    $("#loc-status").textContent = "";
    showStep(1); openPanel("create-panel");
    useMyLocation(); // HU-23: se propone la ubicación actual
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-action=create-report]")) { closeMobileNav(); openCreate(); } });

  function showStep(n) {
    step = n;
    $$(".cstep", createForm).forEach((s) => s.hidden = +s.dataset.step !== n);
    $$("#stepper li").forEach((li) => {
      const s = +li.dataset.step;
      li.classList.toggle("done", s < n); li.classList.toggle("current", s === n);
      if (s === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
      $(".dot", li).innerHTML = s < n ? "✓" : s;
    });
    $("#step-status").textContent = `Paso ${n} de 3: ${["Ubicación", "Categoría", "Confirmación"][n - 1]}`;
    $("#create-back").style.visibility = n === 1 ? "hidden" : "visible";
    $("#create-next").innerHTML = n === 3 ? `${icon("send")} Publicar reporte` : `Continuar ${icon("arrow-right")}`;
    if (n === 3) buildSummary();
    const first = $(`.cstep[data-step="${n}"] h4, .cstep[data-step="${n}"] legend, .cstep[data-step="${n}"] label`, createForm);
    if (first) { first.setAttribute("tabindex", "-1"); setTimeout(() => first.focus({ preventScroll: true }), 20); }
  }
  createForm.addEventListener("change", (e) => {
    if (e.target.name === "ctype") {
      const t = e.target.value;
      $("#ccat-group").innerHTML = Object.entries(CATEGORIES).filter(([, c]) => c.type === t)
        .map(([k, c]) => `<label class="chip-check"><input type="radio" name="ccat" value="${k}"><span>${icon(c.icon)}${esc(c.label)}</span></label>`).join("");
      $("#ccat-fieldset").hidden = false;
      $("#when-block").hidden = t !== "incidente";
      $("#ctype-err").hidden = true;
    }
    if (e.target.name === "ccat") $("#ctype-err").hidden = true;
    if (e.target.id === "occurred-before") {
      $("#when-fields").hidden = !e.target.checked;
      if (e.target.checked) { const d = new Date(); $("#occ-date").value = d.toISOString().slice(0, 10); $("#occ-time").value = d.toTimeString().slice(0, 5); }
    }
  });
  const descEl = $("#create-desc");
  descEl.addEventListener("input", () => { // HU-25
    $("#desc-count").textContent = `${descEl.value.length}/280`;
    const hit = JUDGMENT_PATTERNS.find((re) => re.test(descEl.value));
    const w = $("#desc-warn");
    if (hit) { w.hidden = false; w.textContent = "Tu descripción incluye una expresión general sobre una zona o sobre personas. Te sugerimos reformularla describiendo solo lo que observaste, por ejemplo qué ocurrió, dónde y a qué hora."; }
    else w.hidden = true;
  });
  function occurredIso() {
    if ($("#occurred-before").checked && $("#occ-date").value && $("#occ-time").value) return new Date(`${$("#occ-date").value}T${$("#occ-time").value}`).toISOString();
    return new Date().toISOString();
  }
  function validateStep(n) {
    if (n === 1) {
      const addr = $("#create-address");
      if (!pickPos) { showError("create-address-err", "Selecciona la ubicación en el mapa o usa tu ubicación actual."); return false; }
      if (!addr.value.trim()) { showError("create-address-err", "Escribe una dirección o referencia para ubicar el reporte."); addr.setAttribute("aria-invalid", "true"); addr.focus(); return false; }
      addr.removeAttribute("aria-invalid"); $("#create-address-err").hidden = true; return true;
    }
    if (n === 2) {
      if (!$("input[name=ctype]:checked", createForm)) { showError("ctype-err", "Elige si se trata de un incidente de seguridad o de un peligro físico."); return false; }
      if (!$("input[name=ccat]:checked", createForm)) { showError("ctype-err", "Selecciona una categoría para continuar."); return false; }
      $("#ctype-err").hidden = true;
      if ($("#occurred-before").checked) {
        if (!$("#occ-date").value || !$("#occ-time").value) { showError("when-err", "Indica la fecha y la hora en que ocurrió."); return false; }
        if (new Date(occurredIso()).getTime() > now() + 60000) { showError("when-err", "La fecha y hora no pueden ser posteriores al momento actual."); return false; }
        if (now() - new Date(occurredIso()).getTime() > 30 * DAY) { showError("when-err", "Solo se pueden reportar hechos de los últimos 30 días."); return false; }
      }
      $("#when-err").hidden = true; return true;
    }
    return true;
  }
  function buildSummary() {
    const cat = CATEGORIES[$("input[name=ccat]:checked", createForm).value];
    $("#create-summary").innerHTML = `<div><span>Tipo</span><strong>${esc(TYPE_LABEL[cat.type])}</strong></div>
      <div><span>Categoría</span><strong>${esc(cat.label)}</strong></div>
      <div><span>Ubicación</span><strong>${esc($("#create-address").value)}</strong></div>
      <div><span>Fecha y hora</span><strong>${fmtDateTime(occurredIso())}</strong></div>
      ${cat.type === "peligro" ? `<div><span>Estado al publicar</span><strong>Activo</strong></div>` : ""}`;
  }
  $("#create-next").addEventListener("click", () => {
    if (!validateStep(step)) return;
    if (step < 3) { showStep(step + 1); return; }
    // Publicar
    const catKey = $("input[name=ccat]:checked", createForm).value;
    const type = CATEGORIES[catKey].type;
    const r = { id: "R-" + Math.floor(200 + Math.random() * 9000), category: catKey, x: pickPos[0], y: pickPos[1], address: $("#create-address").value.trim(),
      occurredAt: occurredIso(), createdAt: new Date().toISOString(), description: descEl.value.trim().slice(0, 280),
      seen: [], flags: [], author: session.id };
    if (type === "peligro") Object.assign(r, { status: "activo", confirmations: [], solvedVotes: [] });
    db.reports.push(r); saveDb();
    closePanel("create-panel", true);
    // Mostrar el nuevo reporte aunque los filtros lo excluyan
    if (!passesFilters(r)) { filters = DEFAULT_FILTERS(); writeFilters(filters); layerLights = false; $("#layer-lights").checked = false; }
    setView(r.x, r.y); openDetail(r.id);
    toast("Reporte publicado. Gracias por informar a tu comunidad.");
  });
  $("#create-back").addEventListener("click", () => { if (step > 1) showStep(step - 1); });

  /* ---------- Mis recorridos y tramo a pie (HU-11, HU-43, HU-44) ---------- */
  const findPlace = (name) => PLACES.find((p) => norm(p.name) === norm(name));
  function routePath(o, d) { return [[o.x, o.y], [d.x, o.y], [d.x, d.y]]; } // trazado aproximado por las calles
  function distToSeg(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    let t = l ? ((px - a[0]) * dx + (py - a[1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
  }
  const distToPath = (r, path) => Math.min(...path.slice(1).map((p, i) => distToSeg(r.x, r.y, path[i], p)));
  function reportsNearPath(path, maxD = 50) {
    return db.reports.filter((r) => !isHidden(r) && distToPath(r, path) <= maxD && statusOf(r) !== "solucionado" && (typeOf(r) === "peligro" || now() - new Date(r.createdAt).getTime() <= 7 * DAY))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  let routeView = { mode: "list", id: null };
  const placeOptions = () => PLACES.map((p) => `<option value="${esc(p.name)}">`).join("");

  function renderRoutes() {
    const body = $("#routes-body");
    if (routeView.mode === "summary") return renderRouteSummary(body);
    if (routeView.mode === "form") return renderRouteForm(body);
    const routes = session ? session.routes || [] : [];
    body.innerHTML = `
      <section aria-labelledby="walk-title" class="walk-box">
        <h4 id="walk-title">${icon("footprints")} Consultar un tramo a pie</h4>
        <p class="hint">Traza el tramo que caminarás y revisa los reportes a menos de 50 m.</p>
        <form id="walk-form" novalidate>
          <label class="field-label" for="walk-o">Origen</label><input id="walk-o" class="field" list="route-places" placeholder="Ej.: Paradero Av. Brasil / Av. Cuba" autocomplete="off">
          <label class="field-label" for="walk-d">Destino</label><input id="walk-d" class="field" list="route-places" placeholder="Ej.: Hospital Rebagliati" autocomplete="off">
          <p class="field-error" id="walk-err" hidden></p>
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:1rem">${icon("route")} Ver reportes del tramo</button>
        </form>
      </section>
      <datalist id="route-places">${placeOptions()}</datalist>
      <h4 style="margin-top:1.5rem">Recorridos guardados ${session ? `<span class="hint">(${routes.length} de 5)</span>` : ""}</h4>
      ${!session ? `<p class="hint">Inicia sesión para guardar tus recorridos habituales y revisarlos rápidamente antes de salir.</p><button type="button" class="btn btn-secondary btn-block" data-open="login">Iniciar sesión</button>` :
        `<div class="report-list">${routes.length ? routes.map((rt) => `<article class="route-card"><h4>${esc(rt.name)}</h4><p class="hint">${esc(rt.origin)} → ${esc(rt.dest)}</p>
          <div class="row"><button type="button" class="btn btn-primary" data-route-view="${rt.id}">Ver resumen</button>
          <button type="button" class="btn btn-secondary" data-route-edit="${rt.id}">${icon("pencil")} Editar</button>
          <button type="button" class="btn btn-danger" data-route-del="${rt.id}" aria-label="Eliminar el recorrido ${esc(rt.name)}">${icon("trash-2")} Eliminar</button></div></article>`).join("")
          : `<p class="empty-state"><strong>Aún no tienes recorridos guardados.</strong>Guarda por ejemplo el trayecto de tu casa al trabajo.</p>`}</div>
        <button type="button" class="btn btn-secondary btn-block" id="route-new" style="margin-top:1rem" ${routes.length >= 5 ? 'aria-disabled="true"' : ""}>${icon("plus")} Nuevo recorrido</button>
        ${routes.length >= 5 ? `<p class="hint">Alcanzaste el máximo de 5 recorridos. Elimina uno para agregar otro.</p>` : ""}`}`;
  }
  function renderRouteForm(body) {
    const rt = routeView.id ? session.routes.find((x) => x.id === routeView.id) : null;
    body.innerHTML = `<button type="button" class="link" id="route-back">${icon("arrow-left")} Mis recorridos</button>
      <h4 style="margin-top:1rem">${rt ? "Editar recorrido" : "Nuevo recorrido"}</h4>
      <form id="route-form" novalidate>
        <label class="field-label" for="rt-name">Nombre del recorrido</label><input id="rt-name" class="field" maxlength="40" placeholder="Ej.: Casa - Trabajo" value="${rt ? esc(rt.name) : ""}">
        <label class="field-label" for="rt-o">Origen</label><input id="rt-o" class="field" list="route-places" autocomplete="off" value="${rt ? esc(rt.origin) : ""}">
        <label class="field-label" for="rt-d">Destino</label><input id="rt-d" class="field" list="route-places" autocomplete="off" value="${rt ? esc(rt.dest) : ""}">
        <datalist id="route-places">${placeOptions()}</datalist>
        <p class="field-error" id="rt-err" hidden></p>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top:1rem">Guardar recorrido</button>
      </form>`;
    $("#rt-name").focus();
  }
  function showWalk(o, d, title, savedRoute) {
    const path = routePath(o, d); routeLine = path; routeLine.stops = [o, d].filter((p) => p.stop);
    const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
    const { W, H } = canvasSize();
    const span = Math.max((Math.max(...xs) - Math.min(...xs)) / (W * .55), (Math.max(...ys) - Math.min(...ys)) / (H * .7), 1 / 2.5);
    setView((Math.max(...xs) + Math.min(...xs)) / 2 - (W > 720 ? 200 / (1 / span) : 0), (Math.max(...ys) + Math.min(...ys)) / 2, 1 / span);
    routeView = { mode: "summary", id: savedRoute ? savedRoute.id : null, o, d, title };
    renderRoutes();
  }
  function renderRouteSummary(body) {
    const { o, d, title } = routeView;
    const path = routePath(o, d);
    const list = reportsNearPath(path);
    const inc = list.filter((r) => typeOf(r) === "incidente").length, act = list.filter((r) => statusOf(r) === "activo").length, pc = list.filter((r) => statusOf(r) === "por_confirmar").length;
    body.innerHTML = `<button type="button" class="link" id="route-back">${icon("arrow-left")} Mis recorridos</button>
      <h4 style="margin-top:1rem;font-size:1.5rem" id="route-sum-title" tabindex="-1">${esc(title)}</h4>
      <p class="hint">${esc(o.name)} → ${esc(d.name)} · Actualizado ${timeAgo(new Date().toISOString())}</p>
      <div class="stat-row" aria-label="Resumen de reportes del recorrido">
        <div class="stat s-inc"><b>${inc}</b><span>${inc === 1 ? "incidente reciente" : "incidentes recientes"}</span></div>
        <div class="stat"><b>${act}</b><span>${act === 1 ? "peligro activo" : "peligros activos"}</span></div>
        <div class="stat"><b>${pc}</b><span>por confirmar</span></div>
      </div>
      <p><strong>${list.length} ${list.length === 1 ? "reporte" : "reportes"} a menos de 50 m del tramo</strong> <span class="hint">(del más reciente al más antiguo)</span></p>
      <ul class="report-list">${list.length ? list.map((r) => reportItem(r, `<span class="dist">${Math.round(distToPath(r, path))} m</span>`)).join("") :
        `<li class="empty-state"><strong>No hay reportes recientes en este recorrido.</strong>Esto no garantiza que el recorrido sea seguro. Mantente atento a tu entorno.</li>`}</ul>
      <p class="notice" style="margin-top:1rem">${icon("info")} El trazado es aproximado. AlertaBarrio no califica ningún recorrido como "seguro".</p>
      ${!routeView.id && session && (session.routes || []).length < 5 ? `<button type="button" class="btn btn-secondary btn-block" id="route-save-walk">${icon("plus")} Guardar como recorrido habitual</button>` : ""}`;
    $("#route-sum-title").focus({ preventScroll: true });
  }
  $("#routes-body").addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "walk-form") {
      const o = findPlace($("#walk-o").value), d = findPlace($("#walk-d").value);
      if (!o || !d) { showError("walk-err", "Elige el origen y el destino de la lista de lugares sugeridos."); return; }
      if (o === d) { showError("walk-err", "El origen y el destino deben ser distintos."); return; }
      showWalk(o, d, "Tramo a pie");
    }
    if (e.target.id === "route-form") {
      const name = $("#rt-name").value.trim(), o = findPlace($("#rt-o").value), d = findPlace($("#rt-d").value);
      if (!name) { showError("rt-err", "Escribe un nombre para el recorrido."); $("#rt-name").focus(); return; }
      if (!o || !d) { showError("rt-err", "Elige el origen y el destino de la lista de lugares sugeridos."); return; }
      if (o === d) { showError("rt-err", "El origen y el destino deben ser distintos."); return; }
      session.routes = session.routes || [];
      if (routeView.id) Object.assign(session.routes.find((x) => x.id === routeView.id), { name, origin: o.name, dest: d.name });
      else { if (session.routes.length >= 5) { showError("rt-err", "Puedes guardar hasta 5 recorridos."); return; } session.routes.push({ id: "rt-" + Date.now(), name, origin: o.name, dest: d.name }); }
      saveDb(); routeView = { mode: "list" }; renderRoutes(); toast("Recorrido guardado.");
    }
  });
  $("#routes-body").addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.id === "route-back") { routeView = { mode: "list" }; routeLine = null; renderMap(); renderRoutes(); return; }
    if (t.id === "route-new") { if (t.getAttribute("aria-disabled") === "true") { toast("Puedes guardar hasta 5 recorridos.", "error"); return; } routeView = { mode: "form", id: null }; renderRoutes(); return; }
    if (t.id === "route-save-walk") { const { o, d } = routeView; routeView = { mode: "form", id: null }; renderRoutes(); $("#rt-o").value = o.name; $("#rt-d").value = d.name; return; }
    if (t.dataset.routeView) { const rt = session.routes.find((x) => x.id === t.dataset.routeView); showWalk(findPlace(rt.origin), findPlace(rt.dest), rt.name, rt); return; }
    if (t.dataset.routeEdit) { routeView = { mode: "form", id: t.dataset.routeEdit }; renderRoutes(); return; }
    if (t.dataset.routeDel) {
      const rt = session.routes.find((x) => x.id === t.dataset.routeDel);
      if (confirmInline(t, rt)) return;
    }
  });
  function confirmInline(btn, rt) { // Confirmación sin cuadros de diálogo del navegador
    if (btn.dataset.confirm !== "1") { btn.dataset.confirm = "1"; btn.innerHTML = `${icon("trash-2")} Confirmar eliminación`; btn.focus(); return true; }
    session.routes = session.routes.filter((x) => x.id !== rt.id); saveDb(); renderRoutes(); toast(`Se eliminó el recorrido "${rt.name}".`); return true;
  }

  /* ---------- Mis reportes (HU-12) y alertas (HU-39) ---------- */
  function renderMyReports() {
    const mine = db.reports.filter((r) => r.author === session.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    $("#myreports-list").innerHTML = mine.length ? mine.map((r) => reportItem(r)).join("") : `<li class="empty-state"><strong>Aún no publicaste reportes.</strong>Cuando publiques uno, podrás ver aquí su estado.</li>`;
  }
  function alertsFor(user) {
    const paths = (user.routes || []).map((rt) => ({ rt, path: routePath(findPlace(rt.origin), findPlace(rt.dest)) }));
    const out = [];
    db.reports.forEach((r) => {
      if (r.author === user.id || isHidden(r) || now() - new Date(r.createdAt).getTime() > 7 * DAY) return;
      const hit = paths.find((p) => distToPath(r, p.path) <= 100);
      if (hit) out.push({ r, rt: hit.rt });
    });
    return out.sort((a, b) => new Date(b.r.createdAt) - new Date(a.r.createdAt));
  }
  function renderAlerts() {
    const list = alertsFor(session);
    $("#alerts-list").innerHTML = list.length ? list.map((a) => reportItem(a.r, `<span class="dist">${esc(a.rt.name)}</span>`)).join("") : `<li class="empty-state"><strong>No tienes alertas nuevas.</strong>Guarda un recorrido para recibir avisos.</li>`;
  }
  $$("[data-panel]").forEach((b) => b.addEventListener("click", () => {
    toggleUserMenu(false); closeMobileNav();
    const p = b.dataset.panel;
    if (p === "mis-recorridos") { routeView = { mode: "list" }; renderRoutes(); openPanel("routes-panel"); }
    if (p === "mis-reportes") { renderMyReports(); openPanel("myreports-panel"); }
    if (p === "alertas") { renderAlerts(); openPanel("alerts-panel"); }
  }));

  /* ---------- Cuenta: modales (HU-07 a HU-10) ---------- */
  const backdrop = $("#modal-backdrop");
  let openModalEl = null, modalReturn = null;
  function openModal(name, reason) {
    if (openModalEl) closeModal(true);
    const m = $("#modal-" + name);
    modalReturn = modalReturn || document.activeElement;
    const reasonEl = $(".auth-reason", m);
    if (reasonEl) { reasonEl.hidden = !reason; reasonEl.textContent = reason || ""; }
    $$(".field-error, .form-success", m).forEach((x) => x.hidden = true);
    $$("[aria-invalid]", m).forEach((x) => x.removeAttribute("aria-invalid"));
    backdrop.hidden = false; m.hidden = false; openModalEl = m;
    document.body.style.overflow = "hidden";
    setTimeout(() => ($("input:not([type=checkbox]):not([type=radio])", m) || $("input", m) || m).focus(), 30);
    closeMobileNav();
  }
  function closeModal(switching) {
    if (!openModalEl) return;
    openModalEl.hidden = true; openModalEl = null;
    if (!switching) {
      backdrop.hidden = true; document.body.style.overflow = "";
      if (modalReturn && document.body.contains(modalReturn)) modalReturn.focus({ preventScroll: true });
      modalReturn = null;
    }
  }
  document.addEventListener("click", (e) => {
    const o = e.target.closest("[data-open]");
    if (o) { e.preventDefault(); const keepReason = openModalEl ? $(".auth-reason", openModalEl)?.textContent : ""; openModal(o.dataset.open, o.dataset.open === "register" ? keepReason : ""); }
    if (e.target.closest("[data-close-modal]") || e.target === backdrop) { pendingAction = null; closeModal(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (openModalEl) { pendingAction = null; closeModal(); return; }
      if (!$("#user-menu-list").hidden) { toggleUserMenu(false); $("#user-menu-btn").focus(); return; }
      if ($("#main-nav").classList.contains("open")) { closeMobileNav(); $("#menu-toggle").focus(); return; }
      const open = $$(".panel").filter((p) => !p.hidden);
      if (open.length) closePanel(open[open.length - 1].id);
    }
    if (e.key === "Tab" && openModalEl) { // Mantener el foco dentro del modal
      const f = $$("button, input, a[href], textarea, select", openModalEl).filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  function showError(id, msg) {
    const el = document.getElementById(id); el.textContent = msg; el.hidden = false;
    const field = document.querySelector(`[aria-describedby~="${id}"]`); if (field) field.setAttribute("aria-invalid", "true");
  }
  function clearErrors(form) { $$(".field-error", form).forEach((x) => x.hidden = true); $$("[aria-invalid]", form).forEach((x) => x.removeAttribute("aria-invalid")); }
  function afterLogin() {
    closeModal(); renderMap();
    const act = pendingAction; pendingAction = null;
    if (act) setTimeout(act, 60);
    else if (selectedId) openDetail(selectedId, true);
  }

  $("#login-form").addEventListener("submit", (e) => { // HU-08
    e.preventDefault(); clearErrors(e.target);
    const email = $("#login-email").value.trim().toLowerCase(), pass = $("#login-pass").value;
    if (!email || !pass) { showError("login-err", "Ingresa tu correo electrónico y tu contraseña."); return; }
    const u = db.users.find((x) => x.email === email && x.pass === hash(pass));
    if (!u) { showError("login-err", "El correo o la contraseña no son correctos. Revisa los datos e inténtalo de nuevo."); $("#login-pass").value = ""; $("#login-pass").focus(); return; }
    startSession(u, $("#login-remember").checked);
    toast(`Hola, ${u.name.split(" ")[0]}. Iniciaste sesión.`);
    afterLogin();
  });
  $("#register-form").addEventListener("submit", (e) => { // HU-07
    e.preventDefault(); clearErrors(e.target);
    const name = $("#reg-name").value.trim(), email = $("#reg-email").value.trim().toLowerCase(), pass = $("#reg-pass").value;
    let ok = true, first = null;
    const fail = (id, msg, field) => { showError(id, msg); ok = false; first = first || field; };
    if (name.length < 2) fail("reg-name-err", "Escribe tu nombre.", $("#reg-name"));
    if (!EMAIL_RE.test(email)) fail("reg-email-err", "Ingresa un correo válido, por ejemplo nombre@correo.com.", $("#reg-email"));
    else if (db.users.some((u) => u.email === email)) fail("reg-email-err", "Este correo ya está registrado. Inicia sesión o recupera tu contraseña.", $("#reg-email"));
    if (pass.length < 8) fail("reg-pass-err", "La contraseña debe tener al menos 8 caracteres.", $("#reg-pass"));
    if (!$("#reg-terms").checked) fail("reg-terms-err", "Debes aceptar los términos de uso para crear tu cuenta.", $("#reg-terms"));
    if (!ok) { first.focus(); return; }
    const u = { id: "u-" + Date.now(), name, email, pass: hash(pass), routes: [] };
    db.users.push(u); saveDb(); startSession(u, true);
    toast(`Cuenta creada. Bienvenido(a), ${name.split(" ")[0]}.`);
    afterLogin();
  });
  $("#recover-form").addEventListener("submit", (e) => { // HU-09
    e.preventDefault(); clearErrors(e.target);
    const email = $("#rec-email").value.trim();
    if (!EMAIL_RE.test(email)) { showError("rec-err", "Ingresa un correo válido, por ejemplo nombre@correo.com."); return; }
    const s = $("#rec-success"); s.hidden = false;
    s.textContent = "Si el correo está registrado, te enviaremos un enlace para restablecer tu contraseña. El enlace será válido durante 24 horas.";
  });

  function renderAuth() {
    $$("[data-guest]").forEach((el) => el.hidden = !!session);
    $$("[data-auth]").forEach((el) => el.hidden = !session);
    if (session) {
      $("#avatar-initials").textContent = session.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
      $("#user-menu-name").textContent = session.name;
      const n = alertsFor(session).length; const ac = $("#alert-count"); ac.hidden = !n; ac.textContent = n;
    }
  }
  function toggleUserMenu(open) {
    const list = $("#user-menu-list"), btn = $("#user-menu-btn");
    const willOpen = open ?? list.hidden;
    list.hidden = !willOpen; btn.setAttribute("aria-expanded", willOpen);
    if (willOpen) renderAuth();
  }
  $("#user-menu-btn").addEventListener("click", () => toggleUserMenu());
  document.addEventListener("click", (e) => { if (!e.target.closest(".user-menu")) toggleUserMenu(false); });
  $("#logout-btn").addEventListener("click", () => { toggleUserMenu(false); endSession(); });

  /* ---------- Contacto (HU-06) ---------- */
  $("#contact-form").addEventListener("submit", (e) => {
    e.preventDefault(); clearErrors(e.target); $("#ct-success").hidden = true;
    const name = $("#ct-name").value.trim(), email = $("#ct-email").value.trim(), msg = $("#ct-msg").value.trim();
    let first = null;
    if (!name) { showError("ct-name-err", "Escribe tu nombre completo."); first = first || $("#ct-name"); }
    if (!email) { showError("ct-email-err", "Escribe tu correo electrónico."); first = first || $("#ct-email"); }
    else if (!EMAIL_RE.test(email)) { showError("ct-email-err", "Ingresa un correo válido, por ejemplo nombre@correo.com."); first = first || $("#ct-email"); }
    if (!msg) { showError("ct-msg-err", "Escribe tu mensaje."); first = first || $("#ct-msg"); }
    if (first) { first.focus(); return; }
    db.messages.push({ name, email, msg, at: new Date().toISOString() }); saveDb();
    e.target.reset();
    const s = $("#ct-success"); s.hidden = false; s.textContent = `Gracias, ${name.split(" ")[0]}. Recibimos tu mensaje y te responderemos a tu correo.`;
  });

  /* ---------- Navegación ---------- */
  const nav = $("#main-nav"), menuBtn = $("#menu-toggle");
  function closeMobileNav() { nav.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); }
  menuBtn.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    nav.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", open);
    $(".sr-only", menuBtn).textContent = open ? "Cerrar menú" : "Abrir menú";
    if (open) $("a", nav).focus();
  });
  $$("a", nav).forEach((a) => a.addEventListener("click", closeMobileNav));
  if ("IntersectionObserver" in window) {
    const links = $$("a[href^='#']", nav);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) links.forEach((l) => l.toggleAttribute("aria-current", l.getAttribute("href") === "#" + en.target.id)); });
    }, { rootMargin: "-45% 0px -50% 0px" });
    links.forEach((l) => { const s = document.querySelector(l.getAttribute("href")); if (s) io.observe(s); });
  }

  /* ---------- Mensajes ---------- */
  const toastArea = $("#toast-area");
  function toast(msg, kind = "ok") {
    const t = document.createElement("div");
    t.className = "toast " + (kind === "ok" ? "" : kind);
    t.innerHTML = `<span class="t-ic">${icon(kind === "error" ? "x" : kind === "info" ? "info" : "check")}</span><span>${esc(msg)}</span>`;
    toastArea.appendChild(t);
    while (toastArea.children.length > 3) toastArea.firstElementChild.remove();
    setTimeout(() => t.remove(), 5200);
  }
  function announce(msg) { toast(msg, "info"); }

  /* ---------- Inicio ---------- */
  loadDb(); loadSession(); buildMapSvg();
  fitScale(); { const { W, H } = canvasSize(); const cover = Math.max(W / MAP_W, H / MAP_H); view.scale = W > 720 ? cover * 1.05 : cover * 0.6; } clampView(); renderMap(); renderAuth();
  if (window.matchMedia("(max-width: 720px)").matches) setLegend(false);
  // Expuesto para las pruebas de aceptación automatizadas
  window.AlertaBarrio = { db: () => db, session: () => session, reset: () => { storage.del("localStorage", STORE_KEY); location.reload(); }, statusOf, slotOf, view, minScale: () => minScale, setView, openDetail };
})();
