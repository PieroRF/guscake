// ==========================================================
// GUS CAKE — Cotizador de banquetería
// El cliente elige productos y cantidades, ve el total estimado en vivo
// y envía la cotización ordenada por WhatsApp junto con los datos del
// evento (fecha, personas, lugar).
//
// Los productos y precios se leen de la pestaña "banqueteria" de la
// planilla de productos (ver LEEME.md en esta carpeta). Si la planilla no
// responde, se usa la lista BANQ_RESPALDO de más abajo.
// ==========================================================

// Enlace CSV de la pestaña "banqueteria" publicada en la web
// (Archivo → Compartir → Publicar en la web → pestaña banqueteria → CSV).
// Mientras quede vacío se usa la lista de respaldo.
const BANQ_SHEET_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTfpLLzVDhyd1qpwdR8iY_Il7QmbC7cegz5YgQltEQCCL5_w2eHrHusu3BxZbSdGjB4k6GR8oPEue-S/pub?gid=967917566&single=true&output=csv";

// Lo que el pastelero edita en Administración → Página web (base de datos
// Supabase). Claves públicas por diseño: solo permiten LEER. Devuelve las
// filas con las mismas columnas que la planilla, o null si esa sección aún no
// existe en el panel o no responde (entonces se usa la planilla).
const PANEL_CONTENIDO = {
  url: "https://qnouwlstcidixjdqzbpk.supabase.co",
  key: "sb_publishable_UTjz04Yr4UYXg9wlzpcQJQ_FiihhVt8",
};
async function leerContenidoPanel(clave) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${PANEL_CONTENIDO.url}/rest/v1/contenido?clave=eq.${clave}&select=filas`, {
      headers: { apikey: PANEL_CONTENIDO.key }, signal: controller.signal, cache: "no-store",
    });
    if (!res.ok) return null;
    const [fila] = await res.json();
    if (!fila || !Array.isArray(fila.filas)) return null;
    return fila.filas.map(o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v ?? "").trim()])));
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const BANQ_AJUSTES = {
  whatsapp: "56920679622",
  anticipacionDias: 3,      // fecha más próxima que se puede elegir para el evento
  maxPorProducto: 2000,     // tope de unidades por producto
};

// ---------- Lista de respaldo (misma estructura que la planilla) ----------
// precio_unidad = valor de UNA unidad; vacío = "Precio por confirmar".
// categoria "Premium" = línea de autor: no se muestra en la página; en WhatsApp se aclara "(línea premium)".
const BANQ_RESPALDO = [
  { categoria: "Clásicos",    producto: "Brownie de chocolate",                     descripcion: "Húmedo, intenso y con chocolate bitter." },
  { categoria: "Clásicos",    producto: "Queque de arándanos",                      descripcion: "Esponjoso, con arándanos en cada bocado." },
  { categoria: "Clásicos",    producto: "Blondie de Oreo",                          descripcion: "Bizcocho de vainilla con trozos de galleta Oreo." },
  { categoria: "Clásicos",    producto: "Pie de limón con gel de frambuesa",        descripcion: "Formato cuadrado, con gel de frambuesa natural." },
  { categoria: "Clásicos",    producto: "Pie de limón",                             descripcion: "Formato cuadrado, crema de limón natural y merengue." },
  { categoria: "Premium",     producto: "Suspiro limeño",                           descripcion: "Manjar suave coronado con merengue al oporto." },
  { categoria: "Premium",     producto: "Cheesecake de frambuesa",                  descripcion: "Cremoso cheesecake con salsa de frambuesa." },
  { categoria: "Premium",     producto: "Cheesecake de maracuyá",                   descripcion: "Cremoso cheesecake con gel de maracuyá." },
  { categoria: "Mini dulces", producto: "Mini maicenas con manjar artesanal",       descripcion: "Suaves alfajores de maicena rellenos de manjar." },
  { categoria: "Mini dulces", producto: "Mini hojarascas con manjar artesanal",     descripcion: "Finas capas crujientes con manjar artesanal." },
  { categoria: "Mini dulces", producto: "Mini alfajores tradicionales",             descripcion: "El sabor de siempre en formato bocado." },
];

// ==========================================================
// Fotos de la galería
// 1) Google Drive: filas de la pestaña banqueteria con categoria "Galería"
//    y el enlace de la foto en la columna foto_drive (en orden de arriba
//    abajo). La foto N de Drive reemplaza a foto-N de la carpeta.
// 2) Respaldo, carpeta banqueteria-catering/img/: la página busca sola
//    foto-1, foto-2, foto-3… (.jpg, .jpeg, .png o .webp) y se detiene en el
//    primer número que no exista. Si la foto N de Drive no carga, se muestra
//    foto-N de la carpeta; si tampoco existe, esa foto se oculta.
//    Las fotos de la carpeta sin reemplazo se siguen mostrando.
// Ver LEEME.md.
// ==========================================================
const GALERIA_CARPETA = "img/";
const GALERIA_MAX = 40;
const GALERIA_EXT = ["jpg", "jpeg", "png", "webp", "JPG", "JPEG", "PNG"];

// Convierte un enlace de Google Drive (Compartir → Copiar enlace) en una
// dirección que el navegador puede mostrar como imagen, ya achicada por
// Google al ancho indicado. Otros textos se devuelven tal cual.
function fotoNube(url, ancho = 1400) {
  const u = String(url || "").trim();
  if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(u)) return u;
  const id = (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/) || [])[1];
  return id ? `https://lh3.googleusercontent.com/d/${id}=w${ancho}` : "";
}

