/* ==========================================================
   SECCIONES DE LA PÁGINA (se manejan desde Administración → Página web)
   - Lee una sola vez lo que el equipo configura en el panel: los avisos
     (promociones y decoraciones), qué secciones están encendidas, el orden
     de las categorías de la vitrina, los días bloqueados, la galería
     «Tortas que hicimos», las preguntas frecuentes, el quiz y las ofertas
     por producto.
   - Apaga en todas las páginas los enlaces y bloques de las secciones que
     el panel apaga (Administración → Página web → Secciones). La página de
     una sección apagada explica que está en pausa.
   - Muestra los avisos que crea el equipo (avisos-web.js).
   - Recuerda la última configuración en el navegador, así una sección
     apagada no alcanza a asomarse mientras llega la respuesta.
   La URL y la clave son públicas por diseño: solo permiten LEER.
   ========================================================== */
(function () {
  const URL_BASE = "https://qnouwlstcidixjdqzbpk.supabase.co";
  const CLAVE = "sb_publishable_UTjz04Yr4UYXg9wlzpcQJQ_FiihhVt8";
  const CACHE = "gc_secciones";
  const SECCIONES = ["historia", "catalogo", "encargos", "arma_torta", "galeria", "cursos", "banqueteria", "mayoristas", "faq", "quiz", "avisos"];
  const html = document.documentElement;
  // Dirección de la portada, sirva desde donde sirva esta página («./» o «../»).
  const BASE = new URL("./", (document.currentScript && document.currentScript.src) || location.href).href;
  const WHATSAPP = "https://wa.me/56920679622";
  // Secciones con página propia: qué dice esa página cuando la sección está apagada.
  const PAGINAS = {
    encargos: [/\/encargos(\/|$)/, "Encargos en pausa", "Por ahora no estamos recibiendo encargos por la página."],
    galeria: [/\/galeria(\/|$)/, "Galería en pausa", "Estamos preparando nuevas fotos de nuestras tortas."],
    cursos: [/\/cursos-online(\/|$)/, "Cursos en pausa", "Por ahora los cursos online no están a la venta."],
    banqueteria: [/\/banqueteria-catering(\/|$)/, "Banquetería en pausa", "Por ahora no estamos tomando pedidos de banquetería."],
    mayoristas: [/\/mayoristas(\.html)?$/, "Ventas mayoristas en pausa", "Por ahora no estamos recibiendo solicitudes mayoristas."],
    faq: [/\/preguntas-frecuentes(\/|$)/, "Preguntas frecuentes en pausa", "Estamos actualizando esta página."],
  };
  const PAGINA = Object.keys(PAGINAS).find((k) => PAGINAS[k][0].test(location.pathname)) || "";
  // Cursos con que parte la página, hasta que se guarden en el panel (Página web → Cursos).
  // Mientras tanto, los precios están también en administracion/funcion-pagos.ts.
  const CURSOS_INICIALES = [
    { n: "1", nombre: "El Merengue perfecto", precio: "5000", estado: "venta", activo: "si" },
    { n: "2", nombre: "Recetario Tartas", precio: "15000", estado: "venta", activo: "si" },
  ];

  // ---------- Visitas anónimas (para el panel: Control > Visitas) ----------
  // Sin cookies ni IP: un número al azar que vive solo mientras la pestaña está abierta.
  // No cuenta al equipo (quien entró al panel en este navegador), ni robots, ni pruebas locales.
  (function () {
    try {
      const nav = navigator;
      if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || location.protocol === "file:") return;
      if (localStorage.getItem("gc_equipo") === "1") return;
      if (nav.webdriver || /bot|crawl|spider|slurp|preview|lighthouse|headless/i.test(nav.userAgent || "")) return;
      let sid = sessionStorage.getItem("gc_s");
      if (!/^[a-z0-9]{8,20}$/.test(sid || "")) {
        sid = (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 16);
        sessionStorage.setItem("gc_s", sid);
      }
      const movil = /Mobi|Android|iPhone|iPad/i.test(nav.userAgent || "");
      const recientes = {};
      const enviar = (tipo, dato) => {
        const k = tipo + "|" + (dato || "") + "|" + location.pathname;
        const ahora = Date.now();
        if (recientes[k] && ahora - recientes[k] < 30000) return;
        recientes[k] = ahora;
        const e = { s: sid, t: tipo, p: location.pathname.slice(0, 120), m: movil };
        if (dato) e.d = String(dato).slice(0, 120);
        if (tipo === "visita" && document.referrer) {
          try { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) e.o = h.slice(0, 80); } catch (_) {}
        }
        fetch(URL_BASE + "/rest/v1/rpc/registrar_visita", {
          method: "POST", keepalive: true,
          headers: { apikey: CLAVE, "Content-Type": "application/json" },
          body: JSON.stringify({ e }),
        }).catch(() => {});
      };
      window.GC_VISITA = enviar;
      enviar("visita");
    } catch (_) {}
  })();

  // Estilos para ocultar lo que esté apagado (van aquí para no tocar el CSS de cada página).
  const css = document.createElement("style");
  css.textContent =
    "html.sin-historia #nosotros, html.sin-historia a[href$='#nosotros']{display:none !important;}" +
    "html.sin-catalogo #vitrina, html.sin-catalogo a[href$='#vitrina'], html.sin-catalogo .quiz-fab, html.sin-catalogo .quiz-modal{display:none !important;}" +
    "html.sin-catalogo.sin-cursos .cart-btn{display:none !important;}" +
    "html.sin-encargos a[href*='encargos/']:not(.encargo-btn){display:none !important;}" +
    "html.sin-encargos .encargo-btn{pointer-events:none; opacity:0.6; font-size:0;}" +
    "html.sin-encargos .encargo-btn::after{content:'En pausa'; font-size:0.85rem;}" +
    "html.sin-galeria a[href*='galeria/']{display:none !important;}" +
    "html.sin-cursos a[href*='cursos-online']{display:none !important;}" +
    "html.sin-mayoristas a[href*='mayoristas.html']{display:none !important;}" +
    "html.sin-faq a[href*='preguntas-frecuentes']{display:none !important;}" +
    "html.gc-pausada main > *:not(.gc-seccion-off), html.gc-pausada header a[aria-current='page']{display:none !important;}" +
    "html.sin-banqueteria a[href*='banqueteria-catering']{display:none !important;}" +
    "html.sin-arma_torta #arma-tu-torta, html.sin-arma_torta .pedidos-alt, html.sin-arma_torta a[href$='#arma-tu-torta']{display:none !important;}" +
    "html.sin-quiz .quiz-fab, html.sin-quiz .quiz-modal{display:none !important;}" +
    ".gc-seccion-off{max-width:640px; margin:80px auto; padding:34px 26px; width:calc(100% - 40px); box-sizing:border-box; text-align:center; border-radius:22px;" +
    "background:#fff; border:1px solid rgba(120,80,40,0.18); box-shadow:0 18px 40px -22px rgba(40,20,5,0.45);" +
    "font-family:'Work Sans',system-ui,sans-serif; color:#3a2414;}" +
    ".gc-seccion-off h2{font-family:'Fraunces',Georgia,serif; font-size:1.6rem; margin:0 0 10px;}" +
    ".gc-seccion-off p{margin:0 0 18px; line-height:1.55; color:#6b5240;}" +
    ".gc-seccion-off a{display:inline-block; margin:4px; padding:12px 22px; border-radius:999px; background:#2b1a0e; color:#fff; text-decoration:none; font-weight:600;}" +
    ".gc-seccion-off a.gc-off-wa{background:#1f8a43;}";
  document.head.appendChild(css);

  // Una sección está encendida salvo que el panel diga explícitamente que no.
  function aplicar(estado) {
    SECCIONES.forEach((s) => html.classList.toggle("sin-" + s, estado[s] === false));
    html.classList.toggle("gc-pausada", !!PAGINA && estado[PAGINA] === false);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => avisoPagina(estado), { once: true });
    else avisoPagina(estado);
  }
  // La página de una sección apagada explica que está en pausa en vez de mostrar su contenido.
  function avisoPagina(estado) {
    const main = document.querySelector("main");
    const previo = document.querySelector(".gc-seccion-off");
    if (!main || !PAGINA) return;
    if (estado[PAGINA] === false && !previo) {
      const [, titulo, texto] = PAGINAS[PAGINA];
      const caja = document.createElement("section");
      caja.className = "gc-seccion-off";
      caja.innerHTML = "<h2>" + titulo + "</h2><p>" + texto + " Escríbenos por WhatsApp y te contamos cuándo volvemos.</p>" +
        "<a class='gc-off-wa' href='" + WHATSAPP + "' target='_blank' rel='noopener'>Escribir por WhatsApp</a><a href='" + BASE + "'>Volver a la portada</a>";
      main.prepend(caja);
    } else if (estado[PAGINA] !== false && previo) previo.remove();
  }

  function leerCache() {
    try { return JSON.parse(localStorage.getItem(CACHE) || "{}") || {}; } catch (_) { return {}; }
  }
  aplicar(leerCache());

  // Lectura única del contenido del panel. null en una clave = aún no existe
  // en el panel (la página usa su comportamiento de siempre).
  async function leer() {
    const vacio = { avisos: null, secciones: null, vitrina: null, bloqueos: null, galeria: null, faq: null, quiz: null, ofertas: null, cursos: null };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(URL_BASE + "/rest/v1/contenido?clave=in.(avisos,secciones,vitrina,bloqueos,galeria,faq,quiz,ofertas,cursos)&select=clave,filas", {
        headers: { apikey: CLAVE }, signal: ctrl.signal, cache: "no-store",
      });
      if (!res.ok) return vacio;
      const filas = await res.json();
      filas.forEach((f) => {
        if (f && f.clave in vacio && Array.isArray(f.filas)) {
          vacio[f.clave] = f.filas.map((o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v == null ? "" : v).trim()])));
        }
      });
      return vacio;
    } catch (_) {
      return vacio;
    } finally {
      clearTimeout(timer);
    }
  }

  let bloqueos = [];
  const contenido = leer().then((c) => {
    bloqueos = (c.bloqueos || []).filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.desde || "") && !/^no$/i.test(b.activo || ""));
    const estado = {};
    (c.secciones || []).forEach((f) => {
      if (SECCIONES.indexOf(f.clave) !== -1) estado[f.clave] = !/^no$/i.test(f.activo || "");
    });
    try { localStorage.setItem(CACHE, JSON.stringify(estado)); } catch (_) { /* sin almacenamiento */ }
    aplicar(estado);
    c.estado = estado;
    if (estado.avisos !== false) cargarAvisos(c.avisos);
    return c;
  });

  // Avisos creados por el equipo (franja, cinta, mensaje flotante, ventana o cartel):
  // el archivo que los dibuja se descarga solo si hay alguno para esta página.
  function cargarAvisos(filas) {
    const d = new Date(), dos = (n) => String(n).padStart(2, "0");
    const hoy = d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate());
    const esPortada = location.href.split(/[?#]/)[0].replace(/index\.html$/, "") === BASE;
    if (/\/pago(\/|$)/.test(location.pathname)) return;   // la página del pago va sin distracciones
    const vigentes = (filas || []).filter((r) => r.tipo === "aviso" && /^s[ií]$/i.test(r.activo || "") && r.texto &&
      !(r.desde && hoy < r.desde) && !(r.hasta && hoy > r.hasta) && (esPortada || r.paginas === "todas"));
    if (!vigentes.length) return;
    window.GC_AVISOS_WEB = { filas: vigentes, base: BASE, portada: esPortada };
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = BASE + "avisos-web.css";
    css.onload = () => { const s = document.createElement("script"); s.src = BASE + "avisos-web.js"; document.head.appendChild(s); };
    document.head.appendChild(css);
  }

  window.GC_SITIO = {
    url: URL_BASE,
    clave: CLAVE,
    contenido,
    // Filas visibles de la galería y de las preguntas frecuentes (null = el panel aún no tiene nada guardado).
    galeria: () => contenido.then((c) => (c.galeria ? c.galeria.filter((f) => !/^no$/i.test(f.activo || "") && f.foto_drive) : null)),
    faq: () => contenido.then((c) => (c.faq ? c.faq.filter((f) => !/^no$/i.test(f.activo || "") && f.pregunta && f.respuesta) : null)),
    quiz: () => contenido.then((c) => c.quiz),
    // Ofertas por producto (Administración → Página web → Cupones y ofertas).
    ofertas: () => contenido.then((c) => c.ofertas || []),
    base: BASE,
    // Cursos visibles, en el orden del panel: [{ n, id, nombre, descripcion, etiqueta, precio, venta }].
    // «id» es el código con que van en el carrito (curso-1, curso-2…).
    cursos: () => contenido.then((c) => (c.cursos || CURSOS_INICIALES).filter((f) => /^\d{1,4}$/.test(f.n || "") && !/^no$/i.test(f.activo || "") && f.nombre).map((f) => {
      const precio = Math.round(Number(f.precio)) || 0;
      return { n: Number(f.n), id: "curso-" + Number(f.n), nombre: f.nombre, descripcion: f.descripcion || "", etiqueta: f.etiqueta || "", precio, venta: f.estado !== "pronto" && precio > 0, pronto: f.estado === "pronto" };
    })),
    // Enlace de Google Drive → foto directa y achicada; otras direcciones quedan igual.
    foto(url, ancho) {
      const u = String(url || "").trim();
      if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(u)) return u;
      const id = (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/) || [])[1];
      return id ? "https://lh3.googleusercontent.com/d/" + id + "=w" + (ancho || 1200) : "";
    },
    // ¿La sección está encendida? (por defecto sí)
    encendida: (s) => contenido.then((c) => c.estado[s] !== false),
    // Días bloqueados desde el panel: si ese día (AAAA-MM-DD) no se reciben pedidos, devuelve el aviso.
    avisoBloqueo(iso) {
      const m = this.bloqueo(iso);
      return m === null ? "" : "Ese día no recibimos pedidos" + (m ? " (" + m + ")" : "") + ". Elige otra fecha, por favor.";
    },
    bloqueo(iso) {
      const b = bloqueos.find((x) => iso >= x.desde && iso <= (/^\d{4}-\d{2}-\d{2}$/.test(x.hasta || "") ? x.hasta : x.desde));
      return b ? (b.motivo || "") : null;
    },
    // Revisa un cupón de descuento. Responde {codigo, tipo, valor, minimo} o {error}.
    async validarCupon(codigo) {
      try {
        const res = await fetch(URL_BASE + "/rest/v1/rpc/validar_cupon", {
          method: "POST",
          headers: { apikey: CLAVE, "Content-Type": "application/json" },
          body: JSON.stringify({ codigo: String(codigo || "").trim() }),
        });
        const j = await res.json().catch(() => null);
        if (!res.ok) return { error: (j && j.message && !/function|schema|permission/i.test(j.message)) ? j.message : "No pudimos revisar el cupón. Intenta de nuevo." };
        return j;
      } catch (_) { return { error: "No pudimos revisar el cupón. Revisa tu conexión." }; }
    },
  };
})();
