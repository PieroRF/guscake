// ==========================================================
// GUS CAKE — lógica de vitrina, carrito, formulario y hero
// ==========================================================

//PRODUCTOS//
const PRODUCTS = [
  {
    id: "p1", name: "Alfajor de amor",
    desc: "Finas laminas de hojarasca, rellenas de manjar tradicional, frambuesas naturales y crema chantilly de vainilla.",
    prices: [
      { label: "Torta 04 porciones", price: 15500 },
      { label: "Torta 10 porciones", price: 25500 },
      { label: "Torta 20 porciones", price: 35500 },
    ],
    emoji: "🎂", img: "img/productos/alfajordeamor.jpg", category: "tortas", tag: "Destacado", tagVariant: "destacado"
  },
  {
    id: "p2", name: "Choco Ganache",
    desc: "Bizcocho húmedo de chocolate, relleno de manjar tradicional y ganache bitter.",
    prices: [
      { label: "Torta 04 porciones", price: 16500 },
      { label: "Torta 10 porciones", price: 26500 },
      { label: "Torta 20 porciones", price: 36500 },
    ],
    emoji: "🎂", img: "img/productos/chocoganache.jpg", category: "tortas"
  },
  {
    id: "p3", name: "Manjar nuez",
    desc: "Finas laminas de hojarascas, rellenas de manjar artesanal y nueces molidas.",
    prices: [
      { label: "Torta 04 porciones", price: 15500 },
      { label: "Torta 10 porciones", price: 25500 },
      { label: "Torta 20 porciones", price: 35500 },
    ],
    emoji: "🎂", img: "img/productos/manjarnuez.jpg", category: "tortas"
  },
  {
    id: "p4", name: "Carrot cake",
    desc: "Bizcocho húmedo de zanahoria, relleno de frosting de queso crema de vainilla.",
    prices: [
      { label: "Torta 04 porciones", price: 16500 },
      { label: "Torta 10 porciones", price: 26500 },
      { label: "Torta 20 porciones", price: 36500 },
    ],
    emoji: "🎂", img: "img/productos/carrotcake.jpg", category: "tortas"
  },
  {
    id: "p5", name: "Red velvet",
    desc: "Bizcocho rojo intenso con un toque de cacao, relleno de frosting de queso crema de vainilla.",
    prices: [
      { label: "Torta 04 porciones", price: 16500 },
      { label: "Torta 10 porciones", price: 26500 },
      { label: "Torta 20 porciones", price: 36500 },
    ],
    emoji: "🎂", img: "img/productos/redvelvet.jpg", category: "tortas"
  },
  {
    id: "p6", name: "Pie de limón",
    desc: "Masa sableé rellena de crema de limón, cubierta de merengue suizo.",
    prices: [{ label: "Precio único", price: 22500 }],
    emoji: "🍰", img: "img/productos/piedelimon.jpg", category: "tartas", tag: "Destacado", tagVariant: "destacado"
  },
  {
    id: "p7", name: "Kuchen sureño",
    desc: "Masa sableé rellena de cremoso kuchen de frutos rojos con toques de limón sutil.",
    prices: [{ label: "Precio único", price: 20500 }],
    emoji: "🍰", img: "img/productos/kuchensureño.jpg", category: "tartas"
  },
  {
    id: "p8", name: "Choco Brownie",
    desc: "Bizcocho húmedo de chocolate, cubierto de ganache bitter.",
    prices: [{ label: "Precio único", price: 21500 }],
    emoji: "🍰", img: "img/productos/chocobrownie.jpg", category: "tartas"
  },
  {
    id: "p9", name: "Cheseecake Maracuya",
    desc: "Tarta a base de queso crema de vainilla, cubierta con gel de maracuya.",
    prices: [{ label: "Precio único", price: 28500 }],
    emoji: "🍰", img: "img/productos/cheseecakemaracuya.jpg", category: "tartas"
  },
  {
    id: "p10", name: "Cheseecake Frambuesa",
    desc: "Tarta a base de queso crema de vainilla, cubierta con gel de frambuesa.",
    prices: [{ label: "Precio único", price: 28500 }],
    emoji: "🍰", img: "img/productos/cheseecakeframbuesa.jpg", category: "tartas"
  },
  {
    id: "p19", name: "Mix de tartas",
    desc: "Tartas, cheesecake, pie de limón, brownie y kuchen sureño. Especial para compartir.",
    prices: [{ label: "Precio único", price: 25500 }],
    emoji: "🍰", img: "img/hero-torta-3.jpg", category: "premium"
  },
  {
    id: "p11", name: "Barquillos (06 uds.)",
    desc: "Galleta fina, ligera y crujiente. Rellena de manjar artesanal.",
    prices: [{ label: "Precio único", price: 5500 }],
    emoji: "🍪", img: "img/productos/barquillos.jpg", category: "peque-dulces"
  },
  {
    id: "p12", name: "Alfajor tradicional",
    desc: "Galletas de chocolate Con toques de zeste de naranja, rellenas de manjar tradicional y bañadas en chocalate bitter o blanco.",
    prices: [{ label: "Precio único", price: 2000 }],
    emoji: "🍪", img: "img/productos/alfajortradicional.jpg", category: "peque-dulces"
  },
  {
    id: "p13", name: "Alfajor Maicena",
    desc: "Galletas de maicenas rellenas de manjar Artesanal, cubiertas de coco rallado y espolvoreadas con azúcar flor.",
    prices: [{ label: "Precio único", price: 1900 }],
    emoji: "🍪", img: "img/productos/alfajormaicena.jpg", category: "peque-dulces"
  },
  {
    id: "p14", name: "Alfajor Hojarasca",
    desc: "Discos de hojarascas rellenas de manjar artesanal, cubiertas con coco rallado y espolvoreadas con azúcar flor.",
    prices: [{ label: "Precio único", price: 1700 }],
    emoji: "🍪", img: "img/productos/alfajorhojarasca.jpg", category: "peque-dulces"
  },
  {
    id: "p18", name: "Pastelitos premium",
    desc: "La combinación ideal para compartir: intensos brownies con manjar artesanal, suaves cheesecakes de vainilla y frambuesa, clásicos pies de limón natural y tradicionales suspiros limeños. Pastelería artesanal lista para regalar y disfrutar.",
    prices: [{ label: "Precio único", price: 28500 }],
    emoji: "⭐", img: "img/productos/pastelitospremium.jpg", category: "premium", tag: "Destacado", tagVariant: "destacado"
  },
];

const CATEGORY_LABELS = {
  tortas: "Tortas 🎂",
  tartas: "Tartas 🍰",
  "peque-dulces": "Peque-Dulces 🍪",
  premium: "Dulce variedad",
  navidad: "Navidad 🎄",
};
// "navidad" va primero (temporada). En la planilla se usa la categoría "Navidad".
// Las categorías opcionales solo aparecen si tienen productos visibles:
// al terminar la temporada basta con poner visible = no en esas filas.
const CATEGORY_ORDER = ["navidad", "tortas", "tartas", "premium", "peque-dulces"];
const OPTIONAL_CATEGORIES = ["navidad"];

// ---------- Productos desde Google Sheets ----------
// Para editar productos y precios sin tocar código: pega aquí el enlace CSV
// de la planilla publicada (Archivo → Compartir → Publicar en la web → CSV).
// Si queda vacío, o la planilla no responde, se usa la lista PRODUCTS de arriba.
// Fotos: columna opcional "foto_drive" con el enlace de Google Drive (compartido
// como "Cualquier persona con el enlace"). Si está, se usa esa foto y la de la
// columna "imagen" (carpeta img/productos) queda de respaldo si Drive no carga.
const PRODUCTS_SHEET_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTfpLLzVDhyd1qpwdR8iY_Il7QmbC7cegz5YgQltEQCCL5_w2eHrHusu3BxZbSdGjB4k6GR8oPEue-S/pub?gid=1908333832&single=true&output=csv";

const SHEET_CATEGORIES = {
  "tortas": "tortas",
  "tartas": "tartas",
  "peque-dulces": "peque-dulces",
  "peque dulces": "peque-dulces",
  "dulce variedad": "premium",
  "premium": "premium",
  "navidad": "navidad",
  "navideño": "navidad",
  "navideña": "navidad",
};
const CATEGORY_EMOJI = { tortas: "🎂", tartas: "🍰", "peque-dulces": "🍪", premium: "⭐", navidad: "🎄" };

// ---------- Productos de temporada (cuenta regresiva) ----------
// Los productos de estas categorías se venden solo hasta la fecha indicada:
// su fila de la vitrina lleva el banner "Edición limitada" con la cuenta
// regresiva y, al pasar la fecha, desaparecen solos de la vitrina.
// Un producto también puede tener su propia fecha en la columna "hasta" de
// la planilla (dd/mm/aaaa); esa fecha manda sobre la de su categoría.
// Los meses van de 0 a 11: new Date(2026, 11, 24, …) = 24 de diciembre de 2026.
const SEASON_DEADLINES = {
  navidad: new Date(2026, 11, 24, 23, 59, 59),   // Navidad: hasta el 24 de diciembre, fin del día
};
const productDeadline = (p) => p.until || SEASON_DEADLINES[p.category] || null;

// Quita de la lista los productos cuya fecha ya pasó.
function dropExpiredProducts() {
  const now = Date.now();
  for (let i = PRODUCTS.length - 1; i >= 0; i--) {
    const d = productDeadline(PRODUCTS[i]);
    if (d && d.getTime() <= now) PRODUCTS.splice(i, 1);
  }
}

const pad2 = (n) => String(n).padStart(2, "0");

// Banner "Edición limitada" con el reloj, para la fila de la vitrina
// (usa la fecha más próxima de los productos de esa fila).
function seasonBannerHTML(items, cat) {
  const dates = items.map(productDeadline).filter(Boolean);
  if (!dates.length) return "";
  const d = new Date(Math.min(...dates.map(x => x.getTime())));
  const unit = (key, label) => `<span class="season-unit"><b data-unit="${key}">00</b><small>${label}</small></span>`;
  const sep = `<span class="season-sep" aria-hidden="true">:</span>`;
  return `
    <div class="season-banner" data-deadline="${d.getTime()}">
      <span class="season-ribbon"><i aria-hidden="true">✦</i>Edición limitada<i aria-hidden="true">✦</i></span>
      <div class="season-countdown" role="timer" aria-label="Tiempo que queda de la temporada">
        ${unit("d", "días")}${sep}${unit("h", "horas")}${sep}${unit("m", "min")}${sep}${unit("s", "seg")}
      </div>
    </div>`;
}

// Un solo reloj para toda la página: actualiza los banners cada segundo.
function updateSeasonTimers() {
  const now = Date.now();
  document.querySelectorAll(".season-banner").forEach((b) => {
    const left = Math.max(0, Number(b.dataset.deadline) - now);
    const s = Math.floor(left / 1000);
    const values = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
    b.querySelectorAll("[data-unit]").forEach((el) => {
      const v = pad2(values[el.dataset.unit]);
      if (el.textContent !== v) el.textContent = v;
    });
    b.classList.toggle("is-urgent", left <= 3 * 864e5);
  });
}
setInterval(updateSeasonTimers, 1000);

// Columnas de tamaños que se leen de la planilla: opcion1/precio1 … opcion6/precio6.
// Las que no existan o queden vacías simplemente no se muestran.
const OPTION_NUMBERS = [1, 2, 3, 4, 5, 6];

// Tamaño que aparece elegido al mostrar una tarjeta: el primero que no sea
// una porción individual (p. ej. "Torta 04 porciones"), para que la vitrina siga
// mostrando el precio de la torta entera. La porción queda como botón aparte.
// Se reconoce como porción individual la opción llamada "Porción" (también
// "1 porción", "Porción de torta" o "Trozo de torta"); "Torta 04 porciones" no.
const isSlice = (opt) => /^\s*(1\s+)?(porci[oó]n|trozo)(\s+de\s+torta)?\s*$/i.test(opt.label);
function defaultOption(p) {
  const i = p.prices.findIndex(opt => !isSlice(opt));
  return i < 0 ? 0 : i;
}

// Lector de CSV que respeta comillas (descripciones con comas o saltos de línea).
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

// ---------- Fotos en Google Drive ----------
// Convierte un enlace de Drive (Compartir → Copiar enlace) en una dirección que
// el navegador puede mostrar como imagen. "ancho" es el tamaño máximo en
// píxeles: Google entrega la foto ya achicada, así la página carga rápido.
// Cualquier otro texto (p. ej. "img/productos/x.jpg") se devuelve tal cual.
function fotoNube(url, ancho = 1000) {
  const u = String(url || "").trim();
  if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(u)) return u;
  const id = (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/) || [])[1];
  return id ? `https://lh3.googleusercontent.com/d/${id}=w${ancho}` : "";
}
// Si la foto de Drive no carga, se muestra la foto de respaldo de la carpeta
// (data-respaldo); si tampoco hay, el emoji del producto.
const FOTO_ONERROR = "if(this.dataset.respaldo){this.src=this.dataset.respaldo;this.dataset.respaldo='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}";
// Atributos extra de la foto: la de respaldo y, para Drive, sin "referer"
// (Google a veces rechaza fotos pedidas desde otra página).
const fotoAttrs = (p) =>
  (p.imgRespaldo ? ` data-respaldo="${p.imgRespaldo}"` : "") +
  (/googleusercontent\.com/.test(p.img || "") ? ` referrerpolicy="no-referrer"` : "");

// ---------- Promoción del día (promo.js) ----------
// Solo en las categorías con promoción (PROMO.categorias, en promo.js), cada
// precio pasa a ser el rebajado y el normal queda
// en "regular" (se muestra tachado). Así el carrito, el total, el quiz y el
// mensaje de WhatsApp usan solos el precio con descuento.
// Las ofertas por producto (GC_PROMO.ofertas) mandan sobre la promoción de
// categoría: un producto en oferta usa su propio porcentaje.
function aplicarPromo(list) {
  if (!(window.GC_PROMO && GC_PROMO.hay && GC_PROMO.hay())) return;
  list.forEach(p => {
    const pct = GC_PROMO.pctDe(p);
    if (!(pct > 0)) return;
    (p.prices || []).forEach(opt => {
      if (opt.regular || !(opt.price > 0)) return;   // ya aplicado
      opt.regular = opt.price;
      opt.price = Math.round(opt.price * (1 - pct / 100));
    });
  });
}
// Oferta propia de un producto o de una línea de la boleta (null si no tiene).
const ofertaDe = (x) => (window.GC_PROMO && GC_PROMO.oferta ? GC_PROMO.oferta(x.id) : null);
// Textos de los descuentos que lleva la boleta (para la nota del total y WhatsApp).
function notasDescuento(items, largo) {
  const notas = [];
  const conOferta = items.filter(it => ofertaDe(it));
  const vistos = new Set();
  conOferta.forEach(it => {
    if (vistos.has(it.id)) return;
    vistos.add(it.id);
    const o = ofertaDe(it);
    notas.push(largo ? `oferta ${it.name} −${o.porcentaje}% (${o.hasta})` : `${it.name} −${o.porcentaje}%`);
  });
  if (window.GC_PROMO && GC_PROMO.activa && items.some(it => !ofertaDe(it) && GC_PROMO.aplica(it.category))) {
    notas.push(largo ? `${GC_PROMO.porcentaje}% de descuento en ${GC_PROMO.nombre} (${GC_PROMO.fechasCortas})` : `${GC_PROMO.porcentaje}% de descuento en ${GC_PROMO.nombre}`);
  }
  return notas;
}
function precioVitrina(opt) {
  if (opt.regular && opt.regular > opt.price) {
    return `<s class="promo-antes" aria-label="Precio normal ${clp(opt.regular)}">${clp(opt.regular)}</s><span class="promo-ahora">${clp(opt.price)}</span>`;
  }
  return clp(opt.price);
}

