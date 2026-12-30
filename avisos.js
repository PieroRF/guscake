/* ==========================================================
   VENTANA DE AVISO (diseño "letrero")
   Un cartel que cuelga de dos cadenas de oro, con marco dorado metálico,
   el título que se enciende como un tubo de neón y una tira de luces
   abajo: la misma línea de la decoración de Navidad. La usan los avisos
   de Administración → Página web → Avisos y la promoción con descuento.

   GC_AVISO.abrir({ color, eyebrow, titulo, texto, detalle, porcentaje,
                    reloj, redes, boton, enlace, legal, alCerrar })
   ========================================================== */
(function () {
  const TEMAS = ["dorado", "rojo", "verde", "morado", "naranjo", "rosado"];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Cada letra en su propio span: la ola de luz recorre el título. Las letras
  // van agrupadas por palabra para que un título largo baje de línea sin cortarlas.
  // Los emojis quedan enteros y sin el relleno dorado.
  const signos = (t) => (window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter("es").segment(t), (x) => x.segment) : Array.from(t));
  function letras(texto) {
    let i = 0;
    return String(texto).trim().split(/\s+/).map((palabra) => {
      const partes = signos(palabra);
      return '<span class="gca-palabra' + (partes.length > 16 ? " gca-palabra--larga" : "") + '" aria-hidden="true">' + partes.map((ch) =>
        /\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F/u.test(ch)
          ? '<span class="gca-emoji">' + esc(ch) + "</span>"
          : '<span class="l" style="--i:' + (i++) + '">' + esc(ch) + "</span>").join("") + "</span>";
    }).join(" ");
  }

  function abrir(o) {
    if (document.querySelector(".gca-overlay")) return null;
    const tema = TEMAS.indexOf(o.color) !== -1 ? o.color : "dorado";
    const enlace = /^(https?:\/\/|#)/i.test(o.enlace || "") ? o.enlace : "";
    const externo = /^https?:\/\//i.test(enlace) && new URL(enlace).origin !== location.origin;
    const base = (window.GC_SITIO && window.GC_SITIO.base) || "";   // el logo se encuentra desde cualquier página
    const focos = Array.from({ length: 14 }, (_, k) => '<i style="--k:' + k + '"></i>').join("");
    // El dorado de neón es para títulos y frases cortas. Un mensaje largo sin
    // título va como texto normal, grande y claro, para que se pueda leer.
    const frase = !o.titulo && String(o.texto || "").trim().length <= 32;
    const titulo = o.titulo || (frase ? o.texto : "") || "";
    const texto = frase ? "" : o.texto || "";
    const claseTexto = "gca-texto" + (titulo ? "" : " gca-texto--solo") + (texto.length > 120 ? " gca-texto--largo" : "");

    const ov = document.createElement("div");
    ov.className = "gca-overlay";
    ov.dataset.tema = tema;
    ov.innerHTML =
      '<div class="gca" role="dialog" aria-modal="true" aria-labelledby="' + (titulo ? "gcaTitulo" : "gcaTexto") + '"' + (titulo && texto ? ' aria-describedby="gcaTexto"' : "") + ">" +
        '<div class="gca-swing">' +
          '<span class="gca-cuerda gca-cuerda--izq" aria-hidden="true"></span><span class="gca-cuerda gca-cuerda--der" aria-hidden="true"></span>' +
          '<div class="gca-cartel">' +
            '<span class="gca-brillo" aria-hidden="true"></span>' +
            '<span class="gca-sello" aria-hidden="true"><img src="' + base + 'img/logo.svg" alt="" onerror="this.onerror=null;this.src=\'' + base + 'img/logo-icon.png\'"></span>' +
            '<button type="button" class="gca-cerrar" aria-label="Cerrar">×</button>' +
            '<i class="gca-destello" style="--x:8%;--y:20%;--d:0s" aria-hidden="true"></i>' +
            '<i class="gca-destello" style="--x:94%;--y:52%;--d:-1.3s" aria-hidden="true"></i>' +
            '<i class="gca-destello" style="--x:7%;--y:80%;--d:-2.6s" aria-hidden="true"></i>' +
            '<div class="gca-cuerpo">' +
              (o.eyebrow ? '<p class="gca-eyebrow">' + esc(o.eyebrow) + "</p>" : "") +
              (o.porcentaje ? '<div class="gca-pct" aria-hidden="true"><b>' + esc(o.porcentaje) + "<small>%</small></b><span>dcto.</span></div>" : "") +
              (titulo ? '<h2 class="gca-titulo" id="gcaTitulo"><span class="gca-sr">' + esc(titulo) + "</span>" + letras(titulo) + "</h2>" : "") +
              (texto ? '<p class="' + claseTexto + '" id="gcaTexto">' + esc(texto) + "</p>" : "") +
              (o.detalle ? '<p class="gca-detalle">' + esc(o.detalle) + "</p>" : "") +
              (o.reloj ? '<p class="gca-label">Termina en</p><div class="gca-reloj" role="timer" aria-live="off">' +
                '<span><b data-u="d">00</b><small>días</small></span><span><b data-u="h">00</b><small>horas</small></span>' +
                '<span><b data-u="m">00</b><small>min</small></span><span><b data-u="s">00</b><small>seg</small></span></div>' : "") +
              (o.redes || "") +
              (o.boton && enlace ? '<a class="gca-cta" href="' + esc(enlace) + '"' + (externo ? ' target="_blank" rel="noopener"' : "") + ">" + esc(o.boton) + "</a>" : "") +
              '<button type="button" class="gca-luego">Ahora no</button>' +
              (o.legal ? '<p class="gca-legal">' + esc(o.legal) + "</p>" : "") +
            "</div>" +
            '<span class="gca-focos" aria-hidden="true">' + focos + "</span>" +
          "</div>" +
        "</div>" +
      "</div>";
    document.body.appendChild(ov);

    // El título va en una línea si cabe con buena letra; si no, baja a varias líneas.
    const h = ov.querySelector(".gca-titulo");
    const LETRA_MIN = 26;
    const ajustar = () => {
      if (!h) return;
      const achicar = (size, min) => {
        h.style.fontSize = size + "px";
        for (let i = 0; i < 6 && size > min && h.scrollWidth > h.clientWidth + 1; i++) {
          size = Math.max(min, Math.floor(size * (h.clientWidth / h.scrollWidth) * 2) / 2);
          h.style.fontSize = size + "px";
        }
      };
      h.classList.remove("is-varias");
      h.style.fontSize = "";
      const normal = parseFloat(getComputedStyle(h).fontSize);
      achicar(normal, LETRA_MIN);
      if (h.scrollWidth <= h.clientWidth + 1) return;
      h.classList.add("is-varias");
      achicar(titulo.length > 40 ? LETRA_MIN : Math.min(normal, 31), 18);
    };
    ajustar();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajustar);
    window.addEventListener("resize", ajustar);

    // Temporizador (días solo si queda más de uno)
    let reloj = null;
    if (o.reloj) {
      const el = {};
      ov.querySelectorAll(".gca-reloj b").forEach((b) => { el[b.dataset.u] = b; });
      const dos = (n) => String(n).padStart(2, "0");
      const tic = () => {
        const t = Math.floor(Math.max(0, o.reloj - Date.now()) / 1000);
        const d = Math.floor(t / 86400);
        el.d.parentNode.hidden = d < 1;
        el.d.textContent = dos(d);
        el.h.textContent = dos(Math.floor((t % 86400) / 3600));
        el.m.textContent = dos(Math.floor((t % 3600) / 60));
        el.s.textContent = dos(t % 60);
      };
      tic();
      reloj = setInterval(tic, 1000);
    }

    const antes = document.activeElement;
    function cerrar() {
      ov.classList.remove("is-open");
      ov.classList.add("is-saliendo");
      clearInterval(reloj);
      window.removeEventListener("resize", ajustar);
      document.removeEventListener("keydown", tecla);
      setTimeout(() => ov.remove(), reduce() ? 0 : 380);
      if (o.alCerrar) o.alCerrar();
      if (antes && antes.focus) antes.focus({ preventScroll: true });
    }
    function tecla(e) { if (e.key === "Escape") cerrar(); }
    document.addEventListener("keydown", tecla);
    ov.addEventListener("click", (e) => {
      if (e.target === ov || e.target.closest(".gca-cerrar, .gca-luego")) return cerrar();
      // Un enlace interno (#vitrina) cierra la ventana para que se vea a dónde lleva.
      if (e.target.closest('.gca-cta[href^="#"]')) cerrar();
    });
    requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add("is-open")));
    setTimeout(() => {
      const primero = ov.querySelector(".gca-cta, .promo-follow-btn, .gca-cerrar");
      if (primero) primero.focus({ preventScroll: true });
    }, 450);
    return { el: ov, cerrar };
  }

  window.GC_AVISO = { abrir };
})();
