/* ==========================================================
   AVISOS QUE CREA EL EQUIPO (Administración → Página web → Avisos)
   Cada aviso tiene un formato:
   - franja    franja de color arriba de la página
   - cinta     texto en movimiento arriba de la página
   - flotante  mensaje en la esquina de abajo a la izquierda
   - ventana   letrero que se abre al entrar (avisos.js)
   - cartel    recuadro grande dentro de la página
   Se muestra uno por formato: el primero de la lista que esté encendido y
   dentro de sus fechas. Si la persona lo cierra, no vuelve en esa visita.
   Este archivo lo carga secciones.js solo cuando hay algo que mostrar.
   ========================================================== */
(function () {
  const datos = window.GC_AVISOS_WEB;
  if (!datos) return;
  const { filas, base, portada } = datos;
  const COLORES = ["dorado", "rojo", "verde", "morado", "naranjo", "rosado"];
  const CERRADOS = "gc_avisos_cerrados";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  const clave = (r) => [r.formato, r.titulo, r.texto].join("|");
  const cerrados = () => { try { return JSON.parse(sessionStorage.getItem(CERRADOS) || "[]"); } catch (_) { return []; } };
  const recordar = (r) => { try { sessionStorage.setItem(CERRADOS, JSON.stringify(cerrados().concat(clave(r)).slice(-20))); } catch (_) { /* sin almacenamiento */ } };

  // A dónde lleva el botón: una sección de la página o un enlace https.
  function enlaceDe(r) {
    const e = r.enlace === "otro" ? r.enlace_otro : r.enlace;
    if (!e || !r.boton) return null;
    if (portada && e[0] === "#") return { href: e, fuera: false };
    try {
      const u = new URL(e, base);
      return /^https?:$/.test(u.protocol) ? { href: u.href, fuera: u.origin !== location.origin } : null;
    } catch (_) { return null; }
  }
  const boton = (r, clase) => {
    const e = enlaceDe(r);
    return e ? '<a class="' + clase + '" href="' + esc(e.href) + '"' + (e.fuera ? ' target="_blank" rel="noopener"' : "") + ">" + esc(r.boton) + "</a>" : "";
  };
  function caja(etiqueta, clase, r, html) {
    const el = document.createElement(etiqueta);
    el.className = "gcav " + clase;
    el.dataset.color = COLORES.indexOf(r.color) !== -1 ? r.color : "dorado";
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", "Aviso de GusCake");
    el.innerHTML = html;
    el.addEventListener("click", (e) => {
      if (!e.target.closest(".gcav-x")) return;
      recordar(r);
      const fin = () => el.remove();
      if (!el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return fin();
      const a = clase === "gcav-flotante"
        ? el.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(16px)" }], { duration: 220, easing: "ease" })
        : el.animate([{ height: el.offsetHeight + "px", opacity: 1, overflow: "hidden" }, { height: "0px", opacity: 0, overflow: "hidden" }], { duration: 240, easing: "ease" });
      a.onfinish = fin;
    });
    return el;
  }
  const cerrar = '<button type="button" class="gcav-x" aria-label="Cerrar aviso">' + X + "</button>";

  const DIBUJAR = {
    franja(r) {
      document.body.prepend(caja("div", "gcav-franja", r, "<p><span>" + esc(r.texto) + "</span>" + boton(r, "gcav-link") + "</p>" + cerrar));
    },
    cinta(r) {
      const una = "<span>" + esc(r.texto) + '</span><i aria-hidden="true">✦</i>';
      const veces = Math.max(3, Math.ceil(2600 / (r.texto.length * 9 + 60)));
      const mitad = '<div class="gcav-tira">' + una + '<div class="gcav-rep" aria-hidden="true">' + una.repeat(veces - 1) + "</div></div>";
      const el = caja("div", "gcav-cinta", r, '<div class="gcav-pista">' + mitad + mitad.replace('class="gcav-tira"', 'class="gcav-tira" aria-hidden="true"') + "</div>" + boton(r, "gcav-link") + cerrar);
      document.body.prepend(el);
      // La misma velocidad para textos cortos y largos.
      const pista = el.querySelector(".gcav-pista"), ancho = el.querySelector(".gcav-tira").offsetWidth;
      pista.style.setProperty("--tira", ancho + "px");
      pista.style.animationDuration = Math.round(ancho / 55) + "s";
    },
    flotante(r) {
      setTimeout(() => document.body.appendChild(caja("div", "gcav-flotante", r,
        (r.titulo ? "<strong>" + esc(r.titulo) + "</strong>" : "") + "<p>" + esc(r.texto) + "</p>" + boton(r, "gcav-btn") + cerrar)), 1800);
    },
    cartel(r) {
      const el = caja("section", "gcav-cartel", r,
        '<div class="gcav-cartel-in">' + (r.titulo ? "<h2>" + esc(r.titulo) + "</h2>" : "") + "<p>" + esc(r.texto) + "</p>" + boton(r, "gcav-btn") + cerrar + "</div>");
      const hero = portada && document.querySelector(".hero");
      const main = document.querySelector("main") || document.body;
      if (hero) hero.after(el); else main.prepend(el);
    },
    ventana(r) {
      const abrir = () => {
        // Si hay una promoción con descuento, su letrero va primero: este espera a la página siguiente.
        if (document.querySelector(".gca-overlay") || (portada && window.GC_PROMO && window.GC_PROMO.activa && !window.GC_PROMO.vista())) return;
        const e = enlaceDe(r);
        const v = window.GC_AVISO.abrir({ color: r.color, titulo: r.titulo, texto: r.texto, boton: e ? r.boton : "", enlace: e ? e.href : "" });
        if (v) recordar(r);
      };
      const listo = () => setTimeout(abrir, 700);
      if (window.GC_AVISO) return listo();
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = base + "avisos.css";
      const s = document.createElement("script");
      s.src = base + "avisos.js"; s.onload = listo;
      document.head.append(css, s);
    },
  };

  function mostrar() {
    const yaCerrados = cerrados();
    // La cinta va primero para que, si hay franja, quede encima.
    ["cinta", "franja", "cartel", "flotante", "ventana"].forEach((f) => {
      const r = filas.find((x) => x.formato === f);
      if (r && yaCerrados.indexOf(clave(r)) === -1) DIBUJAR[f](r);
    });
  }
  // En la portada espera a que termine la animación del logo.
  function empezar() {
    if (document.getElementById("splash") && !window.__splashDone) window.addEventListener("gc:splashdone", mostrar, { once: true });
    else mostrar();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", empezar, { once: true });
  else empezar();
})();
