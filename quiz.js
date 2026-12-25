// ==========================================================
// GUS CAKE — Quiz "¿No sabes qué pedir?"
// Botón flotante que abre una ventana con 4 preguntas divertidas; cada
// respuesta suma puntos a un perfil y el resultado recomienda 3 productos
// reales de la vitrina: 2 grandes (tortas o tartas) y 1 de menor valor.
// Usa PRODUCTS, clp(), addToCart(), defaultOption() y trackEvent() de
// script.js (debe cargarse después de él).
// ==========================================================

// ---------- Perfiles (edita aquí) ----------
// productos: partes del nombre de los productos que se recomiendan, en orden
// de preferencia (solo se usan los que están a la venta). El resultado muestra
// primero 2 productos grandes (categorías de QUIZ_CATEGORIAS_GRANDES: tortas y
// tartas) y, como tercera opción, uno de menor valor (dulces pequeños, cajas…).
// Si a un perfil le faltan productos de algún tipo, se completa con los de los
// perfiles que quedaron más cerca y, al final, con cualquiera de la vitrina.
let QUIZ_CATEGORIAS_GRANDES = ["tortas", "tartas"];
// Productos nuevos que no aparecen en la lista de ningún resultado: se asignan
// solos según palabras de su nombre, descripción o categoría. Así todo lo que
// está a la venta puede salir en el quiz sin tener que agregarlo a mano.
const QUIZ_PALABRAS = {
  clasico:   ["manjar", "hojarasca", "alfajor", "tres leches", "lucuma", "vainilla", "merengue", "milhoja", "barquillo", "maicena"],
  choco:     ["choco", "brownie", "cacao", "oreo", "cookies", "nutella", "bitter", "trufa", "ganache"],
  frutal:    ["limon", "frambuesa", "maracuya", "frutilla", "mango", "naranja", "fruta", "berries", "arandano", "pina", "durazno", "frutos rojos"],
  elegante:  ["red velvet", "macaron", "pistacho", "mousse", "frutos del bosque"],
  compartir: ["box", "mix", "surtido", "pack", "bandeja", "cupcake", "empolvado", "pastelito", "mini"],
  sureno:    ["kuchen", "nuez", "manzana", "canela", "zanahoria", "carrot", "murta", "calafate", "miel"],
  navidad:   ["pascua", "jengibre", "navid", "pascuero", "reno"],
};
let QUIZ_PERFILES = {
  clasico:   { nombre: "Clásico de corazón",      emoji: "🍯", texto: "Sabes que lo tradicional nunca falla. Eres cálido, leal y con alma de once en familia: el manjar corre por tus venas.", productos: ["alfajor de amor", "manjar nuez", "hoja manjar", "tres leches", "alfajor tradicional", "alfajor maicena", "barquillos"] },
  choco:     { nombre: "Chocolatero sin remedio", emoji: "🍫", texto: "Intenso, apasionado y sin medias tintas. Cuando algo te gusta, te gusta de verdad (y si lleva chocolate, mejor).", productos: ["choco ganache", "choco brownie", "cookies and cream", "alfajor tradicional", "muffins"] },
  frutal:    { nombre: "Fresco y frutal",         emoji: "🍋", texto: "Luminoso y lleno de energía. Te encanta el equilibrio entre lo dulce y un toque ácido que despierta los sentidos.", productos: ["pie de limon", "frambuesa", "maracuya", "kuchen", "macarons", "muffins"] },
  elegante:  { nombre: "Elegante y detallista",   emoji: "✨", texto: "Te fijas en cada detalle y disfrutas lo bonito. Para ti, un dulce también se come con los ojos.", productos: ["red velvet", "frambuesa", "hoja manjar", "macarons"] },
  compartir: { nombre: "Alma de la fiesta",       emoji: "🎉", texto: "Donde llegas hay celebración. Lo tuyo es compartir, probar un poquito de todo y que nadie se quede sin su parte.", productos: ["tres leches", "cookies and cream", "choco ganache", "box empolvados", "gusbox", "pastelitos premium", "mix de tartas"] },
  sureno:    { nombre: "Corazón sureño",          emoji: "🌧️", texto: "Lluvia en la ventana, chimenea y algo rico al horno. Te gustan los sabores honestos que abrazan.", productos: ["kuchen", "tres leches", "carrot cake", "box empolvados", "alfajor hojarasca"] },
  navidad:   { nombre: "Espíritu navideño",       emoji: "🎄", texto: "Para ti diciembre es el mejor mes del año. Luces, regalos y el aroma de las especias te hacen feliz.", productos: ["carrot cake", "red velvet", "kuchen", "pan de pascua grande", "galletas jengibre", "box navideno"] },
};