// Convierte cada fila de la planilla al mismo formato que PRODUCTS.
// Las filas sin nombre, sin precio, con categoría desconocida o con
// visible = "no" se ignoran.
function productsFromCSV(text) {
  const [header, ...rows] = parseCSV(text.replace(/^﻿/, ""));
  // Nombre de cada columna (la del enlace de Drive acepta "foto_drive" o "foto drive").
  const names = header.map(h => {
    const t = h.trim().toLowerCase();
    return /^foto[\s_]*drive$/.test(t) ? "foto_drive" : t;
  });
  return productsFromRecords(rows.map(r => {
    const rec = {};
    names.forEach((n, i) => { if (!(n in rec)) rec[n] = r[i]; });
    return rec;
  }));
}

// Convierte registros con las columnas de la planilla (id, nombre, descripcion,
// categoria, imagen, etiqueta, visible, hasta, opcion1/precio1…, foto_drive)
// al formato de PRODUCTS. Lo usan la planilla y el inventario del panel.
function productsFromRecords(records) {
  const get = (r, n) => String(r[n] == null ? "" : r[n]).trim();
  const toPrice = (v) => Number(String(v).replace(/[^\d]/g, ""));
  const rows = records;

  // Si dos filas tienen el mismo id (p. ej. al copiar una fila), se les da
  // uno distinto: el carrito y la foto ampliada buscan los productos por id.
  const usedIds = new Set();
  const uniqueId = (id) => {
    let out = id, n = 2;
    while (usedIds.has(out)) out = `${id}-${n++}`;
    usedIds.add(out);
    return out;
  };
  return rows.map((r, i) => {
    const category = SHEET_CATEGORIES[get(r, "categoria").toLowerCase()];
    // Los tamaños se ordenan de menor a mayor precio, así "Porción"
    // queda primero aunque esté en la columna opcion4.
    const prices = OPTION_NUMBERS
      .map(n => ({ label: get(r, `opcion${n}`) || "Precio único", price: toPrice(get(r, `precio${n}`)) }))
      .filter(p => p.price > 0)
      .sort((a, b) => a.price - b.price);
    const name = get(r, "nombre");
    if (!name || !category || !prices.length || /^no$/i.test(get(r, "visible"))) return null;
    const tag = get(r, "etiqueta");
    const until = parseSheetDate(get(r, "hasta"), true);   // fecha propia de temporada (opcional)
    // Foto: primero la de Drive (foto_drive); la de la carpeta (imagen) queda de respaldo.
    // Si la celda "imagen" está vacía, el respaldo es la foto que el producto
    // (mismo id) tiene en la lista del código.
    const nube = fotoNube(get(r, "foto_drive"));
    const local = get(r, "imagen") || (nube && (PRODUCTS.find(x => x.id === get(r, "id")) || {}).img) || "";
    return {
      ...(until && { until }),
      id: uniqueId(get(r, "id") || `s${i + 1}`),
      name,
      desc: get(r, "descripcion"),
      prices,
      emoji: CATEGORY_EMOJI[category],
      img: nube || local,
      ...(nube && local && { imgRespaldo: local }),
      category,
      // posición en el panel (solo productos del inventario): orden manual de la vitrina
      ...(get(r, "orden") !== "" && { orden: Number(get(r, "orden")) }),
      ...(tag && { tag }),
      ...(/^agotado$/i.test(tag) && { tagVariant: "agotado" }),
      ...(/^destacad[oa]$/i.test(tag) && { tagVariant: "destacado" }),
      ...(/^nuevo$/i.test(tag) && { tagVariant: "nuevo" }),
      ...(/^edici[oó]n limitada$/i.test(tag) && { tagVariant: "limitada" }),
      // "Por encargo" o "Solo por encargo": foto en gris y botón "Encargar" en vez de "Agregar".
      ...(/^(solo )?por encargo$/i.test(tag) && { tagVariant: "encargo" }),
    };
  }).filter(Boolean);
}

