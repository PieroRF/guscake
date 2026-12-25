/* ==========================================================
   GUS CAKE — Preguntas frecuentes (preguntas-frecuentes/index.html)
   Las preguntas se manejan en Administración → Página web →
   Preguntas frecuentes. El HTML trae las preguntas iniciales (así
   Google las lee aunque no ejecute código); si el panel tiene
   preguntas guardadas, se dibujan esas en su lugar.
   ========================================================== */
(function () {
  const P = window.GC_PAG;
  const EMOJI = {
    "pedidos-y-anticipacion": "📅", "despacho-y-retiro": "🚚", "conservacion": "❄️",
    "alergenos-e-ingredientes": "🌾", "pagos-y-cancelaciones": "💳",
  };
  const emojiDe = (c) => EMOJI[P.slug(c)] || "💡";
  const $lista = document.getElementById("faqLista");
  const $temas = document.getElementById("faqTemas");
  const $buscar = document.getElementById("faqBuscar");
  const $cuenta = document.getElementById("faqCuenta");
  const $sin = document.getElementById("faqSin");

  // ---------- Dibujar (mismo HTML que trae la página) ----------
  function agrupar(filas) {
    const grupos = [];
    filas.forEach((f) => {
      const cat = String(f.categoria || "").trim() || "Otras preguntas";
      let g = grupos.find((x) => x.cat === cat);
      if (!g) grupos.push(g = { cat, items: [] });
      g.items.push({ q: String(f.pregunta).trim(), r: String(f.respuesta).trim() });
    });
    return grupos;
  }
  const parrafos = (t) => t.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => "<p>" + P.esc(l) + "</p>").join("");

  function dibujar(filas) {
    const grupos = agrupar(filas);
    const usados = {};
    const idDe = (q) => { let s = "p-" + P.slug(q).slice(0, 60), n = s, k = 2; while (usados[n]) n = s + "-" + k++; usados[n] = 1; return n; };
    $temas.innerHTML = grupos.map((g) => '<a href="#tema-' + P.slug(g.cat) + '" data-tema="' + P.slug(g.cat) + '"><span aria-hidden="true">' + emojiDe(g.cat) + "</span>" + P.esc(g.cat) + " <small>" + g.items.length + "</small></a>").join("");
    $lista.querySelectorAll(".faq-grupo").forEach((el) => el.remove());
    const html = grupos.map((g) =>
      '<section class="faq-grupo" id="tema-' + P.slug(g.cat) + '" data-tema="' + P.slug(g.cat) + '"><h2><span aria-hidden="true">' + emojiDe(g.cat) + "</span>" + P.esc(g.cat) + "</h2>" +
      g.items.map((it) => '<details class="faq-item" id="' + idDe(it.q) + '"><summary><span class="faq-q">' + P.esc(it.q) + '</span><span class="faq-ico" aria-hidden="true"></span></summary><div class="faq-r">' + parrafos(it.r) + "</div></details>").join("") +
      "</section>").join("");
    $sin.insertAdjacentHTML("beforebegin", html);
    P.ldJson("ld-faq", {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": grupos.flatMap((g) => g.items.map((it) => ({
        "@type": "Question", "name": it.q,
        "acceptedAnswer": { "@type": "Answer", "text": it.r },
      }))),
    });
  }

  // ---------- Búsqueda ----------
  function marcar(el, original, q) {
    if (!q) { el.textContent = original; return; }
    const base = P.sinTilde(original);
    let html = "", desde = 0, i;
    while ((i = base.indexOf(q, desde)) !== -1) {
      html += P.esc(original.slice(desde, i)) + "<mark>" + P.esc(original.slice(i, i + q.length)) + "</mark>";
      desde = i + q.length;
    }
    el.innerHTML = html + P.esc(original.slice(desde));
  }
  function buscar() {
    const q = P.sinTilde($buscar.value.trim());
    let total = 0;
    $lista.querySelectorAll(".faq-grupo").forEach((g) => {
      let visibles = 0;
      g.querySelectorAll(".faq-item").forEach((it) => {
        const qEl = it.querySelector(".faq-q");
        if (!qEl.dataset.txt) qEl.dataset.txt = qEl.textContent;
        const respuesta = it.querySelector(".faq-r").textContent;
        const ok = !q || P.sinTilde(qEl.dataset.txt + " " + respuesta).indexOf(q) !== -1;
        it.hidden = !ok;
        marcar(qEl, qEl.dataset.txt, q);
        // Si la palabra está en la respuesta, se abre para que se vea.
        if (q && ok && P.sinTilde(respuesta).indexOf(q) !== -1) it.open = true;
        if (ok) visibles++;
      });
      g.hidden = !visibles;
      total += visibles;
    });
    $sin.hidden = total > 0;
    $cuenta.textContent = q ? (total ? total + (total === 1 ? " pregunta encontrada" : " preguntas encontradas") : "") : "";
    if (!total) document.getElementById("faqSinWa").href = "https://wa.me/56920679622?text=" + encodeURIComponent("Hola GusCake, tengo una pregunta: " + $buscar.value.trim());
    $temas.querySelectorAll("a").forEach((a) => { const g = document.getElementById("tema-" + a.dataset.tema); a.hidden = !g || g.hidden; });
  }
  let t = null;
  $buscar.addEventListener("input", () => { clearTimeout(t); t = setTimeout(buscar, 120); });

  // ---------- Tema activo al bajar por la página ----------
  function seguirTemas() {
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((ents) => {
      ents.forEach((e) => {
        if (!e.isIntersecting) return;
        $temas.querySelectorAll("a").forEach((a) => a.classList.toggle("is-activo", a.dataset.tema === e.target.dataset.tema));
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    $lista.querySelectorAll(".faq-grupo").forEach((g) => io.observe(g));
  }

  // Un enlace a una pregunta (…/preguntas-frecuentes/#p-…) la abre.
  function abrirDesdeHash() {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.classList.contains("faq-item")) { el.open = true; el.scrollIntoView({ block: "center", behavior: P.reducido() ? "auto" : "smooth" }); }
  }
  window.addEventListener("hashchange", abrirDesdeHash);
  // Solo una respuesta abierta a la vez dentro de cada tema (más fácil de leer en el celular).
  $lista.addEventListener("toggle", (e) => {
    const it = e.target;
    if (!it.classList || !it.classList.contains("faq-item") || !it.open || $buscar.value.trim()) return;
    it.closest(".faq-grupo").querySelectorAll(".faq-item[open]").forEach((o) => { if (o !== it) o.open = false; });
  }, true);

  function listo() { seguirTemas(); abrirDesdeHash(); if ($buscar.value) buscar(); }
  if (window.GC_SITIO && GC_SITIO.faq) {
    GC_SITIO.faq().then((filas) => { if (filas && filas.length) dibujar(filas); listo(); }).catch(listo);
  } else listo();
})();
