/* ==========================================================
   DECORACIÓN DE AÑO NUEVO
   Se enciende y apaga desde Administración → Página web → Avisos
   («Decoración de Año Nuevo»). decoraciones.js decide cuándo llamar a
   GC_DECOR.anonuevo.iniciar() y, si se apaga con la página abierta, a
   apagar(). Todo lo que crea lleva la clase "ano-…".

   Piezas:
   - guirnalda de estrellas doradas y plateadas bajo la barra superior;
   - gorro de fiesta en el logo y en el botón de WhatsApp;
   - letrero "¡Feliz Año Nuevo!" en azul medianoche con marco de oro,
     medalla con el año, copas de champaña que brindan y serpentinas;
   - fuegos artificiales mientras se ve la portada y confeti dorado
     cayendo suave por toda la página (canvas, no bloquea clics);
   - serpentina sobre la vitrina, saludo en el pie y pantalla de
     bienvenida con "Feliz <año>".
   ========================================================== */
(function () {
  window.GC_DECOR = window.GC_DECOR || {};
  let activa = null;

  function iniciar() {
    if (activa) return activa;
    let vivo = true;
    const limpiar = [];
    const html = document.documentElement;
    html.classList.add("anonuevo");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hoy = new Date();
    const anio = hoy.getMonth() === 11 ? hoy.getFullYear() + 1 : hoy.getFullYear();

    function crear(tag, clase, padre, alInicio) {
      const el = document.createElement(tag);
      el.className = clase;
      el.setAttribute("aria-hidden", "true");
      if (padre) alInicio ? padre.insertBefore(el, padre.firstChild) : padre.appendChild(el);
      return el;
    }

    function init() {
      if (!vivo) return;
      // ---------- Guirnalda de estrellas bajo la barra superior ----------
      const topbar = document.querySelector(".topbar");
      if (topbar && !topbar.querySelector(".ano-guirnalda")) guirnalda(crear("div", "ano-guirnalda", topbar));

      // ---------- Gorro de fiesta en el logo y en WhatsApp ----------
      const sello = document.querySelector(".brand-sello");
      if (sello && !sello.querySelector(".ano-gorro")) crear("span", "ano-gorro", sello);
      const wsp = document.querySelector(".whatsapp-float");
      if (wsp && !wsp.querySelector(".ano-gorrito")) crear("span", "ano-gorrito", wsp);

      // ---------- Letrero en la portada ----------
      const hero = document.querySelector(".hero");
      if (hero && !hero.querySelector(".ano-letrero")) {
        const titulo = "¡Feliz Año Nuevo!";
        const letras = [...titulo].map((l, i) => `<span class="l" style="--i:${i}" aria-hidden="true">${l}</span>`).join("");
        const focos = Array.from({ length: 16 }, (_, k) => `<i style="--k:${k}"></i>`).join("");
        const burbujas = Array.from({ length: 5 }, (_, k) => `<i style="--b:${k}"></i>`).join("");
        const letrero = document.createElement("div");
        letrero.className = "ano-letrero";
        letrero.setAttribute("role", "note");
        letrero.innerHTML = `
          <div class="ano-letrero-swing">
            <span class="ano-cuerda ano-cuerda--izq" aria-hidden="true"></span>
            <span class="ano-cuerda ano-cuerda--der" aria-hidden="true"></span>
            <div class="ano-letrero-cartel">
              <span class="ano-brillo" aria-hidden="true"></span>
              <span class="ano-medalla" aria-hidden="true"><b>${anio}</b></span>
              <i class="ano-destello" style="--x:18%;--y:28%;--d:0s" aria-hidden="true"></i>
              <i class="ano-destello" style="--x:83%;--y:24%;--d:-1.6s" aria-hidden="true"></i>
              <i class="ano-destello" style="--x:60%;--y:72%;--d:-2.9s" aria-hidden="true"></i>
              <span class="ano-copa ano-copa--izq" aria-hidden="true"><span class="ano-burbujas">${burbujas}</span></span>
              <div class="ano-letrero-textos">
                <strong class="ano-letrero-titulo"><span class="ano-sr">${titulo} ${anio}</span>${letras}</strong>
                <span class="ano-letrero-firma">Te desea GusCake</span>
              </div>
              <span class="ano-copa ano-copa--der" aria-hidden="true"><span class="ano-burbujas">${burbujas}</span></span>
              <span class="ano-serpentina-esq ano-serpentina-esq--izq" aria-hidden="true"></span>
              <span class="ano-serpentina-esq ano-serpentina-esq--der" aria-hidden="true"></span>
              <span class="ano-focos" aria-hidden="true">${focos}</span>
            </div>
          </div>`;
        hero.appendChild(letrero);
      }

      // ---------- Detalles ----------
      const vitrina = document.querySelector(".vitrina");
      if (vitrina && !vitrina.querySelector(".ano-serpentina")) crear("span", "ano-serpentina", vitrina, true);
      const copy = document.querySelector(".footer-copy");
      if (copy && !document.querySelector(".ano-saludo")) {
        const saludo = document.createElement("p");
        saludo.className = "ano-saludo";
        saludo.textContent = "GusCake les desea un feliz " + anio;
        copy.insertAdjacentElement("afterend", saludo);
      }

      if (!reduce) cielo(hero);
    }

    // ---------- Guirnalda: cadena dorada en ondas con estrellas colgando ----------
    function guirnalda(el) {
      const TIPOS = ["oro", "plata", "champana", "oro", "rosa"];
      const SAG = 8;
      let anchoPrevio = 0;
      function dibujar() {
        const w = el.clientWidth;
        if (!w || w === anchoPrevio) return;
        anchoPrevio = w;
        const tramo = w < 700 ? 96 : 124;
        const n = Math.max(3, Math.round(w / tramo));
        const lw = w / n;
        let d = "", piezas = "", k = 0;
        for (let i = 0; i < n; i++) {
          const x0 = i * lw, x1 = x0 + lw;
          d += `M${x0.toFixed(1)} 1 Q${(x0 + lw / 2).toFixed(1)} ${1 + SAG * 2} ${x1.toFixed(1)} 1 `;
          [0.28, 0.5, 0.72].forEach((t, j) => {
            const x = x0 + lw * t;
            const y = 1 + SAG * 4 * t * (1 - t);
            const largo = j === 1 ? 14 : 8;   // la del medio cuelga más
            const forma = j === 1 ? "estrella" : "bola";
            piezas += `<span class="ano-pieza ano-pieza--${forma} ano-pieza--${TIPOS[k % TIPOS.length]}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--h:${largo}px;--i:${k};--tw:${(2.2 + ((k * 37) % 20) / 10).toFixed(1)}s"></span>`;
            k++;
          });
        }
        el.innerHTML = `<svg class="ano-cadena" width="${w}" height="${SAG * 2 + 4}" viewBox="0 0 ${w} ${SAG * 2 + 4}"><path d="${d}"/></svg>` + piezas;
      }
      dibujar();
      if ("ResizeObserver" in window) {
        const ro = new ResizeObserver(dibujar);
        ro.observe(el);
        limpiar.push(() => ro.disconnect());
      } else {
        window.addEventListener("resize", dibujar);
        limpiar.push(() => window.removeEventListener("resize", dibujar));
      }
    }

    // ---------- Fuegos artificiales y confeti (canvas) ----------
    // Los fuegos solo se lanzan mientras la portada está a la vista; el
    // confeti dorado cae suave por toda la página. Todo se detiene si la
    // pestaña queda en segundo plano.
    function cielo(hero) {
      const canvas = crear("canvas", "ano-cielo", document.body);
      const ctx = canvas.getContext("2d");
      let w = 0, h = 0, dpr = 1, anim = null, last = 0, proximo = 0.6, enPortada = true;
      const chispas = [], cohetes = [], confeti = [];
      const PALETAS = [
        ["#FFE7A3", "#F4C24A", "#FFF6D8"],          // oro
        ["#FFFFFF", "#D9E4F5", "#B9C7E0"],          // plata
        ["#FFB3C7", "#FF7AA2", "#FFE1EA"],          // rosa champaña
        ["#9FF0E1", "#5FD3C0", "#E4FFF9"],          // turquesa
        ["#F4C24A", "#FF9F5A", "#FFE7A3"],          // fuego
      ];
      const COLORES_CONFETI = ["#F4C24A", "#FFE7A3", "#E9EEF7", "#C9A24A", "#FFD1DC"];

      function medir() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = window.innerWidth; h = window.innerHeight;
        canvas.width = w * dpr; canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const total = Math.round(Math.min(46, Math.max(18, w / 34)));
        while (confeti.length < total) confeti.push(nuevoConfeti(true));
        confeti.length = total;
      }
      function nuevoConfeti(alInicio) {
        const z = 0.35 + Math.random() * 0.65;
        return {
          x: Math.random() * w,
          y: alInicio ? Math.random() * h : -12 - Math.random() * 60,
          z,
          vy: (16 + z * 34) * (0.8 + Math.random() * 0.4),
          rot: Math.random() * Math.PI * 2,
          rotV: (Math.random() - 0.5) * 4,
          giro: Math.random() * Math.PI * 2,
          giroV: 2 + Math.random() * 3,
          osc: Math.random() * Math.PI * 2,
          c: COLORES_CONFETI[Math.floor(Math.random() * COLORES_CONFETI.length)],
          ancho: 4 + z * 5,
          alto: 2 + z * 3,
        };
      }
      // Un cohete sube con su estela y estalla cerca de su altura objetivo.
      function lanzar() {
        const x = w * (0.12 + Math.random() * 0.76);
        cohetes.push({ x, y: h * 0.62, vy: -(h * 0.55 + Math.random() * h * 0.2), meta: h * (0.1 + Math.random() * 0.28), estela: [] });
      }
      function estallar(x, y) {
        const pal = PALETAS[Math.floor(Math.random() * PALETAS.length)];
        const n = 46 + Math.floor(Math.random() * 30);
        const fuerza = 90 + Math.random() * 70;
        const anillo = Math.random() < 0.35;   // algunos estallidos forman un anillo perfecto
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i) / n + Math.random() * 0.08;
          const v = anillo ? fuerza : fuerza * (0.35 + Math.random() * 0.75);
          chispas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 1, dur: 1.1 + Math.random() * 0.8, c: pal[i % pal.length], titila: Math.random() < 0.3 });
        }
      }
      function frame(t) {
        const dt = Math.min((t - (last || t)) / 1000, 0.05);
        last = t;
        // Con la boleta abierta descansa (script.js pone esta clase).
        if (document.documentElement.classList.contains("carrito-abierto")) { if (vivo) anim = requestAnimationFrame(frame); return; }
        ctx.clearRect(0, 0, w, h);

        // confeti
        for (const c of confeti) {
          c.y += c.vy * dt;
          c.osc += dt * 1.3;
          c.rot += c.rotV * dt;
          c.giro += c.giroV * dt;
          const x = c.x + Math.sin(c.osc) * 14 * c.z;
          if (c.y > h + 14) Object.assign(c, nuevoConfeti(false));
          ctx.save();
          ctx.globalAlpha = 0.45 + c.z * 0.45;
          ctx.translate(x, c.y);
          ctx.rotate(c.rot);
          ctx.scale(1, Math.abs(Math.cos(c.giro)) * 0.85 + 0.15);   // gira de canto
          ctx.fillStyle = c.c;
          ctx.fillRect(-c.ancho / 2, -c.alto / 2, c.ancho, c.alto);
          ctx.restore();
        }

        // fuegos artificiales
        if (enPortada) {
          proximo -= dt;
          if (proximo <= 0) { lanzar(); if (Math.random() < 0.3) setTimeout(() => vivo && enPortada && lanzar(), 260); proximo = 1.3 + Math.random() * 1.6; }
        }
        ctx.globalCompositeOperation = "lighter";
        for (let i = cohetes.length - 1; i >= 0; i--) {
          const r = cohetes[i];
          r.estela.push([r.x, r.y]);
          if (r.estela.length > 10) r.estela.shift();
          r.y += r.vy * dt;
          r.vy *= 1 - 1.1 * dt;
          r.estela.forEach(([ex, ey], k) => {
            ctx.globalAlpha = (k / r.estela.length) * 0.7;
            ctx.fillStyle = "#FFE7A3";
            ctx.beginPath(); ctx.arc(ex, ey, 1.6, 0, Math.PI * 2); ctx.fill();
          });
          if (r.y <= r.meta || r.vy > -60) { estallar(r.x, r.y); cohetes.splice(i, 1); }
        }
        for (let i = chispas.length - 1; i >= 0; i--) {
          const p = chispas[i];
          p.vida -= dt / p.dur;
          if (p.vida <= 0) { chispas.splice(i, 1); continue; }
          p.vx *= 1 - 1.6 * dt;
          p.vy = p.vy * (1 - 1.6 * dt) + 60 * dt;   // gravedad
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const brillo = p.titila ? 0.5 + 0.5 * Math.sin(t / 40 + i) : 1;
          ctx.globalAlpha = Math.max(0, p.vida) * brillo;
          ctx.fillStyle = p.c;
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.2 + p.vida * 1.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        if (vivo) anim = requestAnimationFrame(frame);
      }

      medir();
      window.addEventListener("resize", medir);
      const visible = () => {
        if (!vivo) return;
        if (document.hidden) { cancelAnimationFrame(anim); anim = null; }
        else if (!anim) { last = 0; anim = requestAnimationFrame(frame); }
      };
      document.addEventListener("visibilitychange", visible);
      let io = null;
      if (hero && "IntersectionObserver" in window) {
        io = new IntersectionObserver((e) => { enPortada = e[0].isIntersecting; }, { threshold: 0.25 });
        io.observe(hero);
      }
      anim = requestAnimationFrame(frame);
      limpiar.push(() => {
        cancelAnimationFrame(anim); anim = null;
        window.removeEventListener("resize", medir);
        document.removeEventListener("visibilitychange", visible);
        if (io) io.disconnect();
      });
    }

    // ---------- Pantalla de bienvenida ----------
    // "Feliz <año>" bajo el logo y destellos dorados que estallan detrás.
    function splash() {
      const sp = document.getElementById("splash");
      if (!sp || sp.querySelector(".ano-splash-texto")) return;
      const logo = sp.querySelector(".splash-logo");
      let t = 0;
      try { const a = logo && logo.getAnimations()[0]; if (a && a.currentTime) t = Math.round(a.currentTime); } catch (_) { /* sin Web Animations */ }
      sp.style.setProperty("--an-t", `-${t}ms`);
      const texto = crear("p", "ano-splash-texto", sp);
      texto.textContent = "Feliz " + anio;
      if (!reduce) {
        const fuegos = crear("div", "ano-splash-fuegos", sp, true);
        fuegos.innerHTML = [[22, 30, 0], [78, 26, 0.5], [50, 16, 1.0], [30, 70, 1.4], [72, 68, 1.8]]
          .map(([x, y, d]) => `<i style="--x:${x}%;--y:${y}%;--d:${d}s"></i>`).join("");
      }
    }
    splash();

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init, { once: true });
      limpiar.push(() => document.removeEventListener("DOMContentLoaded", init));
    } else init();

    activa = function apagar() {
      if (!vivo) return;
      vivo = false;
      limpiar.forEach((f) => { try { f(); } catch (_) { /* nada */ } });
      html.classList.remove("anonuevo");
      document.querySelectorAll('[class^="ano-"], [class*=" ano-"]').forEach((el) => el.remove());
      activa = null;
    };
    return activa;
  }

  window.GC_DECOR.anonuevo = {
    iniciar,
    apagar: () => { if (activa) activa(); },
  };
})();
