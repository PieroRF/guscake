/* ==========================================================
   GUS CAKE — Funciones comunes de las páginas «Tortas que hicimos»
   (galeria/) y «Preguntas frecuentes» (preguntas-frecuentes/):
   menú del celular, año del pie y utilidades de texto.
   ========================================================== */
(function () {
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  const toggle = document.getElementById("navToggle");
  const menu = document.getElementById("mobileNav");
  if (toggle && menu) {
    toggle.addEventListener("click", () => {
      const open = menu.classList.toggle("open");
      toggle.classList.toggle("active", open);
      toggle.setAttribute("aria-expanded", String(open));
    });
    menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
      menu.classList.remove("open");
      toggle.classList.remove("active");
      toggle.setAttribute("aria-expanded", "false");
    }));
  }

  window.GC_PAG = {
    esc: (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    // «Baby shower» → «baby-shower» (para enlaces como galeria/#baby-shower)
    slug: (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    sinTilde: (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
    // Agrega (o reemplaza) un bloque de datos estructurados para Google.
    ldJson(id, datos) {
      let el = document.getElementById(id);
      if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = id; document.head.appendChild(el); }
      el.textContent = JSON.stringify(datos);
    },
    reducido: () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
})();
