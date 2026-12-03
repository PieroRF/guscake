// ==========================================================
// GUS CAKE — Quiz "¿Qué dulce eres?"
// Botón flotante que abre una ventana con 4 preguntas divertidas; cada respuesta suma puntos a un perfil y el
// resultado recomienda un producto real de la vitrina (con botón para
// agregarlo al carrito) y se puede compartir en redes.
// Usa PRODUCTS, clp(), addToCart(), defaultOption() y trackEvent() de
// script.js (debe cargarse después de él).
// ==========================================================

// ---------- Perfiles (edita aquí) ----------
// productos: partes del nombre de los productos que se recomiendan, en orden
// de preferencia. Se usa el primero que exista en la vitrina; si ninguno
// existe, ese perfil no puede salir como resultado.
const QUIZ_PERFILES = {
  clasico:   { nombre: "Clásico de corazón",      emoji: "🍯", texto: "Sabes que lo tradicional nunca falla. Eres cálido, leal y con alma de once en familia: el manjar corre por tus venas.", productos: ["alfajor de amor", "manjar nuez", "hoja manjar", "alfajor tradicional"] },
  choco:     { nombre: "Chocolatero sin remedio", emoji: "🍫", texto: "Intenso, apasionado y sin medias tintas. Cuando algo te gusta, te gusta de verdad (y si lleva chocolate, mejor).", productos: ["choco ganache", "choco brownie", "cookies and cream"] },
  frutal:    { nombre: "Fresco y frutal",         emoji: "🍋", texto: "Luminoso y lleno de energía. Te encanta el equilibrio entre lo dulce y un toque ácido que despierta los sentidos.", productos: ["pie de limon", "frambuesa", "maracuya"] },
  elegante:  { nombre: "Elegante y detallista",   emoji: "✨", texto: "Te fijas en cada detalle y disfrutas lo bonito. Para ti, un dulce también se come con los ojos.", productos: ["macarons", "red velvet"] },
  compartir: { nombre: "Alma de la fiesta",       emoji: "🎉", texto: "Donde llegas hay celebración. Lo tuyo es compartir, probar un poquito de todo y que nadie se quede sin su parte.", productos: ["gusbox", "pastelitos premium", "mix de tartas"] },
  sureno:    { nombre: "Corazón sureño",          emoji: "🌧️", texto: "Lluvia en la ventana, chimenea y algo rico al horno. Te gustan los sabores honestos que abrazan.", productos: ["kuchen", "tres leches"] },
  navidad:   { nombre: "Espíritu navideño",       emoji: "🎄", texto: "Para ti diciembre es el mejor mes del año. Luces, regalos y el aroma de las especias te hacen feliz.", productos: ["box navideno xl", "pan de pascua grande", "box navideno", "galletas jengibre"] },
};

// ---------- Preguntas (edita aquí) ----------
// Cada respuesta suma 1 punto a los perfiles de "suma". Una respuesta con
// soloSi: "navidad" aparece solo si hay productos de esa categoría a la venta.
const QUIZ_PREGUNTAS = [
  {
    pregunta: "¿Cuál es tu plan ideal para un sábado?",
    respuestas: [
      { emoji: "🛋️", texto: "Maratón de series con manta", suma: ["choco"] },
      { emoji: "🧺", texto: "Picnic al aire libre", suma: ["frutal"] },
      { emoji: "🥳", texto: "Junta con amigos hasta tarde", suma: ["compartir"] },
      { emoji: "☕", texto: "Once con la familia", suma: ["clasico", "sureno"] },
    ],
  },
  {
    pregunta: "Elige la palabra que mejor te define",
    respuestas: [
      { emoji: "🔥", texto: "Intenso", suma: ["choco"] },
      { emoji: "🌿", texto: "Fresco", suma: ["frutal"] },
      { emoji: "💎", texto: "Detallista", suma: ["elegante"] },
      { emoji: "🤎", texto: "Auténtico", suma: ["clasico"] },
    ],
  },
  {
    pregunta: "¿Qué no puede faltar en tu mesa?",
    respuestas: [
      { emoji: "🍯", texto: "Manjar, siempre manjar", suma: ["clasico"] },
      { emoji: "🍓", texto: "Algo con un toque ácido", suma: ["frutal"] },
      { emoji: "🍰", texto: "Variedad: un poquito de todo", suma: ["compartir"] },
      { emoji: "📸", texto: "Algo lindo para la foto", suma: ["elegante"] },
      { emoji: "🎄", texto: "Pan de pascua y galletas de jengibre", suma: ["navidad", "navidad"], soloSi: "navidad" },
    ],
  },
  {
    pregunta: "Si fueras un lugar de Chile, serías…",
    respuestas: [
      { emoji: "🌲", texto: "El sur, con lluvia y chimenea", suma: ["sureno"] },
      { emoji: "🏜️", texto: "El desierto: intenso y sorprendente", suma: ["choco"] },
      { emoji: "🏖️", texto: "La playa en pleno verano", suma: ["frutal"] },
      { emoji: "🎨", texto: "Valparaíso: colorido y lleno de vida", suma: ["elegante", "compartir"] },
    ],
  },
];