// ---------- Productos desde el inventario del panel de Administración ----------
// El pastelero agrega, edita o quita productos en Administración → Inventario
// (base de datos Supabase). Si el inventario no responde o está vacío, la
// vitrina usa la planilla de Google Sheets y, si tampoco, la lista del código.
// Estas dos claves son públicas por diseño: solo permiten LEER los productos
// marcados como visibles.
const INVENTARIO = {
  url: "https://qnouwlstcidixjdqzbpk.supabase.co",
  key: "sb_publishable_UTjz04Yr4UYXg9wlzpcQJQ_FiihhVt8",
};
// Categorías creadas en Administración → Página web → «Nueva categoría».
// Van después de las de siempre y, como Navidad, solo aparecen si tienen
// productos visibles. Si la tabla aún no existe, no pasa nada.
async function registrarCategoriasNuevas(signal) {
  try {
    const res = await fetch(`${INVENTARIO.url}/rest/v1/categorias?select=slug,nombre,emoji&order=orden.asc,creado.asc`, {
      headers: { apikey: INVENTARIO.key }, signal, cache: "no-store",
    });
    if (!res.ok) return;
    (await res.json()).forEach(c => {
      const slug = String(c.slug || "");
      if (!/^[a-z0-9-]{1,40}$/.test(slug) || CATEGORY_ORDER.includes(slug)) return;
      const limpio = t => String(t || "").replace(/[<>&"'`]/g, "").trim();   // se muestra como HTML
      const emoji = limpio(c.emoji);
      CATEGORY_LABELS[slug] = (limpio(c.nombre) || slug) + (emoji ? " " + emoji : "");
      CATEGORY_EMOJI[slug] = emoji || "🍰";
      SHEET_CATEGORIES[slug] = slug;
      CATEGORY_ORDER.push(slug);
      OPTIONAL_CATEGORIES.push(slug);
    });
  } catch (_) { /* sin categorías nuevas */ }
}
// Orden de las categorías y productos que el equipo define en
// Administración → Página web → Productos. Las categorías que no estén en
// la lista quedan al final, en su orden de siempre. En las categorías
// marcadas como «manual», los productos siguen el orden del panel; en las
// demás, van de menor a mayor precio.
const ORDEN_MANUAL = new Set();
async function aplicarOrdenVitrina() {
  const sitio = window.GC_SITIO ? await window.GC_SITIO.contenido : null;
  const filas = sitio && sitio.vitrina;
  if (!filas || !filas.length) return;
  const pos = new Map();
  filas.forEach((f, i) => {
    if (!f.categoria) return;
    pos.set(f.categoria, i);
    if (/^s[ií]$/i.test(f.manual || "")) ORDEN_MANUAL.add(f.categoria);
  });
  const original = CATEGORY_ORDER.slice();
  CATEGORY_ORDER.sort((a, b) => (pos.has(a) ? pos.get(a) : 1000 + original.indexOf(a)) - (pos.has(b) ? pos.get(b) : 1000 + original.indexOf(b)));
}
async function loadProductsFromInventario() {
  if (!INVENTARIO.url) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${INVENTARIO.url}/rest/v1/productos?select=*&visible=eq.true&order=orden.asc,id.asc`, {
      headers: { apikey: INVENTARIO.key }, signal: controller.signal, cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const filas = await res.json();
    await registrarCategoriasNuevas(controller.signal);
    await aplicarOrdenVitrina();
    const list = productsFromRecords(filas.map((p, n) => {
      const rec = {
        id: p.slug, nombre: p.nombre, descripcion: p.descripcion, categoria: p.categoria,
        imagen: p.imagen, etiqueta: p.agotado ? "Agotado" : p.etiqueta, visible: p.visible ? "si" : "no",
        hasta: p.hasta || "", foto_drive: p.foto, orden: String(n),
      };
      (Array.isArray(p.opciones) ? p.opciones : []).slice(0, OPTION_NUMBERS.length).forEach((o, i) => {
        rec[`opcion${i + 1}`] = o.label;
        rec[`precio${i + 1}`] = String(o.price);
      });
      return rec;
    }));
    if (!list.length) return false;
    PRODUCTS.splice(0, PRODUCTS.length, ...list);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

// Contenido que el pastelero edita en Administración → Página web (avisos,
// arma tu torta, banquetería). Devuelve las filas con las mismas columnas que
// tenía la planilla, o null si esa sección aún no existe en el panel o no
// responde (entonces se usa la planilla de Google).
async function leerContenidoPanel(clave) {
  if (!INVENTARIO.url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${INVENTARIO.url}/rest/v1/contenido?clave=eq.${clave}&select=filas`, {
      headers: { apikey: INVENTARIO.key }, signal: controller.signal, cache: "no-store",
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

async function loadProducts() {
  try {
    if (await loadProductsFromInventario()) return;
  } catch (err) {
    console.warn("No se pudo leer el inventario; se usa la planilla.", err);
  }
  await loadProductsFromSheet();
}

async function loadProductsFromSheet() {
  if (!PRODUCTS_SHEET_URL) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(PRODUCTS_SHEET_URL, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = productsFromCSV(await res.text());
    if (list.length) PRODUCTS.splice(0, PRODUCTS.length, ...list);
  } catch (err) {
    console.warn("No se pudo leer la planilla de productos; se usa la lista del código.", err);
  }
}

const FORMATO_CLP = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const clp = (n) => FORMATO_CLP.format(n);

// ---------- Vitrina ----------
const grid = document.getElementById("productGrid");
// Los clics de las tarjetas (tamaño, agregar, ampliar foto) se escuchan en
// toda la vitrina: sirven igual para las filas y para los resultados del buscador.
const vitrinaEl = document.getElementById("vitrina");

// selected: tamaño que aparece elegido al mostrar la tarjeta (por defecto el
// primero). El buscador lo usa para mostrar el tamaño que calza con el filtro.
function cardHTML(p, selected = defaultOption(p)) {
  // Tarjeta "próximamente" (p. ej. "¡Pronto, nuevo box!"): mismo formato que
  // un producto pero sin precio ni botón de compra, solo el anuncio.
  if (p.soon) {
    return `
    <article class="product-card product-card--soon" data-id="${p.id}">
      <div class="product-media">
        <span class="product-tag product-tag--soon">Próximamente</span>
        <img src="${p.img}" alt="${p.name} — próximamente" class="product-photo"${fotoAttrs(p)}
             onerror="${FOTO_ONERROR}">
        <span class="product-emoji-fallback">${p.emoji}</span>
      </div>
      <div class="product-body">
        <h3 class="product-name">${p.name}</h3>
        <p class="product-desc">${p.desc}</p>
        <div class="product-footer">
          <span class="product-soon-cta">Disponible muy pronto</span>
        </div>
      </div>
    </article>
  `;
  }

  const hasOptions = p.prices.length > 1;
  // Botón de cada tamaño. Texto corto (p. ej. "10 porc."); el carrito y el
  // mensaje de WhatsApp usan el nombre completo (data-label).
  const chip = (opt, i) => {
    const shortLabel = isSlice(opt)
      ? "Porción"
      : opt.label.replace(/^Torta\s+0*/i, "").replace(/\s*porciones/i, " porc.");
    return `<button type="button" class="price-chip${isSlice(opt) ? " price-chip--slice" : ""}${i === selected ? " active" : ""}" data-price="${opt.price}"${opt.regular ? ` data-regular="${opt.regular}"` : ""} data-label="${opt.label}">${shortLabel}</button>`;
  };
  // La porción va en su propia fila, debajo de los tamaños de torta entera.
  const sliceChips = p.prices.map((opt, i) => isSlice(opt) ? chip(opt, i) : "").join("");
  const sizeChips = p.prices.map((opt, i) => isSlice(opt) ? "" : chip(opt, i)).join("");
  const priceOptions = hasOptions
    ? `${sizeChips ? `<div class="price-options">${sizeChips}</div>` : ""}
       ${sliceChips ? `<div class="price-options price-options--slice"><span class="price-slice-hint" aria-hidden="true">o individual</span>${sliceChips}</div>` : ""}`
    : "";

  // Producto agotado (misma etiqueta roja "Agotado"): se ve igual que
  // cualquier tarjeta pero con el botón de compra deshabilitado.
  const isAgotado = p.tagVariant === "agotado";
  // Producto "Por encargo": no se vende en el día a día. Foto en gris y, en vez de
  // "Agregar", un botón "Encargar" que lleva al formulario de pedidos especiales (encargos/).
  const isEncargo = p.tagVariant === "encargo";
  const actionBtn = isEncargo
    ? `<a href="encargos/#pedidos" class="encargo-btn" data-encargo="${p.name}">Encargar</a>`
    : `<button class="add-btn${isAgotado ? " add-btn--agotado" : ""}" data-id="${p.id}"${isAgotado ? " disabled" : ""}>${isAgotado ? "Agotado" : "Agregar"}</button>`;

  return `
    <article class="product-card${isAgotado ? " product-card--agotado" : ""}${isEncargo ? " product-card--encargo" : ""}" data-id="${p.id}">
      <div class="product-media">
        ${p.tag ? `<span class="product-tag${p.tagVariant ? ` product-tag--${p.tagVariant}` : ""}">${p.tag}</span>` : ""}
        ${ofertaDe(p) && !isAgotado ? `<span class="product-oferta" title="Oferta ${ofertaDe(p).hasta}">Oferta −${ofertaDe(p).porcentaje}%<small>${ofertaDe(p).hasta}</small></span>` : ""}
        <img src="${p.img}" alt="${p.name}" class="product-photo"${fotoAttrs(p)}
             onerror="${FOTO_ONERROR}">
        <span class="product-emoji-fallback">${p.emoji}</span>
        <span class="product-zoom-hint">
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
      </div>
      <div class="product-body">
        <h3 class="product-name">${p.name}</h3>
        <p class="product-desc">${p.desc}</p>
        ${priceOptions}
        <div class="product-footer">
          <span class="product-price">${precioVitrina(p.prices[selected])}</span>
          ${actionBtn}
        </div>
      </div>
    </article>
  `;
}

function renderGrid() {
  grid.innerHTML = "";
  // Una fila por categoría: el título centrado arriba y los productos
  // desplazándose hacia los lados (ver initProductRows).
  CATEGORY_ORDER.forEach(cat => {
    // Dentro de cada fila, los productos van de menor a mayor precio
    // (se usa el precio del tamaño que aparece elegido, sin contar la porción).
    const items = PRODUCTS.filter(p => p.category === cat)
      .sort(ORDEN_MANUAL.has(cat) && PRODUCTS.every(p => p.orden != null)
        ? (a, b) => a.orden - b.orden
        : (a, b) => a.prices[defaultOption(a)].price - b.prices[defaultOption(b)].price);
    if (!items.length && OPTIONAL_CATEGORIES.includes(cat)) return;
    const section = document.createElement("div");
    section.className = "product-section product-section--" + cat;
    section.id = "fila-" + cat;   // para enlazar directo a una fila (p. ej. #fila-navidad)
    // Todos los títulos llevan la misma animación: el texto "late" y el
    // emoji se balancea. "Dulce variedad" lleva un dulce a cada lado (🍭 y 🍬).
    const [, label, emoji] = (CATEGORY_LABELS[cat] || cat).match(/^(.*?)\s*(\p{Extended_Pictographic}*)$/u);
    const text = `<span class="section-title-text">${label}</span>`;
    const titleContent = cat === "premium"
      ? `<span class="section-title-gem">🍭</span> ${text} <span class="section-title-gem">🍬</span>`
      : cat === "navidad"
      ? `<span class="section-title-gem">🎄</span> ${text} <span class="section-title-gem">🎁</span>`
      : `${text}${emoji ? ` <span class="section-title-gem">${emoji}</span>` : ""}`;
    section.innerHTML = `
      <h3 class="product-section-title">
        <span class="section-title-pill">${titleContent}</span>
      </h3>
      ${seasonBannerHTML(items, cat)}
      <div class="product-grid">
        ${items.length
          ? `<div class="product-track">${items.map(p => cardHTML(p)).join("")}</div>`
          : `<p class="product-empty">Muy pronto vamos a<br>sumar productos acá.</p>`}
      </div>
    `;
    grid.appendChild(section);
  });
}

// ---------- Filas de productos con desplazamiento automático ----------
// Cada fila se desliza sola y de forma continua, alternando el sentido: la
// primera de izquierda a derecha, la segunda de derecha a izquierda, etc.
// El movimiento se hace con transform (no con el scroll nativo), así que en
// el celular no hay saltos al deslizar rápido: el arrastre con el dedo y la
// inercia al soltar los calcula este mismo código. Para que el bucle sea
// infinito, cada fila repite sus productos (copias con aria-hidden).
function initProductRows() {
  const btnLeft = document.getElementById("scrollLeft");
  const btnRight = document.getElementById("scrollRight");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SPEED = 40;        // px por segundo del desplazamiento automático
  const NUDGE = 450;       // ms que dura el avance de una flecha
  const FRICTION = 4;      // qué tan rápido se frena la inercia al soltar
  const RESUME = 2000;     // ms de espera antes de retomar el auto tras tocar
  const DRAG_START = 8;    // px que hay que mover el dedo para empezar a arrastrar
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // pos = cuánto se ha corrido el contenido hacia la izquierda.
  // dir = +1 avanza hacia la izquierda (derecha → izquierda), -1 al revés.
  const rows = [...grid.querySelectorAll(".product-track")].map((track, i) => ({
    track,
    viewport: track.parentElement,
    originals: [...track.querySelectorAll(".product-card")],
    dir: i % 2 === 0 ? -1 : 1,
    setW: 0,
    pos: 0,
    vel: 0,          // velocidad de inercia (px/s) tras soltar el dedo
    nudge: null,
    hover: false,
    drag: null,
    suppressClick: false,
    resumeAt: 0,
  }));

  let step = 0; // ancho de una tarjeta + separación

  // Mide las filas y agrega las copias justas para que el bucle no se corte.
  function layout() {
    rows.forEach((row) => {
      const { track, viewport, originals } = row;
      track.querySelectorAll(".is-clone").forEach((el) => el.remove());
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      step = originals[0].getBoundingClientRect().width + gap;
      row.setW = step * originals.length;
      const copies = Math.ceil((row.setW + viewport.clientWidth) / row.setW);
      for (let c = 0; c < copies; c++) {
        originals.forEach((el) => {
          const clone = el.cloneNode(true);
          clone.classList.add("is-clone");
          clone.setAttribute("aria-hidden", "true");
          clone.querySelectorAll("button").forEach((b) => b.setAttribute("tabindex", "-1"));
          track.appendChild(clone);
        });
      }
      paint(row);
    });
  }

  function paint(row) {
    if (!row.setW) return;
    const x = ((row.pos % row.setW) + row.setW) % row.setW;
    row.track.style.transform = `translate3d(${-x}px, 0, 0)`;
  }

  // ---- Arrastre con el dedo (y con el mouse) + inercia ----
  rows.forEach((row) => {
    const { viewport } = row;

    viewport.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      row.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, pos0: row.pos, active: false,
                   lastX: e.clientX, lastT: performance.now(), v: 0 };
      row.vel = 0;
      row.nudge = null;
    });

    viewport.addEventListener("pointermove", (e) => {
      const d = row.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x0;
      const dy = e.clientY - d.y0;
      if (!d.active) {
        // Movimiento vertical: es la persona bajando por la página, se suelta la fila.
        if (Math.abs(dy) > DRAG_START && Math.abs(dy) > Math.abs(dx)) { row.drag = null; return; }
        if (Math.abs(dx) < DRAG_START) return;
        d.active = true;
        try { viewport.setPointerCapture(e.pointerId); } catch (_) { /* puntero ya liberado */ }
        viewport.classList.add("is-dragging");
      }
      const now = performance.now();
      const dt = Math.max(1, now - d.lastT);
      d.v = 0.8 * ((d.lastX - e.clientX) / dt * 1000) + 0.2 * d.v; // px/s, suavizado
      d.lastX = e.clientX;
      d.lastT = now;
      row.pos = d.pos0 - dx;
      paint(row);
    });

    const end = (e) => {
      const d = row.drag;
      if (!d || d.id !== e.pointerId) return;
      row.drag = null;
      row.resumeAt = performance.now() + RESUME;
      if (!d.active) return;
      viewport.classList.remove("is-dragging");
      // Si el dedo se detuvo antes de soltar, no hay inercia.
      row.vel = performance.now() - d.lastT > 80 ? 0 : Math.max(-3000, Math.min(3000, d.v));
      // Evita que soltar después de arrastrar cuente como clic en una tarjeta.
      row.suppressClick = true;
      setTimeout(() => { row.suppressClick = false; }, 0);
    };
    viewport.addEventListener("pointerup", end);
    viewport.addEventListener("pointercancel", end);
    // Sin esto, arrastrar con el mouse sobre una foto la "levanta" como imagen.
    viewport.addEventListener("dragstart", (e) => e.preventDefault());
    viewport.addEventListener("click", (e) => {
      if (row.suppressClick) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    // Trackpad: deslizar con dos dedos hacia los lados mueve la fila.
    viewport.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      row.pos += e.deltaX;
      row.vel = 0;
      row.nudge = null;
      row.resumeAt = performance.now() + RESUME;
      paint(row);
    }, { passive: false });

    viewport.addEventListener("mouseenter", () => { row.hover = true; });
    viewport.addEventListener("mouseleave", () => { row.hover = false; row.resumeAt = performance.now() + 400; });
  });

  // Flechas: › corre todas las filas un producto hacia la izquierda, ‹ al revés.
  function nudgeAll(sign) {
    if (!step) return;
    const now = performance.now();
    rows.forEach((row) => {
      const base = row.nudge ? row.nudge.to : row.pos;
      row.vel = 0;
      row.nudge = { from: row.pos, to: base + step * sign, start: now };
      row.resumeAt = now + RESUME;
    });
  }
  if (btnLeft) btnLeft.addEventListener("click", () => nudgeAll(-1));
  if (btnRight) btnRight.addEventListener("click", () => nudgeAll(1));

  let last = performance.now();
  let rafId = null;
  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(now - last, 100) / 1000;
    last = now;
    rows.forEach((row) => {
      if (!row.setW || (row.drag && row.drag.active)) return;
      if (row.nudge) {
        const p = Math.min(1, (now - row.nudge.start) / (reduceMotion ? 1 : NUDGE));
        row.pos = row.nudge.from + (row.nudge.to - row.nudge.from) * easeInOut(p);
        if (p >= 1) row.nudge = null;
      } else if (Math.abs(row.vel) > 5) {
        row.pos += row.vel * dt;
        row.vel *= Math.exp(-FRICTION * dt);
      } else if (!reduceMotion && !row.hover && !row.drag && now >= row.resumeAt) {
        row.vel = 0;
        row.pos += SPEED * row.dir * dt;
      } else {
        return;
      }
      // Mantiene pos acotado para no perder precisión con el tiempo.
      if (Math.abs(row.pos) > row.setW * 1000) row.pos %= row.setW;
      paint(row);
    });
  }
  function play() {
    if (rafId === null) { last = performance.now(); rafId = requestAnimationFrame(frame); }
  }
  function halt() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 200);
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? halt() : play()));

  layout();
  play();
}

// ---------- Selección de tamaño/precio ----------
vitrinaEl.addEventListener("click", (e) => {
  const chip = e.target.closest(".price-chip");
  if (!chip) return;
  const card = chip.closest(".product-card");
  card.querySelectorAll(".price-chip").forEach(c => c.classList.remove("active"));
  const pv = window.GC_VISITA && PRODUCTS.find(x => x.id === card.dataset.id);
  if (pv) window.GC_VISITA("producto", pv.name);
  chip.classList.add("active");
  const priceEl = card.querySelector(".product-price");
  priceEl.innerHTML = precioVitrina({ price: Number(chip.dataset.price), regular: Number(chip.dataset.regular) || 0 });
  priceEl.classList.remove("price-pulse");
  void priceEl.offsetWidth; // reinicia la animación aunque se repita
  priceEl.classList.add("price-pulse");
});

// ---------- Carrito ----------
let cartNuevo = null;   // último producto agregado (entra con una animación)
let cart = {}; // { "id::label": { name, label, price, qty, emoji } }
// Los cursos llegan desde cursos-online/ (ver cursos.js): son un archivo PDF, uno por persona.
const esCurso = (it) => /^curso-\d+$/.test(it.id);
// ¿La boleta lleva solo cursos? Entonces no pide fecha, entrega ni placa.
function soloCursos() {
  const items = Object.values(cart);
  return items.length > 0 && items.every(esCurso);
}

function addToCart(key, item, btn) {
  if (window.GC_VISITA && item && item.name) window.GC_VISITA("carrito", item.name);
  if (cart[key]) {
    cart[key].qty += 1;
  } else {
    cart[key] = { ...item, qty: 1 };
    cartNuevo = key;
  }
  renderCart();
  revisarPagoEnLinea();   // así «Pagar ahora» ya está listo al abrir la boleta
  volarAlPedido(btn, item);
  if (btn) {
    if (!btn.style.minWidth) btn.style.minWidth = btn.offsetWidth + "px";   // que no se achique al cambiar el texto
    btn.classList.add("added");
    btn.textContent = "¡Listo!";
    clearTimeout(btn._vuelve);
    btn._vuelve = setTimeout(() => {
      btn.classList.remove("added");
      btn.textContent = "Agregar";
    }, 1300);
  }
}

