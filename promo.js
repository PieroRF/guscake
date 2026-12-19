// ==========================================================
// PROMOCIÓN DEL DÍA
// Descuento solo en las categorías de la vitrina indicadas en "categorias"
// (hoy: Navidad), entre "inicio" y "fin" (hora de Chile). Fuera de ese rango
// este archivo no hace nada y la página se ve normal. Los demás productos,
// Cursos, Banquetería y Arma tu torta mantienen sus precios normales
// (esas páginas no cargan este archivo).
//
// Al entrar al sitio aparece una ventana flotante con el descuento y un
// temporizador (una vez por visita). Al terminar el plazo, la página
// abierta se recarga sola para volver a los precios normales.
//
// Para una promoción futura: cambia porcentaje, categorias, nombre, inicio, fin y textos.
// ==========================================================
(function () {
  const PROMO = {
    porcentaje: 10,
    categorias: ["navidad"],               // otras: "tortas", "tartas", "premium" (Dulce variedad), "peque-dulces"
    nombre: "productos de Navidad",        // cómo se nombran en la boleta y en WhatsApp
    inicio: "2026-12-19T00:00:00-03:00",   // sábado 19 de diciembre de 2026, 00:00 (Chile)
    fin:    "2026-12-21T00:00:00-03:00",   // lunes 21 de diciembre, 00:00 → vuelve a la normalidad
    fechas: "19 y 20 de diciembre",
    fechasCortas: "19 y 20/12",
  };

  const ini = Date.parse(PROMO.inicio);
  const fin = Date.parse(PROMO.fin);
  const ahora = Date.now();
  const activa = ahora >= ini && ahora < fin;

  // Lo usa script.js (vitrina, boleta y WhatsApp); el quiz toma esos mismos precios.
  window.GC_PROMO = {
    activa,
    porcentaje: PROMO.porcentaje,
    fechas: PROMO.fechas,
    fechasCortas: PROMO.fechasCortas,
    fin,
    // Precio con descuento (redondeado al peso). Sin promoción, el mismo precio.
    precio: (n) => (activa && n > 0 ? Math.round(n * (1 - PROMO.porcentaje / 100)) : n),
    nombre: PROMO.nombre,
    // ¿Esta categoría de la vitrina tiene descuento?
    aplica: (categoria) => activa && PROMO.categorias.includes(categoria),
  };
  if (!activa) return;

  document.documentElement.classList.add("promo-dia");

  // Al llegar la hora de término, recarga la página: vuelven los precios normales.
  if (fin - ahora < 2147483647) setTimeout(() => location.reload(), fin - ahora + 1500);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() >= fin) location.reload();
  });

  // ---------- Ventana flotante con temporizador ----------
  const VISTO = "gc_popup_promo_dia";   // sessionStorage: una vez por visita
  const yaVista = () => { try { return !!sessionStorage.getItem(VISTO); } catch (_) { return false; } };
  const marcarVista = () => { try { sessionStorage.setItem(VISTO, "1"); } catch (_) { /* sin almacenamiento */ } };

  function mostrarVentana() {
    if (document.getElementById("pdOverlay")) return;
    // El botón lleva a la fila de la primera categoría con descuento.
    const fila = "fila-" + PROMO.categorias[0];
    const destino = document.getElementById(fila) ? "#" + fila : "#vitrina";
    const ov = document.createElement("div");
    ov.id = "pdOverlay";
    ov.className = "pd-overlay";
    ov.innerHTML = `
      <div class="pd-card" role="dialog" aria-modal="true" aria-labelledby="pdTitulo" aria-describedby="pdTexto">
        <button type="button" class="pd-close" aria-label="Cerrar">✕</button>
        <span class="pd-brillo" aria-hidden="true"></span>
        <p class="pd-eyebrow">Promoción especial</p>
        <div class="pd-sello" aria-hidden="true">
          <span class="pd-sello-num">${PROMO.porcentaje}<small>%</small></span>
          <span class="pd-sello-txt">dcto.</span>
        </div>
        <h2 class="pd-titulo" id="pdTitulo">${PROMO.fechas}</h2>
        <p class="pd-texto" id="pdTexto">${PROMO.porcentaje}% de descuento en todos nuestros productos de Navidad.</p>
        <p class="pd-label">La promoción termina en</p>
        <div class="pd-reloj" role="timer" aria-live="off">
          <span><b data-u="h">00</b><small>horas</small></span>
          <span><b data-u="m">00</b><small>minutos</small></span>
          <span><b data-u="s">00</b><small>segundos</small></span>
        </div>
        <a class="pd-cta" href="${destino}">Ver productos con descuento</a>
        <p class="pd-legal">Válido solo para los productos de la sección Navidad, hasta el ${PROMO.fechas.split(" y ").pop()} a las 23:59 (hora de Chile).</p>
      </div>`;
    document.body.appendChild(ov);

    const el = { h: ov.querySelector('[data-u="h"]'), m: ov.querySelector('[data-u="m"]'), s: ov.querySelector('[data-u="s"]') };
    const dos = (n) => String(n).padStart(2, "0");
    function tic() {
      const t = Math.floor(Math.max(0, fin - Date.now()) / 1000);
      el.h.textContent = dos(Math.floor(t / 3600));
      el.m.textContent = dos(Math.floor((t % 3600) / 60));
      el.s.textContent = dos(t % 60);
    }
    tic();
    const reloj = setInterval(tic, 1000);

    const antes = document.activeElement;
    function cerrar() {
      ov.classList.remove("is-open");
      clearInterval(reloj);
      document.removeEventListener("keydown", onKey);
      setTimeout(() => ov.remove(), 320);
      if (antes && antes.focus) antes.focus({ preventScroll: true });
    }
    function onKey(e) { if (e.key === "Escape") cerrar(); }
    ov.addEventListener("click", (e) => {
      if (e.target === ov || e.target.closest(".pd-close") || e.target.closest(".pd-cta")) cerrar();
    });
    document.addEventListener("keydown", onKey);
    marcarVista();
    requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add("is-open")));
    ov.querySelector(".pd-close").focus({ preventScroll: true });
  }
  window.GC_PROMO.mostrarVentana = mostrarVentana;

  // En la portada espera a que termine la animación del logo; en las demás
  // páginas aparece un momento después de cargar.
  function programar() {
    if (yaVista()) return;
    const splash = document.getElementById("splash");
    if (splash && !window.__splashDone) {
      window.addEventListener("gc:splashdone", () => setTimeout(mostrarVentana, 600), { once: true });
    } else {
      setTimeout(mostrarVentana, 900);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", programar);
  else programar();
})();
