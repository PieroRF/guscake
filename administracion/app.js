/* =====================================================================
   ADMINISTRACIÓN GUSCAKE · aplicación privada de gestión
   Módulos: Inicio · Pedidos (calendario) · Cobro (recetas e insumos)
            · Gastos · Perfil · Usuarios (admin) · Ajustes
   Los datos viven en Supabase; los permisos los hace cumplir la base de
   datos (Row Level Security, ver supabase.sql), no este archivo.
   ===================================================================== */
(function () {
  "use strict";

  const CFG = window.GC_ADMIN_CONFIG || {};
  const $app = document.getElementById("app");
  const $modalRoot = document.getElementById("modal-root");
  const $toast = document.getElementById("toast");

  // Enlaces de correo (recuperar contraseña / invitación): se detectan
  // antes de que Supabase lea y limpie la dirección.
  const HASH_INICIAL = location.hash || "";
  const QUERY_INICIAL = location.search || "";
  let modoClave = /type=(recovery|invite)/.test(HASH_INICIAL + QUERY_INICIAL);

  const S = { user: null, perfil: null, ajustes: null };
  let api = null;
  let shellPintado = false;

  /* ------------------------------------------------------------------
     Utilidades
     ------------------------------------------------------------------ */
  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const num = (v) => {
    if (v === "" || v == null) return 0;
    const n = Number(String(v).replace(",", "."));
    return isFinite(n) ? n : 0;
  };
  const fmtCLP = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
  const plata = (n) => (n < 0 ? "-$" : "$") + fmtCLP.format(Math.abs(Math.round(n || 0)));
  const fmtDec = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
  const dec = (n) => fmtDec.format(n || 0);
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const desdeIso = (s) => { const p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const hoyIso = () => iso(new Date());
  const fechaLarga = (s) => desdeIso(s).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  const fechaCorta = (s) => desdeIso(s).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" });
  const mesNombre = (y, m) => new Date(y, m, 1).toLocaleDateString("es-CL", { month: "long", year: "numeric" });
  const hora = (h) => (h ? String(h).slice(0, 5) : "");
  const primerDia = (y, m) => iso(new Date(y, m, 1));
  const ultimoDia = (y, m) => iso(new Date(y, m + 1, 0));
  const esAdmin = () => S.perfil && S.perfil.rol === "admin";

  function errMsg(e) {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e || "");
    const code = e && e.code;
    if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
    if (/Email not confirmed/i.test(m)) return "Tu correo aún no está confirmado. Revisa tu bandeja o pide al administrador que lo confirme.";
    if (/Failed to fetch|NetworkError|network/i.test(m)) return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
    if (/should be different/i.test(m)) return "La nueva contraseña debe ser distinta de la anterior.";
    if (/Password should/i.test(m)) return "La contraseña es muy débil. Usa al menos 8 caracteres.";
    if (/For security purposes|rate limit/i.test(m)) return "Demasiados intentos. Espera un momento y vuelve a intentarlo.";
    if (code === "23503") return "No se puede borrar porque se está usando en una receta.";
    if (code === "42501" || /row-level security|permission denied/i.test(m)) return "No tienes permiso para hacer esto.";
    if (/JWT|session/i.test(m)) return "Tu sesión expiró. Vuelve a ingresar.";
    return m || "Ocurrió un error inesperado.";
  }

  let toastTimer = 0;
  function toast(texto, error) {
    $toast.textContent = texto;
    $toast.classList.toggle("is-error", !!error);
    $toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove("is-visible"), error ? 4200 : 2400);
  }

  function leerForm(form) {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === "string" ? v.trim() : v; });
    return o;
  }

  async function conBoton(btn, fn) {
    const txt = btn ? btn.innerHTML : "";
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="tl-spinner" aria-hidden="true"></span>'; }
    try { return await fn(); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = txt; } }
  }

  /* ------------------------------------------------------------------
     Íconos (trazos simples)
     ------------------------------------------------------------------ */
  const svg = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const IC = {
    inicio: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
    pedidos: svg('<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M8 14h3M8 17h6"/>'),
    cobro: svg('<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18.5h2M12 18.5h4M16 15v0"/>'),
    gastos: svg('<path d="M3 7h18v12H3z"/><path d="M3 7l3-3h12l3 3"/><circle cx="12" cy="13" r="2.5"/>'),
    perfil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    usuarios: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>'),
    ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
    salir: svg('<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>'),
    mas: svg('<path d="M12 5v14M5 12h14"/>'),
    izq: svg('<path d="M15 6l-6 6 6 6"/>'),
    der: svg('<path d="M9 6l6 6-6 6"/>'),
    cerrar: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    basura: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    whatsapp: svg('<path d="M4 20l1.3-3.9A8 8 0 1112 20a8 8 0 01-4-1.1L4 20z"/><path d="M9 9.5c.3 1.8 1.8 3.8 3.9 4.6.6.2 1.3-.2 1.6-.7l.3-.5-1.6-1-.7.6c-.8-.3-1.6-1.1-1.9-1.9l.6-.7-1-1.6-.5.3c-.5.3-.8.9-.7 1.4z"/>'),
    tel: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>'),
  };

  /* ------------------------------------------------------------------
     Capa de datos (Supabase). Una página de prueba puede reemplazarla
     definiendo window.GC_ADMIN_API con los mismos métodos.
     ------------------------------------------------------------------ */
  function crearApiSupabase() {
    const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    const ok = (r) => { if (r.error) throw r.error; return r.data; };
    const urlRetorno = location.origin + location.pathname;
    return {
      async sesion() { const r = ok(await sb.auth.getSession()); return r.session ? r.session.user : null; },
      onAuth(cb) { sb.auth.onAuthStateChange((ev, ses) => cb(ev, ses ? ses.user : null)); },
      async entrar(email, clave) { return ok(await sb.auth.signInWithPassword({ email, password: clave })).user; },
      async salir() { await sb.auth.signOut(); },
      async recuperar(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: urlRetorno })); },
      async cambiarClave(clave) { ok(await sb.auth.updateUser({ password: clave })); },
      async listar(tabla, o) {
        o = o || {};
        let q = sb.from(tabla).select("*");
        (o.filtros || []).forEach((f) => { q = q[f[1]](f[0], f[2]); });
        (o.orden || []).forEach((c) => { q = q.order(c.replace(/^-/, ""), { ascending: c[0] !== "-" }); });
        return ok(await q);
      },
      async crear(tabla, fila) { return ok(await sb.from(tabla).insert(fila).select().single()); },
      async crearVarios(tabla, filas) { if (!filas.length) return []; return ok(await sb.from(tabla).insert(filas).select()); },
      async actualizar(tabla, id, cambios) { return ok(await sb.from(tabla).update(cambios).eq("id", id).select().single()); },
      async borrar(tabla, id) { ok(await sb.from(tabla).delete().eq("id", id)); },
      async borrarDonde(tabla, col, val) { ok(await sb.from(tabla).delete().eq(col, val)); },
    };
  }

  /* ------------------------------------------------------------------
     Ventanas
     ------------------------------------------------------------------ */
  function abrirModal(o) {
    const fondo = document.createElement("div");
    fondo.className = "tl-modal-fondo";
    fondo.innerHTML =
      '<div class="tl-modal' + (o.ancha ? " tl-modal--ancha" : "") + '" role="dialog" aria-modal="true" aria-label="' + esc(o.titulo) + '">' +
      '<div class="tl-modal-head"><h2>' + esc(o.titulo) + '</h2><button type="button" class="tl-icono-btn" data-cerrar aria-label="Cerrar">' + IC.cerrar + "</button></div>" +
      o.html + "</div>";
    const previo = document.activeElement;
    const cerrar = () => {
      fondo.remove();
      document.removeEventListener("keydown", tecla);
      if (!$modalRoot.children.length) document.body.style.overflow = "";
      if (previo && previo.focus) previo.focus();
    };
    const tecla = (e) => { if (e.key === "Escape" && fondo === $modalRoot.lastElementChild) cerrar(); };
    fondo.addEventListener("click", (e) => {
      if (e.target === fondo || e.target.closest("[data-cerrar]")) cerrar();
    });
    document.addEventListener("keydown", tecla);
    $modalRoot.appendChild(fondo);
    document.body.style.overflow = "hidden";
    const foco = fondo.querySelector("[autofocus]") || fondo.querySelector(".tl-modal");
    if (foco && window.matchMedia("(min-width: 900px)").matches) foco.focus();
    return { el: fondo.querySelector(".tl-modal"), cerrar };
  }

  function confirmar(titulo, texto, etiqueta) {
    return new Promise((res) => {
      const m = abrirModal({
        titulo,
        html: '<p style="margin:0 0 16px;color:var(--suave)">' + esc(texto) + "</p>" +
          '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-r="0">Cancelar</button>' +
          '<button type="button" class="tl-btn tl-btn--peligro" data-r="1">' + esc(etiqueta || "Eliminar") + "</button></div>",
      });
      let listo = false;
      m.el.addEventListener("click", (e) => {
        const b = e.target.closest("[data-r]");
        if (!b) return;
        listo = true; m.cerrar(); res(b.dataset.r === "1");
      });
      const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); if (!listo) res(false); } });
      obs.observe($modalRoot, { childList: true });
    });
  }

  /* ------------------------------------------------------------------
     Pantallas sin sesión
     ------------------------------------------------------------------ */
  const MARCA = '<div class="tl-login-marca"><img src="../img/logo-icon.png" alt=""><div><strong>Gus Cake</strong><span>Panel de administración</span></div></div>';

  function pantallaConfig() {
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      "<h1>Falta conectar la base de datos</h1>" +
      '<p class="tl-sub">Abre <strong>administracion/config.js</strong> y pega la <em>Project URL</em> y la <em>Publishable key</em> de tu proyecto de Supabase. Los pasos están en <strong>administracion/LEEME.md</strong>.</p>' +
      "</div></div>";
  }

  function pantallaLogin(aviso) {
    shellPintado = false;
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      '<div id="lg-cuerpo"></div></div></div>';
    const cuerpo = document.getElementById("lg-cuerpo");

    function vistaEntrar(msg) {
      cuerpo.innerHTML =
        "<h1>Ingresar</h1><p class=\"tl-sub\">Solo para el equipo de Gus Cake.</p>" +
        (msg ? '<div class="tl-ok" style="margin-bottom:14px">' + esc(msg) + "</div>" : "") +
        '<form class="tl-form" id="f-login" novalidate>' +
        '<label class="tl-campo"><span>Correo</span><input name="email" type="email" autocomplete="username" inputmode="email" required></label>' +
        '<label class="tl-campo"><span>Contraseña</span><input name="clave" type="password" autocomplete="current-password" required></label>' +
        '<div id="lg-error" class="tl-error" hidden></div>' +
        '<button class="tl-btn tl-btn--pri tl-btn--full" type="submit">Entrar</button>' +
        "</form>" +
        '<div class="tl-login-pie"><button type="button" class="tl-link" id="lg-olvide">¿Olvidaste tu contraseña?</button></div>';
      const f = document.getElementById("f-login");
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const d = leerForm(f);
        const err = document.getElementById("lg-error");
        err.hidden = true;
        if (!d.email || !d.clave) { err.textContent = "Escribe tu correo y contraseña."; err.hidden = false; return; }
        try {
          const user = await conBoton(f.querySelector("[type=submit]"), () => api.entrar(d.email, d.clave));
          entrarApp(user);
        } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
      });
      document.getElementById("lg-olvide").onclick = vistaRecuperar;
    }

    function vistaRecuperar() {
      cuerpo.innerHTML =
        "<h1>Recuperar contraseña</h1><p class=\"tl-sub\">Te enviaremos un enlace a tu correo para crear una nueva.</p>" +
        '<form class="tl-form" id="f-rec" novalidate>' +
        '<label class="tl-campo"><span>Correo</span><input name="email" type="email" autocomplete="username" inputmode="email" required></label>' +
        '<div id="lg-error" class="tl-error" hidden></div>' +
        '<button class="tl-btn tl-btn--pri tl-btn--full" type="submit">Enviar enlace</button>' +
        "</form>" +
        '<div class="tl-login-pie"><button type="button" class="tl-link" id="lg-volver">Volver a ingresar</button></div>';
      const f = document.getElementById("f-rec");
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const d = leerForm(f);
        const err = document.getElementById("lg-error");
        err.hidden = true;
        if (!/^\S+@\S+\.\S+$/.test(d.email)) { err.textContent = "Escribe un correo válido."; err.hidden = false; return; }
        try {
          await conBoton(f.querySelector("[type=submit]"), () => api.recuperar(d.email));
          vistaEntrar("Si el correo está registrado, te llegará un enlace en unos minutos. Revisa también la carpeta de spam.");
        } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
      });
      document.getElementById("lg-volver").onclick = () => vistaEntrar();
    }

    vistaEntrar(aviso);
  }

  function pantallaNuevaClave() {
    shellPintado = false;
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      "<h1>Crea tu contraseña</h1><p class=\"tl-sub\">Usa al menos 8 caracteres. La necesitarás para entrar desde cualquier dispositivo.</p>" +
      '<form class="tl-form" id="f-clave" novalidate>' +
      '<label class="tl-campo"><span>Nueva contraseña</span><input name="c1" type="password" autocomplete="new-password" minlength="8" required></label>' +
      '<label class="tl-campo"><span>Repítela</span><input name="c2" type="password" autocomplete="new-password" minlength="8" required></label>' +
      '<div id="lg-error" class="tl-error" hidden></div>' +
      '<button class="tl-btn tl-btn--pri tl-btn--full" type="submit">Guardar y entrar</button>' +
      "</form></div></div>";
    const f = document.getElementById("f-clave");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = document.getElementById("lg-error");
      err.hidden = true;
      if (d.c1.length < 8) { err.textContent = "La contraseña debe tener al menos 8 caracteres."; err.hidden = false; return; }
      if (d.c1 !== d.c2) { err.textContent = "Las contraseñas no coinciden."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => api.cambiarClave(d.c1));
        modoClave = false;
        history.replaceState(null, "", location.pathname + "#/inicio");
        toast("Contraseña guardada");
        const user = await api.sesion();
        if (user) entrarApp(user); else pantallaLogin("Contraseña guardada. Ya puedes ingresar.");
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  function pantallaPendiente(email) {
    shellPintado = false;
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      "<h1>Cuenta pendiente de activación</h1>" +
      '<p class="tl-sub">Ingresaste como <strong>' + esc(email) + "</strong>, pero tu acceso aún no está activado. Pide al administrador que te active desde <em>Usuarios</em> y vuelve a entrar.</p>" +
      '<button class="tl-btn tl-btn--sec tl-btn--full" id="pd-salir">Cerrar sesión</button></div></div>';
    document.getElementById("pd-salir").onclick = salir;
  }

  async function salir() {
    try { await api.salir(); } catch (e) { /* sin conexión: igual se limpia */ }
    S.user = S.perfil = S.ajustes = null;
    history.replaceState(null, "", location.pathname);
    pantallaLogin();
  }

  /* ------------------------------------------------------------------
     Estructura principal y rutas
     ------------------------------------------------------------------ */
  const RUTAS = {
    inicio: { titulo: "Inicio", icono: "inicio", vista: vistaInicio },
    pedidos: { titulo: "Pedidos", icono: "pedidos", vista: vistaPedidos },
    cobro: { titulo: "Cobro", icono: "cobro", vista: vistaCobro },
    gastos: { titulo: "Gastos", icono: "gastos", vista: vistaGastos },
    ajustes: { titulo: "Ajustes", icono: "ajustes", vista: vistaAjustes, pc: true },
    usuarios: { titulo: "Usuarios", icono: "usuarios", vista: vistaUsuarios, pc: true, admin: true },
    perfil: { titulo: "Mi perfil", icono: "perfil", vista: vistaPerfil },
  };

  async function entrarApp(user) {
    S.user = user;
    $app.innerHTML = '<div class="tl-cargando"><span class="tl-spinner" aria-hidden="true"></span>Cargando…</div>';
    try {
      const filas = await api.listar("perfiles", { filtros: [["id", "eq", user.id]] });
      S.perfil = filas[0] || null;
      if (!S.perfil || !S.perfil.activo) return pantallaPendiente(user.email);
      const aj = await api.listar("ajustes", { filtros: [["id", "eq", 1]] });
      S.ajustes = aj[0] || { valor_hora: 4000, gastos_fijos_pct: 10, margen_pct: 60, redondeo: 500 };
    } catch (e) {
      $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
        '<h1>No se pudo cargar</h1><p class="tl-sub">' + esc(errMsg(e)) + "</p>" +
        '<button class="tl-btn tl-btn--pri tl-btn--full" id="rt">Reintentar</button>' +
        '<div class="tl-login-pie"><button type="button" class="tl-link" id="sl">Cerrar sesión</button></div></div></div>';
      document.getElementById("rt").onclick = () => entrarApp(user);
      document.getElementById("sl").onclick = salir;
      return;
    }
    pintarShell();
    if (!RUTAS[rutaActual()]) history.replaceState(null, "", location.pathname + "#/inicio");
    navegar();
  }

  function rutaActual() {
    const m = location.hash.match(/^#\/([a-z]+)/);
    return m ? m[1] : "inicio";
  }

  function pintarShell() {
    const nombre = S.perfil.nombre || S.user.email;
    const enlaces = Object.keys(RUTAS)
      .filter((k) => !RUTAS[k].admin || esAdmin())
      .map((k) => {
        const r = RUTAS[k];
        const cls = r.pc ? "tl-nav-solo-pc" : "";
        const txt = k === "perfil" ? '<span class="tl-nav-solo-pc" style="display:contents">Mi perfil</span>' : esc(r.titulo);
        return '<a href="#/' + k + '" data-ruta="' + k + '" class="' + cls + '">' + IC[r.icono] +
          (k === "perfil" ? '<span class="tl-nav-txt-perfil">Más</span>' : "<span>" + txt + "</span>") + "</a>";
      }).join("");
    $app.innerHTML =
      '<div class="tl-shell">' +
      '<header class="tl-top"><div class="tl-top-marca"><img src="../img/logo-icon.png" alt=""><strong>Administración</strong></div>' +
      '<div class="tl-top-user"><span>' + esc(nombre) + '</span><span class="tl-rol">' + (esAdmin() ? "Admin" : "Pastelero") + "</span>" +
      '<button type="button" class="tl-icono-btn" id="btn-salir" aria-label="Cerrar sesión" title="Cerrar sesión">' + IC.salir + "</button></div></header>" +
      '<nav class="tl-nav" aria-label="Secciones">' + enlaces + "</nav>" +
      '<main class="tl-main" id="main" tabindex="-1"></main></div>';
    document.getElementById("btn-salir").onclick = async () => {
      if (await confirmar("Cerrar sesión", "¿Quieres cerrar sesión en este dispositivo?", "Cerrar sesión")) salir();
    };
    // En computador el enlace dice "Mi perfil"; en celular, "Más".
    const pc = window.matchMedia("(min-width: 900px)");
    const ajustarTexto = () => {
      const s = document.querySelector(".tl-nav-txt-perfil");
      if (s) s.textContent = pc.matches ? "Mi perfil" : "Más";
    };
    ajustarTexto();
    if (pc.addEventListener) pc.addEventListener("change", ajustarTexto);
    shellPintado = true;
  }

  let navToken = 0;
  async function navegar() {
    if (!shellPintado || !S.perfil) return;
    let ruta = rutaActual();
    if (!RUTAS[ruta] || (RUTAS[ruta].admin && !esAdmin())) ruta = "inicio";
    document.querySelectorAll(".tl-nav a").forEach((a) => {
      const activo = a.dataset.ruta === ruta || (ruta === "usuarios" || ruta === "ajustes") && a.dataset.ruta === "perfil" && !window.matchMedia("(min-width: 900px)").matches;
      a.classList.toggle("is-activo", activo);
      if (activo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = RUTAS[ruta].titulo + " · Administración GusCake";
    const main = document.getElementById("main");
    main.onclick = main.oninput = main.onchange = null;
    main.innerHTML = '<div class="tl-cargando" style="min-height:40vh"><span class="tl-spinner"></span>Cargando…</div>';
    const token = ++navToken;
    try {
      await RUTAS[ruta].vista(main, () => token === navToken);
    } catch (e) {
      if (token !== navToken) return;
      main.innerHTML = '<div class="tl-error">' + esc(errMsg(e)) + "</div>";
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", () => { if (S.perfil && !modoClave) navegar(); });

  /* ------------------------------------------------------------------
     Pedidos: datos compartidos
     ------------------------------------------------------------------ */
  const ESTADOS = {
    pendiente: "Pendiente",
    preparacion: "En preparación",
    listo: "Listo",
    entregado: "Entregado",
    cancelado: "Cancelado",
  };
  const abierto = (p) => p.estado !== "entregado" && p.estado !== "cancelado";
  const saldo = (p) => Math.max(0, (p.total || 0) - (p.abono || 0));
  const chipEstado = (e) => '<span class="tl-estado tl-estado--' + esc(e) + '">' + esc(ESTADOS[e] || e) + "</span>";

  function itemPedido(p, conFecha) {
    const d = desdeIso(p.fecha_entrega);
    const sub = [hora(p.hora_entrega), p.producto, p.entrega === "delivery" ? "Delivery" : "Retiro"].filter(Boolean).join(" · ");
    return '<li><button type="button" class="tl-item" data-acc="ver-pedido" data-id="' + p.id + '">' +
      (conFecha ? '<span class="tl-fecha-chip"><b>' + d.getDate() + "</b><small>" + esc(d.toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" : "") +
      '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) + '</span><span class="tl-item-sub">' + esc(sub) + "</span></span>" +
      '<span class="tl-item-der">' + chipEstado(p.estado) + (saldo(p) && p.estado !== "cancelado" ? '<small class="tl-item-sub">Debe ' + plata(saldo(p)) + "</small>" : "") + "</span>" +
      "</button></li>";
  }

  function numeroWhatsApp(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.length === 9 && d[0] === "9") d = "56" + d;
    else if (d.length === 8) d = "569" + d;
    return d;
  }

  function verPedido(p, alCambiar) {
    const wa = numeroWhatsApp(p.telefono);
    const msg = "Hola " + p.cliente + ", te escribimos de Gus Cake por tu pedido de " + p.producto + " para el " + fechaLarga(p.fecha_entrega) + (p.hora_entrega ? " a las " + hora(p.hora_entrega) : "") + ".";
    const fila = (k, v) => (v ? "<div><dt>" + k + "</dt><dd style=\"font-family:var(--f-texto);font-weight:600;text-align:right\">" + v + "</dd></div>" : "");
    const m = abrirModal({
      titulo: p.cliente,
      html:
        '<div style="margin:-6px 0 14px">' + chipEstado(p.estado) + "</div>" +
        '<dl class="tl-desglose">' +
        fila("Producto", esc(p.producto)) +
        fila("Entrega", esc(fechaLarga(p.fecha_entrega)) + (p.hora_entrega ? " · " + esc(hora(p.hora_entrega)) : "")) +
        fila("Modalidad", p.entrega === "delivery" ? "Delivery" : "Retiro en tienda") +
        fila("Dirección", esc(p.direccion)) +
        fila("Teléfono", esc(p.telefono)) +
        "<div><dt>Total</dt><dd>" + plata(p.total) + "</dd></div>" +
        "<div><dt>Abono</dt><dd>" + plata(p.abono) + "</dd></div>" +
        "<div><dt>Saldo por cobrar</dt><dd class=\"" + (saldo(p) ? "tl-neg" : "tl-pos") + "\">" + plata(saldo(p)) + "</dd></div>" +
        "</dl>" +
        (p.detalle ? '<div class="tl-aviso" style="margin-top:12px"><strong>Detalle:</strong> ' + esc(p.detalle) + "</div>" : "") +
        (p.notas ? '<div class="tl-aviso" style="margin-top:8px"><strong>Notas internas:</strong> ' + esc(p.notas) + "</div>" : "") +
        '<div class="tl-campo" style="margin-top:16px"><span>Cambiar estado</span><div style="display:flex;flex-wrap:wrap;gap:6px">' +
        Object.keys(ESTADOS).map((e) => '<button type="button" class="tl-btn tl-btn--sm ' + (e === p.estado ? "tl-btn--pri" : "tl-btn--sec") + '" data-estado="' + e + '">' + ESTADOS[e] + "</button>").join("") +
        "</div></div>" +
        '<div class="tl-modal-acciones" style="margin-top:16px">' +
        (wa ? '<a class="tl-btn tl-btn--sec" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">' + IC.whatsapp + "WhatsApp</a>" : "") +
        (wa ? '<a class="tl-btn tl-btn--sec" href="tel:+' + wa + '">' + IC.tel + "Llamar</a>" : "") +
        "</div>" +
        '<div class="tl-modal-acciones">' +
        '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" +
        '<button type="button" class="tl-btn tl-btn--pri" data-acc="editar">Editar</button></div>',
    });
    m.el.addEventListener("click", async (e) => {
      const be = e.target.closest("[data-estado]");
      if (be && be.dataset.estado !== p.estado) {
        try {
          await conBoton(be, () => api.actualizar("pedidos", p.id, { estado: be.dataset.estado }));
          toast("Estado: " + ESTADOS[be.dataset.estado]);
          m.cerrar(); alCambiar();
        } catch (ex) { toast(errMsg(ex), true); }
        return;
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "editar") { m.cerrar(); formPedido(p, null, alCambiar); }
      if (b.dataset.acc === "borrar") {
        if (!(await confirmar("Eliminar pedido", "Se borrará el pedido de " + p.cliente + ". Esta acción no se puede deshacer."))) return;
        try { await api.borrar("pedidos", p.id); toast("Pedido eliminado"); m.cerrar(); alCambiar(); }
        catch (ex) { toast(errMsg(ex), true); }
      }
    });
  }

  function formPedido(p, fechaPorDefecto, alGuardar) {
    const v = p || { fecha_entrega: fechaPorDefecto || hoyIso(), entrega: "retiro", estado: "pendiente" };
    const sel = (nombre, opciones, actual) =>
      '<select name="' + nombre + '">' + Object.keys(opciones).map((k) => '<option value="' + k + '"' + (k === actual ? " selected" : "") + ">" + esc(opciones[k]) + "</option>").join("") + "</select>";
    const m = abrirModal({
      titulo: p ? "Editar pedido" : "Nuevo pedido",
      html:
        '<form class="tl-form" novalidate>' +
        '<label class="tl-campo"><span>Cliente *</span><input name="cliente" value="' + esc(v.cliente) + '" autocomplete="off" required></label>' +
        '<label class="tl-campo"><span>Teléfono / WhatsApp</span><input name="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678" value="' + esc(v.telefono) + '"></label>' +
        '<label class="tl-campo"><span>Producto *</span><input name="producto" placeholder="Ej: Torta tres leches 20 personas" value="' + esc(v.producto) + '" required></label>' +
        '<label class="tl-campo"><span>Detalle para el cliente</span><textarea name="detalle" placeholder="Sabor, decoración, mensaje…">' + esc(v.detalle) + "</textarea></label>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Fecha de entrega *</span><input name="fecha_entrega" type="date" value="' + esc(v.fecha_entrega) + '" required></label>' +
        '<label class="tl-campo"><span>Hora</span><input name="hora_entrega" type="time" value="' + esc(hora(v.hora_entrega)) + '"></label></div>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Modalidad</span>' + sel("entrega", { retiro: "Retiro", delivery: "Delivery" }, v.entrega) + "</label>" +
        '<label class="tl-campo"><span>Estado</span>' + sel("estado", ESTADOS, v.estado) + "</label></div>" +
        '<label class="tl-campo" data-dir><span>Dirección de entrega</span><input name="direccion" value="' + esc(v.direccion) + '"></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Total ($)</span><input name="total" type="number" inputmode="numeric" min="0" step="1" value="' + (v.total || "") + '"></label>' +
        '<label class="tl-campo"><span>Abono ($)</span><input name="abono" type="number" inputmode="numeric" min="0" step="1" value="' + (v.abono || "") + '"></label></div>' +
        '<label class="tl-campo"><span>Notas internas</span><textarea name="notas" placeholder="Solo las ve el equipo">' + esc(v.notas) + "</textarea></label>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button><button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div>' +
        "</form>",
    });
    const f = m.el.querySelector("form");
    const dir = f.querySelector("[data-dir]");
    const verDir = () => { dir.hidden = f.entrega.value !== "delivery"; };
    f.entrega.addEventListener("change", verDir); verDir();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      if (!d.cliente || !d.producto || !d.fecha_entrega) { err.textContent = "Completa cliente, producto y fecha de entrega."; err.hidden = false; return; }
      const fila = {
        cliente: d.cliente, telefono: d.telefono, producto: d.producto, detalle: d.detalle,
        fecha_entrega: d.fecha_entrega, hora_entrega: d.hora_entrega || null,
        entrega: d.entrega, direccion: d.entrega === "delivery" ? d.direccion : "",
        total: Math.max(0, Math.round(num(d.total))), abono: Math.max(0, Math.round(num(d.abono))),
        estado: d.estado, notas: d.notas,
      };
      if (fila.abono > fila.total && fila.total > 0) { err.textContent = "El abono no puede ser mayor que el total."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => (p ? api.actualizar("pedidos", p.id, fila) : api.crear("pedidos", fila)));
        toast(p ? "Pedido actualizado" : "Pedido agregado");
        m.cerrar(); alGuardar(fila.fecha_entrega);
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  /* ------------------------------------------------------------------
     INICIO
     ------------------------------------------------------------------ */
  async function vistaInicio(main, vigente) {
    const hoy = new Date();
    const y = hoy.getFullYear(), mm = hoy.getMonth();
    const hIso = iso(hoy), mIso = iso(sumarDias(hoy, 1)), semana = iso(sumarDias(hoy, 7));
    const desde = primerDia(y, mm) < hIso ? primerDia(y, mm) : hIso;
    const hasta = ultimoDia(y, mm) > semana ? ultimoDia(y, mm) : semana;
    const [pedidos, abiertosAntes, gastos] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", desde], ["fecha_entrega", "lte", hasta]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("pedidos", { filtros: [["fecha_entrega", "lt", desde], ["estado", "in", ["pendiente", "preparacion", "listo"]]] }),
      api.listar("gastos", { filtros: [["fecha", "gte", primerDia(y, mm)], ["fecha", "lte", ultimoDia(y, mm)]] }),
    ]);
    if (!vigente()) return;
    const activos = pedidos.filter((p) => p.estado !== "cancelado");
    const deHoy = activos.filter((p) => p.fecha_entrega === hIso);
    const deManana = activos.filter((p) => p.fecha_entrega === mIso);
    const proximos = activos.filter((p) => p.fecha_entrega > mIso && p.fecha_entrega <= semana && abierto(p));
    const atrasados = abiertosAntes.concat(activos.filter((p) => p.fecha_entrega < hIso && abierto(p)));
    const porCobrar = pedidos.concat(abiertosAntes).filter(abierto).reduce((s, p) => s + saldo(p), 0);
    const delMes = activos.filter((p) => p.fecha_entrega >= primerDia(y, mm) && p.fecha_entrega <= ultimoDia(y, mm));
    const ventasMes = delMes.reduce((s, p) => s + (p.total || 0), 0);
    const gastosMes = gastos.reduce((s, g) => s + (g.monto || 0), 0);
    const resultado = ventasMes - gastosMes;
    const nombre = (S.perfil.nombre || "").split(" ")[0];
    const bloque = (titulo, lista, vacio, conFecha) =>
      '<section class="tl-card"><h2>' + titulo + ' <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + lista.length + ")</span></h2>" +
      (lista.length ? '<ul class="tl-lista">' + lista.map((p) => itemPedido(p, conFecha)).join("") + "</ul>" : '<div class="tl-vacio">' + vacio + "</div>") +
      "</section>";
    main.innerHTML =
      '<div class="tl-head"><div><h1>Hola' + (nombre ? ", " + esc(nombre) : "") + '</h1><p class="tl-cap">' + esc(fechaLarga(hIso)) + "</p></div>" +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo pedido</button></div>" +
      '<div class="tl-metricas">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Entregas hoy</span><strong>' + deHoy.length + "</strong></div>" +
      '<div class="tl-metrica"><span>Próximos 7 días</span><strong>' + activos.filter((p) => p.fecha_entrega > hIso && p.fecha_entrega <= semana).length + "</strong></div>" +
      '<div class="tl-metrica"><span>Por cobrar</span><strong class="' + (porCobrar ? "tl-neg" : "") + '">' + plata(porCobrar) + "</strong></div>" +
      '<div class="tl-metrica"><span>Resultado del mes</span><strong class="' + (resultado >= 0 ? "tl-pos" : "tl-neg") + '">' + plata(resultado) + "</strong></div>" +
      "</div>" +
      (atrasados.length ? '<div class="tl-error" style="margin-bottom:14px">Hay <strong>' + atrasados.length + "</strong> pedido(s) con fecha pasada que no están marcados como entregados.</div>" : "") +
      '<div class="tl-dos"><div>' +
      bloque("Hoy", deHoy, "No hay entregas para hoy.") +
      bloque("Mañana", deManana, "No hay entregas para mañana.") +
      bloque("Resto de la semana", proximos, "Nada más agendado esta semana.", true) +
      (atrasados.length ? bloque("Atrasados", atrasados, "", true) : "") +
      "</div><div>" +
      '<section class="tl-card"><h2 class="tl-cap">' + esc(mesNombre(y, mm)) + '</h2><dl class="tl-desglose">' +
      "<div><dt>Pedidos del mes</dt><dd>" + delMes.length + "</dd></div>" +
      "<div><dt>Ventas (pedidos del mes)</dt><dd>" + plata(ventasMes) + "</dd></div>" +
      "<div><dt>Gastos registrados</dt><dd>" + plata(gastosMes) + "</dd></div>" +
      '<div><dt>Resultado</dt><dd class="' + (resultado >= 0 ? "tl-pos" : "tl-neg") + '">' + plata(resultado) + "</dd></div>" +
      "</dl>" +
      '<div class="tl-modal-acciones" style="margin-top:14px"><a class="tl-btn tl-btn--sec" href="#/gastos">Ver gastos</a><a class="tl-btn tl-btn--sec" href="#/cobro">Calcular un precio</a></div>' +
      "</section></div></div>";
    const todos = pedidos.concat(abiertosAntes);
    main.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "nuevo") formPedido(null, hIso, navegar);
      if (b.dataset.acc === "ver-pedido") {
        const p = todos.find((x) => String(x.id) === b.dataset.id);
        if (p) verPedido(p, navegar);
      }
    };
  }

  /* ------------------------------------------------------------------
     PEDIDOS: calendario + lista
     ------------------------------------------------------------------ */
  const EP = { y: new Date().getFullYear(), m: new Date().getMonth(), sel: hoyIso(), tab: "cal" };

  async function vistaPedidos(main, vigente) {
    const hIso = hoyIso();
    let pedidos;
    if (EP.tab === "cal") {
      pedidos = await api.listar("pedidos", { filtros: [["fecha_entrega", "gte", primerDia(EP.y, EP.m)], ["fecha_entrega", "lte", ultimoDia(EP.y, EP.m)]], orden: ["fecha_entrega", "hora_entrega"] });
    } else {
      pedidos = await api.listar("pedidos", { filtros: [["estado", "in", ["pendiente", "preparacion", "listo"]]], orden: ["fecha_entrega", "hora_entrega"] });
    }
    if (!vigente()) return;

    const head =
      '<div class="tl-head"><div><h1>Pedidos</h1><p>Agenda de entregas y saldos por cobrar.</p></div>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo pedido</button></div>" +
      '<div class="tl-tabs" role="tablist"><button type="button" role="tab" data-tab="cal" class="' + (EP.tab === "cal" ? "is-activo" : "") + '">Calendario</button>' +
      '<button type="button" role="tab" data-tab="lista" class="' + (EP.tab === "lista" ? "is-activo" : "") + '">Pendientes</button></div>';

    if (EP.tab === "lista") {
      const total = pedidos.reduce((s, p) => s + saldo(p), 0);
      const grupos = {};
      pedidos.forEach((p) => { (grupos[p.fecha_entrega] = grupos[p.fecha_entrega] || []).push(p); });
      main.innerHTML = head +
        '<div class="tl-metricas"><div class="tl-metrica tl-metrica--oscura"><span>Pedidos abiertos</span><strong>' + pedidos.length + "</strong></div>" +
        '<div class="tl-metrica"><span>Saldo por cobrar</span><strong class="' + (total ? "tl-neg" : "") + '">' + plata(total) + "</strong></div></div>" +
        (pedidos.length
          ? Object.keys(grupos).map((f) =>
            '<h3 class="tl-cap" style="font-size:0.85rem;margin:16px 0 8px;color:' + (f < hIso ? "var(--rojo)" : "var(--suave)") + '">' + esc(fechaLarga(f)) + (f < hIso ? " · atrasado" : f === hIso ? " · hoy" : "") + "</h3>" +
            '<ul class="tl-lista">' + grupos[f].map((p) => itemPedido(p)).join("") + "</ul>").join("")
          : '<div class="tl-vacio">No hay pedidos pendientes. 🎉</div>');
    } else {
      const porDia = {};
      pedidos.forEach((p) => { (porDia[p.fecha_entrega] = porDia[p.fecha_entrega] || []).push(p); });
      const primero = new Date(EP.y, EP.m, 1);
      const offset = (primero.getDay() + 6) % 7;
      const dias = new Date(EP.y, EP.m + 1, 0).getDate();
      let celdas = "";
      ["L", "M", "M", "J", "V", "S", "D"].forEach((d) => { celdas += '<div class="tl-cal-dow">' + d + "</div>"; });
      for (let i = 0; i < offset; i++) celdas += '<div class="tl-dia is-fuera"></div>';
      for (let d = 1; d <= dias; d++) {
        const f = iso(new Date(EP.y, EP.m, d));
        const lista = (porDia[f] || []).filter((p) => p.estado !== "cancelado");
        const cls = ["tl-dia", f === hIso ? "is-hoy" : "", f === EP.sel ? "is-sel" : ""].join(" ");
        celdas += '<button type="button" class="' + cls + '" data-dia="' + f + '" aria-label="' + esc(fechaLarga(f)) + (lista.length ? ", " + lista.length + " pedido(s)" : "") + '">' +
          "<b>" + d + "</b>" +
          (lista.length ? '<span class="tl-dia-n">' + lista.length + "</span>" : "") +
          '<span class="tl-dia-chips">' + lista.slice(0, 3).map((p) => "<span>" + esc((hora(p.hora_entrega) ? hora(p.hora_entrega) + " " : "") + p.cliente) + "</span>").join("") +
          (lista.length > 3 ? "<span>+" + (lista.length - 3) + " más</span>" : "") + "</span></button>";
      }
      const resto = (7 - ((offset + dias) % 7)) % 7;
      for (let i = 0; i < resto; i++) celdas += '<div class="tl-dia is-fuera"></div>';
      const delDia = (porDia[EP.sel] || []);
      const mesTotal = pedidos.filter((p) => p.estado !== "cancelado").reduce((s, p) => s + (p.total || 0), 0);
      main.innerHTML = head +
        '<div class="tl-dos"><section class="tl-card">' +
        '<div class="tl-cal-head"><button type="button" class="tl-icono-btn" data-acc="mes-ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
        "<h2>" + esc(mesNombre(EP.y, EP.m)) + "</h2>" +
        '<button type="button" class="tl-icono-btn" data-acc="mes-sig" aria-label="Mes siguiente">' + IC.der + "</button></div>" +
        '<div class="tl-cal">' + celdas + "</div>" +
        '<p style="margin:12px 0 0;font-size:0.84rem;color:var(--suave);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span>' + pedidos.filter((p) => p.estado !== "cancelado").length + " pedidos este mes · " + plata(mesTotal) + "</span>" +
        '<button type="button" class="tl-link" data-acc="hoy">Ir a hoy</button></p>' +
        "</section>" +
        '<section class="tl-card"><h2 class="tl-cap">' + esc(fechaLarga(EP.sel)) + "</h2>" +
        (delDia.length ? '<ul class="tl-lista">' + delDia.map((p) => itemPedido(p)).join("") + "</ul>" : '<div class="tl-vacio">Sin pedidos este día.</div>') +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:12px" data-acc="nuevo-dia">' + IC.mas + "Agregar pedido este día</button>" +
        "</section></div>";
    }

    const recargar = (fecha) => {
      if (fecha && EP.tab === "cal") { const d = desdeIso(fecha); EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = fecha; }
      navegar();
    };
    main.onclick = (e) => {
      const t = e.target.closest("[data-tab]");
      if (t) { EP.tab = t.dataset.tab; return navegar(); }
      const dia = e.target.closest("[data-dia]");
      if (dia) {
        EP.sel = dia.dataset.dia;
        main.querySelectorAll(".tl-dia.is-sel").forEach((x) => x.classList.remove("is-sel"));
        // repinta solo la lista del día sin volver a pedir datos
        return vistaPedidosRepintarDia(main, pedidos, dia);
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "mes-ant" || a === "mes-sig") {
        const d = new Date(EP.y, EP.m + (a === "mes-sig" ? 1 : -1), 1);
        EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = iso(d);
        return navegar();
      }
      if (a === "hoy") { const d = new Date(); EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = iso(d); return navegar(); }
      if (a === "nuevo") return formPedido(null, EP.tab === "cal" ? EP.sel : hIso, recargar);
      if (a === "nuevo-dia") return formPedido(null, EP.sel, recargar);
      if (a === "ver-pedido") {
        const p = pedidos.find((x) => String(x.id) === b.dataset.id);
        if (p) verPedido(p, () => recargar());
      }
    };
  }

  function vistaPedidosRepintarDia(main, pedidos, celda) {
    celda.classList.add("is-sel");
    const lista = pedidos.filter((p) => p.fecha_entrega === EP.sel);
    const card = main.querySelectorAll(".tl-dos > .tl-card")[1];
    card.innerHTML = '<h2 class="tl-cap">' + esc(fechaLarga(EP.sel)) + "</h2>" +
      (lista.length ? '<ul class="tl-lista">' + lista.map((p) => itemPedido(p)).join("") + "</ul>" : '<div class="tl-vacio">Sin pedidos este día.</div>') +
      '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:12px" data-acc="nuevo-dia">' + IC.mas + "Agregar pedido este día</button>";
    if (!window.matchMedia("(min-width: 900px)").matches) card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ------------------------------------------------------------------
     COBRO: insumos, recetas y cálculo del precio
     ------------------------------------------------------------------ */
  const UNIDADES = { kg: "kg", g: "g", l: "litro", ml: "ml", unidad: "unidad" };
  const FACTOR = { kg: 1000, g: 1, l: 1000, ml: 1, unidad: 1 };
  const FAMILIA = { kg: "masa", g: "masa", l: "vol", ml: "vol", unidad: "u" };
  const UNIDADES_DE = { masa: ["g", "kg"], vol: ["ml", "l"], u: ["unidad"] };
  const BASE = { masa: "g", vol: "ml", u: "unidad" };

  // Precio de 1 unidad base (1 g, 1 ml o 1 unidad) de un insumo.
  const costoBase = (ins) => (ins.precio_compra || 0) / ((ins.cantidad_compra || 1) * FACTOR[ins.unidad]);

  function costoLinea(l, insumos) {
    const ins = insumos[l.insumo_id];
    if (!ins || !num(l.cantidad)) return { costo: 0, ok: !!ins };
    if (FAMILIA[ins.unidad] !== FAMILIA[l.unidad]) return { costo: 0, ok: false };
    return { costo: costoBase(ins) * num(l.cantidad) * FACTOR[l.unidad], ok: true };
  }

  function calcular(r, lineas, insumos) {
    const aj = S.ajustes;
    const costoInsumos = lineas.reduce((s, l) => s + costoLinea(l, insumos).costo, 0);
    const manoObra = num(r.horas_trabajo) * (aj.valor_hora || 0);
    const extra = num(r.costo_extra);
    const directo = costoInsumos + manoObra + extra;
    const fijos = directo * num(aj.gastos_fijos_pct) / 100;
    const costoTotal = directo + fijos;
    const margen = r.margen_pct === "" || r.margen_pct == null ? num(aj.margen_pct) : num(r.margen_pct);
    const bruto = costoTotal * (1 + margen / 100);
    const red = Math.max(0, Math.round(num(aj.redondeo)));
    const sugerido = red > 0 ? Math.ceil(bruto / red) * red : Math.round(bruto);
    const rinde = Math.max(1, Math.round(num(r.rinde) || 1));
    const venta = num(r.precio_venta);
    return {
      costoInsumos, manoObra, extra, fijos, costoTotal, margen, sugerido, rinde,
      porcion: sugerido / rinde, costoPorcion: costoTotal / rinde, ganancia: sugerido - costoTotal,
      venta, margenReal: venta && costoTotal ? ((venta - costoTotal) / costoTotal) * 100 : null,
    };
  }

  function htmlDesglose(c) {
    const aj = S.ajustes;
    let comp = "";
    if (c.venta) {
      const dif = c.venta - c.sugerido;
      comp = '<div class="' + (c.venta >= c.costoTotal ? (dif >= 0 ? "tl-ok" : "tl-aviso") : "tl-error") + '" style="margin-top:12px">' +
        "Precio actual " + plata(c.venta) + ": " +
        (c.venta < c.costoTotal ? "<strong>no cubre el costo</strong> (pierdes " + plata(c.costoTotal - c.venta) + ")."
          : "ganancia de " + plata(c.venta - c.costoTotal) + " (" + dec(c.margenReal) + "% sobre el costo)" + (dif < 0 ? ", " + plata(-dif) + " bajo el sugerido." : ".")) +
        "</div>";
    }
    return '<h2>Cálculo</h2><dl class="tl-desglose">' +
      "<div><dt>Insumos</dt><dd>" + plata(c.costoInsumos) + "</dd></div>" +
      "<div><dt>Mano de obra <small>(" + plata(aj.valor_hora) + "/h)</small></dt><dd>" + plata(c.manoObra) + "</dd></div>" +
      "<div><dt>Extras (caja, base…)</dt><dd>" + plata(c.extra) + "</dd></div>" +
      "<div><dt>Gastos fijos <small>(" + dec(aj.gastos_fijos_pct) + "%)</small></dt><dd>" + plata(c.fijos) + "</dd></div>" +
      '<div><dt><strong style="color:var(--texto)">Costo total</strong></dt><dd>' + plata(c.costoTotal) + "</dd></div>" +
      "<div><dt>Ganancia <small>(" + dec(c.margen) + "%)</small></dt><dd class=\"tl-pos\">" + plata(c.ganancia) + "</dd></div>" +
      "</dl>" +
      '<div class="tl-precio-final"><span>Precio sugerido</span><strong>' + plata(c.sugerido) + "</strong>" +
      "<small>" + (c.rinde > 1 ? c.rinde + " porciones · " + plata(c.porcion) + " c/u · costo " + plata(c.costoPorcion) + " c/u" : "Redondeado a múltiplos de " + plata(aj.redondeo)) + "</small></div>" +
      comp;
  }

  const EC = { tab: "recetas", buscar: "" };

  async function vistaCobro(main, vigente) {
    const [insumosL, recetas, ri] = await Promise.all([
      api.listar("insumos", { orden: ["nombre"] }),
      api.listar("recetas", { orden: ["nombre"] }),
      api.listar("receta_insumos"),
    ]);
    if (!vigente()) return;
    const insumos = {};
    insumosL.forEach((i) => { insumos[i.id] = i; });
    const lineasDe = (id) => ri.filter((l) => l.receta_id === id);

    function pintar() {
      const q = EC.buscar.toLowerCase();
      let cuerpo;
      if (EC.tab === "recetas") {
        const lista = recetas.filter((r) => !q || r.nombre.toLowerCase().includes(q));
        cuerpo = !insumosL.length
          ? '<div class="tl-vacio">Primero agrega tus <strong>insumos</strong> (harina, huevos, mantequilla…) con lo que pagaste por ellos. Después arma aquí las recetas y el sistema calcula el precio.</div>'
          : lista.length
            ? '<ul class="tl-lista">' + lista.map((r) => {
              const c = calcular(r, lineasDe(r.id), insumos);
              const alerta = c.venta && c.venta < c.costoTotal;
              return '<li><button type="button" class="tl-item" data-acc="receta" data-id="' + r.id + '">' +
                '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(r.nombre) + "</span>" +
                '<span class="tl-item-sub">Costo ' + plata(c.costoTotal) + (c.rinde > 1 ? " · rinde " + c.rinde : "") + (c.venta ? " · vendes a " + plata(c.venta) : "") + "</span></span>" +
                '<span class="tl-item-der"><strong>' + plata(c.sugerido) + "</strong>" +
                '<small class="tl-item-sub ' + (alerta ? "tl-neg" : "") + '">' + (alerta ? "Bajo el costo" : c.rinde > 1 ? plata(c.porcion) + " c/u" : "sugerido") + "</small></span></button></li>";
            }).join("") + "</ul>"
            : '<div class="tl-vacio">' + (q ? "Ninguna receta coincide." : "Aún no hay recetas. Crea la primera con el botón «Nueva receta».") + "</div>";
      } else {
        const lista = insumosL.filter((i) => !q || i.nombre.toLowerCase().includes(q));
        cuerpo = lista.length
          ? '<ul class="tl-lista">' + lista.map((i) => {
            const fam = FAMILIA[i.unidad];
            const ref = fam === "u" ? plata(costoBase(i)) + " c/u" : fam === "masa" ? plata(costoBase(i) * 1000) + "/kg" : plata(costoBase(i) * 1000) + "/litro";
            return '<li><button type="button" class="tl-item" data-acc="insumo" data-id="' + i.id + '">' +
              '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(i.nombre) + "</span>" +
              '<span class="tl-item-sub">' + dec(i.cantidad_compra) + " " + esc(UNIDADES[i.unidad]) + " a " + plata(i.precio_compra) + "</span></span>" +
              '<span class="tl-item-der"><strong>' + ref + "</strong></span></button></li>";
          }).join("") + "</ul>"
          : '<div class="tl-vacio">' + (q ? "Ningún insumo coincide." : "Agrega tu primer insumo: nombre, cuánto compraste y cuánto pagaste.") + "</div>";
      }
      main.innerHTML =
        '<div class="tl-head"><div><h1>Cálculo de cobro</h1><p>Cuánto cobrar según lo que cuestan tus insumos.</p></div>' +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + (EC.tab === "recetas" ? "Nueva receta" : "Nuevo insumo") + "</button></div>" +
        '<div class="tl-tabs" role="tablist"><button type="button" role="tab" data-tab="recetas" class="' + (EC.tab === "recetas" ? "is-activo" : "") + '">Recetas (' + recetas.length + ")</button>" +
        '<button type="button" role="tab" data-tab="insumos" class="' + (EC.tab === "insumos" ? "is-activo" : "") + '">Insumos (' + insumosL.length + ")</button></div>" +
        '<div class="tl-form" style="margin-bottom:12px"><input type="search" id="cb-buscar" placeholder="Buscar…" value="' + esc(EC.buscar) + '" aria-label="Buscar"></div>' +
        '<div id="cb-lista">' + cuerpo + "</div>" +
        '<p style="font-size:0.8rem;color:var(--suave);margin-top:16px">Valor hora ' + plata(S.ajustes.valor_hora) + " · gastos fijos " + dec(S.ajustes.gastos_fijos_pct) + "% · ganancia " + dec(S.ajustes.margen_pct) + "% · redondeo " + plata(S.ajustes.redondeo) + ' — <a href="#/ajustes">' + (esAdmin() ? "cambiar" : "ver ajustes") + "</a></p>";
      const buscar = document.getElementById("cb-buscar");
      buscar.oninput = () => {
        EC.buscar = buscar.value;
        const pos = buscar.selectionStart;
        pintar();
        const b2 = document.getElementById("cb-buscar");
        b2.focus(); try { b2.setSelectionRange(pos, pos); } catch (e) { /* type=search */ }
      };
    }
    pintar();

    main.onclick = (e) => {
      const t = e.target.closest("[data-tab]");
      if (t) { EC.tab = t.dataset.tab; EC.buscar = ""; return pintar(); }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "nuevo") return EC.tab === "recetas" ? editorReceta(null, insumosL, insumos, [], navegar) : formInsumo(null, navegar);
      if (a === "insumo") return formInsumo(insumos[b.dataset.id], navegar);
      if (a === "receta") {
        const r = recetas.find((x) => String(x.id) === b.dataset.id);
        if (r) editorReceta(r, insumosL, insumos, lineasDe(r.id), navegar);
      }
    };
  }

  function formInsumo(ins, alGuardar) {
    const v = ins || { unidad: "kg", cantidad_compra: 1 };
    const m = abrirModal({
      titulo: ins ? "Editar insumo" : "Nuevo insumo",
      html:
        '<form class="tl-form" novalidate>' +
        '<label class="tl-campo"><span>Nombre *</span><input name="nombre" placeholder="Ej: Harina sin polvos" value="' + esc(v.nombre) + '" required></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Cantidad comprada *</span><input name="cantidad_compra" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v.cantidad_compra) + '"></label>' +
        '<label class="tl-campo"><span>Unidad</span><select name="unidad">' + Object.keys(UNIDADES).map((u) => '<option value="' + u + '"' + (u === v.unidad ? " selected" : "") + ">" + UNIDADES[u] + "</option>").join("") + "</select></label></div>" +
        '<label class="tl-campo"><span>Precio pagado por esa cantidad ($) *</span><input name="precio_compra" type="number" inputmode="numeric" min="0" step="1" value="' + (v.precio_compra != null ? v.precio_compra : "") + '"></label>' +
        '<div class="tl-aviso" id="ins-ref">—</div>' +
        '<label class="tl-campo"><span>Notas</span><input name="notas" placeholder="Marca, proveedor…" value="' + esc(v.notas) + '"></label>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (ins ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
    });
    const f = m.el.querySelector("form");
    const ref = m.el.querySelector("#ins-ref");
    const actualizarRef = () => {
      const i = { cantidad_compra: num(f.cantidad_compra.value), precio_compra: num(f.precio_compra.value), unidad: f.unidad.value };
      if (!i.cantidad_compra || !f.precio_compra.value) { ref.textContent = "Escribe la cantidad y el precio para ver el costo por unidad."; return; }
      const fam = FAMILIA[i.unidad];
      ref.innerHTML = fam === "u" ? "Cada unidad cuesta <strong>" + plata(costoBase(i)) + "</strong>."
        : "Equivale a <strong>" + plata(costoBase(i) * 1000) + "</strong> por " + (fam === "masa" ? "kilo" : "litro") + " (" + plata(costoBase(i) * 100) + " cada 100 " + BASE[fam] + ").";
    };
    f.addEventListener("input", actualizarRef); actualizarRef();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = { nombre: d.nombre, unidad: d.unidad, cantidad_compra: num(d.cantidad_compra), precio_compra: Math.round(num(d.precio_compra)), notas: d.notas, actualizado: new Date().toISOString() };
      if (!fila.nombre || fila.cantidad_compra <= 0 || d.precio_compra === "" || fila.precio_compra < 0) { err.textContent = "Completa nombre, cantidad (mayor que 0) y precio."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => (ins ? api.actualizar("insumos", ins.id, fila) : api.crear("insumos", fila)));
        toast(ins ? "Insumo actualizado" : "Insumo agregado");
        m.cerrar(); alGuardar();
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
    m.el.addEventListener("click", async (e) => {
      if (!e.target.closest("[data-acc=borrar]")) return;
      if (!(await confirmar("Eliminar insumo", "Se borrará «" + ins.nombre + "». Si alguna receta lo usa, primero quítalo de esa receta."))) return;
      try { await api.borrar("insumos", ins.id); toast("Insumo eliminado"); m.cerrar(); alGuardar(); }
      catch (ex) { toast(errMsg(ex), true); }
    });
  }

  function editorReceta(receta, insumosL, insumos, lineasIniciales, alGuardar) {
    if (!insumosL.length) { toast("Primero agrega al menos un insumo", true); EC.tab = "insumos"; return navegar(); }
    const v = receta || { rinde: 1, horas_trabajo: 0, costo_extra: 0 };
    const lineas = lineasIniciales.map((l) => ({ insumo_id: String(l.insumo_id), cantidad: l.cantidad, unidad: l.unidad }));
    if (!lineas.length) lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
    const opcionesInsumo = (sel) => '<option value="">Elegir insumo…</option>' +
      insumosL.map((i) => '<option value="' + i.id + '"' + (String(i.id) === String(sel) ? " selected" : "") + ">" + esc(i.nombre) + "</option>").join("");
    const m = abrirModal({
      titulo: receta ? receta.nombre : "Nueva receta",
      ancha: true,
      html:
        '<form class="tl-form" novalidate><div class="tl-dos"><div class="tl-editor">' +
        '<label class="tl-campo"><span>Nombre del producto *</span><input name="nombre" placeholder="Ej: Torta tres leches 20 personas" value="' + esc(v.nombre) + '" required></label>' +
        '<div class="tl-fila tl-fila--3"><label class="tl-campo"><span>Rinde (porciones)</span><input name="rinde" type="number" inputmode="numeric" min="1" step="1" value="' + esc(v.rinde) + '"></label>' +
        '<label class="tl-campo"><span>Horas de trabajo</span><input name="horas_trabajo" type="number" inputmode="decimal" min="0" step="0.25" value="' + esc(v.horas_trabajo) + '"></label>' +
        '<label class="tl-campo"><span>Extras ($)</span><input name="costo_extra" type="number" inputmode="numeric" min="0" step="1" value="' + esc(v.costo_extra) + '"></label></div>' +
        '<div class="tl-campo"><span>Ingredientes y materiales</span><div class="tl-lineas" id="rc-lineas"></div>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="add" style="justify-self:start">' + IC.mas + "Agregar insumo</button></div>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Ganancia % (opcional)</span><input name="margen_pct" type="number" inputmode="decimal" min="0" step="1" placeholder="' + esc(dec(S.ajustes.margen_pct)) + ' (general)" value="' + (v.margen_pct != null ? esc(v.margen_pct) : "") + '"></label>' +
        '<label class="tl-campo"><span>Precio actual de venta ($)</span><input name="precio_venta" type="number" inputmode="numeric" min="0" step="1" placeholder="Para comparar" value="' + (v.precio_venta != null ? esc(v.precio_venta) : "") + '"></label></div>' +
        '<label class="tl-campo"><span>Notas</span><textarea name="notas" placeholder="Pasos, tamaño del molde…">' + esc(v.notas) + "</textarea></label>" +
        '</div><div><div class="tl-card" id="rc-calc" style="position:sticky;top:0"></div></div></div>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (receta ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar receta</button></div>' +
        '<div class="tl-rc-mini" id="rc-mini" aria-live="polite"></div></form>',
    });
    const f = m.el.querySelector("form");
    const $lin = m.el.querySelector("#rc-lineas");
    const $calc = m.el.querySelector("#rc-calc");

    function pintarLineas() {
      $lin.innerHTML = lineas.map((l, i) => {
        const ins = insumos[l.insumo_id];
        const fam = ins ? FAMILIA[ins.unidad] : null;
        const unidades = fam ? UNIDADES_DE[fam] : Object.keys(UNIDADES);
        const c = costoLinea(l, insumos);
        return '<div class="tl-linea" data-i="' + i + '">' +
          '<select data-k="insumo_id" aria-label="Insumo">' + opcionesInsumo(l.insumo_id) + "</select>" +
          '<input data-k="cantidad" type="number" inputmode="decimal" min="0" step="any" placeholder="Cant." aria-label="Cantidad" value="' + esc(l.cantidad) + '">' +
          '<select data-k="unidad" aria-label="Unidad">' + unidades.map((u) => '<option value="' + u + '"' + (u === l.unidad ? " selected" : "") + ">" + u + "</option>").join("") + "</select>" +
          '<button type="button" class="tl-icono-btn" data-acc="quitar" aria-label="Quitar">' + IC.cerrar + "</button>" +
          '<span class="tl-linea-costo">' + (ins && num(l.cantidad) ? (c.ok ? plata(c.costo) : "Unidad no compatible") : "&nbsp;") + "</span></div>";
      }).join("");
    }
    function datos() { return leerForm(f); }
    const $mini = m.el.querySelector("#rc-mini");
    function recalcular() {
      const c = calcular(datos(), lineas, insumos);
      $calc.innerHTML = htmlDesglose(c);
      $mini.innerHTML = "<span>Costo " + plata(c.costoTotal) + (c.rinde > 1 ? "<br>" + plata(c.porcion) + " por porción" : "") + "</span><span style=\"text-align:right\">Precio sugerido<br><strong>" + plata(c.sugerido) + "</strong></span>";
      $lin.querySelectorAll(".tl-linea").forEach((el) => {
        const l = lineas[+el.dataset.i];
        const ins = insumos[l.insumo_id];
        const c = costoLinea(l, insumos);
        el.querySelector(".tl-linea-costo").innerHTML = ins && num(l.cantidad) ? (c.ok ? plata(c.costo) : "Unidad no compatible") : "&nbsp;";
      });
    }
    pintarLineas(); recalcular();

    f.addEventListener("input", (e) => {
      const fila = e.target.closest(".tl-linea");
      if (fila) {
        const l = lineas[+fila.dataset.i];
        const k = e.target.dataset.k;
        l[k] = e.target.value;
        if (k === "insumo_id") {
          const ins = insumos[l.insumo_id];
          if (ins && FAMILIA[ins.unidad] !== FAMILIA[l.unidad]) l.unidad = BASE[FAMILIA[ins.unidad]];
          pintarLineas();
        }
      }
      recalcular();
    });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "add") {
        lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
        pintarLineas(); recalcular();
        const sels = $lin.querySelectorAll("select[data-k=insumo_id]");
        sels[sels.length - 1].focus();
      }
      if (b.dataset.acc === "quitar") {
        lineas.splice(+b.closest(".tl-linea").dataset.i, 1);
        if (!lineas.length) lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
        pintarLineas(); recalcular();
      }
      if (b.dataset.acc === "borrar") {
        if (!(await confirmar("Eliminar receta", "Se borrará «" + receta.nombre + "» y su cálculo. Los insumos no se borran."))) return;
        try { await api.borrar("recetas", receta.id); toast("Receta eliminada"); m.cerrar(); alGuardar(); }
        catch (ex) { toast(errMsg(ex), true); }
      }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = datos();
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const validas = lineas.filter((l) => l.insumo_id && num(l.cantidad) > 0);
      const malas = validas.filter((l) => !costoLinea(l, insumos).ok);
      if (!d.nombre) { err.textContent = "Escribe el nombre del producto."; err.hidden = false; return; }
      if (malas.length) { err.textContent = "Hay insumos con una unidad que no corresponde (por ejemplo, gramos para algo que se compra por litro)."; err.hidden = false; return; }
      const fila = {
        nombre: d.nombre,
        rinde: Math.max(1, Math.round(num(d.rinde) || 1)),
        horas_trabajo: Math.max(0, num(d.horas_trabajo)),
        costo_extra: Math.max(0, Math.round(num(d.costo_extra))),
        margen_pct: d.margen_pct === "" ? null : Math.max(0, num(d.margen_pct)),
        precio_venta: d.precio_venta === "" ? null : Math.max(0, Math.round(num(d.precio_venta))),
        notas: d.notas,
        actualizado: new Date().toISOString(),
      };
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          const guardada = receta ? await api.actualizar("recetas", receta.id, fila) : await api.crear("recetas", fila);
          const id = receta ? receta.id : guardada.id;
          if (receta) await api.borrarDonde("receta_insumos", "receta_id", id);
          await api.crearVarios("receta_insumos", validas.map((l) => ({ receta_id: id, insumo_id: Number(l.insumo_id), cantidad: num(l.cantidad), unidad: l.unidad })));
        });
        toast(receta ? "Receta actualizada" : "Receta guardada");
        m.cerrar(); alGuardar();
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  /* ------------------------------------------------------------------
     GASTOS
     ------------------------------------------------------------------ */
  const CATEGORIAS = ["Insumos", "Envases y cajas", "Gas, luz y agua", "Arriendo", "Transporte y delivery", "Publicidad", "Equipamiento", "Sueldos y ayudantes", "Impuestos y trámites", "Otros"];
  const EG = { y: new Date().getFullYear(), m: new Date().getMonth() };

  async function vistaGastos(main, vigente) {
    const gastos = await api.listar("gastos", { filtros: [["fecha", "gte", primerDia(EG.y, EG.m)], ["fecha", "lte", ultimoDia(EG.y, EG.m)]], orden: ["-fecha", "-creado"] });
    if (!vigente()) return;
    const total = gastos.reduce((s, g) => s + (g.monto || 0), 0);
    const porCat = {};
    gastos.forEach((g) => { porCat[g.categoria] = (porCat[g.categoria] || 0) + (g.monto || 0); });
    const cats = Object.keys(porCat).sort((a, b) => porCat[b] - porCat[a]);
    const max = cats.length ? porCat[cats[0]] : 0;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Gastos</h1><p>Lo que sale de la caja, mes a mes.</p></div>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo gasto</button></div>" +
      '<div class="tl-card" style="margin-bottom:14px"><div class="tl-cal-head" style="margin:0">' +
      '<button type="button" class="tl-icono-btn" data-acc="ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
      '<div style="text-align:center"><h2>' + esc(mesNombre(EG.y, EG.m)) + '</h2><strong class="tl-num" style="font-size:1.5rem">' + plata(total) + "</strong></div>" +
      '<button type="button" class="tl-icono-btn" data-acc="sig" aria-label="Mes siguiente">' + IC.der + "</button></div></div>" +
      '<div class="tl-dos"><section class="tl-card"><h2>Movimientos <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + gastos.length + ")</span></h2>" +
      (gastos.length ? '<ul class="tl-lista">' + gastos.map((g) => {
        const d = desdeIso(g.fecha);
        return '<li><button type="button" class="tl-item" data-acc="ver" data-id="' + g.id + '">' +
          '<span class="tl-fecha-chip"><b>' + d.getDate() + "</b><small>" + esc(d.toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" +
          '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(g.descripcion || g.categoria) + '</span><span class="tl-item-sub">' + esc(g.categoria) + "</span></span>" +
          '<span class="tl-item-der"><strong>' + plata(g.monto) + "</strong></span></button></li>";
      }).join("") + "</ul>" : '<div class="tl-vacio">No hay gastos registrados este mes.</div>') +
      "</section>" +
      '<section class="tl-card"><h2>Por categoría</h2>' +
      (cats.length ? '<div class="tl-barras">' + cats.map((c) =>
        '<div class="tl-barra-fila"><div><span>' + esc(c) + '</span><strong class="tl-num">' + plata(porCat[c]) + "</strong></div>" +
        '<i><b style="width:' + Math.max(3, (porCat[c] / max) * 100).toFixed(1) + '%"></b></i></div>').join("") + "</div>"
        : '<div class="tl-vacio">Sin datos.</div>') +
      "</section></div>";
    main.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "ant" || a === "sig") {
        const d = new Date(EG.y, EG.m + (a === "sig" ? 1 : -1), 1);
        EG.y = d.getFullYear(); EG.m = d.getMonth();
        return navegar();
      }
      const recargar = (fecha) => { if (fecha) { const d = desdeIso(fecha); EG.y = d.getFullYear(); EG.m = d.getMonth(); } navegar(); };
      if (a === "nuevo") return formGasto(null, recargar);
      if (a === "ver") { const g = gastos.find((x) => String(x.id) === b.dataset.id); if (g) formGasto(g, recargar); }
    };
  }

  function formGasto(g, alGuardar) {
    const hoyM = new Date();
    const porDefecto = EG.y === hoyM.getFullYear() && EG.m === hoyM.getMonth() ? hoyIso() : primerDia(EG.y, EG.m);
    const v = g || { fecha: porDefecto, categoria: "Insumos" };
    const cats = CATEGORIAS.indexOf(v.categoria) === -1 ? CATEGORIAS.concat([v.categoria]) : CATEGORIAS;
    const m = abrirModal({
      titulo: g ? "Editar gasto" : "Nuevo gasto",
      html:
        '<form class="tl-form" novalidate>' +
        '<label class="tl-campo"><span>Monto ($) *</span><input name="monto" type="number" inputmode="numeric" min="0" step="1" value="' + (v.monto != null ? v.monto : "") + '" required></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Fecha</span><input name="fecha" type="date" value="' + esc(v.fecha) + '"></label>' +
        '<label class="tl-campo"><span>Categoría</span><select name="categoria">' + cats.map((c) => '<option' + (c === v.categoria ? " selected" : "") + ">" + esc(c) + "</option>").join("") + "</select></label></div>" +
        '<label class="tl-campo"><span>Descripción</span><input name="descripcion" placeholder="Ej: Harina y azúcar en el mayorista" value="' + esc(v.descripcion) + '"></label>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (g ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
    });
    const f = m.el.querySelector("form");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = { monto: Math.round(num(d.monto)), fecha: d.fecha || hoyIso(), categoria: d.categoria, descripcion: d.descripcion };
      if (d.monto === "" || fila.monto <= 0) { err.textContent = "Escribe un monto mayor que 0."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => (g ? api.actualizar("gastos", g.id, fila) : api.crear("gastos", fila)));
        toast(g ? "Gasto actualizado" : "Gasto registrado");
        m.cerrar(); alGuardar(fila.fecha);
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
    m.el.addEventListener("click", async (e) => {
      if (!e.target.closest("[data-acc=borrar]")) return;
      if (!(await confirmar("Eliminar gasto", "Se borrará este gasto de " + plata(g.monto) + "."))) return;
      try { await api.borrar("gastos", g.id); toast("Gasto eliminado"); m.cerrar(); alGuardar(); }
      catch (ex) { toast(errMsg(ex), true); }
    });
  }

  /* ------------------------------------------------------------------
     MI PERFIL
     ------------------------------------------------------------------ */
  async function vistaPerfil(main) {
    const p = S.perfil;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Mi perfil</h1><p>' + esc(S.user.email) + ' · <span class="tl-estado tl-estado--' + (esAdmin() ? "listo" : "preparacion") + '">' + (esAdmin() ? "Administrador" : "Pastelero") + "</span></p></div></div>" +
      '<ul class="tl-lista tl-nav-solo-movil-bloque" style="margin-bottom:14px">' +
      '<li><a class="tl-item" href="#/ajustes" style="text-decoration:none;color:inherit">' + IC.ajustes.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Ajustes del cálculo</span><span class="tl-item-sub">Valor hora, gastos fijos, ganancia</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" +
      (esAdmin() ? '<li><a class="tl-item" href="#/usuarios" style="text-decoration:none;color:inherit">' + IC.usuarios.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Usuarios</span><span class="tl-item-sub">Quién puede entrar a Administración</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" : "") +
      "</ul>" +
      '<div class="tl-dos"><div>' +
      '<section class="tl-card"><h2>Datos</h2><form class="tl-form" id="f-perfil" novalidate>' +
      '<label class="tl-campo"><span>Nombre</span><input name="nombre" autocomplete="name" value="' + esc(p.nombre) + '"></label>' +
      '<label class="tl-campo"><span>Teléfono</span><input name="telefono" type="tel" inputmode="tel" autocomplete="tel" value="' + esc(p.telefono) + '"></label>' +
      '<button type="submit" class="tl-btn tl-btn--pri">Guardar datos</button></form></section>' +
      '<section class="tl-card"><h2>Cambiar contraseña</h2><form class="tl-form" id="f-pclave" novalidate>' +
      '<input type="email" name="u" autocomplete="username" value="' + esc(S.user.email) + '" hidden>' +
      '<label class="tl-campo"><span>Nueva contraseña</span><input name="c1" type="password" autocomplete="new-password" minlength="8"></label>' +
      '<label class="tl-campo"><span>Repítela</span><input name="c2" type="password" autocomplete="new-password" minlength="8"></label>' +
      '<div class="tl-error" hidden></div>' +
      '<button type="submit" class="tl-btn tl-btn--sec">Cambiar contraseña</button></form></section>' +
      "</div><div>" +
      '<section class="tl-card"><h2>Sesión</h2><p style="margin:0 0 12px;color:var(--suave);font-size:0.9rem">Si usas un computador compartido, cierra sesión al terminar.</p>' +
      '<button type="button" class="tl-btn tl-btn--peligro tl-btn--full" data-acc="salir">' + IC.salir + "Cerrar sesión</button></section>" +
      "</div></div>";
    const fp = document.getElementById("f-perfil");
    fp.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(fp);
      try {
        const nuevo = await conBoton(fp.querySelector("[type=submit]"), () => api.actualizar("perfiles", p.id, { nombre: d.nombre, telefono: d.telefono }));
        S.perfil = Object.assign({}, S.perfil, nuevo || { nombre: d.nombre, telefono: d.telefono });
        const span = document.querySelector(".tl-top-user span");
        if (span) span.textContent = S.perfil.nombre || S.user.email;
        toast("Datos guardados");
      } catch (ex) { toast(errMsg(ex), true); }
    });
    const fc = document.getElementById("f-pclave");
    fc.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(fc);
      const err = fc.querySelector(".tl-error");
      err.hidden = true;
      if (d.c1.length < 8) { err.textContent = "Usa al menos 8 caracteres."; err.hidden = false; return; }
      if (d.c1 !== d.c2) { err.textContent = "Las contraseñas no coinciden."; err.hidden = false; return; }
      try { await conBoton(fc.querySelector("[type=submit]"), () => api.cambiarClave(d.c1)); fc.reset(); toast("Contraseña cambiada"); }
      catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
    main.onclick = async (e) => {
      if (e.target.closest("[data-acc=salir]") && (await confirmar("Cerrar sesión", "¿Quieres cerrar sesión en este dispositivo?", "Cerrar sesión"))) salir();
    };
  }

  /* ------------------------------------------------------------------
     USUARIOS (solo admin)
     ------------------------------------------------------------------ */
  async function vistaUsuarios(main, vigente) {
    const perfiles = await api.listar("perfiles", { orden: ["-activo", "nombre"] });
    if (!vigente()) return;
    const fila = (p) => {
      const yo = p.id === S.user.id;
      return '<li class="tl-item" style="flex-wrap:wrap" data-id="' + esc(p.id) + '">' +
        '<span class="tl-item-cuerpo" style="min-width:180px"><span class="tl-item-titulo">' + esc(p.nombre || "(sin nombre)") + (yo ? ' <small style="color:var(--suave)">(tú)</small>' : "") + "</span>" +
        '<span class="tl-item-sub">' + esc(p.email) + (p.telefono ? " · " + esc(p.telefono) : "") + "</span></span>" +
        '<span style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">' +
        '<span class="tl-form"><select data-k="rol" aria-label="Rol" style="min-height:40px;padding:6px 34px 6px 10px"' + (yo ? " disabled" : "") + ">" +
        '<option value="pastelero"' + (p.rol === "pastelero" ? " selected" : "") + ">Pastelero</option>" +
        '<option value="admin"' + (p.rol === "admin" ? " selected" : "") + ">Administrador</option></select></span>" +
        '<label class="tl-switch"><input type="checkbox" data-k="activo"' + (p.activo ? " checked" : "") + (yo ? " disabled" : "") + "> Acceso</label>" +
        "</span></li>";
    };
    const pend = perfiles.filter((p) => !p.activo).length;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Usuarios</h1><p>Quién puede entrar a Administración y con qué permisos.</p></div></div>' +
      (pend ? '<div class="tl-error" style="margin-bottom:14px">' + pend + " usuario(s) esperando que les actives el acceso.</div>" : "") +
      '<div class="tl-dos"><section class="tl-card"><h2>Equipo</h2><ul class="tl-lista">' + perfiles.map(fila).join("") + "</ul></section>" +
      '<section class="tl-card"><h2>Agregar a alguien</h2><ol style="margin:0;padding-left:18px;font-size:0.9rem;display:grid;gap:8px">' +
      "<li>Entra a <strong>supabase.com</strong> → tu proyecto → <strong>Authentication → Users</strong>.</li>" +
      "<li>Pulsa <strong>Add user → Send invitation</strong> y escribe su correo (le llegará un enlace para crear su contraseña). También puedes usar <strong>Create new user</strong> con una contraseña y marcando <em>Auto Confirm User</em>.</li>" +
      "<li>Vuelve aquí y recarga: aparecerá en la lista <strong>sin acceso</strong>.</li>" +
      "<li>Elige su rol y activa <strong>Acceso</strong>.</li></ol>" +
      '<div class="tl-aviso" style="margin-top:14px"><strong>Pastelero:</strong> pedidos, gastos, insumos, recetas y cálculo de cobro.<br><strong>Administrador:</strong> todo lo anterior, más usuarios y ajustes del cálculo.</div>' +
      '<div class="tl-aviso" style="margin-top:8px">Para quitarle el acceso a alguien, desmarca <strong>Acceso</strong>. Para borrarlo del todo, elimínalo en Supabase → Authentication → Users.</div>' +
      "</section></div>";
    main.onchange = async (e) => {
      const k = e.target.dataset.k;
      const li = e.target.closest("[data-id]");
      if (!k || !li) return;
      const valor = k === "activo" ? e.target.checked : e.target.value;
      e.target.disabled = true;
      try {
        await api.actualizar("perfiles", li.dataset.id, { [k]: valor });
        toast(k === "activo" ? (valor ? "Acceso activado" : "Acceso desactivado") : "Rol actualizado");
      } catch (ex) {
        toast(errMsg(ex), true);
        if (k === "activo") e.target.checked = !valor;
      } finally { e.target.disabled = false; }
    };
  }

  /* ------------------------------------------------------------------
     AJUSTES DEL CÁLCULO
     ------------------------------------------------------------------ */
  async function vistaAjustes(main) {
    const a = S.ajustes;
    const ro = !esAdmin();
    const campo = (nombre, etiqueta, ayuda, step) =>
      '<label class="tl-campo"><span>' + etiqueta + '</span><input name="' + nombre + '" type="number" inputmode="decimal" min="0" step="' + step + '" value="' + esc(a[nombre]) + '"' + (ro ? " disabled" : "") + "><small>" + ayuda + "</small></label>";
    main.innerHTML =
      '<div class="tl-head"><div><h1>Ajustes del cálculo</h1><p>Valores generales que usa el cálculo de cobro.</p></div></div>' +
      '<div class="tl-dos"><section class="tl-card">' +
      (ro ? '<div class="tl-aviso" style="margin-bottom:14px">Solo el administrador puede cambiar estos valores.</div>' : "") +
      '<form class="tl-form" id="f-aj" novalidate>' +
      campo("valor_hora", "Valor de tu hora de trabajo ($)", "Cuánto quieres ganar por cada hora que dedicas a un producto.", "100") +
      campo("gastos_fijos_pct", "Gastos fijos (%)", "Porcentaje que se suma al costo para cubrir gas, luz, agua, arriendo, desgaste de equipos…", "0.5") +
      campo("margen_pct", "Ganancia general (%)", "Se aplica sobre el costo total. Cada receta puede tener su propio porcentaje.", "1") +
      campo("redondeo", "Redondear el precio a múltiplos de ($)", "Ej: 500 → un precio de $17.230 se sugiere como $17.500. Usa 0 para no redondear.", "10") +
      (ro ? "" : '<button type="submit" class="tl-btn tl-btn--pri">Guardar ajustes</button>') +
      "</form></section>" +
      '<section class="tl-card"><h2>Cómo se calcula</h2><ol style="margin:0;padding-left:18px;font-size:0.9rem;display:grid;gap:8px">' +
      "<li><strong>Insumos:</strong> lo que cuesta la cantidad usada de cada ingrediente, según el precio al que lo compraste.</li>" +
      "<li><strong>+ Mano de obra:</strong> horas de trabajo × valor hora.</li>" +
      "<li><strong>+ Extras:</strong> caja, base, toppers, velas…</li>" +
      "<li><strong>+ Gastos fijos:</strong> el porcentaje de arriba sobre todo lo anterior. Así se obtiene el <strong>costo total</strong>.</li>" +
      "<li><strong>+ Ganancia:</strong> el porcentaje sobre el costo total, y se redondea hacia arriba.</li></ol>" +
      '<div class="tl-aviso" style="margin-top:14px">Si emites boletas con IVA, recuerda que el precio sugerido no incluye impuestos.</div></section></div>';
    if (ro) return;
    const f = document.getElementById("f-aj");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const fila = {
        valor_hora: Math.max(0, Math.round(num(d.valor_hora))),
        gastos_fijos_pct: Math.max(0, num(d.gastos_fijos_pct)),
        margen_pct: Math.max(0, num(d.margen_pct)),
        redondeo: Math.max(0, Math.round(num(d.redondeo))),
        actualizado: new Date().toISOString(),
      };
      try {
        const nuevo = await conBoton(f.querySelector("[type=submit]"), () => api.actualizar("ajustes", 1, fila));
        S.ajustes = Object.assign({}, S.ajustes, nuevo || fila);
        toast("Ajustes guardados");
      } catch (ex) { toast(errMsg(ex), true); }
    });
  }

  /* ------------------------------------------------------------------
     Arranque
     ------------------------------------------------------------------ */
  async function iniciar() {
    const configurado = CFG.supabaseUrl && /^https:\/\//.test(CFG.supabaseUrl) && CFG.supabaseKey && !/PEGA_AQUI/.test(CFG.supabaseKey);
    if (window.GC_ADMIN_API) api = window.GC_ADMIN_API;
    else if (!configurado || !window.supabase) return pantallaConfig();
    else api = crearApiSupabase();

    api.onAuth((evento) => {
      if (evento === "PASSWORD_RECOVERY") { modoClave = true; pantallaNuevaClave(); }
      if (evento === "SIGNED_OUT" && S.user) { S.user = S.perfil = null; pantallaLogin(); }
    });

    let user = null;
    try { user = await api.sesion(); } catch (e) { user = null; }
    if (modoClave && user) return pantallaNuevaClave();
    if (modoClave && !user) {
      modoClave = false;
      history.replaceState(null, "", location.pathname);
      return pantallaLogin();
    }
    if (!user) return pantallaLogin();
    entrarApp(user);
  }

  iniciar();
})();
