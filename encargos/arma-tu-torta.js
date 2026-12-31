// ==========================================================
// GUS CAKE — "Arma tu torta" (página de Encargos)
// Configurador paso a paso: tamaño, bizcocho, relleno, cobertura y entrega
// (fecha y mensaje). El dibujo de la torta cambia en vivo y el
// precio aparece recién cuando todos los pasos están completos. Al final
// todo se envía ordenado por WhatsApp.
//
// Las opciones y precios se leen de la pestaña "arma_tu_torta" de la
// planilla de productos (ver LEEME.md en esta carpeta). Si la planilla no
// responde, se usa la lista TORTA_RESPALDO de más abajo.
// ==========================================================

// Enlace CSV de la pestaña "arma_tu_torta" publicada en la web
// (Archivo → Compartir → Publicar en la web → pestaña arma_tu_torta → CSV).
// Mientras quede vacío se usa la lista de respaldo.
const ARMA_TORTA_SHEET_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTfpLLzVDhyd1qpwdR8iY_Il7QmbC7cegz5YgQltEQCCL5_w2eHrHusu3BxZbSdGjB4k6GR8oPEue-S/pub?gid=1102899286&single=true&output=csv";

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

const ARMA_TORTA_AJUSTES = {
  mensajeMax: 28,          // largo máximo del mensaje escrito en la torta
  // Anticipación mínima, contada hasta la apertura del día de entrega. Es la misma
  // regla de administracion/funcion-pagos.ts: si la cambias, cámbiala en los dos.
  anticipacionHoras: 36,
  horaApertura: 9,
  whatsapp: "56920679622",
  // Extra "Placa personalizada de chocolate". El mismo precio está en script.js y en
  // administracion/funcion-pagos.ts (PLACA): si lo cambias, cámbialo en los tres.
  placa: { precio: 1000, palabras: 3, nombre: "Placa personalizada de chocolate" },
};

// ---------- Lista de respaldo (misma estructura que la planilla) ----------
// precio: en "tamano" es el precio base de la torta; en las demás secciones
// es el precio extra que se suma (0 = sin costo extra).
const TORTA_RESPALDO = [
  { seccion: "tamano",    opcion: "4 porciones",  detalle: "Para una once íntima",    precio: 16500 },
  { seccion: "tamano",    opcion: "10 porciones", detalle: "Para la familia",         precio: 26500 },
  { seccion: "tamano",    opcion: "20 porciones", detalle: "Para celebrar en grande", precio: 36500 },
  { seccion: "bizcocho",  opcion: "Vainilla",     detalle: "Suave y esponjoso",        precio: 0 },
  { seccion: "bizcocho",  opcion: "Chocolate",    detalle: "Húmedo e intenso",         precio: 0 },
  { seccion: "bizcocho",  opcion: "Hojarasca",    detalle: "Finas láminas crujientes", precio: 0 },
  { seccion: "bizcocho",  opcion: "Red velvet",   detalle: "Rojo con toque de cacao",  precio: 1000 },
  { seccion: "bizcocho",  opcion: "Zanahoria",    detalle: "Especiado, estilo carrot", precio: 1000 },
  { seccion: "relleno",   opcion: "Manjar artesanal",        detalle: "Nuestra receta propia",  precio: 0 },
  { seccion: "relleno",   opcion: "Manjar nuez",             detalle: "Con nueces molidas",     precio: 1000 },
  { seccion: "relleno",   opcion: "Manjar y frambuesa",      detalle: "Frambuesas naturales",   precio: 1500 },
  { seccion: "relleno",   opcion: "Crema de lúcuma",         detalle: "Con manjar tradicional", precio: 1500 },
  { seccion: "relleno",   opcion: "Frosting de queso crema", detalle: "Aroma a vainilla",       precio: 1000 },
  { seccion: "relleno",   opcion: "Cookies and cream",       detalle: "Con trozos de galleta",  precio: 2000 },
  { seccion: "cobertura", opcion: "Chantilly de vainilla",    detalle: "Ligera y clásica",      precio: 0 },
  { seccion: "cobertura", opcion: "Merengue suizo",           detalle: "Brillante y sedoso",    precio: 1000 },
  { seccion: "cobertura", opcion: "Ganache bitter",           detalle: "Chocolate intenso",     precio: 1500 },
  { seccion: "cobertura", opcion: "Ganache chocolate blanco", detalle: "Dulce y cremosa",       precio: 1500 },
  { seccion: "cobertura", opcion: "Frosting de queso crema",  detalle: "Suave y aterciopelado", precio: 1000 },
];

