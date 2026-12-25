/* ==========================================================
   GUS CAKE — «Tortas que hicimos» (galeria/index.html)
   Las fotos, títulos y ocasiones se manejan en
   Administración → Página web → Galería (sin tocar el código).
   Cada foto se puede filtrar por ocasión (galeria/#cumpleanos),
   abrir en grande y pedir «una así» por WhatsApp.
   ========================================================== */
(function () {
  const P = window.GC_PAG;
  const ORDEN = ["Cumpleaños", "Bautizo", "Matrimonio", "Baby shower", "Aniversario", "Infantiles", "Otras ocasiones"];
  const EMOJI = { "cumpleanos": "🎂", "bautizo": "🕊️", "matrimonio": "💍", "baby-shower": "🍼", "aniversario": "💞", "infantiles": "🧸", "otras-ocasiones": "✨" };
  const WA = "56920679622";

  const $grid = document.getElementById("galGrid");
  const $filtros = document.getElementById("galFiltros");
  const $cuenta = document.getElementById("galCuenta");
  const $vacio = document.getElementById("galVacio");
  const $visor = document.getElementById("galVisor");

  let fotos = [];      // todas las fotos visibles
  let vista = [];      // las del filtro actual
  let filtro = "";     // slug de la ocasión ("" = todas)
  let actual = -1;
  let ultimoFoco = null;

  // La ocasión se escribe libre en el panel: «bautizo» y «Bautizo» son la misma.
  const ocasionDe = (f) => {
    const t = String(f.ocasion || "").trim();
    if (!t) return "Otras ocasiones";
    return ORDEN.find((o) => P.sinTilde(o) === P.sinTilde(t)) || t.charAt(0).toUpperCase() + t.slice(1);
  };
  const emojiDe = (o) => EMOJI[P.slug(o)] || "🎂";

  function iniciar(filas) {
    $grid.classList.remove("is-cargando");
    fotos = (filas || []).map((f, i) => ({
      i, titulo: String(f.titulo || "").trim(), ocasion: ocasionDe(f), descripcion: String(f.descripcion || "").trim(),
      creado: String(f.creado || ""), src: GC_SITIO.foto(f.foto_drive, 900), grande: GC_SITIO.foto(f.foto_drive, 1800),
    })).filter((f) => f.src);
    // «Todas»: primero las más nuevas; dentro de una ocasión, el orden del panel.
    fotos.sort((a, b) => (b.creado || "").localeCompare(a.creado || "") || a.i - b.i);
    if (!fotos.length) {
      $grid.innerHTML = "";
      $grid.hidden = true;
      $vacio.hidden = false;
      return;
    }
    pintarFiltros();
    leerHash();
    datosGoogle();
  }

  function pintarFiltros() {
    const cuenta = {};
    fotos.forEach((f) => { cuenta[f.ocasion] = (cuenta[f.ocasion] || 0) + 1; });
    const lista = Object.keys(cuenta).sort((a, b) => {
      const ia = ORDEN.indexOf(a), ib = ORDEN.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b, "es");
    });
    $filtros.innerHTML = '<button type="button" class="gal-chip" data-f="" aria-pressed="true">Todas <span>' + fotos.length + "</span></button>" +
      lista.map((o) => '<button type="button" class="gal-chip" data-f="' + P.esc(P.slug(o)) + '" aria-pressed="false"><span aria-hidden="true">' + emojiDe(o) + "</span> " + P.esc(o) + " <span>" + cuenta[o] + "</span></button>").join("");
    $filtros.hidden = lista.length < 2;
  }

  function aplicarFiltro(f, desdeHash) {
    const existe = !f || fotos.some((x) => P.slug(x.ocasion) === f);
    filtro = existe ? f : "";
    vista = filtro ? fotos.filter((x) => P.slug(x.ocasion) === filtro).sort((a, b) => a.i - b.i) : fotos.slice();
    $filtros.querySelectorAll(".gal-chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.f === filtro)));
    const nombre = filtro ? vista[0].ocasion : "";
    $cuenta.textContent = vista.length + (vista.length === 1 ? " torta" : " tortas") + (nombre ? " de " + nombre.toLowerCase() : "");
    pintarGrid();
    if (!desdeHash) history.replaceState(null, "", filtro ? "#" + filtro : location.pathname + location.search);
  }

  function pintarGrid() {
    $grid.innerHTML = vista.map((f, k) =>
      '<button type="button" class="gal-item" data-k="' + k + '" style="--i:' + Math.min(k, 12) + '" aria-label="Ver en grande: ' + P.esc(f.titulo || "Torta de " + f.ocasion.toLowerCase()) + '">' +
      '<img src="' + P.esc(f.src) + '" alt="' + P.esc((f.titulo || "Torta") + " — " + f.ocasion + (f.descripcion ? ". " + f.descripcion : "")) + '" loading="' + (k < 6 ? "eager" : "lazy") + '" decoding="async" referrerpolicy="no-referrer" onload="this.parentNode.classList.add(\'is-lista\')" onerror="this.closest(\'.gal-item\').remove()">' +
      '<span class="gal-item-info"><span class="gal-item-oca">' + emojiDe(f.ocasion) + " " + P.esc(f.ocasion) + "</span>" +
      (f.titulo ? "<strong>" + P.esc(f.titulo) + "</strong>" : "") + "</span>" +
      '<span class="gal-item-lupa" aria-hidden="true">⤢</span></button>').join("");
  }

  function leerHash() {
    aplicarFiltro(decodeURIComponent(location.hash.replace(/^#/, "")), true);
  }

  // ---------- Visor ----------
  function abrir(k) {
    if (!vista[k]) return;
    if ($visor.hidden) ultimoFoco = document.activeElement;
    actual = k;
    const f = vista[k];
    const img = document.getElementById("galVisorImg");
    img.classList.remove("is-lista");
    img.onload = () => img.classList.add("is-lista");
    img.referrerPolicy = "no-referrer";
    img.src = f.grande;
    img.alt = (f.titulo || "Torta") + " — " + f.ocasion;
    document.getElementById("galVisorOca").textContent = emojiDe(f.ocasion) + " " + f.ocasion;
    document.getElementById("galVisorTit").textContent = f.titulo || "Torta de " + f.ocasion.toLowerCase();
    document.getElementById("galVisorDesc").textContent = f.descripcion;
    document.getElementById("galVisorPos").textContent = (k + 1) + " de " + vista.length;
    const msg = "Hola GusCake, vi en su galería la torta «" + (f.titulo || f.ocasion) + "» (" + f.ocasion + ") y quiero cotizar una parecida.";
    document.getElementById("galVisorWa").href = "https://wa.me/" + WA + "?text=" + encodeURIComponent(msg);
    $visor.querySelector("[data-ant]").hidden = vista.length < 2;
    $visor.querySelector("[data-sig]").hidden = vista.length < 2;
    if ($visor.hidden) {
      $visor.hidden = false;
      document.body.classList.add("gal-bloqueo");
      requestAnimationFrame(() => $visor.classList.add("is-abierto"));
      $visor.querySelector("[data-cerrar]").focus({ preventScroll: true });
    }
    // Precarga la siguiente para que pasar de foto sea instantáneo.
    const sig = vista[(k + 1) % vista.length];
    if (sig) { const pre = new Image(); pre.referrerPolicy = "no-referrer"; pre.src = sig.grande; }
  }
  function cerrar() {
    $visor.classList.remove("is-abierto");
    document.body.classList.remove("gal-bloqueo");
    setTimeout(() => { $visor.hidden = true; }, P.reducido() ? 0 : 200);
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus({ preventScroll: true });
  }
  const mover = (d) => abrir((actual + d + vista.length) % vista.length);

  $filtros.addEventListener("click", (e) => {
    const b = e.target.closest(".gal-chip");
    if (b) aplicarFiltro(b.dataset.f);
  });
  $grid.addEventListener("click", (e) => {
    const b = e.target.closest(".gal-item");
    if (b) abrir(+b.dataset.k);
  });
  $visor.addEventListener("click", (e) => {
    if (e.target === $visor || e.target.closest("[data-cerrar]")) cerrar();
    else if (e.target.closest("[data-ant]")) mover(-1);
    else if (e.target.closest("[data-sig]")) mover(1);
  });
  document.addEventListener("keydown", (e) => {
    if ($visor.hidden) return;
    if (e.key === "Escape") cerrar();
    if (e.key === "ArrowLeft") mover(-1);
    if (e.key === "ArrowRight") mover(1);
    if (e.key === "Tab") {   // el foco no se escapa del visor
      const enfocables = [...$visor.querySelectorAll("button:not([hidden]), a[href]")];
      const i = enfocables.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); enfocables[enfocables.length - 1].focus(); }
      else if (!e.shiftKey && i === enfocables.length - 1) { e.preventDefault(); enfocables[0].focus(); }
    }
  });
  // Deslizar con el dedo para pasar de foto.
  let x0 = null;
  $visor.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  $visor.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) mover(dx > 0 ? -1 : 1);
    x0 = null;
  });
  window.addEventListener("hashchange", leerHash);

  // ---------- Datos estructurados para Google ----------
  function datosGoogle() {
    P.ldJson("ld-galeria", {
      "@context": "https://schema.org",
      "@type": "ImageGallery",
      "name": "Tortas que hicimos — GusCake",
      "url": "https://guscake.cl/galeria/",
      "isPartOf": { "@id": "https://guscake.cl/galeria/#pagina" },
      "image": fotos.slice(0, 40).map((f) => ({
        "@type": "ImageObject",
        "contentUrl": f.grande,
        "name": f.titulo || "Torta de " + f.ocasion.toLowerCase(),
        "description": [f.ocasion, f.descripcion].filter(Boolean).join(". "),
        "creator": { "@type": "Organization", "name": "GusCake" },
        "creditText": "GusCake",
        "copyrightNotice": "GusCake",
      })),
    });
  }

  if (window.GC_SITIO && GC_SITIO.galeria) GC_SITIO.galeria().then(iniciar).catch(() => iniciar([]));
  else iniciar([]);
})();
