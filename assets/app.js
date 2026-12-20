/* ==========================================================
   PANORAMIC 21:9 — app
   Datos: window.PANORAMIC_DATA (data/photos.js, generado por build_web.py)
   ========================================================== */
(() => {
  "use strict";

  const DATA = window.PANORAMIC_DATA || { fotos: [] };
  const PHOTOS = DATA.fotos;
  const HD_BASE = DATA.hdBase || "hd/";
  // Verticales 9:21: categoría especial, fuera de portada, galería, recorridos y mapa
  const VERTS = DATA.verticales || [];
  const byId = new Map([...PHOTOS, ...VERTS].map((p) => [p.id, p]));
  const isVert = (p) => !!p && p.h > p.w;
  // Ancho real de la WebP "md" (1920 px en el lado largo)
  const mdW = (p) => Math.min(p.w, 1920 * p.w / Math.max(p.w, p.h));
  const cardFor = (id) => document.querySelector(`.card[data-id="${CSS.escape(id)}"], .vcard[data-id="${CSS.escape(id)}"]`);
  const VISITAS_MIN = 25; // por debajo de esto no se muestra el contador
  const fmtN = (n) => n.toLocaleString("es-ES");
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FINE = matchMedia("(pointer: fine)").matches;
  const src = (p, size) => `img/${size}/${p.id}.webp`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const fmtDate = (d) => {
    if (!d) return "";
    const [y, m, day] = d.split("-").map(Number);
    return day ? `${day} de ${MESES[m - 1]} de ${y}` : String(y);
  };

  /* ---------------- Leaflet bajo demanda ---------------- */
  let leafletPromise = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
      css.crossOrigin = "";
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
      js.crossOrigin = "";
      js.onload = () => resolve(window.L);
      js.onerror = reject;
      document.head.appendChild(js);
    });
    return leafletPromise;
  }
  // Teselas de Esri: no necesitan clave y funcionan también abriendo la web en local (file://)
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const TILES = ESRI + "Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
  const TILES_LABELS = ESRI + "Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
  const TILES_SAT = ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const TILES_ATTR = "Teselas &copy; Esri y colaboradores";
  function baseLayers(L) {
    const dark = L.layerGroup([
      L.tileLayer(TILES, { attribution: TILES_ATTR, maxZoom: 16 }),
      L.tileLayer(TILES_LABELS, { maxZoom: 16 }),
    ]);
    const sat = L.tileLayer(TILES_SAT, { attribution: TILES_ATTR + " (Maxar, Earthstar Geographics)", maxZoom: 18 });
    return { "Mapa": dark, "Satélite": sat };
  }

  /* ---------------- Estadísticas (sin cookies) ----------------
     Se configura en assets/config.js. Sin ID no se carga nada. */
  const stats = (() => {
    const cfg = (window.PANORAMIC_CONFIG || {}).analytics || {};
    const online = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname);
    const queue = [];
    let ready = false;
    const send = (fn) => (ready ? fn() : queue.push(fn));
    if (online && cfg.provider === "umami" && cfg.websiteId) {
      const sc = document.createElement("script");
      sc.defer = true;
      sc.src = cfg.src || "https://cloud.umami.is/script.js";
      sc.dataset.websiteId = cfg.websiteId;
      sc.dataset.autoTrack = "false";
      sc.onload = () => { ready = true; queue.splice(0).forEach((f) => f()); };
      document.head.appendChild(sc);
    } else if (online && cfg.provider === "goatcounter" && cfg.code) {
      window.goatcounter = { no_onload: true };
      const sc = document.createElement("script");
      sc.async = true;
      sc.src = "https://gc.zgo.at/count.js";
      sc.dataset.goatcounter = `https://${cfg.code}.goatcounter.com/count`;
      sc.onload = () => { ready = true; queue.splice(0).forEach((f) => f()); };
      document.head.appendChild(sc);
    } else {
      return { page() {}, event() {} };
    }
    const umami = cfg.provider === "umami";
    return {
      page(path, title) {
        send(() => {
          if (umami) window.umami.track((p) => ({ ...p, url: path, title }));
          else window.goatcounter.count({ path, title });
        });
      },
      event(name, data) {
        send(() => {
          if (umami) window.umami.track(name, data || {});
          else window.goatcounter.count({ path: name + (data && data.id ? "/" + data.id : ""), title: name, event: true });
        });
      },
    };
  })();

  /* ---------------- Fotos relacionadas ---------------- */
  function distKm(a, b) {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function related(p, n = 4) {
    const tags = new Set((p.etiquetas || []).map(norm));
    return PHOTOS.filter((q) => q.id !== p.id).map((q) => {
      let sc = 0;
      if (q.region && q.region === p.region) sc += 3;
      if (q.ciudad && q.ciudad === p.ciudad) sc += 2;
      (q.etiquetas || []).forEach((t) => { if (tags.has(norm(t))) sc += 1; });
      if (p.gps && q.gps) { const d = distKm(p.gps, q.gps); if (d < 15) sc += 3; else if (d < 80) sc += 1.5; }
      return { q, sc: sc + Math.random() * 0.5 };
    }).filter((r) => r.sc >= 1.5).sort((a, b) => b.sc - a.sc).slice(0, n).map((r) => r.q);
  }
  const randomPhoto = (except) => {
    const pool = PHOTOS.filter((p) => !except || p.id !== except);
    return pool[Math.floor(Math.random() * pool.length)];
  };

  /* ---------------- Barra superior ---------------- */
  const topbar = $("#topbar");
  const onScroll = () => topbar.classList.toggle("solid", scrollY > 40);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const navObs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) $$(".mainnav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  ["galeria", "mapa", "sobre"].concat(VERTS.length ? ["verticales"] : []).forEach((id) => navObs.observe(document.getElementById(id)));

  /* ==========================================================
     HERO
     ========================================================== */
  const hero = (() => {
    const wrap = $("#heroSlides"), dotsEl = $("#heroDots"), cap = $("#heroCaption"), heroEl = $("#inicio");
    // Las últimas publicadas, en orden; la más reciente se queda más tiempo
    const picks = PHOTOS.slice(0, 5);
    const dur = (k) => (k === 0 ? 16000 : 8000);
    const eyebrow = $("#heroEyebrow");
    let i = 0, timer = null, visible = true;

    picks.forEach((p, k) => {
      const s = document.createElement("div");
      s.className = "hero-slide";
      s.innerHTML = `<img alt="${esc(p.alt)}" ${k ? 'loading="lazy"' : 'fetchpriority="high"'} src="${src(p, "md")}">`;
      wrap.appendChild(s);
      const d = document.createElement("button");
      d.type = "button";
      d.setAttribute("role", "tab");
      d.setAttribute("aria-label", p.titulo);
      d.style.setProperty("--slide", dur(k) + "ms");
      if (k === 0) d.classList.add("first");
      d.addEventListener("click", () => show(k, true));
      dotsEl.appendChild(d);
    });

    function layout(slide) {
      // La imagen manda: entera, sin recortes ni movimiento (bandas negras si la pantalla no es 21:9)
      slide.querySelector("img").style.cssText = "width:100%;height:100%;object-fit:contain";
    }

    function show(k, user) {
      const slides = $$(".hero-slide", wrap);
      i = (k + picks.length) % picks.length;
      const p = picks[i];
      slides.forEach((s, n) => {
        if (n === i) layout(s);
        s.classList.toggle("on", n === i);
      });
      $$("button", dotsEl).forEach((d, n) => {
        d.classList.remove("on");
        d.setAttribute("aria-selected", n === i);
        if (n === i) { void d.offsetWidth; d.classList.add("on"); }
      });
      cap.innerHTML = `<strong>${esc(p.titulo)}</strong>${esc(p.lugar || "")}<em>Abrir ↗</em>`;
      const pub = p.publicada ? fmtDate(p.publicada) : "";
      eyebrow.innerHTML = (i === 0 ? `<span class="badge-new">Nueva</span> ` : "")
        + `<strong>${esc(p.titulo)}</strong>${pub ? " · publicada el " + pub : ""}`;
      heroEl.classList.toggle("latest", i === 0);
      const next = picks[(i + 1) % picks.length];
      new Image().src = src(next, "md");
      clearTimeout(timer);
      if (!REDUCED && visible) timer = setTimeout(() => show(i + 1), dur(i));
    }

    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) show(i); else clearTimeout(timer);
    }, { threshold: 0.15 }).observe(heroEl);
    
    wrap.addEventListener("click", () => { stats.event("portada_abrir", { id: picks[i].id }); viewer.open(picks[i].id, PHOTOS, null); });
    cap.addEventListener("click", () => { stats.event("portada_abrir", { id: picks[i].id }); viewer.open(picks[i].id, PHOTOS, null); });
    $("#heroStory").addEventListener("click", () => viewer.play(PHOTOS.slice(0, 10), "Lo último", picks[i].id));
    if (picks.length) show(0);
    return { current: () => picks[i] };
  })();

  /* ==========================================================
     GALERÍA
     ========================================================== */
  const gallery = (() => {
    const grid = $("#grid"), chipsEl = $("#chips"), searchEl = $("#search"), emptyEl = $("#empty"), countLabel = $("#countLabel");
    const state = { zona: null, tag: null, q: "", sort: "recientes" };
    let current = PHOTOS.slice();

    const zonas = {};
    PHOTOS.forEach((p) => { if (p.region) zonas[p.region] = (zonas[p.region] || 0) + 1; });
    const zonasOrden = Object.entries(zonas).sort((a, b) => b[1] - a[1]);

    function renderChips() {
      const parts = [`<button type="button" class="chip ${!state.zona ? "on" : ""}" data-zona="">Todas<small>${PHOTOS.length}</small></button>`];
      zonasOrden.forEach(([z, n]) => parts.push(`<button type="button" class="chip ${state.zona === z ? "on" : ""}" data-zona="${esc(z)}">${esc(z)}<small>${n}</small></button>`));
      if (VERTS.length) parts.push(`<button type="button" class="chip chip-vert" data-goto="verticales" title="Abrir el anexo de panorámicas verticales"><i aria-hidden="true"></i>Anexo verticales<small>${VERTS.length}</small></button>`);
      if (state.tag) parts.push(`<button type="button" class="chip tag on" data-tag-clear="1" aria-label="Quitar filtro ${esc(state.tag)}">#${esc(state.tag)} ✕</button>`);
      chipsEl.innerHTML = parts.join("");
    }

    chipsEl.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.goto) {
        stats.event("ir_verticales");
        location.hash = b.dataset.goto;
        return;
      }
      if (b.dataset.tagClear) state.tag = null;
      else state.zona = b.dataset.zona || null;
      if (state.zona) stats.event("filtro_zona", { zona: state.zona });
      apply();
    });
    let qTimer;
    searchEl.addEventListener("input", () => {
      clearTimeout(qTimer);
      qTimer = setTimeout(() => { state.q = searchEl.value.trim(); apply(); }, 140);
      clearTimeout(searchEl._t);
      searchEl._t = setTimeout(() => state.q.length > 2 && stats.event("busqueda", { q: state.q.toLowerCase() }), 1500);
    });
    $$(".seg button").forEach((b) => b.addEventListener("click", () => {
      state.sort = b.dataset.sort;
      $$(".seg button").forEach((x) => x.classList.toggle("on", x === b));
      apply();
    }));
    $("#clearFilters").addEventListener("click", () => { state.zona = state.tag = null; state.q = ""; searchEl.value = ""; apply(); });

    function filtered() {
      const q = norm(state.q);
      let list = PHOTOS.filter((p) => {
        if (state.zona && p.region !== state.zona) return false;
        if (state.tag && !p.etiquetas.some((t) => norm(t) === norm(state.tag))) return false;
        if (q) {
          const hay = norm([p.titulo, p.lugar, p.ciudad, p.region, p.pais, ...(p.etiquetas || [])].join(" "));
          return q.split(/\s+/).every((w) => hay.includes(w));
        }
        return true;
      });
      if (state.sort === "fecha") list = list.slice().sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
      return list;
    }

    const revealObs = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("in"); revealObs.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });

    function render() {
      grid.innerHTML = "";
      const plain = !state.zona && !state.tag && !state.q;
      current.forEach((p, k) => {
        const b = document.createElement("button");
        b.type = "button";
        const latest = p.id === PHOTOS[0].id;
        b.className = "card" + ((plain && state.sort === "recientes" && k % 7 === 0) || (latest && k === 0) ? " wide" : "") + (latest ? " latest" : "");
        b.dataset.id = p.id;
        b.setAttribute("aria-label", `${p.titulo}${p.lugar ? ", " + p.lugar : ""}. Abrir en el visor`);
        b.style.transitionDelay = `${(k % 6) * 60}ms`;
        b.innerHTML = `
          <img src="${src(p, "sm")}" srcset="${src(p, "sm")} 960w, ${src(p, "md")} 1920w"
               sizes="(max-width: 1000px) 100vw, ${b.classList.contains("wide") ? "66vw" : "33vw"}"
               alt="${esc(p.alt)}" loading="${k < 4 ? "eager" : "lazy"}" decoding="async" width="${p.w}" height="${p.h}">
          <span class="ph"></span>
          ${latest ? `<span class="badge-new card-badge">Nueva${p.publicada ? " · " + fmtDate(p.publicada) : ""}</span>` : ""}
          <span class="meta"><strong>${esc(p.titulo)}</strong><span>${esc(p.lugar || p.region || "")}</span></span>`;
        const img = b.querySelector("img");
        if (img.complete) img.classList.add("loaded");
        else img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
        b.addEventListener("click", () => viewer.open(p.id, current, b));
        grid.appendChild(b);
        revealObs.observe(b);
      });
      emptyEl.hidden = current.length > 0;
      const n = current.length;
      const what = state.tag ? `#${state.tag}` : state.zona || (state.q ? `“${state.q}”` : null);
      countLabel.textContent = what ? `${what} · ${n} ${n === 1 ? "foto" : "fotos"}` : `${n} panorámicas`;
    }

    function apply() {
      current = filtered();
      renderChips();
      render();
      map.filter(current);
    }

    function filterTag(tag) {
      state.tag = tag;
      state.zona = null;
      state.q = "";
      searchEl.value = "";
      apply();
      document.getElementById("galeria").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth" });
    }

    return { apply, filterTag, list: () => current, cardFor: (id) => grid.querySelector(`.card[data-id="${CSS.escape(id)}"]`) };
  })();

  /* ==========================================================
     MAPA
     ========================================================== */
  const map = (() => {
    const el = $("#map");
    let m = null, layer = null, pending = PHOTOS;
    const geo = PHOTOS.filter((p) => Array.isArray(p.gps));
    $("#mapNote").textContent = `${geo.length} de ${PHOTOS.length} fotos con ubicación`;

    function draw(list) {
      if (!m) { pending = list; return; }
      const L = window.L;
      if (layer) layer.remove();
      markers.clear();
      layer = L.layerGroup().addTo(m);
      const groups = new Map();
      list.filter((p) => Array.isArray(p.gps)).forEach((p) => {
        const key = p.gps.map((v) => v.toFixed(2)).join(",");
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      });
      const bounds = [];
      groups.forEach((ps) => {
        const p = ps[0];
        bounds.push(p.gps);
        const icon = L.divIcon({
          className: "",
          html: `<div class="pin"><img src="${src(p, "sm")}" alt=""></div>${ps.length > 1 ? `<span class="pin-count">${ps.length}</span>` : ""}`,
          iconSize: [46, 46], iconAnchor: [23, 23], popupAnchor: [0, -24],
        });
        const mk = L.marker(p.gps, { icon, title: ps.length > 1 ? `${p.titulo} y ${ps.length - 1} más` : p.titulo, keyboard: true }).addTo(layer);
        // Al tocar un punto se abre directamente la foto (si hay varias en el mismo sitio, se pasan con las flechas)
        mk.on("click", () => {
          stats.event("mapa_abrir_foto", { id: p.id });
          const others = geoList().filter((q) => !ps.includes(q));
          viewer.open(p.id, [...ps, ...others], null);
        });
        ps.forEach((q) => markers.set(q.id, mk));
      });
      if (bounds.length) m.fitBounds(bounds, { padding: [50, 50], maxZoom: 11 });
    }

    function init() {
      stats.event("mapa_visto");
      return loadLeaflet().then((L) => {
        m = L.map(el, { scrollWheelZoom: false, worldCopyJump: true, attributionControl: true });
        const layers = baseLayers(L);
        layers["Mapa"].addTo(m);
        L.control.layers(layers, null, { position: "topright" }).addTo(m);
        m.on("focus", () => m.scrollWheelZoom.enable());
        m.on("blur", () => m.scrollWheelZoom.disable());
        el.addEventListener("click", (e) => {
          const t = e.target.closest("[data-open]");
          if (t) { stats.event("mapa_abrir_foto", { id: t.dataset.open }); viewer.open(t.dataset.open, geoList(), null); }
        });
        draw(pending);
      }).catch(() => { el.innerHTML = '<p class="muted" style="padding:2rem">No se pudo cargar el mapa.</p>'; });
    }
    const geoList = () => (pending || PHOTOS).filter((p) => Array.isArray(p.gps));
    const markers = new Map();
    function focus(id) {
      const p = byId.get(id);
      if (!p || !p.gps) return;
      document.getElementById("mapa").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth" });
      const go = () => {
        if (!markers.has(id)) { pending = PHOTOS; draw(PHOTOS); }
        m.flyTo(p.gps, 12, { duration: 1.6 });
        const mk = markers.get(id);
        if (mk) m.once("moveend", () => { const el = mk.getElement(); if (el) { el.classList.add("pulse"); setTimeout(() => el.classList.remove("pulse"), 2600); } });
      };
      if (m) go(); else { obs.disconnect(); init().then(go); }
    }
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { obs.disconnect(); init(); } }, { rootMargin: "400px" });
    obs.observe(el);
    return { filter: (list) => { pending = list; draw(list); }, focus };
  })();

  /* ==========================================================
     RECORRIDOS (por zona y por tema)
     ========================================================== */
  (() => {
    const el = $("#routes");
    const has = (p, words) => (p.etiquetas || []).some((t) => words.includes(norm(t)));
    const routes = [{ name: "Lo último", sub: "Las 10 más recientes", list: PHOTOS.slice(0, 10) }];
    const vistas = PHOTOS.filter((p) => p.visitas >= VISITAS_MIN).sort((a, b) => b.visitas - a.visitas);
    if (vistas.length >= 4) routes.push({ name: "Las más vistas", sub: "Lo que más gusta", list: vistas.slice(0, 10) });
    const zonas = {};
    PHOTOS.forEach((p) => { if (p.region) (zonas[p.region] = zonas[p.region] || []).push(p); });
    Object.entries(zonas).filter(([, l]) => l.length >= 3).sort((a, b) => b[1].length - a[1].length)
      .forEach(([z, l]) => routes.push({ name: z, sub: "Recorrido por zona", list: l }));
    [["Costa y playas", ["playa", "olas", "cantabrico", "ria", "riasaltas", "rias altas", "isla"]],
     ["Nieve", ["nieve"]],
     ["Luces del anochecer", ["anochecer", "nocturna", "duskphotography", "fuegos artificiales"]],
     ["Ríos", ["rio", "rioebro", "rioarga", "rioeume", "ebro", "ribera"]]]
      .forEach(([name, words]) => {
        const l = PHOTOS.filter((p) => has(p, words.map(norm)));
        if (l.length >= 3) routes.push({ name, sub: "Recorrido temático", list: l });
      });
    routes.push({ name: "Al azar", sub: "Una selección distinta cada vez", random: true, list: [] });

    el.innerHTML = routes.map((r, k) => {
      const cover = r.random ? randomPhoto() : r.list[0];
      const thumbs = r.random ? "" : r.list.slice(1, 4).map((p) => `<img src="${src(p, "sm")}" alt="" loading="lazy">`).join("");
      return `<article class="route${k === 0 ? " first" : ""}">
        <button type="button" class="route-play" data-k="${k}" aria-label="Reproducir el recorrido ${esc(r.name)}">
          <img class="route-cover" src="${src(cover, k === 0 ? "md" : "sm")}" alt="" loading="lazy">
          <span class="route-shade"></span>
          <span class="route-icon"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="route-meta"><small>${esc(r.sub)}</small><strong>${esc(r.name)}</strong>
            <span>${r.random ? "8 panorámicas" : r.list.length + " panorámicas"}</span></span>
          ${thumbs ? `<span class="route-thumbs">${thumbs}</span>` : ""}
        </button>
      </article>`;
    }).join("");
    el.addEventListener("click", (e) => {
      const b = e.target.closest(".route-play");
      if (!b) return;
      const r = routes[+b.dataset.k];
      const list = r.random ? PHOTOS.slice().sort(() => Math.random() - 0.5).slice(0, 8) : r.list;
      stats.event("recorrido", { nombre: r.name });
      viewer.play(list, r.name);
    });
    // arrastrar con el ratón para desplazar la fila
    let down = null;
    el.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") down = { x: e.clientX, sl: el.scrollLeft, moved: false }; });
    addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 5) down.moved = true;
      el.scrollLeft = down.sl - dx;
    });
    addEventListener("pointerup", () => { if (down && down.moved) el.addEventListener("click", (ev) => ev.stopPropagation(), { capture: true, once: true }); down = null; });
  })();

  /* ==========================================================
     VERTICALES 9:21 (sección especial)
     Tarjetas a la proporción exacta de cada foto: entera, nunca recortada.
     ========================================================== */
  (() => {
    const sec = $("#verticales"), track = $("#vertsTrack");
    if (!sec || !VERTS.length) return;
    // Anexo: no se ve por defecto; solo con #verticales (menú, chip de la galería o pie)
    ["#navVerts", "#footVerts"].forEach((s) => { const el = $(s); if (el) el.hidden = false; });
    let annexOn = false;
    function annex() {
      const h = location.hash;
      const on = h === "#verticales" || (annexOn && /^#foto=/.test(h) && isVert(byId.get(h.slice(6))));
      if (on === annexOn) return;
      annexOn = on;
      sec.hidden = !on;
      document.body.classList.toggle("annex", on);
      if (on) { scrollTo(0, 0); stats.page("/verticales/", "Verticales"); }
      else if (h.length > 1 && !h.startsWith("#foto=")) { const t = document.getElementById(h.slice(1)); if (t) t.scrollIntoView(); }
    }
    addEventListener("hashchange", annex);
    addEventListener("popstate", annex);
    annex();
    track.innerHTML = VERTS.map((p, k) => `
      <button type="button" class="vcard" data-id="${esc(p.id)}" style="aspect-ratio:${p.w} / ${p.h}"
              aria-label="${esc(p.titulo)}${p.lugar ? ", " + esc(p.lugar) : ""}. Abrir en el visor">
        <img src="${src(p, "sm")}" srcset="${src(p, "sm")} ${Math.round(Math.min(p.w, 960 * p.w / p.h))}w, ${src(p, "md")} ${Math.round(mdW(p))}w"
             sizes="320px" alt="${esc(p.alt)}" loading="${k < 3 ? "eager" : "lazy"}" decoding="async" width="${p.w}" height="${p.h}">
        <span class="vcard-meta"><strong>${esc(p.titulo)}</strong><span>${esc(p.lugar || p.region || "")}</span></span>
      </button>`).join("");
    $$("img", track).forEach((img) => {
      if (img.complete) img.classList.add("loaded");
      else img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
    });
    track.addEventListener("click", (e) => {
      const b = e.target.closest(".vcard");
      if (b) viewer.open(b.dataset.id, VERTS, b);
    });
    $("#vertsStory").addEventListener("click", () => viewer.play(VERTS, "Verticales"));
    // arrastrar con el ratón para desplazar la fila
    let down = null;
    track.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") down = { x: e.clientX, sl: track.scrollLeft, moved: false }; });
    addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 5) down.moved = true;
      track.scrollLeft = down.sl - dx;
    });
    addEventListener("pointerup", () => { if (down && down.moved) track.addEventListener("click", (ev) => ev.stopPropagation(), { capture: true, once: true }); down = null; });
  })();

  /* ---------------- Avísame (email + RSS) ---------------- */
  (() => {
    const cfg = (window.PANORAMIC_CONFIG || {}).notify || {};
    const form = $("#notifyForm");
    if (!cfg.formAction && cfg.pageUrl) {
      // Suscripción en la página de follow.it (se abre en otra pestaña)
      form.hidden = true;
      const b = document.createElement("a");
      b.className = "btn btn-primary";
      b.href = cfg.pageUrl;
      b.target = "_blank";
      b.rel = "noopener";
      b.textContent = "Avisarme por email";
      b.addEventListener("click", () => stats.event("suscripcion_email"));
      form.after(b);
      return;
    }
    if (!cfg.formAction) {
      form.hidden = true;
      $("#avisame .muted").textContent = "Suscríbete al feed RSS con tu lector de noticias y te llegará cada nueva panorámica.";
      $(".notify-alt").hidden = true;
      $("#avisame .notify-inner").insertAdjacentHTML("beforeend", '<a class="btn btn-primary" href="feed.xml">Suscribirme por RSS</a>');
      return;
    }
    // El email se envía a follow.it en segundo plano: el visitante no sale de la web
    form.action = cfg.formAction;
    if (cfg.newTab) {
      form.target = "_blank";
      form.addEventListener("submit", () => stats.event("suscripcion_email"));
      return;
    }
    const frame = document.createElement("iframe");
    frame.name = "p219sub";
    frame.title = "Suscripción";
    frame.hidden = true;
    document.body.appendChild(frame);
    form.target = "p219sub";
    form.addEventListener("submit", () => {
      stats.event("suscripcion_email");
      setTimeout(() => {
        form.hidden = true;
        form.insertAdjacentHTML("afterend", '<p class="notify-ok">¡Listo! Te hemos enviado un email: pulsa el enlace para confirmar y recibirás cada nueva panorámica.</p>');
      }, 400);
    });
  })();
  $("#rssLink").addEventListener("click", () => stats.event("rss"));

  /* ---------------- Sorpréndeme ---------------- */
  $("#randomBtn").addEventListener("click", () => {
    const q = randomPhoto();
    stats.event("aleatoria", { id: q.id });
    viewer.open(q.id, PHOTOS, null);
  });

  /* ==========================================================
     VISOR
     ========================================================== */
  const viewer = (() => {
    const V = $("#viewer"), stage = $("#vStage"), img = $("#vImg"), loading = $("#vLoading");
    const panel = $("#vPanel"), panelBody = $("#vPanelBody"), strip = $("#vStrip"), toast = $("#vToast"), hint = $("#vHint");
    const progress = $("#vProgress span");
    let list = PHOTOS, idx = 0, photo = null, isOpen = false, lastFocus = null, fromCard = null;
    let s = 1, x = 0, y = 0;            // transformación actual
    let tourRaf = null, idleTimer = null, miniMap = null, loadToken = 0, hasLg = false, pushed = false;

    const vw = () => stage.clientWidth, vh = () => stage.clientHeight;
    const contain = () => Math.min(vw() / photo.w, vh() / photo.h);
    // Zoom máximo: la foto a todo el alto de la pantalla, nunca más
    // (en las verticales, la foto a todo el ancho)
    const fill = () => Math.max(contain(), isVert(photo) ? vw() / photo.w : vh() / photo.h);
    const maxScale = fill;
    const atBase = () => Math.abs(s - contain()) < 1e-3;

    function clampXY() {
      const sw = photo.w * s, sh = photo.h * s;
      x = sw <= vw() ? (vw() - sw) / 2 : clamp(x, vw() - sw, 0);
      y = sh <= vh() ? (vh() - sh) / 2 : clamp(y, vh() - sh, 0);
    }
    function apply(anim) {
      img.classList.toggle("anim", !!anim);
      img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`;
      stage.style.cursor = atBase() ? (list.length > 1 ? "grab" : "default") : "grab";
      $("#vZoom").classList.toggle("on", !atBase());
      if (!hasLg && s * (window.devicePixelRatio || 1) > mdW(photo) / photo.w * 1.05) upgradeLg();
    }
    function setBase(anim) { s = contain(); clampXY(); apply(anim); }
    function zoomAt(ns, cx, cy, anim) {
      ns = clamp(ns, contain(), maxScale());
      x = cx - (cx - x) * (ns / s);
      y = cy - (cy - y) * (ns / s);
      s = ns;
      clampXY();
      apply(anim);
    }

    function upgradeLg() {
      hasLg = true;
      const token = loadToken, p = photo;
      const im = new Image();
      im.onload = () => { if (token === loadToken && p === photo) img.src = im.src; };
      im.src = src(p, "lg");
    }

    function load(p, initialSrc) {
      const token = ++loadToken;
      hasLg = false;
      img.style.width = p.w + "px";
      img.style.height = p.h + "px";
      img.alt = p.alt;
      if (initialSrc) img.src = initialSrc;
      loading.classList.add("on");
      const im = new Image();
      im.onload = () => {
        if (token !== loadToken) return;
        img.src = im.src;
        loading.classList.remove("on");
        if (window.devicePixelRatio * Math.min(vw(), vh() * p.w / p.h) > mdW(p) * 1.25) upgradeLg();
      };
      im.src = src(p, "md");
      [list[idx + 1], list[idx - 1]].forEach((q) => { if (q) new Image().src = src(q, "md"); });
    }

    function updateChrome() {
      $("#vTitle").textContent = photo.titulo;
      $("#vPlace").textContent = [photo.lugar, photo.fecha ? photo.fecha.slice(0, 4) : null].filter(Boolean).join(" · ");
      $("#vCount").textContent = `${String(idx + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`;
      $("#vPrev").hidden = $("#vNext").hidden = list.length < 2;
      $$("button", strip).forEach((b, k) => b.classList.toggle("on", k === idx));
      const on = strip.children[idx];
      if (on) strip.scrollTo({ left: on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2, behavior: REDUCED ? "auto" : "smooth" });
      document.title = `${photo.titulo} · Panoramic 21:9`;
      if (!panel.hidden) renderPanel();
    }

    function buildStrip() {
      V.classList.toggle("vlist", list.length > 0 && list.every(isVert));
      strip.innerHTML = list.map((p, k) =>
        `<button type="button" data-k="${k}" aria-label="${esc(p.titulo)}"><img src="${src(p, "sm")}" alt="" loading="lazy"></button>`).join("");
    }
    strip.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) { interrupt(); go(+b.dataset.k); }
    });

    function setHash(push) {
      const h = `#foto=${photo.id}`;
      if (location.hash === h) return;
      if (push) { history.pushState({ foto: photo.id }, "", h); pushed = true; }
      else history.replaceState({ foto: photo.id }, "", h);
    }

    /* ---- abrir / cerrar ---- */
    function open(id, fromList, card) {
      const p = byId.get(id);
      if (!p) return;
      list = fromList && fromList.some((q) => q.id === id) ? fromList : isVert(p) ? VERTS : PHOTOS;
      idx = list.findIndex((q) => q.id === id);
      photo = p;
      fromCard = card || cardFor(id);
      const wasOpen = isOpen;
      isOpen = true;
      lastFocus = document.activeElement;
      V.hidden = false;
      document.body.classList.add("viewer-open");
      buildStrip();
      interrupt();

      const cardImg = card && card.querySelector("img");
      load(p, cardImg ? cardImg.currentSrc || cardImg.src : src(p, "sm"));
      const r = cardImg && cardImg.getBoundingClientRect();
      if (r && r.width && !REDUCED) {
        s = r.width / p.w;
        x = r.left;
        y = r.top + (r.height - p.h * s) / 2;
        apply(false);
        void img.offsetWidth;
        requestAnimationFrame(() => { V.classList.add("open"); setBase(true); });
      } else {
        setBase(false);
        img.classList.add("fade");
        requestAnimationFrame(() => { V.classList.add("open"); img.classList.add("anim"); img.classList.remove("fade"); });
      }
      updateChrome();
      setHash(!wasOpen);
      track();
      $("#vClose").focus({ preventScroll: true });
      wake();
      if (!wasOpen) maybeHint();
    }

    function track() { stats.page(`/foto/${photo.id}/`, photo.titulo); }

    function close(fromHistory) {
      if (!isOpen) return;
      isOpen = false;
      interrupt();
      hidePanel();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      const card = cardFor(photo.id);
      const r = card && card.getBoundingClientRect();
      const visible = r && r.bottom > 0 && r.top < innerHeight;
      V.classList.remove("open");
      if (visible && !REDUCED) {
        const ns = r.width / photo.w;
        x = r.left; y = r.top + (r.height - photo.h * ns) / 2; s = ns;
        img.classList.add("anim");
        img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`;
      } else {
        img.classList.add("anim", "fade");
      }
      setTimeout(() => {
        V.hidden = true;
        img.classList.remove("fade", "anim");
        img.removeAttribute("src");
        document.body.classList.remove("viewer-open");
      }, REDUCED ? 0 : 480);
      document.title = "Panoramic 21:9 · Fotografía panorámica de José Luis Díaz Carrero";
      if (!fromHistory) {
        if (pushed) history.back();
        else history.replaceState(null, "", location.pathname + location.search);
      }
      pushed = false;
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    function go(k, dir) {
      if (!list.length) return;
      k = (k + list.length) % list.length;
      if (k === idx) return;
      dir = dir || (k > idx ? 1 : -1);
      stopTour();
      clearTimeout(storyTimer);
      idx = k;
      photo = list[idx];
      const shift = Math.min(80, vw() * 0.06) * dir;
      img.classList.add("anim", "fade");
      img.style.transform = `translate3d(${x - shift}px, ${y}px, 0) scale(${s})`;
      const token = loadToken + 1;
      setTimeout(() => {
        if (token !== loadToken + 1) return;
        img.classList.remove("anim");
        load(photo, src(photo, "sm"));
        s = contain(); clampXY();
        x += shift;
        apply(false);
        void img.offsetWidth;
        img.classList.add("anim");
        img.classList.remove("fade");
        x -= shift;
        apply(true);
        updateChrome();
        setHash(false);
        track();
        if (story) { setSeg(0); clearTimeout(storyTimer); storyTimer = setTimeout(startTour, 650); }
      }, REDUCED ? 0 : 220);
    }

    /* ---- recorrido automático ---- */
    let story = false, storyTimer = null, storyName = "";
    const segs = $("#vSegs");
    // Historia: cada foto se ve entera y quieta unos segundos; luego pasa a la siguiente
    function startTour() {
      stopTour();
      if (!story) return;
      setBase(true);
      V.classList.add("idle");
      const dur = 6500;
      let t0 = null;
      const step = (t) => {
        if (t0 === null) t0 = t;
        const k = clamp((t - t0) / dur, 0, 1);
        progress.style.width = k * 100 + "%";
        setSeg(k);
        if (k < 1) tourRaf = requestAnimationFrame(step);
        else { tourRaf = null; progress.style.width = "0"; storyTimer = setTimeout(storyNext, 400); }
      };
      tourRaf = requestAnimationFrame(step);
    }
    function stopTour() {
      if (tourRaf) cancelAnimationFrame(tourRaf);
      tourRaf = null;
      $("#vTour").classList.remove("on");
      progress.style.width = "0";
    }
    /* ---- modo historia: recorre cada foto y pasa sola a la siguiente ---- */
    function renderSegs() {
      if (!story || list.length > 24) { segs.innerHTML = ""; return; }
      segs.innerHTML = list.map(() => "<span><i></i></span>").join("");
      setSeg(0);
    }
    function setSeg(k) {
      if (!story || !segs.children.length) return;
      [...segs.children].forEach((el, n) => { el.firstChild.style.width = n < idx ? "100%" : n === idx ? k * 100 + "%" : "0"; });
    }
    function storyNext() {
      if (!story) return;
      if (idx >= list.length - 1) { pauseStory(); say("Fin del recorrido"); V.classList.remove("idle"); return; }
      go(idx + 1, 1);
    }
    function playStory(name) {
      story = true;
      storyName = name || storyName || "";
      V.classList.add("story");
      $("#vPlay").classList.add("on");
      $("#vPlay").setAttribute("aria-label", "Pausar la historia (P)");
      renderSegs();
      clearTimeout(storyTimer);
      storyTimer = setTimeout(startTour, 500);
    }
    function pauseStory() {
      if (!story) return;
      story = false;
      clearTimeout(storyTimer);
      V.classList.remove("story");
      $("#vPlay").classList.remove("on");
      $("#vPlay").setAttribute("aria-label", "Reproducir como historia (P)");
    }
    function interrupt() { stopTour(); pauseStory(); }
    function play(fromList, name, startId) {
      const l = fromList && fromList.length ? fromList : PHOTOS;
      try { sessionStorage.setItem("p219hint", "1"); } catch (_) {}
      open(startId || l[0].id, l, null);
      stats.event("historia", { recorrido: name || "", fotos: l.length });
      playStory(name);
    }

    /* ---- gestos ---- */
    const pts = new Map();
    let drag = null, pinch = null, lastTap = 0, swipeDx = 0;

    stage.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      interrupt();
      wake();
      if (pts.size === 1) {
        drag = { sx: e.clientX, sy: e.clientY, x0: x, y0: y, t: performance.now(), base: atBase() };
        swipeDx = 0;
        stage.classList.add("dragging");
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s0: s };
        drag = null;
      }
    });
    stage.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) { if (FINE) wake(); return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = stage.getBoundingClientRect();
        noteZoom();
        zoomAt(pinch.s0 * d / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, false);
      } else if (drag) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (drag.base && photo.w * s <= vw() + 1) {
          swipeDx = dx;
          x = (vw() - photo.w * s) / 2 + dx * 0.9;
          img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`;
          img.classList.remove("anim");
        } else {
          x = drag.x0 + dx; y = drag.y0 + dy;
          clampXY(); apply(false);
        }
      }
    });
    const endPointer = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      stage.classList.remove("dragging");
      if (pts.size < 2) pinch = null;
      if (!drag) return;
      const dt = performance.now() - drag.t;
      const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
      if (swipeDx) {
        if (Math.abs(swipeDx) > Math.min(90, vw() * 0.18) || (Math.abs(swipeDx) > 30 && dt < 250)) go(idx + (swipeDx < 0 ? 1 : -1), swipeDx < 0 ? 1 : -1);
        else setBase(true);
        swipeDx = 0;
      } else if (moved < 8 && dt < 300) {
        const now = performance.now();
        const r = stage.getBoundingClientRect();
        if (now - lastTap < 320) { toggleZoom(e.clientX - r.left, e.clientY - r.top); lastTap = 0; }
        else lastTap = now;
      }
      drag = null;
    };
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      interrupt();
      noteZoom();
      const r = stage.getBoundingClientRect();
      if (atBase() && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && Math.abs(e.deltaX) > 30) return;
      zoomAt(s * Math.exp(-e.deltaY * 0.0018), e.clientX - r.left, e.clientY - r.top, false);
    }, { passive: false });

    let zoomed = null;
    function noteZoom() { if (zoomed !== photo.id) { zoomed = photo.id; stats.event("zoom", { id: photo.id }); } }
    function toggleZoom(cx, cy) {
      interrupt();
      noteZoom();
      if (atBase()) zoomAt(fill(), cx ?? vw() / 2, cy ?? vh() / 2, true);
      else setBase(true);
    }

    /* ---- panel de información ---- */
    function renderPanel() {
      const p = photo, e = p.exif || {};
      const ex = [["Cámara", e.camara, "full"], ["Objetivo", e.objetivo, "full"], ["Focal", e.focal], ["Apertura", e.apertura], ["Exposición", e.exposicion], ["ISO", e.iso]]
        .filter((r) => r[1]).map(([k, v, c]) => `<div class="${c || ""}"><small>${k}</small><span>${esc(v)}</span></div>`).join("");
      const gps = Array.isArray(p.gps);
      panelBody.innerHTML = `
        <h3>${esc(p.titulo)}</h3>
        <p class="where">${esc([p.lugar, p.pais && !String(p.lugar || "").includes(p.pais) ? p.pais : null].filter(Boolean).join(" · "))}${p.fecha ? `<br>Tomada el ${fmtDate(p.fecha)}` : ""}${p.publicada ? `<br>Publicada el ${fmtDate(p.publicada)}` : ""}${p.visitas >= VISITAS_MIN ? `<br><span class="views">${fmtN(p.visitas)} visitas</span>` : ""}</p>
        ${p.descripcion ? `<p class="desc">${esc(p.descripcion)}</p>` : ""}
        ${ex ? `<h4>Ficha técnica</h4><div class="exif">${ex}</div>` : ""}
        ${p.etiquetas && p.etiquetas.length ? `<h4>Etiquetas</h4><div class="tags">${p.etiquetas.map((t) => `<button type="button" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>` : ""}
        ${gps ? `<h4>Ubicación</h4><div class="mini-map" id="miniMap"></div>` : ""}
        ${(() => { const rel = related(p); return rel.length ? `<h4>Cerca de aquí</h4><div class="rel">${rel.map((q) =>
          `<button type="button" data-rel="${q.id}"><img src="${src(q, "sm")}" alt="" loading="lazy"><span>${esc(q.titulo)}</span></button>`).join("")}</div>` : ""; })()}
        <div class="links">
          ${gps ? `<a href="#mapa" data-onmap="${p.id}">Ver en el mapa de la web</a>` : ""}
          ${gps ? `<a href="https://www.google.com/maps/search/?api=1&query=${p.gps[0]},${p.gps[1]}" target="_blank" rel="noopener">Abrir en Google Maps ↗</a>` : ""}
          <a href="${esc(HD_BASE + p.file)}" target="_blank" rel="noopener">Ver original en alta resolución ↗</a>
          <a href="foto/${p.id}/">Enlace permanente de esta foto</a>
        </div>`;
      if (miniMap) { miniMap.remove(); miniMap = null; }
      if (gps) loadLeaflet().then((L) => {
        const el = $("#miniMap");
        if (!el || photo !== p) return;
        miniMap = L.map(el, { zoomControl: false, attributionControl: false, dragging: true, scrollWheelZoom: false }).setView(p.gps, 13);
        baseLayers(L)["Satélite"].addTo(miniMap);
        L.circleMarker(p.gps, { radius: 8, color: "#e8c37a", fillColor: "#e8c37a", fillOpacity: 0.9, weight: 2 }).addTo(miniMap);
      }).catch(() => {});
    }
    panelBody.addEventListener("click", (e) => {
      const r = e.target.closest("[data-rel]");
      if (r) {
        stats.event("cerca_de_aqui", { desde: photo.id, id: r.dataset.rel });
        const k = list.findIndex((q) => q.id === r.dataset.rel);
        if (k >= 0) go(k); else { list = PHOTOS; buildStrip(); go(PHOTOS.findIndex((q) => q.id === r.dataset.rel)); }
        return;
      }
      const m = e.target.closest("[data-onmap]");
      if (m) { e.preventDefault(); const id = m.dataset.onmap; close(); setTimeout(() => map.focus(id), 80); return; }
      const t = e.target.closest("[data-tag]");
      if (t) { close(); setTimeout(() => gallery.filterTag(t.dataset.tag), 50); }
    });
    function showPanel() { panel.hidden = false; renderPanel(); requestAnimationFrame(() => panel.classList.add("on")); $("#vInfo").classList.add("on"); }
    function hidePanel() {
      panel.classList.remove("on");
      $("#vInfo").classList.remove("on");
      setTimeout(() => { if (!panel.classList.contains("on")) panel.hidden = true; }, 450);
    }
    const togglePanel = () => (panel.classList.contains("on") ? hidePanel() : showPanel());

    /* ---- compartir / pantalla completa / avisos ---- */
    function permalink() {
      const base = location.href.split("#")[0].replace(/index\.html$/, "");
      return /^https?:/.test(location.protocol) ? `${base}foto/${photo.id}/` : location.href;
    }
    function say(msg) {
      toast.textContent = msg;
      toast.classList.add("on");
      clearTimeout(say.t);
      say.t = setTimeout(() => toast.classList.remove("on"), 2200);
    }
    async function share() {
      const url = permalink();
      stats.event("compartir", { id: photo.id });
      if (navigator.share) {
        try { await navigator.share({ title: photo.titulo, text: `${photo.titulo} · Panoramic 21:9`, url }); } catch (_) {}
        return;
      }
      try { await navigator.clipboard.writeText(url); say("Enlace copiado"); } catch (_) { say(url); }
    }
    function toggleFull() {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (V.requestFullscreen) V.requestFullscreen().catch(() => {});
    }
    function maybeHint() {
      const portrait = innerHeight > innerWidth;
      if (!portrait || isVert(photo) || sessionStorage.getItem("p219hint")) return;
      sessionStorage.setItem("p219hint", "1");
      hint.innerHTML = `<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 9c0-2 1-4 3-5M21 15c0 2-1 4-3 5"/></svg>Gira el móvil para ver la panorámica más grande`;
      hint.hidden = false;
      setTimeout(() => (hint.hidden = true), 3300);
    }
    function wake() {
      V.classList.remove("idle");
      clearTimeout(idleTimer);
      if (FINE) idleTimer = setTimeout(() => { if (isOpen && !panel.classList.contains("on")) V.classList.add("idle"); }, 2800);
    }

    $("#vClose").addEventListener("click", () => close());
    $("#vPrev").addEventListener("click", () => { interrupt(); go(idx - 1, -1); });
    $("#vNext").addEventListener("click", () => { interrupt(); go(idx + 1, 1); });
    $("#vInfo").addEventListener("click", togglePanel);
    $("#vPanelClose").addEventListener("click", hidePanel);
    $("#vShare").addEventListener("click", share);
    $("#vFull").addEventListener("click", toggleFull);
    $("#vZoom").addEventListener("click", () => toggleZoom());
    $("#vPlay").addEventListener("click", () => (story ? (interrupt(), V.classList.remove("idle")) : (stats.event("historia", { recorrido: "visor", fotos: list.length }), playStory())));
    V.addEventListener("mousemove", () => FINE && wake());

    addEventListener("keydown", (e) => {
      if (!isOpen || e.target.matches("input, textarea")) return;
      const k = e.key;
      if (k === "Escape") { if (panel.classList.contains("on")) hidePanel(); else close(); }
      else if (k === "p" || k === "P") $("#vPlay").click();
      else if (k === "r" || k === "R") { interrupt(); const q = randomPhoto(photo.id); stats.event("aleatoria", { id: q.id }); open(q.id, PHOTOS, null); }
      else if (k === "ArrowRight") { interrupt(); go(idx + 1, 1); }
      else if (k === "ArrowLeft") { interrupt(); go(idx - 1, -1); }
      else if (k === "i" || k === "I") togglePanel();
      else if (k === "f" || k === "F") toggleFull();
      else if (k === "z" || k === "Z") toggleZoom();
      else if (k === " ") { e.preventDefault(); $("#vPlay").click(); }
      else if (k === "+" || k === "=") zoomAt(s * 1.3, vw() / 2, vh() / 2, true);
      else if (k === "-") zoomAt(s / 1.3, vw() / 2, vh() / 2, true);
      else return;
      wake();
    });
    addEventListener("resize", () => {
      if (!isOpen) return;
      const base = atBase();
      if (base) setBase(false); else { s = clamp(s, contain(), maxScale()); clampXY(); apply(false); }
    });

    return { open, close, play, isOpen: () => isOpen };
  })();

  /* ---------------- Rutas (#foto=id) ---------------- */
  function route() {
    const m = location.hash.match(/^#foto=([\w-]+)/);
    if (m && byId.has(m[1])) { if (!viewer.isOpen()) viewer.open(m[1], isVert(byId.get(m[1])) ? VERTS : gallery.list(), null); }
    else if (viewer.isOpen()) viewer.close(true);
  }
  addEventListener("popstate", route);
  addEventListener("hashchange", route);

  /* ---------------- Sobre / pie ---------------- */
  const years = PHOTOS.map((p) => +(p.fecha || "").slice(0, 4)).filter(Boolean);
  const zonasN = new Set(PHOTOS.map((p) => p.region).filter(Boolean)).size;
  const paises = new Set(PHOTOS.map((p) => p.pais).filter(Boolean)).size;
  $("#stats").innerHTML = `
    <div><b>${PHOTOS.length}</b>panorámicas</div>
    <div><b>${zonasN}</b>zonas</div>
    <div><b>${paises || 1}</b>${paises === 1 ? "país" : "países"}</div>
    ${years.length ? `<div><b>${Math.min(...years)}–${Math.max(...years)}</b>años</div>` : ""}`;
  $("#year").textContent = new Date().getFullYear();
  if (DATA.actualizado) {
    const [d, t] = DATA.actualizado.split(" ");
    $("#updated").textContent = `Actualizado el ${fmtDate(d)}`;
  }

  gallery.apply();
  stats.page(location.pathname.replace(/index\.html$/, "") || "/", document.title);
  route();
})();
