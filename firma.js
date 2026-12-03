// ==========================================================
// GUS CAKE — Firma animada del pie de página
// "GUSCAKES BY GUSTAVO RIQUELME F. SPA" se escribe letra por letra, con un
// cursor parpadeante, cuando el pie de página aparece en pantalla. Al
// terminar, un brillo dorado recorre la frase. Se usa en todas las páginas.
// ==========================================================
(function initFirma() {
  function run() {
    const el = document.querySelector(".footer-id .nw");
    if (!el || el.dataset.firma) return;
    const texto = el.textContent.trim();
    el.dataset.firma = "1";
    el.classList.add("firma");
    el.setAttribute("aria-label", texto);
    // La frase completa queda invisible debajo para reservar su espacio
    // (así el pie no salta mientras se escribe).
    el.innerHTML =
      `<span class="firma-molde" aria-hidden="true"></span>` +
      `<span class="firma-texto" aria-hidden="true"><span class="firma-letras"></span><span class="firma-cursor"></span></span>`;
    el.querySelector(".firma-molde").textContent = texto;
    const letras = el.querySelector(".firma-letras");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      letras.textContent = texto;
      el.classList.add("is-done");
      return;
    }

    function escribir() {
      el.classList.add("is-typing");
      let i = 0;
      (function paso() {
        letras.textContent = texto.slice(0, ++i);
        if (i < texto.length) {
          // pausa un poco más larga después de cada espacio
          setTimeout(paso, texto[i - 1] === " " ? 140 : 65);
        } else {
          el.classList.remove("is-typing");
          el.classList.add("is-done");
        }
      })();
    }

    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        io.disconnect();
        setTimeout(escribir, 300);
      }
    }, { threshold: 1 });
    io.observe(el);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
