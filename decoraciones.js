/* ==========================================================
   DECORACIONES DE TEMPORADA
   Se encienden y apagan en Administración → Página web → Avisos:
   «Decoración de Navidad» y «Decoración de Año Nuevo» (una a la vez).
   - Arranca de inmediato con la última decoración que vio este navegador
     (así no aparece de golpe a mitad de la visita).
   - Cuando llega lo que dice el panel, enciende, cambia o apaga la
     decoración si hace falta, sin recargar la página.
   - Si el panel aún no tiene las decoraciones guardadas, la de Navidad
     se muestra sola del 1 de noviembre al 1 de enero (como siempre).
   - Con la sección Avisos apagada, no se muestra ninguna.
   ========================================================== */
(function () {
  const CACHE = "gc_decoracion";
  const TIPOS = ["navidad", "anonuevo"];
  const esSi = (v) => /^s[ií]$/i.test(String(v || "").trim());
  const fecha = (iso, finDelDia) => {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return finDelDia ? new Date(+m[1], m[2] - 1, +m[3], 23, 59, 59) : new Date(+m[1], m[2] - 1, +m[3]);
  };
  let actual = "";

  function poner(tipo) {
    if (tipo === actual) return;
    const decor = window.GC_DECOR || {};
    if (actual && decor[actual]) decor[actual].apagar();
    actual = "";
    if (tipo && decor[tipo]) { decor[tipo].iniciar(); actual = tipo; }
  }

  // Fechas de siempre de la Navidad, mientras el panel no la tenga guardada.
  function navidadPorFecha(hoy) {
    const y = hoy.getMonth() === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear();
    return hoy >= new Date(y, 10, 1) && hoy <= new Date(y + 1, 0, 1, 23, 59, 59);
  }

  function elegir(c) {
    if (c.estado && c.estado.avisos === false) return "";
    const filas = (c.avisos || []).filter((r) => TIPOS.indexOf(r.tipo) !== -1);
    const hoy = new Date();
    const vigente = filas.find((r) => {
      if (!esSi(r.activo)) return false;
      const desde = fecha(r.desde, false), hasta = fecha(r.hasta, true);
      return !(desde && hoy < desde) && !(hasta && hoy > hasta);
    });
    if (vigente) return vigente.tipo;
    if (!filas.some((r) => r.tipo === "navidad") && navidadPorFecha(hoy)) return "navidad";
    return "";
  }

  let previa = "";
  try { previa = localStorage.getItem(CACHE) || ""; } catch (_) { /* sin almacenamiento */ }
  if (TIPOS.indexOf(previa) !== -1) poner(previa);

  const sitio = window.GC_SITIO;
  if (!sitio) { if (!previa && navidadPorFecha(new Date())) poner("navidad"); return; }
  sitio.contenido.then((c) => {
    const tipo = elegir(c);
    try { localStorage.setItem(CACHE, tipo); } catch (_) { /* sin almacenamiento */ }
    poner(tipo);
  });
})();