function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const normBanq = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const esFilaGaleria = (categoria) => /^(galeria|fotos?)$/.test(normBanq(categoria));

// Lee la pestaña banqueteria una sola vez (la usan el cotizador y la galería).
// Devuelve las filas como objetos { columna: valor }, o null si no responde.
let _pestanaBanq = null;
function leerPestanaBanq() {
  if (!_pestanaBanq) _pestanaBanq = (async () => {
    // Primero Administración → Página web → Banquetería; si no existe, la planilla.
    const panel = await leerContenidoPanel("banqueteria");
    if (panel) return panel.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [normBanq(k).replace(/\s+/g, "_"), v])));
    if (!BANQ_SHEET_URL) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(BANQ_SHEET_URL, { signal: controller.signal, cache: "no-store" });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const [header, ...lines] = parseCSV((await res.text()).replace(/^﻿/, ""));
      const keys = header.map(h => normBanq(h).replace(/\s+/g, "_"));
      return lines.map(l => Object.fromEntries(keys.map((k, i) => [k, (l[i] || "").trim()])));
    } catch (err) {
      console.warn("No se pudo leer la pestaña banqueteria.", err);
      return null;
    }
  })();
  return _pestanaBanq;
}

// Enlaces de Drive de las filas "Galería" (columna foto_drive; si quedó en
// otra columna, se toma la primera celda de la fila que sea un enlace).
async function fotosGaleriaNube() {
  const filas = await leerPestanaBanq();
  if (!filas) return [];
  return filas
    .filter(r => esFilaGaleria(r.categoria) && !/^no$/i.test(r.disponible || ""))
    .map(r => fotoNube(r.foto_drive || r.fotodrive || Object.values(r).find(v => /^https?:\/\//i.test(v)) || ""))
    .filter(Boolean);
}

// Pregunta al servidor si la foto existe sin descargarla (HEAD); si el
// servidor no admite esa consulta, la carga como imagen.
async function existeImagen(src) {
  try {
    const res = await fetch(src, { method: "HEAD", cache: "no-cache" });
    if (res.status !== 405 && res.status !== 501) return res.ok;
  } catch (_) { /* sin red: se intenta como imagen */ }
  return new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(true);
    im.onerror = () => ok(false);
    im.src = src;
  });
}
async function buscarFoto(n) {
  for (const ext of GALERIA_EXT) {
    const src = `${GALERIA_CARPETA}foto-${n}.${ext}`;
    if (await existeImagen(src)) return src;
  }
  return null;
}
async function fotosGaleriaCarpeta() {
  const encontradas = [];
  for (let n = 1; n <= GALERIA_MAX; n++) {
    const src = await buscarFoto(n);
    if (!src) break;
    encontradas.push(src);
  }
  return encontradas;
}
async function cargarFotosGaleria(g) {
  const [nube, carpeta] = await Promise.all([fotosGaleriaNube(), fotosGaleriaCarpeta()]);
  // La foto N de Drive reemplaza a foto-N de la carpeta (que queda de respaldo);
  // las fotos de la carpeta que no tienen reemplazo se siguen mostrando.
  const fotos = [
    ...nube.map((src, i) => ({ src, respaldo: carpeta[i] || "" })),
    ...carpeta.slice(nube.length).map(src => ({ src, respaldo: "" })),
  ];
  if (!fotos.length) { g.hidden = true; return; }
  const actuales = [...g.querySelectorAll(".cotizador-foto img")].map(i => i.getAttribute("src"));
  if (actuales.join("|") !== fotos.map(f => f.src).join("|")) {
    g.innerHTML = fotos.map((f, i) => `
      <figure class="cotizador-foto">
        <img src="${f.src}" alt="Banquetería GusCake: dulces para eventos, foto ${i + 1}" loading="lazy"${f.respaldo ? ` data-respaldo="${f.respaldo}"` : ""}${/googleusercontent\.com/.test(f.src) ? ` referrerpolicy="no-referrer"` : ""}>
      </figure>`).join("");
  }
  // Foto de Drive que no carga → foto de la carpeta con el mismo número; si no hay, se oculta.
  g.querySelectorAll(".cotizador-foto img").forEach(img => {
    const fallar = () => {
      if (img.dataset.respaldo) { img.src = img.dataset.respaldo; img.dataset.respaldo = ""; }
      else img.closest(".cotizador-foto").style.display = "none";
    };
    img.addEventListener("error", fallar);
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) fallar();
  });
  // Con más de 3 fotos, la galería pasa a ser un carrusel con flechas.
  if (fotos.length > 3) {
    g.classList.add("is-carrusel");
    const wrap = document.createElement("div");
    wrap.className = "cz-galeria-wrap";
    g.parentNode.insertBefore(wrap, g);
    wrap.appendChild(g);
    [["prev", "‹", "Foto anterior", -1], ["next", "›", "Foto siguiente", 1]].forEach(([cls, txt, label, dir]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `cz-galeria-flecha cz-galeria-flecha--${cls}`;
      b.setAttribute("aria-label", label);
      b.textContent = txt;
      b.addEventListener("click", () => {
        if (typeof g._flecha === "function") g._flecha(dir);
        else g.scrollBy({ left: dir * g.querySelector(".cotizador-foto").offsetWidth, behavior: "smooth" });
      });
      wrap.appendChild(b);
    });
  }
}