(function initArmaTorta() {
  const root = document.getElementById("armaTorta");
  if (!root) return;
  const A = ARMA_TORTA_AJUSTES;

  const money = (n) => n.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
  const track = (name, params) => { if (typeof gtag === "function") gtag("event", name, params); };
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const toNumber = (v) => {
    if (typeof v === "number") return v;
    const s = String(v || "").trim().replace(/[^\d.,]/g, "");
    if (!s) return 0;
    // "1.5" o "1,5" = decimal (factor); "16.500" = miles (precio)
    if (/^\d+[.,]\d{1,2}$/.test(s)) return Number(s.replace(",", "."));
    return Number(s.replace(/[.,]/g, ""));
  };

  // ---------- Colores del dibujo según el nombre ----------
  // Si la planilla trae un color (#RRGGBB) se usa ese; si no, se adivina por
  // palabras clave del nombre de la opción.
  const PALETA = {
    bizcocho: [
      [/chocolate|cacao|brownie/, "#5B3322"], [/red ?velvet|rojo/, "#9C2233"], [/zanahoria|carrot/, "#C47F3A"],
      [/hoja|milhoja|mil hojas/, "#E3B675"], [/limon/, "#F1DE8C"], [/naranja/, "#EFB15E"], [/nuez|nueces/, "#B9854F"],
      [/vainilla|blanco|bizcochuelo/, "#F2D49A"],
    ],
    relleno: [
      [/cookies|oreo/, "#E4DDD4"], [/nuez|nueces/, "#94592A"], [/frambuesa|frutos rojos|frutilla|berries/, "#C43A57"],
      [/lucuma/, "#DDA35A"], [/queso/, "#FBF1DE"], [/maracuya/, "#F2B33D"], [/limon/, "#F1DE8C"],
      [/mora|arandano/, "#5A2E63"], [/durazno/, "#F4A86A"], [/chocolate|ganache|nutella/, "#4A2A1C"],
      [/manjar|dulce de leche/, "#B06A2B"], [/crema|chantilly|vainilla/, "#FFF4E0"],
    ],
    cobertura: [
      [/blanc/, "#F4E4C3"], [/ganache|chocolate|bitter/, "#3A2015"], [/merengue/, "#FFFDF8"],
      [/queso/, "#F7EBD5"], [/manjar/, "#B06A2B"], [/frambuesa|frutilla|rosa/, "#E3768F"],
      [/fondant/, "#FBEFF1"], [/chantilly|crema|vainilla/, "#FFF6E6"],
    ],
  };
  const RESPALDO_COLOR = { bizcocho: "#E8C98E", relleno: "#B97A3C", cobertura: "#FFF6E6" };
  const PUNTOS = [[/nuez|nueces/, "#5E3517"], [/frambuesa|frutos rojos|frutilla|berries/, "#8E1F3A"], [/cookies|oreo|chips|chispas/, "#2B1D17"]];
  const guess = (list, name) => { const n = norm(name); const hit = list.find(([re]) => re.test(n)); return hit ? hit[1] : null; };

  // ---------- Opciones: de la planilla o de la lista de respaldo ----------
  const SECCIONES = {
    tamano: "tamanos", tamanos: "tamanos",
    bizcocho: "bizcochos", bizcochos: "bizcochos",
    relleno: "rellenos", rellenos: "rellenos",
    cobertura: "coberturas", coberturas: "coberturas",
    detalle: "extras", detalles: "extras", extra: "extras", extras: "extras", adicional: "extras", adicionales: "extras",
  };

  function buildConfig(rows) {
    const C = { tamanos: [], bizcochos: [], rellenos: [], coberturas: [], extras: [] };
    // Acepta los nombres de columna nuevos (paso, descripcion, precio_base,
    // precio_extra) y los antiguos (seccion, detalle, precio, factor).
    const col = (r, ...names) => { for (const n of names) if (r[n] !== undefined && r[n] !== "") return r[n]; return ""; };
    rows.forEach((r) => {
      const group = SECCIONES[norm(col(r, "paso", "seccion")).replace(/\s+/g, "")];
      const label = String(col(r, "opcion") || "").trim();
      if (!group || !label || /^no$/i.test(String(col(r, "disponible") || "").trim())) return;
      const kind = group.slice(0, -1).replace(/e$/, "");   // bizcocho, relleno, cobertura
      const color = String(col(r, "color") || "").trim();
      const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : null;
      const opt = { id: slug(label) || `op${C[group].length}`, label, detalle: String(col(r, "descripcion", "detalle") || "").trim(), extra: toNumber(col(r, "precio_extra", "precioextra", "precio")) };
      if (group === "tamanos") {
        opt.precio = toNumber(col(r, "precio_base", "preciobase", "precio"));
        // Opcional: multiplica los precios extra en tortas más grandes (vacío = 1)
        opt.factor = toNumber(col(r, "multiplicador", "factor")) || 1;
        delete opt.extra;
      }
      if (PALETA[kind]) {
        opt.color = hex || guess(PALETA[kind], label) || RESPALDO_COLOR[kind];
        if (kind === "bizcocho" && /hoja|milhoja|mil hojas/.test(norm(label))) opt.laminas = true;
        if (kind === "relleno") opt.puntos = guess(PUNTOS, label);
      }
      if (group === "extras") {
        const n = norm(label);
        opt.deco = /fruta|berries|frutos/.test(n) ? "frutas" : /topper/.test(n) ? "topper" : /vela/.test(n) ? "velas" : null;
      }
      // Ids únicos dentro de la sección
      while (C[group].some(o => o.id === opt.id)) opt.id += "-2";
      C[group].push(opt);
    });
    // Tamaños de menor a mayor precio: el dibujo crece según ese orden
    C.tamanos.sort((a, b) => a.precio - b.precio);
    C.tamanos.forEach((t, i, all) => { t.escala = all.length > 1 ? 0.74 + (0.26 * i) / (all.length - 1) : 0.88; });
    const ok = C.tamanos.length && C.bizcochos.length && C.rellenos.length && C.coberturas.length;
    return ok ? C : null;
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

  async function loadConfig() {
    // 1) Administración → Página web → Arma tu torta
    const panel = await leerContenidoPanel("arma_torta");
    if (panel) {
      const rows = panel.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k).replace(/\s+/g, ""), v])));
      const C = buildConfig(rows);
      if (C) return C;
      console.warn("Arma tu torta (panel) no tiene opciones en las 4 secciones obligatorias; se usa la lista de respaldo.");
      return buildConfig(TORTA_RESPALDO);
    }
    // 2) Planilla de Google (mientras la sección no exista en el panel)
    if (ARMA_TORTA_SHEET_URL) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(ARMA_TORTA_SHEET_URL, { signal: controller.signal, cache: "no-store" });
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const [header, ...lines] = parseCSV((await res.text()).replace(/^﻿/, ""));
        const keys = header.map(h => norm(h).replace(/\s+/g, ""));
        const rows = lines.map(l => Object.fromEntries(keys.map((k, i) => [k, (l[i] || "").trim()])));
        const C = buildConfig(rows);
        if (C) return C;
        console.warn("La pestaña arma_tu_torta no tiene opciones en las 4 secciones obligatorias; se usa la lista de respaldo.");
      } catch (err) {
        console.warn("No se pudo leer la pestaña arma_tu_torta; se usa la lista de respaldo.", err);
      }
    }
    return buildConfig(TORTA_RESPALDO);
  }

  root.innerHTML = `<p class="at-loading">Cargando opciones…</p>`;
  loadConfig().then(start);

  // ==========================================================
  function start(C) {
    const STEPS = [
      { key: "tamano",    group: "tamanos",    nav: "Tamaño",    title: "¿Para cuántas personas?" },
      { key: "bizcocho",  group: "bizcochos",  nav: "Bizcocho",  title: "Elige el bizcocho" },
      { key: "relleno",   group: "rellenos",   nav: "Relleno",   title: "Elige el relleno" },
      { key: "cobertura", group: "coberturas", nav: "Cobertura", title: "Elige la cobertura" },
      { key: "detalles",  nav: "Detalles",  title: "Los toques finales" },
    ];

    // Nada parte elegido: el precio aparece solo cuando están todos los pasos.
    const state = { tamano: null, bizcocho: null, relleno: null, cobertura: null, extras: new Set(), mensaje: "", placa: { on: false, texto: "" }, fecha: "",
      cliente: { nombre: "", telefono: "", entrega: "retiro", direccion: "" } };
    // Datos de contacto: se recuerdan en este navegador (los comparte con la boleta de la portada).
    const DATOS_CLIENTE = "gc_datos_cliente";
    try { Object.assign(state.cliente, JSON.parse(localStorage.getItem(DATOS_CLIENTE) || "{}")); } catch (e) { /* datos dañados */ }
    if (state.cliente.entrega !== "delivery") state.cliente.entrega = "retiro";
    const contactoOk = () => state.cliente.nombre.trim().length >= 2 &&
      (state.cliente.entrega !== "delivery" || state.cliente.direccion.trim().length >= 5);
    // La placa es opcional, pero si se marca hay que escribir su mensaje.
    const placaOk = () => !state.placa.on || /[\p{L}\p{N}]/u.test(state.placa.texto);
    const placaPrecio = () => (state.placa.on ? A.placa.precio : 0);
    let step = 0;

    const round500 = (n) => Math.round(n / 500) * 500;
    const factor = () => (state.tamano ? state.tamano.factor : 1);
    const surcharge = (opt) => (opt ? round500(opt.extra * factor()) : 0);
    const missing = () => {
      const m = STEPS.slice(0, 4).filter(s => !state[s.key]).map(s => s.nav);
      if (!state.fecha) m.push("Fecha");
      return m;
    };
    const complete = () => missing().length === 0;
    function total() {
      let t = state.tamano.precio + surcharge(state.bizcocho) + surcharge(state.relleno) + surcharge(state.cobertura);
      C.extras.forEach(e => { if (state.extras.has(e.id)) t += e.extra; });
      return t + placaPrecio();
    }

    // ---------- Fechas ----------
    const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const minDate = new Date();
    minDate.setHours(minDate.getHours() + A.anticipacionHoras);
    if (minDate > new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate(), A.horaApertura)) minDate.setDate(minDate.getDate() + 1);
    const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    const fechaLarga = (iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      return `${DIAS[new Date(y, m - 1, d).getDay()]} ${d} de ${MES[m - 1]}`;
    };

    // ---------- Dibujo de la torta (SVG) ----------
    const drips = [[66, 20], [88, 13], [112, 27], [138, 15], [163, 24], [190, 12], [214, 29], [240, 17]]
      .map(([x, h]) => `<rect class="at-cover" x="${x}" y="108" width="11" height="${h + 8}" rx="5.5"/>`).join("");
    const sponge = (y) => `
        <rect class="at-sponge" x="60" y="${y}" width="200" height="34"/>
        <rect x="60" y="${y}" width="200" height="34" fill="url(#atCrumb)"/>
        <g class="at-laminas"><rect x="60" y="${y + 11}" width="200" height="1.6"/><rect x="60" y="${y + 22}" width="200" height="1.6"/></g>`;
    const filling = (y) => `
        <rect class="at-filling" x="60" y="${y}" width="200" height="9"/>
        <rect x="60" y="${y}" width="200" height="9" fill="url(#atDots)"/>`;
    const svg = `
      <svg class="at-cake" viewBox="0 34 320 232" role="img" aria-labelledby="atCakeTitle">
        <title id="atCakeTitle">Vista previa de tu torta</title>
        <defs>
          <pattern id="atCrumb" width="9" height="9" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2.5" r="1" fill="#000" opacity=".13"/><circle cx="6.5" cy="6" r=".8" fill="#fff" opacity=".22"/>
          </pattern>
          <pattern id="atDots" width="12" height="9" patternUnits="userSpaceOnUse">
            <circle class="at-dot" cx="3" cy="4" r="1.7"/><circle class="at-dot" cx="9" cy="6.5" r="1.2"/>
          </pattern>
          <linearGradient id="atShade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset=".22" stop-color="#000" stop-opacity="0"/>
            <stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".24"/>
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="250" rx="128" ry="13" fill="rgba(46,29,20,.16)"/>
        <ellipse cx="160" cy="242" rx="126" ry="17" fill="#FFFCF2" stroke="rgba(46,29,20,.14)"/>
        <ellipse cx="160" cy="240" rx="104" ry="11" fill="none" stroke="rgba(46,29,20,.08)"/>
        <g class="at-cake-scale">
          <g class="at-cake-body">
            ${sponge(202)}${filling(193)}${sponge(159)}${filling(150)}${sponge(116)}
            <rect class="at-cover" x="53" y="110" width="8" height="126" rx="4"/>
            <rect class="at-cover" x="259" y="110" width="8" height="126" rx="4"/>
            <rect x="53" y="110" width="214" height="126" fill="url(#atShade)" pointer-events="none"/>
            ${drips}
            <rect class="at-cover" x="53" y="100" width="214" height="16" rx="8"/>
            <ellipse cx="160" cy="103" rx="96" ry="3.2" fill="#fff" opacity=".35"/>
            <g class="at-deco at-deco--frutas">
              <circle cx="92" cy="96" r="7" fill="#C2264B"/><circle cx="90" cy="94" r="1.8" fill="#fff" opacity=".5"/>
              <circle cx="112" cy="97" r="5" fill="#3D3F8F"/>
              <circle cx="150" cy="95" r="7.5" fill="#D0303F"/><circle cx="148" cy="93" r="2" fill="#fff" opacity=".5"/>
              <circle cx="170" cy="97" r="5" fill="#3D3F8F"/>
              <circle cx="208" cy="96" r="7" fill="#C2264B"/><circle cx="206" cy="94" r="1.8" fill="#fff" opacity=".5"/>
              <path d="M226 98c4-9 14-9 16 0z" fill="#6E9B3E"/>
              <circle cx="234" cy="96" r="5" fill="#3D3F8F"/>
            </g>
            <g class="at-deco at-deco--velas">
              <g transform="translate(128 0)"><rect x="0" y="64" width="7" height="36" rx="2" fill="#F6E7BF"/><rect x="0" y="72" width="7" height="4" fill="#D9A94F"/><rect x="0" y="84" width="7" height="4" fill="#D9A94F"/><path class="at-flame" d="M3.5 48c4 6 5 10 0 14-5-4-4-8 0-14z" fill="#FFB637"/></g>
              <g transform="translate(157 0)"><rect x="0" y="60" width="7" height="40" rx="2" fill="#F6E7BF"/><rect x="0" y="68" width="7" height="4" fill="#C2264B"/><rect x="0" y="80" width="7" height="4" fill="#C2264B"/><path class="at-flame" d="M3.5 44c4 6 5 10 0 14-5-4-4-8 0-14z" fill="#FFB637"/></g>
              <g transform="translate(186 0)"><rect x="0" y="64" width="7" height="36" rx="2" fill="#F6E7BF"/><rect x="0" y="72" width="7" height="4" fill="#D9A94F"/><rect x="0" y="84" width="7" height="4" fill="#D9A94F"/><path class="at-flame" d="M3.5 48c4 6 5 10 0 14-5-4-4-8 0-14z" fill="#FFB637"/></g>
            </g>
            <g class="at-deco at-deco--topper">
              <rect x="241" y="40" width="2.4" height="62" fill="#B98935"/>
              <path d="M242 52c-12-14-30 2-12 16l12 10 12-10c18-14 0-30-12-16z" fill="#D9A94F" stroke="#B98935" stroke-width="1.5"/>
            </g>
            <g class="at-deco at-deco--placa">
              <rect x="157.5" y="70" width="5" height="32" rx="1.5" fill="#B98935"/>
              <rect x="86" y="42" width="148" height="34" rx="9" fill="#FFFDF6" stroke="#D9A94F" stroke-width="2.5"/>
              <text class="at-placa-text" x="160" y="65" text-anchor="middle"></text>
            </g>
            <g class="at-plaque">
              <rect class="at-plaque-bg" x="92" y="158" width="136" height="34" rx="7"/>
              <text class="at-plaque-text" x="160" y="182" text-anchor="middle"></text>
            </g>
          </g>
        </g>
      </svg>`;

    // ---------- Opciones de cada paso (sin precios: el total va al final) ----------
    const optionHTML = (s, opt) => `
      <label class="at-option">
        <input type="radio" name="at-${s.key}" value="${esc(opt.id)}">
        ${s.key === "tamano"
          ? `<span class="at-size-icon" style="--s:${opt.escala}" aria-hidden="true"><i></i></span>`
          : `<span class="at-swatch" style="--c:${opt.color}" aria-hidden="true"></span>`}
        <span class="at-option-text">
          <span class="at-option-name">${esc(opt.label)}</span>
          ${opt.detalle ? `<span class="at-option-detail">${esc(opt.detalle)}</span>` : ""}
        </span>
      </label>`;

    const panelsHTML = STEPS.map((s, i) => {
      if (!s.group) {
        return `
          <div class="at-panel" data-panel="${i}" hidden>
            <h3 class="at-panel-title">${s.title}</h3>
            <label class="at-field">
              <span>¿Para cuándo la necesitas? <small class="at-required">(obligatorio)</small></span>
              <input type="date" id="atFecha" min="${isoDate(new Date())}" required>
              <small class="at-hint" id="atFechaHint">Entregamos de lunes a sábado.</small>
            </label>
            <label class="at-field">
              <span>Mensaje escrito en la torta <small>(opcional, sin costo)</small></span>
              <input type="text" id="atMensaje" maxlength="${A.mensajeMax}" placeholder="Ej: ¡Feliz cumple, Sofi!" autocomplete="off">
              <small class="at-counter" id="atCounter">0/${A.mensajeMax}</small>
            </label>
            <div class="cart-placa at-placa" id="atPlaca">
              <label class="cart-placa-op"><input type="checkbox" name="placa" id="atPlacaMarca" aria-controls="atPlacaCaja"><svg class="cart-placa-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="10" rx="3"/><path d="M7 9h10M12 14v7"/></svg><span>${A.placa.nombre}<small>Máximo ${A.placa.palabras} palabras</small></span><b>+${money(A.placa.precio)}</b><i class="cart-placa-check" aria-hidden="true"></i></label>
              <div class="cart-placa-caja" id="atPlacaCaja" hidden>
                <label class="at-field">
                  <span>¿Qué escribimos en la placa? <small class="at-required">(obligatorio)</small></span>
                  <input type="text" id="atPlacaTexto" maxlength="30" autocomplete="off" placeholder="Ej.: Feliz cumpleaños Ana" aria-describedby="atPlacaCuenta">
                </label>
                <p class="cart-placa-cuenta" id="atPlacaCuenta" aria-live="polite"></p>
              </div>
            </div>
            <div class="at-contacto" id="atContacto">
              <p class="at-contacto-titulo">Tus datos para agendar el pedido</p>
              <div class="at-contacto-grid">
                <label class="at-field">
                  <span>Tu nombre <small class="at-required">(obligatorio)</small></span>
                  <input type="text" id="atNombre" maxlength="80" autocomplete="name">
                </label>
                <label class="at-field">
                  <span>Teléfono <small>(opcional)</small></span>
                  <input type="tel" id="atTelefono" maxlength="20" autocomplete="tel" inputmode="tel" placeholder="+56 9 …">
                </label>
              </div>
              <div class="at-entrega" role="radiogroup" aria-label="Forma de entrega">
                <label><input type="radio" name="atEntrega" value="retiro" checked> Retiro en tienda</label>
                <label><input type="radio" name="atEntrega" value="delivery"> Despacho</label>
              </div>
              <label class="at-field" id="atDireccionCampo" hidden>
                <span>Dirección de despacho <small class="at-required">(obligatorio)</small></span>
                <input type="text" id="atDireccion" maxlength="200" autocomplete="street-address" placeholder="Calle, número, comuna">
              </label>
            </div>
          </div>`;
      }
      return `
        <fieldset class="at-panel" data-panel="${i}"${i === 0 ? "" : " hidden"}>
          <legend class="at-panel-title">${s.title}</legend>
          <div class="at-options${s.key === "tamano" ? " at-options--size" : ""}">
            ${C[s.group].map(opt => optionHTML(s, opt)).join("")}
          </div>
        </fieldset>`;
    }).join("");

    root.innerHTML = `
      <div class="at-preview">
        <div class="at-stage">
          <span class="at-stage-glow" aria-hidden="true"></span>
          ${svg}
          <span class="at-size-badge" id="atSizeBadge" hidden></span>
        </div>
        <div class="at-summary">
          <ul class="at-resumen" id="atResumen"></ul>
          <div class="at-total" id="atTotalBox">
            <span id="atTotalLabel">Tu precio</span>
            <strong id="atTotal" aria-live="polite"></strong>
          </div>
          <p class="at-note" id="atNote"></p>
        </div>
      </div>
      <div class="at-builder">
        <ol class="at-steps">
          ${STEPS.map((s, i) => `
            <li><button type="button" class="at-step" data-step="${i}">
              <span class="at-step-num">${i + 1}</span><span class="at-step-label">${s.nav}</span>
            </button></li>`).join("")}
        </ol>
        <div class="at-progress" aria-hidden="true"><span id="atProgress"></span></div>
        <div class="at-panels">${panelsHTML}</div>
        <div class="at-nav">
          <button type="button" class="at-back" id="atBack">← Atrás</button>
          <span class="at-nav-total" id="atNavTotalWrap" hidden><small>Total</small><b id="atNavTotal"></b></span>
          <button type="button" class="btn btn-primary at-next" id="atNext">Siguiente →</button>
          <button type="button" class="btn btn-primary at-send" id="atSend" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3z"/></svg>
            Enviar pedido por WhatsApp
          </button>
        </div>
        <p class="at-step-hint" id="atStepHint" aria-live="polite"></p>
      </div>`;

    // ---------- Referencias ----------
    const $ = (sel) => root.querySelector(sel);
    const cakeScale = $(".at-cake-scale");
    const cakeBody = $(".at-cake-body");
    const plaque = $(".at-plaque");
    const plaqueText = $(".at-plaque-text");
    const placaDibujo = $(".at-placa-text");
    const totalBox = $("#atTotalBox");
    const totalEl = $("#atTotal");
    const totalLabel = $("#atTotalLabel");
    const noteEl = $("#atNote");
    const navTotalWrap = $("#atNavTotalWrap");
    const navTotal = $("#atNavTotal");
    const resumenEl = $("#atResumen");
    const sizeBadge = $("#atSizeBadge");
    const stepBtns = [...root.querySelectorAll(".at-step")];
    const panels = [...root.querySelectorAll(".at-panel")];
    const backBtn = $("#atBack");
    const nextBtn = $("#atNext");
    const sendBtn = $("#atSend");
    const stepHint = $("#atStepHint");
    const progress = $("#atProgress");
    const mensajeInput = $("#atMensaje");
    const counter = $("#atCounter");
    const fechaInput = $("#atFecha");
    const fechaHint = $("#atFechaHint");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const paint = (sel, color) => root.querySelectorAll(sel).forEach(el => { el.style.fill = color; });
    const darken = (hex, k) => {
      const n = parseInt(hex.slice(1), 16);
      const ch = (v) => Math.max(0, Math.round(v * (1 - k)));
      return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
    };
    const isDark = (hex) => {
      const n = parseInt(hex.slice(1), 16);
      return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) < 110;
    };
    // Mientras no se elige, la capa se ve como un "boceto" en tonos neutros
    const BOCETO = { sponge: "#EADDBF", filling: "#DCC9A2", cover: "#F8F1E3" };

    let shownTotal = 0;
    let totalAnim = null;
    function animateTotal(to) {
      cancelAnimationFrame(totalAnim);
      navTotal.textContent = money(to);
      const from = shownTotal;
      if (reduceMotion || from === 0) { shownTotal = to; totalEl.textContent = money(to); return; }
      const t0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / 420);
        shownTotal = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
        totalEl.textContent = money(shownTotal);
        if (p < 1) totalAnim = requestAnimationFrame(tick);
      };
      totalAnim = requestAnimationFrame(tick);
    }

    function bump() {
      if (reduceMotion) return;
      cakeBody.classList.remove("is-bump");
      void cakeBody.getBoundingClientRect();
      cakeBody.classList.add("is-bump");
    }

    // Los mensajes largos se comprimen para que no se salgan del dibujo
    function ajustarTexto(el, texto, largo, ancho) {
      if (texto.length > largo) {
        el.setAttribute("textLength", ancho);
        el.setAttribute("lengthAdjust", "spacingAndGlyphs");
      } else {
        el.removeAttribute("textLength");
        el.removeAttribute("lengthAdjust");
      }
    }

    function render() {
      const { tamano, bizcocho, relleno, cobertura } = state;
      cakeScale.style.transform = `scale(${tamano ? tamano.escala : 0.88})`;
      const spongeColor = bizcocho ? bizcocho.color : BOCETO.sponge;
      const coverColor = cobertura ? cobertura.color : BOCETO.cover;
      paint(".at-sponge", spongeColor);
      paint(".at-laminas rect", darken(spongeColor.startsWith("#") ? spongeColor : BOCETO.sponge, 0.28));
      root.querySelectorAll(".at-laminas").forEach(g => g.classList.toggle("is-on", !!(bizcocho && bizcocho.laminas)));
      paint(".at-filling", relleno ? relleno.color : BOCETO.filling);
      paint(".at-dot", (relleno && relleno.puntos) || "transparent");
      paint(".at-cover", coverColor);
      root.querySelector(".at-cake").classList.toggle("is-sketch", !bizcocho && !relleno && !cobertura);
      ["frutas", "velas", "topper"].forEach(d => {
        const on = C.extras.some(e => e.deco === d && state.extras.has(e.id));
        root.querySelector(`.at-deco--${d}`).classList.toggle("is-on", on);
      });

      const msg = state.mensaje.trim();
      plaque.classList.toggle("is-on", !!msg);
      plaque.classList.toggle("is-light", isDark(coverColor));
      plaqueText.textContent = msg;
      ajustarTexto(plaqueText, msg, 14, "124");
      const { placa } = state;
      root.querySelector(".at-deco--placa").classList.toggle("is-on", placa.on);
      placaDibujo.textContent = placa.texto;
      ajustarTexto(placaDibujo, placa.texto, 14, "132");
      sizeBadge.hidden = !tamano;
      sizeBadge.textContent = tamano ? tamano.label : "";

      // Resumen: los precios de cada línea aparecen solo con todo completo
      const done = complete();
      const line = (label, value, price) =>
        `<li${value ? "" : ' class="is-empty"'}><span class="at-resumen-label">${label}</span><span class="at-resumen-value">${value || "Por elegir"}</span>${done && price ? `<span class="at-resumen-price">${price}</span>` : ""}</li>`;
      const plus = (opt) => (surcharge(opt) ? "+ " + money(surcharge(opt)) : "");
      const extras = C.extras.filter(e => state.extras.has(e.id));
      resumenEl.innerHTML =
        line("Tamaño", tamano && esc(tamano.label), tamano && money(tamano.precio)) +
        line("Bizcocho", bizcocho && esc(bizcocho.label), plus(bizcocho)) +
        line("Relleno", relleno && esc(relleno.label), plus(relleno)) +
        line("Cobertura", cobertura && esc(cobertura.label), plus(cobertura)) +
        line("Fecha", state.fecha && fechaLarga(state.fecha), "") +
        (msg ? line("Mensaje", `“${esc(msg)}”`, "") : "") +
        extras.map(e => line("Extra", esc(e.label), e.extra ? "+ " + money(e.extra) : "")).join("") +
        (placa.on ? line("Placa", placa.texto ? `“${esc(placa.texto)}”` : "Falta el mensaje", "+ " + money(A.placa.precio)) : "");

      // Total
      totalBox.classList.toggle("is-ready", done);
      navTotalWrap.hidden = !done;
      if (done) {
        totalLabel.textContent = "Precio estimado";
        animateTotal(total());
        noteEl.textContent = "Confirmamos el precio final y la disponibilidad por WhatsApp.";
      } else {
        const falta = missing();
        shownTotal = 0;
        totalLabel.textContent = "Tu precio";
        totalEl.textContent = "Completa los pasos";
        noteEl.textContent = `Te mostramos el precio cuando completes: ${falta.join(", ")}.`;
      }
      sendBtn.disabled = !done || !placaOk() || !contactoOk();
      updateStepsUI();
    }

    // ---------- Pasos ----------
    const stepDone = (i) => (i < 4 ? !!state[STEPS[i].key] : !!state.fecha);
    // Se puede saltar a cualquier paso ya completado o al primero que falta
    const maxReachable = () => { let i = 0; while (i < 4 && stepDone(i)) i++; return i; };

    function updateStepsUI() {
      const reach = maxReachable();
      stepBtns.forEach((b, k) => {
        b.classList.toggle("is-active", k === step);
        b.classList.toggle("is-done", stepDone(k) && k !== step);
        b.disabled = k > reach;
        if (k === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
      progress.style.width = `${(STEPS.filter((_, k) => stepDone(k)).length / STEPS.length) * 100}%`;
      backBtn.hidden = step === 0;
      const last = step === STEPS.length - 1;
      nextBtn.hidden = last;
      sendBtn.hidden = !last;
      nextBtn.disabled = !last && !stepDone(step);
      stepHint.textContent = !last && !stepDone(step) ? "Elige una opción para continuar."
        : last && !state.fecha ? "Elige la fecha de entrega para ver tu precio."
        : last && !placaOk() ? "Escribe el mensaje de la placa, o desmárcala si no la quieres."
        : last && !contactoOk() ? (state.cliente.entrega === "delivery" && state.cliente.nombre.trim().length >= 2
            ? "Escribe la dirección de despacho para enviar tu pedido."
            : "Escribe tu nombre para enviar tu pedido.")
        : "";
    }

    function goTo(i) {
      step = Math.max(0, Math.min(STEPS.length - 1, i));
      panels.forEach((p, k) => { p.hidden = k !== step; });
      const panel = panels[step];
      panel.classList.remove("is-entering");
      void panel.offsetWidth;
      panel.classList.add("is-entering");
      updateStepsUI();
    }

    stepBtns.forEach(b => b.addEventListener("click", () => goTo(Number(b.dataset.step))));
    backBtn.addEventListener("click", () => goTo(step - 1));
    nextBtn.addEventListener("click", () => {
      if (!stepDone(step)) return;
      goTo(step + 1);
      const builder = root.querySelector(".at-builder");
      if (builder.getBoundingClientRect().top < 0) builder.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    });

    // Al elegir una opción con clic o toque, se pasa solo al siguiente paso
    // (tras una pausa breve para ver la torta cambiar). Con el teclado
    // (flechas) no se avanza solo, para poder recorrer las opciones.
    let ultimoToque = 0;
    let avanceTimer = null;
    root.addEventListener("pointerdown", (e) => { if (e.target.closest(".at-option")) ultimoToque = Date.now(); });

    root.addEventListener("change", (e) => {
      const input = e.target;
      if (input.type === "radio") {
        const s = STEPS.find(x => `at-${x.key}` === input.name);
        if (!s) return;
        state[s.key] = C[s.group].find(o => o.id === input.value);
        input.closest(".at-options").querySelectorAll(".at-option").forEach(l => l.classList.toggle("is-checked", l.contains(input)));
        bump();
        render();
        const pasoDeLaOpcion = STEPS.indexOf(s);
        clearTimeout(avanceTimer);
        if (Date.now() - ultimoToque < 1500 && pasoDeLaOpcion === step && step < STEPS.length - 1) {
          avanceTimer = setTimeout(() => { if (step === pasoDeLaOpcion) goTo(step + 1); }, 550);
        }
      } else if (input.type === "checkbox") {
        if (input.checked) state.extras.add(input.value); else state.extras.delete(input.value);
        input.closest(".at-check").classList.toggle("is-checked", input.checked);
        bump();
        render();
      }
    });

    mensajeInput.addEventListener("input", () => {
      state.mensaje = mensajeInput.value;
      counter.textContent = `${mensajeInput.value.length}/${A.mensajeMax}`;
      render();
    });

    // ---------- Placa de chocolate (máximo 3 palabras) ----------
    const placaMarca = $("#atPlacaMarca");
    const placaCampo = $("#atPlacaTexto");
    const placaCuenta = $("#atPlacaCuenta");
    let placaAnterior = "";
    function leerPlaca() {
      const max = A.placa.palabras;
      const palabras = placaCampo.value.trim().split(/\s+/).filter(Boolean);
      if (palabras.length > max) {
        // Al final se corta lo que sobra; en medio del texto se deja como estaba.
        const alFinal = placaCampo.selectionStart === placaCampo.value.length;
        placaCampo.value = alFinal || !placaAnterior ? palabras.slice(0, max).join(" ") : placaAnterior;
      } else if (palabras.length === max && /\s$/.test(placaCampo.value)) {
        placaCampo.value = placaCampo.value.trimEnd();   // no deja empezar una cuarta palabra
      }
      placaAnterior = placaCampo.value;
      const n = Math.min(palabras.length, max);
      placaCuenta.textContent = `${n} de ${max} palabras`;
      placaCuenta.classList.toggle("is-tope", n >= max);
      state.placa = { on: placaMarca.checked, texto: placaCampo.value.replace(/\s+/g, " ").trim() };
      $("#atPlacaCaja").hidden = !placaMarca.checked;
      render();
    }
    placaCampo.addEventListener("input", (e) => { if (!e.isComposing) leerPlaca(); });
    placaCampo.addEventListener("compositionend", leerPlaca);
    $("#atPlaca").addEventListener("change", (e) => {
      e.stopPropagation(); // que no se tome como uno de los extras del panel
      leerPlaca();
      if (e.target === placaMarca) {
        bump();
        if (placaMarca.checked) placaCampo.focus();
      }
    });

    // ---------- Datos de contacto ----------
    const nombreInput = $("#atNombre");
    const telefonoInput = $("#atTelefono");
    const direccionInput = $("#atDireccion");
    const direccionCampo = $("#atDireccionCampo");
    nombreInput.value = state.cliente.nombre || "";
    telefonoInput.value = state.cliente.telefono || "";
    direccionInput.value = state.cliente.direccion || "";
    root.querySelector(`[name=atEntrega][value=${state.cliente.entrega}]`).checked = true;
    direccionCampo.hidden = state.cliente.entrega !== "delivery";
    const guardarCliente = () => {
      try {
        const previo = JSON.parse(localStorage.getItem(DATOS_CLIENTE) || "{}");
        localStorage.setItem(DATOS_CLIENTE, JSON.stringify(Object.assign(previo, state.cliente)));
      } catch (e) { /* modo privado */ }
    };
    $("#atContacto").addEventListener("input", (e) => {
      e.stopPropagation();
      const t = e.target;
      if (t === nombreInput) state.cliente.nombre = t.value;
      else if (t === telefonoInput) state.cliente.telefono = t.value;
      else if (t === direccionInput) state.cliente.direccion = t.value;
      render();
    });
    $("#atContacto").addEventListener("change", (e) => {
      e.stopPropagation(); // que el selector de opciones no lo tome como un paso
      if (e.target.name === "atEntrega") {
        state.cliente.entrega = e.target.value;
        direccionCampo.hidden = state.cliente.entrega !== "delivery";
        render();
      }
      guardarCliente();
    });

    // Anota el pedido en la agenda del panel de GusCake (en segundo plano;
    // si falla, el pedido igual llega por WhatsApp).
    function registrarPedidoWeb(datos) {
      if (!PANEL_CONTENIDO.url) return;
      try {
        fetch(`${PANEL_CONTENIDO.url}/rest/v1/rpc/registrar_pedido_web`, {
          method: "POST",
          keepalive: true,
          headers: { apikey: PANEL_CONTENIDO.key, "Content-Type": "application/json" },
          body: JSON.stringify({ datos }),
        }).catch(() => {});
      } catch (e) { /* sin conexión */ }
    }

    const FECHA_AYUDA = "Entregamos de lunes a sábado.";
    fechaInput.addEventListener("change", () => {
      const v = fechaInput.value;
      fechaHint.classList.remove("is-error");
      fechaHint.textContent = FECHA_AYUDA;
      state.fecha = "";
      if (v) {
        const [y, m, d] = v.split("-").map(Number);
        if (v < isoDate(new Date())) {
          fechaHint.textContent = "La fecha de entrega ya pasó. Elige otra.";
          fechaHint.classList.add("is-error");
          fechaInput.value = "";
        } else if (new Date(y, m - 1, d).getDay() === 0) {
          fechaHint.textContent = "Los domingos no hacemos entregas. Elige otro día, por favor.";
          fechaHint.classList.add("is-error");
          fechaInput.value = "";
        } else if (window.GC_SITIO && GC_SITIO.avisoBloqueo && GC_SITIO.avisoBloqueo(v)) {
          fechaHint.textContent = GC_SITIO.avisoBloqueo(v);
          fechaHint.classList.add("is-error");
          fechaInput.value = "";
        } else if (v < isoDate(minDate)) {
          // Antes del plazo: se explica y se ofrece consultar por WhatsApp.
          const consulta = ["¡Hola! Quiero consultar si alcanzan a preparar esta torta:", "",
            ...["tamano", "bizcocho", "relleno", "cobertura"].filter((k) => state[k]).map((k) => "• " + state[k].label),
            `Para el ${fechaLarga(v)}`].join("\n");
          fechaHint.textContent = `Los pedidos se hacen con al menos ${A.anticipacionHoras} horas de anticipación: desde el ${fechaLarga(isoDate(minDate))}. ¿La necesitas antes? Consúltanos.`;
          fechaHint.classList.add("is-error");
          fechaHint.insertAdjacentHTML("beforeend", `<a class="at-consulta" target="_blank" rel="noopener" href="https://wa.me/${A.whatsapp}?text=${encodeURIComponent(consulta)}">Consultar por WhatsApp</a>`);
        } else {
          state.fecha = v;
        }
      }
      render();
    });

    sendBtn.addEventListener("click", () => {
      if (!complete() || !placaOk() || !contactoOk()) return;
      guardarCliente();
      const { tamano, bizcocho, relleno, cobertura } = state;
      const msg = state.mensaje.trim();
      const nombre = state.cliente.nombre.trim();
      const telefono = state.cliente.telefono.trim();
      const entrega = state.cliente.entrega;
      const direccion = entrega === "delivery" ? state.cliente.direccion.trim() : "";
      const extras = C.extras.filter(e => state.extras.has(e.id));
      const placa = state.placa.on ? state.placa.texto : "";
      const lineas = [
        "¡Hola GusCake! Armé mi torta en la página web 🎂",
        "",
        `• Tamaño: ${tamano.label}`,
        `• Bizcocho: ${bizcocho.label}`,
        `• Relleno: ${relleno.label}`,
        `• Cobertura: ${cobertura.label}`,
        `• Mensaje: ${msg ? `"${msg}"` : "sin mensaje"}`,
        ...(extras.length ? [`• Extras: ${extras.map(e => e.label).join(", ")}`] : []),
        ...(placa ? [`• ${A.placa.nombre}: "${placa}" (+${money(A.placa.precio)})`] : []),
        `• Fecha: ${fechaLarga(state.fecha)}`,
        `• Entrega: ${entrega === "delivery" ? `despacho a ${direccion}` : "retiro en tienda"}`,
        "",
        `Nombre: ${nombre}`,
        ...(telefono ? [`Teléfono: ${telefono}`] : []),
        "",
        `Precio estimado: ${money(total())}`,
        "¿Me confirman la disponibilidad?",
      ];
      registrarPedidoWeb({
        cliente: nombre,
        telefono,
        producto: `Torta armada en la web (${tamano.label})${placa ? `, 1x Placa “${placa}”` : ""}`,
        detalle: [
          `Tamaño: ${tamano.label}`,
          `Bizcocho: ${bizcocho.label}`,
          `Relleno: ${relleno.label}`,
          `Cobertura: ${cobertura.label}`,
          ...(extras.length ? [`Extras: ${extras.map(e => e.label).join(", ")}`] : []),
          `Mensaje en la torta: ${msg ? `"${msg}"` : "sin mensaje"}`,
          ...(placa ? [`1 × ${A.placa.nombre} “${placa}” — ${money(A.placa.precio)}`] : []),
        ].join("\n"),
        fecha: state.fecha,
        entrega,
        direccion,
        total: total(),
        notas: "Precio estimado por la página; confirmar con el cliente.",
        // La placa va como un producto aparte, igual que en la boleta de la portada
        items: [{ slug: "arma-tu-torta", nombre: "Torta armada en la web", opcion: tamano.label, precio: total() - placaPrecio(), cantidad: 1 }]
          .concat(placa ? { slug: "placa", nombre: A.placa.nombre, opcion: "", precio: A.placa.precio, cantidad: 1, nota: placa } : []),
      });
      track("arma_torta_enviar", { currency: "CLP", value: total(), tamano: tamano.label });
      window.open(`https://wa.me/${A.whatsapp}?text=${encodeURIComponent(lineas.join("\n"))}`, "_blank", "noopener");
    });

    goTo(0);
    leerPlaca();
  }
})();
