// ==========================================================
// PROMOCIÓN CON DESCUENTO (se maneja en Administración → Página web → Avisos)
// Un aviso del tipo «Promoción con descuento» define el porcentaje, las
// categorías de la vitrina con descuento y las fechas. Fuera de esas fechas,
// apagado, o con la sección Avisos apagada, este archivo no hace nada y la
// página se ve normal. Cursos, Banquetería y Arma tu torta no cargan este
// archivo, así que siempre mantienen sus precios.
//
// Al entrar al sitio aparece una ventana con el descuento y un temporizador
// (una vez por visita). Al terminar el plazo, la página abierta se recarga
// sola para volver a los precios normales.
//
// OFERTAS POR PRODUCTO (Administración → Página web → Cupones y ofertas):
// un producto puntual con su propio porcentaje y fechas (p. ej. Gusbox −10%
// solo hoy). Funcionan aunque la sección Avisos esté apagada. Si un producto
// tiene oferta propia, manda esa y no se suma a la promoción de categoría.
//
// script.js espera a GC_PROMO.listo antes de calcular los precios.
// ==========================================================
(function () {
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const NOMBRES_CAT = { navidad: "Navidad", tortas: "Tortas", tartas: "Tartas", premium: "Dulce variedad", "peque-dulces": "Peque-Dulces" };
  const esSi = (v) => /^s[ií]$/i.test(String(v || "").trim());
  const fecha = (iso, finDelDia) => {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return finDelDia ? new Date(+m[1], m[2] - 1, +m[3], 23, 59, 59) : new Date(+m[1], m[2] - 1, +m[3]);
  };

  // Mientras no llega la configuración, no hay promoción (precios normales).
  const PROMO = {
    activa: false,
    porcentaje: 0,
    categorias: [],
    nombre: "",
    fechas: "",
    fechasCortas: "",
    fin: 0,
    precio: (n) => (PROMO.activa && n > 0 ? Math.round(n * (1 - PROMO.porcentaje / 100)) : n),
    aplica: (categoria) => PROMO.activa && PROMO.categorias.includes(categoria),
    // Ofertas por producto vigentes: slug del producto → { porcentaje, hasta, fin }.
    ofertas: {},
    oferta: (id) => PROMO.ofertas[id] || null,
    // Porcentaje de descuento de un producto ({id, category}); 0 si no tiene.
    pctDe: (p) => {
      const o = p && PROMO.ofertas[p.id];
      if (o) return o.porcentaje;
      return p && PROMO.aplica(p.category) ? PROMO.porcentaje : 0;
    },
    hay: () => PROMO.activa || Object.keys(PROMO.ofertas).length > 0,
  };
  window.GC_PROMO = PROMO;

  // La primera promoción encendida y vigente de la lista de avisos.
  function elegir(filas) {
    const ahora = new Date();
    return (filas || []).find((r) => {
      if (r.tipo !== "promo" || !esSi(r.activo)) return false;
      const pct = Number(r.porcentaje);
      if (!(pct > 0 && pct < 100) || !String(r.categorias || "").trim()) return false;
      const desde = fecha(r.desde, false), hasta = fecha(r.hasta, true);
      return !(desde && ahora < desde) && !(hasta && ahora > hasta);
    }) || null;
  }

  // Ofertas por producto encendidas y vigentes ahora. También devuelve el
  // próximo momento en que algo cambia (empieza o termina una oferta).
  let proximoCambio = 0;
  function leerOfertas(filas) {
    const ahora = Date.now();
    const mapa = {};
    (filas || []).forEach((r) => {
      if (/^no$/i.test(r.activo || "") || !r.producto) return;
      const pct = Math.round(Number(r.porcentaje));
      if (!(pct > 0 && pct < 100)) return;
      const desde = fecha(r.desde, false), hasta = fecha(r.hasta, true);
      if (desde && ahora < desde.getTime()) {
        if (!proximoCambio || desde.getTime() < proximoCambio) proximoCambio = desde.getTime();
        return;
      }
      if (hasta && ahora > hasta.getTime()) return;
      const fin = hasta ? hasta.getTime() + 1000 : 0;
      if (fin && (!proximoCambio || fin < proximoCambio)) proximoCambio = fin;
      const previa = mapa[r.producto];
      if (previa && previa.porcentaje >= pct) return;   // si hay dos, gana la mayor
      mapa[r.producto] = {
        porcentaje: pct,
        nombre: r.nombre || "",
        fin,
        hasta: hasta ? (hasta.toDateString() === new Date().toDateString() ? "solo hoy" : "hasta el " + hasta.getDate() + "/" + (hasta.getMonth() + 1)) : "por tiempo limitado",
      };
    });
    return mapa;
  }

  PROMO.listo = (async () => {
    const sitio = window.GC_SITIO;
    if (!sitio) return PROMO;
    const c = await sitio.contenido;
    PROMO.ofertas = leerOfertas(c.ofertas);
    if (Object.keys(PROMO.ofertas).length) document.documentElement.classList.add("con-ofertas");
    recargarAlCambiar();
    if (c.estado && c.estado.avisos === false) return PROMO;
    const r = elegir(c.avisos);
    if (!r) return PROMO;
    const hasta = fecha(r.hasta, true);
    const cats = String(r.categorias).split(",").map((s) => s.trim()).filter(Boolean);
    const nombres = cats.map((k) => NOMBRES_CAT[k] || k.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase()));
    Object.assign(PROMO, {
      activa: true,
      porcentaje: Math.round(Number(r.porcentaje)),
      categorias: cats,
      nombre: "productos de " + (nombres.length > 1 ? nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1] : nombres[0]),
      fechas: hasta ? "hasta el " + hasta.getDate() + " de " + MESES[hasta.getMonth()] : "por tiempo limitado",
      fechasCortas: hasta ? "hasta el " + hasta.getDate() + "/" + (hasta.getMonth() + 1) : "por tiempo limitado",
      fin: hasta ? hasta.getTime() + 1000 : 0,
      titulo: r.titulo || "Promoción especial",
      texto: r.texto || "",
      color: r.color || "rojo",
    });
    iniciar(c.estado && c.estado.catalogo === false);
    return PROMO;
  })().catch(() => PROMO);

  // Cuando empieza o termina una oferta por producto, la página se recarga sola.
  function recargarAlCambiar() {
    if (!proximoCambio) return;
    const falta = proximoCambio - Date.now();
    if (falta < 2147483647) setTimeout(() => location.reload(), Math.max(0, falta) + 1500);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Date.now() >= proximoCambio) location.reload();
    });
  }

  function iniciar(sinCatalogo) {
    document.documentElement.classList.add("promo-dia");
    // Al llegar la hora de término, recarga la página: vuelven los precios normales.
    if (PROMO.fin) {
      const falta = PROMO.fin - Date.now();
      if (falta < 2147483647) setTimeout(() => location.reload(), falta + 1500);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && Date.now() >= PROMO.fin) location.reload();
      });
    }
    if (!sinCatalogo) programar();   // con el catálogo apagado no hay a dónde llevar
  }

  // ---------- Ventana con el descuento y el temporizador ----------
  const VISTO = "gc_popup_promo";   // sessionStorage: una vez por visita
  const yaVista = () => { try { return sessionStorage.getItem(VISTO) === String(PROMO.porcentaje) + PROMO.categorias; } catch (_) { return false; } };
  const marcarVista = () => { try { sessionStorage.setItem(VISTO, String(PROMO.porcentaje) + PROMO.categorias); } catch (_) { /* sin almacenamiento */ } };

  function mostrarVentana() {
    if (!PROMO.activa || document.querySelector(".gca-overlay") || !window.GC_AVISO) return;
    const fila = "fila-" + PROMO.categorias[0];
    const destino = document.getElementById(fila) ? "#" + fila : "#vitrina";
    const conReloj = PROMO.fin && PROMO.fin - Date.now() < 7 * 864e5;   // el reloj solo si quedan menos de 7 días
    const ventana = window.GC_AVISO.abrir({
      color: PROMO.color,
      eyebrow: "Promoción especial",
      titulo: PROMO.titulo,
      porcentaje: PROMO.porcentaje,
      texto: PROMO.texto || PROMO.porcentaje + "% de descuento en " + PROMO.nombre + ".",
      reloj: conReloj ? PROMO.fin : 0,
      boton: "Ver productos con descuento",
      enlace: destino,
      legal: "Válido solo para " + PROMO.nombre + ", " + PROMO.fechas + (PROMO.fin ? " a las 23:59" : "") + ".",
    });
    if (ventana) marcarVista();
  }
  PROMO.mostrarVentana = mostrarVentana;
  PROMO.vista = yaVista;   // avisos-web.js: el letrero de la promoción va antes que los demás

  // En la portada espera a que termine la animación del logo.
  function programar() {
    if (yaVista()) return;
    const lanzar = () => setTimeout(mostrarVentana, 700);
    if (document.getElementById("splash") && !window.__splashDone) window.addEventListener("gc:splashdone", lanzar, { once: true });
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", lanzar, { once: true });
    else lanzar();
  }
})();