// Galería de fotos: entrada tipo cortina, foco que recorre las fotos e
// inclinación 3D con el mouse. En celular, el carrusel avanza solo.
(async function initGaleria() {
  const g = document.querySelector(".cotizador-galeria");
  if (!g) return;
  await cargarFotosGaleria(g);
  if (g.hidden || !("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fotos = [...g.querySelectorAll(".cotizador-foto")];
  if (!fotos.length) return;

  const CICLO = 3600;   // ms que cada foto queda destacada
  g.style.setProperty("--czCiclo", `${CICLO}ms`);
  fotos.forEach(f => { const b = document.createElement("span"); b.className = "cz-foto-barra"; b.setAttribute("aria-hidden", "true"); f.appendChild(b); });

  let actual = -1, timer = null, visible = false, hover = false, pausaHasta = 0;
  const esCarrusel = () => g.scrollWidth > g.clientWidth + 4;

  function destacar(n, { mover = true } = {}) {
    actual = (n + fotos.length) % fotos.length;
    fotos.forEach((f, k) => {
      if (k === actual) { f.classList.remove("is-active"); void f.offsetWidth; f.classList.add("is-active"); }
      else f.classList.remove("is-active");
    });
    if (mover && esCarrusel() && Date.now() > pausaHasta) {
      const f = fotos[actual];
      g.scrollTo({ left: f.offsetLeft - (g.clientWidth - f.offsetWidth) / 2, behavior: "smooth" });
    }
  }
  // Flechas del carrusel (si hay más de 3 fotos).
  g._flecha = (dir) => { pausaHasta = 0; destacar(actual + dir); programar(); };

  function programar() {
    clearTimeout(timer);
    if (!visible || hover) return;
    timer = setTimeout(() => { destacar(actual + 1); programar(); }, Math.max(CICLO, pausaHasta - Date.now()));
  }

  // Entrada: al llegar a la pantalla se descubren las fotos y arranca el foco.
  g.classList.add("js-reveal");
  const io = new IntersectionObserver((entries) => {
    visible = entries.some(e => e.isIntersecting);
    if (visible && !g.classList.contains("is-visible")) {
      g.classList.add("is-visible");
      setTimeout(() => {
        g.classList.add("is-ready", "is-cycling");
        destacar(0, { mover: false });
        programar();
      }, 1500);
      return;
    }
    if (g.classList.contains("is-ready")) programar();
  }, { threshold: 0.35 });
  io.observe(g);

  // Computador: el mouse destaca la foto, la inclina en 3D y mueve el brillo.
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    fotos.forEach((f, k) => {
      f.addEventListener("pointerenter", () => {
        if (!g.classList.contains("is-ready")) return;
        hover = true; clearTimeout(timer); g.classList.add("is-paused");
        if (k !== actual) destacar(k, { mover: false });
      });
      f.addEventListener("pointermove", (e) => {
        const r = f.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        f.classList.add("is-tilting");
        f.style.setProperty("--ry", `${((x - 0.5) * 12).toFixed(2)}deg`);
        f.style.setProperty("--rx", `${((0.5 - y) * 10).toFixed(2)}deg`);
        f.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        f.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
      });
      f.addEventListener("pointerleave", () => {
        f.classList.remove("is-tilting");
        ["--rx", "--ry", "--mx", "--my"].forEach(p => f.style.removeProperty(p));
        hover = false; g.classList.remove("is-paused");
        programar();
      });
    });
  }

  // Celular: si la persona desliza el carrusel, se respeta su elección
  // (la foto que queda al centro pasa a ser la destacada) y el avance
  // automático espera unos segundos antes de seguir.
  let tocando = false, finScroll = null;
  g.addEventListener("touchstart", () => { tocando = true; pausaHasta = Date.now() + 8000; clearTimeout(timer); }, { passive: true });
  g.addEventListener("touchend", () => { tocando = false; pausaHasta = Date.now() + 8000; }, { passive: true });
  g.addEventListener("scroll", () => {
    if (!tocando && Date.now() > pausaHasta) return;   // movimiento automático
    clearTimeout(finScroll);
    finScroll = setTimeout(() => {
      const centro = g.scrollLeft + g.clientWidth / 2;
      let cerca = 0, dist = Infinity;
      fotos.forEach((f, k) => { const d = Math.abs(f.offsetLeft + f.offsetWidth / 2 - centro); if (d < dist) { dist = d; cerca = k; } });
      if (cerca !== actual) destacar(cerca, { mover: false });
      programar();
    }, 160);
  }, { passive: true });
})();

(function initCotizador() {
  const root = document.getElementById("cotizador");
  if (!root) return;
  const A = BANQ_AJUSTES;
  const STORE_KEY = "gc_banq_v1";

  // ---------- Utilidades ----------
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Math.round(n).toLocaleString("es-CL");
  const toNumber = (v) => {
    const s = String(v ?? "").trim().replace(/[^\d.,]/g, "");
    if (!s) return null;
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
    const n = Number(s.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  const col = (r, ...names) => { for (const n of names) if (r[n] !== undefined && r[n] !== "") return r[n]; return ""; };
  const track = (name, params) => { if (typeof window.gtag === "function") window.gtag("event", name, params); };

  // ---------- Productos ----------
  function buildProducts(rows) {
    const out = [];
    rows.forEach((r) => {
      const nombreOriginal = String(col(r, "producto", "nombre")).trim();
      const categoria = String(col(r, "categoria") || "Otros").trim();
      // Filas vacías, de ayuda (AYUDA) o marcadas como no disponibles: no se muestran
      if (!nombreOriginal || /^ayuda$/i.test(categoria) || esFilaGaleria(categoria) || /^no$/i.test(String(col(r, "disponible")).trim())) return;
      const premium = /premium/i.test(categoria) || /\bpremium\b/i.test(nombreOriginal);
      // La palabra "premium" no se muestra en el nombre: la etiqueta dorada ya lo indica.
      const name = nombreOriginal.replace(/\s*\bpremium\b\s*/gi, " ").replace(/\s+/g, " ").trim() || nombreOriginal;
      let id = (premium ? "premium-" : "") + (slug(name) || `p${out.length}`);
      while (out.some(o => o.id === id)) id += "-2";
      const p = {
        id, name, categoria, premium,
        desc: String(col(r, "descripcion", "detalle")).trim(),
        precio: toNumber(col(r, "precio_unidad", "preciounidad", "precio")),
      };
      // Texto para el resumen y WhatsApp (ahí sí se aclara la línea premium).
      p.items = [{ key: id, label: premium ? `${name} (línea premium)` : name, product: p }];
      out.push(p);
    });
    return out.length ? out : null;
  }

  async function loadProducts() {
    const rows = await leerPestanaBanq();
    if (rows) {
      const P = buildProducts(rows);
      if (P) return P;
      console.warn("La pestaña banqueteria no tiene productos disponibles; se usa la lista de respaldo.");
    }
    return buildProducts(BANQ_RESPALDO);
  }

  root.innerHTML = `<p class="cz-loading">Cargando productos…</p>`;
  loadProducts().then(start);

  // ==========================================================
  function start(PRODUCTS) {
    const ITEMS = PRODUCTS.flatMap(p => p.items);
    const byKey = Object.fromEntries(ITEMS.map(it => [it.key, it]));
    const qty = {};   // key -> cantidad

    // Recupera la selección anterior (si el cliente vuelve a la página).
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      Object.entries(saved.qty || {}).forEach(([k, v]) => { if (byKey[k] && v > 0) qty[k] = Math.min(A.maxPorProducto, Math.round(v)); });
    } catch (_) { /* sin almacenamiento */ }

    const minDate = new Date();
    minDate.setDate(minDate.getDate() + A.anticipacionDias);
    const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    // ---------- Catálogo ----------
    const stepperHTML = (it) => `
      <div class="cz-stepper" data-key="${esc(it.key)}">
        <button type="button" class="cz-step cz-step--minus" aria-label="Quitar una unidad de ${esc(it.label)}">−</button>
        <input type="number" class="cz-qty" inputmode="numeric" min="0" max="${A.maxPorProducto}" step="1" value="0"
               aria-label="Cantidad de ${esc(it.label)}">
        <button type="button" class="cz-step cz-step--plus" aria-label="Agregar una unidad de ${esc(it.label)}">+</button>
      </div>`;

    const cardHTML = (p) => `
      <article class="cz-card" data-product="${esc(p.id)}">
        <div class="cz-card-body">
          <div class="cz-card-top">
            <span class="cz-card-count" aria-hidden="true"></span>
          </div>
          <h3 class="cz-card-name">${esc(p.name)}</h3>
          ${p.desc ? `<p class="cz-card-desc">${esc(p.desc)}</p>` : ""}
          <p class="cz-card-price">${p.precio != null ? `${money(p.precio)} <small>c/u</small>` : `<span class="cz-tbd">Precio por confirmar</span>`}</p>
          <div class="cz-card-qty">${stepperHTML(p.items[0])}</div>
        </div>
      </article>`;

    // Tarjeta de cierre: completa la última fila para que la grilla quede pareja
    // (en 3 columnas ocupa los espacios que falten; en 2 columnas, uno o dos).
    const cierreHTML = (n) => `
      <a class="cz-card cz-card--cierre" style="--s3:${3 - (n % 3)}; --s2:${2 - (n % 2)}"
         href="https://wa.me/${A.whatsapp}?text=${encodeURIComponent("¡Hola GusCake! Quiero cotizar otros dulces para mi evento.")}"
         target="_blank" rel="noopener">
        <span class="cz-cierre-ico" aria-hidden="true">✦</span>
        <strong class="cz-cierre-title">¿Buscas otro dulce?</strong>
        <span class="cz-cierre-text">Tortas, mesas dulces completas o algo especial: escríbenos y lo cotizamos.</span>
        <span class="cz-cierre-cta">Escríbenos →</span>
      </a>`;

    root.innerHTML = `
      <div class="cz-layout">
        <div class="cz-catalog">
          <div class="cz-grid">${PRODUCTS.map(cardHTML).join("")}${cierreHTML(PRODUCTS.length)}</div>
        </div>

        <aside class="cz-summary" id="czResumen" aria-label="Tu cotización">
          <div class="cz-summary-card">
            <div class="cz-summary-head">
              <h3 class="cz-summary-title">Tu cotización</h3>
              <button type="button" class="cz-clear" id="czClear" hidden>Vaciar</button>
            </div>
            <p class="cz-empty" id="czEmpty">Aún no agregas productos. Usa <b>+</b> en cada producto para sumarlo a tu cotización.</p>
            <ul class="cz-lines" id="czLines"></ul>
            <div class="cz-totals" id="czTotals" hidden>
              <div class="cz-total-row"><span>Unidades</span><b id="czUnits">0</b></div>
              <div class="cz-total-main">
                <span>Total estimado</span>
                <strong id="czTotal">$0</strong>
              </div>
              <p class="cz-total-note" id="czNote"></p>
            </div>

            <form class="cz-form" id="czForm" novalidate>
              <p class="cz-form-title">Datos del evento</p>
              <div class="cz-field-row">
                <label class="cz-field">
                  <span>Tu nombre <small class="cz-req">(obligatorio)</small></span>
                  <input type="text" id="czNombre" autocomplete="name" maxlength="60" required placeholder="Ej: Camila Soto">
                </label>
                <label class="cz-field">
                  <span>Teléfono</span>
                  <input type="tel" id="czTelefono" autocomplete="tel" inputmode="tel" maxlength="20" placeholder="+56 9 …">
                </label>
              </div>
              <div class="cz-field-row">
                <label class="cz-field">
                  <span>Fecha del evento <small class="cz-req">(obligatorio)</small></span>
                  <input type="date" id="czFecha" min="${isoDate(minDate)}" required>
                </label>
                <label class="cz-field">
                  <span>N° de personas</span>
                  <input type="number" id="czPersonas" inputmode="numeric" min="1" max="5000" placeholder="Ej: 40">
                </label>
              </div>
              <label class="cz-field">
                <span>Comuna o lugar del evento</span>
                <input type="text" id="czLugar" maxlength="80" placeholder="Ej: San Pedro de la Paz">
              </label>
              <label class="cz-field">
                <span>Comentarios</span>
                <textarea id="czComentarios" rows="2" maxlength="300" placeholder="Ej: cumpleaños, matrimonio, coffee break…"></textarea>
              </label>
              <p class="cz-hint" id="czHint" aria-live="polite"></p>
              <button type="submit" class="btn cz-send" id="czSend" disabled>
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.945C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z"/></svg>
                Enviar cotización por WhatsApp
              </button>
              <p class="cz-legal">Es una cotización referencial: confirmamos precios, disponibilidad y despacho por WhatsApp.</p>
            </form>
          </div>
        </aside>
      </div>

      <button type="button" class="cz-bar" id="czBar" hidden>
        <span class="cz-bar-info"><b id="czBarUnits">0</b> u. · <span id="czBarTotal"></span></span>
        <span class="cz-bar-cta">Ver cotización ↓</span>
      </button>`;

    const $ = (s) => root.querySelector(s);
    const linesEl = $("#czLines"), emptyEl = $("#czEmpty"), totalsEl = $("#czTotals");
    const unitsEl = $("#czUnits"), totalEl = $("#czTotal"), noteEl = $("#czNote");
    const clearBtn = $("#czClear"), sendBtn = $("#czSend"), hintEl = $("#czHint");
    const form = $("#czForm"), nombre = $("#czNombre"), fecha = $("#czFecha");
    const personas = $("#czPersonas"), lugar = $("#czLugar"), comentarios = $("#czComentarios");
    const telefono = $("#czTelefono");
    // Nombre y teléfono se recuerdan en este navegador (igual que en la boleta y en Arma tu torta).
    const DATOS_CLIENTE = "gc_datos_cliente";
    try {
      const g = JSON.parse(localStorage.getItem(DATOS_CLIENTE) || "{}");
      if (g.nombre && !nombre.value) nombre.value = String(g.nombre).slice(0, 60);
      if (g.telefono && !telefono.value) telefono.value = String(g.telefono).slice(0, 20);
    } catch (_) { /* datos dañados */ }

    // Anota la cotización en la agenda del panel de GusCake (en segundo
    // plano; si falla, igual llega por WhatsApp).
    function registrarPedidoWeb(datos) {
      if (!PANEL_CONTENIDO.url) return;
      try {
        fetch(`${PANEL_CONTENIDO.url}/rest/v1/rpc/registrar_pedido_web`, {
          method: "POST",
          keepalive: true,
          headers: { apikey: PANEL_CONTENIDO.key, "Content-Type": "application/json" },
          body: JSON.stringify({ datos }),
        }).catch(() => {});
      } catch (_) { /* sin conexión */ }
    }
    const bar = $("#czBar"), barUnits = $("#czBarUnits"), barTotal = $("#czBarTotal");
    const summary = $("#czResumen");

    const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ qty })); } catch (_) { /* sin almacenamiento */ } };

    function setQty(key, value, { fromInput = false } = {}) {
      const it = byKey[key];
      if (!it) return;
      let v = Math.max(0, Math.min(A.maxPorProducto, Math.round(Number(value) || 0)));
      if (v) qty[key] = v; else delete qty[key];
      const input = root.querySelector(`.cz-stepper[data-key="${CSS.escape(key)}"] .cz-qty`);
      if (input && !(fromInput && document.activeElement === input && String(v) === input.value)) input.value = v;
      save();
      render();
    }

    function selected() {
      return ITEMS.filter(it => qty[it.key] > 0).map(it => ({ it, n: qty[it.key] }));
    }

    function render() {
      const sel = selected();
      const units = sel.reduce((s, x) => s + x.n, 0);
      const conPrecio = sel.filter(x => x.it.product.precio != null);
      const sinPrecio = sel.filter(x => x.it.product.precio == null);
      const total = conPrecio.reduce((s, x) => s + x.n * x.it.product.precio, 0);

      // Tarjetas: contador y resaltado
      PRODUCTS.forEach(p => {
        const n = p.items.reduce((s, it) => s + (qty[it.key] || 0), 0);
        const card = root.querySelector(`.cz-card[data-product="${CSS.escape(p.id)}"]`);
        if (!card) return;
        card.classList.toggle("is-selected", n > 0);
        card.querySelector(".cz-card-count").textContent = n > 0 ? `${n} u.` : "";
        p.items.forEach(it => {
          const st = card.querySelector(`.cz-stepper[data-key="${CSS.escape(it.key)}"]`);
          if (st) st.querySelector(".cz-step--minus").disabled = !(qty[it.key] > 0);
        });
      });

      // Resumen
      emptyEl.hidden = sel.length > 0;
      totalsEl.hidden = sel.length === 0;
      clearBtn.hidden = sel.length === 0;
      linesEl.innerHTML = sel.map(({ it, n }) => {
        const p = it.product;
        const sub = p.precio != null ? money(n * p.precio) : "Por confirmar";
        return `
          <li class="cz-line">
            <div class="cz-line-main">
              <span class="cz-line-name">${esc(p.name)}</span>
              <span class="cz-line-detail">${n} × ${p.precio != null ? money(p.precio) : "precio por confirmar"}</span>
            </div>
            <span class="cz-line-sub${p.precio == null ? " is-tbd" : ""}">${sub}</span>
            <button type="button" class="cz-line-remove" data-key="${esc(it.key)}" aria-label="Quitar ${esc(it.label)}">×</button>
          </li>`;
      }).join("");
      unitsEl.textContent = units.toLocaleString("es-CL");
      if (conPrecio.length) {
        totalEl.textContent = money(total);
        totalEl.classList.remove("is-tbd");
      } else {
        totalEl.textContent = "Por confirmar";
        totalEl.classList.add("is-tbd");
      }
      noteEl.textContent = sinPrecio.length && conPrecio.length
        ? `+ ${sinPrecio.length === 1 ? "1 producto" : sinPrecio.length + " productos"} con precio por confirmar.`
        : sinPrecio.length
          ? "Te enviamos el valor de tu selección por WhatsApp."
          : "Valor referencial; no incluye despacho.";

      // Barra inferior (celular)
      barUnits.textContent = units.toLocaleString("es-CL");
      barTotal.textContent = conPrecio.length ? money(total) + (sinPrecio.length ? " +" : "") : "a cotizar";
      updateBar();
      validate();
    }

    function validate() {
      const sel = selected();
      let msg = "";
      if (!sel.length) msg = "Agrega al menos un producto.";
      else if (!nombre.value.trim()) msg = "Escribe tu nombre.";
      else if (!fecha.value) msg = "Elige la fecha del evento.";
      else if (window.GC_SITIO && GC_SITIO.avisoBloqueo && GC_SITIO.avisoBloqueo(fecha.value)) msg = GC_SITIO.avisoBloqueo(fecha.value);
      else if (fecha.value < isoDate(minDate)) msg = `La fecha debe ser desde el ${minDate.toLocaleDateString("es-CL", { day: "numeric", month: "long" })} (${A.anticipacionDias} días de anticipación).`;
      sendBtn.disabled = !!msg;
      hintEl.textContent = msg;
      return !msg;
    }

    // ---------- Barra flotante en celular ----------
    let summaryVisible = false;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        summaryVisible = entries.some(e => e.isIntersecting);
        updateBar();
      }, { threshold: 0.15 }).observe(summary);
    }
    let catalogVisible = false;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        catalogVisible = entries.some(e => e.isIntersecting);
        updateBar();
      }).observe($(".cz-catalog"));
    }
    function updateBar() {
      const has = selected().length > 0;
      const mobile = window.matchMedia("(max-width:900px)").matches;
      bar.hidden = !(has && mobile && catalogVisible && !summaryVisible);
    }
    window.addEventListener("resize", updateBar);
    bar.addEventListener("click", () => summary.scrollIntoView({ behavior: "smooth", block: "start" }));

    // ---------- Eventos ----------
    root.addEventListener("click", (e) => {
      const stepBtn = e.target.closest(".cz-step");
      if (stepBtn) {
        const key = stepBtn.closest(".cz-stepper").dataset.key;
        const it = byKey[key];
        const cur = qty[key] || 0;
        if (stepBtn.classList.contains("cz-step--plus")) {
          setQty(key, cur + 1);
          if (cur === 0) track("banqueteria_agregar", { producto: it.label });
        } else {
          setQty(key, cur - 1);
        }
        return;
      }
      const rm = e.target.closest(".cz-line-remove");
      if (rm) { setQty(rm.dataset.key, 0); return; }
    });
    root.addEventListener("input", (e) => {
      if (e.target.classList.contains("cz-qty")) {
        const key = e.target.closest(".cz-stepper").dataset.key;
        const v = e.target.value === "" ? 0 : e.target.value;
        // mientras escribe no se fuerza el mínimo; se ajusta al salir del campo
        const n = Math.max(0, Math.min(A.maxPorProducto, Math.round(Number(v) || 0)));
        if (n) qty[key] = n; else delete qty[key];
        save();
        render();
      }
    });
    root.addEventListener("change", (e) => {
      if (e.target.classList.contains("cz-qty")) {
        setQty(e.target.closest(".cz-stepper").dataset.key, e.target.value);
      }
    });
    // Enter en el campo de cantidad no envía el formulario
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.classList.contains("cz-qty")) { e.preventDefault(); e.target.blur(); }
    });
    clearBtn.addEventListener("click", () => {
      Object.keys(qty).forEach(k => delete qty[k]);
      root.querySelectorAll(".cz-qty").forEach(i => { i.value = 0; });
      save();
      render();
    });
    [nombre, fecha, personas, lugar, comentarios].forEach(el => el.addEventListener("input", validate));
    fecha.addEventListener("change", validate);

    // ---------- Envío por WhatsApp ----------
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!validate()) return;
      const sel = selected();
      const conPrecio = sel.filter(x => x.it.product.precio != null);
      const sinPrecio = sel.filter(x => x.it.product.precio == null);
      const total = conPrecio.reduce((s, x) => s + x.n * x.it.product.precio, 0);
      const units = sel.reduce((s, x) => s + x.n, 0);
      const [y, m, d] = fecha.value.split("-").map(Number);
      const fechaTxt = new Date(y, m - 1, d).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const lineas = [
        "¡Hola GusCake! Quiero cotizar banquetería para un evento 🎉",
        "",
        `• Nombre: ${nombre.value.trim()}`,
        telefono.value.trim() ? `• Teléfono: ${telefono.value.trim()}` : null,
        `• Fecha del evento: ${fechaTxt}`,
        personas.value ? `• Personas: ${personas.value}` : null,
        lugar.value.trim() ? `• Lugar: ${lugar.value.trim()}` : null,
        "",
        "Productos:",
        ...sel.map(({ it, n }) => {
          const p = it.product;
          return `• ${n} × ${it.label}${p.precio != null ? ` — ${money(n * p.precio)}` : " — precio por confirmar"}`;
        }),
        "",
        `Total: ${units.toLocaleString("es-CL")} unidades`,
        conPrecio.length ? `Estimado: ${money(total)}${sinPrecio.length ? " + productos por confirmar" : ""}` : null,
        comentarios.value.trim() ? `\nComentarios: ${comentarios.value.trim()}` : null,
        "",
        "¿Me confirman disponibilidad y valor final?",
      ].filter(l => l !== null);
      try {
        const previo = JSON.parse(localStorage.getItem(DATOS_CLIENTE) || "{}");
        localStorage.setItem(DATOS_CLIENTE, JSON.stringify(Object.assign(previo, { nombre: nombre.value.trim(), telefono: telefono.value.trim() })));
      } catch (_) { /* sin almacenamiento */ }
      registrarPedidoWeb({
        cliente: nombre.value.trim(),
        telefono: telefono.value.trim(),
        producto: `Banquetería: ${units.toLocaleString("es-CL")} unidades (cotización)`,
        detalle: sel.map(({ it, n }) => `${n} × ${it.label}${it.product.precio != null ? ` — ${money(n * it.product.precio)}` : " — precio por confirmar"}`).join("\n"),
        fecha: fecha.value,
        items: sel.map(({ it, n }) => ({ slug: "banqueteria", nombre: it.label, opcion: "Banquetería", precio: it.product.precio != null ? it.product.precio : 0, cantidad: n })),
        entrega: lugar.value.trim() ? "delivery" : "retiro",
        direccion: lugar.value.trim(),
        total,
        notas: [
          "Cotización de banquetería: confirmar valor final y despacho.",
          personas.value ? `Personas: ${personas.value}` : "",
          sinPrecio.length ? "Hay productos con precio por confirmar." : "",
          comentarios.value.trim() ? `Comentarios: ${comentarios.value.trim()}` : "",
        ].filter(Boolean).join("\n"),
      });
      track("banqueteria_cotizar", { unidades: units, valor: total, productos: sel.length });
      window.open(`https://wa.me/${A.whatsapp}?text=${encodeURIComponent(lineas.join("\n"))}`, "_blank", "noopener");
    });

    // Estado inicial (con la selección recuperada)
    root.querySelectorAll(".cz-stepper").forEach(st => { st.querySelector(".cz-qty").value = qty[st.dataset.key] || 0; });
    render();
  }
})();