// ---------- Barra del pedido (abajo) ----------
// Con algo en la boleta queda siempre a la vista: cuántos productos van, el total y «Finalizar pedido».
let avisoBarra = null;
function pintarBarra(unidades, total) {
  const barra = document.getElementById("cartBarra");
  if (!barra) return;   // el navegador guardó la página anterior
  const hay = unidades > 0, texto = unidades === 1 ? "1 producto" : `${unidades} productos`;
  document.documentElement.classList.toggle("con-pedido", hay);
  document.getElementById("cartToggle").classList.toggle("is-lleno", hay);
  document.getElementById("cartBarraN").textContent = unidades;
  document.getElementById("cartBarraTotal").textContent = clp(total);
  if (!avisoBarra) document.getElementById("cartBarraMsg").textContent = texto;
  barra.dataset.texto = texto;
  barra.setAttribute("aria-label", `Finalizar pedido: ${texto}, ${clp(total)}`);
  clearTimeout(barra._oculta);
  if (hay) {
    barra.hidden = false;
    void barra.offsetWidth;   // parte escondida y sube
    barra.classList.add("is-visible");
  } else {
    barra.classList.remove("is-visible");
    barra._oculta = setTimeout(() => { barra.hidden = true; }, 350);
  }
}
// La foto del producto vuela hasta la barra; al llegar, la barra lo confirma.
function volarAlPedido(btn, item) {
  const barra = document.getElementById("cartBarra");
  if (!barra) return;
  const msg = document.getElementById("cartBarraMsg");
  const llegar = () => {
    const nombre = new DOMParser().parseFromString(item.name, "text/html").body.textContent;   // algunos nombres traen &amp;
    clearTimeout(avisoBarra);
    msg.textContent = `✓ ${nombre}`;
    document.getElementById("cartBarraVoz").textContent = `${nombre} agregado. Tu pedido lleva ${barra.dataset.texto}.`;
    barra.classList.add("is-aviso");
    avisoBarra = setTimeout(() => { avisoBarra = null; barra.classList.remove("is-aviso"); msg.textContent = barra.dataset.texto; animarCarrito(msg, SUBE, 220, true); }, 2400);
    animarCarrito(msg, SUBE, 240, true);
    animarCarrito(barra.querySelector(".cart-barra-ico"), [{ transform: "scale(1)" }, { transform: "scale(1.22) rotate(-7deg)" }, { transform: "scale(0.96) rotate(3deg)" }, { transform: "scale(1)" }], 460, true);
    animarCarrito(document.getElementById("cartCount"), [{ transform: "scale(1)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], 320, true);
  };
  const tarjeta = btn && btn.closest(".product-card");
  const foto = tarjeta && tarjeta.querySelector(".product-photo");
  const de = tarjeta && (foto && foto.offsetWidth ? foto : tarjeta.querySelector(".product-media")).getBoundingClientRect();
  if (!de || !de.width || menosMovimiento.matches || !barra.animate) return llegar();
  // La barra puede venir subiendo: se usa el lugar donde va a quedar.
  const icono = barra.querySelector(".cart-barra-ico"), lado = 64;
  const destino = { x: barra.offsetLeft + icono.offsetLeft + icono.offsetWidth / 2, y: barra.offsetTop + icono.offsetTop + icono.offsetHeight / 2 };
  const x0 = de.left + de.width / 2, y0 = Math.min(Math.max(de.top + de.height / 2, 60), innerHeight - 60);
  const vuelo = document.createElement("div"), bola = document.createElement("div");
  vuelo.className = "cart-vuelo";
  vuelo.style.left = `${x0 - lado / 2}px`;
  vuelo.style.top = `${y0 - lado / 2}px`;
  bola.textContent = item.emoji || "🧁";
  if (foto && foto.complete && foto.naturalWidth && foto.offsetWidth) { bola.style.backgroundImage = `url("${(foto.currentSrc || foto.src).replace(/"/g, "%22")}")`; bola.textContent = ""; }
  vuelo.appendChild(bola);
  document.body.appendChild(vuelo);
  // Dos movimientos a la vez (de lado parejo, hacia abajo acelerando) dibujan el arco.
  const ms = 620, dy = destino.y - y0;
  vuelo.animate([{ transform: "translateX(0)" }, { transform: `translateX(${destino.x - x0}px)` }], { duration: ms, easing: "cubic-bezier(0.3, 0, 0.6, 1)", fill: "forwards" });
  const a = bola.animate([
    { transform: "translateY(0) scale(0.6)", opacity: 0, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)" },
    { transform: "translateY(-34px) scale(1.12)", opacity: 1, offset: 0.28, easing: "cubic-bezier(0.55, 0, 0.9, 0.6)" },
    { transform: `translateY(${dy}px) scale(0.34)`, opacity: 0.9 },
  ], { duration: ms, fill: "forwards" });
  a.onfinish = () => { vuelo.remove(); llegar(); };
}

function removeFromCart(key) {
  const item = cart[key];
  if (item) {
    trackEvent("remove_from_cart", { currency: "CLP", value: item.price * item.qty, items: [analyticsItem(item)] });
  }
  delete cart[key];
  renderCart();
}

// Cupón de descuento de la boleta (se valida con el panel).
let cuponCarrito = null;   // {codigo, tipo, valor, minimo}
function descuentoCupon(total) {
  if (!cuponCarrito || total <= 0 || total < (cuponCarrito.minimo || 0)) return 0;
  return cuponCarrito.tipo === "monto" ? Math.min(cuponCarrito.valor, total) : Math.round(total * cuponCarrito.valor / 100);
}
function mensajeCupon(texto, ok) {
  const el = document.getElementById("cartCuponMsg");
  if (!el) return;
  el.textContent = texto;
  el.hidden = !texto;
  el.classList.toggle("is-ok", !!ok);
}
// Despacho elegido en la boleta: null si es retiro. Tarifas en despacho.js.
// {comuna, costo} · {otra: true} = comuna sin tarifa, se evalúa por WhatsApp.
function despachoCarrito() {
  const f = document.getElementById("cartDatos");
  if (!f || soloCursos() || !f.querySelector("[name=entrega][value=delivery]").checked) return null;
  const v = f.elements.comuna.value;
  if (v === "otra") return { otra: true, comuna: f.elements.otra_comuna.value.trim(), costo: 0 };
  return { comuna: v, costo: v ? GC_DESPACHO.tarifa(v) : 0 };
}
// Extra de la boleta: placa con un mensaje personalizado. El precio también está
// en administracion/funcion-pagos.ts y en encargos/arma-tu-torta.js: si lo cambias, cámbialo en los tres.
const PLACA = { precio: 1000, palabras: 3, nombre: "Placa personalizada de chocolate" };
// null = sin placa. {texto, precio}; el texto puede estar vacío mientras lo escriben.
function placaCarrito() {
  const f = document.getElementById("cartDatos");
  const marca = f && f.elements.placa;
  if (!marca || !marca.checked || soloCursos()) return null;
  return { texto: f.elements.placa_texto.value.replace(/\s+/g, " ").trim(), precio: PLACA.precio };
}
// ---------- Animaciones de la boleta ----------
// Solo con la boleta a la vista (salvo «siempre») y si el visitante no pidió menos movimiento.
const SUAVE = "cubic-bezier(0.32, 0.72, 0, 1)";
const SUBE = [{ opacity: 0, transform: "translateY(7px)" }, { opacity: 1, transform: "none" }];
const menosMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
function animarCarrito(el, cuadros, ms, siempre) {
  if (!el || !el.animate || menosMovimiento.matches) return null;
  if (!siempre && !document.getElementById("cartPanel").classList.contains("open")) return null;
  return el.animate(cuadros, { duration: ms, easing: SUAVE });
}
// Abre o cierra un bloque acompañando el alto, para que lo de abajo no salte.
function desplegar(el, ver, alTerminar) {
  const antes = el._cerrando ? false : !el.hidden;
  if (antes === ver) return;
  if (el._anim) { el._anim.onfinish = null; el._anim.cancel(); }
  el._cerrando = !ver;
  el.hidden = false;
  const e = getComputedStyle(el);
  const abierto = { height: el.offsetHeight + "px", opacity: 1, paddingTop: e.paddingTop, paddingBottom: e.paddingBottom, marginBottom: e.marginBottom, overflow: "hidden" };
  const espacio = getComputedStyle(el.parentElement).display === "grid" ? "-12px" : "0px";   // la separación entre campos
  const cerrado = { height: "0px", opacity: 0, paddingTop: "0px", paddingBottom: "0px", marginBottom: espacio, overflow: "hidden" };
  const fin = () => { el._anim = null; el._cerrando = false; el.hidden = !ver; if (alTerminar) alTerminar(); };
  el._anim = animarCarrito(el, ver ? [cerrado, abierto] : [abierto, cerrado], ver ? 300 : 220);
  if (el._anim) el._anim.onfinish = fin; else fin();
}
// Cada producto conserva su fila: al cambiar la cantidad solo se actualizan los
// números, así la foto no parpadea.
function filaCarrito(key, item) {
  const foto = (PRODUCTS.find(x => x.id === item.id) || {}).img;
  const curso = esCurso(item);
  const nombre = curso ? escapeHTML(item.name) : item.name;
  const fila = document.createElement("div");
  fila.className = "cart-item";
  fila.dataset.fila = key;
  fila.innerHTML = `
        <div class="cart-item-foto" aria-hidden="true">${item.emoji}${foto ? `<img src="${foto}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</div>
        <div class="cart-item-name">${nombre} <span class="cart-item-label">${/^precio único$/i.test(item.label) ? "" : item.label}</span></div>
        <button type="button" class="cart-item-remove" data-remove="${key}" aria-label="Quitar ${nombre}" title="Quitar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg></button>
        ${curso ? `<div class="cart-cant cart-cant--pdf"><span hidden></span>Archivo digital</div>` : `<div class="cart-cant" role="group" aria-label="Cantidad de ${nombre}">
          <button type="button" data-cant="-1" data-key="${key}" aria-label="Uno menos">−</button><span></span><button type="button" data-cant="1" data-key="${key}" aria-label="Uno más">+</button>
        </div>`}
        <div class="cart-item-precio"></div>`;
  return fila;
}
function dibujarProductos(lista, keys) {
  const vacia = lista.querySelector(".cart-empty");
  if (vacia) vacia.remove();
  const filas = new Map([...lista.children].filter(f => !f._sale).map(f => [f.dataset.fila, f]));
  keys.forEach(key => {
    const item = cart[key];
    let fila = filas.get(key);
    const nueva = !fila;
    if (nueva) {
      fila = filaCarrito(key, item);
      lista.appendChild(fila);
      if (key === cartNuevo) animarCarrito(fila, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 300);
    }
    filas.delete(key);
    const numero = fila.querySelector(".cart-cant span");
    const antes = Number(numero.textContent);
    const menos = fila.querySelector('[data-cant="-1"]');
    if (menos) menos.disabled = item.qty <= 1;
    fila.querySelector(".cart-item-precio").textContent = clp(item.price * item.qty);
    if (antes === item.qty) return;
    numero.textContent = item.qty;
    // El número entra desde abajo al sumar y desde arriba al restar.
    if (!nueva) animarCarrito(numero, [{ opacity: 0, transform: `translateY(${item.qty > antes ? 9 : -9}px)` }, { opacity: 1, transform: "none" }], 200);
  });
  // Los que ya no están se recogen con suavidad.
  filas.forEach(fila => {
    fila._sale = true;
    fila.style.pointerEvents = "none";
    fila.style.overflow = "hidden";
    const a = animarCarrito(fila, [
      { height: fila.offsetHeight + "px", opacity: 1, transform: "none" },
      { height: "0px", opacity: 0, transform: "translateX(28px)", paddingTop: "0px", paddingBottom: "0px", marginBottom: "-10px" },
    ], 260);
    if (a) a.onfinish = () => fila.remove(); else fila.remove();
  });
}
function renderCart() {
  const cartItems = document.getElementById("cartItems");
  const cartTotal = document.getElementById("cartTotal");
  const cartCount = document.getElementById("cartCount");

  const keys = Object.keys(cart);
  const unidades = keys.reduce((sum, k) => sum + cart[k].qty, 0);
  cartCount.textContent = unidades;
  if (!keys.length) pintarBarra(0, 0);
  document.getElementById("cartSub").textContent = !unidades ? "Aún no agregas productos" : unidades === 1 ? "1 producto" : `${unidades} productos`;
  document.getElementById("cartPanel").classList.toggle("is-vacio", keys.length === 0);
  document.getElementById("cartPanel").classList.toggle("solo-cursos", soloCursos());
  const notaCurso = document.getElementById("cartNotaCurso");
  if (notaCurso) notaCurso.hidden = !keys.some((k) => esCurso(cart[k]));
  guardarCarrito();

  if (keys.length === 0) {
    cartItems.innerHTML = `<div class="cart-empty"><div class="cart-empty-ico" aria-hidden="true">🧁</div><b>Tu boleta está vacía</b>Elige algo rico de la vitrina y aparecerá aquí.<br><button type="button" class="cart-empty-btn" data-cart-cerrar>Ver la vitrina</button></div>`;
    cartTotal.textContent = clp(0);
    return;
  }

  let total = 0;
  keys.forEach(key => { total += cart[key].price * cart[key].qty; });
  dibujarProductos(cartItems, keys);
  cartNuevo = null;
  const desc = descuentoCupon(total);
  const lineaDesc = document.getElementById("cartDescuento");
  if (lineaDesc) {
    lineaDesc.hidden = !desc;
    if (desc) lineaDesc.innerHTML = `Cupón ${cuponCarrito.codigo} <b>−${clp(desc)}</b>`;
  }
  const envio = despachoCarrito();
  const lineaEnvio = document.getElementById("cartDespacho");
  lineaEnvio.hidden = !envio;
  if (envio) {
    lineaEnvio.innerHTML = envio.costo ? `Despacho ${escapeHTML(envio.comuna)} <b>${clp(envio.costo)}</b>` : `Despacho: ${envio.otra ? "por evaluar" : "elige tu comuna"}`;
  }
  const placa = placaCarrito();
  const lineaPlaca = document.getElementById("cartPlaca");
  if (lineaPlaca) {
    lineaPlaca.hidden = !placa;
    if (placa) lineaPlaca.innerHTML = `Placa <b>${clp(placa.precio)}</b>`;
  }
  const lineaSub = document.getElementById("cartSubtotal");
  lineaSub.hidden = !desc && !placa && !(envio && envio.costo);
  lineaSub.innerHTML = `Productos <b>${clp(total)}</b>`;
  const totalFinal = total - desc + (placa ? placa.precio : 0) + (envio ? envio.costo : 0);
  // El total se escribe antes que el resto: si algo del pago falla, el monto igual queda bien.
  // La nota aparece solo si la boleta tiene algún producto con descuento.
  const notas = notasDescuento(keys.map(k => cart[k]), false);
  const totalAntes = cartTotal.dataset.valor;
  cartTotal.dataset.valor = totalFinal;
  pintarBarra(unidades, totalFinal);
  if (totalAntes && Number(totalAntes) !== totalFinal) animarCarrito(cartTotal, [{ opacity: 0.35, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], 220);
  cartTotal.innerHTML = notas.length
    ? `${clp(totalFinal)}<small class="promo-cart-nota">Incluye ${notas.join(" · ")}</small>`
    : clp(totalFinal);
  document.getElementById("cartTotalTxt").textContent = envio && !envio.costo ? "Total sin despacho" : "Total";
  document.getElementById("cartCheckoutTxt").textContent = envio && envio.otra ? "Consultar por WhatsApp" : "Confirmar por WhatsApp";
  mostrarPagoEnLinea();
  if (cuponCarrito && !desc && total < (cuponCarrito.minimo || 0)) mensajeCupon(`El cupón ${cuponCarrito.codigo} aplica en compras desde ${clp(cuponCarrito.minimo)}.`);
  else if (cuponCarrito && desc) mensajeCupon(`Cupón ${cuponCarrito.codigo} aplicado: ${cuponCarrito.tipo === "monto" ? clp(cuponCarrito.valor) : cuponCarrito.valor + "%"} de descuento.`, true);
}

// Botón "Encargar" (productos por encargo): lleva al formulario de pedidos
// especiales de la página de Encargos y deja escrito el producto con el
// tamaño elegido (encargos/encargos.js lee el parámetro "encargo").
vitrinaEl.addEventListener("click", (e) => {
  const link = e.target.closest(".encargo-btn");
  if (!link) return;
  e.preventDefault();
  const chip = link.closest(".product-card").querySelector(".price-chip.active");
  const texto = `Quiero encargar: ${link.dataset.encargo}${chip ? ` (${chip.dataset.label})` : ""}.`;
  document.body.classList.add("is-leaving");
  setTimeout(() => { window.location.href = `encargos/?encargo=${encodeURIComponent(texto)}#pedidos`; }, 320);
});

vitrinaEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".add-btn");
  if (!btn) return;
  const card = btn.closest(".product-card");
  const id = btn.dataset.id;
  const p = PRODUCTS.find(x => x.id === id);
  const activeChip = card.querySelector(".price-chip.active");
  const label = activeChip ? activeChip.dataset.label : p.prices[0].label;
  const price = activeChip ? Number(activeChip.dataset.price) : p.prices[0].price;
  const key = `${id}::${label}`;
  addToCart(key, { id, name: p.name, label, price, emoji: p.emoji, category: p.category }, btn);
  trackEvent("add_to_cart", { currency: "CLP", value: price, items: [analyticsItem({ id, name: p.name, label, price, category: p.category, qty: 1 })] });
});

