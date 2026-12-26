/* ==========================================================
   SECCIONES DE LA PÁGINA (se manejan desde Administración → Página web)
   - Lee una sola vez lo que el equipo configura en el panel: los avisos
     (promociones y decoraciones), qué secciones están encendidas, el orden
     de las categorías de la vitrina, los días bloqueados, la galería
     «Tortas que hicimos», las preguntas frecuentes, el quiz y las ofertas
     por producto.
   - Apaga en todas las páginas los enlaces y bloques de Arma tu torta,
     Banquetería o los avisos cuando el panel los apaga.
   - Recuerda la última configuración en el navegador, así una sección
     apagada no alcanza a asomarse mientras llega la respuesta.
   La URL y la clave son públicas por diseño: solo permiten LEER.
   ========================================================== */
(function () {
  const URL_BASE = "https://qnouwlstcidixjdqzbpk.supabase.co";
  const CLAVE = "sb_publishable_UTjz04Yr4UYXg9wlzpcQJQ_FiihhVt8";
  const CACHE = "gc_secciones";
  const SECCIONES = ["avisos", "arma_torta", "banqueteria", "quiz"];
  const html = document.documentElement;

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
    "html.sin-banqueteria a[href*='banqueteria-catering']{display:none !important;}" +
    "html.sin-arma_torta #arma-tu-torta, html.sin-arma_torta .pedidos-alt, html.sin-arma_torta a[href$='#arma-tu-torta']{display:none !important;}" +
    "html.sin-banqueteria .banqueteria-intro, html.sin-banqueteria #cotizador-banqueteria{display:none !important;}" +
    "html.sin-quiz .quiz-fab, html.sin-quiz .quiz-modal{display:none !important;}" +
    ".gc-seccion-off{max-width:640px; margin:140px auto 80px; padding:34px 26px; text-align:center; border-radius:22px;" +
    "background:#fff; border:1px solid rgba(120,80,40,0.18); box-shadow:0 18px 40px -22px rgba(40,20,5,0.45);" +
    "font-family:'Work Sans',system-ui,sans-serif; color:#3a2414;}" +
    ".gc-seccion-off h2{font-family:'Fraunces',Georgia,serif; font-size:1.6rem; margin:0 0 10px;}" +
    ".gc-seccion-off p{margin:0 0 18px; line-height:1.55; color:#6b5240;}" +
    ".gc-seccion-off a{display:inline-block; padding:12px 22px; border-radius:999px; background:#2b1a0e; color:#fff; text-decoration:none; font-weight:600;}";
  document.head.appendChild(css);

  // Una sección está encendida salvo que el panel diga explícitamente que no.
  function aplicar(estado) {
    SECCIONES.forEach((s) => html.classList.toggle("sin-" + s, estado[s] === false));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => avisoPagina(estado), { once: true });
    else avisoPagina(estado);
  }
  // En la página de Banquetería, si está apagada, se explica en vez de mostrar el cotizador.
  function avisoPagina(estado) {
    const intro = document.querySelector(".banqueteria-intro");
    const previo = document.querySelector(".gc-seccion-off");
    if (!intro) return;
    if (estado.banqueteria === false && !previo) {
      const caja = document.createElement("section");
      caja.className = "gc-seccion-off";
      caja.innerHTML = "<h2>Banquetería en pausa</h2><p>Por ahora no estamos tomando pedidos de banquetería. Escríbenos por WhatsApp y te contamos cuándo volvemos.</p><a href='../'>Volver a la portada</a>";
      intro.parentNode.insertBefore(caja, intro);
    } else if (estado.banqueteria !== false && previo) previo.remove();
  }

  function leerCache() {
    try { return JSON.parse(localStorage.getItem(CACHE) || "{}") || {}; } catch (_) { return {}; }
  }
  aplicar(leerCache());

  // Lectura única del contenido del panel. null en una clave = aún no existe
  // en el panel (la página usa su comportamiento de siempre).
  async function leer() {
    const vacio = { avisos: null, secciones: null, vitrina: null, bloqueos: null, galeria: null, faq: null, quiz: null, ofertas: null };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(URL_BASE + "/rest/v1/contenido?clave=in.(avisos,secciones,vitrina,bloqueos,galeria,faq,quiz,ofertas)&select=clave,filas", {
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
    return c;
  });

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
