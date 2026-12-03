// ==========================================================
// GUS CAKE — Página de Encargos: menú, transiciones y formulario de
// pedidos especiales. "Arma tu torta" tiene su propio archivo
// (arma-tu-torta.js, en esta misma carpeta).
// ==========================================================

// Año dinámico del pie de página
document.getElementById("year").textContent = new Date().getFullYear();

// Menú móvil (mismo comportamiento que la página principal)
(function initMobileNav() {
  const navToggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");
  if (!navToggle || !mobileNav) return;
  navToggle.addEventListener("click", () => {
    const open = mobileNav.classList.toggle("open");
    navToggle.classList.toggle("active", open);
    navToggle.setAttribute("aria-expanded", String(open));
  });
  mobileNav.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => {
      mobileNav.classList.remove("open");
      navToggle.classList.remove("active");
      navToggle.setAttribute("aria-expanded", "false");
    })
  );
})();

// Transición animada al ir a otra página del sitio: la página actual
// se desvanece antes de navegar y la siguiente entra con un fundido.
(function initPageTransitions() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
})();

// Mensaje animado de "formulario enviado" (copia de la función de script.js).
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
    </div>`;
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

// ---------- Formulario de pedidos especiales ----------
// Mismo endpoint de Formspree que usaba la página principal.
(function initOrderForm() {
  const form = document.getElementById("orderForm");
  if (!form) return;
  const note = document.getElementById("formNote");
  const detalle = form.querySelector('textarea[name="detalle"]');

  // Si se llega desde un producto "Por encargo" de la vitrina, el producto
  // viene en el enlace (?encargo=...) y queda escrito en el formulario.
  const encargo = new URLSearchParams(window.location.search).get("encargo");
  if (encargo && detalle) {
    detalle.value = encargo.slice(0, 300) + " ";
    setTimeout(() => detalle.focus({ preventScroll: true }), 600);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    // Honeypot anti-spam: si el campo trampa viene lleno, es un bot -> se descarta.
    if (form.elements._gotcha && form.elements._gotcha.value) return;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    fetch(form.action, {
      method: "POST",
      body: new FormData(form),
      headers: { Accept: "application/json" },
    })
      .then((response) => {
        if (response.ok) {
          form.reset();
          showFormSuccess("Te confirmaremos por WhatsApp a la brevedad.");
        } else {
          note.textContent = "No pudimos enviarlo. Escríbenos directo por WhatsApp, por favor.";
        }
      })
      .catch(() => {
        note.textContent = "No pudimos enviarlo. Escríbenos directo por WhatsApp, por favor.";
      })
      .finally(() => {
        setTimeout(() => (note.textContent = ""), 5000);
      });
  });
})();