// ---------- Estadísticas (Google Analytics 4) ----------
// Eventos de comercio electrónico estándar: GA4 los muestra en
// Informes → Monetización → Compras de comercio electrónico.
function trackEvent(name, params) {
  if (typeof gtag === "function") gtag("event", name, params);
}
function analyticsItem(item) {
  return {
    item_id: item.id,
    item_name: item.name,
    item_variant: item.label,
    item_category: (CATEGORY_LABELS[item.category] || item.category || "").replace(/\s*\p{Extended_Pictographic}+/gu, ""),
    price: item.price,
    quantity: item.qty,
  };
}

// ---------- Lightbox (ampliar foto de producto) ----------
const lightbox = document.getElementById("lightbox");
const lightboxOverlay = document.getElementById("lightboxOverlay");
const lightboxClose = document.getElementById("lightboxClose");
const lightboxImg = document.getElementById("lightboxImg");
const lightboxCaption = document.getElementById("lightboxCaption");

function openLightbox(src, name, desc) {
  lightboxImg.src = src;
  lightboxImg.alt = name;
  lightboxCaption.innerHTML =
    `<span class="lightbox-title">${name}</span>` +
    (desc ? `<span class="lightbox-desc">${desc}</span>` : "");
  lightbox.classList.add("open");
  lightboxOverlay.classList.add("open");
  lightboxClose.classList.add("open");
}

function closeLightbox() {
  lightbox.classList.remove("open");
  lightboxOverlay.classList.remove("open");
  lightboxClose.classList.remove("open");
}

vitrinaEl.addEventListener("click", (e) => {
  const photo = e.target.closest(".product-photo");
  if (!photo || photo.style.display === "none") return;
  const card = photo.closest(".product-card");
  const p = card && PRODUCTS.find(x => x.id === card.dataset.id);
  if (p && window.GC_VISITA) window.GC_VISITA("producto", p.name);
  openLightbox(photo.src, p ? p.name : photo.alt, p ? p.desc : "");
});

lightboxOverlay.addEventListener("click", closeLightbox);
lightboxClose.addEventListener("click", closeLightbox);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeLightbox();
});

document.getElementById("cartItems").addEventListener("click", (e) => {
  if (e.target.closest("[data-cart-cerrar]")) {
    closeCart();
    document.getElementById("vitrina").scrollIntoView();
    return;
  }
  // Botones − y + de la cantidad.
  const cant = e.target.closest("[data-cant]");
  if (cant) {
    const { key, cant: paso } = cant.dataset;
    const item = cart[key];
    if (!item) return;
    item.qty = Math.max(1, Math.min(99, item.qty + Number(paso)));
    trackEvent(paso === "1" ? "add_to_cart" : "remove_from_cart", { currency: "CLP", value: item.price, items: [{ ...analyticsItem(item), quantity: 1 }] });
    renderCart();
    // El botón − se apaga al llegar a 1: el foco pasa al botón +.
    const mismo = [...document.querySelectorAll("#cartItems [data-cant]")].find((b) => b.dataset.key === key && b.dataset.cant === paso);
    if (mismo) (mismo.disabled ? mismo.parentElement.querySelector('[data-cant="1"]') : mismo).focus();
    return;
  }
  const btn = e.target.closest("[data-remove]");
  if (!btn) return;
  removeFromCart(btn.dataset.remove);
});

// ---------- Panel del carrito ----------
const cartPanel = document.getElementById("cartPanel");
const cartOverlay = document.getElementById("cartOverlay");