// ---------- Preguntas (edita aquí) ----------
// Cada respuesta suma 1 punto a los perfiles de "suma". Una respuesta con
// soloSi: "navidad" aparece solo si hay productos de esa categoría a la venta.
let QUIZ_PREGUNTAS = [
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

// ---------- Textos de la portada del quiz ----------
let QUIZ_TEXTOS = { titulo: "¿No sabes qué pedir?", lead: "", boton: "Descubrirlo ✨" };

// ---------- Lo que se edita en Administración → Página web → Quiz ----------
// Si el panel tiene el quiz guardado, reemplaza los perfiles, las preguntas y
// los textos de arriba. Si falta algo esencial (menos de 2 perfiles o ninguna
// pregunta válida), la página sigue usando lo escrito en este archivo.
function aplicarQuizPanel(filas) {
  if (!Array.isArray(filas) || !filas.length) return;
  const activa = (f) => !/^no$/i.test(f.activo || "");
  const perfiles = {};
  filas.filter((f) => f.tipo === "perfil" && activa(f) && f.clave && f.nombre).forEach((f) => {
    perfiles[f.clave] = {
      nombre: f.nombre, emoji: f.emoji || "🍰", texto: f.texto || "",
      productos: String(f.productos || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
      palabras: String(f.palabras || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
    };
  });
  const preguntas = filas.filter((f) => f.tipo === "pregunta" && activa(f) && f.pregunta).map((f) => {
    let resp = [];
    try { resp = JSON.parse(f.respuestas || "[]"); } catch (_) { resp = []; }
    resp = (Array.isArray(resp) ? resp : []).map((r) => ({
      emoji: String(r.emoji || "").trim() || "✨",
      texto: String(r.texto || "").trim(),
      suma: (Array.isArray(r.suma) ? r.suma : []).filter((k) => perfiles[k]),
      soloSi: r.soloSi ? String(r.soloSi) : undefined,
    })).filter((r) => r.texto && r.suma.length);
    return { pregunta: f.pregunta, respuestas: resp };
  }).filter((q) => q.respuestas.length >= 2);
  if (Object.keys(perfiles).length < 2 || !preguntas.length) return;
  QUIZ_PERFILES = perfiles;
  QUIZ_PREGUNTAS = preguntas;
  const cfg = filas.find((f) => f.tipo === "config") || {};
  QUIZ_TEXTOS = { titulo: cfg.titulo || QUIZ_TEXTOS.titulo, lead: cfg.lead || "", boton: cfg.boton || QUIZ_TEXTOS.boton };
  const grandes = String(cfg.grandes || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (grandes.length) QUIZ_CATEGORIAS_GRANDES = grandes;
  window.dispatchEvent(new Event("gc:quiz"));
}
if (window.GC_SITIO && GC_SITIO.quiz) GC_SITIO.quiz().then(aplicarQuizPanel).catch(() => {});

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
        <strong>${QUIZ_TEXTOS.titulo}</strong>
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

  // Productos elegidos a mano en algún resultado (por parte de su nombre).
  const elegidosDe = (perfil) => {
    const out = [];
    (perfil.productos || []).forEach(frag => {
      const f = norm(frag);
      if (f) list().filter(x => onSale(x) && norm(x.name).includes(f)).forEach(p => { if (!out.includes(p)) out.push(p); });
    });
    return out;
  };
  // Palabras del perfil (las del panel o las de QUIZ_PALABRAS para los resultados de siempre).
  const palabrasDe = (key) => {
    const p = QUIZ_PERFILES[key] || {};
    return (p.palabras && p.palabras.length ? p.palabras : QUIZ_PALABRAS[key] || []).map(norm).filter(Boolean);
  };
  // Productos de un perfil que están a la venta: primero los de su lista, en
  // orden, y después los que nadie eligió pero calzan con sus palabras.
  function productsFor(key) {
    const perfil = QUIZ_PERFILES[key];
    if (!perfil) return [];
    const out = elegidosDe(perfil);
    const reclamados = new Set();
    Object.keys(QUIZ_PERFILES).forEach(k => elegidosDe(QUIZ_PERFILES[k]).forEach(p => reclamados.add(p)));
    const pals = palabrasDe(key);
    if (pals.length) list().filter(x => onSale(x) && !reclamados.has(x)).forEach(p => {
      const txt = norm(p.name) + " " + norm(p.category) + " " + norm(p.desc);
      if (pals.some(w => txt.includes(w)) && !out.includes(p)) out.push(p);
    });
    return out;
  }
  const productFor = (key) => productsFor(key)[0] || null;

  // Producto grande = torta o tarta (según su categoría en la planilla).
  const GRANDES = QUIZ_CATEGORIAS_GRANDES.map(norm);
  const esGrande = (x) => GRANDES.includes(norm(x.category));
  const precioDe = (x) => {
    const o = x.prices[typeof defaultOption === "function" ? defaultOption(x) : 0];
    return o && Number(o.price) || 0;
  };

  // Recomendaciones del resultado (3):
  //   1.º y 2.º: productos grandes (tortas o tartas) que van con el perfil.
  //   3.º: un producto de menor valor (más barato que los grandes elegidos).
  // Candidatos en orden: el perfil ganador, luego los perfiles que quedaron más
  // cerca (por puntaje) y, si aún falta, el resto de la vitrina.
  function recommendationsFor(key) {
    const orden = [key, ...Object.keys(QUIZ_PERFILES)
      .filter(k => k !== key)
      .sort((a, b) => (puntos[b] || 0) - (puntos[a] || 0))];
    const candidatos = [];
    orden.forEach(k => productsFor(k).forEach(p => { if (!candidatos.includes(p)) candidatos.push(p); }));
    list().filter(onSale).forEach(p => { if (!candidatos.includes(p)) candidatos.push(p); });

    const grandes = candidatos.filter(esGrande).slice(0, 2);
    const tope = grandes.length ? Math.min(...grandes.map(precioDe)) : Infinity;
    const menores = candidatos.filter(p => !esGrande(p));
    const tercero = menores.find(p => precioDe(p) < tope) || menores[0];

    const out = [...grandes];
    if (tercero) out.push(tercero);
    // Si faltara algún tipo (p. ej. sin tortas a la venta), se completa igual.
    candidatos.forEach(p => { if (out.length < 3 && !out.includes(p)) out.push(p); });
    return out.slice(0, 3);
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
        <h2 class="quiz-title">${esc(QUIZ_TEXTOS.titulo)}</h2>
        <p class="quiz-lead">${esc(QUIZ_TEXTOS.lead || "Responde " + QUIZ_PREGUNTAS.length + (QUIZ_PREGUNTAS.length === 1 ? " pregunta rápida" : " preguntas rápidas") + " y descubre el dulce que va con tu personalidad.")}</p>
        <button type="button" class="btn btn-primary quiz-start">${esc(QUIZ_TEXTOS.boton)}</button>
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
    const recs = key ? recommendationsFor(key) : [];
    const p = recs[0];   // el dulce ideal siempre es grande (torta o tarta) si hay a la venta
    if (!perfil || !p) {
      card.innerHTML = `
        <div class="quiz-screen quiz-result">
          <h3 class="quiz-result-name">¡Eres puro dulzor! 🍰</h3>
          <p class="quiz-lead">Mira nuestra vitrina y elige tu favorito.</p>
          <a class="btn btn-primary" href="#vitrina">Ver la vitrina</a>
        </div>`;
      return;
    }
    const otros = recs.slice(1);
    const optOf = (x) => x.prices[typeof defaultOption === "function" ? defaultOption(x) : 0];
    const opt = optOf(p);
    const buyBtn = (x, label) => x.tagVariant === "encargo"
      ? `<a class="btn btn-primary quiz-add" href="encargos/?encargo=${encodeURIComponent(x.name)}#pedidos">Encargar</a>`
      : `<button type="button" class="btn btn-primary quiz-add" data-id="${esc(x.id)}" data-label="${esc(label)}">${label}</button>`;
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
            ${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy"${p.imgRespaldo ? ` data-respaldo="${esc(p.imgRespaldo)}"` : ""} referrerpolicy="no-referrer" onerror="if(this.dataset.respaldo){this.src=this.dataset.respaldo;this.dataset.respaldo='';}else this.remove()">` : ""}
            <span class="quiz-match-emoji" aria-hidden="true">${p.emoji || "🍰"}</span>
          </div>
          <div class="quiz-match-body">
            <span class="quiz-match-label">Tu dulce ideal</span>
            <strong class="quiz-match-name">${esc(p.name)}</strong>
            <span class="quiz-match-desc">${esc(p.desc || "")}</span>
            <span class="quiz-match-buy">
              <span class="quiz-match-price">${opt.regular > opt.price ? `<s class="promo-antes">${money(opt.regular)}</s> ` : ""}${money(opt.price)}${p.prices.length > 1 ? `<small> · ${esc(opt.label)}</small>` : ""}</span>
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
                  ${x.img ? `<img src="${esc(x.img)}" alt="${esc(x.name)}" loading="lazy"${x.imgRespaldo ? ` data-respaldo="${esc(x.imgRespaldo)}"` : ""} referrerpolicy="no-referrer" onerror="if(this.dataset.respaldo){this.src=this.dataset.respaldo;this.dataset.respaldo='';}else this.remove()">` : ""}
                  <span class="quiz-alt-emoji" aria-hidden="true">${x.emoji || "🍰"}</span>
                </div>
                <div class="quiz-alt-body">
                  ${esGrande(x) ? "" : `<span class="quiz-alt-tag">Para darte un gusto</span>`}
                  <strong class="quiz-alt-name">${esc(x.name)}</strong>
                  <span class="quiz-alt-price">${o.regular > o.price ? `<s class="promo-antes">${money(o.regular)}</s> ` : ""}${money(o.price)}${x.prices.length > 1 ? `<small> · ${esc(o.label)}</small>` : ""}</span>
                  ${buyBtn(x, "Agregar")}
                </div>
              </article>`;
            }).join("")}
          </div>
        </div>` : ""}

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
  // Cuando llega el quiz del panel: se actualizan el botón y la portada (si nadie empezó a jugar).
  window.addEventListener("gc:quiz", () => {
    const t = fab.querySelector(".quiz-fab-text strong");
    if (t) t.textContent = QUIZ_TEXTOS.titulo;
    if (card.querySelector(".quiz-intro")) renderIntro();
  });
})();
