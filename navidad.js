/* ==========================================================
   DECORACIÓN NAVIDEÑA
   Se enciende y apaga desde Administración → Página web → Avisos
   («Decoración de Navidad»). Este archivo solo la deja lista:
   decoraciones.js decide cuándo llamar a GC_DECOR.navidad.iniciar()
   y, si se apaga con la página abierta, a apagar().
   ========================================================== */
(function () {
  window.GC_DECOR = window.GC_DECOR || {};
  let activa = null;   // función para apagarla, mientras está encendida

  function iniciar() {
  if (activa) return activa;
  let vivo = true;
  const limpiar = [];
  document.documentElement.classList.add("navidad");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function init() {
    // ---------- Guirnalda de luces bajo la barra superior ----------
    const topbar = document.querySelector(".topbar");
    if (topbar && !topbar.querySelector(".navidad-luces")) {
      const luces = document.createElement("div");
      luces.className = "navidad-luces";
      luces.setAttribute("aria-hidden", "true");
      topbar.appendChild(luces);
      guirnalda(luces);
    }

    // ---------- Gorro navideño sobre el logo ----------
    const sello = document.querySelector(".brand-sello");
    if (sello && !sello.querySelector(".navidad-gorro")) {
      const gorro = document.createElement("span");
      gorro.className = "navidad-gorro";
      gorro.setAttribute("aria-hidden", "true");
      sello.appendChild(gorro);
    }

    // ---------- Letrero de neón "¡Feliz Navidad!" en la portada ----------
    // Paño verde pino con borde de bastón de caramelo y el título en luz
    // cálida, que se enciende parpadeando al bajar. Arriba una estrella que
    // titila, abajo dos esferas que se balancean y a los lados dos árboles
    // de Navidad con regalos.
    const hero = document.querySelector(".hero");
    if (hero && !hero.querySelector(".navidad-letrero")) {
      const letrero = document.createElement("div");
      letrero.className = "navidad-letrero";
      letrero.setAttribute("role", "note");
      // cada letra va en su propio span: la ola de luz y el "zumbido" del neón
      const letras = [..."¡Feliz Navidad!"]
        .map((l, i) => `<span class="l" style="--i:${i}" aria-hidden="true">${l}</span>`).join("");
      // tira de luces de colores en el borde inferior, encendiéndose en secuencia
      const focos = Array.from({ length: 16 }, (_, k) => `<i style="--k:${k}"></i>`).join("");
      letrero.innerHTML = `
        <div class="navidad-letrero-swing">
          <span class="navidad-cuerda navidad-cuerda--izq" aria-hidden="true"></span>
          <span class="navidad-cuerda navidad-cuerda--der" aria-hidden="true"></span>
          <div class="navidad-letrero-cartel">
            <span class="navidad-brillo" aria-hidden="true"></span>
            <span class="navidad-estrella" aria-hidden="true"></span>
            <i class="navidad-destello" style="--x:21%;--y:24%;--d:0s" aria-hidden="true"></i>
            <i class="navidad-destello" style="--x:80%;--y:30%;--d:-1.4s" aria-hidden="true"></i>
            <i class="navidad-destello" style="--x:63%;--y:66%;--d:-2.7s" aria-hidden="true"></i>
            <div class="navidad-letrero-textos">
              <strong class="navidad-letrero-titulo"><span class="navidad-sr">¡Feliz Navidad!</span>${letras}</strong>
              <span class="navidad-letrero-firma">Te desea GusCake</span>
            </div>
            <span class="navidad-bola navidad-bola--izq" aria-hidden="true"><i></i></span>
            <span class="navidad-bola navidad-bola--der" aria-hidden="true"><i></i></span>
            <span class="navidad-arbol navidad-arbol--izq" aria-hidden="true"></span>
            <span class="navidad-base" aria-hidden="true"></span>
            <span class="navidad-arbol navidad-arbol--der" aria-hidden="true"></span>
            <span class="navidad-focos" aria-hidden="true">${focos}</span>
          </div>
        </div>`;
      hero.appendChild(letrero);
      // Santa en su trineo con renos, cruzando la portada cada cierto tiempo
      if (!reduceMotion) {
        const trineo = document.createElement("div");
        trineo.className = "navidad-trineo";
        trineo.setAttribute("aria-hidden", "true");
        trineo.innerHTML = "<span></span>";
        hero.appendChild(trineo);
      }
    }

    // ---------- Detalles puntuales ----------
    // Crea un adorno (span vacío decorativo) dentro de un elemento, una sola vez.
    function adorno(selector, clase, alInicio) {
      const el = document.querySelector(selector);
      if (!el || el.querySelector("." + clase)) return null;
      const s = document.createElement("span");
      s.className = clase;
      s.setAttribute("aria-hidden", "true");
      alInicio ? el.insertBefore(s, el.firstChild) : el.appendChild(s);
      return s;
    }
    adorno(".vitrina", "navidad-guirnalda", true);        // guirnalda de pino sobre la vitrina
    adorno(".hero-showcase", "navidad-acebo-foto");        // acebo en la esquina de la foto
    adorno(".whatsapp-float", "navidad-gorrito");          // gorrito en el botón de WhatsApp
    adorno(".footer", "navidad-nieve-suelo", true);        // nieve acumulada sobre el pie de página
    const copy = document.querySelector(".footer-copy");
    if (copy && !document.querySelector(".navidad-saludo")) {
      const saludo = document.createElement("p");
      saludo.className = "navidad-saludo";
      saludo.textContent = "GusCake les desea felices fiestas";
      copy.insertAdjacentElement("afterend", saludo);
    }

    if (!reduceMotion) nieve();
  }

  // ---------- Guirnalda de luces bajo la barra superior ----------
  // Un cable que cuelga en ondas (curvas) a lo ancho de la página, con
  // ampolletas de colores clásicas colgando de él, inclinadas según la curva.
  // Las luces van cambiando de juego cada pocos segundos: una ola que recorre
  // la guirnalda, un alternado par/impar y un titileo suave. Se redibuja si
  // cambia el ancho de la ventana.
  function guirnalda(luces) {
    const COLORES = ["rojo", "oro", "verde", "azul", "calido"];
    const SAG = 9;                       // cuánto cuelga cada onda (px)
    let anchoPrevio = 0;

    function dibujar() {
      const w = luces.clientWidth;
      if (!w || w === anchoPrevio) return;
      anchoPrevio = w;
      const tramo = w < 700 ? 92 : 118;  // ancho de cada onda
      const n = Math.max(3, Math.round(w / tramo));
      const lw = w / n;
      let d = "", html = "", k = 0;
      for (let i = 0; i < n; i++) {
        const x0 = i * lw, x1 = x0 + lw;
        d += `M${x0.toFixed(1)} 1 Q${(x0 + lw / 2).toFixed(1)} ${1 + SAG * 2} ${x1.toFixed(1)} 1 `;
        // tres ampolletas por onda, sobre la curva
        [0.22, 0.5, 0.78].forEach((t) => {
          const x = x0 + lw * t;
          const y = 1 + SAG * 4 * t * (1 - t);
          const ang = Math.atan(SAG * 4 * (1 - 2 * t) / lw) * 180 / Math.PI;
          const c = COLORES[k % COLORES.length];
          html += `<span class="foco foco--${c}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;` +
            `--i:${k};--r:${ang.toFixed(1)}deg;--tw:${(1.6 + ((k * 37) % 20) / 10).toFixed(1)}s;` +
            `--tw-d:-${((k * 53) % 30) / 10}s"></span>`;
          k++;
        });
      }
      luces.innerHTML =
        `<svg class="navidad-cable" width="${w}" height="${SAG * 2 + 4}" viewBox="0 0 ${w} ${SAG * 2 + 4}">` +
        `<path d="${d}"/></svg>` + html;
      luces.style.setProperty("--total", k);
    }

    dibujar();
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(dibujar);
      ro.observe(luces);
      limpiar.push(() => ro.disconnect());
    } else {
      window.addEventListener("resize", dibujar);
      limpiar.push(() => window.removeEventListener("resize", dibujar));
    }

    // Cambio de juego de luces (no se activa con animaciones reducidas)
    if (reduceMotion) return;
    const JUEGOS = ["juego-ola", "juego-alterna", "juego-titila"];
    let j = 0;
    luces.classList.add(JUEGOS[0]);
    const juego = setInterval(() => {
      luces.classList.remove(JUEGOS[j]);
      j = (j + 1) % JUEGOS.length;
      luces.classList.add(JUEGOS[j]);
    }, 7000);
    limpiar.push(() => clearInterval(juego));
  }

  // ---------- Nieve cayendo (canvas, no bloquea clics) ----------
  // Cinco tipos de copo: puntos suaves, cristales de 6 puntas, cristales
  // ramificados, estrellas de placa y hexágonos. Cada copo tiene una
  // "profundidad" (z): los lejanos son pequeños, difusos y lentos; los
  // cercanos, grandes, nítidos y rápidos. Además:
  // - los cristales giran y dan vueltas en 3D (se angostan y ensanchan) y
  //   destellan un instante cuando "les da la luz";
  // - el vaivén combina dos ondas, así no se ven todos iguales;
  // - un viento suave con ráfagas los empuja (y en las ráfagas caen más lento);
  // - unos pocos copos grandes y desenfocados pasan en primer plano;
  // - al hacer scroll, los copos cercanos se desplazan más que los lejanos
  //   (sensación de profundidad);
  // - el ratón aparta suavemente los copos cercanos.
  // Los dibujos se pre-renderizan una sola vez (sprites) para que sea liviano.
  function nieve() {
    const canvas = document.createElement("canvas");
    canvas.className = "navidad-nieve";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, copos = [], dpr = 1, anim = null, last = 0, tiempo = 0;
    let scrollPrev = window.scrollY;
    const raton = { x: -9999, y: -9999 };

    // --- Sprites ---
    const SPR = 64; // tamaño del sprite en px (se escala al dibujar)
    function sprite(dibujar, desenfoque, sombra = true) {
      const c = document.createElement("canvas");
      c.width = c.height = SPR;
      const g = c.getContext("2d");
      g.translate(SPR / 2, SPR / 2);
      if (desenfoque) g.filter = `blur(${desenfoque}px)`;
      if (sombra) {
        // contorno azulado muy suave: los copos se ven también sobre fondos crema
        g.shadowColor = "rgba(70, 95, 140, 0.55)";
        g.shadowBlur = 4;
      }
      dibujar(g);
      return c;
    }
    const punto = (g) => {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 26);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.9)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
    };
    const cristal = (ramificado) => (g) => {
      g.strokeStyle = "#fff";
      g.lineCap = "round";
      const R = 24;
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((Math.PI / 3) * i);
        g.lineWidth = 2.6;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R); g.stroke();
        g.lineWidth = 2;
        const ramas = ramificado ? [0.38, 0.62, 0.82] : [0.55];
        ramas.forEach((p, k) => {
          const largo = (ramificado ? [8, 7, 4][k] : 7);
          g.beginPath();
          g.moveTo(0, -R * p); g.lineTo(-largo, -R * p - largo);
          g.moveTo(0, -R * p); g.lineTo(largo, -R * p - largo);
          g.stroke();
        });
        g.restore();
      }
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(0, 0, 3.2, 0, Math.PI * 2); g.fill();
    };
    // estrella de placa: seis puntas anchas con un hexágono calado al centro
    const estrella = (g) => {
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI / 6) * i - Math.PI / 2, r = i % 2 ? 9 : 24;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fill();
      g.strokeStyle = "rgba(190,215,240,0.9)";
      g.lineWidth = 1.4;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        g.lineTo(Math.cos(a) * 6, Math.sin(a) * 6);
      }
      g.closePath(); g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        g.beginPath(); g.moveTo(Math.cos(a) * 7, Math.sin(a) * 7); g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); g.stroke();
      }
    };
    // hexágono: placa de hielo con un borde interior y nervaduras
    const hexagono = (g) => {
      const forma = (r) => {
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
      };
      g.fillStyle = "rgba(255,255,255,0.88)";
      forma(20); g.fill();
      g.strokeStyle = "rgba(185,210,238,0.95)";
      g.lineWidth = 1.5;
      forma(14); g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); g.stroke();
      }
    };
    // destello de cuatro puntas (cuando un cristal refleja la luz)
    const destello = (g) => {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 10);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, 10, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,0.95)";
      [0, Math.PI / 2].forEach((a) => {
        g.save(); g.rotate(a);
        g.beginPath(); g.moveTo(0, -30); g.lineTo(2.2, 0); g.lineTo(0, 30); g.lineTo(-2.2, 0); g.closePath(); g.fill();
        g.restore();
      });
    };
    // bokeh: copo muy cercano y fuera de foco
    const bokeh = (g) => {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 26);
      grad.addColorStop(0, "rgba(255,255,255,0.75)");
      grad.addColorStop(0.7, "rgba(255,255,255,0.45)");
      grad.addColorStop(0.92, "rgba(255,255,255,0.6)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
    };
    const SPRITES = {
      punto: [sprite(punto, 0), sprite(punto, 2)],
      cristal: [sprite(cristal(false), 0), sprite(cristal(false), 1.6)],
      ramificado: [sprite(cristal(true), 0), sprite(cristal(true), 1.6)],
      estrella: [sprite(estrella, 0), sprite(estrella, 1.6)],
      hexagono: [sprite(hexagono, 0), sprite(hexagono, 1.6)],
      bokeh: [sprite(bokeh, 3, false), sprite(bokeh, 3, false)],
    };
    const DESTELLO = sprite(destello, 0, false);

    function crear(alInicio, zFijo, esBokeh) {
      // más copos lejanos que cercanos; al reciclar un copo conserva su z
      const z = esBokeh ? 1.15 + Math.random() * 0.2
        : zFijo !== undefined ? zFijo : Math.pow(Math.random(), 1.6);
      const r = Math.random();
      const tipo = esBokeh ? "bokeh"
        : r < 0.5 ? "punto" : r < 0.68 ? "cristal" : r < 0.82 ? "ramificado" : r < 0.93 ? "estrella" : "hexagono";
      const base = tipo === "bokeh" ? 34 + Math.random() * 30
        : tipo === "punto" ? 3 + z * 7 : 9 + z * 15;  // diámetro en px
      const solido = tipo !== "punto" && tipo !== "bokeh";
      return {
        tipo,
        img: SPRITES[tipo][z < 0.35 ? 1 : 0],    // los lejanos usan el sprite difuso
        z,
        bokeh: !!esBokeh,
        s: base,
        x: Math.random() * w,
        y: alInicio ? Math.random() * h : -base - Math.random() * 40,
        vy: (14 + z * 46) * (0.85 + Math.random() * 0.3),  // px por segundo
        osc: Math.random() * Math.PI * 2,
        oscV: 0.5 + Math.random() * 0.9,
        amp: 6 + Math.random() * 18,
        fase2: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        rotV: solido ? (Math.random() - 0.5) * 1.6 : 0,
        // vuelta en 3D: el copo se angosta y ensancha como si girara de canto
        flip: Math.random() * Math.PI * 2,
        flipV: solido ? 0.6 + Math.random() * 1.4 : 0,
        brillo: Math.random() * Math.PI * 2,
        o: esBokeh ? 0.16 + Math.random() * 0.12 : 0.35 + Math.min(z, 1) * 0.6,
        px: 0,                                    // empujón del ratón
      };
    }
    function medir() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const total = Math.round(Math.min(110, Math.max(35, w / 13)));
      const totalBokeh = w < 700 ? 2 : 4;
      let normales = copos.filter((c) => !c.bokeh);
      let cercanos = copos.filter((c) => c.bokeh);
      while (normales.length < total) normales.push(crear(true));
      while (cercanos.length < totalBokeh) cercanos.push(crear(true, undefined, true));
      normales.length = total;
      cercanos.length = totalBokeh;
      // los cercanos se dibujan al final, encima de los lejanos
      copos = normales.concat(cercanos).sort((a, b) => a.z - b.z);
    }
    // viento: mezcla de ondas lentas que de vez en cuando forman una ráfaga
    function viento(t) {
      const suave = Math.sin(t * 0.13) * 14 + Math.sin(t * 0.31 + 1.7) * 8;
      const rafaga = Math.max(0, Math.sin(t * 0.07 + 0.5)) ** 6;
      return { v: suave + rafaga * 42, rafaga };
    }
    function frame(t) {
      const dt = Math.min((t - (last || t)) / 1000, 0.05);
      last = t;
      // Con la boleta abierta la nieve descansa (script.js pone esta clase).
      if (document.documentElement.classList.contains("carrito-abierto")) { if (vivo) anim = requestAnimationFrame(frame); return; }
      tiempo += dt;
      const { v, rafaga } = viento(tiempo);
      // scroll de la página: los copos cercanos se desplazan más (paralaje)
      const sy = window.scrollY, dScroll = sy - scrollPrev;
      scrollPrev = sy;
      ctx.clearRect(0, 0, w, h);
      for (const c of copos) {
        // en las ráfagas el viento "sostiene" los copos y caen más lento
        c.y += c.vy * (1 - rafaga * 0.35) * dt;
        c.y -= dScroll * (0.08 + 0.3 * Math.min(c.z, 1.2));
        c.osc += c.oscV * dt;
        c.rot += c.rotV * dt;
        c.flip += c.flipV * dt;
        c.brillo += dt * 0.9;
        c.x += v * (0.4 + c.z) * dt;
        // el ratón aparta suavemente los copos cercanos
        const dx = c.x - raton.x, dy = c.y - raton.y, d2 = dx * dx + dy * dy;
        if (!c.bokeh && d2 < 10000) c.px += (dx / Math.sqrt(d2 || 1)) * (1 - d2 / 10000) * 160 * c.z * dt;
        c.px *= 1 - Math.min(1, 1.5 * dt);
        if (c.y > h + c.s) Object.assign(c, crear(false, c.z, c.bokeh));
        else if (c.y < -c.s - 80) c.y += h + c.s + 120;   // al hacer scroll hacia abajo
        if (c.x < -60) c.x += w + 120; else if (c.x > w + 60) c.x -= w + 120;
        // vaivén con dos ondas: más natural que una sola
        const x = c.x + Math.sin(c.osc) * c.amp + Math.sin(c.osc * 2.3 + c.fase2) * c.amp * 0.3 + c.px;
        ctx.globalAlpha = c.o;
        if (c.rotV) {
          const ancho = 0.3 + 0.7 * Math.abs(Math.cos(c.flip));
          ctx.save();
          ctx.translate(x, c.y);
          ctx.rotate(c.rot);
          ctx.scale(ancho, 1);
          ctx.drawImage(c.img, -c.s / 2, -c.s / 2, c.s, c.s);
          ctx.restore();
          // destello: un instante en que el cristal refleja la luz
          const luz = Math.max(0, Math.sin(c.brillo + c.flip * 0.5)) ** 24;
          if (luz > 0.04 && c.z > 0.5) {
            const d = c.s * 1.1;
            ctx.globalAlpha = luz * 0.9;
            ctx.drawImage(DESTELLO, x - d / 2, c.y - d / 2, d, d);
          }
        } else {
          ctx.drawImage(c.img, x - c.s / 2, c.y - c.s / 2, c.s, c.s);
        }
      }
      ctx.globalAlpha = 1;
      if (vivo) anim = requestAnimationFrame(frame);
    }
    medir();
    const mover = (e) => { if (e.pointerType === "mouse") { raton.x = e.clientX; raton.y = e.clientY; } };
    const salirRaton = () => { raton.x = raton.y = -9999; };
    const visible = () => {
      if (!vivo) return;
      if (document.hidden) { cancelAnimationFrame(anim); anim = null; }
      else if (!anim) { last = 0; scrollPrev = window.scrollY; anim = requestAnimationFrame(frame); }
    };
    window.addEventListener("resize", medir);
    window.addEventListener("pointermove", mover, { passive: true });
    document.addEventListener("pointerleave", salirRaton);
    document.addEventListener("visibilitychange", visible);
    anim = requestAnimationFrame(frame);
    limpiar.push(() => {
      cancelAnimationFrame(anim); anim = null;
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointermove", mover);
      document.removeEventListener("pointerleave", salirRaton);
      document.removeEventListener("visibilitychange", visible);
    });
  }

  // ---------- Pantalla de bienvenida (splash) en modo Navidad ----------
  // Un gorro navideño cae sobre el logo, nieve suave, brillos rojo y verde
  // en el fondo y "Feliz Navidad" bajo el logo. El splash solo aparece la
  // primera vez de cada visita; si ya se vio, aquí no se hace nada.
  function splashNavidad() {
    const splash = document.getElementById("splash");
    const logo = splash && splash.querySelector(".splash-logo");
    if (!logo || splash.querySelector(".navidad-splash-logo")) return;

    // Tiempo que ya lleva el splash: los adornos arrancan con un retraso
    // negativo igual, para quedar sincronizados con el desvanecimiento.
    let t = 0;
    try {
      const a = logo.getAnimations()[0];
      if (a && a.currentTime) t = Math.round(a.currentTime);
    } catch (_) { /* navegador sin Web Animations: se parte de 0 */ }
    splash.style.setProperty("--nv-t", `-${t}ms`);

    // El logo y su gorro van juntos en un envoltorio que hace la animación
    // del logo (acercarse y desvanecerse), así el gorro crece con él.
    const wrap = document.createElement("span");
    wrap.className = "navidad-splash-logo";
    logo.parentNode.insertBefore(wrap, logo);
    wrap.appendChild(logo);
    const gorro = document.createElement("span");
    gorro.className = "navidad-splash-gorro";
    wrap.appendChild(gorro);

    const texto = document.createElement("p");
    texto.className = "navidad-splash-texto";
    texto.textContent = "Feliz Navidad";
    splash.appendChild(texto);

    if (!reduceMotion) {
      // Copos con posiciones fijas (no aleatorias): siempre se ve igual de parejo.
      const copos = Array.from({ length: 28 }, (_, i) =>
        `<i style="--x:${(i * 37 + 11) % 100}%;--s:${2 + (i * 7) % 4}px;` +
        `--t:${(2.4 + ((i * 13) % 20) / 10).toFixed(1)}s;--d:-${(((i * 29) % 30) / 10).toFixed(1)}s;` +
        `--w:${((i % 5) - 2) * 12}px"></i>`).join("");
      const nieve = document.createElement("div");
      nieve.className = "navidad-splash-nieve";
      nieve.innerHTML = copos;
      splash.insertBefore(nieve, splash.firstChild);
    }
  }
  // El splash ya está en la página cuando se enciende: se decora de
  // inmediato, sin esperar al resto de los adornos.
  splashNavidad();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
    limpiar.push(() => document.removeEventListener("DOMContentLoaded", init));
  } else init();

  // Apagar: quita todos los adornos y detiene las animaciones.
  activa = function apagar() {
    if (!vivo) return;
    vivo = false;
    limpiar.forEach((f) => { try { f(); } catch (_) { /* nada */ } });
    document.documentElement.classList.remove("navidad");
    const envoltorio = document.querySelector(".navidad-splash-logo");
    if (envoltorio) {   // el logo del splash vuelve a su lugar
      const logo = envoltorio.querySelector(".splash-logo");
      if (logo) envoltorio.parentNode.insertBefore(logo, envoltorio);
      envoltorio.remove();
    }
    document.querySelectorAll('[class^="navidad-"], [class*=" navidad-"]').forEach((el) => el.remove());
    activa = null;
  };
  return activa;
  }

  window.GC_DECOR.navidad = {
    iniciar,
    apagar: () => { if (activa) activa(); },
  };
})();