// Mientras la boleta está abierta se detienen los adornos de la página que quedan
// detrás (nieve, brillos): así el panel se desliza sin tirones en el celular.
let aperturaHasta = 0;
let reanudarPagina = null;
let adornosEnPausa = [];
function pausarAdornos() {
  document.documentElement.classList.add("carrito-abierto");   // la miran navidad.js y anonuevo.js
  if (!document.getAnimations || adornosEnPausa.length) return;
  adornosEnPausa = document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.target &&
    a.effect.getTiming().iterations === Infinity && !cartPanel.contains(a.effect.target));
  adornosEnPausa.forEach((a) => a.pause());
}
function reanudarAdornos() {
  document.documentElement.classList.remove("carrito-abierto");
  adornosEnPausa.forEach((a) => { try { a.play(); } catch (e) { /* el adorno ya no está en la página */ } });
  adornosEnPausa = [];
}
function openCart() {
  clearTimeout(reanudarPagina);
  pausarAdornos();
  aperturaHasta = performance.now() + 420;
  cartPanel.classList.add("open");
  cartOverlay.classList.add("open");
  // Los productos y los pasos entran uno tras otro, después de que el panel ya viene deslizándose.
  if (!menosMovimiento.matches && cartPanel.animate) {
    [...document.querySelectorAll("#cartItems > *, #cartDatos > .cart-datos-titulo, .cart-pie")].slice(0, 9).forEach((el, i) =>
      el.animate([{ opacity: 0, transform: "translateX(26px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 90 + i * 45, easing: SUAVE, fill: "backwards" }));
  }
  revisarPagoEnLinea();
}
function closeCart() {
  cartPanel.classList.remove("open");
  cartOverlay.classList.remove("open");
  clearTimeout(reanudarPagina);
  reanudarPagina = setTimeout(reanudarAdornos, 320);
}

document.getElementById("cartToggle").addEventListener("click", openCart);
document.getElementById("cartBarra")?.addEventListener("click", openCart);
document.getElementById("cartClose").addEventListener("click", closeCart);
cartOverlay.addEventListener("click", closeCart);

// ---------- Datos del cliente en la boleta ----------
// Se guardan en este navegador para no tener que escribirlos de nuevo.
const cartDatos = document.getElementById("cartDatos");
const cartDatosError = document.getElementById("cartDatosError");
const DATOS_CLIENTE = "gc_datos_cliente";
const CAMPOS_BOLETA = ["nombres", "apellidos", "correo", "calle", "numero", "comuna", "otra_comuna", "info"];

function fechaISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fechaTexto(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  const t = new Date(a, m - 1, d).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Anticipación mínima de los encargos, contada hasta la apertura del día de entrega. La misma
// regla está en encargos/arma-tu-torta.js y administracion/funcion-pagos.ts (HORAS_ANTICIPACION).
const HORAS_ANTICIPACION = 36, HORA_APERTURA = 9, HORA_CIERRE = 19;
function fechaMinima() {
  const d = new Date(Date.now() + HORAS_ANTICIPACION * 3600e3);
  if (d > new Date(d.getFullYear(), d.getMonth(), d.getDate(), HORA_APERTURA)) d.setDate(d.getDate() + 1);
  return fechaISO(d);
}
// Primer día en que de verdad se entrega: sin domingos ni días bloqueados.
function primeraEntrega() {
  const [a, m, d] = fechaMinima().split("-").map(Number);
  for (let i = 0; i < 120; i++) {
    const x = new Date(a, m - 1, d + i), iso = fechaISO(x);
    if (x.getDay() !== 0 && !(window.GC_SITIO && GC_SITIO.avisoBloqueo && GC_SITIO.avisoBloqueo(iso))) return iso;
  }
  return fechaMinima();
}
const horaCarrito = () => { const h = campoCarrito("hora"); return h && /^\d/.test(h.value) ? h.value : ""; };
function campoCarrito(nombre) { return cartDatos.elements[nombre]; }
function entregaCarrito() { return cartDatos.querySelector("[name=entrega]:checked").value; }
function nombreCarrito() {
  return `${campoCarrito("nombres").value.trim()} ${campoCarrito("apellidos").value.trim()}`.trim();
}
// «Calle 123, Comuna · más información» (así la entiende también el panel).
function direccionCarrito() {
  const v = (n) => campoCarrito(n).value.trim().replace(/\s*·\s*/g, " ");
  const comuna = v("comuna") === "otra" ? v("otra_comuna") : v("comuna");
  const calle = `${v("calle")} ${v("numero")}`.trim();
  return calle ? [calle, comuna].filter(Boolean).join(", ") + (v("info") ? " · " + v("info") : "") : "";
}
function mostrarDireccion() {
  const envio = despachoCarrito();
  desplegar(document.getElementById("cartDir"), !!envio);
  document.getElementById("cartOtraComuna").hidden = !(envio && envio.otra);
  const nota = document.getElementById("cartDirNota");
  nota.hidden = !(envio && envio.otra);
  nota.textContent = "GusCake debe evaluar el despacho a tu comuna. Completa tus datos y envíanos la consulta por WhatsApp: te confirmaremos si llegamos y el valor.";
}
function guardarDatosCliente() {
  try {
    localStorage.setItem(DATOS_CLIENTE, JSON.stringify({
      // «nombre» y «direccion» completos los usan Arma tu torta y Banquetería.
      nombre: nombreCarrito(), telefono: campoCarrito("telefono").value,
      entrega: entregaCarrito(), direccion: direccionCarrito(),
      ...Object.fromEntries(CAMPOS_BOLETA.map((n) => [n, campoCarrito(n).value])),
    }));
  } catch (e) { /* modo privado: no pasa nada */ }
}
(function iniciarDatosCliente() {
  campoCarrito("fecha").min = fechaISO(new Date());   // con menos anticipación se ofrece consultar por WhatsApp
  if (campoCarrito("hora")) {   // falta si el navegador guardó la página anterior
    let horas = "";
    for (let m = HORA_APERTURA * 60; m < HORA_CIERRE * 60; m += 30) {
      const h = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      horas += `<option value="${h}">${h}</option>`;
    }
    campoCarrito("hora").insertAdjacentHTML("beforeend", horas + '<option value="coordinar">Por coordinar</option>');
  }
  campoCarrito("comuna").insertAdjacentHTML("beforeend",
    GC_DESPACHO.COMUNAS.map((c) => `<option value="${c.nombre}">${c.nombre} (+${clp(c.costo)})</option>`).join("") +
    '<option value="otra">Otra comuna (consultar)</option>');
  try {
    const g = JSON.parse(localStorage.getItem(DATOS_CLIENTE) || "{}");
    CAMPOS_BOLETA.forEach((n) => { if (g[n]) campoCarrito(n).value = g[n]; });
    // Nombre guardado antes, o escrito en otra página del sitio: se separa en dos.
    if (g.nombre && g.nombre.trim() !== nombreCarrito()) {
      const partes = g.nombre.trim().split(/\s+/);
      campoCarrito("nombres").value = partes.shift();
      campoCarrito("apellidos").value = partes.join(" ");
    }
    if (g.telefono) campoCarrito("telefono").value = g.telefono;
    if (g.entrega === "delivery") cartDatos.querySelector("[name=entrega][value=delivery]").checked = true;
  } catch (e) { /* datos viejos o dañados: se ignoran */ }
  mostrarDireccion();
})();
// Placa de chocolate: al marcarla se abre el cuadro para escribir (máximo 3 palabras).
(function iniciarPlaca() {
  const marca = campoCarrito("placa"), campo = campoCarrito("placa_texto");
  if (!marca || !campo) return;
  const cuenta = document.getElementById("cartPlacaCuenta");
  document.getElementById("cartPlacaPrecio").textContent = "+" + clp(PLACA.precio);
  let anterior = "";
  const contar = () => {
    const n = campo.value.trim() ? campo.value.trim().split(/\s+/).length : 0;
    cuenta.textContent = `${n} de ${PLACA.palabras} palabras`;
    cuenta.classList.toggle("is-tope", n >= PLACA.palabras);
  };
  const limitar = () => {
    const palabras = campo.value.trim().split(/\s+/);
    if (palabras.length > PLACA.palabras) {
      // Al final se corta lo que sobra; en medio del texto se deja como estaba.
      const alFinal = campo.selectionStart === campo.value.length;
      campo.value = alFinal || !anterior ? palabras.slice(0, PLACA.palabras).join(" ") : anterior;
    } else if (palabras.length === PLACA.palabras && /\s$/.test(campo.value)) {
      campo.value = campo.value.trimEnd();   // no deja empezar una cuarta palabra
    }
    anterior = campo.value;
    contar();
  };
  campo.addEventListener("input", (e) => { if (!e.isComposing) limitar(); });
  campo.addEventListener("compositionend", limitar);
  marca.addEventListener("change", () => {
    mostrarPlaca();
    renderCart();
    if (marca.checked) campo.focus({ preventScroll: true });
  });
  const caja = document.getElementById("cartPlacaCaja");
  window.mostrarPlaca = () => {
    desplegar(caja, marca.checked, () => { if (document.activeElement === campo) caja.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
    limitar();
  };
  mostrarPlaca();
})();
// Botón «Aplicar» del cupón.
(function iniciarCupon() {
  const btn = document.getElementById("cartCuponBtn");
  if (!btn) return;
  const campo = campoCarrito("cupon");
  // El cuadro del cupón está guardado: aparece al tocar «¿Tienes un cupón?».
  const abrir = document.getElementById("cartCuponAbrir");
  const fila = document.getElementById("cartCuponFila");
  abrir.addEventListener("click", () => {
    const ver = fila.hidden;
    if (!ver && cuponCarrito) return;   // con un cupón aplicado queda a la vista
    fila.hidden = !ver;
    abrir.setAttribute("aria-expanded", String(ver));
    if (ver) campo.focus(); else { campo.value = ""; mensajeCupon(""); }
  });
  async function aplicar() {
    const codigo = campo.value.trim().toUpperCase();
    if (!codigo) { cuponCarrito = null; mensajeCupon(""); return renderCart(); }
    if (!window.GC_SITIO || !GC_SITIO.validarCupon) return mensajeCupon("Por ahora no podemos revisar cupones.");
    btn.disabled = true; btn.textContent = "Revisando…";
    const r = await GC_SITIO.validarCupon(codigo);
    btn.disabled = false; btn.textContent = "Aplicar";
    if (!r || r.error || !r.codigo) { cuponCarrito = null; mensajeCupon((r && r.error) || "Ese cupón no es válido."); return renderCart(); }
    cuponCarrito = { codigo: r.codigo, tipo: r.tipo, valor: Number(r.valor) || 0, minimo: Number(r.minimo) || 0 };
    campo.value = r.codigo;
    trackEvent("cupon_aplicado", { cupon: r.codigo });
    renderCart();
  }
  btn.addEventListener("click", aplicar);
  campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aplicar(); } });
  campo.addEventListener("input", () => { if (cuponCarrito && campo.value.trim().toUpperCase() !== cuponCarrito.codigo) { cuponCarrito = null; mensajeCupon(""); renderCart(); } });
})();
cartDatos.addEventListener("change", (e) => {
  if (e.target.name === "cupon") return;
  // Si en «Otra comuna» escriben una que sí tiene tarifa, se elige de la lista.
  if (e.target.name === "otra_comuna") {
    const conocida = GC_DESPACHO.comunaDe("x, " + e.target.value);
    if (conocida) { campoCarrito("comuna").value = conocida; e.target.value = ""; }
  }
  if (["entrega", "comuna", "otra_comuna"].includes(e.target.name)) { mostrarDireccion(); renderCart(); }
  if (e.target.name === "fecha" && e.target.value) {
    const [a, m, d] = e.target.value.split("-").map(Number);
    if (new Date(a, m - 1, d).getDay() === 0) {
      e.target.value = "";
      return errorCarrito("Los domingos no hacemos entregas. Elige otro día.", e.target);
    }
    const bloqueo = window.GC_SITIO && GC_SITIO.avisoBloqueo ? GC_SITIO.avisoBloqueo(e.target.value) : "";
    if (bloqueo) {
      e.target.value = "";
      return errorCarrito(bloqueo, e.target);
    }
    if (e.target.value < fechaMinima()) return errorAnticipacion();
  }
  errorCarrito("");
  guardarDatosCliente();
});
cartDatos.addEventListener("submit", (e) => e.preventDefault());

function errorCarrito(texto, campo) {
  cartDatosError.textContent = texto;
  cartDatosError.hidden = !texto;
  cartDatos.querySelectorAll(".is-error").forEach((x) => x.classList.remove("is-error"));
  if (campo) {
    campo.closest(".cart-campo")?.classList.add("is-error");
    campo.focus();
  }
  return false;
}
// Fecha con menos anticipación que la mínima: se explica y se ofrece consultar por WhatsApp.
function errorAnticipacion(desde) {
  const fecha = campoCarrito("fecha").value;
  if (fecha < fechaISO(new Date())) return errorCarrito("La fecha de entrega ya pasó. Elige otra.", campoCarrito("fecha"));
  errorCarrito(`Los pedidos se hacen con al menos ${HORAS_ANTICIPACION} horas de anticipación: desde el ${fechaTexto(desde || primeraEntrega()).toLowerCase()}. ¿Lo necesitas antes? Consúltanos.`, campoCarrito("fecha"));
  const envio = despachoCarrito(), placa = placaCarrito(), nombre = nombreCarrito();
  const texto = ["¡Hola! Quiero consultar si alcanzan a preparar este pedido:", "",
    ...Object.values(cart).map((it) => `• ${it.qty}x ${it.name} (${it.label})`),
    placa ? `• 1x ${PLACA.nombre}${placa.texto ? ` “${placa.texto}”` : ""}` : null, "",
    `Para el ${fechaTexto(fecha).toLowerCase()}${horaCarrito() ? ` a las ${horaCarrito()}` : ""}`,
    envio ? `Despacho${direccionCarrito() ? ` a ${direccionCarrito()}` : envio.comuna ? ` a ${envio.comuna}` : ""}` : "Retiro en tienda",
    nombre ? `Nombre: ${nombre}` : null].filter((l) => l !== null).join("\n");
  cartDatosError.insertAdjacentHTML("beforeend", `<a class="cart-consulta" target="_blank" rel="noopener" href="https://wa.me/56920679622?text=${encodeURIComponent(texto)}">Consultar por WhatsApp</a>`);
  return false;
}
function validarDatosCarrito() {
  const fecha = campoCarrito("fecha").value;
  const cursos = soloCursos();
  if (campoCarrito("nombres").value.trim().length < 2) return errorCarrito("Escribe tus nombres para agendar el pedido.", campoCarrito("nombres"));
  if (campoCarrito("apellidos").value.trim().length < 2) return errorCarrito("Escribe tus apellidos para agendar el pedido.", campoCarrito("apellidos"));
  if (cursos) { errorCarrito(""); return true; }   // un curso no tiene fecha ni entrega
  if (!fecha) return errorCarrito("Elige la fecha de entrega.", campoCarrito("fecha"));
  if (fecha < fechaMinima()) return errorAnticipacion();
  const bloqueo = window.GC_SITIO && GC_SITIO.avisoBloqueo ? GC_SITIO.avisoBloqueo(fecha) : "";
  if (bloqueo) return errorCarrito(bloqueo, campoCarrito("fecha"));
  if (campoCarrito("hora") && !campoCarrito("hora").value) return errorCarrito("Elige la hora de entrega (o «Por coordinar»).", campoCarrito("hora"));
  const envio = despachoCarrito();
  if (envio) {
    if (campoCarrito("calle").value.trim().length < 2) return errorCarrito("Escribe la calle para el despacho.", campoCarrito("calle"));
    if (!campoCarrito("numero").value.trim()) return errorCarrito("Escribe la numeración (si no tiene, pon S/N).", campoCarrito("numero"));
    if (!envio.comuna) return errorCarrito(envio.otra ? "Escribe tu comuna." : "Elige la comuna de despacho.", campoCarrito(envio.otra ? "otra_comuna" : "comuna"));
  }
  const placa = placaCarrito();
  if (placa && !/[\p{L}\p{N}]/u.test(placa.texto)) return errorCarrito("Escribe el mensaje de la placa, o desmárcala si no la quieres.", campoCarrito("placa_texto"));
  errorCarrito("");
  return true;
}

// Anota el pedido en la agenda del panel de GusCake. Se envía en segundo
// plano (keepalive) y, si falla, el pedido igual llega por WhatsApp.
function registrarPedidoWeb(datos) {
  if (!INVENTARIO.url) return;
  try {
    fetch(`${INVENTARIO.url}/rest/v1/rpc/registrar_pedido_web`, {
      method: "POST",
      keepalive: true,
      headers: { apikey: INVENTARIO.key, "Content-Type": "application/json" },
      body: JSON.stringify({ datos }),
    }).catch(() => {});
  } catch (e) { /* sin conexión: queda el WhatsApp */ }
}

document.getElementById("cartCheckout").addEventListener("click", () => {
  const keys = Object.keys(cart);
  if (keys.length === 0) return;
  if (!validarDatosCarrito()) return;
  guardarDatosCliente();
  const resumen = keys.map(key => {
    const item = cart[key];
    return `${item.qty}x ${item.name} (${item.label})`;
  }).join(", ");
  const items = keys.map(key => cart[key]);
  trackEvent("begin_checkout", {
    currency: "CLP",
    value: items.reduce((sum, it) => sum + it.price * it.qty, 0),
    items: items.map(analyticsItem),
  });
  const subtotalPedido = items.reduce((sum, it) => sum + it.price * it.qty, 0);
  const descuento = descuentoCupon(subtotalPedido);
  const envio = despachoCarrito();
  const costoEnvio = envio ? envio.costo : 0;
  const placa = placaCarrito();
  const totalPedido = subtotalPedido - descuento + (placa ? placa.precio : 0) + costoEnvio;
  const cuponTxt = descuento ? ` — Cupón ${cuponCarrito.codigo}: −${clp(descuento)}` : "";
  const notasPromo = notasDescuento(items, true);
  const promoTxt = notasPromo.length
    ? ` — Con ${notasPromo.join(" y ")}`
    : "";
  const nombre = nombreCarrito();
  const telefono = campoCarrito("telefono").value.trim();
  const cursos = soloCursos();
  const fecha = cursos ? fechaISO(new Date()) : campoCarrito("fecha").value;
  const entrega = cursos ? "retiro" : entregaCarrito();
  const direccion = envio ? direccionCarrito() : "";
  const lineasDatos = [
    `Nombre: ${nombre}`,
    telefono ? `Teléfono: ${telefono}` : "",
    cursos ? "Entrega: archivo PDF por WhatsApp" : `Entrega: ${fechaTexto(fecha)}${horaCarrito() ? ` a las ${horaCarrito()}` : " (hora por coordinar)"}`,
    cursos ? "" : envio ? `Despacho a: ${direccion}` : "Retiro en tienda",
    "",
    envio || descuento || placa ? `Productos: ${clp(subtotalPedido)}` : "",
    descuento ? `Cupón ${cuponCarrito.codigo}: −${clp(descuento)}` : "",
    placa ? `${PLACA.nombre} “${placa.texto}”: ${clp(placa.precio)}` : "",
    costoEnvio ? `Despacho ${envio.comuna}: ${clp(costoEnvio)}` : "",
    envio && envio.otra ? `Total sin despacho: ${clp(totalPedido)}` : `*Total a pagar: ${clp(totalPedido)}*`,
    envio && envio.otra ? `¿Hacen despacho a ${envio.comuna}? ¿Qué valor tendría?` : "",
  ].filter((l, i) => l || i === 4).join("\n");   // el renglón 4 separa los datos de los montos
  registrarPedidoWeb({
    cliente: nombre,
    telefono,
    producto: resumen + (placa ? `, 1x Placa “${placa.texto}”` : ""),
    detalle: items.map(it => `${it.qty} × ${it.name} (${it.label}) — ${clp(it.price * it.qty)}`)
      .concat(placa ? `1 × ${PLACA.nombre} “${placa.texto}” — ${clp(placa.precio)}` : []).join("\n"),
    fecha,
    hora: cursos ? "" : horaCarrito(),
    entrega,
    direccion,
    total: totalPedido,
    costo_despacho: costoEnvio,
    notas: [promoTxt, cuponTxt, envio && envio.otra ? `Despacho a ${envio.comuna} por evaluar: el total no lo incluye.` : ""].filter(Boolean).map(t => t.replace(/^ — /, "")).join("\n"),
    items: items.map(it => ({ slug: it.id, nombre: it.name, opcion: it.label, precio: it.price, cantidad: it.qty }))
      .concat(placa ? { slug: "placa", nombre: PLACA.nombre, opcion: "", precio: placa.precio, cantidad: 1, nota: placa.texto } : []),
    cupon: descuento ? cuponCarrito.codigo : "",
    descuento,
  });
  const mensaje = encodeURIComponent(`Hola! Quiero ${cursos ? "comprar" : "encargar"}: ${resumen}${promoTxt}\n\n${lineasDatos}`);
  window.open(`https://wa.me/56920679622?text=${mensaje}`, "_blank");
});

// ---------- Pago en línea (Flow o Mercado Pago) ----------
// Todo lo decide la función «pagos» de Supabase: si el botón se muestra, la
// primera fecha posible y el monto a cobrar (lo recalcula con los precios del
// panel). En modo prueba solo lo ve quien abre la página con ?pago=CODIGO.
let pagoEnLinea = null;   // {activo, prueba, pasarela, correo, desde, horas}
const CARRITO_GUARDADO = "gc_carrito_pago";
const codigoPrueba = (() => {
  try {
    const url = new URL(location.href);
    const c = url.searchParams.get("pago");
    if (c) {
      sessionStorage.setItem("gc_pago_prueba", c);
      url.searchParams.delete("pago");
      history.replaceState(null, "", url);   // el código no queda a la vista
    }
    return sessionStorage.getItem("gc_pago_prueba") || "";
  } catch (e) { return ""; }
})();
async function llamarPagos(datos) {
  const r = await fetch(`${INVENTARIO.url}/functions/v1/pagos`, {
    method: "POST",
    headers: { apikey: INVENTARIO.key, "Content-Type": "application/json" },
    body: JSON.stringify({ ...datos, codigo: codigoPrueba }),
  });
  return r.json();
}
// Se consulta una vez, al abrir la boleta. Si falla, queda solo WhatsApp.
async function revisarPagoEnLinea() {
  if (pagoEnLinea || !INVENTARIO.url) return;
  pagoEnLinea = { activo: false };
  try { pagoEnLinea = await llamarPagos({ accion: "config" }); } catch (e) { pagoEnLinea = null; return; }
  // Si la respuesta llega mientras el panel se desliza, espera a que termine.
  const falta = aperturaHasta - performance.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  if (pagoEnLinea.activo && Object.keys(cart).length) renderCart();
}
function mostrarPagoEnLinea() {
  const envio = despachoCarrito();
  const cursos = soloCursos();
  // «cursos» lo informa la función «pagos» cuando ya sabe cobrarlos (administracion/funcion-pagos.ts).
  const conCurso = Object.values(cart).some(esCurso);
  const ver = !!(pagoEnLinea && pagoEnLinea.activo && (pagoEnLinea.desde || cursos) && !(envio && envio.otra) && (!conCurso || pagoEnLinea.cursos));
  const pago = document.getElementById("cartPago");
  if (ver && pago.hidden) animarCarrito(pago, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 300);
  pago.hidden = !ver;
  document.getElementById("cartCheckout").classList.toggle("is-segundo", ver);
  document.getElementById("cartPagoNota").hidden = !ver;
  desplegar(document.getElementById("cartCorreo"), !!(ver && pagoEnLinea.correo));   // solo lo pide la pasarela
  const wsp = document.getElementById("cartCheckout");
  if (!ver) return wsp.removeAttribute("aria-label");
  document.getElementById("cartCheckoutTxt").textContent = "WhatsApp";
  wsp.setAttribute("aria-label", "Pedir por WhatsApp");
  document.getElementById("cartPagoNota").innerHTML = (pagoEnLinea.prueba ? "<b>MODO PRUEBA: no se cobra dinero.</b>" : "") +
    `<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg> Al pagar con ${escapeHTML(pagoEnLinea.pasarela || "Mercado Pago")} aceptas los <a href="terminos.html">términos</a>.</span>`;
}
document.getElementById("cartPagar").addEventListener("click", async () => {
  const items = Object.values(cart);
  if (!items.length || !validarDatosCarrito()) return;
  if (campoCarrito("telefono").value.replace(/\D/g, "").length < 8) return errorCarrito(`Para pagar en línea escribe tu teléfono: ${soloCursos() ? "ahí te enviamos el curso por WhatsApp" : "lo usamos para coordinar la entrega"}.`, campoCarrito("telefono"));
  if (pagoEnLinea.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(campoCarrito("correo").value.trim())) {
    return errorCarrito("Para pagar en línea escribe tu correo: ahí te llegará el comprobante del pago.", campoCarrito("correo"));
  }
  if (!soloCursos() && campoCarrito("fecha").value < pagoEnLinea.desde) {
    return errorAnticipacion(pagoEnLinea.desde);
  }
  guardarDatosCliente();
  const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0);
  const descuento = descuentoCupon(subtotal);
  const envio = despachoCarrito();
  const placa = placaCarrito();
  const btn = document.getElementById("cartPagar");
  const txt = document.getElementById("cartPagarTxt");
  const antes = txt.textContent;
  let abriendo = false;
  const listo = () => { btn.disabled = false; btn.classList.remove("is-cargando"); txt.textContent = antes; };
  btn.disabled = true;
  btn.classList.add("is-cargando");
  txt.textContent = "Preparando…";
  try {
    const r = await llamarPagos({
      accion: "crear",
      cliente: nombreCarrito(),
      telefono: campoCarrito("telefono").value.trim(),
      ...(pagoEnLinea.correo && { correo: campoCarrito("correo").value.trim() }),
      fecha: campoCarrito("fecha").value,
      hora: soloCursos() ? "" : horaCarrito(),
      entrega: entregaCarrito(),
      ...(envio && { comuna: envio.comuna, calle: campoCarrito("calle").value, numero: campoCarrito("numero").value, info: campoCarrito("info").value }),
      items: items.map((it) => ({ slug: it.id, nombre: it.name, opcion: it.label, cantidad: it.qty })),
      cupon: descuento ? cuponCarrito.codigo : "",
      ...(placa && { placa: placa.texto }),
      esperado: subtotal - descuento + (placa ? placa.precio : 0) + (envio ? envio.costo : 0),
    });
    if (!r.url) return errorCarrito(r.error || "No pudimos preparar el pago. Intenta de nuevo o escríbenos por WhatsApp.", r.campo && campoCarrito(r.campo));
    if (!pagoEnLinea.prueba) trackEvent("begin_checkout", { currency: "CLP", value: r.total, items: items.map(analyticsItem) });
    // La boleta queda guardada: se recupera si la persona vuelve sin pagar.
    guardarCarrito();
    // El botón sigue «cargando» hasta que se abre la pasarela (o si la persona vuelve atrás).
    abriendo = true;
    window.addEventListener("pageshow", (e) => { if (e.persisted) listo(); }, { once: true });
    setTimeout(listo, 12000);
    location.href = r.url;
  } catch (e) {
    errorCarrito("No pudimos conectar con el pago. Revisa tu conexión o escríbenos por WhatsApp.");
  } finally {
    if (!abriendo) listo();
  }
});
// La boleta se guarda mientras la pestaña está abierta: así no se pierde al visitar
// otra página del sitio (los cursos se agregan desde cursos-online/).
let carritoLeido = false;   // hasta recuperar lo guardado no se escribe encima
function guardarCarrito() {
  if (!carritoLeido) return;
  const placa = placaCarrito();
  try {
    sessionStorage.setItem(CARRITO_GUARDADO, JSON.stringify(Object.values(cart).map((it) => [it.id, it.label, it.qty]).concat(placa && placa.texto ? [["placa", placa.texto, 1]] : [])));
  } catch (e) { /* modo privado */ }
}
window.addEventListener("pagehide", guardarCarrito);
// Vuelve a armar la boleta con los precios de hoy. La página /pago/ la borra
// cuando el pago fue aprobado.
async function recuperarCarrito() {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(CARRITO_GUARDADO) || "[]");
    const cursos = window.GC_SITIO && GC_SITIO.cursos && guardado.some(([id]) => /^curso-/.test(id)) ? await GC_SITIO.cursos() : [];
    const encendida = (s) => !document.documentElement.classList.contains("sin-" + s);
    carritoLeido = true;
    guardado.forEach(([id, label, qty]) => {
      const curso = encendida("cursos") && cursos.find((x) => x.id === id && x.venta);
      if (curso) {
        cart[`${id}::${label}`] = { id, name: curso.nombre, label, price: curso.precio, emoji: "📘", category: "cursos", qty: 1 };
        return;
      }
      if (cart[`${id}::${label}`] || !encendida("catalogo")) return;
      if (id === "placa" && campoCarrito("placa")) {
        campoCarrito("placa").checked = true;
        campoCarrito("placa_texto").value = label;
        return mostrarPlaca();
      }
      const p = PRODUCTS.find((x) => x.id === id);
      const o = p && !p.tagVariant?.match(/agotado|encargo/) && p.prices.find((x) => x.label === label);
      if (o) cart[`${id}::${label}`] = { id, name: p.name, label, price: o.price, emoji: p.emoji, category: p.category, qty };
    });
    if (Object.keys(cart).length) { renderCart(); revisarPagoEnLinea(); }
  } catch (e) { /* sin boleta guardada */ }
  carritoLeido = true;
  // Llegó con «Ver mi carrito» desde otra página: se abre la boleta.
  const url = new URL(location.href);
  if (url.searchParams.has("carrito")) {
    url.searchParams.delete("carrito");
    history.replaceState(null, "", url);
    openCart();
  }
}

// ---------- Mensaje animado de "formulario enviado" ----------
// Se comparte con mayoristas.html (allí hay una copia de esta función).
function showFormSuccess(message) {
  const anterior = document.querySelector(".form-success");
  if (anterior) anterior.remove();

  const overlay = document.createElement("div");
  overlay.className = "form-success";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-live", "assertive");
  overlay.innerHTML = `
    <div class="form-success-card">
      <svg class="form-success-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24"></circle>
        <path d="M14 27l8 8 16-16"></path>
      </svg>
      <p class="form-success-title">¡Formulario enviado correctamente!</p>
      <p class="form-success-text">${message}</p>
      <button type="button" class="btn btn-primary form-success-close">Cerrar</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const cerrar = () => {
    overlay.classList.add("is-closing");
    setTimeout(() => overlay.remove(), 300);
  };
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay || e.target.classList.contains("form-success-close")) cerrar();
  });
  document.addEventListener("keydown", function esc(e) {
    if (e.key === "Escape") {
      cerrar();
      document.removeEventListener("keydown", esc);
    }
  });
  setTimeout(cerrar, 6000);
}

// ---------- Formulario de encargos ----------
// El formulario mayorista vive en mayoristas.html con su propio script,
// pero usa este mismo endpoint de Formspree y correo de destino.
function wireFormspreeForm(formId, okMessage) {
  const form = document.getElementById(formId);
  if (!form) return;
  const note = document.getElementById("formNote");

  form.addEventListener("submit", (e) => {
    e.preventDefault();

    // Honeypot anti-spam: si el campo trampa viene lleno, es un bot -> se descarta.
    if (form.elements._gotcha && form.elements._gotcha.value) return;

    // Ningún campo puede quedar vacío: si falta algo, el navegador
    // muestra el aviso y no se envía.
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const formData = new FormData(form);

    fetch(form.action, {
      method: "POST",
      body: formData,
      headers: { Accept: "application/json" },
    })
      .then((response) => {
        if (response.ok) {
          form.reset();
          showFormSuccess(okMessage);
        } else if (note) {
          note.textContent = "No pudimos enviarlo. Escríbenos directo por WhatsApp, por favor.";
        }
      })
      .catch(() => {
        if (note) note.textContent = "No pudimos enviarlo. Escríbenos directo por WhatsApp, por favor.";
      })
      .finally(() => {
        if (note) setTimeout(() => (note.textContent = ""), 5000);
      });
  });
}

// El formulario de encargos ahora vive en encargos/ (ver encargos/encargos.js).

// ---------- Carrusel de fotos del hero ----------
const HERO_SLIDES = [
  {
    img: "img/hero-torta-1.jpg",           // se usa como "poster" del video (y de respaldo si el video no carga)
    video: "video/alfajor-frambuesa.mp4",  // coloca aquí el archivo; opcional un .webm más liviano abajo
    videoWebm: "",                          // ej: "video/alfajor-frambuesa.webm" (si lo tienes)
    eyebrow: "La más vendida",
    titleHTML: `Alfajor frambuesa<br><span class="accent">Dúo clásico</span>`,
    text: "Delicadas capas de hojarasca rellenas de manjar tradicional, crema de vainilla y frambuesas frescas.",
    caption: "✨ La estrella de la casa ✨",
  },
  {
    img: "img/hero-torta-2.jpg",
    eyebrow: "Bocados premium",
    titleHTML: `Mini pastelitos<br><span class="accent">Bocados elegantes</span>`,
    text: "Selección dulce para regalar momentos inolvidables: pie limón, suspiro limeño, cheesecake y brownie.",
    caption: "Ideal para compartir",
  },
  {
    img: "img/hero-torta-3.jpg",
    eyebrow: "Ideal para compartir",
    titleHTML: `Mix de tartas<br><span class="accent">Equilibrio perfecto</span>`,
    text: "Tartas, cheesecake, pie de limón, brownie y kuchen sureño. Especial para compartir.",
    caption: "Todo en un solo pedido",
  },
];

function initHeroSlider() {
  const track = document.getElementById("heroSlides");
  const dotsWrap = document.getElementById("heroDots");
  const caption = document.getElementById("heroCaption");
  const eyebrow = document.getElementById("heroEyebrow");
  const title = document.getElementById("heroTitle");
  const text = document.getElementById("heroText");
  if (!track || !dotsWrap || !caption || !eyebrow || !title || !text) return;

  track.innerHTML = HERO_SLIDES.map((s, i) => {
    const media = s.video
      ? `<video class="hero-slide-video" poster="${s.img}" muted loop playsinline preload="metadata" aria-label="${s.caption}">
           ${s.videoWebm ? `<source src="${s.videoWebm}" type="video/webm">` : ""}
           <source src="${s.video}" type="video/mp4">
         </video>`
      : `<img class="hero-slide-img" src="${s.img}" alt="${s.caption}" onerror="this.style.display='none';">`;
    return `<div class="hero-slide${i === 0 ? " active" : ""}">${media}</div>`;
  }).join("");

  dotsWrap.innerHTML = HERO_SLIDES.map((_, i) => `
    <button class="hero-dot${i === 0 ? " active" : ""}" aria-label="Ver foto ${i + 1}"></button>
  `).join("");

  const slides = track.querySelectorAll(".hero-slide");
  const dots = dotsWrap.querySelectorAll(".hero-dot");
  const textEls = [eyebrow, title, text, caption];
  let current = 0;

  // ----- videos del hero: reproducir solo el del slide activo -----
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection && navigator.connection.saveData;
  function syncVideos() {
    const paused = document.hidden || reduceMotion || saveData;
    slides.forEach((slide, i) => {
      const v = slide.querySelector(".hero-slide-video");
      if (!v) return;
      if (i === current && !paused) {
        v.play().catch(() => {}); // si el navegador lo bloquea, queda el poster (la foto)
      } else {
        v.pause();
        if (i !== current) { try { v.currentTime = 0; } catch (e) {} }
      }
    });
  }
  document.addEventListener("visibilitychange", syncVideos);

  function goTo(index) {
    slides[current].classList.remove("active");
    dots[current].classList.remove("active");
    current = index;
    slides[current].classList.add("active");
    dots[current].classList.add("active");
    syncVideos();

    // Los textos salen deslizándose hacia arriba y desenfocados; al volver a
    // entrar lo hacen en cascada (etiqueta, título, párrafo y por último la
    // insignia de la foto), en vez del simple fundido de antes.
    textEls.forEach(el => (el.dataset.phase = "out"));
    setTimeout(() => {
      const s = HERO_SLIDES[current];
      eyebrow.textContent = s.eyebrow;
      title.innerHTML = s.titleHTML;
      text.textContent = s.text;
      caption.textContent = s.caption;
      textEls.forEach(el => (el.dataset.phase = "in"));
    }, 260);
  }

  syncVideos();

  // Cada texto (etiqueta, título y párrafo) reserva el alto del más largo de
  // todos los slides. Así la portada mide siempre lo mismo al rotar y no
  // empuja la página hacia arriba o abajo (se notaba en celulares, donde un
  // texto ocupaba una línea más que otro). Se recalcula al cambiar el ancho
  // de la pantalla y cuando terminan de cargar las tipografías.
  const textFields = [
    [eyebrow, (s) => { eyebrow.textContent = s.eyebrow; }],
    [title,   (s) => { title.innerHTML = s.titleHTML; }],
    [text,    (s) => { text.textContent = s.text; }],
  ];
  function lockTextHeights() {
    textFields.forEach(([el, set]) => {
      const saved = el.innerHTML;
      el.style.minHeight = "";
      let max = el.offsetHeight;
      HERO_SLIDES.forEach((s) => { set(s); max = Math.max(max, el.offsetHeight); });
      el.innerHTML = saved;
      el.style.minHeight = max + "px";
    });
  }
  lockTextHeights();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(lockTextHeights);
  let lockTimer;
  window.addEventListener("resize", () => {
    clearTimeout(lockTimer);
    lockTimer = setTimeout(lockTextHeights, 150);
  });

  // El slide del video se muestra medio segundo más que los de foto.
  const DWELL = 4500;
  let timer;
  function scheduleNext() {
    clearTimeout(timer);
    const extra = HERO_SLIDES[current].video ? 500 : 0;
    timer = setTimeout(() => {
      goTo((current + 1) % HERO_SLIDES.length);
      scheduleNext();
    }, DWELL + extra);
  }
  scheduleNext();

  dots.forEach((dot, i) => {
    dot.addEventListener("click", () => {
      goTo(i);
      scheduleNext();
    });
  });
}

// ---------- Menú móvil ----------
const navToggle = document.getElementById("navToggle");
const mobileNav = document.getElementById("mobileNav");

function closeMobileNav() {
  mobileNav.classList.remove("open");
  navToggle.classList.remove("active");
  navToggle.setAttribute("aria-expanded", "false");
}

navToggle.addEventListener("click", () => {
  const isOpen = mobileNav.classList.toggle("open");
  navToggle.classList.toggle("active", isOpen);
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

mobileNav.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", closeMobileNav);
});

// ---------- Aviso "Próximamente" (p. ej. pestaña Cursos online) ----------
function initSoonLinks() {
  let modal;
  const close = () => modal && modal.classList.remove("open");
  document.querySelectorAll(".js-soon").forEach(link => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      if (!modal) {
        modal = document.createElement("div");
        modal.className = "soon-modal";
        modal.innerHTML = `
          <div class="soon-modal-box" role="dialog" aria-modal="true" aria-labelledby="soonTitle">
            <span class="soon-modal-icon">✨</span>
            <h3 id="soonTitle" class="soon-modal-title"></h3>
            <p class="soon-modal-text">¡Próximamente!</p>
            <button type="button" class="btn btn-primary soon-modal-close">Entendido</button>
          </div>`;
        document.body.appendChild(modal);
        modal.addEventListener("click", (ev) => {
          if (ev.target === modal || ev.target.closest(".soon-modal-close")) close();
        });
        document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); });
      }
      modal.querySelector(".soon-modal-title").textContent = link.dataset.soon || "";
      modal.classList.add("open");
      modal.querySelector(".soon-modal-close").focus();
    });
  });
}
initSoonLinks();

// ---------- Animaciones al hacer scroll ----------
function initScrollReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    items.forEach(el => el.classList.add("in-view"));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });

  items.forEach(el => observer.observe(el));

  // red de seguridad: si algo impide que la animación se dispare
  // (bloqueadores, navegadores raros), el contenido igual aparece.
  setTimeout(() => {
    items.forEach(el => el.classList.add("in-view"));
  }, 1800);
}

// ---------- Transición animada entre páginas ----------
// Al ir a otra página del sitio (p. ej. "Precios Mayoristas"), la página
// actual se desvanece antes de navegar y la siguiente entra con un fundido.
function initPageTransitions() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Si se vuelve con el botón "atrás", limpia el estado de salida.
  window.addEventListener("pageshow", () => document.body.classList.remove("is-leaving"));
  if (reduceMotion) return;

  document.querySelectorAll("a[href]").forEach((link) => {
    const href = link.getAttribute("href");
    const distintaPagina =
      href &&
      !href.startsWith("#") &&
      !link.target &&
      link.origin === window.location.origin &&
      link.pathname !== window.location.pathname;
    if (!distintaPagina) return;

    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      document.body.classList.add("is-leaving");
      setTimeout(() => { window.location.href = link.href; }, 320);
    });
  });
}

// ---------- Reseñas (Instagram / TikTok) ----------
// La lista de reseñas está en resenas.js (TESTIMONIOS): para agregar, cambiar
// o quitar una reseña se edita solo ese archivo. Si no se pudiera cargar,
// la sección muestra el aviso de "muy pronto" en vez de fallar.
const LISTA_RESENAS = typeof TESTIMONIOS !== "undefined" && Array.isArray(TESTIMONIOS) ? TESTIMONIOS : [];

const RESENA_ICONOS = {
  instagram: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="17.3" cy="6.7" r="1.1" fill="currentColor"/>
  </svg>`,
  tiktok: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M14.7 3v10.2a3.3 3.3 0 1 1-2.9-3.28" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M14.7 3c.35 2.7 2.1 4.3 4.6 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
};

function testimonioCardHTML(t, i, esClon) {
  // Sello de la red social bien grande, sobresaliendo arriba de la tarjeta
  // (mismo truco visual que la insignia "100% artesanal" del chef).
  return `
    <article class="resena-card" style="--i:${i}"${esClon ? ' aria-hidden="true"' : ""}>
      <span class="resena-badge resena-badge--${t.red}" aria-hidden="true">${RESENA_ICONOS[t.red] || ""}</span>
      <p class="resena-texto">${t.texto}</p>
      ${t.link
        ? `<a class="resena-autor" href="${t.link}" target="_blank" rel="noopener"${esClon ? ' tabindex="-1"' : ""}>${t.autor}</a>`
        : `<span class="resena-autor">${t.autor}</span>`}
    </article>
  `;
}

function renderTestimonios() {
  const track = document.getElementById("resenasTrack");
  if (!track) return;

  if (!LISTA_RESENAS.length) {
    track.classList.add("resenas-track--empty");
    track.innerHTML = `<p class="resenas-empty">Muy pronto vamos a compartir aquí las reseñas de nuestra comunidad en Instagram y TikTok.</p>`;
    return;
  }

  // El set de tarjetas se dibuja dos veces (la segunda copia va oculta a
  // lectores de pantalla) para que el desplazamiento lateral automático sea
  // infinito y sin cortes, en vez de acumularse hacia abajo.
  const real = LISTA_RESENAS.map((t, i) => testimonioCardHTML(t, i, false)).join("");
  const clon = LISTA_RESENAS.map((t, i) => testimonioCardHTML(t, i, true)).join("");
  track.innerHTML = real + clon;
  // La velocidad se ajusta sola según cuántas reseñas haya (~5s por tarjeta).
  track.style.setProperty("--marquee-duration", `${LISTA_RESENAS.length * 5}s`);
}

// ---------- Splash de bienvenida ----------
// El overlay se desvanece por CSS; aquí solo se quita del DOM al terminar.
// Al terminar avisa con el evento "gc:splashdone" (lo usa el anuncio emergente).
(function initSplash() {
  const splash = document.getElementById("splash");
  const done = () => {
    if (window.__splashDone) return;
    window.__splashDone = true;
    window.dispatchEvent(new Event("gc:splashdone"));
  };
  // Sin splash (ya se vio en esta visita): se avisa de inmediato.
  if (!splash || document.documentElement.classList.contains("no-splash")) {
    if (splash) splash.remove();
    done();
    return;
  }
  const remove = () => { splash.remove(); done(); };
  splash.addEventListener("animationend", (e) => {
    if (e.target === splash && e.animationName === "splashOut") remove();
  });
  setTimeout(remove, 3900); // respaldo por si no dispara animationend
})();

// Fechas de la planilla (dd/mm/aaaa o aaaa-mm-dd).
function parseSheetDate(v, endOfDay) {
  const s = (v || "").trim();
  if (!s) return null;
  let d, m, y;
  let match = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);   // dd/mm/aaaa
  if (match) [, d, m, y] = match;
  else if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, m, d] = match; // aaaa-mm-dd
  else return null;
  y = Number(y) < 100 ? 2000 + Number(y) : Number(y);
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d);
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Buscador y filtros de la vitrina ----------
// El buscador y el botón "Filtrar" van en la misma línea del título. Los
// filtros (categoría y precio) se eligen en un panel desplegable y se aplican
// al instante. Mientras no hay búsqueda ni filtros, se ven las filas en
// movimiento; al usarlos, las filas se cambian por una grilla de resultados.
const PRICE_RANGES = {
  "todos":      { label: "",                 test: () => true },
  "hasta-5000": { label: "Hasta $5.000",     test: (p) => p <= 5000 },
  "5000-20000": { label: "$5.000 a $20.000", test: (p) => p > 5000 && p <= 20000 },
  "mas-20000":  { label: "Más de $20.000",   test: (p) => p > 20000 },
};
const normalizeText = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function initVitrinaFilters() {
  const vitrina = document.getElementById("vitrina");
  const search = document.getElementById("productSearch");
  const toggle = document.getElementById("filterToggle");
  const panel = document.getElementById("filterPanel");
  const badge = document.getElementById("filterBadge");
  const catWrap = document.getElementById("productFilters");
  const priceWrap = document.getElementById("priceFilter");
  const results = document.getElementById("productResults");
  if (!vitrina || !search || !toggle || !panel || !catWrap || !priceWrap || !results) return;

  // Categorías: "Todo", una por categoría con productos y, si existen
  // productos con esas etiquetas, "Nuevos" y "Edición limitada".
  const chips = [{ key: "todo", label: "Todo" }]
    .concat(CATEGORY_ORDER
      .filter(cat => PRODUCTS.some(p => p.category === cat))
      .map(cat => ({ key: "cat:" + cat, label: cat === "premium" ? "Dulce variedad 🍭" : (CATEGORY_LABELS[cat] || cat) })));
  if (PRODUCTS.some(p => p.tagVariant === "nuevo")) chips.push({ key: "tag:nuevo", label: "✨ Nuevos" });
  const isLimited = (p) => p.tagVariant === "limitada" || Boolean(productDeadline(p));
  if (PRODUCTS.some(isLimited)) chips.push({ key: "tag:limitada", label: "⏳ Edición limitada" });
  catWrap.innerHTML = chips.map((c, i) =>
    `<button type="button" class="filter-chip${i === 0 ? " is-active" : ""}" data-filter="${c.key}" aria-pressed="${i === 0}">${c.label}</button>`
  ).join("");

  let category = "todo";
  let price = "todos";

  const selectChip = (wrap, chip) => wrap.querySelectorAll(".filter-chip").forEach(b => {
    b.classList.toggle("is-active", b === chip);
    b.setAttribute("aria-pressed", String(b === chip));
  });

  function apply() {
    const q = normalizeText(search.value.trim());
    const activeCount = (category !== "todo") + (price !== "todos");
    badge.hidden = !activeCount;
    badge.textContent = activeCount;
    toggle.classList.toggle("has-filters", activeCount > 0);

    const filtering = Boolean(q || activeCount);
    vitrina.classList.toggle("is-filtering", filtering);
    grid.hidden = filtering;
    results.hidden = !filtering;
    if (!filtering) { results.innerHTML = ""; return; }

    const words = q.split(/\s+/).filter(Boolean);
    // Un producto entra si CUALQUIERA de sus tamaños está en el rango de precio
    // (ej. "Más de $20.000" incluye las tortas de 10 y 20 porciones). En la
    // tarjeta queda elegido el primer tamaño que calza, con su precio.
    const list = PRODUCTS.map(p => {
      if (category.startsWith("cat:") && p.category !== category.slice(4)) return null;
      if (category === "tag:limitada" ? !isLimited(p) : category.startsWith("tag:") && p.tagVariant !== category.slice(4)) return null;
      const selected = price === "todos"
        ? defaultOption(p)
        : p.prices.findIndex(x => PRICE_RANGES[price].test(x.price));
      if (selected < 0) return null;
      const haystack = normalizeText(`${p.name} ${p.desc} ${CATEGORY_LABELS[p.category] || ""} ${p.tag || ""}`);
      if (!words.every(w => haystack.includes(w))) return null;
      return { p, selected };
    }).filter(Boolean)
      .sort((a, b) => a.p.prices[a.selected].price - b.p.prices[b.selected].price);

    // Resumen de lo que se está viendo, con cada filtro removible por separado.
    const tags = [];
    if (q) tags.push(`<button type="button" class="results-tag" data-clear="search">“${escapeHTML(search.value.trim())}” ✕</button>`);
    if (category !== "todo") tags.push(`<button type="button" class="results-tag" data-clear="category">${catWrap.querySelector(".is-active").textContent} ✕</button>`);
    if (price !== "todos") tags.push(`<button type="button" class="results-tag" data-clear="price">${PRICE_RANGES[price].label} ✕</button>`);

    results.innerHTML = `
      <div class="results-head">
        <span class="results-count">${list.length} ${list.length === 1 ? "producto" : "productos"}</span>
        ${tags.join("")}
        <button type="button" class="results-clear" data-clear="all">Ver todo</button>
      </div>
      ${list.length
        ? `<div class="results-grid">${list.map(r => cardHTML(r.p, r.selected)).join("")}</div>`
        : `<p class="product-empty">No encontramos productos con esa búsqueda.<br>Prueba con otra palabra o quita algún filtro.</p>`}`;
  }

  function clear(what) {
    if (what === "search" || what === "all") search.value = "";
    if (what === "category" || what === "all") { category = "todo"; selectChip(catWrap, catWrap.querySelector(".filter-chip")); }
    if (what === "price" || what === "all") { price = "todos"; selectChip(priceWrap, priceWrap.querySelector(".filter-chip")); }
    apply();
  }

  // Panel desplegable
  function openPanel(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-open", open);
  }
  toggle.addEventListener("click", () => openPanel(panel.hidden));
  document.getElementById("filterDone").addEventListener("click", () => openPanel(false));
  document.getElementById("filterReset").addEventListener("click", () => { clear("category"); clear("price"); });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !toggle.contains(e.target)) openPanel(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { openPanel(false); toggle.focus(); }
  });

  catWrap.addEventListener("click", (e) => {
    const chip = e.target.closest(".filter-chip");
    if (!chip) return;
    category = chip.dataset.filter;
    selectChip(catWrap, chip);
    apply();
  });
  priceWrap.addEventListener("click", (e) => {
    const chip = e.target.closest(".filter-chip");
    if (!chip) return;
    price = chip.dataset.price;
    selectChip(priceWrap, chip);
    apply();
  });

  let typing;
  search.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(apply, 150); });
  results.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-clear]");
    if (btn) clear(btn.dataset.clear);
  });
}