const QUIZ_URL = "https://guscake.cl/#quiz";

(function initQuiz() {
  // ---------- Botón flotante + ventana ----------
  // El quiz no ocupa espacio en la página: es un botón pequeño sobre el de
  // WhatsApp que abre una ventana. La "×" del botón lo oculta durante la visita.
  const FAB_OFF_KEY = "gc_quiz_fab_off";
  const fab = document.createElement("div");
  fab.className = "quiz-fab";
  fab.innerHTML = `
    <button type="button" class="quiz-fab-open" aria-haspopup="dialog" aria-label="¿No sabes qué pedir? Haz el quiz">
      <span class="quiz-fab-emoji" aria-hidden="true">🍰</span>
      <span class="quiz-fab-text" aria-hidden="true">
        <strong>¿No sabes qué pedir?</strong>
      </span>
    </button>
    <button type="button" class="quiz-fab-close" aria-label="Ocultar el quiz">×</button>`;
  const modal = document.createElement("div");
  modal.className = "quiz-modal";
  modal.innerHTML = `
    <div class="quiz-card" role="dialog" aria-modal="true" aria-label="Quiz ¿No sabes qué pedir?">
      <button type="button" class="quiz-modal-close" aria-label="Cerrar el quiz">×</button>
      <div class="quiz-body" aria-live="polite"></div>
    </div>`;
  document.body.append(fab, modal);
  const card = modal.querySelector(".quiz-body");
  let lastFocus = null;

  function openQuiz() {
    lastFocus = document.activeElement;
    if (!card.firstChild) renderIntro();
    modal.classList.add("is-open");
    document.body.classList.add("quiz-locked");
    setTimeout(() => modal.querySelector(".quiz-start, .quiz-answer, .quiz-modal-close").focus({ preventScroll: true }), 50);
    track("quiz_abrir", {});
  }
  function closeQuiz() {
    modal.classList.remove("is-open");
    document.body.classList.remove("quiz-locked");
    if (location.hash === "#quiz") history.replaceState(null, "", location.pathname + location.search);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  fab.querySelector(".quiz-fab-open").addEventListener("click", openQuiz);
  fab.querySelector(".quiz-fab-close").addEventListener("click", () => {
    fab.classList.remove("is-visible");
    try { sessionStorage.setItem(FAB_OFF_KEY, "1"); } catch (_) { /* sin almacenamiento */ }
  });
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest(".quiz-modal-close")) closeQuiz();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("is-open")) closeQuiz();
  });

  // El botón aparece unos segundos después de la bienvenida (si no se ocultó).
  let fabOff = false;
  try { fabOff = !!sessionStorage.getItem(FAB_OFF_KEY); } catch (_) { /* sin almacenamiento */ }
  const ready = typeof splashDone !== "undefined" ? splashDone : Promise.resolve();
  ready.then(() => {
    // Un enlace compartido (guscake.cl/#quiz) abre el quiz directamente.
    if (location.hash === "#quiz") setTimeout(openQuiz, 400);
    if (fabOff) return;
    // Entra completo (con un pequeño destello) y, tras unos segundos, se
    // achica a solo el ícono para no tapar la página. Al pasar el mouse
    // o enfocarlo vuelve a mostrar el texto.
    setTimeout(() => {
      fab.classList.add("is-visible");
      setTimeout(() => fab.classList.add("is-compact"), 9000);
    }, 2500);
  });
  window.addEventListener("hashchange", () => { if (location.hash === "#quiz") openQuiz(); });
  const money = (n) => (typeof clp === "function" ? clp(n) : "$" + n.toLocaleString("es-CL"));
  const track = (name, params) => { if (typeof trackEvent === "function") trackEvent(name, params); };
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const list = () => (typeof PRODUCTS !== "undefined" ? PRODUCTS : []);
  const hasCategory = (cat) => list().some(p => p.category === cat && p.tagVariant !== "agotado");

  const onSale = (x) => x.tagVariant !== "agotado" && !x.soon && x.prices && x.prices.length;

  // Productos de un perfil que están a la venta, en el orden de su lista.
  function productsFor(key) {
    const perfil = QUIZ_PERFILES[key];
    if (!perfil) return [];
    const out = [];
    perfil.productos.forEach(frag => {
      const f = norm(frag);
      list().filter(x => onSale(x) && norm(x.name).includes(f)).forEach(p => {
        if (!out.includes(p)) out.push(p);
      });
    });
    return out;
  }
  const productFor = (key) => productsFor(key)[0] || null;

  // Recomendaciones del resultado (hasta 3): el dulce ideal y, para completar,
  // otros del mismo perfil, luego del perfil que quedó segundo (y así), y si
  // aún faltan, de la misma categoría del dulce ideal.
  function recommendationsFor(key) {
    const out = [];
    const add = (p) => { if (p && out.length < 3 && !out.includes(p)) out.push(p); };
    const propios = productsFor(key);
    propios.slice(0, 2).forEach(add);
    // El tercero viene del perfil que quedó más cerca, para dar variedad
    // (solo perfiles que sumaron puntos en sus respuestas).
    Object.keys(QUIZ_PERFILES)
      .filter(k => k !== key && (puntos[k] || 0) > 0)
      .sort((a, b) => (puntos[b] || 0) - (puntos[a] || 0))
      .forEach(k => productsFor(k).forEach(add));
    propios.forEach(add);
    const main = out[0];
    if (main) list().filter(x => onSale(x) && x.category === main.category).forEach(add);
    list().filter(onSale).forEach(add);
    return out;
  }

  let preguntas = [];
  let current = 0;
  let puntos = {};
  let ultimo = null;

  function renderIntro() {
    card.innerHTML = `
      <div class="quiz-screen quiz-intro">
        <div class="quiz-floaters" aria-hidden="true"><span>🍫</span><span>🍋</span><span>🧁</span><span>🎉</span><span>✨</span></div>
        <p class="eyebrow">Quiz GusCake</p>
        <h2 class="quiz-title">¿No sabes qué pedir?</h2>
        <p class="quiz-lead">Responde 4 preguntas rápidas y descubre el dulce que va con tu personalidad.</p>
        <button type="button" class="btn btn-primary quiz-start">Descubrirlo ✨</button>
      </div>`;
  }

  function start() {
    // Las respuestas de temporada solo aparecen si hay productos a la venta.
    preguntas = QUIZ_PREGUNTAS.map(q => ({
      ...q,
      respuestas: q.respuestas.filter(r => !r.soloSi || hasCategory(r.soloSi)),
    }));
    current = 0;
    puntos = {};
    ultimo = null;
    track("quiz_inicio", {});
    renderQuestion();
  }

  function renderQuestion() {
    const q = preguntas[current];
    const dots = preguntas.map((_, i) =>
      `<span class="quiz-dot${i < current ? " is-done" : ""}${i === current ? " is-current" : ""}"></span>`).join("");
    card.innerHTML = `
      <div class="quiz-screen quiz-question">
        <div class="quiz-progress">
          <span class="quiz-step">Pregunta ${current + 1} de ${preguntas.length}</span>
          <span class="quiz-dots" aria-hidden="true">${dots}</span>
        </div>
        <h3 class="quiz-q" tabindex="-1">${q.pregunta}</h3>
        <div class="quiz-answers${q.respuestas.length % 2 ? " quiz-answers--odd" : ""}">
          ${q.respuestas.map((r, i) => `
            <button type="button" class="quiz-answer" data-i="${i}" style="--i:${i}">
              <span class="quiz-answer-emoji" aria-hidden="true">${r.emoji}</span>
              <span class="quiz-answer-text">${r.texto}</span>
            </button>`).join("")}
        </div>
        ${current > 0 ? `<button type="button" class="quiz-back">← Pregunta anterior</button>` : ""}
      </div>`;
  }

  const historial = [];
  function answer(i) {
    const r = preguntas[current].respuestas[i];
    r.suma.forEach(k => { puntos[k] = (puntos[k] || 0) + 1; });
    historial[current] = r;
    ultimo = r.suma[0];
    if (current < preguntas.length - 1) {
      current++;
      renderQuestion();
      card.querySelector(".quiz-q").focus({ preventScroll: true });
    } else {
      renderResult();
    }
  }

  function back() {
    if (current === 0) return;
    current--;
    const r = historial[current];
    if (r) r.suma.forEach(k => { puntos[k] = Math.max(0, (puntos[k] || 0) - 1); });
    renderQuestion();
  }

  function pickProfile() {
    // Mayor puntaje entre los perfiles que tienen un producto a la venta;
    // en empate gana el de la última respuesta, y si no, el primero de la lista.
    const keys = Object.keys(QUIZ_PERFILES).filter(k => productFor(k));
    if (!keys.length) return null;
    let best = keys[0];
    keys.forEach(k => {
      const a = puntos[k] || 0, b = puntos[best] || 0;
      if (a > b || (a === b && k === ultimo)) best = k;
    });
    return best;
  }

  function renderResult() {
    const key = pickProfile();
    const perfil = key && QUIZ_PERFILES[key];
    const p = key && productFor(key);
    if (!perfil || !p) {
      card.innerHTML = `
        <div class="quiz-screen quiz-result">
          <h3 class="quiz-result-name">¡Eres puro dulzor! 🍰</h3>
          <p class="quiz-lead">Mira nuestra vitrina y elige tu favorito.</p>
          <a class="btn btn-primary" href="#vitrina">Ver la vitrina</a>
        </div>`;
      return;
    }
    const recs = recommendationsFor(key);
    const otros = recs.slice(1);
    const optOf = (x) => x.prices[typeof defaultOption === "function" ? defaultOption(x) : 0];
    const opt = optOf(p);
    const buyBtn = (x, label) => x.tagVariant === "encargo"
      ? `<a class="btn btn-primary quiz-add" href="encargos/?encargo=${encodeURIComponent(x.name)}#pedidos">Encargar</a>`
      : `<button type="button" class="btn btn-primary quiz-add" data-id="${esc(x.id)}" data-label="${esc(label)}">${label}</button>`;
    const shareText = `¡Hice el quiz de GusCake y soy «${perfil.nombre}» ${perfil.emoji}! Mi dulce ideal es ${p.name}. ¿Y tú qué dulce eres?`;
    track("quiz_resultado", { perfil: perfil.nombre, producto: p.name, otros: otros.map(x => x.name).join(", ") });

    card.innerHTML = `
      <div class="quiz-screen quiz-result">
        <div class="quiz-confetti" aria-hidden="true">${Array.from({ length: 16 }, (_, i) => `<i style="--x:${(i * 41 + 7) % 100}%;--d:${(i % 8) * 0.12}s;--r:${(i * 47) % 360}deg"></i>`).join("")}</div>
        <p class="eyebrow">Tu resultado</p>
        <span class="quiz-result-emoji" aria-hidden="true">${perfil.emoji}</span>
        <h3 class="quiz-result-name">Eres <em>${perfil.nombre}</em></h3>
        <p class="quiz-result-text">${perfil.texto}</p>

        <div class="quiz-match">
          <div class="quiz-match-media">
            ${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : ""}
            <span class="quiz-match-emoji" aria-hidden="true">${p.emoji || "🍰"}</span>
          </div>
          <div class="quiz-match-body">
            <span class="quiz-match-label">Tu dulce ideal</span>
            <strong class="quiz-match-name">${esc(p.name)}</strong>
            <span class="quiz-match-desc">${esc(p.desc || "")}</span>
            <span class="quiz-match-buy">
              <span class="quiz-match-price">${money(opt.price)}${p.prices.length > 1 ? `<small> · ${esc(opt.label)}</small>` : ""}</span>
              ${buyBtn(p, "Agregar al carrito")}
            </span>
          </div>
        </div>

        ${otros.length ? `
        <div class="quiz-more">
          <span class="quiz-more-label">También van contigo</span>
          <div class="quiz-more-grid">
            ${otros.map((x, i) => {
              const o = optOf(x);
              return `
              <article class="quiz-alt" style="--i:${i}">
                <div class="quiz-alt-media">
                  ${x.img ? `<img src="${esc(x.img)}" alt="${esc(x.name)}" loading="lazy" onerror="this.remove()">` : ""}
                  <span class="quiz-alt-emoji" aria-hidden="true">${x.emoji || "🍰"}</span>
                </div>
                <div class="quiz-alt-body">
                  <strong class="quiz-alt-name">${esc(x.name)}</strong>
                  <span class="quiz-alt-price">${money(o.price)}${x.prices.length > 1 ? `<small> · ${esc(o.label)}</small>` : ""}</span>
                  ${buyBtn(x, "Agregar")}
                </div>
              </article>`;
            }).join("")}
          </div>
        </div>` : ""}

        <div class="quiz-share">
          <span class="quiz-share-label">Compártelo y reta a tus amigos</span>
          <div class="quiz-share-btns">
            <a class="quiz-share-btn quiz-share-btn--wa" href="https://wa.me/?text=${encodeURIComponent(shareText + " " + QUIZ_URL)}" target="_blank" rel="noopener" data-red="whatsapp">WhatsApp</a>
            <a class="quiz-share-btn quiz-share-btn--fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(QUIZ_URL)}" target="_blank" rel="noopener" data-red="facebook">Facebook</a>
            <button type="button" class="quiz-share-btn quiz-share-btn--copy" data-red="copiar">Copiar enlace</button>
            ${navigator.share ? `<button type="button" class="quiz-share-btn quiz-share-btn--more" data-red="nativo">Más opciones…</button>` : ""}
          </div>
        </div>

        <button type="button" class="quiz-restart">↻ Volver a jugar</button>
      </div>`;

    card.querySelectorAll("button.quiz-add").forEach(addBtn => addBtn.addEventListener("click", () => {
      if (typeof addToCart !== "function") return;
      const x = recs.find(r => String(r.id) === addBtn.dataset.id);
      if (!x) return;
      const o = optOf(x);
      addToCart(`${x.id}::${o.label}`, { id: x.id, name: x.name, label: o.label, price: o.price, emoji: x.emoji, category: x.category });
      track("add_to_cart", { currency: "CLP", value: o.price, items: [{ item_id: x.id, item_name: x.name, item_variant: o.label, price: o.price, quantity: 1 }], origen: "quiz" });
      addBtn.textContent = "¡Agregado! ✓";
      addBtn.classList.add("is-added");
      setTimeout(() => { addBtn.textContent = addBtn.dataset.label === "Agregar" ? "+1 más" : "Agregar otro"; addBtn.classList.remove("is-added"); }, 1600);
    }));

    card.querySelectorAll(".quiz-share-btn").forEach(b => b.addEventListener("click", async () => {
      track("quiz_compartir", { red: b.dataset.red });
      if (b.dataset.red === "copiar") {
        try {
          await navigator.clipboard.writeText(`${shareText} ${QUIZ_URL}`);
          b.textContent = "¡Copiado! ✓";
        } catch (_) {
          b.textContent = QUIZ_URL;
        }
        setTimeout(() => { b.textContent = "Copiar enlace"; }, 2000);
      } else if (b.dataset.red === "nativo") {
        try { await navigator.share({ title: "¿No sabes qué pedir? — GusCake", text: shareText, url: QUIZ_URL }); } catch (_) { /* cancelado */ }
      }
    }));

    const title = card.querySelector(".quiz-result-name");
    if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
  }

  card.addEventListener("click", (e) => {
    if (e.target.closest(".quiz-start, .quiz-restart")) start();
    const a = e.target.closest(".quiz-answer");
    if (a) answer(Number(a.dataset.i));
    if (e.target.closest(".quiz-back")) back();
  });

  renderIntro();   // se dibuja la portada; la ventana se abre con el botón
})();