// ---------- Init ----------
document.getElementById("year").textContent = new Date().getFullYear();
initPageTransitions();
renderCart();
renderTestimonios();
initScrollReveal();
initHeroSlider();
// La vitrina se dibuja de inmediato (invisible) con la lista del código, para
// que ya ocupe su espacio y la página no salte cuando llegue la planilla.
// Al responder la planilla se rellena con los productos actualizados.
dropExpiredProducts();
aplicarPromo(PRODUCTS);
renderGrid();
grid.classList.add("is-loading");
const promoLista = (window.GC_PROMO && GC_PROMO.listo) || Promise.resolve();
Promise.all([loadProducts().catch(() => {}), promoLista.catch(() => {})]).then(() => {
  dropExpiredProducts();
  aplicarPromo(PRODUCTS);
  renderGrid();
  updateSeasonTimers();
  grid.classList.remove("is-loading");
  initProductRows();
  initVitrinaFilters();
  // Aviso para otros scripts (quiz.js) de que la lista de productos ya es la definitiva.
  window.__gcProductsReady = true;
  window.dispatchEvent(new Event("gc:products"));
  datosGoogleProductos();
  recuperarCarrito();
});

// ---------- Datos estructurados de los productos (para Google) ----------
// Cada producto de la vitrina con su precio en pesos y si está disponible.
// Google lee este bloque y puede mostrar el precio en los resultados.
function datosGoogleProductos() {
  try {
    const base = "https://guscake.cl/";
    const abs = (u) => (!u ? "" : /^https?:\/\//i.test(u) ? u : base + String(u).replace(/^\.?\//, ""));
    const items = PRODUCTS
      .filter((p) => p && p.name && p.prices && p.prices.length && !p.soon)
      .map((p) => {
        const precios = p.prices.map((o) => Math.round(Number(o.price) || 0)).filter((n) => n > 0);
        if (!precios.length) return null;
        const disponibilidad = p.tagVariant === "agotado" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock";
        const oferta = precios.length > 1
          ? { "@type": "AggregateOffer", priceCurrency: "CLP", lowPrice: Math.min(...precios), highPrice: Math.max(...precios), offerCount: precios.length, availability: disponibilidad }
          : { "@type": "Offer", priceCurrency: "CLP", price: precios[0], availability: disponibilidad, url: base + "#vitrina" };
        oferta.seller = { "@id": base + "#negocio" };
        return {
          "@type": "Product",
          name: p.name,
          description: p.desc || ("Pastelería artesanal GusCake: " + p.name),
          image: abs(p.img) || base + "img/og-image.png",
          brand: { "@type": "Brand", name: "GusCake" },
          category: p.category || "Pastelería",
          offers: oferta,
        };
      })
      .filter(Boolean)
      .slice(0, 60);
    if (!items.length) return;
    let el = document.getElementById("ld-productos");
    if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = "ld-productos"; document.head.appendChild(el); }
    el.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Catálogo GusCake",
      itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })),
    });
  } catch (_) { /* los datos para Google nunca deben romper la página */ }
}

// Las «ventanas al entrar» ya no existen: solo se muestran las decoraciones de
// temporada y la ventana de la promoción con descuento (promo.js).
