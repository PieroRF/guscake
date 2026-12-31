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
  // Áreas que el administrador puede permitir a cada usuario (la base de datos
  // también las hace cumplir al modificar). permisos null = todas.
  const AREAS = [
    ["pedidos", "Pedidos y calendario", "Inicio: anotar y editar pedidos, bloquear días y la ruta del día."],
    ["costos", "Costos", "Insumos, recetas y cálculo de cobro."],
    ["gastos", "Gastos", "Anotar y editar los gastos del negocio."],
    ["reportes", "Reportes", "Ver el reporte del mes, el ranking de productos y los clientes."],
    ["productos", "Productos y ofertas", "Página web: productos de la vitrina, categorías, cupones y ofertas."],
    ["web", "Contenido de la página", "Página web: avisos, Arma tu torta, Banquetería, galería, preguntas frecuentes, quiz y ajustes."],
  ];
  // Nivel de un área: "editar" (ver y modificar), "ver" (solo mirar) o "" (sin acceso).
  // En permisos se guarda «costos» para modificar y «costos:ver» para solo mirar.
  const nivelDe = (p, k) => (!p ? "" : p.rol === "admin" || !Array.isArray(p.permisos) ? "editar"
    : p.permisos.indexOf(k) > -1 ? "editar" : p.permisos.indexOf(k + ":ver") > -1 ? "ver" : "");
  const permisosDe = (p) => AREAS.map((a) => a[0]).filter((k) => nivelDe(p, k));
  const tienePermiso = (k) => !!nivelDe(S.perfil, k);
  const puedeEditar = (k) => nivelDe(S.perfil, k) === "editar";
  const iconoRol = (r) => '<span class="tl-rol-ico" aria-hidden="true">' + (r === "admin" ? IC.corona : IC.gorro) + "</span>";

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
  const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Entrada de cada pantalla: las tarjetas aparecen en cascada y las cifras cuentan hasta su valor.
  function animarEntrada(raiz) {
    raiz.classList.remove("tl-entra"); void raiz.offsetWidth; raiz.classList.add("tl-entra");
    if (sinMovimiento()) return;
    raiz.querySelectorAll(".tl-metricas, .tl-lista, .tl-podio, .tl-rk, .tl-proximas, .tl-dos").forEach((g) => {
      Array.from(g.children).slice(0, 14).forEach((el, k) => { el.style.setProperty("--i", k); el.classList.add("tl-escalon"); });
    });
    raiz.querySelectorAll(".tl-metrica strong").forEach(contarHasta);
  }
  function contarHasta(el) {
    const t = el.children.length === 1 && el.firstElementChild.tagName === "SPAN" ? el.firstElementChild : el.children.length ? null : el;
    if (!t) return;
    const txt = t.textContent.trim();
    const m = txt.match(/^(-?)\$?(\d[\d.]*)$/);
    if (!m) return;
    const dinero = txt.indexOf("$") !== -1;
    const fin = (m[1] ? -1 : 1) * Number(m[2].replace(/\./g, ""));
    if (!isFinite(fin) || Math.abs(fin) < 3) return;
    const t0 = performance.now(), dur = 700;
    const paso = (ahora) => {
      const k = Math.min(1, (ahora - t0) / dur), v = Math.round(fin * (1 - Math.pow(1 - k, 3)));
      t.textContent = dinero ? plata(v) : String(v);
      if (k < 1 && t.isConnected) requestAnimationFrame(paso); else t.textContent = txt;
    };
    requestAnimationFrame(paso);
  }
  const ESQUELETO = '<div class="tl-esqueleto" role="status" aria-label="Cargando"><div class="tl-esq tl-esq--tit"></div><div class="tl-esq tl-esq--sub"></div>' +
    '<div class="tl-esq-grid"><div class="tl-esq tl-esq--card"></div><div class="tl-esq tl-esq--card"></div><div class="tl-esq tl-esq--card"></div><div class="tl-esq tl-esq--card"></div></div>' +
    '<div class="tl-esq tl-esq--bloque"></div><div class="tl-esq tl-esq--bloque tl-esq--corto"></div></div>';

  function toast(texto, error) {
    $toast.textContent = texto;
    $toast.classList.remove("is-visible"); void $toast.offsetWidth;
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
    boleta: svg('<path d="M5 2.5h14v19l-3.5-2.3-3.5 2.3-3.5-2.3L5 21.5z"/><path d="M9 8h6M9 12.5h6"/>'),
    cobro: svg('<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18.5h2M12 18.5h4M16 15v0"/>'),
    gastos: svg('<path d="M3 7h18v12H3z"/><path d="M3 7l3-3h12l3 3"/><circle cx="12" cy="13" r="2.5"/>'),
    perfil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    usuarios: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>'),
    ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
    inventario: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    camara: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    campana: svg('<path d="M6 9.5a6 6 0 0112 0c0 5.5 2.2 7 2.2 7H3.8S6 15 6 9.5z"/><path d="M10 20a2.2 2.2 0 004 0"/>'),
    // Íconos de rol: corona = administrador, gorro de chef = usuario
    corona: svg('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/><path d="M5 19h14"/>'),
    gorro: svg('<path d="M7 14.5V20h10v-5.5"/><path d="M7 14.5a4 4 0 01-1.2-7.8A4.5 4.5 0 0112 4a4.5 4.5 0 016.2 2.7A4 4 0 0117 14.5z"/><path d="M7 17h10"/>'),
    control: svg('<rect x="3" y="3" width="7.5" height="9" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1.8"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.8"/><rect x="3" y="15" width="7.5" height="6" rx="1.8"/>'),
    web: svg('<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M2.5 8.5h19"/><circle cx="5.5" cy="6.3" r=".4"/><circle cx="7.6" cy="6.3" r=".4"/><path d="M7 13h6M7 16h10"/>'),
    ok: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    arriba: svg('<path d="M6 15l6-6 6 6"/>'),
    abajo: svg('<path d="M6 9l6 6 6-6"/>'),
    salir: svg('<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>'),
    mas: svg('<path d="M12 5v14M5 12h14"/>'),
    izq: svg('<path d="M15 6l-6 6 6 6"/>'),
    der: svg('<path d="M9 6l6 6-6 6"/>'),
    cerrar: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    basura: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    whatsapp: svg('<path d="M4 20l1.3-3.9A8 8 0 1112 20a8 8 0 01-4-1.1L4 20z"/><path d="M9 9.5c.3 1.8 1.8 3.8 3.9 4.6.6.2 1.3-.2 1.6-.7l.3-.5-1.6-1-.7.6c-.8-.3-1.6-1.1-1.9-1.9l.6-.7-1-1.6-.5.3c-.5.3-.8.9-.7 1.4z"/>'),
    copiar: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),
    reportes: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    enlace: svg('<path d="M10 14a4.5 4.5 0 006.4 0l3.2-3.2a4.5 4.5 0 00-6.4-6.4L11.800 5.800"/><path d="M14 10a4.5 4.5 0 00-6.4 0l-3.200 3.200a4.500 4.500 0 006.400 6.400l1.400-1.400"/>'),
    lapiz: svg('<path d="M4 20l1-4.500L16.500 4a2.100 2.100 0 013 0l.500.500a2.100 2.100 0 010 3L8.500 19z"/><path d="M14.500 6l3.500 3.500"/>'),
    // Estados del pedido: reloj, visto bueno y camión
    reloj: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>'),
    listo: svg('<circle cx="12" cy="12" r="8.500"/><path d="M8 12.300l2.800 2.800L16 9.500"/>'),
    entregado: svg('<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.500" r="1.800"/><circle cx="17.500" cy="17.500" r="1.800"/>'),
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
      // Funciones de la base de datos (deshacer, visitas, ingresos…).
      async rpc(fn, args) { return ok(await sb.rpc(fn, args || {})); },
      // Datos del token de esta sesión (incluye cuándo se inició sesión).
      async token() {
        const r = ok(await sb.auth.getSession());
        const t = r.session && r.session.access_token;
        if (!t) return null;
        try { return JSON.parse(decodeURIComponent(escape(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); } catch (e) { return null; }
      },
      async listar(tabla, o) {
        o = o || {};
        let q = sb.from(tabla).select("*");
        (o.filtros || []).forEach((f) => { q = q[f[1]](f[0], f[2]); });
        (o.orden || []).forEach((c) => { q = q.order(c.replace(/^-/, ""), { ascending: c[0] !== "-" }); });
        if (o.limite) q = q.limit(o.limite);
        return ok(await q);
      },
      async crear(tabla, fila) { return ok(await sb.from(tabla).insert(fila).select().single()); },
      async crearVarios(tabla, filas) { if (!filas.length) return []; return ok(await sb.from(tabla).insert(filas).select()); },
      async actualizar(tabla, id, cambios) { return ok(await sb.from(tabla).update(cambios).eq("id", id).select().single()); },
      async borrar(tabla, id) { ok(await sb.from(tabla).delete().eq("id", id)); },
      async borrarDonde(tabla, col, val) { ok(await sb.from(tabla).delete().eq(col, val)); },
      // Función segura en Supabase (Edge Function) para invitar, crear o eliminar usuarios.
      async funcion(nombre, cuerpo) {
        const r = await sb.functions.invoke(nombre, { body: cuerpo });
        if (r.error) {
          let msg = r.error.message;
          try { const j = await r.error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* sin cuerpo */ }
          if (/Failed to send a request|Function not found|404/i.test(msg)) msg = "FUNCION_NO_INSTALADA";
          throw { message: msg };
        }
        if (r.data && r.data.error) throw { message: r.data.error };
        return r.data;
      },
      // Fotos del inventario (almacenamiento público «productos»).
      async subirFoto(blob, nombre) {
        ok(await sb.storage.from("productos").upload(nombre, blob, { contentType: blob.type || "image/jpeg", upsert: false, cacheControl: "31536000" }));
        return sb.storage.from("productos").getPublicUrl(nombre).data.publicUrl;
      },
      async borrarFoto(url) {
        const m = String(url || "").match(/\/storage\/v1\/object\/public\/productos\/(.+)$/);
        if (m) await sb.storage.from("productos").remove([decodeURIComponent(m[1])]);
      },
      // Contenido de la página (avisos, arma tu torta, banquetería). null = aún no existe.
      async leerContenido(clave) {
        const r = ok(await sb.from("contenido").select("filas").eq("clave", clave).maybeSingle());
        return r ? r.filas || [] : null;
      },
      async guardarContenido(clave, filas) {
        ok(await sb.from("contenido").upsert({ clave, filas, actualizado: new Date().toISOString() }));
      },
      geocodificar: geocodificarOSM,
      // Deja constancia de un cambio hecho en el panel (lo ve el administrador).
      async anotar(nombre, texto) { ok(await sb.from("actividad").insert({ nombre, texto })); },
      escucharActividad(alNuevo) {
        const ch = sb.channel("actividad-equipo")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "actividad" }, (m) => alNuevo(m.new))
          .subscribe();
        return { salir: () => sb.removeChannel(ch) };
      },
      // Cualquier cambio (agregar, editar, borrar) en estas tablas, hecho por cualquier persona.
      escucharCambios(tablas, alCambiar, alConectar) {
        let ch = sb.channel("cambios-panel");
        tablas.forEach((t) => { ch = ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => alCambiar(t)); });
        ch.subscribe((st) => { if (alConectar && st === "SUBSCRIBED") alConectar(); });
        return { salir: () => sb.removeChannel(ch) };
      },
      // Los últimos pedidos, solo con lo necesario para saber si algo cambió (ver «pulso»).
      async pulsoPedidos() {
        return ok(await sb.from("pedidos").select("id,cliente,producto,total,abono,pago,pago_id,estado,origen,web_revisado,entrega,fecha_entrega,creado,creado_por")
          .order("creado", { ascending: false }).limit(30));
      },
      // Pedidos nuevos (de la página web o anotados por otra persona), al instante.
      escucharPedidos(alNuevo) {
        const ch = sb.channel("pedidos-nuevos")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "pedidos" }, (m) => alNuevo(m.new))
          .subscribe();
        return { salir: () => sb.removeChannel(ch) };
      },
      // Presencia en tiempo real: quién tiene abierto el panel en este momento.
      async presencia(clave, estado, alCambiar) {
        try { await sb.realtime.setAuth(); } catch (e) { /* versión sin setAuth */ }
        const ch = sb.channel("presencia", { config: { private: true, presence: { key: clave } } });
        ch.on("presence", { event: "sync" }, () => alCambiar(ch.presenceState()));
        ch.subscribe((st) => { if (st === "SUBSCRIBED") ch.track(estado); });
        return { actualizar: (e) => ch.track(e), salir: () => sb.removeChannel(ch) };
      },
    };
  }

  /* ------------------------------------------------------------------
     Direcciones y mapa (OpenStreetMap: gratis y sin clave)
     ------------------------------------------------------------------ */
  // Busca una dirección y devuelve sus coordenadas. Se prioriza la zona de
  // San Pedro de la Paz / Concepción. Nominatim pide máximo 1 búsqueda por segundo.
  let ultimaBusqueda = 0;
  async function geocodificarOSM(texto) {
    const espera = 1100 - (Date.now() - ultimaBusqueda);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimaBusqueda = Date.now();
    const u = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cl&accept-language=es" +
      "&viewbox=-73.35,-36.65,-72.85,-37.05&q=" + encodeURIComponent(texto);
    const r = await fetch(u, { referrerPolicy: "strict-origin-when-cross-origin", headers: { Accept: "application/json" } });
    if (!r.ok) throw { message: "El buscador de direcciones no respondió. Marca el lugar tocando el mapa." };
    const j = await r.json();
    return j && j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon), nombre: j[0].display_name } : null;
  }

  const CENTRO_MAPA = [-36.8436, -73.1083]; // San Pedro de la Paz
  // Crea un mapa con un pin. editable: el pin se arrastra o se marca tocando el mapa.
  function crearMapa(el, lat, lng, editable, alMover) {
    if (!window.L) { el.innerHTML = '<div class="tl-aviso">No se pudo cargar el mapa.</div>'; return null; }
    const hay = lat != null && lng != null;
    const map = window.L.map(el, { scrollWheelZoom: !!editable, attributionControl: true }).setView(hay ? [lat, lng] : CENTRO_MAPA, hay ? 17 : 13);
    window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "© OpenStreetMap", referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(map);
    const icono = window.L.divIcon({ className: "tl-pin", html: "<span></span>", iconSize: [30, 40], iconAnchor: [15, 38] });
    let pin = null;
    const poner = (ll) => {
      if (pin) { pin.setLatLng(ll); return; }
      pin = window.L.marker(ll, { icon: icono, draggable: !!editable, keyboard: false }).addTo(map);
      if (editable) pin.on("dragend", () => alMover(pin.getLatLng()));
    };
    if (hay) poner([lat, lng]);
    if (editable) map.on("click", (e) => { poner(e.latlng); alMover(e.latlng); });
    setTimeout(() => map.invalidateSize(), 300);
    return {
      mover(la, ln) { poner([la, ln]); map.setView([la, ln], 17); },
      refrescar() { map.invalidateSize(); },
    };
  }
  const DESP = window.GC_DESPACHO;   // tarifas por comuna (../despacho.js)
  const enlaceGoogleMaps = (p) => p.lat != null
    ? "https://www.google.com/maps/search/?api=1&query=" + p.lat + "," + p.lng
    : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(DESP.base(p.direccion));
  const enlaceWaze = (p) => p.lat != null
    ? "https://waze.com/ul?ll=" + p.lat + "," + p.lng + "&navigate=yes"
    : "https://waze.com/ul?q=" + encodeURIComponent(DESP.base(p.direccion)) + "&navigate=yes";

  /* ------------------------------------------------------------------
     Ventanas
     ------------------------------------------------------------------ */
  function abrirModal(o) {
    const fondo = document.createElement("div");
    fondo.className = "tl-modal-fondo";
    fondo.innerHTML =
      '<div class="tl-modal' + (o.ancha ? " tl-modal--ancha" : "") + (o.clase ? " " + o.clase : "") + '" role="dialog" aria-modal="true" aria-label="' + esc(o.titulo) + '">' +
      '<div class="tl-modal-head"><h2>' + esc(o.titulo) + '</h2><button type="button" class="tl-icono-btn" data-cerrar aria-label="Cerrar">' + IC.cerrar + "</button></div>" +
      o.html + "</div>";
    const previo = document.activeElement;
    let cerrado = false;
    const cerrar = () => {
      if (cerrado) return;
      cerrado = true;
      document.removeEventListener("keydown", tecla);
      const fin = () => {
        fondo.remove();
        if (!$modalRoot.children.length) document.body.style.overflow = "";
        if (previo && previo.focus && previo.isConnected) previo.focus();
        if (!$modalRoot.children.length && refrescoPendiente) setTimeout(refrescar, 150);
        if (o.alCerrar) o.alCerrar();
      };
      if (sinMovimiento()) return fin();
      fondo.classList.add("is-cerrando");
      setTimeout(fin, 170);
    };
    const tecla = (e) => { if (e.key === "Escape" && fondo === $modalRoot.lastElementChild) cerrar(); };
    fondo.addEventListener("click", (e) => {
      // «fija»: solo se cierra con un botón, no al tocar fuera.
      if ((e.target === fondo && !o.fija) || e.target.closest("[data-cerrar]")) cerrar();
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
          try { localStorage.removeItem("gc_ingreso_" + user.id); } catch (e2) { /* sin almacenamiento */ }
          entrarApp(user);
        } catch (ex) {
          err.textContent = errMsg(ex); err.hidden = false;
          // Intento fallido (correo o contraseña incorrectos): queda en el registro de ingresos.
          if (/invalid|credentials|incorrect|contraseña/i.test(String((ex && ex.message) || "")) || (ex && ex.status === 400)) registrarIngreso(false, "Correo o contraseña incorrectos", d.email);
        }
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

  /* ---- Horario de acceso, sesiones cerradas a distancia y registro de ingresos ---- */
  const DIAS_SEM = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  function ahoraChile() {
    const partes = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const g = (t) => (partes.find((x) => x.type === t) || {}).value || "";
    return { dia: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(g("weekday")) + 1, hm: g("hour") + ":" + g("minute") };
  }
  function enHorario(h) {
    if (!h || typeof h !== "object") return true;
    const a = ahoraChile();
    if (Array.isArray(h.dias) && h.dias.map(Number).indexOf(a.dia) === -1) return false;
    return a.hm >= (h.desde || "00:00") && a.hm <= (h.hasta || "23:59");
  }
  const fueraDeHorario = () => !!S.perfil && S.perfil.rol !== "admin" && !enHorario(S.perfil.horario);
  function textoHorario(h) {
    if (!h || typeof h !== "object") return "Sin límite de horario";
    const d = (h.dias || []).map(Number).filter((x) => x >= 1 && x <= 7).sort();
    const seguidos = d.length > 2 && d.every((x, i) => !i || x === d[i - 1] + 1);
    const dias = d.length === 7 ? "Todos los días" : seguidos ? DIAS_SEM[d[0]] + " a " + DIAS_SEM[d[d.length - 1]] : d.map((x) => DIAS_SEM[x]).join(", ");
    return dias + " · " + (h.desde || "00:00") + " a " + (h.hasta || "23:59");
  }
  function pantallaHorario() {
    shellPintado = false;
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      "<h1>Fuera de tu horario</h1>" +
      '<p class="tl-sub">Tu acceso al panel está habilitado solo en este horario (hora de Chile):</p>' +
      '<p class="tl-horario-pant">🕘 ' + esc(textoHorario(S.perfil && S.perfil.horario)) + "</p>" +
      '<p class="tl-sub">Si necesitas entrar ahora, pídeselo al administrador.</p>' +
      '<button class="tl-btn tl-btn--pri tl-btn--full" id="hr-otra">Volver a intentar</button>' +
      '<div class="tl-login-pie"><button type="button" class="tl-link" id="hr-salir">Cerrar sesión</button></div></div></div>';
    document.getElementById("hr-otra").onclick = () => entrarApp(S.user);
    document.getElementById("hr-salir").onclick = salir;
  }
  async function inicioSesionMs() {
    try {
      const t = api.token ? await api.token() : null;
      const ts = t && Array.isArray(t.amr) && t.amr[0] && Number(t.amr[0].timestamp);
      return ts ? ts * 1000 : null;
    } catch (e) { return null; }
  }
  // ¿El administrador cerró las sesiones de este usuario después de que entró en este dispositivo?
  async function sesionCortada() {
    const corte = S.perfil && S.perfil.cerrar_antes ? new Date(S.perfil.cerrar_antes).getTime() : 0;
    if (!corte) return false;
    const ini = await inicioSesionMs();
    if (ini == null || ini > corte) return false;
    salirPresencia();
    try { await api.salir(); } catch (e) { /* sin conexión */ }
    S.user = S.perfil = null;
    pantallaLogin("El administrador cerró tu sesión en este dispositivo. Vuelve a ingresar.");
    return true;
  }
  function dispositivoTxt() {
    const u = navigator.userAgent || "";
    const so = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Macintosh|Mac OS/.test(u) ? "Mac" : /Linux/.test(u) ? "Linux" : "Otro";
    const nav = /Edg\//.test(u) ? "Edge" : /OPR\//.test(u) ? "Opera" : /Firefox|FxiOS/.test(u) ? "Firefox" : /CriOS|Chrome/.test(u) ? "Chrome" : /Safari/.test(u) ? "Safari" : "Navegador";
    const app = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches ? " · app" : "";
    return so + " · " + nav + app;
  }
  function registrarIngreso(ok, motivo, email) {
    if (!api || !api.rpc) return;
    if (ok && S.user) {
      // Un ingreso por dispositivo cada 30 minutos (recargar la página no cuenta como otro).
      const k = "gc_ingreso_" + S.user.id;
      try {
        if (Date.now() - Number(localStorage.getItem(k) || 0) < 30 * 60000) return;
        localStorage.setItem(k, String(Date.now()));
      } catch (e) { /* sin almacenamiento */ }
    }
    api.rpc("registrar_ingreso", { p_email: email || (S.user && S.user.email) || "", p_ok: !!ok, p_motivo: motivo || "", p_dispositivo: dispositivoTxt() }).catch(() => {});
  }
  // Revisa cada 2 minutos (y al volver a la pestaña) si cambió el acceso, el horario o si cerraron la sesión.
  let vigiaTimer = null, vigiaFoco = false;
  async function revisarSesion() {
    if (!S.perfil || !S.user || !shellPintado) return;
    try {
      const p = (await api.listar("perfiles", { filtros: [["id", "eq", S.user.id]] }))[0];
      if (!S.perfil) return;
      if (!p || !p.activo) { toast("Tu acceso al panel fue desactivado.", true); return salir(); }
      S.perfil.horario = p.horario; S.perfil.cerrar_antes = p.cerrar_antes;
      if (await sesionCortada()) return;
      if (fueraDeHorario()) { salirPresencia(); pantallaHorario(); }
    } catch (e) { /* sin conexión: se revisa después */ }
  }
  function vigilarSesion() {
    clearInterval(vigiaTimer);
    vigiaTimer = setInterval(revisarSesion, 120000);
    if (!vigiaFoco) { vigiaFoco = true; document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarSesion(); }); }
  }

  function pantallaPendiente(email) {
    shellPintado = false;
    $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
      "<h1>Cuenta pendiente de activación</h1>" +
      '<p class="tl-sub">Ingresaste como <strong>' + esc(email) + "</strong>, pero tu acceso aún no está activado. Pide al administrador que te active desde <em>Usuarios</em> y vuelve a entrar.</p>" +
      '<button class="tl-btn tl-btn--sec tl-btn--full" id="pd-salir">Cerrar sesión</button></div></div>';
    document.getElementById("pd-salir").onclick = salir;
  }

  /* ---- Animaciones al entrar y al salir del panel ---- */
  let ingresoHecho = false;
  // Pantalla de bienvenida mientras se carga el perfil; se abre en círculo
  // dejando ver el panel, que entra por partes (barra, menú y contenido).
  function iniciarIngreso() {
    if (ingresoHecho || sinMovimiento()) return null;
    ingresoHecho = true;
    const t0 = Date.now();
    const ov = document.createElement("div");
    ov.className = "tl-ingreso";
    ov.setAttribute("role", "status");
    ov.innerHTML = '<div class="tl-ingreso-centro"><span class="tl-ingreso-logo"><img src="../img/logo-icon.png" alt=""></span>' +
      '<strong class="tl-ingreso-hola">Bienvenido</strong><small class="tl-ingreso-rol">Panel de administración</small><i class="tl-ingreso-barra" aria-hidden="true"></i></div>';
    document.body.appendChild(ov);
    let fuera = false;
    const quitar = () => { if (!fuera) { fuera = true; ov.remove(); } };
    return {
      saludo() {
        const h = ov.querySelector(".tl-ingreso-hola");
        h.textContent = saludoTop();
        ov.querySelector(".tl-ingreso-rol").textContent = esAdmin() ? "Perfil administrador" : "Perfil usuario";
        h.classList.add("is-nuevo");
      },
      quitar,
      terminar() {
        const espera = Math.max(0, 1350 - (Date.now() - t0));
        setTimeout(() => {
          const shell = $app.querySelector(".tl-shell");
          if (shell) shell.classList.add("tl-shell--entra");
          ov.classList.add("is-sale");
          setTimeout(quitar, 750);
          if (shell) setTimeout(() => shell.classList.remove("tl-shell--entra"), 1500);
        }, espera);
      },
    };
  }
  // Al cerrar sesión: el panel se encoge y una cortina se abre desde el botón con la despedida.
  function animarSalida() {
    if (!shellPintado || !S.perfil || sinMovimiento()) return Promise.resolve();
    const primer = String(S.perfil.nombre || "").trim().split(/\s+/)[0];
    const btn = document.getElementById("btn-salir");
    const r = btn ? btn.getBoundingClientRect() : { left: window.innerWidth, top: 0, width: 0, height: 0 };
    const ov = document.createElement("div");
    ov.className = "tl-salida";
    ov.setAttribute("role", "status");
    ov.style.setProperty("--x", Math.round(r.left + r.width / 2) + "px");
    ov.style.setProperty("--y", Math.round(r.top + r.height / 2) + "px");
    ov.innerHTML = '<div class="tl-ingreso-centro"><span class="tl-ingreso-logo"><img src="../img/logo-icon.png" alt=""></span>' +
      '<strong>¡Hasta pronto' + (primer ? ", " + esc(primer) : "") + '! <span class="tl-salida-mano" aria-hidden="true">👋</span></strong><small>Sesión cerrada de forma segura</small></div>';
    const shell = $app.querySelector(".tl-shell");
    if (shell) shell.classList.add("tl-shell--sale");
    document.body.appendChild(ov);
    return new Promise((ok) => setTimeout(ok, 1700));
  }

  let saliendo = false;
  async function salir() {
    if (saliendo) return;
    saliendo = true;
    salirPresencia();
    const despedida = animarSalida();
    try { await api.salir(); } catch (e) { /* sin conexión: igual se limpia */ }
    await despedida;
    ivaVisto = "";
    try { sessionStorage.removeItem(claveIva()); } catch (e) { /* sin almacenamiento */ }
    S.user = S.perfil = S.ajustes = null;
    // Al cerrar sesión se vuelve a la página principal de GusCake
    // (replace: el botón «atrás» no regresa al panel).
    location.replace("/");
  }

  /* ------------------------------------------------------------------
     Estructura principal y rutas
     ------------------------------------------------------------------ */
  // Secciones agrupadas: cada una tiene pestañas internas (#/web/avisos, #/control/usuarios…).
  const vistaHoja = (clave) => (main, vigente) => { EW.hoja = clave; return vistaWeb(main, vigente); };
  const GRUPOS = {
    web: {
      titulo: "Página web",
      texto: "Todo lo que se ve en guscake.cl. En «Secciones» enciendes o apagas cada parte, en el orden de la página.",
      tabs: [
        ["secciones", "Secciones", vistaSecciones, "web"],
        ["productos", "Catálogo", vistaInventario, "productos"],
        ["arma_torta", "Arma tu torta", vistaHoja("arma_torta"), "web"],
        ["cursos", "Cursos", vistaHoja("cursos"), "web"],
        ["banqueteria", "Banquetería", vistaHoja("banqueteria"), "web"],
        ["avisos", "Avisos", vistaHoja("avisos"), "web"],
        ["cupones", "Cupones y ofertas", vistaCupones, "productos"],
        ["galeria", "Galería", vistaHoja("galeria"), "web"],
        ["quiz", "Quiz", vistaQuiz, "web"],
        ["faq", "Preguntas frecuentes", vistaHoja("faq"), "web"],
        ["ajustes", "Ajustes", vistaAjustes, "web"],
      ],
      // Lo que se ve arriba: pocas pestañas, y dentro de cada una sus partes (en el orden de la página).
      // Las direcciones no cambian: «Cupones y ofertas» sigue siendo #/web/cupones.
      carpetas: [
        ["Secciones", ["secciones"]],
        ["Productos", ["productos", "arma_torta", "cursos", "banqueteria"]],
        ["Promociones", ["avisos", "cupones"]],
        ["Contenido", ["galeria", "quiz", "faq"]],
        ["Ajustes", ["ajustes"]],
      ],
    },
    costos: {
      titulo: "Costos y gastos",
      texto: "Cuánto cuesta producir cada producto (insumos y recetas) y lo que se gasta en el negocio mes a mes.",
      tabs: [
        ["costos", "Costos", vistaCobro, "costos"],
        ["gastos", "Gastos", vistaGastos, "gastos"],
      ],
    },
    reportes: {
      titulo: "Reportes",
      texto: "Cómo va el negocio: el resumen del mes, los productos que más se venden y tus clientes.",
      tabs: [
        ["mes", "Reporte del mes", vistaReporte, "reportes"],
        ["ranking", "Ranking de productos", vistaRanking, "reportes"],
        ["clientes", "Clientes", vistaClientes, "reportes"],
      ],
    },
    control: {
      titulo: "Panel de control",
      texto: "Solo para administradores: cómo va el negocio, la actividad del equipo, quién puede entrar, las visitas de la página y la seguridad.",
      admin: true,
      tabs: [
        ["resumen", "Resumen", vistaResumen],
        ["actividad", "Actividad", vistaControl],
        ["usuarios", "Usuarios", vistaUsuarios],
        ["visitas", "Visitas", vistaVisitas],
        ["seguridad", "Seguridad", vistaSeguridad],
      ],
    },
  };
  function vistaGrupo(clave) {
    return async (main, vigente) => {
      const g = GRUPOS[clave];
      // Días bloqueados se maneja ahora desde el calendario de Inicio.
      if (clave === "web" && subRuta() === "bloqueos") { location.replace(location.pathname + "#/inicio"); return; }
      // Solo las pestañas que este usuario tiene permitidas.
      const tabs = g.tabs.filter((x) => !x[3] || tienePermiso(x[3]));
      if (!tabs.length) { location.replace(location.pathname + "#/" + rutaInicial()); return; }
      const sub = tabs.find((x) => x[0] === subRuta()) || tabs[0];
      // Cada carpeta con las partes que este usuario puede ver; sin carpetas, cada pestaña va sola.
      const carpetas = (g.carpetas || tabs.map((x) => [x[1], [x[0]]]))
        .map((c) => [c[0], c[1].map((k) => tabs.find((x) => x[0] === k)).filter(Boolean)]).filter((c) => c[1].length);
      const carpeta = carpetas.find((c) => c[1].indexOf(sub) > -1);
      const marca = (si) => (si ? ' class="is-activo" aria-current="page"' : "");
      main.innerHTML =
        '<div class="tl-grupo-cab' + (g.admin ? " tl-grupo-cab--admin" : "") + '">' +
        '<div class="tl-grupo-tit"><h1>' + (g.admin ? iconoRol("admin") : "") + esc(g.titulo) + "</h1><p>" + esc(g.texto) + "</p></div>" +
        '<nav class="tl-subtabs" aria-label="' + esc(g.titulo) + '">' + carpetas.map((c) =>
          '<a href="#/' + clave + "/" + c[1][0][0] + '" data-partes="' + c[1].map((x) => x[0]).join(" ") + '"' + marca(c === carpeta) + ">" + esc(c[0]) + "</a>").join("") + "</nav>" +
        (carpeta[1].length > 1 ? '<nav class="tl-partes" aria-label="' + esc(carpeta[0]) + '">' + carpeta[1].map((x) =>
          '<a href="#/' + clave + "/" + x[0] + '" data-parte="' + x[0] + '"' + marca(x === sub) + ">" + esc(x[1]) + "</a>").join("") + "</nav>" : "") +
        "</div>" +
        '<div class="tl-sub">' + ESQUELETO.replace('<div class="tl-esq tl-esq--tit"></div><div class="tl-esq tl-esq--sub"></div>', "") + "</div>";
      // En pantallas angostas la pestaña abierta puede quedar fuera de la vista: se centra.
      const centrar = () => main.querySelectorAll(".tl-subtabs, .tl-partes").forEach((barra) => {
        const abierta = barra.querySelector(".is-activo");
        if (abierta) barra.scrollLeft = abierta.offsetLeft - barra.offsetLeft - (barra.clientWidth - abierta.offsetWidth) / 2;
      });
      centrar();
      document.title = sub[1] + " · " + g.titulo + " · Administración GusCake";
      if (clave === "web") leerSecciones().then(() => { if (vigente()) { marcarSubtabs(); centrar(); } });
      await sub[2](main.querySelector(".tl-sub"), vigente);
    };
  }
  // Las pestañas de secciones apagadas en la página llevan una marca «apagada».
  function marcarSubtabs() {
    if (rutaActual() !== "web") return;
    const clave = (tab) => (tab === "productos" ? "catalogo" : tab);
    const apagada = (tab) => !!SECCION_INFO[clave(tab)] && SEC_WEB[clave(tab)] === false;
    document.querySelectorAll(".tl-partes a[data-parte]").forEach((a) => {
      a.classList.toggle("is-off", apagada(a.dataset.parte));
      a.title = apagada(a.dataset.parte) ? "Sección apagada en guscake.cl" : "";
    });
    // La pestaña de arriba lleva un punto rojo si alguna de sus partes está apagada.
    document.querySelectorAll(".tl-subtabs a[data-partes]").forEach((a) => {
      const off = a.dataset.partes.split(" ").filter(apagada).map((t) => SECCION_INFO[clave(t)].nombre);
      a.classList.toggle("tiene-off", off.length > 0);
      a.title = off.length ? "Apagado en guscake.cl: " + off.join(", ") : "";
    });
  }
  // Direcciones antiguas que ahora viven dentro de un grupo.
  const ALIAS = { pedidos: "inicio", inventario: "web/productos", usuarios: "control/usuarios", cobro: "costos/costos", gastos: "costos/gastos", ajustes: "web/ajustes" };

  const RUTAS = {
    inicio: { titulo: "Inicio", icono: "inicio", vista: vistaInicio, permiso: ["pedidos"] },
    costos: { titulo: "Costos y gastos", corto: "Costos", icono: "cobro", vista: vistaGrupo("costos"), permiso: ["costos", "gastos"] },
    reportes: { titulo: "Reportes", icono: "reportes", vista: vistaGrupo("reportes"), permiso: ["reportes"] },
    web: { titulo: "Página web", icono: "web", vista: vistaGrupo("web"), permiso: ["productos", "web"] },
    ruta: { titulo: "Ruta del día", icono: "pedidos", vista: vistaRuta, oculta: true, permiso: ["pedidos"] },
    perfil: { titulo: "Mi perfil", icono: "perfil", vista: vistaPerfil },
    control: { titulo: "Panel de control", icono: "control", vista: vistaGrupo("control"), pc: true, admin: true },
  };

  const rutaPermitida = (k) => { const r = RUTAS[k]; return !!r && (!r.admin || esAdmin()) && (!r.permiso || r.permiso.some(tienePermiso)); };
  // Primera sección que este usuario puede usar (si no tiene ninguna, Mi perfil).
  const rutaInicial = () => ["inicio", "costos", "reportes", "web"].find(rutaPermitida) || "perfil";

  async function entrarApp(user) {
    S.user = user;
    $app.innerHTML = '<div class="tl-cargando"><span class="tl-spinner" aria-hidden="true"></span>Cargando…</div>';
    const ingreso = iniciarIngreso();
    try {
      const filas = await api.listar("perfiles", { filtros: [["id", "eq", user.id]] });
      S.perfil = filas[0] || null;
      if (!S.perfil || !S.perfil.activo) { if (ingreso) ingreso.quitar(); return pantallaPendiente(user.email); }
      // Sesión cerrada a distancia por el administrador, o fuera del horario de acceso.
      if (await sesionCortada()) { if (ingreso) ingreso.quitar(); return; }
      if (fueraDeHorario()) { if (ingreso) ingreso.quitar(); registrarIngreso(false, "Fuera de su horario de acceso"); return pantallaHorario(); }
      if (ingreso) ingreso.saludo();
      const aj = await api.listar("ajustes", { filtros: [["id", "eq", 1]] });
      S.ajustes = aj[0] || { valor_hora: 4000, gastos_fijos_pct: 10, margen_pct: 60, redondeo: 500 };
    } catch (e) {
      if (ingreso) ingreso.quitar();
      $app.innerHTML = '<div class="tl-login"><div class="tl-login-card">' + MARCA +
        '<h1>No se pudo cargar</h1><p class="tl-sub">' + esc(errMsg(e)) + "</p>" +
        '<button class="tl-btn tl-btn--pri tl-btn--full" id="rt">Reintentar</button>' +
        '<div class="tl-login-pie"><button type="button" class="tl-link" id="sl">Cerrar sesión</button></div></div></div>';
      document.getElementById("rt").onclick = () => entrarApp(user);
      document.getElementById("sl").onclick = salir;
      return;
    }
    pintarShell();
    if (!RUTAS[rutaActual()] && !ALIAS[rutaActual()]) history.replaceState(null, "", location.pathname + "#/inicio");
    navegar();
    if (ingreso) ingreso.terminar();
    // Registro del último acceso y aviso de presencia (no bloquean la pantalla).
    api.actualizar("perfiles", user.id, { ultimo_acceso: new Date().toISOString() }).catch(() => {});
    registrarIngreso(true);
    // Este dispositivo es del equipo: sus visitas a guscake.cl no se cuentan.
    try { localStorage.setItem("gc_equipo", "1"); } catch (e) { /* sin almacenamiento */ }
    vigilarSesion();
    entrarPresencia();
    vigilarPedidos();
    escucharEquipo();
    escucharCambios();
  }

  /* ------------------------------------------------------------------
     Presencia: quién está conectado ahora mismo
     ------------------------------------------------------------------ */
  let canal = null;
  const desdePresencia = new Date().toISOString();
  function estadoPresencia() {
    return {
      id: S.user.id,
      nombre: S.perfil.nombre || S.user.email,
      email: S.user.email,
      rol: S.perfil.rol,
      ruta: rutaActual(),
      dispositivo: window.matchMedia("(max-width: 899px)").matches ? "Celular" : "Computador",
      desde: desdePresencia,
    };
  }
  async function entrarPresencia() {
    if (canal || !api.presencia) return;
    try {
      const avisarDesde = Date.now() + 5000; // al entrar no se anuncia a quienes ya estaban
      canal = await api.presencia(S.user.id, estadoPresencia(), (estado) => {
        const antes = S.conectados || {};
        S.conectados = estado;
        if (esAdmin() && Date.now() > avisarDesde) {
          Object.keys(estado).forEach((k) => {
            if (antes[k] || k === S.user.id) return;
            const m = (estado[k] || [])[0] || {};
            nuevoEvento({ nombre: m.nombre || m.email || "Alguien", texto: "se ha conectado", tipo: "conexion", creado: new Date().toISOString() });
          });
        }
        document.dispatchEvent(new CustomEvent("gc:presencia"));
      });
    } catch (e) { canal = null; }
  }
  function salirPresencia() {
    if (canal) { try { canal.salir(); } catch (e) { /* ya cerrado */ } }
    canal = null; S.conectados = null;
    if (canalPedidos) { try { canalPedidos.salir(); } catch (e) { /* ya cerrado */ } }
    canalPedidos = null;
    if (canalActividad) { try { canalActividad.salir(); } catch (e) { /* ya cerrado */ } }
    canalActividad = null;
    S.eventos = [];
    clearTimeout(PV.timer); clearTimeout(PV.prisa);
    Object.assign(PV, { conocidos: null, firma: "", lista: [], actividad: [], ultimo: 0, falla: false });
    cerrarAvisos();
  }

  /* ------------------------------------------------------------------
     Actividad del equipo: cada cambio queda anotado y el administrador
     lo ve al instante en una ventana flotante (3 segundos).
     ------------------------------------------------------------------ */
  const HOJAS_NOMBRE = { avisos: "Avisos", arma_torta: "Arma tu torta", banqueteria: "Banquetería", secciones: "secciones encendidas", vitrina: "orden de la vitrina", bloqueos: "días bloqueados", galeria: "galería «Tortas que hicimos»", faq: "preguntas frecuentes", quiz: "quiz ¿No sabes qué pedir?", ofertas: "ofertas por producto", cursos: "cursos online" };
  const ACT_TABLAS = {
    pedidos: ["agregó un pedido", "modificó un pedido", "eliminó un pedido"],
    cupones: ["creó un cupón de descuento", "modificó un cupón de descuento", "eliminó un cupón de descuento"],
    insumos: ["agregó un producto a insumos", "modificó un insumo", "eliminó un insumo"],
    recetas: ["agregó una receta", "modificó una receta", "eliminó una receta"],
    gastos: ["registró un gasto", "modificó un gasto", "eliminó un gasto"],
    productos: ["agregó un producto al inventario", "modificó un producto del inventario", "eliminó un producto del inventario"],
    ajustes: [null, "cambió los ajustes", null],
  };
  function textoActividad(accion, tabla, datos, id) {
    const d = datos || {};
    const claves = Object.keys(d).filter((k) => k !== "actualizado" && k !== "ultimo_acceso");
    const solo = (k) => claves.length === 1 && claves[0] === k;
    if (tabla === "perfiles") {
      if (accion !== "actualizar" || !claves.length) return null;
      if (String(id) !== String(S.user && S.user.id)) return "cambió el acceso de un usuario";
      return solo("aviso_correo") ? "cambió sus avisos por correo" : "actualizó su perfil";
    }
    if (tabla === "categorias_ocultas") {
      if (!CATEGORIAS_VITRINA[d.categoria]) return null; // categoría recién eliminada
      const c = CATEGORIAS_VITRINA[d.categoria];
      return accion === "crear" ? "apagó la categoría " + c + " en la página" : "encendió la categoría " + c + " en la página";
    }
    if (tabla === "categorias") {
      const c = (d.nombre ? d.nombre + (d.emoji ? " " + d.emoji : "") : CATEGORIAS_VITRINA[d.slug]) || d.slug || "";
      return accion === "crear" ? "creó la categoría " + c + " en la página" : accion === "borrar" ? "eliminó la categoría " + c : "modificó la categoría " + c;
    }
    if (accion === "actualizar" && tabla === "pedidos") {
      if (solo("pago")) return d.pago === "pagado" ? "marcó un pedido como pagado" : "marcó un pedido como no pagado";
      if (solo("boleta_enviada")) return d.boleta_enviada ? "marcó la boleta de un pedido como enviada" : "quitó la marca de boleta enviada de un pedido";
      if (d.eliminado_motivo) return "eliminó un pedido (" + motivoEliminado(d).toLowerCase() + ")";
      if (d.eliminado_motivo === "") return "restauró un pedido eliminado";
      if (solo("estado")) return "marcó un pedido como «" + estadoTxt(d) + "»";
      if (solo("web_revisado")) return "revisó un pedido de la página web";
    }
    if (accion === "actualizar" && tabla === "productos") {
      if (solo("visible")) return d.visible ? "publicó un producto en la vitrina" : "ocultó un producto de la vitrina";
      if (claves.indexOf("agotado") > -1 && claves.every((k) => k === "agotado" || k === "etiqueta")) {
        return d.agotado ? "marcó un producto como agotado" : "marcó un producto como disponible";
      }
    }
    const t = ACT_TABLAS[tabla];
    if (!t) return null;
    return t[accion === "crear" ? 0 : accion === "actualizar" ? 1 : 2];
  }
  // Área de la pantalla abierta (para el permiso «solo ver»).
  function areaActual() {
    const r = rutaActual();
    if (r === "inicio" || r === "ruta") return "pedidos";
    if (r === "reportes") return "reportes";
    if ((r === "costos" || r === "web") && S.perfil) {
      const tabs = GRUPOS[r].tabs.filter((x) => !x[3] || tienePermiso(x[3]));
      const sub = tabs.find((x) => x[0] === subRuta()) || tabs[0];
      return sub ? sub[3] : null;
    }
    return null;
  }
  const soloVer = () => { const ar = areaActual(); return !!ar && ar !== "reportes" && tienePermiso(ar) && !puedeEditar(ar); };
  const LIBRES_SOLO_VER = ["perfiles", "suscripciones_push", "actividad"];
  function envolverActividad(base) {
    const a = Object.assign({}, base);
    const guardia = (tabla) => {
      if (tabla === "pedidos" && puedeEditar("pedidos")) return;   // «Nuevo pedido» del menú: funciona desde cualquier sección
      if (S.perfil && soloVer() && LIBRES_SOLO_VER.indexOf(tabla) === -1) throw { message: "Solo puedes ver esta sección: tu perfil no permite modificarla." };
    };
    const anotar = (texto) => {
      ultimaEscritura = Date.now();
      cacheCatalogo = null;   // el próximo «Nuevo pedido» lee productos y categorías de nuevo
      if (!texto || !base.anotar || !S.user) return;
      const nombre = String((S.perfil && S.perfil.nombre) || S.user.email || "").slice(0, 80);
      Promise.resolve().then(() => base.anotar(nombre, texto)).catch(() => { /* sin tabla aún: no molesta */ });
    };
    a.crear = async (tabla, fila) => { guardia(tabla); const r = await base.crear(tabla, fila); anotar(textoActividad("crear", tabla, fila)); return r; };
    a.crearVarios = async (tabla, filas) => { guardia(tabla); const r = await base.crearVarios(tabla, filas); if (filas && filas.length) anotar(textoActividad("crear", tabla, filas[0])); return r; };
    a.actualizar = async (tabla, id, cambios) => { guardia(tabla); const r = await base.actualizar(tabla, id, cambios); anotar(textoActividad("actualizar", tabla, cambios, id)); return r; };
    a.borrar = async (tabla, id) => { guardia(tabla); const r = await base.borrar(tabla, id); anotar(textoActividad("borrar", tabla, null, id)); return r; };
    a.borrarDonde = async (tabla, col, val) => { guardia(tabla); const r = await base.borrarDonde(tabla, col, val); anotar(textoActividad("borrar", tabla, { [col]: val })); return r; };
    if (base.guardarContenido) a.guardarContenido = async (clave, filas) => {
      let r;
      guardia("contenido");
      try { r = await base.guardarContenido(clave, filas); }
      catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
      anotar("actualizó la página web (" + (HOJAS_NOMBRE[clave] || clave) + ")"); return r; };
    if (base.funcion) a.funcion = async (nombre, cuerpo) => {
      const r = await base.funcion(nombre, cuerpo);
      if (nombre === "pagos" && cuerpo && cuerpo.accion === "link") anotar("preparó un link de pago del pedido Nº " + cuerpo.pedido);
      return r;
    };
    if (base.subirFoto) a.subirFoto = async (blob, nombre) => { guardia("fotos"); return base.subirFoto(blob, nombre); };
    if (base.cambiarClave) a.cambiarClave = async (clave) => { const r = await base.cambiarClave(clave); anotar("cambió su contraseña"); return r; };
    return a;
  }

  /* ------------------------------------------------------------------
     Datos al día: cuando alguien del equipo agrega o cambia algo (en este
     u otro equipo), la pantalla abierta se vuelve a cargar sola.
     ------------------------------------------------------------------ */
  const TABLAS_DE = {
    inicio: ["pedidos", "gastos", "contenido"], ruta: ["pedidos"],
    costos: ["insumos", "recetas", "receta_insumos", "ajustes", "productos", "gastos"],
    web: ["productos", "categorias", "categorias_ocultas", "contenido", "cupones", "pedidos", "ajustes"],
    reportes: ["pedidos", "gastos", "productos"],
    control: ["pedidos", "productos", "cupones", "contenido"],
  };
  let ultimaEscritura = 0, refrescoPendiente = false, timerRefresco = null, canalCambios = null, ocultoDesde = 0;
  function pedirRefresco(tabla) {
    const tablas = TABLAS_DE[rutaActual()] || [];
    if (tabla && tablas.indexOf(tabla) === -1) return;
    clearTimeout(timerRefresco);
    timerRefresco = setTimeout(refrescar, 700);
  }
  function refrescar() {
    refrescoPendiente = false;
    if (!S.perfil || modoClave || document.hidden) { refrescoPendiente = true; return; }
    // No se interrumpe a quien está escribiendo o tiene una ventana abierta: se espera.
    const foco = document.activeElement;
    const escribiendo = foco && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName) && foco.type !== "checkbox" && foco.type !== "search" && foco.closest("#main");
    if ($modalRoot.children.length) { refrescoPendiente = true; return; }
    if (escribiendo) { clearTimeout(timerRefresco); timerRefresco = setTimeout(refrescar, 2000); return; }
    navegar({ silencioso: true });
  }
  let enVivoAntes = false;
  function escucharCambios() {
    if (canalCambios || !api.escucharCambios) return;
    const todas = Array.from(new Set([].concat.apply([], Object.keys(TABLAS_DE).map((k) => TABLAS_DE[k]))));
    try {
      canalCambios = api.escucharCambios(todas, (t) => {
        cacheCatalogo = null;
        if (t === "pedidos") { PV.explicado = Date.now(); clearTimeout(PV.prisa); PV.prisa = setTimeout(pulso, 900); }
        // Lo que acaba de guardar esta misma pantalla ya se ve: no hace falta recargar.
        if (Date.now() - ultimaEscritura < 2500) return;
        pedirRefresco(t);
      }, () => {
        // Volvió la conexión en vivo: se trae lo que pudo pasar mientras no estaba.
        if (enVivoAntes) { pedirRefresco(); pulso(); }
        enVivoAntes = true;
      });
    } catch (e) { canalCambios = null; }
  }
  // Al volver a la app (iPhone, otra pestaña), se trae lo último si pasó un rato.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { ocultoDesde = Date.now(); return; }
    pulso();
    if (refrescoPendiente || (ocultoDesde && Date.now() - ocultoDesde > 20000)) pedirRefresco();
  });

  S.eventos = [];
  let canalActividad = null;
  function escucharEquipo() {
    if (!esAdmin() || canalActividad || !api.escucharActividad) return;
    try {
      canalActividad = api.escucharActividad((fila) => {
        // Los pagos recibidos se avisan siempre, aunque el link lo haya enviado esta misma persona.
        if (!fila || (fila.usuario === S.user.id && fila.nombre !== "Mercado Pago")) return;
        nuevoEvento({ id: fila.id, nombre: fila.nombre, texto: fila.texto, creado: fila.creado });
      });
    } catch (e) { canalActividad = null; }
  }
  // Un evento nuevo: ventana flotante y aviso al panel de control (si está abierto).
  // Solo se avisa lo que importa: pagos recibidos y pedidos eliminados. Los pedidos nuevos tienen
  // su propio aviso (avisarPedido). Lo demás queda en Panel de control → Actividad.
  const esPago = (a) => /^(Mercado Pago|Flow|Pago en línea)$/.test(a.nombre) && /recib/.test(a.texto);
  const esRelevante = (a) => esPago(a) || /^eliminó un pedido/.test(a.texto) || (!veePedidos() && ES_PEDIDO_NUEVO.test(a.texto));
  function nuevoEvento(ev) {
    S.eventos.unshift(ev);
    S.eventos.length = Math.min(S.eventos.length, 50);
    if (esRelevante(ev)) avisoFlotante(ev);
    if (ev.tipo !== "conexion") pintarCampana();
    document.dispatchEvent(new CustomEvent("gc:actividad", { detail: ev }));
  }
  const inicialDe = (n) => String(n || "?").trim().charAt(0).toUpperCase() || "?";
  let $flotantes = null;
  function cajaFlotantes() {
    if (!$flotantes) {
      $flotantes = document.createElement("div");
      $flotantes.className = "tl-flotantes";
      $flotantes.setAttribute("role", "status");
      $flotantes.setAttribute("aria-live", "polite");
      document.body.appendChild($flotantes);
    }
    return $flotantes;
  }
  function avisoFlotante(ev) {
    cajaFlotantes();
    const el = document.createElement("div");
    el.className = "tl-flotante" + (ev.tipo === "conexion" ? " tl-flotante--conexion" : "");
    el.innerHTML = '<span class="tl-avatar">' + esc(inicialDe(ev.nombre)) + (ev.tipo === "conexion" ? '<i class="tl-punto"></i>' : "") + "</span>" +
      '<span class="tl-flotante-txt"><span><strong>' + esc(ev.nombre) + "</strong> " + esc(ev.texto) + "</span>" +
      "<small>" + (ev.tipo === "conexion" ? "Conexión" : "Actividad") + " · " + esc(horaCorta(ev.creado || new Date())) + "</small></span>";
    $flotantes.prepend(el);
    while ($flotantes.children.length > 4) $flotantes.lastElementChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-visible")));
    setTimeout(() => {
      el.classList.remove("is-visible");
      setTimeout(() => el.remove(), 400);
    }, 3000);
  }

  /* ------------------------------------------------------------------
     Pedidos nuevos y campana de avisos
     Los pedidos llegan por la conexión en vivo; además, cada 20 segundos se
     revisan los últimos («pulso»), por si esa conexión se cortó.
     ------------------------------------------------------------------ */
  const ES_PEDIDO_NUEVO = /^agregó un pedido/;
  const PULSO = 20000, PULSO_OCULTO = 60000;
  // conocidos: pedidos ya vistos · explicado: último cambio que avisó la conexión en vivo
  const PV = { conocidos: null, firma: "", lista: [], actividad: [], explicado: 0, ultimo: 0, leyendo: false, falla: false, timer: null, prisa: null };
  const veePedidos = () => !!S.perfil && tienePermiso("pedidos");
  const esMio = (p) => !!p.creado_por && String(p.creado_por) === String(S.user.id);
  const $titulo = () => document.title.replace(/^\(\d+\) /, "");
  let canalPedidos = null;
  function vigilarPedidos() {
    cargarActividad();
    if (!veePedidos()) return;
    pulso();
    if (canalPedidos || !api.escucharPedidos) return;
    try { canalPedidos = api.escucharPedidos(llegoPedido); } catch (e) { canalPedidos = null; }
  }
  function llegoPedido(p) {
    if (!p || !PV.conocidos || PV.conocidos.has(String(p.id))) return;   // antes del primer pulso no se sabe qué es nuevo
    PV.conocidos.add(String(p.id));
    PV.explicado = Date.now();
    if (!PV.lista.some((x) => String(x.id) === String(p.id))) PV.lista.unshift(p);
    if (p.estado === "cancelado" || esMio(p)) return;
    avisarPedido(p);
    pintarCampana();
    pedirRefresco("pedidos");
  }
  async function pulso() {
    clearTimeout(PV.timer);
    if (!S.user || !veePedidos() || !api.pulsoPedidos) return;
    PV.timer = setTimeout(pulso, document.hidden ? PULSO_OCULTO : PULSO);
    if (PV.leyendo || modoClave) return;
    PV.leyendo = true;
    const quien = S.user, desde = PV.ultimo;
    try {
      const l = await api.pulsoPedidos();
      if (S.user !== quien) return;
      const primera = !PV.conocidos;
      const nuevos = primera ? [] : l.filter((p) => !PV.conocidos.has(String(p.id)) && Date.now() - new Date(p.creado) < 864e5);
      const firma = JSON.stringify(l.map((p) => [p.id, p.estado, p.pago, p.abono, p.total, p.fecha_entrega, p.web_revisado, p.producto]));
      const cambio = !primera && firma !== PV.firma;
      // Un pago en línea que llega a un pedido que ya estaba. El administrador lo recibe en Actividad.
      if (!primera && !esAdmin()) l.forEach((p) => {
        const a = PV.lista.find((x) => String(x.id) === String(p.id));
        if (a && a.pago !== "pagado" && p.pago === "pagado" && p.pago_id && !a.pago_id) nuevoEvento({ nombre: "Pago en línea", texto: "recibido: " + p.cliente + ", " + plata(p.total), creado: new Date().toISOString() });
      });
      if (primera) PV.conocidos = new Set();
      nuevos.reverse().forEach(llegoPedido);
      l.forEach((p) => PV.conocidos.add(String(p.id)));
      PV.lista = l; PV.firma = firma; PV.ultimo = Date.now(); PV.falla = false;
      // Si el cambio no lo avisó la conexión en vivo ni lo hizo esta pantalla, se vuelve a cargar.
      if (cambio && PV.explicado < desde && ultimaEscritura < desde) pedirRefresco("pedidos");
      pintarCampana();
    } catch (e) { PV.falla = true; }
    finally { PV.leyendo = false; }
  }
  window.addEventListener("online", () => { PV.falla = false; pulso(); });

  // Tarjeta de pedido nuevo: queda 12 segundos, suena y abre el pedido al tocarla.
  const tituloPedido = (p) => (p.origen !== "web" ? "Nuevo pedido" : p.pago_id ? "Pedido web pagado" : "Nuevo pedido web");
  function avisarPedido(p) {
    const caja = cajaFlotantes();
    const el = document.createElement("div");
    el.className = "tl-flotante tl-flotante--pedido" + (p.pago_id ? " is-pagado" : "");
    el.innerHTML = '<button type="button" class="tl-flp-abrir"><span class="tl-av-ico tl-av-ico--' + (p.pago_id ? "pago" : "pedido") + '">' + (p.pago_id ? IC.listo : IC.boleta) + "</span>" +
      '<span class="tl-flotante-txt"><small>' + tituloPedido(p) + "</small><strong>" + esc(p.cliente) + "</strong><span>" + esc(p.producto) + "</span>" +
      "<em>" + plata(p.total) + " · " + (p.entrega === "delivery" ? "Despacho " : "Retiro ") + esc(fechaCorta(p.fecha_entrega)) + "</em></span></button>" +
      '<button type="button" class="tl-flp-x" aria-label="Cerrar aviso">' + IC.cerrar + '</button><i class="tl-flp-tiempo" aria-hidden="true"></i>';
    const quitar = () => { el.classList.remove("is-visible"); setTimeout(() => el.remove(), 350); };
    el.querySelector(".tl-flp-x").onclick = quitar;
    el.querySelector(".tl-flp-abrir").onclick = () => { quitar(); abrirPedido(p.id); };
    caja.prepend(el);
    while (caja.children.length > 4) caja.lastElementChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-visible")));
    // Con la pestaña escondida el aviso espera a que vuelvas.
    const contar = () => { if (document.hidden) return document.addEventListener("visibilitychange", contar, { once: true }); el.classList.add("is-contando"); setTimeout(quitar, 12000); };
    contar();
    sonar();
    if (document.hidden) avisoDelSistema(p);
  }
  async function abrirPedido(id) {
    try {
      const p = (await api.listar("pedidos", { filtros: [["id", "eq", id]] }))[0];
      if (!p) return toast("Ese pedido ya no existe", true);
      verPedido(p, () => navegar({ silencioso: true }));
    } catch (ex) { toast(errMsg(ex), true); }
  }

  // Dos notas suaves. El navegador solo permite sonar después del primer toque en la página.
  let audio = null;
  const conSonido = () => { try { return localStorage.getItem("gc_avisos_sonido") !== "no"; } catch (e) { return true; } };
  const despertarAudio = () => {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    try { audio = audio || new A(); if (audio.state === "suspended") audio.resume(); } catch (e) { /* sin audio */ }
  };
  document.addEventListener("pointerdown", despertarAudio, { once: true });
  function sonar() {
    if (!conSonido() || !audio || audio.state !== "running") return;
    [[784, 0], [1175, 0.16]].forEach(([hz, t]) => {
      const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + t;
      o.type = "sine"; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + 0.65);
    });
  }
  // Aviso del computador o celular cuando el panel está abierto pero en otra pestaña.
  // Lleva la misma etiqueta que el aviso de la función «avisos-pedidos»: si llegan los dos, se ve uno.
  async function avisoDelSistema(p) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const op = { body: p.cliente + " · " + p.producto + " · " + plata(p.total), icon: "/img/apple-touch-icon.png", tag: "web-" + p.id, data: { url: "/administracion/#/inicio" } };
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) return await reg.showNotification(tituloPedido(p), op);
      const n = new Notification(tituloPedido(p), op);
      n.onclick = () => { window.focus(); n.close(); abrirPedido(p.id); };
    } catch (e) { /* este navegador no deja: queda la campana */ }
  }

  // ----- Campana -----
  async function cargarActividad() {
    if (!esAdmin()) return;
    try { PV.actividad = await api.listar("actividad", { orden: ["-creado"], limite: 300 }); pintarCampana(); } catch (e) { /* sin tabla aún */ }
  }
  const claveVisto = () => "gc_avisos_visto_" + S.user.id;
  function vistoHasta() {
    let v = "";
    try { v = localStorage.getItem(claveVisto()) || ""; } catch (e) { /* sin almacenamiento */ }
    return v ? new Date(v).getTime() : Date.now() - 864e5;   // la primera vez: lo del último día
  }
  // Pedidos de la web o de otra persona + pagos y eliminaciones (administrador), de lo más nuevo a lo más viejo.
  function listaAvisos() {
    const ped = veePedidos() ? PV.lista.filter((p) => p.estado !== "cancelado" && !esMio(p)).map((p) => ({
      tipo: p.pago_id ? "pago" : "pedido", id: p.id, creado: p.creado, titulo: tituloPedido(p), texto: p.cliente + " · " + p.producto, monto: plata(p.total),
      revisar: p.origen === "web" && p.web_revisado === false,
    })) : [];
    const vistos = new Set();
    const act = S.eventos.concat(PV.actividad).filter((a) => {
      if (!esRelevante(a) || (a.usuario === S.user.id && a.nombre !== "Mercado Pago")) return false;
      if (a.id && vistos.has(a.id)) return false;
      vistos.add(a.id);
      return true;
    }).map((a) => ({ tipo: esPago(a) ? "pago" : "equipo", creado: a.creado, titulo: a.nombre, texto: a.texto }));
    return ped.concat(act).sort((a, b) => new Date(b.creado) - new Date(a.creado)).slice(0, 40);
  }
  let sinVer = 0;
  function pintarCampana() {
    const b = document.getElementById("btn-avisos");
    if (!b || !S.perfil) return;
    const antes = sinVer, hasta = vistoHasta();
    sinVer = $avisos ? 0 : listaAvisos().filter((x) => new Date(x.creado) > hasta).length;
    const n = b.querySelector(".tl-top-badge");
    n.hidden = !sinVer;
    n.textContent = sinVer > 9 ? "9+" : sinVer;
    b.setAttribute("aria-label", sinVer ? "Avisos: " + sinVer + " sin ver" : "Avisos");
    if (sinVer > antes) { b.classList.remove("is-sonando"); void b.offsetWidth; b.classList.add("is-sonando"); }
    if ($avisos) pintarAvisos();
    ponerContador();
  }
  // «(2) Inicio · …» en la pestaña del navegador.
  function ponerContador() {
    const t = (sinVer ? "(" + sinVer + ") " : "") + $titulo();
    if (document.title !== t) document.title = t;
  }
  let $avisos = null, vistoAntes = 0;
  function pintarAvisos() {
    const l = listaAvisos(), hoy = hoyIso(), ayer = iso(new Date(Date.now() - 864e5));
    let dia = "";
    const permiso = "Notification" in window ? Notification.permission : "";
    $avisos.innerHTML = '<div class="tl-av-head"><strong>Avisos</strong>' +
      '<button type="button" data-av="sonido" aria-pressed="' + conSonido() + '">Sonido ' + (conSonido() ? "activado" : "apagado") + "</button></div>" +
      '<div class="tl-av-lista">' + (l.length ? l.map((x) => {
        const d = iso(new Date(x.creado)), cab = d === dia ? "" : '<h3>' + (d === hoy ? "Hoy" : d === ayer ? "Ayer" : esc(fechaCorta(d))) + "</h3>";
        dia = d;
        const et = x.id ? "button" : "div";
        return cab + "<" + et + (x.id ? ' type="button" data-av-pedido="' + esc(x.id) + '"' : "") + ' class="tl-av' + (new Date(x.creado) > vistoAntes ? " is-nuevo" : "") + '">' +
          '<span class="tl-av-ico tl-av-ico--' + x.tipo + '">' + (x.tipo === "pago" ? IC.listo : x.tipo === "pedido" ? IC.boleta : esc(inicialDe(x.titulo))) + "</span>" +
          '<span class="tl-av-txt"><strong>' + esc(x.titulo) + (x.revisar ? " <em>Por revisar</em>" : "") + "</strong><span>" + esc(x.texto) + "</span></span>" +
          '<span class="tl-av-der"><time>' + esc(horaCorta(x.creado)) + "</time>" + (x.monto ? "<b>" + x.monto + "</b>" : "") + "</span></" + et + ">";
      }).join("") : '<p class="tl-av-vacio">Aún no hay novedades. Aquí verás los pedidos nuevos' + (esAdmin() ? ", los pagos y los pedidos eliminados" : "") + ".</p>") + "</div>" +
      (permiso === "default" || esAdmin() ? '<div class="tl-av-pie">' + (permiso === "default" ? '<button type="button" data-av="permiso">Avisarme también en otra pestaña</button>' : "") +
        (esAdmin() ? '<a href="#/control/actividad">Ver toda la actividad</a>' : "") + "</div>" : "");
  }
  function abrirAvisos() {
    const b = document.getElementById("btn-avisos"), l = listaAvisos();
    vistoAntes = vistoHasta();
    // Se guarda la hora del aviso más nuevo, no la del equipo, que puede estar adelantada.
    if (l[0]) { try { localStorage.setItem(claveVisto(), l[0].creado); } catch (e) { /* sin almacenamiento */ } }
    $avisos = document.createElement("section");
    $avisos.className = "tl-avisos-caja";
    $avisos.setAttribute("role", "dialog");
    $avisos.setAttribute("aria-label", "Avisos");
    $avisos.tabIndex = -1;
    document.body.appendChild($avisos);
    b.setAttribute("aria-expanded", "true");
    pintarCampana();
    $avisos.focus({ preventScroll: true });
    cargarActividad();
    $avisos.addEventListener("click", async (e) => {
      const p = e.target.closest("[data-av-pedido]"), a = e.target.closest("[data-av]");
      if (p) { cerrarAvisos(); return abrirPedido(Number(p.dataset.avPedido)); }
      if (e.target.closest("a")) return cerrarAvisos();
      if (!a) return;
      if (a.dataset.av === "sonido") {
        try { localStorage.setItem("gc_avisos_sonido", conSonido() ? "no" : "si"); } catch (ex) { /* sin almacenamiento */ }
        despertarAudio(); sonar();
      } else {
        const r = await Notification.requestPermission();
        toast(r === "granted" ? "Listo: te avisará aunque estés en otra pestaña" : "El navegador no dio permiso para avisar", r !== "granted");
      }
      if ($avisos) pintarAvisos();
    });
  }
  function cerrarAvisos() {
    if (!$avisos) return;
    $avisos.remove(); $avisos = null;
    const b = document.getElementById("btn-avisos");
    if (b) b.setAttribute("aria-expanded", "false");
    // Lo que llegó con la lista abierta también quedó visto.
    const l = listaAvisos();
    if (l[0] && new Date(l[0].creado) > vistoHasta()) { try { localStorage.setItem(claveVisto(), l[0].creado); } catch (e) { /* sin almacenamiento */ } }
    pintarCampana();
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("#btn-avisos")) return $avisos ? cerrarAvisos() : abrirAvisos();
    if ($avisos && e.target.isConnected && !$avisos.contains(e.target)) cerrarAvisos();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $avisos) { cerrarAvisos(); document.getElementById("btn-avisos").focus(); } });

  // ----- Alerta del IVA: los días 18, 19 y 20 de cada mes, a todos los perfiles -----
  // Para cambiar los días basta con esta lista (el último es el fin del plazo).
  const DIAS_IVA = [18, 19, 20];
  const claveIva = () => "gc_iva_" + (S.user && S.user.id);
  let ivaVisto = "";   // respaldo si el navegador no deja guardar
  function alertaIva() {
    const a = new Date(), d = a.getDate(), fin = DIAS_IVA[DIAS_IVA.length - 1];
    if (DIAS_IVA.indexOf(d) === -1) return null;
    const antes = new Date(a.getFullYear(), a.getMonth() - 1, 1), faltan = fin - d;
    return {
      periodo: antes.toLocaleDateString("es-CL", { month: "long" }) + " de " + antes.getFullYear(),
      plazo: faltan === 0 ? "Hoy es el último día" : faltan === 1 ? "Queda 1 día: vence mañana" : "Quedan " + faltan + " días",
      vence: fin + " de " + a.toLocaleDateString("es-CL", { month: "long" }),
      ultimo: faltan === 0,
    };
  }
  // Se abre sola una vez por conexión y por día. Espera a que termine la entrada
  // y no interrumpe a quien está escribiendo o tiene otra ventana abierta.
  function avisarIva() {
    const v = alertaIva();
    if (!v || !shellPintado || !S.perfil || document.hidden || $modalRoot.children.length || document.querySelector(".tl-ingreso")) return;
    const foco = document.activeElement;
    if (foco && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName)) return;
    const hoy = claveIva() + iso(new Date());
    let visto = ivaVisto;
    try { visto = sessionStorage.getItem(claveIva()) || visto; } catch (e) { /* sin almacenamiento */ }
    if (visto === hoy) return;
    ivaVisto = hoy;
    try { sessionStorage.setItem(claveIva(), hoy); } catch (e) { /* sin almacenamiento */ }
    abrirModal({
      titulo: "Recuerda pagar el IVA", clase: "tl-iva" + (v.ultimo ? " is-ultimo" : ""),
      html: '<div class="tl-iva-plazo"><span aria-hidden="true">' + IC.boleta + "</span><div><strong>" + esc(v.plazo) + "</strong><small>Plazo: hasta el " + esc(v.vence) + "</small></div></div>" +
        "<p>GusCake debe declarar y pagar el <strong>IVA de " + esc(v.periodo) + "</strong> en el sitio del SII, con el Formulario 29.</p>" +
        '<p class="tl-iva-ruta">sii.cl → Servicios online → Impuestos mensuales → Declaración mensual (F29)</p>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Entendido</button>' +
        '<a class="tl-btn tl-btn--oro" href="https://www.sii.cl/" target="_blank" rel="noopener">Ir a sii.cl</a></div>',
    });
  }

  // ----- Fecha y hora en vivo de la barra superior -----
  let diaReloj = "";
  function tic() {
    const $h = document.getElementById("top-reloj");
    if (!$h || !S.perfil) return;
    const a = new Date(), dos = (n) => String(n).padStart(2, "0"), dia = iso(a);
    $h.querySelector("[data-hora]").textContent = dos(a.getHours()) + ":" + dos(a.getMinutes());
    const sinRed = navigator.onLine === false || PV.falla;
    if ($h.classList.contains("is-sin-red") !== sinRed) {
      $h.classList.toggle("is-sin-red", sinRed);
      $h.querySelector("[data-vivo]").textContent = sinRed ? "Sin conexión" : "En vivo";
      $h.title = sinRed ? "Sin conexión: los pedidos nuevos no están llegando" : "En vivo: el panel se actualiza solo";
    }
    if ($h.dataset.dia !== dia) {
      $h.dataset.dia = dia;
      $h.querySelector("[data-semana]").textContent = a.toLocaleDateString("es-CL", { weekday: "long" });
      $h.querySelector("[data-fecha]").textContent = a.toLocaleDateString("es-CL", { day: "numeric", month: "long" });
      $h.querySelector("[data-fecha-corta]").textContent = a.toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" });
      if (diaReloj && diaReloj !== dia) pedirRefresco();   // pasó la medianoche: «hoy» es otro día
      diaReloj = dia;
    }
    avisarIva();
    ponerContador();
  }
  setInterval(tic, 1000);
  // Lista de personas conectadas (una por usuario, aunque tenga varias pestañas o equipos).
  function listaConectados() {
    const est = S.conectados || {};
    return Object.keys(est).map((k) => {
      const metas = est[k] || [];
      const m = metas[metas.length - 1] || {};
      return Object.assign({}, m, { sesiones: metas.length, dispositivos: Array.from(new Set(metas.map((x) => x.dispositivo).filter(Boolean))) });
    }).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  }

  function rutaActual() {
    const m = location.hash.match(/^#\/([a-z]+)/);
    return m ? m[1] : "inicio";
  }
  function subRuta() {
    const m = location.hash.match(/^#\/[a-z]+\/([a-z_]+)/);
    return m ? m[1] : "";
  }

  // Saludo de Inicio
  const saludoTop = () => {
    const primer = String(S.perfil.nombre || "").trim().split(/\s+/)[0];
    return primer ? "Hola, " + primer : S.user.email;
  };

  function pintarShell() {
    const nombre = S.perfil.nombre || S.user.email;
    const admin = esAdmin();
    const rolCls = admin ? "admin" : "usuario";
    const enlaces = Object.keys(RUTAS)
      .filter((k) => rutaPermitida(k) && !RUTAS[k].oculta)
      .map((k) => {
        const r = RUTAS[k];
        const cls = (r.pc ? "tl-nav-solo-pc" : "") + (r.admin ? " tl-nav-admin" : "");
        const txt = k === "perfil" ? '<span class="tl-nav-solo-pc" style="display:contents">Mi perfil</span>' : r.corto ? '<span class="tl-nav-t-pc">' + esc(r.titulo) + '</span><span class="tl-nav-t-movil">' + esc(r.corto) + "</span>" : esc(r.titulo);
        return (r.admin ? '<span class="tl-nav-sep tl-nav-solo-pc">Administrador</span>' : "") +
          '<a href="#/' + k + '" data-ruta="' + k + '" class="' + cls + '">' + IC[r.icono] +
          (k === "perfil" ? '<span class="tl-nav-txt-perfil">Más</span>' : "<span>" + txt + "</span>") + "</a>";
      }).join("");
    $app.innerHTML =
      '<div class="tl-shell">' +
      '<header class="tl-top tl-top--' + rolCls + '">' +
      '<div class="tl-top-marca"><span class="tl-top-logo"><img src="../img/logo-icon.png" alt=""></span>' +
      '<div class="tl-top-tit"><strong>GusCake</strong><small>Administración</small></div></div>' +
      '<div class="tl-top-reloj" id="top-reloj" title="En vivo: el panel se actualiza solo"><b data-hora></b><span class="tl-top-fecha"><strong data-semana></strong><span data-fecha></span></span><span class="tl-top-corta" data-fecha-corta></span><span class="tl-top-vivo"><i aria-hidden="true"></i><span data-vivo>En vivo</span></span></div>' +
      '<button type="button" class="tl-icono-btn tl-top-campana" id="btn-avisos" aria-label="Avisos" title="Avisos" aria-haspopup="dialog" aria-expanded="false">' + IC.campana + '<span class="tl-top-badge" hidden></span></button>' +
      '<a class="tl-top-user" href="#/perfil" title="Mi perfil">' +
      '<span class="tl-top-avatar" aria-hidden="true">' + (admin ? IC.corona : IC.gorro) + "</span>" +
      '<span class="tl-top-quien"><span class="tl-top-nombre">' + esc(nombre) + '</span><span class="tl-top-rol">' + (admin ? IC.corona : IC.gorro) + esc(rolTxt(S.perfil.rol)) + "</span></span></a>" +
      '<button type="button" class="tl-icono-btn" id="btn-salir" aria-label="Cerrar sesión" title="Cerrar sesión">' + IC.salir + "</button></header>" +
      '<nav class="tl-nav" aria-label="Secciones">' +
      enlaces + "</nav>" +
      '<main class="tl-main" id="main" tabindex="-1"></main>' +
      (puedeEditar("pedidos") ? '<button type="button" class="tl-nav-nuevo" data-nuevo-pedido aria-label="Nuevo pedido"><i aria-hidden="true">' + IC.mas + '</i><span>Nuevo pedido</span></button>' : "") +
      "</div>";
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
    tic(); pintarCampana();
  }

  // «Nuevo pedido» siempre a mano: botón flotante (y atajo del Resumen), desde cualquier sección.
  let abriendoPedido = false;
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-nuevo-pedido]");
    if (!b || !S.perfil) return;
    e.preventDefault();
    if (abriendoPedido || $modalRoot.children.length) return;
    abriendoPedido = true;
    // En Inicio parte con el día elegido en el calendario; en el resto, con hoy.
    const dia = rutaActual() === "inicio" && EP.sel > hoyIso() ? EP.sel : hoyIso();
    try {
      await formPedido(null, dia, (fecha) => {
        if (fecha) { const d = desdeIso(fecha); EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = fecha; EP.tab = "cal"; }
        // Solo se recargan las pantallas que muestran pedidos: en las demás podría haber algo a medio escribir.
        if (["inicio", "ruta", "reportes", "control"].indexOf(rutaActual()) > -1) navegar({ silencioso: true });
      });
    } finally { abriendoPedido = false; }
  });

  // Al bajar por la página el botón se encoge a un «+» para no tapar; al subir vuelve completo.
  let scrollAntes = 0;
  window.addEventListener("scroll", () => {
    const yy = Math.max(0, window.scrollY), b = document.querySelector(".tl-nav-nuevo");
    if (Math.abs(yy - scrollAntes) < 8) return;
    if (b) b.classList.toggle("is-mini", yy > scrollAntes && yy > 60);
    scrollAntes = yy;
  }, { passive: true });

  let navToken = 0;
  let alSalirVista = null; // limpieza de la vista anterior (p. ej. escuchar la presencia)
  async function navegar(op) {
    if (!shellPintado || !S.perfil) return;
    const silencioso = !!(op && op.silencioso);
    const scrollPrevio = window.scrollY;
    let ruta = rutaActual();
    if (ALIAS[ruta]) {
      history.replaceState(null, "", location.pathname + "#/" + ALIAS[ruta]);
      ruta = rutaActual();
    }
    if (!rutaPermitida(ruta)) {
      ruta = rutaInicial();
      history.replaceState(null, "", location.pathname + "#/" + ruta);
    }
    document.querySelectorAll(".tl-nav a").forEach((a) => {
      const activo = a.dataset.ruta === ruta || (ruta === "ruta" && a.dataset.ruta === "inicio") || ruta === "control" && a.dataset.ruta === "perfil" && !window.matchMedia("(min-width: 900px)").matches;
      a.classList.toggle("is-activo", activo);
      if (activo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = RUTAS[ruta].titulo + " · Administración GusCake";
    const $mainSV = document.getElementById("main");
    if ($mainSV) $mainSV.classList.toggle("tl-solo-ver", soloVer());
    if (canal) { try { canal.actualizar(estadoPresencia()); } catch (e) { /* sin conexión */ } }
    if (alSalirVista) { alSalirVista(); alSalirVista = null; }
    const main = document.getElementById("main");
    const token = ++navToken;
    clearTimeout(timerRefresco); refrescoPendiente = false;
    if (silencioso) {
      // Sin «Cargando…»: lo anterior queda a la vista hasta que llegan los datos nuevos,
      // y la página se mantiene en el mismo lugar.
      main.style.minHeight = main.offsetHeight + "px";
      try { await RUTAS[ruta].vista(main, () => token === navToken); }
      catch (e) { /* si falla un refresco automático, se reintenta en el próximo cambio */ }
      if (token === navToken) { window.scrollTo(0, scrollPrevio); main.style.minHeight = ""; }
      return;
    }
    main.style.minHeight = "";
    main.onclick = main.oninput = main.onchange = null;
    main.innerHTML = ESQUELETO;
    try {
      await RUTAS[ruta].vista(main, () => token === navToken);
      if (token === navToken) animarEntrada(main);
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
  const ICONO_ESTADO = { pendiente: IC.reloj, listo: IC.listo, entregado: IC.entregado };
  const ESTADOS = {
    pendiente: "Pendiente",
    listo: "Listo",
    entregado: "Entregado",
  };
  // En la base, un pedido eliminado queda guardado con estado «cancelado» y su
  // motivo: no aparece en listas ni totales, y se puede restaurar.
  const MOTIVOS_ELIMINAR = { error: "Error de ingreso", cancelado: "Pedido cancelado", otro: "Otro motivo" };
  const eliminado = (p) => p.estado === "cancelado";
  const motivoEliminado = (p) => MOTIVOS_ELIMINAR[p.eliminado_motivo] || MOTIVOS_ELIMINAR.cancelado;
  const estadoTxt = (p) => (eliminado(p) ? motivoEliminado(p) : ESTADOS[p.estado] || ESTADOS.pendiente);
  // Ciclo completo: pagado y entregado.
  const completo = (p) => p.estado === "entregado" && pagado(p);
  // Color de la fila: verde = pagado y entregado, rojo = entregado sin pagar, amarillo = por entregar.
  const claseFila = (p) => (completo(p) ? "is-completo" : p.estado === "entregado" ? "is-impago" : "is-pendiente");
  const estadoFila = (p) => (completo(p) ? "Pagado y entregado" : p.estado === "entregado" ? "Entregado sin pagar" : "Por entregar");
  // Lo que falta cobrar: pedidos por entregar con saldo + entregados que nunca se pagaron (de cualquier fecha).
  const sinPagarEntregados = () => api.listar("pedidos", { filtros: [["estado", "in", ["entregado"]], ["pago", "neq", "pagado"]], orden: ["fecha_entrega", "hora_entrega"] });
  const PAGOS = { pendiente: "Pago pendiente", pagado: "Pagado" };
  const abierto = (p) => p.estado !== "entregado" && p.estado !== "cancelado";
  const pagado = (p) => p.pago === "pagado";
  const saldo = (p) => (pagado(p) ? 0 : Math.max(0, (p.total || 0) - (p.abono || 0)));
  const chipEstado = (e) => '<span class="tl-estado tl-estado--' + esc(e) + '">' + esc(e === "cancelado" ? "Eliminado" : ESTADOS[e] || ESTADOS.pendiente) + "</span>";
  // Pagos en línea (Flow o Mercado Pago): los registra la función «pagos».
  const pasarelaDe = (p) => (p.pago_pasarela === "flow" ? "Flow" : "Mercado Pago");
  const PAGO_WEB = { devuelto: "Pago devuelto", disputa: "Pago en disputa", contracargo: "Contracargo" };
  const chipPago = (p) => {
    const raro = PAGO_WEB[p.pago_estado];
    return '<span class="tl-pago tl-pago--' + (pagado(p) && !raro ? "si" : "no") + '">' + (raro || (pagado(p) ? (p.pago_id ? "Pagado en línea" : "Pagado") : "Pago pendiente")) + "</span>" +
      (p.pago_prueba ? '<span class="tl-pago tl-pago--no">PRUEBA</span>' : "");
  };
  // N.° de operación oficial: en Mercado Pago, el de 12 dígitos (no el código ORD…).
  const operacionDe = (p) => p.pago_operacion || (p.pago_id && !/^ORD/i.test(p.pago_id) ? p.pago_id : "");
  // Cuadro con el detalle del pago en línea, en la ficha del pedido.
  function avisoPagoWeb(p) {
    if (!p.pago_id) return "";
    const dev = p.pago_devuelto || 0;
    return '<div class="tl-aviso tl-aviso-envio">' + (p.pago_prueba ? "<strong>🧪 Pedido de prueba.</strong> No es dinero real: puedes eliminarlo.<br>" : "") +
      "<strong>💳 " + (PAGO_WEB[p.pago_estado] || (pagado(p) ? "Pagado en línea con " : "Abono recibido en línea con ") + pasarelaDe(p)) + ".</strong> " + (operacionDe(p) ? "N.° de operación " + esc(operacionDe(p)) + "." : "El N.° de operación aún no llega: puedes verlo en Mercado Pago.") +
      (dev ? " Devuelto al cliente: <strong>" + plata(dev) + "</strong>." : "") +
      (p.pago_estado === "disputa" || p.pago_estado === "contracargo" ? " El cliente desconoció el pago: responde en " + pasarelaDe(p) + " lo antes posible." : "") +
      (eliminado(p) && !dev && !p.pago_prueba ? " El pedido está eliminado: si corresponde, haz la devolución desde " + pasarelaDe(p) + "." : "") + "</div>";
  }
  // La función «pagos» deja en las notas una línea con el pago. Como la pasarela y
  // el N.° de operación ya salen en avisoPagoWeb, de esa línea solo se muestra lo
  // que agrega (medio de pago, etc.). Las advertencias y otros pagos quedan tal cual.
  const LINEA_PAGO = /^(?:PEDIDO DE PRUEBA: no es una venta real, no lo prepares\. )?(?:Pagado en línea con (?:Flow|Mercado Pago)\.|Pagó (\$[\d.]+) con el link de pago \((?:Flow|Mercado Pago)\)\.) (?:Operación Nº|Orden) ([^\s().]+)(?: \((.+)\))?\.$/;
  const TIPOS_PAGO = { debit_card: "Tarjeta de débito", credit_card: "Tarjeta de crédito", prepaid_card: "Tarjeta de prepago", account_money: "Dinero en cuenta de Mercado Pago", bank_transfer: "Transferencia bancaria", ticket: "Pago en efectivo" };
  const MARCAS_PAGO = { master: "Mastercard", debmaster: "Mastercard", visa: "Visa", debvisa: "Visa", amex: "American Express", diners: "Diners Club", magna: "Magna", redcompra: "Redcompra", webpay: "Webpay" };
  function medioDePago(t) {
    const [tipo, ...resto] = String(t || "").trim().split(/\s+/);
    if (!TIPOS_PAGO[tipo]) return String(t || "").trim();   // Flow ya manda el nombre
    const id = resto.join(" ");
    return TIPOS_PAGO[tipo] + (/_card$/.test(tipo) && id ? " " + (MARCAS_PAGO[id] || id) : "");
  }
  function notasDe(p) {
    let pago = null;
    const notas = String(p.notas || "").split(/\r?\n/).filter((l) => {
      const x = p.pago_id && !pago ? LINEA_PAGO.exec(l.trim()) : null;
      if (!x || (x[2] !== p.pago_id && x[2] !== operacionDe(p))) return true;
      pago = { link: x[1] || "", medio: medioDePago(x[3]) };
      return false;
    }).join("\n").trim();
    return { pago, notas };
  }
  // Datos del pago que no están en el cuadro de arriba.
  function detallePago(pago, p) {
    if (!pago) return "";
    const f = (k, v) => (v ? "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>" : "");
    return '<dl class="tl-aviso tl-desglose tl-pago-det">' + f("Medio de pago", esc(pago.medio)) +
      f("Cómo pagó", pago.link ? "Con link de pago" : "En la página web") + f("Monto del pago", esc(pago.link)) +
      // En la página, el pedido se crea justo cuando se aprueba el pago (salvo que ya estuviera en el panel).
      f("Fecha del pago", !pago.link && p.creado && p.origen === "web" && !/Se unió a este pedido/.test(p.notas) ? esc(new Date(p.creado).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })) : "") + "</dl>";
  }
  // Boleta: se marca a mano en el pedido. Si se pagó completo en línea, el
  // comprobante que la pasarela manda al correo del cliente ya vale como boleta.
  const boletaEnLinea = (p) => !!p.pago_id && !p.pago_prueba && pagado(p) && !p.abono && p.pago_estado === "aprobado";
  const boletaEnviada = (p) => !!p.boleta_enviada || boletaEnLinea(p);
  const iconoBoleta = (p) => (boletaEnviada(p) ? '<i class="tl-bol" role="img" aria-label="Boleta enviada" title="Boleta enviada">' + IC.boleta + "</i>" : "");
  // Pedido solo de cursos online: no se retira ni se despacha, se envía el PDF.
  const esCurso = (it) => /^curso-\d+$/.test((it && it.slug) || "");
  const soloCursos = (p) => Array.isArray(p.items) && p.items.length > 0 && p.items.every(esCurso);
  const modalidad = (p) => (soloCursos(p) ? "Enviar PDF" : p.entrega === "delivery" ? "Despacho" : "Retiro");
  // Estado del pago para el ícono: pagado, abonado (pagó una parte) o no pagado.
  const estadoPago = (p) => (pagado(p) ? "pagado" : (p.abono || 0) > 0 ? "abonado" : "nopagado");
  const PAGO_TXT = { pagado: "Pagado", abonado: "Abonado", nopagado: "No pagado" };
  const iconoPago = (p) => {
    const e = estadoPago(p);
    return '<i class="tl-pi tl-pi--' + e + '" title="' + PAGO_TXT[e] + '" aria-label="' + PAGO_TXT[e] + '"></i>';
  };

  function itemPedido(p, conFecha) {
    const d = desdeIso(p.fecha_entrega);
    const sub = [hora(p.hora_entrega), p.producto, modalidad(p)].filter(Boolean).join(" · ");
    return '<li><button type="button" class="tl-item ' + claseFila(p) + '" data-acc="ver-pedido" data-id="' + p.id + '">' +
      (conFecha ? '<span class="tl-fecha-chip"><b>' + d.getDate() + "</b><small>" + esc(d.toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" : "") +
      '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) +
      (p.origen === "web" ? ' <span class="tl-web' + (p.web_revisado === false ? " tl-web--nuevo" : "") + '">' + (p.web_revisado === false ? "Nuevo · web" : "Web") + "</span>" : "") +
      '</span><span class="tl-item-sub">' + esc(sub) + "</span></span>" +
      '<span class="tl-item-der">' + chipEstado(p.estado) +
      (p.estado !== "cancelado" ? '<small class="tl-item-sub tl-item-pago">' + iconoPago(p) + (PAGO_WEB[p.pago_estado] ? esc(PAGO_WEB[p.pago_estado]) : pagado(p) ? '<span class="tl-pos">Pagado</span>' : saldo(p) ? "Debe " + plata(saldo(p)) : "Pago pendiente") + iconoBoleta(p) + "</small>" : "") +
      "</span></button></li>";
  }

  // Costo del despacho de un pedido. Si el pedido web entró con el despacho sumado
  // en el total pero sin su casilla (supabase.sql sin actualizar), se reconoce por la diferencia.
  function costoDespachoDe(p) {
    if (p.entrega !== "delivery") return 0;
    if (p.costo_despacho) return p.costo_despacho;
    if (p.origen !== "web" || !Array.isArray(p.items) || !p.items.length) return 0;
    const tarifa = DESP.tarifa(DESP.comunaDe(p.direccion));
    const sub = p.items.reduce((s, it) => s + (it.precio || 0) * (it.cantidad || 1), 0);
    return tarifa && (p.total || 0) - (sub - (p.descuento || 0)) === tarifa ? tarifa : 0;
  }

  /* ------------------------------------------------------------------
     COMPROBANTE para el cliente: se dibuja en este equipo (no se sube a
     ninguna parte) y se descarga o comparte como imagen o PDF.
     ------------------------------------------------------------------ */
  function datosComprobante(p) {
    const items = Array.isArray(p.items) && p.items.length ? p.items : [{ nombre: p.producto, cantidad: 1, precio: 0 }];
    const sub = items.reduce((s, it) => s + (it.precio || 0) * (it.cantidad || 1), 0);
    const envio = costoDespachoDe(p), desc = p.descuento || 0, total = p.total || 0;
    const porEvaluar = p.entrega === "delivery" && !envio && !pagado(p);
    const lineas = [];
    if (sub) {
      if (desc || envio || porEvaluar || sub !== total) lineas.push(["Productos", plata(sub)]);
      if (desc) lineas.push(["Descuento" + (p.cupon ? " (cupón " + p.cupon + ")" : ""), "−" + plata(desc)]);
    }
    if (envio) lineas.push(["Despacho" + (DESP.comunaDe(p.direccion) ? " a " + DESP.comunaDe(p.direccion) : ""), plata(envio)]);
    if (porEvaluar) lineas.push(["Despacho", "Por confirmar"]);
    const ajuste = sub ? total - (sub - desc + envio) : 0;
    if (ajuste) lineas.push([ajuste < 0 ? "Descuento especial" : "Ajuste de precio", (ajuste < 0 ? "−" : "") + plata(Math.abs(ajuste))]);
    const abono = pagado(p) ? 0 : p.abono || 0;
    if (abono) { lineas.push(["Total del pedido", plata(total)]); lineas.push(["Abono recibido", "−" + plata(abono)]); }
    const final = pagado(p) ? ["Pagado", plata(total)] : [(abono ? "Saldo por pagar" : "Total a pagar") + (porEvaluar ? " (sin despacho)" : ""), total ? plata(saldo(p)) : "Por confirmar"];
    return { items, lineas, final, porEvaluar };
  }
  async function dibujarComprobante(p) {
    const W = 1080, X = 72, D = W - X, T = '"Fraunces", Georgia, serif', S = '"Work Sans", system-ui, sans-serif';
    const d = datosComprobante(p);
    try { await Promise.all(["600 40px " + T, "italic 600 40px " + T, "400 30px " + S, "600 30px " + S, "700 30px " + S].map((x) => document.fonts.load(x, "Ñá$1"))); } catch (e) { /* letra del equipo */ }
    const logo = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = "../img/logo-icon.png"; });
    const c = document.createElement("canvas");
    c.width = W; c.height = 10;
    const cx = c.getContext("2d");
    const partir = (texto, max) => {
      const out = [];
      String(texto || "").split(/\n/).forEach((parrafo) => {
        let l = "";
        parrafo.split(/[ \t]+/).filter(Boolean).forEach((pal) => {
          while (cx.measureText(pal).width > max) {   // palabra más larga que la línea
            let n = pal.length;
            while (n > 1 && cx.measureText(pal.slice(0, n)).width > max) n--;
            if (l) { out.push(l); l = ""; }
            out.push(pal.slice(0, n)); pal = pal.slice(n);
          }
          if (l && cx.measureText(l + " " + pal).width > max) { out.push(l); l = pal; } else l = l ? l + " " + pal : pal;
        });
        if (l) out.push(l);
      });
      return out;
    };
    const texto = (t, x, y, font, color, lado) => { cx.font = font; cx.fillStyle = color; cx.textAlign = lado || "left"; cx.fillText(t, x, y); };
    const bloque = (t, x, y, max, font, color, alto) => { cx.font = font; partir(t, max).forEach((l) => { texto(l, x, y, font, color); y += alto; }); return y; };
    const raya = (y, color) => { cx.strokeStyle = color; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X, y); cx.lineTo(D, y); cx.stroke(); };
    const CAFE = "#28110A", SUAVE = "#7A6650", ORO = "#D9A94F";
    function pintar() {
      cx.textBaseline = "alphabetic";
      cx.fillStyle = "#FFFDF7"; cx.fillRect(0, 0, W, c.height);
      cx.fillStyle = CAFE; cx.fillRect(0, 0, W, 232);
      cx.fillStyle = ORO; cx.fillRect(0, 232, W, 6);
      if (logo) {
        cx.save(); cx.beginPath(); cx.arc(X + 72, 116, 72, 0, Math.PI * 2); cx.clip(); cx.drawImage(logo, X, 44, 144, 144); cx.restore();
        cx.strokeStyle = ORO; cx.lineWidth = 4; cx.beginPath(); cx.arc(X + 72, 116, 72, 0, Math.PI * 2); cx.stroke();
      }
      texto("Gus Cake", X + 176, 112, "italic 600 60px " + T, "#FBF1D3");
      texto("Comprobante de pedido", X + 176, 160, "400 31px " + S, "#F0D9A0");
      const hoy = new Date();
      texto(pad(hoy.getDate()) + "-" + pad(hoy.getMonth() + 1) + "-" + hoy.getFullYear(), D, 160, "400 31px " + S, "#F0D9A0", "right");
      let y = 306;
      const col = (W - X * 2 - 40) / 2, x2 = X + col + 40;
      const dato = (t, v, x, y0, max) => { texto(t.toUpperCase(), x, y0, "600 22px " + S, SUAVE); return bloque(v, x, y0 + 40, max, "600 32px " + S, CAFE, 42); };
      const a = dato("Cliente", p.cliente, X, y, col);
      const f = fechaLarga(p.fecha_entrega);
      const b = dato("Entrega", f.charAt(0).toUpperCase() + f.slice(1) + (p.hora_entrega ? ", " + hora(p.hora_entrega) + "\u00a0h" : ""), x2, y, col);
      y = Math.max(a, b) + 22;
      // N.° de operación: el mismo que ve el cliente en el comprobante de Mercado Pago.
      const op = p.pago_estado === "devuelto" || p.pago_estado === "contracargo" ? "" : operacionDe(p);
      if (p.entrega === "delivery") {
        y = dato("Despacho a domicilio", p.direccion || "Dirección por confirmar", X, y, D - X);
        if (op) y = dato("N.° de operación " + pasarelaDe(p), op, X, y + 22, D - X);
      } else {
        const izq = dato("Modalidad", soloCursos(p) ? "Archivo PDF por WhatsApp" : "Retiro en tienda", X, y, col);
        y = op ? Math.max(izq, dato("N.° de operación", op, x2, y, col)) : izq;
      }
      y += 6;
      raya(y, "#E6D9BF"); y += 58;
      texto("Tu pedido", X, y, "600 40px " + T, CAFE); y += 56;
      d.items.forEach((it) => {
        const cant = it.cantidad || 1;
        texto(cant + "×", X, y, "700 31px " + S, "#B8862F");
        if (it.precio) texto(plata(it.precio * cant), D, y, "600 31px " + S, CAFE, "right");
        let yy = bloque(it.nombre, X + 76, y, 620, "600 31px " + S, CAFE, 40);
        const sub = [it.opcion && !/^precio único$/i.test(it.opcion) ? it.opcion : "", cant > 1 && it.precio ? plata(it.precio) + " c/u" : ""].filter(Boolean).join(" · ");
        if (sub) yy = bloque(sub, X + 76, yy, 620, "400 26px " + S, SUAVE, 35);
        if (it.nota) yy = bloque(it.nota, X + 76, yy, 620, "400 26px " + S, SUAVE, 35);
        y = yy + 20;
      });
      if (p.detalle && p.origen !== "web") { texto("DETALLE", X, y + 6, "600 22px " + S, SUAVE); y = bloque(p.detalle, X, y + 44, D - X, "400 28px " + S, CAFE, 38) + 14; }
      if (d.lineas.length) {
        raya(y - 8, "#E6D9BF"); y += 44;
        d.lineas.forEach((l) => { texto(l[0], X, y, "400 30px " + S, SUAVE); texto(l[1], D, y, "600 30px " + S, CAFE, "right"); y += 48; });
      }
      y += 2;
      cx.fillStyle = pagado(p) ? "#2F7D4F" : CAFE;
      cx.beginPath(); if (cx.roundRect) cx.roundRect(X, y, D - X, 124, 24); else cx.rect(X, y, D - X, 124); cx.fill();
      texto(d.final[0], X + 36, y + 75, "600 34px " + S, "#FBF1D3");
      texto(d.final[1], D - 36, y + 80, "700 " + (d.final[1].length > 11 ? 38 : 54) + "px " + S, pagado(p) ? "#fff" : "#FFE38A", "right");
      y += 172;
      if (d.porEvaluar) y = bloque("El valor del despacho aún no está incluido: te lo confirmaremos por WhatsApp.", X, y, D - X, "600 27px " + S, "#C26A1B", 37) + 12;
      raya(y - 8, "#E6D9BF"); y += 40;
      texto("¡Gracias por preferir Gus Cake!", X, y, "italic 600 31px " + T, CAFE);
      y += 42;
      texto("guscake.cl · WhatsApp +56 9 2067 9622", X, y, "400 26px " + S, SUAVE); y += 38;
      texto("Resumen de tu pedido. No reemplaza la boleta.", X, y, "400 23px " + S, SUAVE);
      return y + 44;
    }
    c.height = Math.ceil(pintar());   // la primera pasada mide el alto; la segunda dibuja
    pintar();
    return c;
  }
  // PDF de una página con el comprobante (sin librerías externas).
  function pdfDeImagen(jpg, w, h) {
    const PW = 595, PH = Math.round(595 * h / w), enc = new TextEncoder(), partes = [], pos = [];
    let largo = 0;
    const poner = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; partes.push(b); largo += b.length; };
    const obj = (n, x) => { pos[n] = largo; poner(n + " 0 obj\n" + x); };
    const dibujo = "q " + PW + " 0 0 " + PH + " 0 0 cm /F Do Q";
    poner("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PW + " " + PH + "] /Resources << /XObject << /F 5 0 R >> >> /Contents 4 0 R >>\nendobj\n");
    obj(4, "<< /Length " + dibujo.length + " >>\nstream\n" + dibujo + "\nendstream\nendobj\n");
    obj(5, "<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n");
    poner(jpg); poner("\nendstream\nendobj\n");
    const xref = largo;
    poner("xref\n0 6\n0000000000 65535 f \n" + [1, 2, 3, 4, 5].map((n) => String(pos[n]).padStart(10, "0") + " 00000 n \n").join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(partes, { type: "application/pdf" });
  }
  async function verComprobante(p) {
    const m = abrirModal({ titulo: "Comprobante", html: '<div data-cuerpo><p class="tl-comp-ayuda"><span class="tl-spinner" aria-hidden="true"></span> Preparando el comprobante…</p></div>' });
    const caja = m.el.querySelector("[data-cuerpo]");
    let archivos;
    try {
      const c = await dibujarComprobante(p);
      const blob = (tipo, q) => new Promise((r, no) => c.toBlob((b) => (b ? r(b) : no({ message: "No se pudo crear el comprobante." })), tipo, q));
      const png = await blob("image/png");
      const pdf = pdfDeImagen(new Uint8Array(await (await blob("image/jpeg", 0.93)).arrayBuffer()), c.width, c.height);
      const base = "comprobante-guscake-" + ([p.id, normNombre(p.cliente).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()].filter(Boolean).join("-") || "pedido").slice(0, 60);
      archivos = { imagen: new File([png], base + ".png", { type: "image/png" }), pdf: new File([pdf], base + ".pdf", { type: "application/pdf" }) };
    } catch (ex) { caja.innerHTML = '<div class="tl-error">' + esc(errMsg(ex)) + "</div>"; return; }
    if (!m.el.isConnected) return;
    const vista = URL.createObjectURL(archivos.imagen);
    const puede = (a) => { try { return !!(navigator.canShare && navigator.canShare({ files: [a] })); } catch (e) { return false; } };
    const puedeCopiar = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
    const wa = numeroWhatsApp(p.telefono), fin = datosComprobante(p).final;
    const msg = "Hola " + p.cliente + ", te enviamos el comprobante de tu pedido en Gus Cake para el " + fechaLarga(p.fecha_entrega) + ". " + fin[0] + ": " + fin[1] + ".";
    let formato = "imagen";
    caja.innerHTML =
      '<div class="tl-comp-vista"><img src="' + vista + '" alt="Vista previa del comprobante"></div>' +
      '<div class="tl-tabs tl-comp-formato" role="group" aria-label="Formato"><button type="button" class="is-activo" data-formato="imagen" aria-pressed="true">Imagen</button><button type="button" data-formato="pdf" aria-pressed="false">PDF</button></div>' +
      '<div class="tl-comp-acc">' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="compartir">Compartir</button>' +
      '<button type="button" class="tl-btn tl-btn--pri" data-acc="descargar"></button>' +
      '<button type="button" class="tl-btn tl-btn--sec" data-acc="copiar">Copiar imagen</button>' +
      (wa ? '<a class="tl-btn tl-btn--sec" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">' + IC.whatsapp + "Abrir WhatsApp</a>" : "") + "</div>" +
      (puedeCopiar ? '<p class="tl-comp-ayuda">En WhatsApp Web: pulsa «Copiar imagen», abre el chat y pégala con Ctrl + V.</p>' : "");
    const boton = (a) => caja.querySelector("[data-acc=" + a + "]");
    const ajustar = () => {
      caja.querySelectorAll("[data-formato]").forEach((b) => { const si = b.dataset.formato === formato; b.classList.toggle("is-activo", si); b.setAttribute("aria-pressed", String(si)); });
      boton("descargar").textContent = formato === "pdf" ? "Descargar PDF" : "Descargar imagen";
      boton("compartir").hidden = !puede(archivos[formato]);
      boton("copiar").hidden = !puedeCopiar || formato !== "imagen";
    };
    ajustar();
    caja.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-formato]");
      if (t) { formato = t.dataset.formato; return ajustar(); }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const archivo = archivos[formato];
      if (b.dataset.acc === "descargar") {
        const url = URL.createObjectURL(archivo), a = document.createElement("a");
        a.href = url; a.download = archivo.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        toast(formato === "pdf" ? "PDF descargado" : "Imagen descargada");
      }
      if (b.dataset.acc === "compartir") {
        try { await navigator.share({ files: [archivo] }); }
        catch (ex) { if (!ex || ex.name !== "AbortError") toast("No se pudo compartir. Descárgalo y envíalo desde WhatsApp.", true); }
      }
      if (b.dataset.acc === "copiar") {
        try { await navigator.clipboard.write([new ClipboardItem({ "image/png": archivos.imagen })]); toast("Imagen copiada: pégala con Ctrl + V"); }
        catch (ex) { toast("No se pudo copiar. Usa «Descargar imagen».", true); }
      }
    });
    const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); URL.revokeObjectURL(vista); } });
    obs.observe($modalRoot, { childList: true });
  }

  function numeroWhatsApp(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.length === 9 && d[0] === "9") d = "56" + d;
    else if (d.length === 8) d = "569" + d;
    return d;
  }

  // La ficha queda abierta al cambiar el estado, el pago o la boleta: se vuelve a dibujar
  // en el mismo lugar y la pantalla de atrás se pone al día cuando la persona la cierra.
  function verPedido(p, alCambiar) {
    const cuerpo = () => {
    const wa = numeroWhatsApp(p.telefono);
    const msg = soloCursos(p) ? "Hola " + p.cliente + ", te escribimos de Gus Cake. ¡Gracias por comprar " + p.items.map((it) => it.nombre).join(" y ") + "! Te enviamos el PDF por aquí."
      : "Hola " + p.cliente + ", te escribimos de Gus Cake por tu pedido de " + p.producto + " para el " + fechaLarga(p.fecha_entrega) + (p.hora_entrega ? " a las " + hora(p.hora_entrega) : "") + ".";
    const fila = (k, v) => (v ? "<div><dt>" + k + "</dt><dd style=\"font-family:var(--f-texto);font-weight:600;text-align:right\">" + v + "</dd></div>" : "");
    const esDespacho = p.entrega === "delivery";
    const { pago: pagoWeb, notas } = notasDe(p);
    return '<div class="tl-ficha-chips">' + chipEstado(p.estado) + chipPago(p) + (boletaEnviada(p) ? '<span class="tl-pago tl-bol-chip">' + iconoBoleta(p) + "Boleta enviada</span>" : "") + (p.origen === "web" ? '<span class="tl-web">Pedido web</span>' : "") + "</div>" +
        (eliminado(p)
          ? '<div class="tl-aviso tl-elim-aviso"><strong>🗂️ Pedido eliminado: ' + esc(motivoEliminado(p)) + ".</strong> " +
            (p.eliminado_en ? "Lo eliminó " + esc(p.eliminado_por || "el equipo") + " el " + esc(new Date(p.eliminado_en).toLocaleString("es-CL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })) + ". " : "") +
            (p.eliminado_nota ? '<span class="tl-elim-nota">«' + esc(p.eliminado_nota) + "»</span>" : "") +
            "Queda como respaldo y no se suma en los totales.</div>"
          : "") +
        (p.origen === "web" && p.web_revisado === false && !eliminado(p)
          ? '<div class="tl-web-aviso"><strong>🛒 Pedido recibido desde la página web.</strong> ' + (p.pago_id ? "Revisa el pago, acuerda la hora con el cliente por WhatsApp y márcalo como revisado." : "Confírmalo con el cliente por WhatsApp, completa lo que falte (hora, abono) y márcalo como revisado.") +
            '<button type="button" class="tl-btn tl-btn--oro tl-btn--sm tl-btn--full" data-acc="revisado" style="margin-top:10px">✓ Marcar como revisado</button></div>'
          : "") +
        seccion(IC.perfil, "Cliente",
          '<dl class="tl-desglose">' + fila("Teléfono", esc(p.telefono) || "Sin teléfono") + "</dl>" +
          '<div class="tl-cli-conocido" data-cli-hist hidden></div>',
          wa ? '<a class="tl-sec-btn tl-sec-btn--wa" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">' + IC.whatsapp + "WhatsApp</a>" : "") +
        seccion(IC.inventario, "Productos",
          (Array.isArray(p.items) && p.items.length
            ? '<div class="tl-ver-items"><ul>' + p.items.map((it) =>
                '<li><span class="tl-ver-cant">' + (it.cantidad || 1) + '×</span><span class="tl-ver-nom">' + esc(it.nombre) + (it.opcion && !/^precio único$/i.test(it.opcion) ? " <small>" + esc(it.opcion) + "</small>" : "") +
                (it.nota ? '<em>' + esc(it.nota) + "</em>" : "") + "</span>" + '<span class="tl-ver-precio tl-num">' + (it.precio ? plata(it.precio * (it.cantidad || 1)) : "") + "</span></li>").join("") + "</ul></div>"
            : '<p class="tl-ver-texto">' + esc(p.producto) + "</p>") +
          (p.detalle ? '<div class="tl-aviso"><strong>Detalle:</strong> ' + esc(p.detalle) + "</div>" : "")) +
        seccion(IC.entregado, "Entrega",
          '<dl class="tl-desglose">' +
          fila("Fecha", esc(fechaLarga(p.fecha_entrega)) + (p.hora_entrega ? " · " + esc(hora(p.hora_entrega)) : "")) +
          fila("Modalidad", soloCursos(p) ? "Archivo PDF por WhatsApp" : esDespacho ? "Despacho a domicilio" : "Retiro en tienda") +
          fila("Dirección", esc(p.direccion)) + "</dl>" +
          (esDespacho && (p.direccion || p.lat != null)
            ? (p.lat != null ? '<div class="tl-mapa" id="pd-ver-mapa"></div>' : '<div class="tl-aviso">Esta dirección no tiene pin en el mapa. Edita el pedido y pulsa «Ubicar».</div>') +
              '<div class="tl-modal-acciones"><a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceGoogleMaps(p)) + '">Google Maps</a>' +
              '<a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceWaze(p)) + '">Waze</a></div>'
            : "") +
          (eliminado(p) ? "" : '<div class="tl-campo"><span>Cambiar estado</span><div class="tl-estados">' +
            Object.keys(ESTADOS).map((e) => '<button type="button" class="tl-btn tl-btn--sm tl-est--' + e + '" data-estado="' + e + '" aria-pressed="' + (ESTADOS[e] === estadoTxt(p)) + '">' + (ICONO_ESTADO[e] || "") + ESTADOS[e] + "</button>").join("") +
            "</div></div>")) +
        seccion(IC.cobro, "Pago",
          '<dl class="tl-desglose">' +
          (p.cupon ? fila("Cupón", esc(p.cupon) + (p.descuento ? " · −" + plata(p.descuento) : "")) : "") +
          (esDespacho ? "<div><dt>Despacho</dt><dd>" + (costoDespachoDe(p) ? plata(costoDespachoDe(p)) : "Por evaluar") + "</dd></div>" : "") +
          "<div><dt>Total</dt><dd>" + plata(p.total) + "</dd></div>" +
          (p.motivo_total ? '<div class="tl-ver-motivo"><dt>Total cambiado a mano</dt><dd>' + esc(p.motivo_total) + "</dd></div>" : "") +
          (p.abono && !pagado(p) ? "<div><dt>Abono</dt><dd>" + plata(p.abono) + "</dd></div>" : "") +
          "<div><dt>Por cobrar</dt><dd class=\"" + (saldo(p) ? "tl-neg" : "tl-pos") + "\">" + (pagado(p) ? "Pagado" : plata(saldo(p))) + "</dd></div>" +
          // La boleta va como un dato más del pedido, con su botón pequeño al lado
          (eliminado(p) || !puedeEditar("pedidos") ? ""
            : '<div class="tl-ver-boleta"><dt>Boleta</dt><dd>' +
              (p.boleta_enviada ? '<span class="tl-pos">Enviada</span><button type="button" class="tl-bol-btn" data-acc="boleta" aria-label="Quitar marca de boleta enviada">Quitar</button>'
                : boletaEnLinea(p) ? '<span class="tl-pos">La envió ' + pasarelaDe(p) + "</span>"
                  : '<button type="button" class="tl-bol-btn" data-acc="boleta" aria-label="Marcar boleta enviada">' + IC.boleta + "Marcar enviada</button>") + "</dd></div>") +
          "</dl>" +
          avisoPagoWeb(p) + detallePago(pagoWeb, p) +
          (esDespacho && !costoDespachoDe(p) && !pagado(p) && abierto(p)
            ? '<div class="tl-aviso tl-aviso-envio"><strong>🚚 Despacho por evaluar.</strong> ' + (DESP.comunaDe(p.direccion)
              ? "La tarifa a " + esc(DESP.comunaDe(p.direccion)) + " es " + plata(DESP.tarifa(DESP.comunaDe(p.direccion))) + "."
              : "Esta comuna no tiene tarifa: acuerda el valor con el cliente.") + ' Pulsa <strong>Editar</strong> y agrégalo para que se sume al total.</div>' : "") +
          '<div class="tl-ver-fila"><button type="button" class="tl-btn tl-btn--full tl-btn--sm tl-btn--sec" data-acc="comprobante">Comprobante</button>' +
          (!eliminado(p) && saldo(p) && puedeEditar("pedidos") ? '<button type="button" class="tl-btn tl-btn--sec tl-ver-link" data-acc="link" title="Enviar link de pago" aria-label="Enviar link de pago">' + IC.enlace + "</button>" : "") + "</div>" +
          (eliminado(p) ? "" : '<button type="button" class="tl-btn tl-btn--full tl-btn--sm ' + (pagado(p) ? "tl-btn--sec" : "tl-btn--oro") + '" data-acc="pago">' +
          (pagado(p) ? "Marcar pago como pendiente" : "✓ Marcar como pagado") + "</button>")) +
        (notas ? seccion(IC.lapiz, "Notas internas", '<p class="tl-ver-texto">' + esc(notas) + "</p>") : "") +
        '<div class="tl-modal-acciones tl-ver-acc">' +
        (eliminado(p) ? '<button type="button" class="tl-btn tl-btn--pri" data-acc="restaurar">↩ Restaurar pedido</button><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cerrar</button></div>'
          : '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" +
            '<button type="button" class="tl-btn tl-btn--editar" data-acc="editar">' + IC.lapiz + 'Editar</button><button type="button" class="tl-btn tl-btn--pri" data-cerrar>Cerrar</button></div>');
    };
    let cambiado = false;
    const m = abrirModal({
      titulo: p.cliente, clase: "tl-ver-sec", fija: true, html: '<div class="tl-ficha" data-ficha>' + cuerpo() + "</div>",
      alCerrar: () => { if (cambiado) alCambiar(); },
    });
    const completar = () => {
    const $mapa = m.el.querySelector("#pd-ver-mapa");
    if ($mapa) crearMapa($mapa, p.lat, p.lng, false);
    // ¿Es un cliente que vuelve a comprar?
    clientesConocidos().then((l) => {
      const c = clienteDe(l, p.cliente, p.telefono);
      const prev = c ? c.pedidos.filter((x) => String(x.id) !== String(p.id) && x.fecha_entrega <= p.fecha_entrega) : [];
      const caja = m.el.querySelector("[data-cli-hist]");
      if (caja && prev.length) { caja.textContent = textoConocido(c, prev); caja.hidden = false; }
    }).catch(() => {});
    };
    completar();
    // Guarda un cambio y muestra la ficha al día, sin cerrarla ni mover la pantalla.
    const guardar = async (b, cambios, aviso) => {
      const igual = b.dataset.estado ? '[data-estado="' + b.dataset.estado + '"]' : '[data-acc="' + b.dataset.acc + '"]';
      await conBoton(b, () => api.actualizar("pedidos", p.id, cambios));
      Object.assign(p, cambios);
      cambiado = true;
      toast(aviso);
      const y = m.el.scrollTop;
      m.el.querySelector("[data-ficha]").innerHTML = cuerpo();
      completar();
      m.el.scrollTop = y;
      const foco = m.el.querySelector(igual);
      if (foco) foco.focus({ preventScroll: true });
    };
    m.el.addEventListener("click", async (e) => {
      const be = e.target.closest("[data-estado]");
      if (be && be.dataset.estado !== p.estado) {
        try {
          await guardar(be, { estado: be.dataset.estado }, "Estado: " + ESTADOS[be.dataset.estado]);
        } catch (ex) { toast(errMsg(ex), true); }
        return;
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "pago") {
        const nuevo = pagado(p) ? "pendiente" : "pagado";
        try {
          await guardar(b, { pago: nuevo }, nuevo === "pagado" ? "Pedido pagado" : "Pago pendiente");
        } catch (ex) { toast(errMsg(ex), true); }
      }
      if (b.dataset.acc === "boleta") {
        try {
          await guardar(b, { boleta_enviada: p.boleta_enviada ? null : new Date().toISOString() }, p.boleta_enviada ? "Marca de boleta quitada" : "Boleta enviada");
        } catch (ex) { toast(/boleta_enviada/.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado en Supabase para marcar las boletas." : errMsg(ex), true); }
        return;
      }
      if (b.dataset.acc === "revisado") {
        try {
          await guardar(b, { web_revisado: true }, "Pedido revisado");
        } catch (ex) { toast(errMsg(ex), true); }
      }
      if (b.dataset.acc === "comprobante") return verComprobante(p);
      if (b.dataset.acc === "link") return linkDePago(p, b);
      if (b.dataset.acc === "editar") { m.cerrar(); formPedido(p, null, alCambiar); }
      if (b.dataset.acc === "borrar") {
        eliminarPedido(p, () => { cambiado = true; m.cerrar(); });
      }
      if (b.dataset.acc === "restaurar") {
        try {
          await conBoton(b, () => api.actualizar("pedidos", p.id, { estado: ESTADOS[p.eliminado_estado] ? p.eliminado_estado : "pendiente", eliminado_motivo: "", eliminado_estado: "", eliminado_en: null, eliminado_por: "", ...(p.eliminado_nota && { eliminado_nota: "" }) }));
          toast("Pedido restaurado"); cambiado = true; m.cerrar();
        } catch (ex) { toast(errorEliminar(ex), true); }
      }
    });
  }

  // Prepara el link de Mercado Pago para lo que falta pagar. Lo crea la función
  // «pagos»; cuando el cliente paga, el pedido queda pagado solo.
  async function linkDePago(p, boton) {
    let r;
    try {
      r = await conBoton(boton, () => api.funcion("pagos", { accion: "link", pedido: p.id }));
      if (!r || !/^https:\/\//.test(r.url || "")) throw { message: "Acción desconocida" };
    } catch (ex) {
      const t = (ex && ex.message) || "";
      return toast(t === "FUNCION_NO_INSTALADA" || /Acción desconocida/i.test(t) ? "Falta actualizar la función «pagos» en Supabase (guía, paso 16)." : errMsg(ex), true);
    }
    const wa = numeroWhatsApp(p.telefono), abono = p.abono || 0;
    const msg = "Hola " + p.cliente + " 👋 Tu pedido de Gus Cake para el " + fechaLarga(p.fecha_entrega) + " está aprobado.\n\n" +
      (abono ? "Saldo a pagar (ya descontado tu abono de " + plata(abono) + "): " : "Total a pagar: ") + "*" + plata(r.total) + "*\n\n" +
      "Paga aquí con Mercado Pago:\n" + r.url + "\n\nEl link dura " + r.horas + " horas. ¡Gracias!";
    const m = abrirModal({
      titulo: "Link de pago",
      html: '<div class="tl-link-monto"><span>' + (abono ? "Saldo por cobrar" : "Total por cobrar") + "</span><strong>" + plata(r.total) + "</strong><small>" + esc(p.cliente) + " · Pedido Nº " + esc(p.id) + "</small></div>" +
        (p.entrega === "delivery" && !costoDespachoDe(p) ? '<div class="tl-aviso tl-aviso-envio"><strong>🚚 El despacho no está incluido.</strong> Si vas a cobrarlo, edita el pedido y agrégalo antes de enviar el link.</div>' : "") +
        '<a class="tl-btn tl-btn--oro tl-btn--full" style="margin-top:14px" data-link-wa target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">' + IC.whatsapp + "Enviar por WhatsApp</a>" +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:10px" data-link-copiar>Copiar link</button>' +
        '<p class="tl-link-nota">' + (wa ? "" : "Este pedido no tiene teléfono: WhatsApp te pedirá elegir el contacto. ") + "Dura " + esc(r.horas) + " horas. Cuando el cliente pague, el pedido se marcará como pagado solo. Si cambias el total, envía un link nuevo.</p>",
    });
    m.el.querySelector("[data-link-copiar]").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(r.url); toast("Link copiado"); }
      catch (e) { window.prompt("Copia el link:", r.url); }
    });
  }

  const errorEliminar = (ex) => (/eliminado_/.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado en Supabase para eliminar o restaurar pedidos." : errMsg(ex));
  // Pregunta el motivo y pasa el pedido al respaldo (no se borra de la base).
  function eliminarPedido(p, alListo) {
    const opcion = (k, ico, ayuda) => '<button type="button" class="tl-elim-op" data-motivo-elim="' + k + '"><span aria-hidden="true">' + ico + "</span><span><strong>" + MOTIVOS_ELIMINAR[k] + "</strong><small>" + ayuda + "</small></span></button>";
    const m = abrirModal({
      titulo: "¿Por qué se elimina?",
      html: '<p class="tl-elim-txt">Pedido de <strong>' + esc(p.cliente) + "</strong>. Saldrá de la agenda y de los totales, pero queda guardado en «Pedidos eliminados».</p>" +
        (p.pago_id && !p.pago_prueba && !(p.pago_devuelto >= p.total) ? '<div class="tl-error" style="margin-bottom:12px"><strong>Este pedido se pagó en línea.</strong> Eliminarlo no devuelve el dinero: la devolución se hace en ' + pasarelaDe(p) + ".</div>" : "") +
        opcion("error", "✏️", "Se anotó mal, está repetido o era una prueba.") +
        opcion("cancelado", "🚫", "El cliente o GusCake canceló el pedido.") +
        '<button type="button" class="tl-elim-op" data-elim-otro aria-expanded="false" aria-controls="elim-otro"><span aria-hidden="true">📝</span><span><strong>' + MOTIVOS_ELIMINAR.otro + "</strong><small>Escribe tú la observación.</small></span></button>" +
        '<div class="tl-elim-otro" id="elim-otro" hidden><label class="tl-campo"><span>Observación</span><textarea class="tl-input" rows="3" maxlength="300" data-elim-nota placeholder="Ej.: El cliente cambió la fecha y hará otro pedido"></textarea></label>' +
        '<button type="button" class="tl-btn tl-btn--peligro tl-btn--full" data-motivo-elim="otro">Eliminar pedido</button></div>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" data-cerrar style="margin-top:6px">Volver sin eliminar</button>',
    });
    m.el.addEventListener("click", async (e) => {
      const otro = e.target.closest("[data-elim-otro]"), $nota = m.el.querySelector("[data-elim-nota]");
      if (otro) {
        const caja = m.el.querySelector(".tl-elim-otro");
        caja.hidden = !caja.hidden;
        otro.setAttribute("aria-expanded", String(!caja.hidden));
        if (!caja.hidden) { $nota.focus(); caja.scrollIntoView({ block: "nearest" }); }
        return;
      }
      const b = e.target.closest("[data-motivo-elim]");
      if (!b) return;
      const nota = b.dataset.motivoElim === "otro" ? $nota.value.trim() : "";
      if (b.dataset.motivoElim === "otro" && !nota) { $nota.focus(); return toast("Escribe la observación para eliminar el pedido", true); }
      const ops = m.el.querySelectorAll("[data-motivo-elim]");
      ops.forEach((x) => { x.disabled = true; });
      try {
        await api.actualizar("pedidos", p.id, {
          estado: "cancelado", eliminado_motivo: b.dataset.motivoElim, eliminado_estado: p.estado, eliminado_en: new Date().toISOString(),
          eliminado_por: String(S.perfil.nombre || S.perfil.email || (S.user && S.user.email) || "").slice(0, 80), ...(p.origen === "web" && { web_revisado: true }), ...((nota || p.eliminado_nota) && { eliminado_nota: nota }),
        });
        toast("Pedido eliminado: " + MOTIVOS_ELIMINAR[b.dataset.motivoElim].toLowerCase());
        m.cerrar(); alListo();
      } catch (ex) { ops.forEach((x) => { x.disabled = false; }); toast(errorEliminar(ex), true); }
    });
  }
  // Respaldo de los pedidos eliminados, con su motivo.
  async function verEliminados(alCambiar) {
    let lista;
    try { lista = await api.listar("pedidos", { filtros: [["estado", "eq", "cancelado"]], orden: ["-fecha_entrega"] }); } catch (ex) { return toast(errMsg(ex), true); }
    lista = lista.filter(eliminado).sort((a, b) => String(b.eliminado_en || b.fecha_entrega).localeCompare(String(a.eliminado_en || a.fecha_entrega)));
    let filtro = "";
    const m = abrirModal({ titulo: "Pedidos eliminados", html: "<div data-elim></div>" });
    const $e = m.el.querySelector("[data-elim]");
    const clave = (p) => (MOTIVOS_ELIMINAR[p.eliminado_motivo] ? p.eliminado_motivo : "cancelado");
    const pintar = () => {
      const l = lista.filter((p) => !filtro || clave(p) === filtro);
      $e.innerHTML = '<div class="tl-chips tl-chips--envolver" role="group" aria-label="Filtrar por motivo" style="margin-bottom:12px">' +
        [["", "Todos"], ["cancelado", "Cancelados"], ["error", "Errores de ingreso"], ["otro", "Otros"]].map(([k, t]) => '<button type="button" class="tl-chip' + (filtro === k ? " is-activo" : "") + '" data-filtro-elim="' + k + '" aria-pressed="' + (filtro === k) + '">' + t + " (" + lista.filter((p) => !k || clave(p) === k).length + ")</button>").join("") + "</div>" +
        (l.length ? '<ul class="tl-lista">' + l.slice(0, 200).map((p) => '<li><button type="button" class="tl-item" data-elim-id="' + p.id + '"><span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) +
          '</span><span class="tl-item-sub">' + esc(p.producto) + '</span><span class="tl-item-sub">' + esc("Entrega " + fechaCorta(p.fecha_entrega) + (p.eliminado_en ? " · eliminado el " + fechaCorta(iso(new Date(p.eliminado_en))) + (p.eliminado_por ? " por " + p.eliminado_por : "") : "")) + "</span>" + (p.eliminado_nota ? '<span class="tl-item-sub">«' + esc(p.eliminado_nota) + "»</span>" : "") + "</span>" +
          '<span class="tl-item-der"><span class="tl-elim-motivo tl-elim-motivo--' + clave(p) + '">' + esc(motivoEliminado(p)) + '</span><small class="tl-item-sub">' + plata(p.total) + "</small></span></button></li>").join("") + "</ul>"
          : '<div class="tl-vacio">No hay pedidos eliminados' + (filtro ? " por este motivo" : "") + ".</div>");
    };
    pintar();
    m.el.addEventListener("click", (e) => {
      const f = e.target.closest("[data-filtro-elim]");
      if (f) { filtro = f.dataset.filtroElim; return pintar(); }
      const b = e.target.closest("[data-elim-id]");
      const p = b && lista.find((x) => String(x.id) === b.dataset.elimId);
      if (p) { m.cerrar(); verPedido(p, alCambiar); }
    });
  }

  // Datos para el formulario de pedidos: productos de la vitrina, cupones y días
  // bloqueados. Se guardan unos segundos para abrir el formulario al tiro.
  let cacheCatalogo = null;
  async function cargarCatalogo(forzar) {
    if (!forzar && cacheCatalogo && Date.now() - cacheCatalogo.t < 30000) return cacheCatalogo;
    const [productos, categorias, cupones, bloqueos, ocultas, vitrina] = await Promise.all([
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
      api.listar("cupones").catch(() => null),
      api.leerContenido ? api.leerContenido("bloqueos").catch(() => null) : null,
      api.listar("categorias_ocultas").catch(() => null),
      api.leerContenido ? api.leerContenido("vitrina").catch(() => null) : null,
    ]);
    cargarCategorias(categorias);
    cacheCatalogo = { t: Date.now(), productos, cupones, bloqueos: bloqueos || [], apagadas: new Set((ocultas || []).map((c) => c.categoria)), vitrina: vitrina || [] };
    return cacheCatalogo;
  }
  // Lo que se puede vender al anotar un pedido, igual que en la vitrina: solo las
  // categorías encendidas y en temporada, en el mismo orden de la página. Las
  // categorías y productos nuevos aparecen solos. Devuelve [{ slug, nombre, productos }].
  const TEMPORADA_CAT = { navidad: "2026-12-24" };   // misma fecha que SEASON_DEADLINES en script.js
  const enTemporada = (pr) => { const h = pr.hasta || TEMPORADA_CAT[pr.categoria]; return !h || hoyIso() <= h; };
  // Orden de la vitrina, igual que en guscake.cl (aplicarOrdenVitrina y renderGrid en script.js): las
  // categorías como se dejaron en el panel y, dentro de cada una, el orden manual o de menor a mayor precio.
  const ES_PORCION = /^\s*(1\s+)?(porci[oó]n|trozo)(\s+de\s+torta)?\s*$/i;
  function precioVitrina(pr) {
    // La página ordena por el tamaño que viene elegido: el más barato que no sea una porción suelta.
    const ops = (pr.opciones || []).filter((o) => num(o.price) > 0).sort((a, b) => num(a.price) - num(b.price));
    const o = ops.find((x) => !ES_PORCION.test(x.label || "")) || ops[0];
    return o ? num(o.price) : Infinity;
  }
  function categoriasEnOrden(filas) {
    const base = Object.keys(CATEGORIAS_VITRINA);
    const lugar = (c) => { const k = (filas || []).findIndex((x) => x.categoria === c); return k > -1 ? k : 1000 + base.indexOf(c); };
    return base.slice().sort((a, b) => lugar(a) - lugar(b));
  }
  const esManual = (filas, c) => (filas || []).some((x) => x.categoria === c && /^s[ií]$/i.test(x.manual || ""));
  function productosEnOrden(lista, c, manual) {
    return lista.filter((p) => p.categoria === c).sort((a, b) => {
      const pa = precioVitrina(a), pb = precioVitrina(b);
      return (manual || pa === pb ? 0 : pa - pb) || (a.orden || 0) - (b.orden || 0) || a.id - b.id;
    });
  }
  function catalogoVenta(cat) {
    return categoriasEnOrden(cat.vitrina).filter((c) => !(cat.apagadas && cat.apagadas.has(c)))
      .map((c) => ({ slug: c, nombre: CATEGORIAS_VITRINA[c], productos: productosEnOrden(cat.productos.filter(enTemporada), c, esManual(cat.vitrina, c)) }))
      .filter((g) => g.productos.length);
  }
  // Sección de un pedido (formulario y detalle): título con ícono, línea divisoria y su botón.
  const seccion = (icono, titulo, cuerpo, boton) => '<section class="tl-sec"><div class="tl-sec-cab"><h3>' + icono + titulo + "</h3>" + (boton || "") + "</div>" + cuerpo + "</section>";
  // ¿Ese día está bloqueado? Devuelve la fila del bloqueo o null.
  function bloqueoDe(fecha, bloqueos) {
    return (bloqueos || []).find((b) => esIso(b.desde) && !/^no$/i.test(b.activo || "") && fecha >= b.desde && fecha <= (esIso(b.hasta) ? b.hasta : b.desde)) || null;
  }
  // Descuento de un cupón sobre un monto.
  function descuentoDe(c, monto) {
    if (!c || monto <= 0 || monto < (c.minimo || 0)) return 0;
    return c.tipo === "monto" ? Math.min(c.valor, monto) : Math.round(monto * c.valor / 100);
  }
  const cuponVigente = (c) => c && c.activo && !(c.desde && c.desde > hoyIso()) && !(c.hasta && c.hasta < hoyIso());
  const textoCupon = (c) => c.codigo + " · " + (c.tipo === "monto" ? plata(c.valor) : c.valor + "%") + (c.minimo ? " desde " + plata(c.minimo) : "");
  const resumenItems = (items) => items.map((it) => (it.cantidad > 1 ? it.cantidad + "× " : "") + it.nombre + (it.opcion && !/^precio único$/i.test(it.opcion) ? " (" + it.opcion + ")" : "")).join(", ");

  async function formPedido(p, fechaPorDefecto, alGuardar) {
    if (p) p = Object.assign({}, p, { costo_despacho: costoDespachoDe(p) });
    let cat;
    try { cat = await cargarCatalogo(); } catch (e) { cat = { productos: [], cupones: null, bloqueos: [] }; }
    const v = p || { fecha_entrega: fechaPorDefecto || hoyIso(), entrega: "retiro", estado: "pendiente", pago: "pendiente" };
    // Catálogo: cada producto con cada uno de sus tamaños.
    const grupos = catalogoVenta(cat);
    const CAT = [];
    grupos.forEach((g) => g.productos.forEach((pr) => (pr.opciones && pr.opciones.length ? pr.opciones : [{ label: "", price: 0 }]).forEach((o) => {
      CAT.push({ pid: pr.id, slug: pr.slug, nombre: pr.nombre, opcion: o.label || "", precio: num(o.price) || 0, categoria: g.slug, oculto: !pr.visible, agotado: !!pr.agotado || /^agotado$/i.test(pr.etiqueta || "") });
    })));
    // Los pedidos de la página traen el producto por su código: aquí se une con el del inventario.
    const pidDe = (it) => { if (it.pid != null || !it.slug) return it.pid; const pr = cat.productos.find((x) => x.slug === it.slug); return pr ? pr.id : null; };
    const idxDe = (it) => CAT.findIndex((c) => it.pid != null && String(c.pid) === String(it.pid) && c.opcion === (it.opcion || ""));
    let items = Array.isArray(v.items) && v.items.length
      ? v.items.map((it) => Object.assign({}, it, { pid: pidDe(it), cantidad: Math.max(1, Math.round(num(it.cantidad)) || 1), precio: Math.round(num(it.precio)) || 0, nuevo: pidDe(it) == null }))
      : v.producto ? [{ nombre: v.producto, precio: v.total || 0, cantidad: 1, nuevo: true, legado: true }] : [];
    const cupones = (cat.cupones || []).filter((c) => cuponVigente(c) || c.codigo === v.cupon);
    const tamano = (o) => (/^(precio único)?$/i.test(o || "") ? "" : o);
    // Producto elegido: su nombre y, si tiene varios tamaños, la lista para cambiarlo.
    const nombreItem = (it, i) => {
      const tams = i > -1 ? CAT.map((c, k) => [c, k]).filter(([c]) => String(c.pid) === String(it.pid)) : [];
      return '<span class="tl-it-titulo"><strong>' + esc(it.nombre) + "</strong>" +
        (tams.length > 1 ? "" : tamano(it.opcion) ? "<small>" + esc(it.opcion) + "</small>" : "") + (i === -1 ? "<small>(no está en la vitrina)</small>" : "") + "</span>" +
        (tams.length > 1 ? '<select class="tl-it-sel" data-f="sel" aria-label="Tamaño de ' + esc(it.nombre) + '">' + tams.map(([c, k]) => '<option value="' + k + '"' + (k === i ? " selected" : "") + ">" + esc((tamano(c.opcion) || "Único") + (c.precio ? " — " + plata(c.precio) : "")) + "</option>").join("") + "</select>" : "");
    };
    const catsSelect = (actual) => Object.keys(CATEGORIAS_VITRINA).map((k) => '<option value="' + esc(k) + '"' + (k === actual ? " selected" : "") + ">" + esc(CATEGORIAS_VITRINA[k]) + "</option>").join("");
    function filaItem(it, k) {
      const i = it.nuevo ? -1 : idxDe(it);
      return '<div class="tl-it' + (it.nuevo ? " tl-it--nuevo" : "") + '" data-k="' + k + '">' +
        '<div class="tl-it-fila">' +
        (it.nuevo
          ? '<span class="tl-it-badge">' + (it.legado ? "Producto" : it.slug === "placa" ? "Extra" : esCurso(it) ? "Curso" : "Nuevo") + '</span><input class="tl-it-nombre" data-f="nombre" placeholder="Nombre del producto" value="' + esc(it.nombre || "") + '" aria-label="Nombre del producto">'
          : nombreItem(it, i)) +
        '<div class="tl-cant" role="group" aria-label="Cantidad">' +
        '<button type="button" data-acc="it-menos" aria-label="Uno menos"' + (it.cantidad <= 1 ? " disabled" : "") + ">−</button>" +
        '<input data-f="cantidad" type="number" inputmode="numeric" min="1" max="999" value="' + (it.cantidad || 1) + '" aria-label="Cantidad">' +
        '<button type="button" data-acc="it-mas" aria-label="Uno más">+</button></div></div>' +
        '<div class="tl-it-fila tl-it-fila--2">' +
        '<label class="tl-it-precio"><span>$</span><input data-f="precio" type="number" inputmode="numeric" min="0" step="1" placeholder="Precio c/u" value="' + (it.precio || "") + '" aria-label="Precio por unidad"></label>' +
        '<input class="tl-it-nota" data-f="nota" placeholder="Observación (sabor, mensaje…)" value="' + esc(it.nota || "") + '" aria-label="Observación">' +
        '<strong class="tl-it-sub tl-num" data-sub>' + (it.precio ? plata(it.precio * (it.cantidad || 1)) : "") + "</strong>" +
        '<button type="button" class="tl-icono-btn tl-it-quitar" data-acc="it-quitar" aria-label="Quitar producto" title="Quitar">' + IC.basura + "</button></div>" +
        (it.nuevo && !it.legado && it.slug !== "placa" && !esCurso(it)
          ? '<div class="tl-it-guardar"><label><input type="checkbox" data-f="guardar"' + (it.guardar ? " checked" : "") + '> Guardarlo también en Productos (queda oculto en la vitrina)</label>' +
            '<select data-f="categoria" aria-label="Categoría"' + (it.guardar ? "" : " hidden") + ">" + catsSelect(it.categoria || "tortas") + "</select></div>"
          : "") +
        "</div>";
    }
    const sel = (nombre, opciones, actual) =>
      '<select name="' + nombre + '">' + Object.keys(opciones).map((k) => '<option value="' + k + '"' + (k === actual ? " selected" : "") + ">" + esc(opciones[k]) + "</option>").join("") + "</select>";
    const m = abrirModal({
      titulo: p ? "Editar pedido" : "Nuevo pedido",
      html:
        '<form class="tl-form" novalidate>' +
        seccion(IC.perfil, "Cliente",
        '<label class="tl-campo"><span>Nombre *</span><input name="cliente" value="' + esc(v.cliente) + '" autocomplete="off" required></label>' +
        '<label class="tl-campo"><span>Teléfono / WhatsApp</span><input name="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678" value="' + esc(v.telefono) + '"></label>' +
        "") +
        seccion(IC.inventario, "Productos",
        '<div class="tl-pk" data-pk></div>' +
        '<div class="tl-items" data-items></div>',
        '<button type="button" class="tl-sec-btn" data-acc="it-nuevo">' + IC.mas + "Producto nuevo</button>") +
        seccion(IC.entregado, "Entrega",
        '<div class="tl-fila"><label class="tl-campo"><span>Fecha de entrega *</span><input name="fecha_entrega" type="date" value="' + esc(v.fecha_entrega) + '" required></label>' +
        '<label class="tl-campo"><span>Hora</span><input name="hora_entrega" type="time" value="' + esc(hora(v.hora_entrega)) + '"></label></div>' +
        '<p class="tl-fecha-bloqueada" data-bloqueo hidden></p>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Retiro o despacho</span>' + sel("entrega", { retiro: "Retiro en tienda", delivery: "Despacho" }, v.entrega) + "</label>" +
        '<label class="tl-campo"><span>Estado del pedido</span>' + sel("estado", ESTADOS, ESTADOS[v.estado] ? v.estado : "pendiente") + "</label></div>" +
        '<div class="tl-campo" data-dir><div class="tl-fila tl-envio-fila"><label class="tl-campo"><span>Comuna de despacho</span><select name="comuna"><option value="">Elige la comuna…</option>' +
        DESP.COMUNAS.map((c) => '<option value="' + esc(c.nombre) + '">' + esc(c.nombre) + "</option>").join("") +
        '<option value="otra">Otra comuna (evaluar valor)</option></select></label>' +
        '<label class="tl-campo"><span>Costo del despacho ($)</span><input name="costo_despacho" type="number" inputmode="numeric" min="0" step="1" placeholder="Por evaluar" value="' + (v.costo_despacho || "") + '"></label></div>' +
        '<span>Dirección de despacho</span>' +
        '<div class="tl-dir-fila"><input name="direccion" placeholder="Calle 123, San Pedro de la Paz · Depto. 45" autocomplete="off" value="' + esc(v.direccion) + '">' +
        '<button type="button" class="tl-btn tl-btn--sec" data-acc="ubicar">Ubicar</button></div>' +
        '<div class="tl-mapa" id="pd-mapa"></div>' +
        '<small id="pd-geo">' + (v.lat != null ? "📍 Ubicación guardada. Arrastra el pin si necesitas corregirla." : "El pin aparece solo al escribir la dirección. También puedes tocar el mapa. Para agregar un depto. o referencia, escríbelo después de « · ».") + "</small>" +
        '<input type="hidden" name="lat" value="' + (v.lat != null ? v.lat : "") + '"><input type="hidden" name="lng" value="' + (v.lng != null ? v.lng : "") + '"></div>') +
        seccion(IC.lapiz, "Observaciones",
        '<label class="tl-campo"><span>Detalle para el cliente</span><textarea name="detalle" placeholder="Sabor, decoración, mensaje…">' + esc(v.detalle) + "</textarea></label>" +
        '<label class="tl-campo"><span>Notas internas</span><textarea name="notas" placeholder="Solo las ve el equipo">' + esc(v.notas) + "</textarea></label>") +
        seccion(IC.cobro, "Pago",
        (cupones.length ? '<label class="tl-campo"><span>Cupón de descuento</span><select name="cupon"><option value="">Sin cupón</option>' +
          cupones.map((c) => '<option value="' + esc(c.codigo) + '"' + (c.codigo === v.cupon ? " selected" : "") + ">" + esc(textoCupon(c)) + "</option>").join("") + "</select></label>" : "") +
        '<div class="tl-items-total" data-items-total aria-live="polite"></div>' +
        '<div class="tl-total-manual" data-manual hidden>' +
        '<label class="tl-campo"><span>Total que vas a cobrar ($)</span><input name="total" type="number" inputmode="numeric" min="0" step="1" value="' + (v.total || "") + '"></label>' +
        '<p class="tl-total-aviso" data-aviso-total hidden></p>' +
        '<label class="tl-campo" data-motivo hidden><span>Observación del cambio de precio *</span><textarea name="motivo_total" rows="2" placeholder="Ej.: precio especial por cliente frecuente, incluye vela…">' + esc(v.motivo_total) + "</textarea></label></div>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Estado de pago</span>' + sel("pago", PAGOS, v.pago || "pendiente") + "</label>" +
        '<label class="tl-campo" data-abono><span>Abono recibido ($)</span><input name="abono" type="number" inputmode="numeric" min="0" step="1" placeholder="Opcional" value="' + (v.abono || "") + '"></label></div>' +
        '<div class="tl-saldo-fila"><p class="tl-saldo-vivo" data-saldo aria-live="polite"></p>' +
        (p ? "" : '<button type="button" class="tl-saldo-link" data-con-link hidden title="Guarda el pedido y prepara el link de pago para enviarlo al cliente">' + IC.enlace + "Guardar y enviar link de pago</button>") + "</div>") +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button><button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div>' +
        "</form>",
    });
    const f = m.el.querySelector("form");
    // Clientes conocidos: al escribir nombre o teléfono avisa si ya compró antes.
    enlazarClientes(f, p);
    const dir = f.querySelector("[data-dir]");
    const geo = f.querySelector("#pd-geo");
    const abono = f.querySelector("[data-abono]");
    let mapa = null;
    let buscada = v.lat != null ? (v.direccion || "") : "";

    const fijar = (ll) => {
      f.lat.value = ll.lat.toFixed(6); f.lng.value = ll.lng.toFixed(6);
      geo.textContent = "📍 Pin marcado. Arrastra el pin si no quedó exacto.";
    };
    const verDir = () => {
      dir.hidden = f.entrega.value !== "delivery";
      if (!dir.hidden && !mapa) mapa = crearMapa(f.querySelector("#pd-mapa"), v.lat, v.lng, true, fijar);
      else if (!dir.hidden && mapa) mapa.refrescar();
    };
    const $saldo = f.querySelector("[data-saldo]");
    // El saldo por cobrar se recalcula mientras se escribe el total o el abono.
    const $conLink = f.querySelector("[data-con-link]");
    const verSaldo = () => {
      const t = totalFinal(), a = Math.max(0, Math.round(num(f.abono.value)));
      if (f.pago.value === "pagado") $saldo.innerHTML = t ? "Pagado completo: <strong>" + plata(t) + "</strong>" : "";
      else if (!t) $saldo.textContent = "";
      else if (a > t) $saldo.innerHTML = '<span class="tl-neg">El abono supera el total en ' + plata(a - t) + "</span>";
      else $saldo.innerHTML = (a ? "Abonado " + plata(a) + " · " : "") + "Saldo por cobrar: <strong>" + plata(t - a) + "</strong>";
      if ($conLink) $conLink.hidden = f.pago.value === "pagado" || t - a <= 0;
    };
    const verAbono = () => { abono.hidden = f.pago.value === "pagado"; verSaldo(); };
    // Comuna → costo automático. Un valor escrito a mano no se pisa, salvo que se elija otra comuna de la lista.
    f.comuna.value = v.entrega === "delivery" && v.direccion ? DESP.comunaDe(v.direccion) || "otra" : "";
    let comunaAntes = f.comuna.value;
    const cobrarComuna = (forzar) => {
      const actual = Math.round(num(f.costo_despacho.value)), tarifa = DESP.tarifa(f.comuna.value);
      if (forzar || !actual || actual === DESP.tarifa(comunaAntes)) f.costo_despacho.value = tarifa || "";
      comunaAntes = f.comuna.value;
      pintarTotal();
    };
    const detectarComuna = () => {
      const c = DESP.comunaDe(f.direccion.value);
      if (c && c !== f.comuna.value) { f.comuna.value = c; cobrarComuna(false); }
    };
    f.comuna.addEventListener("change", () => {
      cobrarComuna(true);
      if (f.comuna.value === "otra") f.costo_despacho.focus();
      else if (f.direccion.value.trim()) { f.direccion.value = DESP.conComuna(f.direccion.value, f.comuna.value); ubicar(false); }
    });
    f.direccion.addEventListener("change", () => {
      detectarComuna();
      if (DESP.tarifa(f.comuna.value)) f.direccion.value = DESP.conComuna(f.direccion.value, f.comuna.value);
    });
    f.entrega.addEventListener("change", () => { verDir(); if (esDespacho()) detectarComuna(); pintarTotal(); });
    f.pago.addEventListener("change", verAbono);
    f.abono.addEventListener("input", verSaldo);

    // ----- Productos del pedido -----
    const $items = f.querySelector("[data-items]");
    const $tot = f.querySelector("[data-items-total]");
    const cuponSel = () => (f.cupon ? cupones.find((c) => c.codigo === f.cupon.value) || null : null);
    const subtotal = () => items.reduce((s, it) => s + (it.precio || 0) * (it.cantidad || 1), 0);
    const esDespacho = () => f.entrega.value === "delivery";
    const costoDespacho = () => (esDespacho() ? Math.max(0, Math.round(num(f.costo_despacho.value))) : 0);
    // El cupón se calcula sobre los productos, sin la placa de chocolate (es un extra).
    const descuento = () => descuentoDe(cuponSel(), subtotal() - items.reduce((s, it) => s + (it.slug === "placa" ? (it.precio || 0) * (it.cantidad || 1) : 0), 0));
    const calculado = () => subtotal() - descuento() + costoDespacho();
    // El total se calcula solo. Si lo cambias a mano y no coincide, se pide una observación.
    let totalManual = !!p && Math.round(num(p.total)) !== calculado();
    const calcInicial = calculado();
    const totalFinal = () => (totalManual ? Math.max(0, Math.round(num(f.total.value))) : calculado());
    const $manual = f.querySelector("[data-manual]"), $aviso = f.querySelector("[data-aviso-total]"), $motivo = f.querySelector("[data-motivo]");
    // ¿Hay que exigir la observación? Solo si el total no coincide y algo cambió respecto de lo guardado.
    const exigeMotivo = () => totalManual && totalFinal() !== calculado() && !(p && totalFinal() === Math.round(num(p.total)) && calculado() === calcInicial && p.motivo_total);
    function pintarItems() {
      $items.innerHTML = items.length ? items.map(filaItem).join("") : '<p class="tl-items-vacio">Aún no agregas productos. Presiona una categoría para ver los suyos.</p>';
      pintarTotal();
    }
    // Categorías cerradas: al presionar una se despliegan sus productos debajo, y al tocar un producto se agrega.
    const $pk = f.querySelector("[data-pk]");
    let pkCat = "";
    const enPedido = (k) => items.reduce((s, it) => s + (!it.nuevo && idxDe(it) === k ? it.cantidad || 1 : 0), 0);
    function pintarPk() {
      $pk.innerHTML = grupos.length ? grupos.map((g) => '<div class="tl-pk-grupo' + (g.slug === pkCat ? " is-abierto" : "") + '">' +
        '<button type="button" class="tl-pk-cat" data-pk-cat="' + esc(g.slug) + '" aria-expanded="' + (g.slug === pkCat) + '"><span>' + esc(g.nombre) + '</span><i data-pk-total hidden></i><small>' + g.productos.length + (g.productos.length === 1 ? " producto" : " productos") + "</small>" + IC.abajo + "</button>" +
        (g.slug === pkCat ? '<ul class="tl-pk-lista" aria-label="' + esc(g.nombre) + '">' + g.productos.map((pr) => {
          const ops = CAT.map((c, k) => [c, k]).filter(([c]) => c.pid === pr.id);
          if (!ops.length) return "";
          const marca = ops[0][0].agotado ? "agotado" : ops[0][0].oculto ? "oculto en la página" : "";
          return '<li class="' + (ops.length === 1 ? "is-uno" : "") + '"><span class="tl-pk-nom">' + esc(pr.nombre) + (marca ? " <em>" + marca + "</em>" : "") + '</span><span class="tl-pk-ops">' + ops.map(([c, k]) =>
            '<button type="button" class="tl-pk-op" data-pk-add="' + k + '" aria-label="Agregar ' + esc(pr.nombre + " " + tamano(c.opcion)) + '"><span>' + (tamano(c.opcion) ? "<small>" + esc(c.opcion) + "</small>" : "") +
            '<b class="tl-num">' + (c.precio ? plata(c.precio) : "Sin precio") + '</b></span><i data-pk-n="' + k + '"></i></button>').join("") + "</span></li>";
        }).join("") + "</ul>" : "") + "</div>").join("")
        : '<p class="tl-items-vacio">No hay categorías encendidas con productos. Usa «Producto nuevo».</p>';
      marcarPk();
    }
    // Cada botón muestra cuántos van en el pedido (o un + si aún no se agrega).
    function marcarPk() {
      $pk.querySelectorAll("[data-pk-n]").forEach((el) => {
        const n = enPedido(+el.dataset.pkN);
        el.textContent = n || "+";
        el.closest(".tl-pk-op").classList.toggle("is-elegido", n > 0);
      });
      // Cuántos van de cada categoría, también cuando está cerrada.
      $pk.querySelectorAll("[data-pk-cat]").forEach((b) => {
        const n = CAT.reduce((s, c, k) => s + (c.categoria === b.dataset.pkCat ? enPedido(k) : 0), 0), el = b.querySelector("[data-pk-total]");
        el.hidden = !n; el.textContent = n || ""; el.title = n + " en el pedido";
      });
    }
    $pk.addEventListener("click", (e) => {
      const bc = e.target.closest("[data-pk-cat]");
      if (bc) {
        pkCat = pkCat === bc.dataset.pkCat ? "" : bc.dataset.pkCat;
        const slug = bc.dataset.pkCat, antes = bc.getBoundingClientRect().top;
        pintarPk();
        const b = [...$pk.querySelectorAll("[data-pk-cat]")].find((x) => x.dataset.pkCat === slug);
        if (b) {
          b.focus({ preventScroll: true });
          // Si se cerró otra más arriba, la categoría tocada sigue bajo el dedo.
          $pk.closest(".tl-modal").scrollTop += b.getBoundingClientRect().top - antes;
        }
        return;
      }
      const ba = e.target.closest("[data-pk-add]");
      if (!ba) return;
      const k = +ba.dataset.pkAdd, c = CAT[k];
      const ya = items.find((it) => !it.nuevo && idxDe(it) === k && !it.nota && it.precio === c.precio);
      if (ya) ya.cantidad = Math.min(999, (ya.cantidad || 1) + 1);
      else items.push({ pid: c.pid, slug: c.slug, nombre: c.nombre, opcion: c.opcion, precio: c.precio, cantidad: 1 });
      pintarItems();
      const fila = $items.querySelector('[data-k="' + (ya ? items.indexOf(ya) : items.length - 1) + '"]');
      if (fila) fila.classList.add("is-nueva");
    });
    function pintarTotal() {
      const sub = subtotal(), c = cuponSel(), desc = descuento(), unidades = items.reduce((s, it) => s + (it.nombre ? it.cantidad || 1 : 0), 0);
      const calc = calculado(), envio = costoDespacho();
      if (!totalManual) f.total.value = calc || "";
      const fin = totalFinal(), distinto = totalManual && fin !== calc;
      const linea = (t, val, cls) => "<div class='tl-tot-linea" + (cls ? " " + cls : "") + "'><span>" + t + "</span><b class='tl-num'>" + val + "</b></div>";
      $tot.innerHTML =
        linea(unidades ? unidades + (unidades === 1 ? " producto" : " productos") : "Sin productos", plata(sub)) +
        (c ? (desc ? linea("Cupón " + esc(c.codigo), "−" + plata(desc), "tl-pos") : "<div class='tl-tot-linea tl-neg'><span>El cupón " + esc(c.codigo) + " aplica desde " + plata(c.minimo) + "</span></div>") : "") +
        (esDespacho() ? linea("Despacho", envio ? plata(envio) : "Por evaluar", envio ? "" : "tl-tot-tenue") : "") +
        (distinto ? linea("Total calculado", plata(calc), "tl-tot-tenue tl-tot-tachado") : "") +
        "<div class='tl-tot-final'><span>Total" + (distinto ? " a cobrar" : "") + "</span><b class='tl-num'>" + plata(fin) + "</b></div>" +
        "<div class='tl-tot-acc'>" + (totalManual
          ? "<button type='button' class='tl-enlace' data-acc='it-auto'>Volver al total calculado</button>"
          : "<button type='button' class='tl-enlace' data-acc='it-manual'>Cobrar otro monto</button>") + "</div>";
      $manual.hidden = !totalManual;
      $aviso.hidden = !distinto;
      if (distinto) $aviso.innerHTML = "⚠️ <strong>Los valores no coinciden.</strong> La página calculó " + plata(calc) + " y tú escribiste " + plata(fin) +
        " (" + (fin > calc ? "+" : "−") + plata(Math.abs(fin - calc)) + "). Puedes mantener tu precio, pero debes dejar una observación.";
      $motivo.hidden = !distinto;
      marcarPk();
      verSaldo();
    }
    function leerFila(el) {
      const it = items[+el.closest("[data-k]").dataset.k];
      return it;
    }
    $items.addEventListener("input", (e) => {
      const fld = e.target.dataset.f;
      if (!fld) return;
      const it = leerFila(e.target), fila = e.target.closest("[data-k]");
      if (fld === "cantidad") it.cantidad = Math.max(1, Math.min(999, Math.round(num(e.target.value)) || 1));
      if (fld === "precio") it.precio = Math.max(0, Math.round(num(e.target.value)));
      if (fld === "nombre") it.nombre = e.target.value;
      if (fld === "nota") it.nota = e.target.value;
      if (fld === "cantidad" || fld === "precio") {
        fila.querySelector("[data-sub]").textContent = it.precio ? plata(it.precio * it.cantidad) : "";
        fila.querySelector("[data-acc=it-menos]").disabled = it.cantidad <= 1;
        pintarTotal();
      }
    });
    $items.addEventListener("change", (e) => {
      const fld = e.target.dataset.f;
      if (!fld) return;
      const it = leerFila(e.target);
      if (fld === "sel") {
        const c = CAT[+e.target.value];
        if (c) Object.assign(it, { pid: c.pid, slug: c.slug, nombre: c.nombre, opcion: c.opcion, precio: c.precio });
        pintarItems();
        const fila = $items.querySelector('[data-k="' + items.indexOf(it) + '"] [data-f="nota"]');
        if (fila && c && window.matchMedia("(min-width: 900px)").matches) fila.focus();
      }
      if (fld === "cantidad") e.target.value = it.cantidad;
      if (fld === "guardar") { it.guardar = e.target.checked; e.target.closest(".tl-it-guardar").querySelector("[data-f=categoria]").hidden = !it.guardar; }
      if (fld === "categoria") it.categoria = e.target.value;
    });
    $items.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const it = leerFila(b);
      if (b.dataset.acc === "it-menos" || b.dataset.acc === "it-mas") {
        it.cantidad = Math.max(1, Math.min(999, (it.cantidad || 1) + (b.dataset.acc === "it-mas" ? 1 : -1)));
        const fila = b.closest("[data-k]");
        fila.querySelector("[data-f=cantidad]").value = it.cantidad;
        fila.querySelector("[data-sub]").textContent = it.precio ? plata(it.precio * it.cantidad) : "";
        fila.querySelector("[data-acc=it-menos]").disabled = it.cantidad <= 1;
        fila.querySelector(".tl-cant input").classList.remove("is-pulso"); void fila.offsetWidth;
        fila.querySelector(".tl-cant input").classList.add("is-pulso");
        pintarTotal();
      }
      if (b.dataset.acc === "it-quitar") {
        items.splice(items.indexOf(it), 1);
        pintarItems();
      }
    });
    f.querySelector("[data-acc=it-nuevo]").addEventListener("click", () => {
      items.push({ cantidad: 1, nuevo: true });
      pintarItems();
      const ult = $items.lastElementChild;
      ult.classList.add("is-nueva");
      ult.querySelector("[data-f=nombre]").focus();
    });
    $tot.addEventListener("click", (e) => {
      if (e.target.closest("[data-acc=it-auto]")) { totalManual = false; pintarTotal(); }
      if (e.target.closest("[data-acc=it-manual]")) { totalManual = true; f.total.value = calculado() || ""; pintarTotal(); f.total.focus(); f.total.select(); }
    });
    f.total.addEventListener("input", () => pintarTotal());
    f.costo_despacho.addEventListener("input", () => pintarTotal());
    if (f.cupon) f.cupon.addEventListener("change", pintarTotal);
    // Aviso si la fecha está bloqueada (se puede guardar igual).
    const $bloq = f.querySelector("[data-bloqueo]");
    const verBloqueo = () => {
      const b = bloqueoDe(f.fecha_entrega.value, cat.bloqueos);
      $bloq.hidden = !b;
      if (b) $bloq.textContent = "⚠️ Este día está bloqueado" + (b.motivo ? " (" + b.motivo + ")" : "") + ": la página no recibe pedidos. Puedes guardarlo igual.";
    };
    f.fecha_entrega.addEventListener("change", verBloqueo);
    pintarPk(); pintarItems(); verDir(); verAbono(); verBloqueo();

    // Geocodificación automática: al terminar de escribir la dirección (o con «Ubicar»).
    async function ubicar(forzar) {
      const texto = f.direccion.value.trim();
      if (!texto || (!forzar && texto === buscada)) return;
      buscada = texto;
      geo.textContent = "Buscando la dirección…";
      try {
        const r = await api.geocodificar(DESP.base(texto));
        if (f.direccion.value.trim() !== texto) return; // cambió mientras buscaba
        if (r) { if (mapa) mapa.mover(r.lat, r.lng); fijar({ lat: r.lat, lng: r.lng }); geo.textContent = "📍 " + r.nombre + " — si el pin no está exacto, arrástralo."; }
        else geo.textContent = "No encontramos esa dirección. Agrega la comuna (ej.: «Los Aromos 455, San Pedro de la Paz») o toca el mapa para marcar el lugar.";
      } catch (ex) { geo.textContent = errMsg(ex); }
    }
    f.direccion.addEventListener("change", () => ubicar(false));
    f.direccion.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ubicar(true); } });
    m.el.querySelector("[data-acc=ubicar]").addEventListener("click", () => ubicar(true));

    let pedirLink = false, guardando = false;
    if ($conLink) $conLink.addEventListener("click", () => { if (!f.reportValidity()) return; pedirLink = true; f.requestSubmit(); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (guardando) return;
      const conLink = pedirLink;
      pedirLink = false;
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const lista = items.filter((it) => String(it.nombre || "").trim()).map((it) => Object.assign({}, it, { nombre: String(it.nombre).trim(), nota: String(it.nota || "").trim() }));
      if (!d.cliente || !lista.length || !d.fecha_entrega) { err.textContent = !lista.length ? "Agrega al menos un producto (tócalo en su categoría o usa «Producto nuevo»)." : "Completa cliente y fecha de entrega."; err.hidden = false; return; }
      if (items.some((it) => it.nuevo && !String(it.nombre || "").trim() && (it.precio || it.nota))) { err.textContent = "Escribe el nombre del producto nuevo."; err.hidden = false; return; }
      const despacho = d.entrega === "delivery";
      if (despacho && !d.direccion) { err.textContent = "Escribe la dirección de despacho."; err.hidden = false; return; }
      if (despacho && DESP.tarifa(d.comuna)) d.direccion = DESP.conComuna(d.direccion, d.comuna);
      const fila = {
        cliente: String(d.cliente || "").toUpperCase(), telefono: d.telefono, producto: resumenItems(lista).slice(0, 300), detalle: d.detalle,
        fecha_entrega: d.fecha_entrega, hora_entrega: d.hora_entrega || null,
        entrega: d.entrega, direccion: despacho ? String(d.direccion || "").toUpperCase() : "",
        lat: despacho && d.lat !== "" ? Number(d.lat) : null,
        lng: despacho && d.lng !== "" ? Number(d.lng) : null,
        total: totalFinal(),
        costo_despacho: costoDespacho(),
        motivo_total: totalManual && totalFinal() !== calculado() ? String(d.motivo_total || "").trim().slice(0, 300) : "",
        pago: d.pago === "pagado" ? "pagado" : "pendiente",
        abono: d.pago === "pagado" ? 0 : Math.max(0, Math.round(num(d.abono))),
        estado: d.estado, notas: d.notas,
      };
      if (exigeMotivo() && !fila.motivo_total) { err.textContent = "El total no coincide con lo calculado (" + plata(calculado()) + "). Escribe una observación del cambio de precio o vuelve al total calculado."; err.hidden = false; f.motivo_total.focus(); return; }
      if (p && p.origen === "web") fila.web_revisado = true;
      if (fila.abono > fila.total && fila.total > 0) { err.textContent = "El abono no puede ser mayor que el total."; err.hidden = false; return; }
      const c = cuponSel();
      fila.cupon = c ? c.codigo : "";
      fila.descuento = descuento();
      guardando = true;
      try {
        // Pedido nuevo: ¿ya lo ingresó alguien o llegó desde la página?
        if (!p) {
          const delDia = await api.listar("pedidos", { filtros: [["fecha_entrega", "eq", fila.fecha_entrega]] }).catch(() => []);
          const nuevo = Object.assign({ origen: "panel", items: lista }, fila);
          const iguales = delDia.filter((x) => mismaPersona(x, nuevo) && !eliminado(x) && !x.pago_prueba && (claveProductos(x) === claveProductos(nuevo) || (x.total && x.total === nuevo.total)));
          if (iguales.length) {
            const r = await preguntarRepetido(iguales[0]);
            if (!r) return;
            if (r === "abrir") { m.cerrar(); return verPedido(iguales[0], () => alGuardar(fila.fecha_entrega)); }
            fila.no_duplicado = iguales.map((x) => x.id);
          }
        }
        const guardado = await conBoton(conLink ? $conLink : f.querySelector(".tl-modal-acciones [type=submit]"), async () => {
          // Productos nuevos que se pidieron guardar en la vitrina (ocultos).
          const ordenMax = cat.productos.reduce((mx, x) => Math.max(mx, x.orden || 0), 0);
          for (let k = 0; k < lista.length; k++) {
            const it = lista[k];
            if (!it.nuevo || !it.guardar || it.pid != null) continue;
            const slug = "p" + Date.now().toString(36) + k;
            const creado = await api.crear("productos", { slug, nombre: it.nombre, categoria: it.categoria || "tortas", opciones: [{ label: "Precio único", price: it.precio || 0 }], etiqueta: "", visible: false, orden: ordenMax + 1 + k, imagen: "" });
            Object.assign(it, { pid: creado && creado.id != null ? creado.id : null, slug, nuevo: false });
            cacheCatalogo = null;
          }
          fila.items = lista.map((it) => ({ pid: it.pid != null ? it.pid : null, slug: it.slug || "", nombre: it.nombre.slice(0, 120), opcion: String(it.opcion || "").slice(0, 80), precio: it.precio || 0, cantidad: it.cantidad || 1, nota: it.nota.slice(0, 200) }));
          try { return await (p ? api.actualizar("pedidos", p.id, fila) : api.crear("pedidos", fila)); }
          catch (ex) {
            if (fila.no_duplicado && /no_duplicado/.test((ex && ex.message) || "")) { delete fila.no_duplicado; return api.crear("pedidos", fila); }
            if (/items|cupon|descuento|costo_despacho|motivo_total/i.test((ex && ex.message) || "")) throw { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía) para guardar los productos del pedido." };
            throw ex;
          }
        });
        toast(p ? "Pedido actualizado" : conLink ? "Pedido agregado. Preparando el link de pago…" : "Pedido agregado");
        m.cerrar(); alGuardar(fila.fecha_entrega);
        if (conLink) return linkDePago(Object.assign({}, fila, guardado), null);
        // Pedido nuevo: se ofrece de inmediato el comprobante para el cliente.
        if (!p) setTimeout(() => verComprobante(Object.assign({}, fila, guardado)), 200);
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
      finally { guardando = false; }
    });
  }

  /* ------------------------------------------------------------------
     PEDIDOS REPETIDOS: el mismo pedido ingresado en el panel y en la página.
     Los idénticos los une la base sola al pagarse (supabase.sql); aquí se
     muestran los parecidos, para que decida una persona.
     ------------------------------------------------------------------ */
  function mismaPersona(a, b) {
    const tel = (p) => String(p.telefono || "").replace(/\D/g, ""), nom = (p) => sinTilde(p.cliente).replace(/\s+/g, " ");
    if (tel(a).length >= 8 && tel(b).length >= 8) return tel(a).slice(-8) === tel(b).slice(-8);
    return !!nom(a) && nom(a) === nom(b);
  }
  function claveProductos(p) {
    const n = {};
    itemsDe(p).forEach((it) => { const k = it.slug === "placa" ? "placa" : (sinTilde(it.nombre) + "|" + sinTilde(it.opcion).replace("precio unico", "")).replace(/\s+/g, " "); n[k] = (n[k] || 0) + it.cantidad; });
    return Object.keys(n).sort().map((k) => k + "|" + n[k]).join(";");
  }
  const yaDistintos = (a, b) => [[a, b], [b, a]].some(([x, y]) => (x.no_duplicado || []).some((id) => String(id) === String(y.id)));
  function parecidos(a, b) {
    if (eliminado(a) || eliminado(b) || a.pago_prueba || b.pago_prueba || !mismaPersona(a, b) || yaDistintos(a, b)) return false;
    const dias = Math.abs(desdeIso(a.fecha_entrega) - desdeIso(b.fecha_entrega)) / 864e5;
    const productos = claveProductos(a) === claveProductos(b), total = !!a.total && a.total === b.total;
    // Uno del panel y otro de la página: basta que se parezcan. Del mismo origen: mismo día y productos.
    return (a.origen === "web") !== (b.origen === "web") ? dias < 3.5 && (productos || total) : dias < 0.5 && productos;
  }
  // Qué tan seguro es que el pedido está pagado: pago en línea aprobado (con su boleta),
  // pagado con boleta enviada, pagado, abonado o sin pago.
  const certezaPago = (p) => (boletaEnLinea(p) ? 5 : p.pago_id && pagado(p) ? 4 : pagado(p) ? (p.boleta_enviada ? 3 : 2) : p.abono ? 1 : 0);
  // Pares por revisar: [el que se queda, el que se quita]. Se queda el que tiene el pago más
  // seguro; si están iguales, el del panel, y si no, el más antiguo.
  function paresRepetidos(lista) {
    const l = lista.filter((p, i) => lista.findIndex((x) => x.id === p.id) === i), pares = [], usados = new Set();
    l.forEach((a, i) => l.slice(i + 1).forEach((b) => {
      if (usados.has(a.id) || usados.has(b.id) || (a.estado === "entregado" && b.estado === "entregado") || !parecidos(a, b)) return;
      usados.add(a.id); usados.add(b.id);
      pares.push([a, b].sort((x, y) => certezaPago(y) - certezaPago(x) || (x.origen === "web") - (y.origen === "web") || x.id - y.id));
    }));
    return pares;
  }
  const htmlRepetidos = (pares) => (pares.length
    ? '<section class="tl-card tl-dup tl-bloque"><h2>' + (pares.length === 1 ? "Posible pedido repetido" : "Posibles pedidos repetidos (" + pares.length + ")") + "</h2>" +
      pares.map(([a, b], i) => '<div class="tl-dup-par"><ul class="tl-lista">' + itemPedido(a, true) + itemPedido(b, true) + "</ul>" +
        '<div class="tl-dup-acc"><button type="button" class="tl-btn tl-btn--oro tl-btn--sm" data-acc="dup-unir" data-i="' + i + '">Dejar uno solo</button>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="dup-no" data-i="' + i + '">Son distintos</button></div></div>').join("") + "</section>"
    : "");
  const errorRepetidos = (ex) => (/no_duplicado|unir_pedidos/.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado en Supabase para unir pedidos repetidos." : errMsg(ex));
  // Deja un solo pedido: el pago y las notas del otro pasan al que se queda.
  function unirPedidos([a, b], alListo) {
    const estadoDe = (p) => '<span class="tl-dup-pago">' + iconoPago(p) + (pagado(p) ? (p.pago_id ? "Pagado en línea" : "Pagado") : p.abono ? "Abonado" : "No pagado") + (boletaEnviada(p) ? iconoBoleta(p) + "Boleta enviada" : "") + "</span>";
    const pagoB = pagado(b) || b.abono, origen = (p) => (p.origen === "web" ? "Llegó de la página web" : "Ingresado en el panel");
    const m = abrirModal({
      titulo: "Dejar un solo pedido",
      html: '<div class="tl-dup-plan"><p><b>Se queda</b><span>Pedido Nº ' + esc(a.id) + " · " + plata(a.total) + "<small>" + esc(origen(a) + ", para el " + fechaCorta(a.fecha_entrega)) + "</small>" + estadoDe(a) + "</span></p>" +
        "<p><b>Se quita</b><span>Pedido Nº " + esc(b.id) + " · " + plata(b.total) + "<small>" + esc(origen(b) + ", para el " + fechaCorta(b.fecha_entrega)) + "</small>" + estadoDe(b) + "</span></p></div>" +
        (a.detalle && b.detalle && sinTilde(a.detalle) !== sinTilde(b.detalle) ? '<div class="tl-aviso" style="margin-bottom:12px"><strong>El que se quita tiene otro detalle:</strong> ' + esc(b.detalle) + "</div>" : "") +
        (pagado(a) && a.pago_id && pagado(b) && b.pago_id
          ? '<div class="tl-error" style="margin-bottom:12px"><strong>Los dos están pagados en línea.</strong> Si son el mismo pedido, el cliente pagó dos veces: devuélvele uno en ' + pasarelaDe(b) + ".</div>"
          : pagoB && !pagado(a) ? '<p class="tl-elim-txt">El pago pasa al pedido que se queda.</p>' : "") +
        '<p class="tl-elim-txt">El otro queda guardado en «Eliminados».</p>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Volver</button><button type="button" class="tl-btn tl-btn--oro" data-unir>Dejar uno solo</button></div>',
    });
    m.el.querySelector("[data-unir]").addEventListener("click", async (e) => {
      try {
        await conBoton(e.currentTarget, () => api.rpc("unir_pedidos", { p_deja: a.id, p_quita: b.id }));
        toast("Listo: quedó un solo pedido"); m.cerrar(); alListo();
      } catch (ex) { toast(errorRepetidos(ex), true); }
    });
  }
  // Al ingresar un pedido que ya existe. Devuelve "abrir", "igual" o "" (volver al formulario).
  function preguntarRepetido(x) {
    return new Promise((res) => {
      const m = abrirModal({
        titulo: "Este pedido ya está",
        html: '<p class="tl-elim-txt">' + (x.origen === "web" ? "Llegó desde la página web" : "Ya se ingresó en el panel") + ", para el mismo cliente y día.</p>" +
          '<ul class="tl-lista tl-dup-uno">' + itemPedido(x, true) + "</ul>" +
          '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-r="igual">Es otro, agregar</button><button type="button" class="tl-btn tl-btn--oro" data-r="abrir">Abrir ese pedido</button></div>',
      });
      let r = "";
      m.el.addEventListener("click", (e) => { const b = e.target.closest("[data-r], .tl-item"); if (b) { r = b.dataset.r || "abrir"; m.cerrar(); } });
      const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); res(r); } });
      obs.observe($modalRoot, { childList: true });
    });
  }

  /* ------------------------------------------------------------------
     INICIO
     ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
     INICIO: resumen + calendario de pedidos + próximas entregas
     ------------------------------------------------------------------ */
  const EP = { y: new Date().getFullYear(), m: new Date().getMonth(), sel: hoyIso(), tab: "cal" };
  const ABIERTOS = ["pendiente", "preparacion", "listo"];
  const LEYENDA_COLORES = '<span><i class="es-pendiente"></i>Por entregar</span><span><i class="es-impago"></i>Entregado sin pagar</span><span><i></i>Pagado y entregado</span>';

  /* Ventana con una lista de pedidos (los de un día, los que faltan por cobrar…). Al tocar uno se abre
     su ficha; al volver, la lista sigue abierta y al día. La pantalla de atrás se recarga al cerrarla.
       o.lista · o.cumple(p): qué pedidos muestra · o.resumen(l) · o.grupos(l): [[título, pedidos]] */
  function abrirLista(o) {
    let lista = o.lista.slice(), cambio = false;
    const cuerpo = () => '<p class="tl-dia-resumen">' + o.resumen(lista) + "</p>" +
      (lista.length
        ? (o.grupos ? o.grupos(lista) : [["", lista]]).filter((g) => g[1].length).map((g) =>
          (g[0] ? '<h3 class="tl-dia-titulo">' + esc(g[0]) + "</h3>" : "") + '<ul class="tl-lista">' + g[1].map((p) => itemPedido(p, o.conFecha)).join("") + "</ul>").join("")
        : '<div class="tl-vacio">' + esc(o.vacio) + "</div>");
    const m = abrirModal({
      titulo: o.titulo,
      html: "<div data-lista>" + cuerpo() + "</div>" +
        (o.nuevo && puedeEditar("pedidos") ? '<button type="button" class="tl-btn tl-btn--oro tl-btn--full" style="margin-top:14px" data-acc="nuevo-dia">' + IC.mas + "Nuevo pedido</button>" : ""),
      alCerrar: () => { if (cambio) navegar(); },
    });
    const alDia = async () => {
      cambio = true;
      const nuevos = await api.listar("pedidos", { filtros: [["id", "in", lista.map((p) => p.id)]] }).catch(() => null);
      if (nuevos) lista = lista.map((p) => nuevos.find((x) => x.id === p.id)).filter(Boolean);
      lista = lista.filter((p) => !eliminado(p) && o.cumple(p));
      if (!m.el.isConnected) return navegar();
      m.el.querySelector("[data-lista]").innerHTML = cuerpo();
    };
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "nuevo-dia") { m.cerrar(); return o.nuevo(); }
      const p = b.dataset.acc === "ver-pedido" && lista.find((x) => String(x.id) === b.dataset.id);
      if (p) verPedido(p, alDia);
    });
  }
  const resumenLista = (l) => {
    const debe = l.reduce((s, p) => s + saldo(p), 0);
    return l.length + (l.length === 1 ? " pedido" : " pedidos") + " · " + plata(l.reduce((s, p) => s + (p.total || 0), 0)) +
      (debe ? ' · <span class="tl-neg">por cobrar ' + plata(debe) + "</span>" : "");
  };

  // Fila compacta para los cuadros de próximas entregas.
  function itemCompacto(p, conFecha) {
    const d = desdeIso(p.fecha_entrega);
    const cuando = conFecha
      ? d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric" }).replace(".", "")
      : (hora(p.hora_entrega) || "Sin hora");
    return '<li><button type="button" class="tl-mini ' + claseFila(p) + '" data-acc="ver-pedido" data-id="' + p.id + '"' + (completo(p) ? ' title="Pagado y entregado"' : p.estado === "entregado" ? ' title="Entregado, falta el pago"' : "") + ">" +
      '<span class="tl-mini-cuando">' + esc(cuando) + "</span>" +
      '<span class="tl-mini-txt"><strong>' + esc(p.cliente) + "</strong><small>" + esc([completo(p) ? "Completado" : p.estado === "entregado" ? "Entregado sin pagar" : "", p.producto, modalidad(p)].filter(Boolean).join(" · ")) + "</small></span>" +
      '<span class="tl-mini-ico">' + iconoBoleta(p) + iconoPago(p) + "</span></button></li>";
  }

  async function vistaInicio(main, vigente) {
    const hoy = new Date();
    const y = hoy.getFullYear(), mm = hoy.getMonth();
    const hIso = iso(hoy), mIso = iso(sumarDias(hoy, 1)), semana = iso(sumarDias(hoy, 7));
    const calDesde = primerDia(EP.y, EP.m), calHasta = ultimoDia(EP.y, EP.m);
    const desde = [calDesde, primerDia(y, mm), hIso].sort()[0];
    const hasta = [calHasta, ultimoDia(y, mm), semana].sort()[2];
    const [pedidos, abiertos, gastos, nuevosWeb, bloqueosIni, fiados] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", desde], ["fecha_entrega", "lte", hasta]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("pedidos", { filtros: [["estado", "in", ABIERTOS]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("gastos", { filtros: [["fecha", "gte", primerDia(y, mm)], ["fecha", "lte", ultimoDia(y, mm)]] }),
      api.listar("pedidos", { filtros: [["origen", "eq", "web"], ["web_revisado", "eq", false]], orden: ["-creado"] })
        .then((l) => l.filter((p) => p.origen === "web" && p.web_revisado === false && !eliminado(p))).catch(() => []),
      api.leerContenido ? api.leerContenido("bloqueos").catch(() => null) : null,
      sinPagarEntregados(),
    ]);
    if (!vigente()) return;

    const activos = pedidos.filter((p) => p.estado !== "cancelado");
    const deHoy = activos.filter((p) => p.fecha_entrega === hIso);
    const deManana = activos.filter((p) => p.fecha_entrega === mIso);
    const proximos = activos.filter((p) => p.fecha_entrega > mIso && p.fecha_entrega <= semana);
    const atrasados = abiertos.filter((p) => p.fecha_entrega < hIso);
    const deSemana = activos.filter((p) => p.fecha_entrega > hIso && p.fecha_entrega <= semana);
    const conDeuda = fiados.concat(abiertos).filter((p) => saldo(p) > 0);
    const porCobrar = conDeuda.reduce((s, p) => s + saldo(p), 0);
    const delMes = activos.filter((p) => p.fecha_entrega >= primerDia(y, mm) && p.fecha_entrega <= ultimoDia(y, mm));
    const ventasMes = delMes.reduce((s, p) => s + (p.total || 0), 0);
    const gastosMes = gastos.reduce((s, g) => s + (g.monto || 0), 0);
    const resultado = ventasMes - gastosMes;
    const despachosHoy = deHoy.filter((p) => p.entrega === "delivery" && abierto(p)).length;
    const nombre = (S.perfil.nombre || "").split(" ")[0];
    const todos = pedidos.concat(abiertos, nuevosWeb, fiados);

    // ----- Calendario (o lista de pendientes) -----
    function htmlCalendario() {
      const delCal = pedidos.filter((p) => p.fecha_entrega >= calDesde && p.fecha_entrega <= calHasta);
      const vivos = delCal.filter((p) => p.estado !== "cancelado");
      const esCal = EP.tab === "cal";
      const suma = (l) => l.length + (l.length === 1 ? " pedido" : " pedidos") + " · " + plata(l.reduce((s, p) => s + (p.total || 0), 0));
      const top =
        '<div class="tl-cal-top">' +
        '<div class="tl-cal-tit"><h2 class="tl-cap">' + esc(esCal ? mesNombre(EP.y, EP.m) : "Pedidos pendientes") + "</h2><p>" + suma(esCal ? vivos : abiertos) + "</p></div>" +
        (esCal ? '<div class="tl-cal-nav"><button type="button" data-acc="mes-ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
          '<button type="button" class="tl-cal-hoy" data-acc="hoy">Hoy</button>' +
          '<button type="button" data-acc="mes-sig" aria-label="Mes siguiente">' + IC.der + "</button></div>" : "") +
        '<div class="tl-tabs tl-tabs--mini" role="tablist"><button type="button" role="tab" aria-selected="' + esCal + '" data-tab="cal" class="' + (esCal ? "is-activo" : "") + '">Calendario</button>' +
        '<button type="button" role="tab" aria-selected="' + !esCal + '" data-tab="lista" class="' + (esCal ? "" : "is-activo") + '">Pendientes</button></div></div>';
      if (EP.tab === "lista") {
        const grupos = {};
        abiertos.forEach((p) => { (grupos[p.fecha_entrega] = grupos[p.fecha_entrega] || []).push(p); });
        return top +
          (abiertos.length
            ? Object.keys(grupos).map((f) =>
              '<h3 class="tl-dia-titulo' + (f < hIso ? " is-atrasado" : "") + '">' + esc(fechaLarga(f)) + (f < hIso ? " · atrasado" : f === hIso ? " · hoy" : "") + "</h3>" +
              '<ul class="tl-lista">' + grupos[f].map((p) => itemPedido(p)).join("") + "</ul>").join("")
            : '<div class="tl-vacio">No hay pedidos pendientes. 🎉</div>');
      }
      const porDia = {};
      delCal.forEach((p) => { (porDia[p.fecha_entrega] = porDia[p.fecha_entrega] || []).push(p); });
      const offset = (new Date(EP.y, EP.m, 1).getDay() + 6) % 7;
      const dias = new Date(EP.y, EP.m + 1, 0).getDate();
      let celdas = "";
      ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].forEach((d) => { celdas += '<div class="tl-cal-dow">' + d[0] + "<span>" + d.slice(1) + "</span></div>"; });
      // Los días del mes anterior y del siguiente completan las filas, en gris.
      const fuera = (n) => '<div class="tl-dia is-fuera" aria-hidden="true"><b>' + new Date(EP.y, EP.m, n).getDate() + "</b></div>";
      for (let i = offset; i > 0; i--) celdas += fuera(1 - i);
      for (let d = 1; d <= dias; d++) {
        const f = iso(new Date(EP.y, EP.m, d));
        const delDia = (porDia[f] || []).filter((p) => p.estado !== "cancelado");
        const lista = delDia.filter((p) => !completo(p)).concat(delDia.filter(completo));   // los completados, al final
        const tope = lista.length > 3 ? 2 : 3;   // caben 3 líneas: el resto se ve al tocar el día
        const nivel = Math.min(lista.length, 5); // 0 = sin pedidos … 5 = 5 o más (color más intenso)
        const bloq = bloqueoDe(f, bloqueosIni);
        const cls = ["tl-dia", nivel ? "tl-dia--n" + nivel : "", f === hIso ? "is-hoy" : "", f === EP.sel ? "is-sel" : "", bloq ? "is-bloqueado" : ""].join(" ");
        const cuenta = { pagado: 0, abonado: 0, nopagado: 0 };
        lista.forEach((p) => { cuenta[estadoPago(p)]++; });
        const porColor = {};
        lista.forEach((p) => { const n = estadoFila(p).toLowerCase(); porColor[n] = (porColor[n] || 0) + 1; });
        const resumenPago = Object.keys(cuenta).filter((k) => cuenta[k]).map((k) => cuenta[k] + " " + PAGO_TXT[k].toLowerCase()).join(", ");
        celdas += '<button type="button" class="' + cls + '" data-dia="' + f + '"' + (bloq ? ' title="' + esc("Día bloqueado" + (bloq.motivo ? ": " + bloq.motivo : "")) + '"' : "") + ' aria-label="' + esc(fechaLarga(f)) + (bloq ? ", día bloqueado" : "") + (lista.length ? ", " + lista.length + " pedido(s): " + Object.keys(porColor).map((k) => porColor[k] + " " + k).join(", ") + "; " + resumenPago : "") + '">' +
          "<b>" + d + "</b>" +
          (lista.length ? '<span class="tl-dia-n">' + lista.length + "</span>" : "") +
          (lista.length ? '<span class="tl-dia-pagos" aria-hidden="true">' + lista.slice(0, 4).map((p) => '<i class="tl-dp ' + claseFila(p) + '"></i>').join("") + "</span>" : "") +
          '<span class="tl-dia-chips">' + lista.slice(0, tope).map((p) => '<span class="tl-dia-ped ' + claseFila(p) + '" title="' + esc([hora(p.hora_entrega), p.cliente, p.producto, estadoFila(p), boletaEnviada(p) ? "Boleta enviada" : ""].filter(Boolean).join(" · ")) + '">' + iconoPago(p) + '<span class="tl-chip-nom">' + (p.hora_entrega ? '<small class="tl-chip-hora">' + esc(hora(p.hora_entrega)) + "</small> " : "") + esc(p.cliente) + "</span>" + iconoBoleta(p) + "</span>").join("") +
          (lista.length > tope ? '<span class="tl-chip-mas">+' + (lista.length - tope) + " más</span>" : "") + "</span></button>";
      }
      const resto = (7 - ((offset + dias) % 7)) % 7;
      for (let i = 1; i <= resto; i++) celdas += fuera(dias + i);
      return top +
        '<div class="tl-cal">' + celdas + "</div>" +
        '<div class="tl-cal-leyenda">' +
        '<span class="tl-cal-escala" title="Cantidad de pedidos del día"><small>Menos</small><i class="tl-dia--n1"></i><i class="tl-dia--n2"></i><i class="tl-dia--n3"></i><i class="tl-dia--n4"></i><i class="tl-dia--n5"></i><small>Más pedidos</small></span>' +
        '<span class="tl-completo-ley tl-cal-colores">' + LEYENDA_COLORES + "</span>" +
        '<span class="tl-cal-pagos"><span><i class="tl-pi tl-pi--pagado"></i>Pagado</span><span><i class="tl-pi tl-pi--abonado"></i>Abonado</span><span><i class="tl-pi tl-pi--nopagado"></i>No pagado</span><span><i class="tl-bol" aria-hidden="true">' + IC.boleta + '</i>Boleta enviada</span></span></div>';
    }

    // ----- Detalle del día elegido -----
    const filasBloq = (bloqueosIni || []).filter((b) => esIso(b.desde));
    const idxBloq = (f) => filasBloq.findIndex((b) => !/^no$/i.test(b.activo || "") && f >= b.desde && f <= finBloq(b));
    function htmlDia() {
      const lista = activos.filter((p) => p.fecha_entrega === EP.sel);
      const ib = idxBloq(EP.sel);
      const bq = ib > -1 ? filasBloq[ib] : null;
      const domingo = desdeIso(EP.sel).getDay() === 0;
      const pasado = EP.sel < hIso;
      return '<h2 class="tl-cap">' + esc(fechaLarga(EP.sel)) + ' <span class="tl-num">(' + lista.length + ")</span></h2>" +
        '<div class="tl-dia-acc tl-dia-acc--arriba">' +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo-dia">' + IC.mas + "Nuevo pedido</button>" +
        (bq ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--desbloq" data-acc="desbloquear" data-i="' + ib + '">🔓 Desbloquear</button>'
          : pasado ? '<span class="tl-dia-dom">Día pasado: no se puede bloquear.</span>' : domingo ? '<span class="tl-dia-dom">Domingo: guscake.cl ya no recibe pedidos.</span>'
            : '<button type="button" class="tl-btn tl-btn--sec tl-btn--bloq" data-acc="bloquear">🔒 Bloquear día</button>') +
        "</div>" +
        (bq ? '<div class="tl-dia-bloq"><span class="tl-dia-bloq-ico" aria-hidden="true">🔒</span><span><strong>Día bloqueado' + (bq.motivo ? ": " + esc(bq.motivo) : "") + "</strong>" +
          "<small>" + esc(finBloq(bq) === bq.desde ? "No se reciben pedidos en guscake.cl este día." : "Bloqueado del " + fechaCorta(bq.desde) + " al " + fechaCorta(finBloq(bq)) + ".") + "</small></span>" +
          '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="editar-bloq" data-i="' + ib + '">Editar</button></div>' : "") +
        (lista.length ? '<ul class="tl-lista">' + lista.map((p) => itemPedido(p)).join("") + "</ul>" : '<div class="tl-vacio">Sin pedidos este día.</div>');
    }
    // Ventana con todos los pedidos del día (al tocar su cuadro en el calendario).
    function abrirDia(f) {
      const lista = activos.filter((p) => p.fecha_entrega === f);
      if (!lista.length) return false;
      const t = fechaLarga(f);
      abrirLista({
        titulo: t.charAt(0).toUpperCase() + t.slice(1), lista, resumen: resumenLista, vacio: "Sin pedidos este día.",
        cumple: (p) => p.fecha_entrega === f, nuevo: () => formPedido(null, f, recargar),
      });
      return true;
    }
    // Los cuadros de arriba: al tocarlos se ve de qué pedidos (o cuentas) sale el número.
    function abrirCuadro(cual) {
      if (cual === "hoy") return abrirLista({
        titulo: "Entregas hoy", lista: deHoy, resumen: resumenLista, vacio: "No hay entregas hoy.",
        cumple: (p) => p.fecha_entrega === hIso, nuevo: () => formPedido(null, hIso, recargar),
      });
      if (cual === "semana") return abrirLista({
        titulo: "Próximos 7 días", lista: deSemana, resumen: resumenLista, vacio: "No hay entregas en los próximos 7 días.",
        cumple: (p) => p.fecha_entrega > hIso && p.fecha_entrega <= semana,
        grupos: (l) => [...new Set(l.map((p) => p.fecha_entrega))].sort().map((f) => [fechaLarga(f), l.filter((p) => p.fecha_entrega === f)]),
      });
      if (cual === "cobrar") return abrirLista({
        titulo: "Por cobrar", lista: conDeuda, conFecha: true, vacio: "No queda nada por cobrar. 🎉",
        resumen: (l) => l.length + (l.length === 1 ? " pedido" : " pedidos") + ' · <span class="tl-neg">te deben ' + plata(l.reduce((s, p) => s + saldo(p), 0)) + "</span>",
        cumple: (p) => saldo(p) > 0,
        grupos: (l) => [["Entregados sin pagar", l.filter((p) => !abierto(p))], ["Por entregar", l.filter(abierto)]],
      });
      // Resultado del mes: el reporte lo explica completo; sin ese permiso, el resumen de esta pantalla.
      if (tienePermiso("reportes")) { ERM.y = y; ERM.m = mm; location.hash = "#/reportes/mes"; return; }
      document.getElementById("mes-card").scrollIntoView({ behavior: sinMovimiento() ? "auto" : "smooth", block: "center" });
    }
    // ----- Cuadros pequeños de próximas entregas -----
    const MAX_MINI = 5;
    const mini = (titulo, todas, vacio, conFecha, extra) => {
      // Los completados (pagados y entregados) van al final, en verde.
      const lista = todas.filter((p) => !completo(p)).concat(todas.filter(completo));
      return '<section class="tl-card tl-card--mini' + (extra || "") + '"><h3>' + titulo + ' <span class="tl-num">' + lista.length + "</span></h3>" +
      (lista.length
        ? '<ul class="tl-mini-lista">' + lista.slice(0, MAX_MINI).map((p) => itemCompacto(p, conFecha)).join("") + "</ul>" +
          (lista.length > MAX_MINI ? '<p class="tl-mini-mas">y ' + (lista.length - MAX_MINI) + " más en el calendario</p>" : "")
        : '<p class="tl-mini-vacio">' + vacio + "</p>") +
      "</section>";
    };

    const iva = alertaIva(), repetidos = puedeEditar("pedidos") ? paresRepetidos(todos) : [];
    main.innerHTML =
      '<div class="tl-head"><div><h1>Hola' + (nombre ? ", " + esc(nombre) : "") + "</h1></div>" +
      '<div class="tl-head-acc">' +
      (esAdmin() ? '<a class="tl-btn tl-btn--sec tl-solo-pc" href="#/control" id="chip-conectados" title="Panel de control"><i class="tl-punto"></i><span>Conectados</span></a>' : "") +
      '<a class="tl-btn tl-btn--sec" href="#/ruta">🚚 Ruta del día</a>' +
      "</div></div>" +
      '<div class="tl-metricas tl-metricas--ini">' +
      [["hoy", "Entregas hoy", deHoy.length, ""], ["semana", "Próximos 7 días", deSemana.length, ""], ["cobrar", "Por cobrar", plata(porCobrar), porCobrar ? "tl-neg" : ""],
        ["mes", "Resultado del mes", plata(resultado), resultado >= 0 ? "tl-pos" : "tl-neg"]].map((c) =>
        '<button type="button" class="tl-metrica tl-metrica--btn' + (c[0] === "hoy" ? " tl-metrica--oscura" : "") + '" data-cuadro="' + c[0] + '"><span>' + c[1] + '</span><strong class="' + c[3] + '">' + c[2] + "</strong></button>").join("") + "</div>" +
      (iva ? '<a class="tl-iva-barra' + (iva.ultimo ? " is-ultimo" : "") + '" href="https://www.sii.cl/" target="_blank" rel="noopener">' + IC.boleta + "<span><strong>Hay que pagar el IVA de " + esc(iva.periodo) + ".</strong> " + esc(iva.plazo) + ".</span><b>Ir a sii.cl →</b></a>" : "") +
      (despachosHoy ? '<a class="tl-ruta-banner" href="#/ruta"><span>🚚 Hoy hay <strong>' + despachosHoy + "</strong> despacho(s) por entregar</span><span>Ver la ruta del día →</span></a>" : "") +
      (atrasados.length ? '<div class="tl-error tl-bloque">Hay <strong>' + atrasados.length + "</strong> pedido(s) con fecha pasada que no están marcados como entregados.</div>" : "") +
      htmlRepetidos(repetidos) +
      (nuevosWeb.length ? '<section class="tl-card tl-card--web tl-bloque"><h2>🛒 Nuevos desde la página web <span class="tl-num">(' + nuevosWeb.length + ")</span></h2>" +
        '<p class="tl-ayuda-hoja" style="margin:0 0 10px">Ya están en la agenda. Ábrelos para confirmarlos y marcarlos como revisados.</p>' +
        '<ul class="tl-lista">' + nuevosWeb.map((p) => itemPedido(p, true)).join("") + "</ul></section>" : "") +
      '<div class="tl-agenda">' +
      '<section class="tl-card tl-cal-card" id="cal-card">' + htmlCalendario() + "</section>" +
      '<div class="tl-agenda-lado">' +
      '<section class="tl-card" id="dia-card">' + htmlDia() + "</section>" +
      '<section class="tl-card" id="mes-card"><h2 class="tl-cap">' + esc(mesNombre(y, mm)) + '</h2><dl class="tl-desglose">' +
      "<div><dt>Pedidos del mes</dt><dd>" + delMes.length + "</dd></div>" +
      "<div><dt>Ventas del mes</dt><dd>" + plata(ventasMes) + "</dd></div>" +
      "<div><dt>Gastos registrados</dt><dd>" + plata(gastosMes) + "</dd></div>" +
      '<div><dt>Resultado</dt><dd class="' + (resultado >= 0 ? "tl-pos" : "tl-neg") + '">' + plata(resultado) + "</dd></div></dl>" +
      (tienePermiso("reportes") || tienePermiso("gastos") ? '<div class="tl-botones-2">' + (tienePermiso("reportes") ? '<a class="tl-btn tl-btn--oro tl-rep-link" href="#/reportes/mes">' + IC.reportes + "Reporte del mes</a>" : "") + (tienePermiso("gastos") ? '<a class="tl-btn tl-btn--sec" href="#/costos/gastos">Ver gastos</a>' : "") + "</div>" : "") +
      "</section></div></div>" +
      '<div class="tl-proximas-cab"><h2 class="tl-seccion">Próximas entregas</h2><span class="tl-completo-ley">' + LEYENDA_COLORES + "</span></div>" +
      '<div class="tl-proximas tl-proximas--' + (atrasados.length ? 4 : 3) + '">' +
      mini("Hoy", deHoy, "No hay entregas hoy.") +
      mini("Mañana", deManana, "No hay entregas mañana.") +
      mini("Resto de la semana", proximos, "Nada más esta semana.", true) +
      (atrasados.length ? mini("Atrasados", atrasados, "", true, " tl-card--atrasado") : "") +
      "</div>" +
      '<p class="tl-elim-link"><button type="button" class="tl-elim-btn" data-acc="eliminados" title="Ver pedidos eliminados" aria-label="Ver pedidos eliminados">' + IC.basura + 'Eliminados</button></p>';

    if (esAdmin()) {
      const pintarChip = () => {
        const c = document.querySelector("#chip-conectados span");
        if (c && S.conectados) { const n = listaConectados().length; c.textContent = n + (n === 1 ? " conectado" : " conectados"); }
      };
      pintarChip();
      document.addEventListener("gc:presencia", pintarChip);
      alSalirVista = () => document.removeEventListener("gc:presencia", pintarChip);
    }

    const recargar = (fecha) => {
      if (fecha) { const d = desdeIso(fecha); EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = fecha; EP.tab = "cal"; }
      navegar();
    };
    // Desde Panel de control → «Por cobrar» se llega aquí con la lista abierta.
    if (subRuta() === "cobrar") { history.replaceState(null, "", location.pathname + location.search + "#/inicio"); abrirCuadro("cobrar"); }
    main.onclick = (e) => {
      const cuadro = e.target.closest("[data-cuadro]");
      if (cuadro) return abrirCuadro(cuadro.dataset.cuadro);
      const tab = e.target.closest("[data-tab]");
      if (tab) { EP.tab = tab.dataset.tab; return navegar(); }
      const dia = e.target.closest("[data-dia]");
      if (dia) {
        EP.sel = dia.dataset.dia;
        main.querySelectorAll(".tl-dia.is-sel").forEach((x) => x.classList.remove("is-sel"));
        dia.classList.add("is-sel");
        const card = document.getElementById("dia-card");
        card.innerHTML = htmlDia();
        if (!abrirDia(EP.sel) && !window.matchMedia("(min-width: 900px)").matches) card.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "mes-ant" || a === "mes-sig") {
        const d = new Date(EP.y, EP.m + (a === "mes-sig" ? 1 : -1), 1);
        EP.y = d.getFullYear(); EP.m = d.getMonth(); EP.sel = iso(d);
        return navegar();
      }
      if (a === "hoy") { EP.y = y; EP.m = mm; EP.sel = hIso; EP.tab = "cal"; return navegar(); }
      if (a === "eliminados") return verEliminados(() => navegar());
      if (a === "dup-unir") return unirPedidos(repetidos[+b.dataset.i], () => navegar());
      if (a === "dup-no") {
        const [x, z] = repetidos[+b.dataset.i];
        return conBoton(b, () => api.actualizar("pedidos", x.id, { no_duplicado: (x.no_duplicado || []).concat(z.id) }))
          .then(() => { toast("Anotado: son pedidos distintos"); navegar(); }).catch((ex) => toast(errorRepetidos(ex), true));
      }
      if (a === "nuevo") return formPedido(null, EP.sel >= hIso ? EP.sel : hIso, recargar);
      if (a === "nuevo-dia") return formPedido(null, EP.sel, recargar);
      if (a === "bloquear") return formBloqueo(filasBloq, null, EP.sel, recargar);
      if (a === "editar-bloq") return formBloqueo(filasBloq, +b.dataset.i, null, recargar);
      // Un bloqueo de varios días se edita (para acortarlo o quitarlo completo).
      if (a === "desbloquear" && finBloq(filasBloq[+b.dataset.i]) !== filasBloq[+b.dataset.i].desde) return formBloqueo(filasBloq, +b.dataset.i, null, recargar);
      if (a === "desbloquear") {
        const nuevas = filasBloq.slice();
        nuevas.splice(+b.dataset.i, 1);
        b.disabled = true;
        guardarBloqueos(nuevas).then(() => {
          toast("Día desbloqueado: se puede encargar otra vez");
          recargar(EP.sel);
        }).catch((ex) => { b.disabled = false; toast(errMsg(ex), true); });
        return;
      }
      if (a === "ver-pedido") {
        const p = todos.find((x) => String(x.id) === b.dataset.id);
        if (p) verPedido(p, () => navegar());
      }
    };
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

  /* Cualquier insumo se puede usar por unidad, por gramos o por mililitros.
     Convierte la cantidad de una línea a la unidad base del insumo (g, ml o unidad):
     entre gramos y mililitros se usa 1 ml ≈ 1 g; entre unidades y gramos, el
     «peso de 1 unidad» del insumo. null = falta ese peso para convertir. */
  function enBaseInsumo(ins, cant, unidad) {
    const fi = FAMILIA[ins.unidad], fl = FAMILIA[unidad];
    if (!fl) return null;
    if (fi === fl) return cant * FACTOR[unidad];
    const pu = num(ins.peso_unidad);
    if (fl === "u") return pu > 0 ? cant * pu : null;
    const g = cant * FACTOR[unidad];
    if (fi === "u") return pu > 0 ? g / pu : null;
    return g;
  }
  function costoLinea(l, insumos) {
    const ins = insumos[l.insumo_id];
    if (!ins || !num(l.cantidad)) return { costo: 0, ok: !!ins };
    const b = enBaseInsumo(ins, num(l.cantidad), l.unidad);
    if (b == null) return { costo: 0, ok: false };
    return { costo: costoBase(ins) * b, ok: true };
  }

  /* ---------- Cálculo de producción ----------
     Todo lo que se anota en una receta (insumos, horas de trabajo) es para la
     PREPARACIÓN COMPLETA. Cada producto se lleva la parte que le toca según
     su peso:  parte = peso del producto ÷ peso de la preparación.
     Ej.: una masa de 2.000 g da 13 muffins de 150 g, y cada muffin carga con
     150/2000 del costo de la masa (no con la receta entera).
     Si el producto no tiene peso, se entiende que es la preparación completa
     (por ejemplo, una torta entera). */
  function pesoPreparacion(lineas, insumos) {
    let g = 0;
    const sinPeso = [];
    lineas.forEach((l) => {
      const ins = insumos[l.insumo_id];
      if (!ins || !num(l.cantidad)) return;
      const fam = FAMILIA[l.unidad];
      if (!fam) return;
      if (fam === "u") {
        const pu = num(ins.peso_unidad);
        if (pu > 0) g += num(l.cantidad) * pu;
        else if (sinPeso.indexOf(ins.nombre) === -1) sinPeso.push(ins.nombre);
      } else g += num(l.cantidad) * FACTOR[l.unidad]; // gramos (o ml: 1 ml ≈ 1 g)
    });
    return { g, sinPeso };
  }

  /* Valores de costo que el pastelero define en CADA receta (valor hora,
     gastos operativos, ganancia y redondeo). Si una receta antigua no los
     tiene, se usan los de Ajustes, que también son los que trae una receta nueva. */
  const vacio = (x) => x === "" || x == null;
  function valoresReceta(r) {
    const aj = S.ajustes;
    return {
      valorHora: vacio(r.valor_hora) ? num(aj.valor_hora) : num(r.valor_hora),
      gastosPct: vacio(r.gastos_pct) ? num(aj.gastos_fijos_pct) : num(r.gastos_pct),
      margen: vacio(r.margen_pct) ? num(aj.margen_pct) : num(r.margen_pct),
      redondeo: Math.max(0, Math.round(vacio(r.redondeo) ? num(aj.redondeo) : num(r.redondeo))),
    };
  }

  // Costo y peso de la preparación completa (sin repartir).
  function calcularPreparacion(r, lineas, insumos) {
    const val = valoresReceta(r);
    const costoInsumos = lineas.reduce((s, l) => s + costoLinea(l, insumos).costo, 0);
    const manoObra = num(r.horas_trabajo) * val.valorHora;
    const auto = pesoPreparacion(lineas, insumos);
    const pesoManual = num(r.peso_total);
    const peso = pesoManual > 0 ? pesoManual : auto.g;
    // Precio de 1 kg del producto (sin caja ni empaque): costo del kilo
    // + gastos operativos + ganancia, redondeado.
    const directoKg = peso > 0 ? ((costoInsumos + manoObra) / peso) * 1000 : 0;
    const costoKg = directoKg * (1 + val.gastosPct / 100);
    return {
      val, costoInsumos, manoObra, pesoAuto: auto.g, sinPeso: auto.sinPeso, pesoManual, peso,
      costoKilo: directoKg, costoKg, sugeridoKg: redondearPrecio(costoKg * (1 + val.margen / 100), val.redondeo),
    };
  }

  // Redondeo del precio sugerido: el de Ajustes; para productos chicos
  // (menos de 10 veces el redondeo) se redondea más fino, a la quinta parte.
  function redondearPrecio(bruto, red) {
    red = Math.max(0, Math.round(num(red)));
    if (!(bruto > 0)) return 0;
    if (!red) return Math.round(bruto);
    const paso = bruto < red * 10 ? Math.max(10, Math.round(red / 5)) : red;
    return Math.ceil(bruto / paso) * paso;
  }

  // Costo y precio de UN producto de «pesoProd» gramos hecho con esa preparación.
  function calcularProducto(prep, r, pesoProd, venta) {
    const val = prep.val;
    const pp = num(pesoProd);
    const porPeso = pp > 0 && prep.peso > 0;
    // Sin gramaje: la preparación se reparte en las unidades que salen de la receta.
    const rinde = rindeDe(r);
    const parte = porPeso ? pp / prep.peso : 1 / rinde;
    const costoInsumos = prep.costoInsumos * parte;
    const manoObra = prep.manoObra * parte;
    const extra = num(r.costo_extra);
    const directo = costoInsumos + manoObra + extra;
    const gastosPct = val.gastosPct;
    const fijos = directo * gastosPct / 100;
    const costoTotal = directo + fijos;
    const margen = val.margen;
    const sugerido = redondearPrecio(costoTotal * (1 + margen / 100), val.redondeo);
    const v = num(venta);
    return {
      porPeso, parte, rinde, pesoProd: pp, unidades: porPeso ? prep.peso / pp : rinde,
      costoInsumos, manoObra, extra, fijos, gastosPct, costoTotal, margen, sugerido, ganancia: sugerido - costoTotal,
      venta: v, margenReal: v && costoTotal ? ((v - costoTotal) / costoTotal) * 100 : null,
    };
  }

  // Cuántos productos salen de una receta (1 = la preparación completa es un producto).
  const rindeDe = (r) => Math.max(1, Math.min(999, Math.round(num(r && r.rinde)) || 1));

  // Cómo está el precio de la vitrina frente al cálculo.
  function estadoVenta(c) {
    if (!c || !c.venta || !c.costoTotal) return null;
    if (c.venta < c.costoTotal) return ["neg", "Bajo el costo"];
    if (c.venta < c.sugerido) return ["med", "Bajo el sugerido"];
    return ["ok", "Cubre el sugerido"];
  }
  const gr = (g) => (g >= 1000 ? dec(Math.round(g / 10) / 100) + " kg" : Math.round(g) + " g");

  /* Productos que salen de una receta: cada tamaño del producto de la vitrina
     (con su peso y su precio) o, si es un producto nuevo, el de la receta. */
  function productosDeReceta(r, entrada) {
    if (entrada) {
      return entrada.ops.map((o) => ({ label: opcionGenerica(o.label) ? entrada.p.nombre : o.label, peso: num(o.peso), venta: o.precio }));
    }
    return [{ label: r.nombre || "Producto", peso: num(r.peso_unidad), venta: num(r.precio_venta) }];
  }
  // Calcula cada producto. Con varios tamaños, cada uno necesita su peso.
  function calcularItems(prep, r, items) {
    return items.map((it) => {
      if (items.length > 1 && !(it.peso > 0)) return { it, falta: "peso" };
      if (it.peso > 0 && !(prep.peso > 0)) return { it, falta: "prep" };
      return { it, c: calcularProducto(prep, r, it.peso, it.venta) };
    });
  }

  // Precio sugerido: 1 kg y 1 unidad (con el gramaje que definió el pastelero).
  function htmlPrecios(prep, c, etiqueta) {
    return '<p class="tl-rc-tit-precio">Precio sugerido</p><div class="tl-precio-final tl-precio-doble">' +
      '<div><span>1 kg</span><strong>' + (prep.sugeridoKg ? plata(prep.sugeridoKg) : "—") + "</strong>" +
      "<small>" + (prep.sugeridoKg ? "Costo del kilo con gastos " + plata(prep.costoKg) : "Falta el peso de la preparación") + "</small></div>" +
      (c ? "<div><span>Por unidad" + (c.porPeso ? " · " + gr(c.pesoProd) : "") + "</span><strong>" + plata(c.sugerido) + "</strong>" +
        "<small>" + (etiqueta && etiqueta !== "Por unidad" ? esc(etiqueta) + " · " : "") + (c.porPeso ? "Salen " + dec(Math.floor(c.unidades * 10) / 10) + " por preparación" : c.rinde > 1 ? "Salen " + c.rinde + " de esta receta" : "La preparación completa") + (c.extra ? " · incluye empaque" : "") + "</small></div>" : "") +
      "</div>";
  }

  function htmlPrep(prep) {
    return '<h2>Preparación completa</h2><dl class="tl-desglose">' +
      "<div><dt>Insumos</dt><dd>" + plata(prep.costoInsumos) + "</dd></div>" +
      "<div><dt>Mano de obra <small>(" + plata(prep.val.valorHora) + "/h)</small></dt><dd>" + plata(prep.manoObra) + "</dd></div>" +
      "<div><dt>Peso <small>(" + (prep.pesoManual > 0 ? "pesado por ti" : "suma de los insumos") + ")</small></dt><dd>" + (prep.peso > 0 ? gr(prep.peso) : "—") + "</dd></div>" +
      (prep.peso > 0 ? "<div><dt>Costo directo por kilo <small>(insumos + mano de obra)</small></dt><dd>" + plata(prep.costoKilo) + "</dd></div>" : "") +
      "</dl>" +
      (prep.sinPeso.length ? '<div class="tl-aviso" style="margin-top:10px">Sin peso por unidad: <strong>' + esc(prep.sinPeso.join(", ")) + "</strong>. Agrégalo en Insumos (por ejemplo, 1 huevo = 55 g) para que cuente en el peso de la preparación. Si no se come (cajas, velas), no hace falta.</div>" : "");
  }

  function htmlProducto(c, prep, etiqueta) {
    const est = estadoVenta(c);
    return htmlPrecios(prep, c, etiqueta) + '<h3 class="tl-rc-sub">Costo de una unidad</h3><dl class="tl-desglose">' +
      (c.porPeso ? "<div><dt>Parte de la preparación <small>(" + gr(c.pesoProd) + ")</small></dt><dd>" + dec(Math.round(c.parte * 1000) / 10) + "%</dd></div>"
        : c.rinde > 1 ? "<div><dt>Parte de la preparación <small>(1 de " + c.rinde + ")</small></dt><dd>" + dec(Math.round(c.parte * 1000) / 10) + "%</dd></div>" : "") +
      "<div><dt>Insumos" + (c.porPeso ? " de este producto" : "") + "</dt><dd>" + plata(c.costoInsumos) + "</dd></div>" +
      "<div><dt>Mano de obra</dt><dd>" + plata(c.manoObra) + "</dd></div>" +
      "<div><dt>Caja o empaque</dt><dd>" + plata(c.extra) + "</dd></div>" +
      "<div><dt>Gastos operativos <small>(" + dec(c.gastosPct) + "%)</small></dt><dd>" + plata(c.fijos) + "</dd></div>" +
      '<div><dt><strong style="color:var(--texto)">Costo del producto</strong></dt><dd>' + plata(c.costoTotal) + "</dd></div>" +
      "<div><dt>Ganancia <small>(" + dec(c.margen) + "%)</small></dt><dd class=\"tl-pos\">" + plata(c.ganancia) + "</dd></div></dl>" +
      (c.venta && est ? '<div class="' + (est[0] === "neg" ? "tl-error" : est[0] === "med" ? "tl-aviso" : "tl-ok") + '" style="margin-top:12px">Precio actual ' + plata(c.venta) + ": " +
        (est[0] === "neg" ? "<strong>no cubre el costo</strong> (pierdes " + plata(c.costoTotal - c.venta) + ")."
          : "ganancia de " + plata(c.venta - c.costoTotal) + " (" + dec(Math.round(c.margenReal)) + "% sobre el costo)" + (est[0] === "med" ? ", " + plata(c.sugerido - c.venta) + " bajo el sugerido." : ".")) + "</div>" : "");
  }

  const EC = { tab: "recetas", buscar: "", filtro: "todos" };

  // Cada producto de la vitrina tiene (o le falta) su receta.
  const opcionGenerica = (t) => !t || /^precio [úu]nico$/i.test(String(t).trim());
  function entradasVitrina(productos, recetas) {
    const porProducto = {};
    recetas.forEach((r) => { if (r.producto_id && !porProducto[r.producto_id]) porProducto[r.producto_id] = r; });
    return productos.map((p) => {
      const ops = (Array.isArray(p.opciones) ? p.opciones : []).filter((o) => o && (o.label || o.price))
        .map((o) => ({ label: String(o.label || "").trim(), precio: num(o.price) || null, peso: num(o.peso) || null }));
      return { p, ops: ops.length ? ops : [{ label: "", precio: null, peso: null }], receta: porProducto[p.id] || null };
    });
  }

  async function vistaCobro(main, vigente) {
    const [insumosL, recetas, ri, productosL, catsNuevas] = await Promise.all([
      api.listar("insumos", { orden: ["nombre"] }),
      api.listar("recetas", { orden: ["nombre"] }),
      api.listar("receta_insumos"),
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
    ]);
    if (!vigente()) return;
    cargarCategorias(catsNuevas);
    const insumos = {};
    insumosL.forEach((i) => { insumos[i.id] = i; });
    const lineasDe = (id) => ri.filter((l) => l.receta_id === id);
    const entradas = entradasVitrina(productosL, recetas);
    const usadas = new Set(entradas.filter((e) => e.receta).map((e) => e.receta.id));
    const otras = recetas.filter((r) => !usadas.has(r.id));
    const conReceta = entradas.filter((e) => e.receta).length;

    // Fila de una receta armada: cada tamaño con su peso y precio sugerido.
    function filaReceta(r, entrada, attrs) {
      const prep = calcularPreparacion(r, lineasDe(r.id), insumos);
      const calc = calcularItems(prep, r, productosDeReceta(r, entrada));
      const n = lineasDe(r.id).length;
      const peor = calc.some((x) => x.falta) ? "falta" : calc.map((x) => (estadoVenta(x.c) || [""])[0]).reduce((a, b) => (a === "neg" || b === "neg" ? "neg" : a === "med" || b === "med" ? "med" : a || b), "");
      const detalle = calc.map((x) => '<span class="tl-rc-tam">' + esc(calc.length > 1 ? x.it.label : x.it.peso > 0 ? gr(x.it.peso) : "Preparación completa") +
        (x.falta ? ' <em class="tl-neg">' + (x.falta === "peso" ? "falta el peso" : "falta el peso de la preparación") + "</em>"
          : (calc.length > 1 ? " · " + gr(x.it.peso) : "") + ": <b>" + plata(x.c.sugerido) + "</b>" + (x.c.venta ? " <small>(vendes a " + plata(x.c.venta) + ")</small>" : "")) + "</span>").join("");
      const uno = calc.length === 1 && calc[0].c ? calc[0].c : null;
      return '<li><button type="button" class="tl-item tl-rc-item" ' + attrs + ">" +
        '<span class="tl-rc-estado tl-rc-estado--ok" aria-hidden="true">' + IC.ok + "</span>" +
        '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(entrada ? entrada.p.nombre : r.nombre) + "</span>" +
        '<span class="tl-item-sub">' + n + (n === 1 ? " insumo" : " insumos") + (prep.peso > 0 ? " · preparación de " + gr(prep.peso) : "") + (prep.sugeridoKg ? ' · <b class="tl-rc-kg">' + plata(prep.sugeridoKg) + " el kg</b>" : "") + "</span>" +
        '<span class="tl-rc-tams">' + detalle + "</span></span>" +
        '<span class="tl-item-der">' + (uno ? "<strong>" + plata(uno.sugerido) + "</strong>" : "<strong>" + calc.length + " tamaños</strong>") +
        '<small class="tl-item-sub ' + (peor === "neg" || peor === "falta" ? "tl-neg" : "") + '">' +
        (peor === "falta" ? "Falta el peso" : peor === "neg" ? "Bajo el costo" : peor === "med" ? "Bajo el sugerido" : "sugerido") + "</small></span></button></li>";
    }
    // Producto de la vitrina que aún no tiene receta.
    function filaFalta(e, i) {
      const precios = e.ops.filter((o) => o.precio).map((o) => (opcionGenerica(o.label) ? "" : o.label + " ") + plata(o.precio));
      return '<li><button type="button" class="tl-item tl-rc-item tl-rc-item--falta" data-acc="completar" data-e="' + i + '">' +
        '<span class="tl-rc-estado" aria-hidden="true">' + IC.mas + "</span>" +
        '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(e.p.nombre) + "</span>" +
        '<span class="tl-item-sub">Sin receta' + (precios.length ? " · en la vitrina: " + esc(precios.join(" · ")) : "") + "</span></span>" +
        '<span class="tl-item-der"><span class="tl-rc-completar">Completar<span class="tl-rc-txt-largo">&nbsp;receta</span></span></span></button></li>';
    }

    function pintar() {
      const q = EC.buscar.toLowerCase();
      let cuerpo;
      if (EC.tab === "recetas") {
        const coincide = (t) => !q || String(t).toLowerCase().includes(q);
        const pasaFiltro = (tiene) => EC.filtro === "todos" || (EC.filtro === "con") === tiene;
        const visibles = entradas.map((e, i) => [e, i]).filter((x) => coincide(x[0].p.nombre) && pasaFiltro(!!x[0].receta));
        const cats = Object.keys(CATEGORIAS_VITRINA);
        visibles.forEach((x) => { if (cats.indexOf(x[0].p.categoria) === -1) cats.push(x[0].p.categoria); });
        const grupos = cats.map((c) => ({ c, items: visibles.filter((x) => x[0].p.categoria === c) })).filter((g) => g.items.length);
        const otrasV = otras.filter((r) => coincide(r.nombre) && pasaFiltro(true));
        const pct = entradas.length ? Math.round((conReceta / entradas.length) * 100) : 0;
        cuerpo =
          (!insumosL.length ? '<div class="tl-aviso" style="margin-bottom:14px">Para completar una receta, primero agrega tus <strong>insumos</strong> (harina, huevos, mantequilla…) en la pestaña Insumos, con lo que pagaste por ellos.</div>' : "") +
          (entradas.length
            ? '<div class="tl-rc-resumen"><div><strong>' + conReceta + " de " + entradas.length + "</strong> productos de la vitrina tienen receta" +
              '<div class="tl-rc-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div></div>' +
              '<div class="tl-tabs tl-tabs--mini tl-rc-filtro" role="tablist">' + [["todos", "Todos"], ["sin", "Sin receta (" + (entradas.length - conReceta) + ")"], ["con", "Con receta"]]
                .map((x) => '<button type="button" role="tab" data-filtro="' + x[0] + '" class="' + (EC.filtro === x[0] ? "is-activo" : "") + '">' + x[1] + "</button>").join("") + "</div></div>" +
              '<p class="tl-rc-ayuda">La receta es la <strong>preparación completa</strong> (toda la masa, todo el relleno). Cada producto se lleva la parte que le toca según su <strong>peso</strong>.</p>'
            : '<div class="tl-vacio" style="margin-bottom:14px">Aún no hay productos en la vitrina. Cuando los agregues en <a href="#/web/productos">Página web → Productos → Catálogo</a> aparecerán aquí para completar su receta.</div>') +
          grupos.map((g) => '<h3 class="tl-grupo">' + esc(CATEGORIAS_VITRINA[g.c] || g.c) + " <span>(" + g.items.filter((x) => x[0].receta).length + "/" + g.items.length + ")</span></h3>" +
            '<ul class="tl-lista">' + g.items.map((x) => x[0].receta
              ? filaReceta(x[0].receta, x[0], 'data-acc="receta" data-id="' + x[0].receta.id + '" data-e="' + x[1] + '"')
              : filaFalta(x[0], x[1])).join("") + "</ul>").join("") +
          (otrasV.length || (!q && EC.filtro !== "sin")
            ? '<h3 class="tl-grupo">Productos nuevos y otras recetas <span>(' + otrasV.length + ")</span></h3>" +
              (otrasV.length
                ? '<ul class="tl-lista">' + otrasV.map((r) => filaReceta(r, null, 'data-acc="receta" data-id="' + r.id + '"')).join("") + "</ul>"
                : '<p class="tl-grupo-vacio">Para un producto que aún no está en la vitrina, usa el botón «Nueva receta».</p>')
            : "") +
          (q && !grupos.length && !otrasV.length ? '<div class="tl-vacio">Ninguna receta coincide.</div>' : "");
      } else {
        const lista = insumosL.filter((i) => !q || i.nombre.toLowerCase().includes(q));
        cuerpo = lista.length
          ? '<ul class="tl-lista">' + lista.map((i) => {
            const fam = FAMILIA[i.unidad];
            const ref = fam === "u" ? plata(costoBase(i)) + " c/u" : fam === "masa" ? plata(costoBase(i) * 1000) + "/kg" : plata(costoBase(i) * 1000) + "/litro";
            return '<li><button type="button" class="tl-item" data-acc="insumo" data-id="' + i.id + '">' +
              '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(i.nombre) + "</span>" +
              '<span class="tl-item-sub">' + dec(i.cantidad_compra) + " " + esc(UNIDADES[i.unidad]) + " a " + plata(i.precio_compra) +
              (num(i.peso_unidad) > 0 ? " · 1 unidad = " + dec(num(i.peso_unidad)) + " g" : fam === "u" ? ' · <span class="tl-neg">sin peso por unidad</span>' : "") + "</span></span>" +
              '<span class="tl-item-der"><strong>' + ref + "</strong></span></button></li>";
          }).join("") + "</ul>"
          : '<div class="tl-vacio">' + (q ? "Ningún insumo coincide." : "Agrega tu primer insumo: nombre, cuánto compraste y cuánto pagaste.") + "</div>";
      }
      main.innerHTML =
        '<div class="tl-head"><div><h1>Costos y precio de venta</h1><p>Registra tus insumos y calcula cuánto cobrar por cada producto.</p></div>' +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + (EC.tab === "recetas" ? "Nueva receta" : "Nuevo insumo") + "</button></div>" +
        '<div class="tl-tabs" role="tablist"><button type="button" role="tab" data-tab="recetas" class="' + (EC.tab === "recetas" ? "is-activo" : "") + '">Recetas (' + recetas.length + ")</button>" +
        '<button type="button" role="tab" data-tab="insumos" class="' + (EC.tab === "insumos" ? "is-activo" : "") + '">Insumos (' + insumosL.length + ")</button></div>" +
        '<div class="tl-form" style="margin-bottom:12px"><input type="search" id="cb-buscar" placeholder="Buscar…" value="' + esc(EC.buscar) + '" aria-label="Buscar"></div>' +
        '<div id="cb-lista">' + cuerpo + "</div>" +
        '<p style="font-size:0.8rem;color:var(--suave);margin-top:16px">Cada receta define su valor hora, gastos operativos, ganancia y redondeo. Una receta nueva parte con los de Ajustes: valor hora ' + plata(S.ajustes.valor_hora) + " · gastos " + dec(S.ajustes.gastos_fijos_pct) + "% · ganancia " + dec(S.ajustes.margen_pct) + "% · redondeo " + plata(S.ajustes.redondeo) + ' — <a href="#/web/ajustes">cambiar</a></p>';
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
      const fl = e.target.closest("[data-filtro]");
      if (fl) { EC.filtro = fl.dataset.filtro; return pintar(); }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "nuevo") return EC.tab === "recetas" ? editorReceta(null, insumosL, insumos, [], navegar, null, entradas) : formInsumo(null, navegar);
      if (a === "insumo") return formInsumo(insumos[b.dataset.id], navegar);
      if (a === "completar") return editorReceta(null, insumosL, insumos, [], navegar, entradas[+b.dataset.e], entradas);
      if (a === "receta") {
        const r = recetas.find((x) => String(x.id) === b.dataset.id);
        if (r) editorReceta(r, insumosL, insumos, lineasDe(r.id), navegar, b.dataset.e != null ? entradas[+b.dataset.e] : null, entradas);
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
        '<div class="tl-campo"><span>¿Cómo lo compras?</span><div class="tl-ins-tipo" role="radiogroup">' +
        [["masa", "Por gramaje", "g o kg"], ["vol", "Por mililitros", "ml o litros"], ["u", "Por unidad", "huevos, cajas…"]].map(([k, n, d]) =>
          '<label><input type="radio" name="tipo" value="' + k + '"' + (FAMILIA[v.unidad] === k ? " checked" : "") + "><span><strong>" + n + "</strong><small>" + d + "</small></span></label>").join("") + "</div></div>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Cantidad comprada *</span><input name="cantidad_compra" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v.cantidad_compra) + '"></label>' +
        '<label class="tl-campo" id="ins-uni"><span>Unidad</span><select name="unidad"></select></label></div>' +
        '<label class="tl-campo"><span>Precio pagado por esa cantidad ($) *</span><input name="precio_compra" type="number" inputmode="numeric" min="0" step="1" value="' + (v.precio_compra != null ? v.precio_compra : "") + '"></label>' +
        '<label class="tl-campo" id="ins-peso"><span>Peso de 1 unidad (g)</span><input name="peso_unidad" type="number" inputmode="decimal" min="0" step="any" placeholder="Ej.: 55 (un huevo)" value="' + (num(v.peso_unidad) > 0 ? esc(v.peso_unidad) : "") + '"><small></small></label>' +
        '<p class="tl-ins-nota">En las recetas podrás agregarlo por <strong>unidad</strong>, <strong>gramos</strong> o <strong>mililitros</strong>: se convierte solo (1 ml ≈ 1 g; para unidades se usa el peso de 1 unidad).</p>' +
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
    const $peso = m.el.querySelector("#ins-peso");
    const $uni = m.el.querySelector("#ins-uni");
    // Unidades según cómo se compra: gramaje (g/kg), mililitros (ml/litro) o por unidad.
    const pintarUnidades = () => {
      const fam = (f.querySelector('[name="tipo"]:checked') || {}).value || "masa";
      const previa = f.unidad.value || v.unidad;
      const lista = UNIDADES_DE[fam];
      f.unidad.innerHTML = lista.map((u) => '<option value="' + u + '"' + (u === previa ? " selected" : "") + ">" + UNIDADES[u] + "</option>").join("");
      if (lista.indexOf(previa) === -1) f.unidad.value = fam === "u" ? "unidad" : fam === "masa" ? "kg" : "l";
      $uni.hidden = fam === "u";
      $peso.querySelector("small").textContent = fam === "u"
        ? "Sirve para usarlo en gramos en las recetas y para el peso de la preparación. Déjalo vacío si no se come (cajas, velas)."
        : "Opcional: escríbelo si a veces lo usas por unidad (ej.: 1 barra de chocolate = 20 g, 1 sobre = 10 g).";
    };
    f.addEventListener("change", (e) => { if (e.target.name === "tipo") { pintarUnidades(); actualizarRef(); } });
    f.addEventListener("input", actualizarRef);
    pintarUnidades(); actualizarRef();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = { nombre: d.nombre, unidad: d.unidad, cantidad_compra: num(d.cantidad_compra), precio_compra: Math.round(num(d.precio_compra)), notas: d.notas, actualizado: new Date().toISOString() };
      // Peso por unidad (columna nueva de supabase.sql): solo se envía si se usa.
      const pu = num(d.peso_unidad);
      if (pu > 0 || (ins && "peso_unidad" in ins)) fila.peso_unidad = pu > 0 ? pu : null;
      if (!fila.nombre || fila.cantidad_compra <= 0 || d.precio_compra === "" || fila.precio_compra < 0) { err.textContent = "Completa nombre, cantidad (mayor que 0) y precio."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => (ins ? api.actualizar("insumos", ins.id, fila) : api.crear("insumos", fila)));
        toast(ins ? "Insumo actualizado" : "Insumo agregado");
        m.cerrar(); alGuardar();
      } catch (ex) { err.textContent = /peso_unidad/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado (peso por unidad)." : errMsg(ex); err.hidden = false; }
    });
    m.el.addEventListener("click", async (e) => {
      if (!e.target.closest("[data-acc=borrar]")) return;
      if (!(await confirmar("Eliminar insumo", "Se borrará «" + ins.nombre + "». Si alguna receta lo usa, primero quítalo de esa receta."))) return;
      try { await api.borrar("insumos", ins.id); toast("Insumo eliminado"); m.cerrar(); alGuardar(); }
      catch (ex) { toast(errMsg(ex), true); }
    });
  }

  function editorReceta(receta, insumosL, insumos, lineasIniciales, alGuardar, entrada, entradas) {
    if (!insumosL.length) { toast("Primero agrega al menos un insumo", true); EC.tab = "insumos"; return navegar(); }
    entradas = entradas || [];
    const v = Object.assign({ horas_trabajo: 0, costo_extra: 0 }, receta || {});
    const vInicial = valoresReceta(v); // lo que la receta ya definió, o lo de Ajustes
    if (!receta && entrada) v.nombre = entrada.p.nombre;
    // Producto de la vitrina unido a la receta (y una copia editable de sus pesos).
    let prod = entrada || (receta && receta.producto_id ? entradas.find((e) => e.p.id === receta.producto_id) : null) || null;
    let pesos = prod ? prod.ops.map((o) => (o.peso ? String(o.peso) : "")) : [];
    const lineas = lineasIniciales.map((l) => ({ insumo_id: String(l.insumo_id), cantidad: l.cantidad, unidad: l.unidad }));
    if (!lineas.length) lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
    const opcionesInsumo = (sel) => '<option value="">Elegir insumo…</option>' +
      insumosL.map((i) => '<option value="' + i.id + '"' + (String(i.id) === String(sel) ? " selected" : "") + ">" + esc(i.nombre) + "</option>").join("");
    const opcionesVinculo = '<option value="">Producto nuevo (aún no está en la vitrina)</option>' +
      entradas.map((e) => {
        const ocupada = e.receta && (!receta || e.receta.id !== receta.id);
        return '<option value="' + e.p.id + '"' + (prod && prod.p.id === e.p.id ? " selected" : "") + (ocupada ? " disabled" : "") + ">" +
          esc(e.p.nombre + (ocupada ? " (ya tiene receta)" : "")) + "</option>";
      }).join("");
    const m = abrirModal({
      titulo: receta ? receta.nombre : entrada ? "Completar receta" : "Nueva receta",
      ancha: true,
      clase: "tl-modal--receta",
      html:
        '<form class="tl-form" novalidate><div class="tl-rc-layout"><div class="tl-editor">' +
        '<section class="tl-rc-bloque"><div class="tl-fila">' +
        '<label class="tl-campo"><span>Producto de la vitrina</span><select name="vinculo">' + opcionesVinculo + "</select></label>" +
        '<label class="tl-campo"><span>Nombre de la receta *</span><input name="nombre" placeholder="Ej: Masa de muffins de vainilla" value="' + esc(v.nombre) + '" required></label></div>' +
        '<small class="tl-rc-ayuda">Unida a un producto, se calcula cada uno de sus tamaños y se compara con su precio en guscake.cl.</small></section>' +
        '<section class="tl-rc-bloque"><h3 class="tl-rc-paso"><b>1</b>Ingredientes de la preparación completa</h3>' +
        '<div class="tl-linea tl-linea--cab" aria-hidden="true"><span>Insumo</span><span>Cantidad</span><span>Unidad</span><span>Costo</span><span></span></div>' +
        '<div class="tl-lineas" id="rc-lineas"></div>' +
        '<div id="rc-faltan"></div>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm tl-rc-add" data-acc="add">' + IC.mas + "Agregar insumo</button></section>" +
        '<section class="tl-rc-bloque"><h3 class="tl-rc-paso"><b>2</b>Mano de obra y costos</h3><div class="tl-rc-campos">' +
        '<label class="tl-campo"><span>Horas de trabajo</span><input name="horas_trabajo" type="number" inputmode="decimal" min="0" step="0.25" value="' + esc(v.horas_trabajo) + '"><small>De toda la preparación.</small></label>' +
        '<label class="tl-campo"><span>Valor hora ($)</span><input name="valor_hora" type="number" inputmode="numeric" min="0" step="1" value="' + esc(vInicial.valorHora) + '"><small>En Ajustes: ' + plata(S.ajustes.valor_hora) + "</small></label>" +
        '<label class="tl-campo"><span>Empaque c/u ($)</span><input name="costo_extra" type="number" inputmode="numeric" min="0" step="1" value="' + esc(v.costo_extra) + '"><small>Caja, base, cinta.</small></label>' +
        '<label class="tl-campo"><span>Gastos op. (%)</span><input name="gastos_pct" type="number" inputmode="decimal" min="0" step="0.5" value="' + esc(vInicial.gastosPct) + '"><small>Gas, luz, agua. Ajustes: ' + dec(S.ajustes.gastos_fijos_pct) + "%</small></label>" +
        '<label class="tl-campo"><span>Ganancia (%)</span><input name="margen_pct" type="number" inputmode="decimal" min="0" step="1" value="' + esc(vInicial.margen) + '"><small>Sobre el costo. Ajustes: ' + dec(S.ajustes.margen_pct) + "%</small></label>" +
        '<label class="tl-campo"><span>Redondear a ($)</span><input name="redondeo" type="number" inputmode="numeric" min="0" step="10" value="' + esc(vInicial.redondeo) + '"><small>0 = sin redondear.</small></label>' +
        "</div></section>" +
        '<section class="tl-rc-bloque"><h3 class="tl-rc-paso"><b>3</b>Cuántos salen, pesos y gramaje</h3>' +
        '<div class="tl-rinde"><div class="tl-rinde-txt"><strong>¿Cuántos productos salen de esta receta?</strong><small id="rc-rinde-ayuda">Por ejemplo, si con esta receta haces 3 tortas, pon 3: el costo y el precio se calculan por unidad.</small></div>' +
        '<div class="tl-rinde-ctl"><button type="button" class="tl-rinde-btn" data-acc="rinde-menos" aria-label="Uno menos">−</button>' +
        '<input name="rinde" type="number" inputmode="numeric" min="1" max="999" step="1" value="' + rindeDe(v) + '" aria-label="Productos que salen de la receta">' +
        '<button type="button" class="tl-rinde-btn" data-acc="rinde-mas" aria-label="Uno más">+</button></div></div>' +
        '<label class="tl-campo"><span>Peso final de la preparación (g)</span><input name="peso_total" type="number" inputmode="decimal" min="0" step="any" id="rc-peso-total" value="' + (num(v.peso_total) > 0 ? esc(v.peso_total) : "") + '"><small id="rc-peso-ayuda">Vacío = suma de los insumos. Si horneas, pesa el resultado.</small></label>' +
        '<div id="rc-prods"></div></section>' +
        '<section class="tl-rc-bloque"><label class="tl-campo"><span>Notas</span><textarea name="notas" placeholder="Pasos, tamaño del molde, temperatura del horno…">' + esc(v.notas) + "</textarea></label></section>" +
        '</div><aside class="tl-rc-lado"><div class="tl-card" id="rc-calc"></div></aside></div>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (receta ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar receta</button></div>' +
        '<div class="tl-rc-mini" id="rc-mini" aria-live="polite"></div></form>',
    });
    const f = m.el.querySelector("form");
    const $lin = m.el.querySelector("#rc-lineas");
    const $faltan = m.el.querySelector("#rc-faltan");
    // Enter en el peso guarda ese peso (no la receta completa).
    $faltan.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.pu) { e.preventDefault(); const b = $faltan.querySelector('[data-acc="guardar-pu"][data-id="' + e.target.dataset.pu + '"]'); if (b) b.click(); } });
    let claveFaltan = "";
    // Insumos que se usan en otra unidad (gramos ↔ unidades) y no tienen su peso de 1 unidad:
    // se pide ahí mismo, sin salir de la receta, y queda guardado en el insumo.
    function pintarFaltan() {
      const ids = [];
      lineas.forEach((l) => {
        const ins = insumos[l.insumo_id];
        if (ins && num(l.cantidad) && enBaseInsumo(ins, num(l.cantidad), l.unidad) == null && ids.indexOf(String(ins.id)) === -1) ids.push(String(ins.id));
      });
      const clave = ids.join(",");
      if (clave === claveFaltan) return;
      claveFaltan = clave;
      $faltan.innerHTML = ids.length ? '<div class="tl-rc-faltan"><p>Para usar estos insumos en gramos o en unidades, indica cuánto pesa <strong>1 unidad</strong> (queda guardado en el insumo):</p>' +
        ids.map((id) => '<div class="tl-rc-faltan-fila"><span>1 ' + esc(/huevo/i.test(insumos[id].nombre) ? "huevo" : "unidad de " + insumos[id].nombre) + " =</span>" +
          '<input type="number" inputmode="decimal" min="0" step="any" data-pu="' + id + '" placeholder="' + (/huevo/i.test(insumos[id].nombre) ? "Ej.: 55" : "Ej.: 20") + '" aria-label="Gramos de 1 unidad de ' + esc(insumos[id].nombre) + '"><span>g</span>' +
          '<button type="button" class="tl-btn tl-btn--oro tl-btn--sm" data-acc="guardar-pu" data-id="' + id + '">Guardar</button></div>').join("") + "</div>" : "";
    }
    const $calc = m.el.querySelector("#rc-calc");
    const $prods = m.el.querySelector("#rc-prods");
    const $mini = m.el.querySelector("#rc-mini");
    // Producto nuevo: su peso y su precio se guardan en la receta.
    let pesoNuevo = num(v.peso_unidad) > 0 ? String(v.peso_unidad) : "";
    let ventaNueva = v.precio_venta != null ? String(v.precio_venta) : "";

    function items() {
      if (prod) return prod.ops.map((o, i) => ({ label: opcionGenerica(o.label) ? prod.p.nombre : o.label, peso: num(pesos[i]), venta: o.precio }));
      return [{ label: f.elements.nombre.value.trim() || "Producto", peso: num(pesoNuevo), venta: num(ventaNueva) }];
    }

    // Tabla de productos (estructura). Los números se actualizan en recalcular().
    function pintarProds() {
      if (prod) {
        $prods.innerHTML = '<div class="tl-rc-prods">' +
          '<div class="tl-rc-prod tl-rc-prod--cab"><span>Producto</span><span>Gramos</span><span>Costo</span><span>Precio unidad</span><span>Vitrina</span></div>' +
          prod.ops.map((o, i) => '<div class="tl-rc-prod" data-p="' + i + '">' +
            '<span class="tl-rc-prod-nom">' + esc(opcionGenerica(o.label) ? prod.p.nombre : o.label) + "</span>" +
            '<input type="number" inputmode="decimal" min="0" step="any" data-peso="' + i + '" placeholder="150 g" aria-label="Peso en gramos" value="' + esc(pesos[i]) + '">' +
            '<span data-r="costo">—</span><span data-r="sug">—</span><span data-r="venta">' + (o.precio ? plata(o.precio) : "—") + "</span></div>").join("") +
          "</div><small class=\"tl-rc-ayuda\">" + (prod.ops.length > 1
            ? "Escribe cuántos gramos lleva cada producto. El gramaje queda guardado en el producto."
            : "Escribe cuántos gramos pesa una unidad (por ejemplo, un muffin de 150 g). Vacío = se reparte en las unidades que salen de la receta.") + "</small>";
      } else {
        $prods.innerHTML = '<div class="tl-fila"><label class="tl-campo"><span>Gramos de cada unidad</span><input type="number" inputmode="decimal" min="0" step="any" id="rc-peso-nuevo" placeholder="Opcional (vacío = según cuántos salen)" value="' + esc(pesoNuevo) + '"></label>' +
          '<label class="tl-campo"><span>Precio actual de venta ($)</span><input type="number" inputmode="numeric" min="0" step="1" id="rc-venta-nueva" placeholder="Opcional, para comparar" value="' + esc(ventaNueva) + '"></label></div>';
      }
    }

    function pintarLineas() {
      $lin.innerHTML = lineas.map((l, i) => {
        const unidades = ["g", "kg", "ml", "l", "unidad"];
        return '<div class="tl-linea" data-i="' + i + '">' +
          '<select data-k="insumo_id" aria-label="Insumo">' + opcionesInsumo(l.insumo_id) + "</select>" +
          '<input data-k="cantidad" type="number" inputmode="decimal" min="0" step="any" placeholder="Cant." aria-label="Cantidad" value="' + esc(l.cantidad) + '">' +
          '<select data-k="unidad" aria-label="Unidad">' + unidades.map((u) => '<option value="' + u + '"' + (u === l.unidad ? " selected" : "") + ">" + u + "</option>").join("") + "</select>" +
          '<span class="tl-linea-costo">—</span>' +
          '<button type="button" class="tl-icono-btn" data-acc="quitar" aria-label="Quitar">' + IC.cerrar + "</button></div>";
      }).join("");
    }

    function recalcular() {
      const d = leerForm(f);
      const prep = calcularPreparacion(d, lineas, insumos);
      const calc = calcularItems(prep, d, items());
      f.elements.peso_total.placeholder = prep.pesoAuto > 0 ? "Auto: " + Math.round(prep.pesoAuto) : "";
      // costo de cada insumo
      $lin.querySelectorAll(".tl-linea").forEach((el) => {
        const l = lineas[+el.dataset.i];
        const ins = insumos[l.insumo_id];
        const c = costoLinea(l, insumos);
        el.querySelector(".tl-linea-costo").innerHTML = ins && num(l.cantidad) ? (c.ok ? plata(c.costo) : '<em class="tl-neg" title="Indica abajo cuánto pesa 1 unidad de ' + esc(ins.nombre) + '">Falta peso ↓</em>') : "—";
      });
      pintarFaltan();
      // tabla de tamaños
      calc.forEach((x, i) => {
        const fila = $prods.querySelector('[data-p="' + i + '"]');
        if (!fila) return;
        const est = estadoVenta(x.c);
        fila.className = "tl-rc-prod" + (x.falta ? " is-falta" : est ? " is-" + est[0] : "");
        fila.querySelector('[data-r="costo"]').textContent = x.c ? plata(x.c.costoTotal) : "—";
        fila.querySelector('[data-r="sug"]').textContent = x.c ? plata(x.c.sugerido) : x.falta === "peso" ? "Falta el peso" : "Falta peso de la prep.";
        fila.querySelector('[data-r="venta"]').title = est ? est[1] : "";
      });
      // panel de la derecha
      const uno = calc.length === 1 ? calc[0] : null;
      $calc.innerHTML = (uno && uno.c ? htmlProducto(uno.c, prep, uno.it.label === (f.elements.nombre.value.trim() || "Producto") || (prod && uno.it.label === prod.p.nombre) ? "Por unidad" : uno.it.label)
          : htmlPrecios(prep, null) + (uno && uno.falta ? '<div class="tl-aviso" style="margin-top:12px">Para repartir el costo, la preparación necesita peso: agrega insumos en gramos o escribe el peso final.</div>'
            : '<ul class="tl-rc-precios">' + calc.map((x) => "<li><span>" + esc(x.it.label) + (x.it.peso > 0 ? " · " + gr(x.it.peso) : "") + "</span><strong>" + (x.c ? plata(x.c.sugerido) : '<em class="tl-neg">falta el gramaje</em>') + "</strong></li>").join("") + "</ul>")) +
        '<div class="tl-rc-sep"></div>' + htmlPrep(prep);
      const ayR = m.el.querySelector("#rc-rinde-ayuda");
      if (ayR) {
        const rn = rindeDe(d);
        const conPeso = calc.some((x) => x.c && x.c.porPeso);
        ayR.textContent = calc.length > 1 ? "Este producto tiene " + calc.length + " tamaños: el costo se reparte según el gramaje de cada uno (abajo). «Cuántos salen» se usa cuando la receta es de un solo producto."
          : conPeso ? "Como escribiste el gramaje de cada producto, se reparte por peso (" + (uno && uno.c ? "salen " + dec(Math.floor(uno.c.unidades * 10) / 10) : "según cada tamaño") + "). Deja el gramaje vacío para repartir en " + rn + (rn === 1 ? " unidad." : " unidades.")
          : rn > 1 ? "El costo de la preparación se divide en " + rn + ": cada unidad lleva 1/" + rn + " de los insumos y la mano de obra" + (prep.peso > 0 ? " (unos " + gr(prep.peso / rn) + " cada una)." : ".")
          : "Por ejemplo, si con esta receta haces 3 tortas, pon 3: el costo y el precio se calculan por unidad.";
      }
      const ay = m.el.querySelector("#rc-peso-ayuda");
      if (ay) ay.textContent = prep.pesoAuto > 0 ? "Vacío = suma de los insumos (" + gr(prep.pesoAuto) + "). Si horneas, pesa el resultado." : "Vacío = suma de los insumos. Si horneas, pesa el resultado.";
      const conCalc = calc.filter((x) => x.c);
      $mini.innerHTML = "<span>1 kg<br><strong>" + (prep.sugeridoKg ? plata(prep.sugeridoKg) : "—") + "</strong></span>" +
        (uno && uno.c
          ? "<span style=\"text-align:right\">Unidad" + (uno.c.porPeso ? " " + gr(uno.c.pesoProd) : "") + "<br><strong>" + plata(uno.c.sugerido) + "</strong></span>"
          : "<span style=\"text-align:right\">" + conCalc.length + " de " + calc.length + " productos<br>calculados</span>");
    }
    pintarLineas(); pintarProds(); recalcular();

    f.addEventListener("input", (e) => {
      const fila = e.target.closest(".tl-linea");
      if (fila) {
        const l = lineas[+fila.dataset.i];
        const k = e.target.dataset.k;
        l[k] = e.target.value;
        if (k === "insumo_id") {
          const ins = insumos[l.insumo_id];
          // Se propone la unidad en que se compró; se puede cambiar a gramos, ml o unidades.
          if (ins) l.unidad = BASE[FAMILIA[ins.unidad]];
          pintarLineas();
        }
      }
      if (e.target.dataset.peso != null) pesos[+e.target.dataset.peso] = e.target.value;
      if (e.target.id === "rc-peso-nuevo") pesoNuevo = e.target.value;
      if (e.target.id === "rc-venta-nueva") ventaNueva = e.target.value;
      recalcular();
    });
    // Cambiar el producto de la vitrina rehace la tabla de tamaños.
    f.elements.vinculo.addEventListener("change", () => {
      const anterior = prod;
      prod = entradas.find((x) => String(x.p.id) === f.elements.vinculo.value) || null;
      pesos = prod ? prod.ops.map((o) => (o.peso ? String(o.peso) : "")) : [];
      if (prod && (!f.elements.nombre.value.trim() || (anterior && f.elements.nombre.value === anterior.p.nombre))) f.elements.nombre.value = prod.p.nombre;
      pintarProds(); recalcular();
    });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "rinde-menos" || b.dataset.acc === "rinde-mas") {
        f.elements.rinde.value = Math.max(1, Math.min(999, rindeDe({ rinde: f.elements.rinde.value }) + (b.dataset.acc === "rinde-mas" ? 1 : -1)));
        recalcular();
        return;
      }
      if (b.dataset.acc === "add") {
        lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
        pintarLineas(); recalcular();
        const sels = $lin.querySelectorAll("select[data-k=insumo_id]");
        sels[sels.length - 1].focus();
      }
      if (b.dataset.acc === "guardar-pu") {
        const id = b.dataset.id;
        const inp = $faltan.querySelector('[data-pu="' + id + '"]');
        const pu = num(inp && inp.value);
        if (!(pu > 0)) { toast("Escribe cuántos gramos pesa 1 unidad", true); if (inp) inp.focus(); return; }
        try {
          await conBoton(b, () => api.actualizar("insumos", id, { peso_unidad: pu, actualizado: new Date().toISOString() }));
          insumos[id].peso_unidad = pu;
          toast("Peso guardado: 1 unidad de " + insumos[id].nombre + " = " + dec(pu) + " g");
          recalcular();
        } catch (ex) { toast(/peso_unidad/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado (peso por unidad)." : errMsg(ex), true); }
        return;
      }
      if (b.dataset.acc === "quitar") {
        lineas.splice(+b.closest(".tl-linea").dataset.i, 1);
        if (!lineas.length) lineas.push({ insumo_id: "", cantidad: "", unidad: "g" });
        pintarLineas(); recalcular();
      }
      if (b.dataset.acc === "borrar") {
        if (!(await confirmar("Eliminar receta", "Se borrará «" + receta.nombre + "» y su cálculo. Los insumos y el producto no se borran."))) return;
        try { await api.borrar("recetas", receta.id); toast("Receta eliminada"); m.cerrar(); alGuardar(); }
        catch (ex) { toast(errMsg(ex), true); }
      }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const validas = lineas.filter((l) => l.insumo_id && num(l.cantidad) > 0);
      const malas = validas.filter((l) => !costoLinea(l, insumos).ok);
      if (!d.nombre) { err.textContent = "Escribe el nombre de la receta."; err.hidden = false; return; }
      if (malas.length) { err.textContent = "Para usar " + [...new Set(malas.map((l) => (insumos[l.insumo_id] || {}).nombre))].join(", ") + " con esa unidad, escribe en Insumos cuánto pesa 1 unidad (por ejemplo, 1 huevo = 55 g)."; err.hidden = false; return; }
      const fila = {
        nombre: d.nombre,
        horas_trabajo: Math.max(0, num(d.horas_trabajo)),
        rinde: rindeDe(d),
        costo_extra: Math.max(0, Math.round(num(d.costo_extra))),
        margen_pct: d.margen_pct === "" ? null : Math.max(0, num(d.margen_pct)),
        gastos_pct: d.gastos_pct === "" ? null : Math.max(0, num(d.gastos_pct)),
        precio_venta: prod ? null : ventaNueva === "" ? null : Math.max(0, Math.round(num(ventaNueva))),
        notas: d.notas,
        actualizado: new Date().toISOString(),
      };
      // Columnas nuevas de supabase.sql: solo se envían si se usan (o ya existen).
      const tiene = (k) => receta && k in receta;
      if (prod || tiene("producto_id")) { fila.producto_id = prod ? prod.p.id : null; fila.opcion = ""; }
      if (num(d.peso_total) > 0 || tiene("peso_total")) fila.peso_total = num(d.peso_total) > 0 ? num(d.peso_total) : null;
      if ((!prod && num(pesoNuevo) > 0) || tiene("peso_unidad")) fila.peso_unidad = !prod && num(pesoNuevo) > 0 ? num(pesoNuevo) : null;
      // Valor hora y redondeo propios de la receta (si son iguales a Ajustes y aún
      // no existe la columna, no hace falta enviarlos: el resultado es el mismo).
      const vh = d.valor_hora === "" ? null : Math.max(0, Math.round(num(d.valor_hora)));
      const rd = d.redondeo === "" ? null : Math.max(0, Math.round(num(d.redondeo)));
      if (tiene("valor_hora") || (vh != null && vh !== Math.round(num(S.ajustes.valor_hora)))) fila.valor_hora = vh;
      if (tiene("redondeo") || (rd != null && rd !== Math.round(num(S.ajustes.redondeo)))) fila.redondeo = rd;
      // Pesos de los tamaños: se guardan en el producto de la vitrina.
      let opsNuevas = null;
      if (prod) {
        const cambio = prod.ops.some((o, i) => (num(o.peso) || 0) !== (num(pesos[i]) || 0));
        if (cambio) {
          const orig = Array.isArray(prod.p.opciones) ? prod.p.opciones : [];
          let j = 0;
          opsNuevas = orig.map((o) => {
            if (!o || !(o.label || o.price)) return o;
            const peso = num(pesos[j++]);
            const n = Object.assign({}, o);
            if (peso > 0) n.peso = peso; else delete n.peso;
            return n;
          });
        }
      }
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          const guardada = receta ? await api.actualizar("recetas", receta.id, fila) : await api.crear("recetas", fila);
          const id = receta ? receta.id : guardada.id;
          if (receta) await api.borrarDonde("receta_insumos", "receta_id", id);
          await api.crearVarios("receta_insumos", validas.map((l) => ({ receta_id: id, insumo_id: Number(l.insumo_id), cantidad: num(l.cantidad), unidad: l.unidad })));
          if (opsNuevas) {
            await api.actualizar("productos", prod.p.id, { opciones: opsNuevas, actualizado: new Date().toISOString() });
            prod.p.opciones = opsNuevas;
          }
        });
        toast(receta ? "Receta actualizada" : "Receta guardada");
        m.cerrar(); alGuardar();
      } catch (ex) {
        err.textContent = /producto_id|opcion|peso_total|peso_unidad|valor_hora|redondeo/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado (valores de cada receta)." : errMsg(ex);
        err.hidden = false;
      }
    });
  }

  /* ------------------------------------------------------------------
     INVENTARIO: productos publicados en la vitrina de guscake.cl
     ------------------------------------------------------------------ */
  const CATEGORIAS_VITRINA = { navidad: "Navidad 🎄", tortas: "Tortas 🎂", tartas: "Tartas 🍰", premium: "Dulce variedad ⭐", "peque-dulces": "Peque-Dulces 🍪" };
  const CAT_BASE = Object.keys(CATEGORIAS_VITRINA);
  const CAT_NUEVAS = [];
  // Agrega a la lista las categorías guardadas en la tabla «categorias».
  function cargarCategorias(filas) {
    CAT_NUEVAS.splice(0).forEach((k) => { delete CATEGORIAS_VITRINA[k]; });
    (filas || []).forEach((c) => {
      if (!c || !c.slug || CAT_BASE.indexOf(c.slug) > -1) return;
      CATEGORIAS_VITRINA[c.slug] = c.nombre + (c.emoji ? " " + c.emoji : "");
      CAT_NUEVAS.push(c.slug);
    });
  }
  const slugCategoria = (t) => sinTilde(t).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const ETIQUETAS = ["", "Destacado", "Nuevo", "Agotado", "Edición limitada", "Por encargo"];
  // Color de cada etiqueta en la lista (igual que en la vitrina).
  const claseEtiqueta = (t) => /^destacad[oa]$/i.test(t) ? " tl-etq--p-destacado" : /^nuevo$/i.test(t) ? " tl-etq--p-nuevo"
    : /^edici[oó]n limitada$/i.test(t) ? " tl-etq--p-limitada" : /^(solo )?por encargo$/i.test(t) ? " tl-etq--p-encargo" : "";
  const EI = { cat: "todas", buscar: "", estado: "todos" };
  // Productos guardados para usarlos más adelante: quedan en la base de datos,
  // ocultos y sin categoría de la vitrina (p. ej. al eliminar una categoría).
  const GUARDADOS = "guardados";
  const NOMBRE_GUARDADOS = "Guardados para después 📦";
  // Filtros de los cuadros de arriba (En la vitrina, Ocultos o apagados, Agotados, Total).
  const ESTADOS_INV = { todos: "Todos los productos", vitrina: "En la vitrina", ocultos: "Ocultos o apagados", agotados: "Agotados" };

  // Dirección de la foto para mostrarla en el panel (Drive, Supabase o carpeta del sitio).
  function fotoProducto(p) {
    const u = String(p.foto || "").trim();
    if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(u)) {
      const id = (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/) || [])[1];
      if (id) return "https://lh3.googleusercontent.com/d/" + id + "=w300";
    }
    if (/^https?:\/\//i.test(u)) return u;
    return p.imagen ? "../" + String(p.imagen).replace(/^\/+/, "") : "";
  }
  const precioDesde = (p) => {
    const ps = (p.opciones || []).map((o) => o.price).filter((n) => n > 0);
    if (!ps.length) return "Sin precio";
    return (ps.length > 1 ? "desde " : "") + plata(Math.min.apply(null, ps));
  };

  // Achica la foto en el propio teléfono antes de subirla (carga rápida en la vitrina).
  function achicarFoto(file, max) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const cx = c.getContext("2d");
        cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);   // sin esto, lo transparente queda negro en JPG
        cx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? res(b) : rej({ message: "No se pudo procesar la foto." })), "image/jpeg", 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej({ message: "Ese archivo no parece una foto válida." }); };
      img.src = url;
    });
  }

  // En el computador: con la ventana abierta, Ctrl+V pega la foto copiada
  // (desde una web, WhatsApp, un recorte de pantalla o el explorador de archivos).
  const AYUDA_PEGAR = '<span class="tl-pegar">o pégala con <kbd>Ctrl</kbd> + <kbd>V</kbd></span>';
  function pegarFoto(m, usar) {
    const alPegar = (e) => {
      if (!m.el.isConnected) { document.removeEventListener("paste", alPegar); return; }
      const fondo = m.el.parentElement;
      if (fondo !== $modalRoot.lastElementChild || fondo.classList.contains("is-cerrando")) return;
      const datos = e.clipboardData;
      const foto = datos && [...datos.files].find((x) => /^image\//.test(x.type));
      if (!foto) return;   // texto o enlaces: se pegan como siempre
      // Word y Excel copian texto e imagen a la vez: dentro de un campo gana el texto.
      if (e.target.closest && e.target.closest("input, textarea") && datos.getData("text/plain").trim()) return;
      e.preventDefault();
      usar(foto);
    };
    document.addEventListener("paste", alPegar);
  }

  async function vistaInventario(main, vigente) {
    let vitrinaFilas;
    const [productos, ocultasFilas, nuevasFilas, vitrinaLeida, ofertasLeidas] = await Promise.all([
      api.listar("productos", { orden: ["orden", "id"] }),
      // null = falta ejecutar supabase.sql (tabla nueva): el resto sigue funcionando
      api.listar("categorias_ocultas").catch(() => null),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
      api.leerContenido ? api.leerContenido("vitrina").catch(() => null) : null,
      api.leerContenido ? api.leerContenido("ofertas").catch(() => null) : null,
      leerSecciones(),
    ]);
    if (!vigente()) return;
    cargarCategorias(nuevasFilas);
    // Ofertas por producto activas ahora (se marcan en la lista).
    const ofertaActiva = new Map();
    (ofertasLeidas || []).filter((o) => o && o.producto && estadoOferta(o)[1] === "ok").forEach((o) => {
      if (!ofertaActiva.has(o.producto) || ofertaActiva.get(o.producto) < num(o.porcentaje)) ofertaActiva.set(o.producto, Math.round(num(o.porcentaje)));
    });
    vitrinaFilas = vitrinaLeida;
    // Orden de la vitrina: las categorías en el orden elegido y, dentro de cada una,
    // los productos por precio (como siempre) o en el orden manual que se haya elegido.
    const manual = new Set((vitrinaFilas || []).filter((f) => /^s[ií]$/i.test(f.manual || "")).map((f) => f.categoria));
    const ordenCategorias = () => categoriasEnOrden(vitrinaFilas);
    const delaCategoria = (cat, lista) => productosEnOrden(lista || productos, cat, manual.has(cat));
    async function guardarVitrina(cats) {
      const filas = cats.map((c) => ({ categoria: c, manual: manual.has(c) ? "si" : "no" }));
      try { await api.guardarContenido("vitrina", filas); }
      catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
      vitrinaFilas = filas;
    }
    const conCategorias = ocultasFilas !== null;
    const conNuevas = nuevasFilas !== null;
    const sinCategoria = (p) => !CATEGORIAS_VITRINA[p.categoria];
    const hayGuardados = productos.some(sinCategoria);
    if (EI.cat !== "todas" && !CATEGORIAS_VITRINA[EI.cat] && !(EI.cat === GUARDADOS && hayGuardados)) EI.cat = "todas";
    const apagadas = new Set((ocultasFilas || []).map((c) => c.categoria));
    const estaAgotado = (p) => !!p.agotado || /^agotado$/i.test(p.etiqueta || "");
    const enVitrina = (p) => p.visible && !apagadas.has(p.categoria);

    function pintar() {
      const visibles = productos.filter(enVitrina).length;
      const agotados = productos.filter((p) => enVitrina(p) && estaAgotado(p)).length;
      const q = EI.buscar.toLowerCase();
      const pasaEstado = (p) => EI.estado === "vitrina" ? enVitrina(p) : EI.estado === "ocultos" ? !enVitrina(p) : EI.estado === "agotados" ? enVitrina(p) && estaAgotado(p) : true;
      const deCat = (p) => EI.cat === "todas" || (EI.cat === GUARDADOS ? sinCategoria(p) : p.categoria === EI.cat);
      const lista = productos.filter((p) => deCat(p) && pasaEstado(p) && (!q || p.nombre.toLowerCase().includes(q)));
      const filtrando = EI.estado !== "todos";
      // Las categorías nuevas se muestran aunque estén vacías (para agregarles productos).
      const cats = ordenCategorias();
      const grupos = cats.map((c) => ({ c, items: delaCategoria(c, lista) }))
        .filter((g) => g.items.length || (CAT_NUEVAS.indexOf(g.c) > -1 && !q && !filtrando && (EI.cat === "todas" || EI.cat === g.c)));
      // Al final, los productos guardados (sin categoría de la vitrina).
      const guardados = lista.filter(sinCategoria).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
      if (guardados.length) grupos.push({ c: GUARDADOS, items: guardados, guardados: true });
      const puedeMover = !q && !filtrando;   // con una búsqueda o un filtro activo no se mueve (la lista está incompleta)
      const cuadro = (k, txt, n, extra) => '<button type="button" class="tl-metrica tl-metrica--btn' + (k === "vitrina" ? " tl-metrica--oscura" : "") + (EI.estado === k ? " is-activo" : "") + '" data-estado="' + k + '" aria-pressed="' + (EI.estado === k) + '" title="Ver ' + esc(ESTADOS_INV[k].toLowerCase()) + '"><span>' + txt + "</span><strong" + (extra || "") + ">" + n + "</strong></button>";
      main.innerHTML =
        '<div class="tl-head"><div><h1>Productos de la vitrina</h1><p>Lo que cambies aquí se ve en guscake.cl al recargar la página.</p></div>' +
        '<div class="tl-head-acc">' + (conNuevas ? '<button type="button" class="tl-btn tl-btn--sec" data-acc="nueva-cat">' + IC.mas + "Nueva categoría</button>" : "") +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo producto</button></div></div>" +
        htmlSeccionWeb("catalogo") +
        '<div class="tl-metricas tl-metricas--filtro">' +
        cuadro("vitrina", "En la vitrina", visibles) +
        cuadro("ocultos", "Ocultos o apagados", productos.length - visibles) +
        cuadro("agotados", "Agotados", agotados, agotados ? ' class="tl-neg"' : "") +
        cuadro("todos", "Total", productos.length) + "</div>" +
        (filtrando ? '<div class="tl-inv-filtro" role="status"><span>Mostrando <strong>' + esc(ESTADOS_INV[EI.estado].toLowerCase()) + "</strong>: " + lista.length + (lista.length === 1 ? " producto" : " productos") +
          (EI.estado === "ocultos" ? ". Enciende el interruptor «En vitrina» o la categoría para volver a mostrarlos." : EI.estado === "agotados" ? ". Toca «Disponible» cuando vuelvan a estar a la venta." : ".") +
          '</span><button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-estado="todos">Ver todos</button></div>' : "") +
        '<p class="tl-ayuda-hoja tl-orden-ayuda">Usa las flechas <strong>↑ ↓</strong> para cambiar el orden de las categorías y de los productos en guscake.cl. Si no mueves nada, los productos se ordenan por precio.</p>' +
        '<div class="tl-chips">' + [["todas", "Todas"]].concat(cats.map((c) => [c, CATEGORIAS_VITRINA[c]])).concat(hayGuardados ? [[GUARDADOS, NOMBRE_GUARDADOS]] : [])
          .map((x) => '<button type="button" class="tl-chip' + (EI.cat === x[0] ? " is-activo" : "") + (apagadas.has(x[0]) ? " is-off" : "") + '" data-cat="' + x[0] + '">' + esc(x[1]) + "</button>").join("") + "</div>" +
        '<div class="tl-form" style="margin-bottom:12px"><input type="search" id="inv-buscar" placeholder="Buscar producto…" value="' + esc(EI.buscar) + '" aria-label="Buscar producto"></div>' +
        (!productos.length && !CAT_NUEVAS.length
          ? '<div class="tl-vacio">El inventario está vacío. Mientras lo esté, la vitrina sigue usando la planilla de Google.<br>Carga los productos actuales con <strong>productos-iniciales.sql</strong> (guía, paso 11) o crea el primero con «Nuevo producto».</div>'
          : grupos.length
            ? grupos.map((g) => {
              if (g.guardados) return '<div class="tl-cat tl-cat--guardados"><div class="tl-cat-cab"><h3 class="tl-grupo">' + esc(NOMBRE_GUARDADOS) + " <span>(" + g.items.length + ")</span></h3></div>" +
                '<p class="tl-cat-aviso">Estos productos siguen en la base de datos pero <strong>no se muestran en la página</strong>. Ábrelos y elige una categoría cuando quieras volver a usarlos, o súmalos a una categoría nueva con «Agregar productos».</p>' +
                '<ul class="tl-lista">' + g.items.map((p) => filaProducto(p, "", true)).join("") + "</ul></div>";
              const off = apagadas.has(g.c);
              const nueva = CAT_NUEVAS.indexOf(g.c) > -1;
              const ci = cats.indexOf(g.c);
              const esManual = manual.has(g.c);
              return '<div class="tl-cat' + (off ? " is-apagada" : "") + '">' +
              '<div class="tl-cat-cab"><h3 class="tl-grupo">' + esc(CATEGORIAS_VITRINA[g.c]) + ' <span>(' + g.items.length + ")</span>" +
              (nueva ? '<span class="tl-cat-nueva">Creada por el equipo</span>' : "") + "</h3>" +
              '<div class="tl-cat-acc">' +
              (puedeMover && EI.cat === "todas" ? '<span class="tl-mover" role="group" aria-label="Mover la categoría ' + esc(CATEGORIAS_VITRINA[g.c]) + '">' +
                '<button type="button" class="tl-mover-btn" data-acc="cat-subir" data-slug="' + esc(g.c) + '"' + (ci === 0 ? " disabled" : "") + ' aria-label="Subir categoría" title="Subir categoría">' + IC.arriba + '</button>' +
                '<button type="button" class="tl-mover-btn" data-acc="cat-bajar" data-slug="' + esc(g.c) + '"' + (ci === cats.length - 1 ? " disabled" : "") + ' aria-label="Bajar categoría" title="Bajar categoría">' + IC.abajo + '</button></span>' : "") +
              (nueva && !filtrando && !q ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="sumar-cat" data-slug="' + esc(g.c) + '">' + IC.mas + "Agregar productos</button>" : "") +
              (nueva ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="borrar-cat" data-slug="' + esc(g.c) + '">' + IC.basura + "Eliminar</button>" : "") +
              (conCategorias
                ? '<label class="tl-cat-switch" title="Encender o apagar toda la categoría en la página"><input type="checkbox" role="switch" data-cat-vis="' + esc(g.c) + '"' + (off ? "" : " checked") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (off ? "Categoría apagada" : "Categoría encendida") + "</span></label>"
                : "") + "</div></div>" +
              (g.items.length > 1 ? '<p class="tl-orden-modo">' + (esManual
                ? 'Productos en el orden que elegiste. <button type="button" class="tl-enlace" data-acc="por-precio" data-slug="' + esc(g.c) + '">Volver a ordenar por precio</button>'
                : "Productos ordenados por precio, de menor a mayor.") + "</p>" : "") +
              (off ? '<p class="tl-cat-aviso">Apagada: ninguno de estos productos se muestra en la página. Enciéndela para volver a mostrarlos.</p>'
                : g.items.length && !g.items.some(enTemporada) ? '<p class="tl-cat-aviso">Terminó la temporada: aunque esté encendida, la página ya no muestra estos productos.</p>' : "") +
              (!g.items.length ? '<div class="tl-cat-vacia"><span>Esta categoría aún no tiene productos. No se muestra en la página hasta que tenga al menos uno.</span>' +
                '<span class="tl-cat-vacia-acc"><button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="sumar-cat" data-slug="' + esc(g.c) + '">' + IC.mas + "Productos que ya existen</button>" +
                '<button type="button" class="tl-btn tl-btn--oro tl-btn--sm" data-acc="nuevo" data-en="' + esc(g.c) + '">' + IC.mas + "Producto nuevo</button></span></div>" : "") +
              '<ul class="tl-lista">' + g.items.map((p, pi) => {
                const mover = puedeMover && g.items.length > 1 ? '<span class="tl-mover" role="group" aria-label="Mover ' + esc(p.nombre) + '">' +
                  '<button type="button" class="tl-mover-btn" data-acc="prod-subir"' + (pi === 0 ? " disabled" : "") + ' aria-label="Subir ' + esc(p.nombre) + '" title="Subir">' + IC.arriba + '</button>' +
                  '<button type="button" class="tl-mover-btn" data-acc="prod-bajar"' + (pi === g.items.length - 1 ? " disabled" : "") + ' aria-label="Bajar ' + esc(p.nombre) + '" title="Bajar">' + IC.abajo + '</button></span>' : puedeMover ? '<span class="tl-mover tl-mover--hueco" aria-hidden="true"></span>' : "";
                return filaProducto(p, mover, false);
              }).join("") + "</ul></div>";
            }).join("")
            : '<div class="tl-vacio">' + (filtrando ? "No hay productos en «" + esc(ESTADOS_INV[EI.estado]) + "»" + (q || EI.cat !== "todas" ? " con este filtro" : "") + ". 🎉" : "Ningún producto coincide.") + "</div>");
      const b = document.getElementById("inv-buscar");
      b.oninput = () => { EI.buscar = b.value; const pos = b.selectionStart; pintar(); const b2 = document.getElementById("inv-buscar"); b2.focus(); try { b2.setSelectionRange(pos, pos); } catch (e) { /* search */ } };
    }
    function filaProducto(p, mover, guardado) {
                const foto = fotoProducto(p);
                const ago = estaAgotado(p);
                const pctOf = ofertaActiva.get(p.slug);
                return '<li class="tl-item tl-prod tl-prod--inv' + (p.visible && !guardado ? "" : " is-oculto") + (ago ? " is-agotado" : "") + '" data-id="' + p.id + '">' +
                  '<button type="button" class="tl-prod-abrir" data-acc="editar" aria-label="Editar ' + esc(p.nombre) + '">' +
                  '<span class="tl-prod-foto">' + (foto ? '<img src="' + esc(foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + "</span>" +
                  '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.nombre) + "</span>" +
                  '<span class="tl-item-linea"><span class="tl-item-sub">' + esc(precioDesde(p)) + ((p.opciones || []).length > 1 ? " · " + p.opciones.length + " tamaños" : "") + "</span>" +
                  (p.etiqueta && !/^agotado$/i.test(p.etiqueta) ? '<span class="tl-etq' + claseEtiqueta(p.etiqueta) + '">' + esc(p.etiqueta) + "</span>" : "") +
                  (pctOf ? '<span class="tl-etq tl-etq--oferta" title="Oferta activa (Cupones y ofertas)">Oferta −' + pctOf + "%</span>" : "") +
                  "</span></span></button>" +
                  (guardado ? '<div class="tl-prod-ctrl"><button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="editar">Elegir categoría</button></div></li>' : "") +
                  (guardado ? "" : '<div class="tl-prod-ctrl">' + mover +
                  '<div class="tl-disp" role="radiogroup" aria-label="Disponibilidad de ' + esc(p.nombre) + '">' +
                  '<button type="button" role="radio" class="tl-disp-si" data-disp="si" aria-checked="' + !ago + '">Disponible</button>' +
                  '<button type="button" role="radio" class="tl-disp-no" data-disp="no" aria-checked="' + ago + '">Agotado</button></div>' +
                  '<label class="tl-switch tl-prod-vis" title="Mostrar u ocultar en la vitrina"><input type="checkbox" data-k="visible"' + (p.visible ? " checked" : "") + "><span>" + (p.visible ? "En vitrina" : "Oculto") + "</span></label>" +
                  "</div></li>");
    }
    pintar();

    main.onclick = async (e) => {
      const chip = e.target.closest("[data-cat]");
      if (chip) { EI.cat = chip.dataset.cat; return pintar(); }
      const est = e.target.closest("[data-estado]");
      if (est) {
        EI.estado = EI.estado === est.dataset.estado && est.classList.contains("tl-metrica") ? "todos" : est.dataset.estado;
        pintar();
        if (EI.estado !== "todos") { const c = main.querySelector(".tl-inv-filtro"); if (c) c.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
        return;
      }
      // Disponible / Agotado: solo uno de los dos a la vez
      const disp = e.target.closest("[data-disp]");
      if (disp) {
        const p = productos.find((x) => String(x.id) === disp.closest("[data-id]").dataset.id);
        const agotar = disp.dataset.disp === "no";
        if (!p || estaAgotado(p) === agotar) return;
        const cambios = { agotado: agotar };
        // Si antes se marcaba con la etiqueta «Agotado», se limpia al volver a estar disponible.
        if (!agotar && /^agotado$/i.test(p.etiqueta || "")) cambios.etiqueta = "";
        disp.parentNode.querySelectorAll("button").forEach((x) => { x.disabled = true; });
        try {
          await api.actualizar("productos", p.id, Object.assign({}, cambios, { actualizado: new Date().toISOString() }));
          Object.assign(p, cambios);
          toast(agotar ? "«" + p.nombre + "» marcado como agotado" : "«" + p.nombre + "» disponible otra vez");
        } catch (ex) {
          toast(/agotado/i.test((ex && ex.message) || "") ? "Falta ejecutar supabase.sql (columna «agotado»)." : errMsg(ex), true);
        }
        return pintar();
      }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "nuevo") { if (b.dataset.en) EI.cat = b.dataset.en; return formProducto(null, productos, navegar); }
      if (b.dataset.acc === "nueva-cat") return formCategoria((slug) => (slug ? formSumarCategoria(slug, productos, navegar) : navegar()));
      if (b.dataset.acc === "sumar-cat") return formSumarCategoria(b.dataset.slug, productos, navegar);
      if (b.dataset.acc === "cat-subir" || b.dataset.acc === "cat-bajar") {
        const cats = ordenCategorias();
        const k = cats.indexOf(b.dataset.slug), j = k + (b.dataset.acc === "cat-subir" ? -1 : 1);
        if (k < 0 || j < 0 || j >= cats.length) return;
        cats[k] = cats[j]; cats[j] = b.dataset.slug;
        b.disabled = true;
        try { await guardarVitrina(cats); toast(CATEGORIAS_VITRINA[b.dataset.slug] + (j < k ? " sube" : " baja") + " en la vitrina"); }
        catch (ex) { toast(errMsg(ex), true); }
        return pintar();
      }
      if (b.dataset.acc === "por-precio") {
        manual.delete(b.dataset.slug);
        try { await guardarVitrina(ordenCategorias()); toast(CATEGORIAS_VITRINA[b.dataset.slug] + ": ordenados por precio"); }
        catch (ex) { manual.add(b.dataset.slug); toast(errMsg(ex), true); }
        return pintar();
      }
      if (b.dataset.acc === "prod-subir" || b.dataset.acc === "prod-bajar") {
        const p = productos.find((x) => String(x.id) === b.closest("[data-id]").dataset.id);
        if (!p) return;
        const items = delaCategoria(p.categoria);
        const k = items.indexOf(p), j = k + (b.dataset.acc === "prod-subir" ? -1 : 1);
        if (j < 0 || j >= items.length) return;
        items[k] = items[j]; items[j] = p;
        b.closest(".tl-mover").querySelectorAll("button").forEach((x) => { x.disabled = true; });
        const eraManual = manual.has(p.categoria);
        try {
          // Se renumera la categoría de 10 en 10 y solo se guardan los que cambian.
          const cambios = items.map((x, n) => [x, (n + 1) * 10]).filter((c) => c[0].orden !== c[1]);
          await Promise.all(cambios.map((c) => api.actualizar("productos", c[0].id, { orden: c[1] })));
          cambios.forEach((c) => { c[0].orden = c[1]; });
          if (!eraManual) { manual.add(p.categoria); await guardarVitrina(ordenCategorias()); }
          toast("«" + p.nombre + "» " + (j < k ? "sube" : "baja") + " en " + CATEGORIAS_VITRINA[p.categoria]);
        } catch (ex) { if (!eraManual) manual.delete(p.categoria); toast(errMsg(ex), true); }
        return pintar();
      }
      if (b.dataset.acc === "borrar-cat") {
        const slug = b.dataset.slug;
        const nom = CATEGORIAS_VITRINA[slug] || slug;
        const suyos = productos.filter((p) => p.categoria === slug);
        if (!(await confirmar("Eliminar categoría", suyos.length
          ? "Se eliminará la categoría «" + nom + "» de la página. " + (suyos.length === 1 ? "Su producto no se borra: queda guardado" : "Sus " + suyos.length + " productos no se borran: quedan guardados") + " en el inventario (ocultos), en «Guardados para después», para usarlos en otra sección más adelante."
          : "Se eliminará la categoría «" + nom + "». No tiene productos, así que la página no cambia.", "Eliminar"))) return;
        try {
          await Promise.all(suyos.map((p) => api.actualizar("productos", p.id, { categoria: GUARDADOS, visible: false, actualizado: new Date().toISOString() })));
          await api.borrarDonde("categorias", "slug", slug);
          delete CATEGORIAS_VITRINA[slug];
          if (apagadas.has(slug)) await api.borrarDonde("categorias_ocultas", "categoria", slug).catch(() => null);
          if (EI.cat === slug) EI.cat = "todas";
          toast("Categoría «" + nom + "» eliminada");
          navegar();
        } catch (ex) { toast(errMsg(ex), true); }
        return;
      }
      if (b.dataset.acc === "editar") {
        const p = productos.find((x) => String(x.id) === b.closest("[data-id]").dataset.id);
        if (p) formProducto(p, productos, navegar);
      }
    };
    main.onchange = async (e) => {
      if (e.target.dataset.seccion) { await cambiarSeccion(e.target); return pintar(); }
      // Encender o apagar una categoría completa en la página
      const cat = e.target.dataset.catVis;
      if (cat) { await cambiarCategoria(e.target, cat, apagadas); return pintar(); }
      if (e.target.dataset.k !== "visible") return;
      const li = e.target.closest("[data-id]");
      const p = productos.find((x) => String(x.id) === li.dataset.id);
      await cambiarVisible(e.target, p);
      li.classList.toggle("is-oculto", !p.visible);
      li.querySelector(".tl-prod-vis span").textContent = p.visible ? "En vitrina" : "Oculto";
    };
  }
  // Interruptores de una categoría y de un producto (Catálogo y Secciones).
  async function cambiarCategoria(input, cat, apagadas) {
    const encender = input.checked;
    input.disabled = true;
    try {
      if (encender) await api.borrarDonde("categorias_ocultas", "categoria", cat);
      else await api.crear("categorias_ocultas", { categoria: cat }).catch((ex) => { if (!ex || ex.code !== "23505") throw ex; });
      if (encender) apagadas.delete(cat); else apagadas.add(cat);
      toast(encender ? CATEGORIAS_VITRINA[cat] + " encendida: se muestra en la página" : CATEGORIAS_VITRINA[cat] + " apagada: no se muestra en la página");
    } catch (ex) { toast(errMsg(ex), true); }
  }
  async function cambiarVisible(input, p) {
    const valor = input.checked;
    input.disabled = true;
    try {
      await api.actualizar("productos", p.id, { visible: valor, actualizado: new Date().toISOString() });
      p.visible = valor;
      toast(valor ? "«" + p.nombre + "» publicado en la vitrina" : "«" + p.nombre + "» oculto de la vitrina");
    } catch (ex) { input.checked = !valor; toast(errMsg(ex), true); }
    finally { input.disabled = false; }
  }

  function formCategoria(alGuardar) {
    const m = abrirModal({
      titulo: "Nueva categoría",
      html:
        '<form class="tl-form" novalidate>' +
        '<p class="tl-ayuda-hoja" style="margin:0">Aparece como una fila nueva en la vitrina de guscake.cl, al final de las demás categorías, en cuanto tenga al menos un producto visible. Después puedes moverla con las flechas ↑ ↓. Al crearla podrás sumarle productos que ya existen o crear productos nuevos.</p>' +
        '<div class="tl-fila tl-fila--cat"><label class="tl-campo"><span>Nombre *</span><input name="nombre" maxlength="40" placeholder="Ej.: Sin azúcar" required></label>' +
        '<label class="tl-campo tl-campo--emoji"><span>Emoji</span><input name="emoji" maxlength="8" placeholder="🍓" autocomplete="off"></label></div>' +
        '<div class="tl-cat-prev" aria-live="polite">Así se verá: <strong id="cat-prev">Nueva categoría</strong></div>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>' +
        '<button type="submit" class="tl-btn tl-btn--pri">Crear categoría</button></div></form>',
    });
    const f = m.el.querySelector("form");
    const prev = m.el.querySelector("#cat-prev");
    f.addEventListener("input", () => {
      const d = leerForm(f);
      prev.textContent = (d.nombre.trim() || "Nueva categoría") + (d.emoji.trim() ? " " + d.emoji.trim() : "");
    });
    setTimeout(() => f.elements.nombre.focus(), 50);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const nombre = d.nombre.trim().replace(/\s+/g, " ");
      const emoji = d.emoji.trim();
      const slug = slugCategoria(nombre);
      const repetida = Object.keys(CATEGORIAS_VITRINA).some((k) => k === slug || sinTilde(CATEGORIAS_VITRINA[k]).replace(/[^a-z0-9 ]/g, "").trim() === sinTilde(nombre).replace(/[^a-z0-9 ]/g, "").trim());
      if (!nombre || !slug) { err.textContent = "Escribe el nombre de la categoría (con letras o números)."; err.hidden = false; return; }
      if (repetida) { err.textContent = "Ya existe una categoría con ese nombre."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => api.crear("categorias", { slug, nombre, emoji, orden: CAT_NUEVAS.length + 1 }));
        CATEGORIAS_VITRINA[slug] = nombre + (emoji ? " " + emoji : "");
        if (CAT_NUEVAS.indexOf(slug) === -1) CAT_NUEVAS.push(slug);
        toast("Categoría «" + nombre + "» creada");
        m.cerrar(); alGuardar(slug);
      } catch (ex) {
        err.textContent = ex && ex.code === "23505" ? "Ya existe una categoría con ese nombre." : /categorias/i.test((ex && ex.message) || "") ? "Falta ejecutar supabase.sql (tabla «categorias»)." : errMsg(ex);
        err.hidden = false;
      }
    });
  }

  // Sumar productos a una categoría: copiar productos que ya existen (siguen
  // también en su categoría), moverlos, o crear uno nuevo.
  function formSumarCategoria(slug, productos, alGuardar) {
    const nom = CATEGORIAS_VITRINA[slug] || slug;
    const otros = productos.filter((p) => p.categoria !== slug);
    const grupos = Object.keys(CATEGORIAS_VITRINA).filter((c) => c !== slug && otros.some((p) => p.categoria === c))
      .map((c) => [c, CATEGORIAS_VITRINA[c]]).concat(otros.some((p) => !CATEGORIAS_VITRINA[p.categoria]) ? [[GUARDADOS, NOMBRE_GUARDADOS]] : []);
    const deGrupo = (c) => otros.filter((p) => (c === GUARDADOS ? !CATEGORIAS_VITRINA[p.categoria] : p.categoria === c)).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    const m = abrirModal({
      titulo: "Agregar productos a " + nom,
      ancha: true,
      html: '<form class="tl-form" novalidate>' +
        '<div class="tl-sumar-opc">' +
        '<button type="button" class="tl-sumar-nuevo" data-acc="crear"><b>' + IC.mas + 'Crear un producto nuevo</b><small>Se guarda en la base de datos y puedes volver a usarlo después en otra sección.</small></button>' +
        "</div>" +
        '<div class="tl-campo"><span>O elige productos que ya existen</span>' +
        '<input type="search" class="tl-sumar-buscar" placeholder="Buscar producto…" aria-label="Buscar producto"></div>' +
        '<div class="tl-sumar-lista">' + (grupos.length ? grupos.map((g) => '<fieldset class="tl-sumar-grupo"><legend>' + esc(g[1]) + "</legend>" +
          deGrupo(g[0]).map((p) => '<label class="tl-sumar-item" data-nombre="' + esc(sinTilde(p.nombre)) + '"><input type="checkbox" name="sel" value="' + p.id + '">' +
            '<span class="tl-prod-foto">' + (fotoProducto(p) ? '<img src="' + esc(fotoProducto(p)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + "</span>" +
            "<span><strong>" + esc(p.nombre) + "</strong><small>" + esc(precioDesde(p)) + (p.visible ? "" : " · oculto") + "</small></span></label>").join("") + "</fieldset>").join("")
          : '<div class="tl-vacio">No hay otros productos en el inventario.</div>') + "</div>" +
        '<div class="tl-campo"><span>¿Cómo se agregan?</span><div class="tl-sumar-modo">' +
        '<label class="tl-opcion"><input type="radio" name="modo" value="copiar" checked><span><strong>Copiar</strong><small>El producto queda en las dos categorías (se crea una copia que puedes editar aparte, p. ej. con otro precio).</small></span></label>' +
        '<label class="tl-opcion"><input type="radio" name="modo" value="mover"><span><strong>Mover</strong><small>El producto sale de su categoría actual y pasa a ' + esc(nom) + ".</small></span></label></div></div>" +
        '<label class="tl-opcion"><input type="checkbox" name="publicar" checked><span><strong>Publicar en la vitrina</strong><small>Desmárcalo para dejarlos listos pero ocultos hasta que quieras mostrarlos.</small></span></label>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Ahora no</button>' +
        '<button type="submit" class="tl-btn tl-btn--pri">Agregar seleccionados</button></div></form>',
    });
    const f = m.el.querySelector("form");
    const btn = f.querySelector("[type=submit]");
    const contar = () => { const n = f.querySelectorAll("[name=sel]:checked").length; btn.textContent = n ? "Agregar " + n + (n === 1 ? " producto" : " productos") : "Agregar seleccionados"; };
    f.addEventListener("change", contar);
    f.querySelector(".tl-sumar-buscar").addEventListener("input", (e) => {
      const q = sinTilde(e.target.value.trim());
      f.querySelectorAll(".tl-sumar-item").forEach((l) => { l.hidden = !!q && !l.dataset.nombre.includes(q); });
      f.querySelectorAll(".tl-sumar-grupo").forEach((g) => { g.hidden = !g.querySelector(".tl-sumar-item:not([hidden])"); });
    });
    f.querySelector("[data-acc=crear]").addEventListener("click", () => {
      m.cerrar();
      EI.cat = slug;
      formProducto(null, productos, alGuardar);
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const ids = Array.from(f.querySelectorAll("[name=sel]:checked")).map((x) => x.value);
      if (!ids.length) { err.textContent = "Marca al menos un producto, o toca «Crear un producto nuevo»."; err.hidden = false; return; }
      const modo = f.querySelector("[name=modo]:checked").value;
      const publicar = f.publicar.checked;
      const elegidos = productos.filter((p) => ids.indexOf(String(p.id)) > -1);
      const base = productos.filter((p) => p.categoria === slug).reduce((mx, p) => Math.max(mx, p.orden || 0), 0);
      try {
        await conBoton(btn, () => Promise.all(elegidos.map((p, k) => {
          const ahora = new Date().toISOString();
          if (modo === "mover") return api.actualizar("productos", p.id, { categoria: slug, visible: publicar, orden: base + (k + 1) * 10, actualizado: ahora });
          return api.crear("productos", {
            slug: "p" + Date.now().toString(36) + k, nombre: p.nombre, categoria: slug, descripcion: p.descripcion || "", etiqueta: p.etiqueta || "",
            opciones: p.opciones || [], hasta: p.hasta || null, orden: base + (k + 1) * 10, visible: publicar, foto: p.foto || "", imagen: p.imagen || "", actualizado: ahora,
          });
        })));
        EI.cat = slug;
        toast(elegidos.length + (elegidos.length === 1 ? " producto " : " productos ") + (modo === "mover" ? "movido" : "copiado") + (elegidos.length === 1 ? "" : "s") + " a " + nom);
        m.cerrar(); alGuardar();
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  function formProducto(prod, todos, alGuardar) {
    const v = prod || { categoria: EI.cat !== "todas" ? EI.cat : "tortas", opciones: [{ label: "Precio único", price: "" }], etiqueta: "", visible: true, orden: (todos.reduce((m, p) => Math.max(m, p.orden || 0), 0) + 1) };
    const opciones = (v.opciones && v.opciones.length ? v.opciones : [{ label: "", price: "" }]).map((o) => ({ label: o.label, price: o.price, peso: o.peso || "" }));
    let fotoNueva = null;      // Blob listo para subir
    // Una copia del producto (en otra categoría) usa la misma foto: no se borra si otro la usa.
    const fotoCompartida = () => !!prod && todos.some((x) => x.id !== prod.id && x.foto && x.foto === prod.foto);
    let quitarFoto = false;
    const m = abrirModal({
      titulo: prod ? "Editar producto" : "Nuevo producto",
      ancha: true,
      html:
        '<form class="tl-form" novalidate><div class="tl-dos"><div class="tl-editor">' +
        '<label class="tl-campo"><span>Nombre *</span><input name="nombre" value="' + esc(v.nombre) + '" placeholder="Ej: Torta Tres Leches" required></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Categoría</span><select name="categoria">' +
        Object.keys(CATEGORIAS_VITRINA).map((c) => '<option value="' + c + '"' + (c === v.categoria ? " selected" : "") + ">" + esc(CATEGORIAS_VITRINA[c]) + "</option>").join("") +
        '<option value="' + GUARDADOS + '"' + (!CATEGORIAS_VITRINA[v.categoria] ? " selected" : "") + ">" + esc(NOMBRE_GUARDADOS) + " (no se muestra)</option></select></label>" +
        '<label class="tl-campo"><span>Etiqueta</span><select name="etiqueta">' +
        ETIQUETAS.concat(ETIQUETAS.indexOf(v.etiqueta) === -1 ? [v.etiqueta] : []).map((t) => '<option value="' + esc(t) + '"' + (t === (v.etiqueta || "") ? " selected" : "") + ">" + esc(t || "Ninguna") + "</option>").join("") + "</select></label></div>" +
        '<label class="tl-campo"><span>Descripción</span><textarea name="descripcion" placeholder="Ingredientes, relleno, cobertura…">' + esc(v.descripcion) + "</textarea></label>" +
        '<div class="tl-campo"><span>Tamaños, precios y pesos *</span><div class="tl-op tl-op--cab" aria-hidden="true"><span>Tamaño</span><span>Precio ($)</span><span>Peso (g)</span><span></span></div><div class="tl-lineas" id="pr-op"></div>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="add-op" style="justify-self:start">' + IC.mas + "Agregar tamaño</button>" +
        "<small>Ej.: «Torta 10 porciones» $25.500 · 1.800 g. El <strong>peso</strong> (en gramos) se usa en Costos para calcular cuánto cuesta producir cada tamaño; no se muestra en la página. Una opción llamada «Porción» aparece como botón aparte en la vitrina.</small></div>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Ocultar automáticamente después del</span><input name="hasta" type="date" value="' + esc(v.hasta || "") + '"><small>Opcional (productos de temporada).</small></label>' +
        '<label class="tl-campo"><span>Orden en su fila</span><input name="orden" type="number" inputmode="numeric" step="1" value="' + esc(v.orden != null ? v.orden : 0) + '"><small>Número menor = aparece antes.</small></label></div>' +
        '<label class="tl-opcion"><input type="checkbox" name="visible"' + (v.visible ? " checked" : "") + '><span><strong>Publicado en la vitrina</strong><small>Desmárcalo para ocultarlo sin borrarlo.</small></span></label>' +
        "</div><div>" +
        '<div class="tl-card"><h2>Foto</h2><div class="tl-foto-prev" id="pr-prev"></div>' +
        '<label class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:10px">' + IC.camara + 'Subir o tomar foto<input type="file" accept="image/*" id="pr-file" hidden></label>' + AYUDA_PEGAR +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full tl-btn--sm" style="margin-top:8px" data-acc="quitar-foto">Quitar foto</button>' +
        "<small style=\"display:block;margin-top:8px;color:var(--suave)\">Se achica sola antes de subirla. Si no hay foto, la vitrina muestra el emoji de la categoría.</small></div>" +
        "</div></div>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (prod ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar producto</button></div></form>',
    });
    const f = m.el.querySelector("form");
    const $op = m.el.querySelector("#pr-op");
    const $prev = m.el.querySelector("#pr-prev");
    let urlPrev = null;

    function pintarOpciones() {
      $op.innerHTML = opciones.map((o, i) =>
        '<div class="tl-op" data-i="' + i + '">' +
        '<input data-k="label" placeholder="Tamaño (ej.: Torta 10 porciones)" aria-label="Tamaño" value="' + esc(o.label) + '">' +
        '<input data-k="price" type="number" inputmode="numeric" min="0" step="1" placeholder="$" aria-label="Precio" value="' + esc(o.price) + '">' +
        '<span class="tl-op-peso"><input data-k="peso" type="number" inputmode="decimal" min="0" step="any" placeholder="Peso" aria-label="Peso en gramos" value="' + esc(o.peso) + '"><i>g</i></span>' +
        '<button type="button" class="tl-icono-btn" data-acc="quitar-op" aria-label="Quitar tamaño">' + IC.cerrar + "</button></div>").join("");
    }
    function pintarFoto() {
      if (urlPrev) { URL.revokeObjectURL(urlPrev); urlPrev = null; }
      let src = "";
      if (fotoNueva) src = urlPrev = URL.createObjectURL(fotoNueva);
      else if (!quitarFoto) src = fotoProducto(v);
      $prev.innerHTML = src ? '<img src="' + esc(src) + '" alt="Foto del producto" referrerpolicy="no-referrer">' : '<span>Sin foto</span>';
      m.el.querySelector("[data-acc=quitar-foto]").hidden = !src;
    }
    pintarOpciones(); pintarFoto();

    $op.addEventListener("input", (e) => {
      const fila = e.target.closest(".tl-op");
      if (fila) opciones[+fila.dataset.i][e.target.dataset.k] = e.target.value;
    });
    async function usarFoto(file) {
      try { fotoNueva = await achicarFoto(file, 1400); quitarFoto = false; pintarFoto(); return true; }
      catch (ex) { toast(errMsg(ex), true); }
    }
    m.el.querySelector("#pr-file").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      await usarFoto(file);
      e.target.value = "";
    });
    pegarFoto(m, async (file) => { if (await usarFoto(file)) toast("Foto pegada: guarda para subirla"); });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "add-op") { if (opciones.length >= 6) return toast("Máximo 6 tamaños por producto", true); opciones.push({ label: "", price: "", peso: "" }); pintarOpciones(); $op.querySelectorAll("[data-k=label]")[opciones.length - 1].focus(); }
      if (a === "quitar-op") { opciones.splice(+b.closest(".tl-op").dataset.i, 1); if (!opciones.length) opciones.push({ label: "", price: "", peso: "" }); pintarOpciones(); }
      if (a === "quitar-foto") { fotoNueva = null; quitarFoto = true; pintarFoto(); toast("Foto quitada: guarda para confirmar"); }
      if (a === "borrar") {
        if (!(await confirmar("Eliminar producto", "Se borrará «" + prod.nombre + "» del inventario y desaparecerá de la vitrina. Si solo quieres ocultarlo por un tiempo, desmarca «Publicado en la vitrina»."))) return;
        try { await api.borrar("productos", prod.id); if (prod.foto && api.borrarFoto && !fotoCompartida()) api.borrarFoto(prod.foto).catch(() => {}); toast("Producto eliminado"); m.cerrar(); alGuardar(); }
        catch (ex) { toast(errMsg(ex), true); }
      }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const ops = opciones.map((o) => {
        const op = { label: String(o.label || "").trim() || "Precio único", price: Math.round(num(o.price)) };
        if (num(o.peso) > 0) op.peso = num(o.peso);   // gramos (para Costos)
        return op;
      }).filter((o) => o.price > 0);
      if (!d.nombre) { err.textContent = "Escribe el nombre del producto."; err.hidden = false; return; }
      if (!ops.length) { err.textContent = "Agrega al menos un tamaño con su precio."; err.hidden = false; return; }
      const slug = prod ? prod.slug : "p" + Date.now().toString(36);
      const fila = {
        nombre: d.nombre, categoria: d.categoria, descripcion: d.descripcion, etiqueta: d.etiqueta || "",
        opciones: ops, hasta: d.hasta || null, orden: Math.round(num(d.orden)),
        visible: !!f.visible.checked, actualizado: new Date().toISOString(),
      };
      // «Guardados para después»: queda en la base de datos, pero no en la página.
      if (!CATEGORIAS_VITRINA[fila.categoria]) { fila.categoria = GUARDADOS; fila.visible = false; }
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          if (fotoNueva) fila.foto = await api.subirFoto(fotoNueva, slug + "-" + Date.now() + ".jpg");
          else if (quitarFoto) { fila.foto = ""; fila.imagen = ""; }   // también la de respaldo: si no, volvería a aparecer
          if (prod) await api.actualizar("productos", prod.id, fila);
          else await api.crear("productos", Object.assign({ slug, imagen: "" }, fila));
          if (prod && prod.foto && (fotoNueva || quitarFoto) && api.borrarFoto && !fotoCompartida()) api.borrarFoto(prod.foto).catch(() => {});
        });
        toast(prod ? "Producto actualizado" : "Producto agregado al inventario");
        m.cerrar(); alGuardar();
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  /* ------------------------------------------------------------------
     PÁGINA WEB: lo que antes se editaba en la planilla de Google
     (avisos, «Arma tu torta» y banquetería). Los productos de la vitrina
     están en Inventario. Cada pestaña se guarda como una lista con las
     mismas columnas que tenía la planilla (tabla «contenido»).
     ------------------------------------------------------------------ */
  const PLANILLA_CSV = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTfpLLzVDhyd1qpwdR8iY_Il7QmbC7cegz5YgQltEQCCL5_w2eHrHusu3BxZbSdGjB4k6GR8oPEue-S/pub?single=true&output=csv&gid=";
  const sinTilde = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const esSi = (v) => /^s[ií]$/i.test(String(v || "").trim());
  const esIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  // 31/10/2026 → 2026-10-31 (la planilla usaba día/mes/año).
  function fechaDesdePlanilla(v) {
    const s = String(v || "").trim();
    const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (!m) return s;
    return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + pad(m[2]) + "-" + pad(m[1]);
  }
  function leerCSV(texto) {
    const filas = []; let fila = [], campo = "", comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') comillas = false;
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === ",") { fila.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && texto[i + 1] === "\n") i++;
        fila.push(campo); filas.push(fila); fila = []; campo = "";
      } else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }

  const COLORES_AVISO = [["dorado", "Dorado"], ["rojo", "Rojo"], ["verde", "Verde"], ["morado", "Morado"], ["naranjo", "Naranjo"], ["rosado", "Rosado"]];
  const COLOR_AVISO_HEX = { dorado: "#D9A94F", rojo: "#B3263A", verde: "#2F7D4F", morado: "#6A3FA0", naranjo: "#C26A1B", rosado: "#D9668A" };
  const PASOS_TORTA = ["Tamaño", "Bizcocho", "Relleno", "Cobertura", "Extras"];
  const PASO_DE = { tamano: "Tamaño", tamanos: "Tamaño", bizcocho: "Bizcocho", bizcochos: "Bizcocho", relleno: "Relleno", rellenos: "Relleno", cobertura: "Cobertura", coberturas: "Cobertura", detalle: "Extras", detalles: "Extras", extra: "Extras", extras: "Extras", adicional: "Extras", adicionales: "Extras" };
  const esGaleria = (cat) => /^(galeria|fotos?)$/.test(sinTilde(cat));
  // Avisos: tipo de cada fila (las filas antiguas, sin tipo, son ventanas).
  const tipoAviso = (r) => (["navidad", "anonuevo", "promo", "aviso"].indexOf(r && r.tipo) !== -1 ? r.tipo : "ventana");
  const GRUPO_AVISO = { navidad: "Decoraciones de temporada", anonuevo: "Decoraciones de temporada", promo: "Promociones con descuento", aviso: "Avisos y mensajes", ventana: "Ventanas al entrar" };
  // Formatos de los avisos que crea el equipo (los dibuja avisos-web.js).
  const FORMATOS_AVISO = {
    franja: { nombre: "Franja superior", emoji: "📢", texto: "Una línea de color arriba de la página." },
    cinta: { nombre: "Cinta en movimiento", emoji: "🎞️", texto: "El texto pasa de lado a lado, arriba." },
    flotante: { nombre: "Mensaje flotante", emoji: "💬", texto: "Un recuadro en la esquina de abajo." },
    ventana: { nombre: "Ventana al entrar", emoji: "🪧", texto: "Un letrero grande al abrir la página." },
    cartel: { nombre: "Cartel en la página", emoji: "🖼️", texto: "Un recuadro ancho dentro de la página." },
  };
  const CON_TITULO = ["flotante", "ventana", "cartel"];
  const DESTINOS_AVISO = [["", "Sin botón"], ["#vitrina", "Catálogo"], ["encargos/", "Encargos"], ["encargos/#arma-tu-torta", "Arma tu torta"], ["galeria/", "Galería"], ["cursos-online/", "Cursos"],
    ["banqueteria-catering/", "Banquetería"], ["mayoristas.html", "Precios Mayoristas"], ["preguntas-frecuentes/", "Preguntas frecuentes"], ["https://wa.me/56920679622", "WhatsApp"], ["https://www.instagram.com/guscake_cl/", "Instagram"], ["otro", "Otro enlace…"]];
  // Dibujo en miniatura de la página con el aviso puesto.
  function previaAviso(r) {
    const f = FORMATOS_AVISO[r.formato] ? r.formato : "franja";
    const titulo = CON_TITULO.indexOf(f) !== -1 && r.titulo ? "<b>" + esc(r.titulo) + "</b>" : "";
    const texto = "<span>" + esc(r.texto || "Aquí va tu texto") + "</span>";
    const boton = r.enlace ? "<em>" + esc(corto(r.boton, 24) || "Ver más") + "</em>" : "";
    const aviso = '<div class="tl-avp tl-avp--' + f + '" data-c="' + esc(r.color || "dorado") + '">' +
      (f === "cinta" ? '<div class="tl-avp-cinta">' + (texto + "<i>✦</i>").repeat(4) + "</div>" + boton : titulo + texto + boton) + "</div>";
    const arriba = f === "franja" || f === "cinta";
    return '<div class="tl-avp-pag" aria-hidden="true">' + (arriba ? aviso : "") + '<div class="tl-avp-menu"><i></i><u></u><u></u><u></u><u></u></div>' +
      '<div class="tl-avp-hero"><u></u><u></u></div>' + (f === "cartel" ? aviso : "") + '<div class="tl-avp-prods"><u></u><u></u><u></u></div>' + (arriba || f === "cartel" ? "" : aviso) + "</div>";
  }
  // Mientras no se guarden, la Navidad sigue sus fechas de siempre (1 de noviembre al 1 de enero).
  function navidadPorFecha(hoy) {
    const y = hoy.getMonth() === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear();
    return hoy >= new Date(y, 10, 1) && hoy <= new Date(y + 1, 0, 1, 23, 59, 59);
  }
  // Secciones de la página que se encienden o apagan. El orden y los nombres son los del menú de
  // guscake.cl; secciones.js las oculta. «editar» es la pestaña donde se cambia su contenido.
  const SEC_WEB = {};   // clave → true/false (sin dato = encendida)
  const SECCION_INFO = {
    historia: { nombre: "Historia", ico: "📖", menu: true, off: "La portada y el menú no muestran la historia de GusCake.", on: "«Un sueño detrás de cada receta», en la portada." },
    catalogo: { nombre: "Catálogo", ico: "🧁", menu: true, editar: "productos", off: "La vitrina, el quiz y la venta de productos no aparecen en guscake.cl.", on: "La vitrina de productos se ve en la portada." },
    encargos: { nombre: "Encargos", ico: "📝", menu: true, off: "El menú no muestra Encargos y su página avisa que está en pausa.", on: "La página para pedir tortas por encargo está a la vista." },
    arma_torta: { nombre: "Arma tu torta", ico: "🎂", dentro: "encargos", editar: "arma_torta", off: "El configurador y sus enlaces no aparecen en la página de Encargos.", on: "El configurador aparece en la página de Encargos." },
    galeria: { nombre: "Galería", ico: "🖼️", menu: true, editar: "galeria", off: "El menú no muestra Galería y su página avisa que está en pausa.", on: "«Tortas que hicimos» está a la vista." },
    cursos: { nombre: "Cursos", ico: "📘", menu: true, editar: "cursos", off: "El menú no muestra Cursos, su página avisa que está en pausa y no se pueden comprar.", on: "Los cursos se ven y se pueden comprar en la página." },
    banqueteria: { nombre: "Banquetería", ico: "🥂", menu: true, editar: "banqueteria", off: "El menú no muestra Banquetería y su página avisa que está en pausa.", on: "La página de Banquetería y su cotizador están a la vista." },
    mayoristas: { nombre: "Precios Mayoristas", ico: "📦", menu: true, off: "El menú no muestra Precios Mayoristas y su página avisa que está en pausa.", on: "La página para pedir la lista mayorista está a la vista." },
    faq: { nombre: "Preguntas frecuentes", ico: "❓", editar: "faq", off: "Los enlaces no aparecen y su página avisa que está en pausa.", on: "Se llega desde el pie de página y el menú del celular." },
    quiz: { nombre: "Quiz", ico: "🍰", editar: "quiz", off: "El botón flotante «¿No sabes qué pedir?» no aparece en guscake.cl.", on: "El botón flotante «¿No sabes qué pedir?» aparece en guscake.cl." },
    avisos: { nombre: "Avisos", ico: "📢", editar: "avisos", off: "No se muestra ningún aviso, promoción ni decoración en guscake.cl.", on: "Los avisos, promociones y decoraciones encendidos se muestran en guscake.cl." },
    pago: { nombre: "Pago en línea", ico: "💳", editar: "ajustes", off: "Los clientes no ven «Pagar ahora»: solo pueden pedir por WhatsApp.", on: "Los clientes pueden pagar en línea desde su carrito." },
  };
  // Tarjeta para encender o apagar toda una sección en la página.
  function htmlSeccionWeb(clave) {
    const info = SECCION_INFO[clave];
    if (!info) return "";
    const on = SEC_WEB[clave] !== false;
    return '<div class="tl-seccion-web' + (on ? "" : " is-off") + '">' +
      '<span class="tl-seccion-web-ico" aria-hidden="true">' + (on ? "🟢" : "🔴") + "</span>" +
      '<div class="tl-seccion-web-txt"><strong>Sección «' + esc(info.nombre) + "» " + (on ? "encendida" : "apagada") + " en guscake.cl</strong><small>" + esc(on ? info.on : info.off) + "</small></div>" +
      '<label class="tl-cat-switch tl-seccion-web-sw"><input type="checkbox" role="switch" data-seccion="' + clave + '"' + (on ? " checked" : "") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (on ? "Encendida" : "Apagada") + "</span></label></div>";
  }
  // Interruptor de una sección (data-seccion="clave"), en cualquier pantalla del panel.
  async function cambiarSeccion(input) {
    const clave = input.dataset.seccion, on = input.checked, nombre = SECCION_INFO[clave].nombre;
    input.disabled = true;
    try {
      await guardarSeccion(clave, on);
      toast("«" + nombre + "» " + (on ? "encendido: ya se muestra en guscake.cl" : "apagado: no se muestra en guscake.cl"));
    } catch (ex) { input.checked = !on; toast(errMsg(ex), true); }
    input.disabled = false;
    marcarSubtabs();
  }

  // Página web → Secciones: todos los interruptores juntos, recorriendo guscake.cl de arriba hacia abajo.
  // Dentro de Catálogo van sus categorías y productos, en el orden de la vitrina.
  const ZONAS_WEB = [
    ["Arriba de la página", ["avisos"]],
    ["Menú de la página", ["historia", "catalogo", "encargos", "arma_torta", "galeria", "cursos", "banqueteria", "mayoristas"]],
    ["Botón flotante y carrito", ["quiz", "pago"]],
    ["Pie de página", ["faq"]],
  ];
  let catAbierta = "";   // categoría desplegada en Secciones
  async function vistaSecciones(main, vigente) {
    const conProductos = puedeEditar("productos");
    const lee = (f) => (conProductos ? f().catch(() => null) : null);
    const [productos, ocultas, nuevas, vitrina] = await Promise.all([
      lee(() => api.listar("productos", { orden: ["orden", "id"] })), lee(() => api.listar("categorias_ocultas")),
      lee(() => api.listar("categorias", { orden: ["orden", "creado"] })), lee(() => api.leerContenido("vitrina")), leerSecciones(),
    ]);
    if (!vigente()) return;
    if (conProductos) cargarCategorias(nuevas);
    const apagadas = new Set((ocultas || []).map((c) => c.categoria));
    const claves = [].concat.apply([], ZONAS_WEB.map((z) => z[1]));
    const encendida = (k) => SEC_WEB[k] !== false;
    const fila = (k) => {
      const s = SECCION_INFO[k], on = encendida(k);
      const padre = s.dentro && !encendida(s.dentro);
      return '<li class="tl-swec' + (on ? "" : " is-off") + (s.dentro ? " tl-swec--dentro" : "") + '">' +
        '<span class="tl-swec-ico" aria-hidden="true">' + s.ico + "</span>" +
        '<span class="tl-swec-txt"><strong>' + esc(s.nombre) + "</strong><small>" + esc(padre ? "No se ve porque «" + SECCION_INFO[s.dentro].nombre + "» está apagado." : on ? s.on : s.off) + "</small></span>" +
        (s.editar ? '<a class="tl-swec-ed" href="#/web/' + s.editar + '" aria-label="Editar ' + esc(s.nombre) + '">Editar</a>' : "") +
        '<label class="tl-cat-switch"><input type="checkbox" role="switch" aria-label="' + esc(s.nombre) + '" data-seccion="' + k + '"' + (on ? " checked" : "") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (on ? "Encendido" : "Apagado") + "</span></label></li>";
    };
    const interruptor = (dato, nombre, on, f) => '<label class="tl-cat-switch"><input type="checkbox" role="switch" aria-label="' + esc(nombre) + '" ' + dato + (on ? " checked" : "") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (on ? "Encendid" : "Apagad") + f + "</span></label>";
    // Categorías de la vitrina: al presionar una se despliegan sus productos.
    function filasCatalogo() {
      if (!productos || !ocultas) return "";
      const cats = categoriasEnOrden(vitrina).map((c) => [c, productosEnOrden(productos, c, esManual(vitrina, c))]).filter((g) => g[1].length);
      if (!cats.length) return "";
      const cerrado = !encendida("catalogo");
      return '<li class="tl-swcat' + (cerrado ? " is-cerrado" : "") + '"><ul>' + cats.map(([c, l]) => {
        const on = !apagadas.has(c), abierta = catAbierta === c, ven = l.filter((p) => p.visible && enTemporada(p)).length;
        const nota = !on ? "No se muestra en la vitrina" : !l.some(enTemporada) ? "Terminó la temporada: la página ya no la muestra" : ven === l.length ? ven + (ven === 1 ? " producto a la vista" : " productos a la vista") : ven + " de " + l.length + " a la vista";
        return '<li class="tl-swcat-fila' + (on ? "" : " is-off") + (abierta ? " is-abierta" : "") + '"><button type="button" class="tl-swcat-abrir" data-abrir-cat="' + esc(c) + '" aria-expanded="' + abierta + '">' + IC.abajo +
          "<span><strong>" + esc(CATEGORIAS_VITRINA[c]) + "</strong><small>" + nota + "</small></span></button>" + interruptor('data-cat-vis="' + esc(c) + '"', CATEGORIAS_VITRINA[c], on, "a") +
          (abierta ? "<ul>" + l.map((p) => '<li class="tl-swprod' + (p.visible ? "" : " is-off") + '"><span>' + esc(p.nombre) + (p.agotado || /^agotado$/i.test(p.etiqueta || "") ? ' <em>Agotado</em>' : "") + "</span>" +
            interruptor('data-prod-vis="' + p.id + '"', p.nombre, p.visible, "o") + "</li>").join("") + "</ul>" : "") + "</li>";
      }).join("") + "</ul></li>";
    }
    function pintar() {
      const off = claves.filter((k) => !encendida(k));
      main.innerHTML =
        '<div class="tl-head"><div><h1>Secciones de la página</h1><p>Enciende o apaga cada parte de guscake.cl con su interruptor. Se guarda solo y se ve al recargar la página.</p></div>' +
        '<div class="tl-head-btns"><a class="tl-btn tl-btn--sec" href="../" target="_blank" rel="noopener">Ver la página</a></div></div>' +
        '<div class="tl-swec-menu"><small>Así se ve el menú</small><div>' + claves.filter((k) => SECCION_INFO[k].menu).map((k) => "<span" + (encendida(k) ? "" : ' class="is-off"') + ">" + esc(SECCION_INFO[k].nombre) + "</span>").join("") + "</div></div>" +
        '<p class="tl-swec-res' + (off.length ? " is-off" : "") + '" role="status">' + (off.length ? "<strong>" + (off.length === 1 ? "1 apagada" : off.length + " apagadas") + ":</strong> " + esc(off.map((k) => SECCION_INFO[k].nombre).join(", ")) : "<strong>Todo encendido</strong>") + "</p>" +
        ZONAS_WEB.map(([titulo, ks]) => '<section class="tl-card tl-swec-caja"><h2>' + titulo + "</h2><ul>" + ks.map((k) => fila(k) + (k === "catalogo" ? filasCatalogo() : "")).join("") + "</ul></section>").join("");
    }
    pintar();
    main.onclick = (e) => {
      const b = e.target.closest("[data-abrir-cat]");
      if (!b) return;
      const c = b.dataset.abrirCat;
      catAbierta = catAbierta === c ? "" : c;
      pintar();
      main.querySelector('[data-abrir-cat="' + c + '"]').focus({ preventScroll: true });
    };
    main.onchange = async (e) => {
      const d = e.target.dataset, k = d.seccion;
      if (d.catVis || d.prodVis) {
        if (d.catVis) await cambiarCategoria(e.target, d.catVis, apagadas);
        else await cambiarVisible(e.target, productos.find((p) => String(p.id) === d.prodVis));
        if (!vigente()) return;
        pintar();
        const mismo = main.querySelector(d.catVis ? '[data-cat-vis="' + d.catVis + '"]' : '[data-prod-vis="' + d.prodVis + '"]');
        if (mismo) mismo.focus({ preventScroll: true });
        return;
      }
      if (!k) return;
      await cambiarSeccion(e.target);
      if (!vigente()) return;
      pintar();
      main.querySelector('[data-seccion="' + k + '"]').focus({ preventScroll: true });
    };
  }

  // Galería «Tortas que hicimos»: ocasiones en el orden de la página.
  const OCASIONES_GALERIA = ["Cumpleaños", "Bautizo", "Matrimonio", "Baby shower", "Aniversario", "Infantiles", "Otras ocasiones"];
  const ocasionGaleria = (v) => {
    const t = String(v || "").trim();
    if (!t) return "Otras ocasiones";
    return OCASIONES_GALERIA.find((o) => sinTilde(o) === sinTilde(t)) || t.charAt(0).toUpperCase() + t.slice(1);
  };
  // Recorta por caracteres completos (sin partir un emoji por la mitad).
  const corto = (t, n) => { const x = Array.from(String(t || "").replace(/\s+/g, " ").trim()); return x.length > n ? x.slice(0, n - 1).join("").trim() + "…" : x.join(""); };
  // Preguntas frecuentes: temas y las preguntas con que parte la página.
  const TEMAS_FAQ = ["Pedidos y anticipación", "Despacho y retiro", "Conservación", "Alérgenos e ingredientes", "Pagos y cancelaciones"];
  const EMOJI_FAQ = { "pedidos y anticipacion": "📅", "despacho y retiro": "🚚", "conservacion": "❄️", "alergenos e ingredientes": "🌾", "pagos y cancelaciones": "💳" };
  const FAQ_INICIAL = [
    {"categoria":"Pedidos y anticipación","pregunta":"¿Con cuánta anticipación debo encargar?","respuesta":"Te recomendamos encargar con al menos 36 horas de anticipación. Para banquetería y eventos, con al menos 3 días. Si lo necesitas antes, escríbenos por WhatsApp: según la disponibilidad del día, muchas veces podemos ayudarte.","activo":"si"},
    {"categoria":"Pedidos y anticipación","pregunta":"¿Cómo hago un pedido?","respuesta":"Elige tus productos en la vitrina y agrégalos a «Tu boleta», arma tu torta en Encargos o cotiza tu mesa dulce en Banquetería. Al enviarnos el pedido por WhatsApp te confirmamos disponibilidad, fecha, costo de despacho y precio total. El pedido queda confirmado cuando recibimos el pago (o el abono, en los encargos personalizados).","activo":"si"},
    {"categoria":"Pedidos y anticipación","pregunta":"¿Hacen tortas personalizadas?","respuesta":"Sí. Cuéntanos la ocasión, para cuántas personas, los sabores y la idea de decoración (puedes enviarnos fotos de referencia) en el formulario de Encargos o por WhatsApp. En nuestra galería «Tortas que hicimos» puedes ver ejemplos.","activo":"si"},
    {"categoria":"Despacho y retiro","pregunta":"¿A qué zonas hacen despacho?","respuesta":"Despachamos en San Pedro de la Paz, Concepción y las comunas del Gran Concepción. El costo depende de la comuna y te lo informamos, junto con el precio total, antes de que pagues.","activo":"si"},
    {"categoria":"Despacho y retiro","pregunta":"¿Puedo retirar mi pedido?","respuesta":"Sí. Puedes retirarlo en nuestra fábrica en San Pedro de la Paz (cerca del Condominio Olas), en la fecha y hora acordadas. Atendemos de lunes a sábado, de 09:00 a 19:00.","activo":"si"},
    {"categoria":"Despacho y retiro","pregunta":"¿Qué pasa si no hay nadie para recibir el pedido?","respuesta":"Debe haber una persona para recibirlo en la dirección y el horario acordados. Si no hay nadie, coordinamos contigo una solución; un segundo despacho podría tener un costo adicional, que te informaremos antes.","activo":"si"},
    {"categoria":"Conservación","pregunta":"¿Cómo conservo mi torta?","respuesta":"Las tortas y los productos con cremas, frutas frescas o rellenos deben mantenerse refrigerados y consumirse dentro del plazo que te indicamos al entregarlos. Sácala del refrigerador unos 15 a 20 minutos antes de servir para disfrutar mejor su sabor y textura.","activo":"si"},
    {"categoria":"Conservación","pregunta":"¿Cómo transporto la torta sin que se dañe?","respuesta":"Llévala en su caja, sobre una superficie plana (por ejemplo, el piso del auto o el maletero) y sin inclinarla. Evita dejarla al sol o dentro del auto, y en días de calor guárdala en el refrigerador lo antes posible.","activo":"si"},
    {"categoria":"Alérgenos e ingredientes","pregunta":"¿Sus productos tienen alérgenos?","respuesta":"Elaboramos en una cocina donde se usan gluten, leche, huevo y frutos secos, entre otros alérgenos. Aunque tomamos precauciones, no podemos garantizar la ausencia de trazas. Si tienes alguna alergia, cuéntanos al hacer tu pedido.","activo":"si"},
    {"categoria":"Alérgenos e ingredientes","pregunta":"¿Puedo saber los ingredientes de un producto?","respuesta":"Sí. Escríbenos por WhatsApp antes de comprar y te contamos los ingredientes del producto que te interesa. Según la receta, a veces podemos adaptarla (por ejemplo, sin nueces).","activo":"si"},
    {"categoria":"Pagos y cancelaciones","pregunta":"¿Qué medios de pago aceptan?","respuesta":"Puedes pagar en línea con tarjeta de crédito o débito desde «Tu boleta», a través de Mercado Pago, para entregas con al menos 36 horas de anticipación. También aceptamos transferencia bancaria: te enviamos los datos por WhatsApp al confirmar tu pedido. GusCake nunca te pedirá claves bancarias ni datos completos de tarjetas por WhatsApp o correo.","activo":"si"},
    {"categoria":"Pagos y cancelaciones","pregunta":"¿Puedo cambiar o cancelar mi pedido?","respuesta":"Puedes pedir cambios (fecha, sabor o decoración) según disponibilidad; si cambia el precio, te informamos la diferencia antes. Si cancelas un pedido ya pagado, devolvemos el 85% de lo pagado: el 15% cubre la reserva de la fecha, los insumos y la preparación. Si la cancelación es por una causa nuestra, devolvemos el 100%.","activo":"si"},
    {"categoria":"Pagos y cancelaciones","pregunta":"¿Entregan boleta o factura?","respuesta":"Sí. Si pagas en línea, el comprobante que Mercado Pago envía a tu correo es válido como boleta. Si pagas por transferencia, te enviamos la boleta. Si necesitas factura, pídela por WhatsApp antes de pagar.","activo":"si"},
  ];
  async function leerSecciones() {
    const filas = await api.leerContenido("secciones").catch(() => null);
    Object.keys(SECCION_INFO).forEach((k) => { delete SEC_WEB[k]; });
    (filas || []).forEach((f) => { if (f && SECCION_INFO[f.clave]) SEC_WEB[f.clave] = !/^no$/i.test(f.activo || ""); });
    return filas;
  }
  async function guardarSeccion(clave, encendida) {
    // Se parte de lo guardado ahora mismo: así un cambio hecho en otro equipo no se pierde.
    const filas = ((await api.leerContenido("secciones")) || []).filter((f) => f && f.clave && f.clave !== clave);
    filas.push({ clave, activo: encendida ? "si" : "no" });
    try { await api.guardarContenido("secciones", filas); }
    catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
    SEC_WEB[clave] = encendida;
  }

  // Descripción de cada pestaña: columnas, campos del formulario y cómo se resume cada fila.
  const HOJAS = {
    avisos: {
      pestana: "Avisos", nuevo: "Nuevo aviso", nuevoEn: "Avisos y mensajes", sinPlanilla: true,
      ayuda: "Lo que se anuncia en guscake.cl: tus avisos, las promociones con descuento y las decoraciones de temporada. Enciende o apaga cada uno con su interruptor.",
      columnas: ["tipo", "activo", "formato", "titulo", "texto", "boton", "enlace", "enlace_otro", "paginas", "desde", "hasta", "color", "redes", "detalle", "porcentaje", "categorias"],
      sw: { k: "activo", si: "Encendido", no: "Apagado", etiqueta: "Encendido", ayuda: "Apágalo para guardarlo sin mostrarlo." },
      grupo: {
        k: "tipo",
        de: (r) => GRUPO_AVISO[tipoAviso(r)],
        lista: () => ["Avisos y mensajes", "Promociones con descuento", "Decoraciones de temporada"],
        fijo: ["Decoraciones de temporada"],
        agregar: { "Avisos y mensajes": "Nuevo aviso", "Promociones con descuento": "Nueva promoción" },
        vacio: { "Avisos y mensajes": "Sin avisos. Crea uno y elige cómo se ve: franja superior, cinta en movimiento, mensaje flotante, ventana o cartel.", "Promociones con descuento": "Sin promociones. Crea una para poner precios rebajados en la vitrina por unos días." },
      },
      // Las dos decoraciones siempre están en la lista (no se borran).
      // Las antiguas «ventanas al entrar» ya no se usan: se quitan de la lista.
      asegurar: (filas) => {
        const out = filas.filter((r) => tipoAviso(r) !== "ventana");
        if (!out.some((r) => r.tipo === "navidad")) out.unshift({ tipo: "navidad", activo: navidadPorFecha(new Date()) ? "si" : "no" });
        if (!out.some((r) => r.tipo === "anonuevo")) out.splice(out.findIndex((r) => r.tipo === "navidad") + 1, 0, { tipo: "anonuevo", activo: "no" });
        return out;
      },
      fijo: (r) => tipoAviso(r) === "navidad" || tipoAviso(r) === "anonuevo",
      nuevaFila: (g) => g !== GRUPO_AVISO.promo ? { tipo: "aviso", activo: "si", formato: "franja", color: "dorado", paginas: "todas" } : ({ tipo: "promo", activo: "si", color: "rojo", porcentaje: "10", titulo: "Promoción especial" }),
      ico: (r) => {
        const t = tipoAviso(r);
        if (t === "navidad") return { emoji: "🎄", color: "#7A1426" };
        if (t === "anonuevo") return { emoji: "🎆", color: "#121B3E" };
        return { emoji: t === "promo" ? "🏷️" : (FORMATOS_AVISO[r.formato] || FORMATOS_AVISO.franja).emoji, color: COLOR_AVISO_HEX[r.color] || COLOR_AVISO_HEX.dorado };
      },
      titulo: (r) => {
        const t = tipoAviso(r);
        if (t === "navidad") return "Decoración de Navidad";
        if (t === "anonuevo") return "Decoración de Año Nuevo";
        if (t === "promo") return (r.porcentaje ? r.porcentaje + "% · " : "") + (r.titulo || "Promoción especial");
        return r.titulo || r.texto || "(sin texto)";
      },
      sub: (r) => {
        const t = tipoAviso(r);
        const fechas = (esIso(r.desde) || esIso(r.hasta)) ? ((esIso(r.desde) ? "desde " + fechaCorta(r.desde) : "") + (esIso(r.hasta) ? " hasta " + fechaCorta(r.hasta) : "")).trim() : "Sin fechas";
        if (t === "navidad") return "Luces, letrero, nieve y Santa en toda la portada · " + fechas;
        if (t === "anonuevo") return "Fuegos artificiales, confeti y letrero con el año · " + fechas;
        if (t === "promo") {
          const cats = String(r.categorias || "").split(",").filter(Boolean).map((k) => (CATEGORIAS_VITRINA[k] || k).replace(/\s*\p{Extended_Pictographic}+$/u, ""));
          return (cats.length ? "En " + cats.join(", ") : "Falta elegir categorías") + " · " + fechas;
        }
        return [(FORMATOS_AVISO[r.formato] || FORMATOS_AVISO.franja).nombre, r.paginas === "todas" ? "En todas las páginas" : "Solo en la portada", fechas].join(" · ");
      },
      etiqueta: (r, i, filas) => {
        const h = hoyIso();
        if (esIso(r.hasta) && r.hasta < h) return ["Vencido", "agotado"];
        if (esIso(r.desde) && r.desde > h) return ["Programado", ""];
        if (!esSi(r.activo)) return null;
        if (SEC_WEB.avisos === false) return ["Sección apagada", "agotado"];
        const t = tipoAviso(r);
        const vigente = (x) => esSi(x.activo) && !(esIso(x.desde) && x.desde > h) && !(esIso(x.hasta) && x.hasta < h);
        const delTipo = (tipos) => filas.findIndex((x) => tipos.indexOf(tipoAviso(x)) !== -1 && vigente(x) && (tipoAviso(x) !== "promo" || (num(x.porcentaje) > 0 && x.categorias)));
        // Avisos: se muestra uno por formato, el primero de la lista.
        if (t === "aviso") return filas.findIndex((x) => tipoAviso(x) === "aviso" && x.formato === r.formato && vigente(x) && (x.paginas === "todas" || r.paginas !== "todas" || x === r)) === i ? ["Se muestra ahora", ""] : ["En espera: hay otro igual antes", "agotado"];
        if (t === "navidad" || t === "anonuevo") return delTipo(["navidad", "anonuevo"]) === i ? ["Se muestra ahora", ""] : null;
        return delTipo(["promo"]) === i ? ["Se muestra ahora", ""] : null;
      },
      camposDe: (r) => {
        const t = tipoAviso(r);
        const fechas = [
          { k: "desde", l: "Mostrar desde", t: "fecha", par: 1, ayuda: "Vacío = desde ya." },
          { k: "hasta", l: "Mostrar hasta", t: "fecha", par: 1, ayuda: "Vacío = sin término." },
        ];
        if (t === "navidad" || t === "anonuevo") return [{ t: "info", texto: t === "navidad"
          ? "Guirnalda de luces, gorro en el logo, letrero «¡Feliz Navidad!», nieve cayendo, Santa con su trineo y saludo en el pie de página. Se ve igual que siempre."
          : "Guirnalda de estrellas, gorro de fiesta en el logo, letrero «¡Feliz Año Nuevo!» con el año, copas que brindan, fuegos artificiales y confeti dorado." }].concat(fechas, [{ t: "info", texto: "Se muestra una decoración a la vez: al encender una, la otra se apaga." }]);
        if (t === "promo") return [
          { k: "titulo", l: "Título", ph: "Ej.: Promoción especial", par: 1 },
          { k: "porcentaje", l: "Descuento (%) *", t: "pct", req: true, par: 1 },
          { k: "categorias", l: "Categorías con descuento *", t: "cats", req: true, ayuda: "Los demás productos, Arma tu torta, Banquetería y Cursos mantienen su precio." },
          { k: "texto", l: "Texto (opcional)", t: "area", ph: "Vacío = «10% de descuento en productos de Navidad.»" },
        ].concat(fechas, [{ k: "color", l: "Color de la ventana", t: "sel", op: COLORES_AVISO }]);
        const conTitulo = ["formato", CON_TITULO];
        const sinBoton = ["enlace", [""]];
        return [
          { k: "formato", l: "¿Cómo se ve?", t: "formato" },
          { t: "previa" },
          { k: "titulo", l: "Título", ph: "Ej.: ¡Volvimos de vacaciones!", si: conTitulo, max: 60 },
          { k: "texto", l: "Texto *", t: "area", req: true, ph: "Ej.: Ya estamos tomando pedidos para el 14 de febrero.", max: 220 },
          { k: "color", l: "Color", t: "tono" },
          { k: "enlace", l: "Botón: ¿a dónde lleva?", t: "sel", op: DESTINOS_AVISO, par: 1 },
          { k: "boton", l: "Texto del botón", ph: "Ver más", no: sinBoton, max: 30, par: 1 },
          { k: "enlace_otro", l: "Dirección del enlace", ph: "https://…", si: ["enlace", ["otro"]] },
          { k: "paginas", l: "¿Dónde se muestra?", t: "sel", op: [["todas", "En todas las páginas"], ["portada", "Solo en la portada"]] },
        ].concat(fechas);
      },
      previa: previaAviso,
      revisar: (fila) => {
        if (fila.tipo !== "aviso") return "";
        if (!fila.enlace) fila.boton = ""; else if (!fila.boton) fila.boton = "Ver más";
        return fila.enlace === "otro" && !/^https:\/\/[^\s]+\.[^\s]+$/i.test(fila.enlace_otro) ? "Escribe la dirección completa del enlace, por ejemplo https://www.ejemplo.cl." : "";
      },
    },
    arma_torta: {
      pestana: "Arma tu torta", gid: "1102899286", nuevo: "Nueva opción",
      ayuda: "Opciones y precios del configurador de la página de Encargos. Precio final = precio base del tamaño + el extra del bizcocho, relleno y cobertura (+ los extras marcados).",
      columnas: ["paso", "opcion", "descripcion", "precio_base", "precio_extra", "disponible", "color"],
      sw: { k: "disponible", si: "Disponible", no: "Oculta", etiqueta: "Disponible en la página", ayuda: "Desmárcala para ocultarla sin borrarla." },
      grupo: { k: "paso", de: (r) => PASO_DE[sinTilde(r.paso).replace(/\s+/g, "")] || "", lista: () => PASOS_TORTA },
      obligatorios: ["Tamaño", "Bizcocho", "Relleno", "Cobertura"],
      nuevaFila: (g) => ({ paso: g || "Tamaño", disponible: "si" }),
      ico: (r) => ({ emoji: { "Tamaño": "🎂", Bizcocho: "🧁", Relleno: "🍯", Cobertura: "🍫", Extras: "🍓" }[PASO_DE[sinTilde(r.paso).replace(/\s+/g, "")]] || "🎂" }),
      titulo: (r) => r.opcion || "(sin nombre)",
      sub: (r) => {
        const precio = PASO_DE[sinTilde(r.paso)] === "Tamaño" ? "Precio base " + plata(num(r.precio_base)) : num(r.precio_extra) ? "+ " + plata(num(r.precio_extra)) : "Sin costo extra";
        return [precio, r.descripcion].filter(Boolean).join(" · ");
      },
      muestra: (r) => (/^#[0-9a-f]{6}$/i.test(r.color) ? r.color : ""),
      campos: [
        { k: "paso", l: "Paso", t: "sel", op: PASOS_TORTA.map((p) => [p, p]), par: 1 },
        { k: "opcion", l: "Nombre de la opción *", req: true, ph: "Ej.: Manjar nuez", par: 1 },
        { k: "descripcion", l: "Descripción corta", ph: "Ej.: Con nueces molidas" },
        { k: "precio_base", l: "Precio base de la torta ($)", t: "num", si: ["paso", ["Tamaño"]], ayuda: "Precio con bizcocho, relleno y cobertura sin costo extra." },
        { k: "precio_extra", l: "Precio extra ($)", t: "num", no: ["paso", ["Tamaño"]], ayuda: "Lo que se suma al elegirla. 0 = sin costo extra." },
        { k: "color", l: "Color en el dibujo (opcional)", t: "color", no: ["paso", ["Tamaño", "Extras"]], ayuda: "Si lo dejas en automático, se adivina por el nombre." },
      ],
    },
    banqueteria: {
      pestana: "Banquetería", gid: "967917566", nuevo: "Nuevo producto",
      ayuda: "Productos y precios por unidad del cotizador de Banquetería, y las fotos de su galería. Los productos aparecen en el orden de esta lista.",
      columnas: ["categoria", "producto", "descripcion", "precio_unidad", "disponible", "foto_drive"],
      sw: { k: "disponible", si: "Disponible", no: "Oculto", etiqueta: "Disponible en la página", ayuda: "Desmárcalo para ocultarlo sin borrarlo." },
      grupo: {
        k: "categoria",
        de: (r) => (esGaleria(r.categoria) ? "Galería" : String(r.categoria || "").trim() || "Sin categoría"),
        lista: (filas) => {
          const base = ["Clásicos", "Premium", "Mini dulces"];
          filas.forEach((r) => { const g = HOJAS.banqueteria.grupo.de(r); if (g !== "Galería" && base.indexOf(g) === -1) base.push(g); });
          return base.concat(["Galería"]);
        },
      },
      nuevaFila: (g) => ({ categoria: g || "Clásicos", disponible: "si" }),
      ico: (r) => ({ emoji: /premium/i.test(r.categoria) ? "⭐" : /mini/i.test(r.categoria) ? "🍬" : "🧁" }),
      esFoto: (r) => esGaleria(r.categoria),
      titulo: (r, i, filas) => esGaleria(r.categoria) ? "Foto " + (filas.filter((x, j) => j <= i && esGaleria(x.categoria)).length) : r.producto || "(sin nombre)",
      sub: (r) => esGaleria(r.categoria) ? (r.foto_drive ? "Galería de la página de Banquetería" : "Falta la foto") : [num(r.precio_unidad) ? plata(num(r.precio_unidad)) + " c/u" : "Precio por confirmar", r.descripcion].filter(Boolean).join(" · "),
      campos: [
        { k: "categoria", l: "Categoría", t: "lista", par: 1, ayuda: "Premium = línea de autor (se aclara en el WhatsApp)." },
        { k: "producto", l: "Producto *", req: true, ph: "Ej.: Brownie de chocolate", par: 1 },
        { k: "descripcion", l: "Descripción", ph: "Ej.: Húmedo, intenso y con chocolate bitter." },
        { k: "precio_unidad", l: "Precio por unidad ($)", t: "num", ayuda: "Vacío = «Precio por confirmar»." },
      ],
      camposFoto: [{ k: "foto_drive", l: "Foto", t: "foto" }],
    },
    galeria: {
      pestana: "Galería «Tortas que hicimos»", nuevo: "Agregar foto", agregarTxt: "Agregar foto", sinPlanilla: true, ver: "../galeria/",
      ayuda: "Fotos reales de encargos personalizados para guscake.cl/galeria, filtrables por ocasión. En «Todas» aparecen primero las más nuevas.",
      vacio: "Todavía no hay fotos. Sube la primera con «Agregar foto»: mientras la galería esté vacía, su página muestra un aviso para pedir por WhatsApp y la portada no muestra el bloque.",
      columnas: ["ocasion", "titulo", "descripcion", "foto_drive", "activo", "creado"],
      sw: { k: "activo", si: "Visible", no: "Oculta", etiqueta: "Visible en la página", ayuda: "Desmárcala para ocultarla sin borrarla." },
      grupo: {
        k: "ocasion",
        de: (r) => ocasionGaleria(r.ocasion),
        lista: () => OCASIONES_GALERIA.slice(0, 3),
        vacioTxt: "Sin fotos de esta ocasión todavía.",
      },
      sugerencias: () => OCASIONES_GALERIA,
      nuevaFila: (g) => ({ ocasion: g || "Cumpleaños", activo: "si", creado: hoyIso() }),
      esFoto: () => true,
      titulo: (r) => r.titulo || "Torta de " + ocasionGaleria(r.ocasion).toLowerCase(),
      sub: (r) => [r.foto_drive ? "" : "Falta la foto", corto(r.descripcion, 70), esIso(r.creado) ? "Subida el " + fechaCorta(r.creado) : ""].filter(Boolean).join(" · ") || "Sin descripción",
      camposFoto: [
        { k: "foto_drive", l: "Foto *", t: "foto" },
        { k: "ocasion", l: "Ocasión", t: "lista", par: 1, ayuda: "Elige una o escribe otra." },
        { k: "titulo", l: "Título", ph: "Ej.: Torta de unicornio", par: 1 },
        { k: "descripcion", l: "Descripción (opcional)", t: "area", ph: "Ej.: Bizcocho de vainilla con manjar y frambuesa, para 30 personas." },
      ],
    },
    cursos: {
      pestana: "Cursos online", nuevo: "Nuevo curso", sinPlanilla: true, ver: "../cursos-online/",
      ayuda: "Los cursos de guscake.cl/cursos-online, en este orden. Se agregan al carrito y se pagan con Mercado Pago o por WhatsApp; después tú envías el PDF.",
      inicial: [
        { n: "1", nombre: "El Merengue perfecto", precio: "5000", estado: "venta", activo: "si" },
        { n: "2", nombre: "Recetario Tartas", precio: "15000", estado: "venta", activo: "si" },
      ],
      avisoInicial: "Estos son los cursos que hoy muestra la página. Al guardar el primer cambio quedan en este panel.",
      vacio: "No hay cursos. Agrega el primero con «Nuevo curso».",
      columnas: ["n", "nombre", "descripcion", "precio", "etiqueta", "estado", "activo"],
      sw: { k: "activo", si: "Visible", no: "Oculto", etiqueta: "Visible en la página", ayuda: "Desmárcalo para ocultarlo sin borrarlo." },
      // El número identifica al curso en los pedidos y su muestra (cursos-online/pdf/cursoN.pdf).
      nuevaFila: (g, filas) => ({ n: String(Math.max(0, ...filas.map((r) => num(r.n))) + 1), estado: "venta", activo: "si" }),
      ico: () => ({ emoji: "📘" }),
      titulo: (r) => r.nombre || "(sin nombre)",
      sub: (r) => [num(r.precio) ? plata(num(r.precio)) : "Sin precio", r.estado === "pronto" ? "Próximamente" : "A la venta", corto(r.descripcion, 60)].filter(Boolean).join(" · "),
      etiqueta: (r) => (esSi(r.activo) && r.estado !== "pronto" && !num(r.precio) ? ["Falta el precio", "agotado"] : null),
      camposDe: (r) => [
        { k: "nombre", l: "Nombre del curso *", req: true, max: 80, ph: "Ej.: Recetario Tartas" },
        { k: "precio", l: "Precio ($)", t: "num", par: 1, ayuda: "Es lo que se cobra al pagar en línea." },
        { k: "estado", l: "Estado", t: "sel", op: [["venta", "A la venta"], ["pronto", "Próximamente"]], par: 1 },
        { k: "descripcion", l: "Descripción (opcional)", t: "area", max: 300, ph: "Ej.: 12 recetas paso a paso con fotos." },
        { k: "etiqueta", l: "Sello (opcional)", max: 20, ph: "Ej.: Nuevo o Preventa" },
        { t: "info", texto: "Vista previa: sale del archivo cursos-online/pdf/curso" + r.n + ".pdf. Sube ahí solo una muestra (portada e índice), nunca el curso completo. Sin ese archivo, la tarjeta muestra una portada con el nombre." },
      ],
    },
    faq: {
      pestana: "Preguntas frecuentes", nuevo: "Nueva pregunta", agregarTxt: "Agregar pregunta", sinPlanilla: true, ver: "../preguntas-frecuentes/",
      ayuda: "Las preguntas y respuestas de guscake.cl/preguntas-frecuentes, agrupadas por tema. Google también las lee para mostrarlas en sus resultados.",
      inicial: FAQ_INICIAL,
      avisoInicial: "Estas son las preguntas que hoy muestra la página (escritas a partir de los Términos y condiciones). Revísalas: al guardar el primer cambio quedan en este panel.",
      columnas: ["categoria", "pregunta", "respuesta", "activo"],
      sw: { k: "activo", si: "Visible", no: "Oculta", etiqueta: "Visible en la página", ayuda: "Desmárcala para ocultarla sin borrarla." },
      grupo: {
        k: "categoria",
        de: (r) => String(r.categoria || "").trim() || "Otras preguntas",
        lista: () => TEMAS_FAQ.slice(),
        vacioTxt: "Sin preguntas en este tema.",
      },
      nuevaFila: (g) => ({ categoria: g || TEMAS_FAQ[0], activo: "si" }),
      ico: (r) => ({ emoji: EMOJI_FAQ[sinTilde(r.categoria)] || "💬" }),
      titulo: (r) => r.pregunta || "(sin pregunta)",
      sub: (r) => corto(r.respuesta, 90) || "Falta la respuesta",
      campos: [
        { k: "categoria", l: "Tema", t: "lista", ayuda: "Elige uno o escribe un tema nuevo." },
        { k: "pregunta", l: "Pregunta *", req: true, ph: "Ej.: ¿Con cuánta anticipación debo encargar?" },
        { k: "respuesta", l: "Respuesta *", t: "area", req: true, ph: "Escríbela como se la dirías a un cliente." },
      ],
    },
  };
  const EW = { hoja: "avisos" };

  // Deja cada fila con todas las columnas de su pestaña, como texto.
  const limpiarFila = (hoja, r) => {
    const o = {};
    hoja.columnas.forEach((c) => { o[c] = String(r[c] == null ? "" : r[c]).trim(); });
    return o;
  };

  async function importarPlanilla(hoja) {
    let res;
    try { res = await fetch(PLANILLA_CSV + hoja.gid, { cache: "no-store" }); }
    catch (e) { throw { message: "No se pudo leer la planilla de Google. Revisa tu conexión." }; }
    if (!res.ok) throw { message: "La planilla de Google no respondió (error " + res.status + ")." };
    const filas = leerCSV((await res.text()).replace(/^\uFEFF/, ""));
    const claves = (filas.shift() || []).map((h) => sinTilde(h).replace(/\s+/g, "_"));
    return filas
      .map((l) => { const o = {}; claves.forEach((k, i) => { o[k] = (l[i] || "").trim(); }); return o; })
      .filter((o) => { const v = hoja.columnas.map((c) => o[c] || ""); return v.some(Boolean) && !/^ayuda$/i.test(v[0]); })
      .map((o) => {
        if (o.desde) o.desde = fechaDesdePlanilla(o.desde);
        if (o.hasta) o.hasta = fechaDesdePlanilla(o.hasta);
        // En la planilla, «disponible» vacío contaba como sí (solo «no» ocultaba).
        if (hoja.sw.k === "disponible") o.disponible = /^no$/i.test(o.disponible || "") ? "no" : "si";
        else o[hoja.sw.k] = esSi(o[hoja.sw.k]) ? "si" : "no";
        return limpiarFila(hoja, o);
      });
  }

  async function vistaWeb(main, vigente) {
    const clave = EW.hoja;
    const hoja = HOJAS[clave];
    const [leidas] = await Promise.all([
      api.leerContenido(clave),
      SECCION_INFO[clave] ? leerSecciones() : null,
      clave === "avisos" ? api.listar("categorias", { orden: ["orden", "creado"] }).then(cargarCategorias).catch(() => null) : null,
    ]);
    let filas = leidas;
    if (!vigente()) return;
    let existe = filas !== null;
    filas = (filas || (hoja.inicial ? hoja.inicial : [])).map((r) => limpiarFila(hoja, r));
    if (hoja.asegurar) filas = hoja.asegurar(filas).map((r) => limpiarFila(hoja, r));
    marcarSubtabs();

    async function guardar(nuevas, msg) {
      try { await api.guardarContenido(clave, nuevas); }
      catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
      filas = nuevas; existe = true;
      if (msg) toast(msg);
      pintar();
    }
    const grupoDe = (r) => (hoja.grupo ? hoja.grupo.de(r) : "");

    function itemHtml(r, i) {
      const visible = esSi(r[hoja.sw.k]);
      const etq = hoja.etiqueta ? hoja.etiqueta(r, i, filas) : null;
      const mismos = filas.map((x, j) => j).filter((j) => grupoDe(filas[j]) === grupoDe(r));
      const pos = mismos.indexOf(i);
      const foto = hoja.esFoto && hoja.esFoto(r) ? fotoProducto({ foto: r.foto_drive }) : "";
      const muestra = hoja.muestra ? hoja.muestra(r) : "";
      const ico = hoja.ico ? hoja.ico(r) : null;
      return '<li class="tl-item tl-prod' + (visible ? "" : " is-oculto") + '" data-i="' + i + '">' +
        '<span class="tl-orden"><button type="button" data-acc="subir" aria-label="Subir"' + (pos <= 0 ? " disabled" : "") + ">" + IC.arriba + "</button>" +
        '<button type="button" data-acc="bajar" aria-label="Bajar"' + (pos >= mismos.length - 1 ? " disabled" : "") + ">" + IC.abajo + "</button></span>" +
        '<button type="button" class="tl-prod-abrir" data-acc="editar" aria-label="Editar">' +
        (hoja.esFoto && hoja.esFoto(r) ? '<span class="tl-prod-foto">' + (foto ? '<img src="' + esc(foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + "</span>" : "") +
        (!(hoja.esFoto && hoja.esFoto(r)) && (muestra || ico)
          ? '<span class="tl-prod-ico' + (muestra ? " tl-prod-ico--color" : "") + '"' + (muestra ? ' style="background:' + esc(muestra) + '"' : ico && ico.color ? ' style="--c:' + esc(ico.color) + '"' : "") + ' aria-hidden="true">' + (muestra ? "" : esc(ico.emoji)) + "</span>"
          : "") +
        '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(hoja.titulo(r, i, filas)) + "</span>" +
        '<span class="tl-item-linea"><span class="tl-item-sub">' + esc(hoja.sub(r)) + "</span>" +
        (etq ? '<span class="tl-etq' + (etq[1] ? " tl-etq--" + etq[1] : "") + '">' + esc(etq[0]) + "</span>" : "") +
        "</span></span></button>" +
        '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-k="sw"' + (visible ? " checked" : "") + "><span>" + (visible ? hoja.sw.si : hoja.sw.no) + "</span></label></li>";
    }

    // Tarjeta para encender o apagar toda la sección en la página.
    const htmlSeccion = () => htmlSeccionWeb(clave);

    function pintar() {
      let cuerpo;
      if (!filas.length) {
        cuerpo = '<div class="tl-vacio">' + (existe || hoja.sinPlanilla
          ? hoja.vacio || "No hay nada en esta sección todavía. Agrega el primero con el botón de arriba."
          : "Esta sección todavía se lee desde la planilla de Google. Cópiala aquí una vez y desde ese momento la página usará lo que edites en este panel.") +
          (!existe && !hoja.sinPlanilla ? '<br><button type="button" class="tl-btn tl-btn--oro" data-acc="importar" style="margin-top:12px">Copiar desde la planilla de Google</button>' : "") + "</div>";
      } else if (hoja.grupo) {
        const lista = hoja.grupo.lista(filas);
        filas.forEach((r) => { const g = grupoDe(r); if (g && lista.indexOf(g) === -1) lista.push(g); });
        const faltan = (hoja.obligatorios || []).filter((g) => !filas.some((r) => grupoDe(r) === g && esSi(r[hoja.sw.k]) && r.opcion));
        cuerpo = (faltan.length ? '<div class="tl-aviso-error">Falta al menos una opción disponible en: <strong>' + esc(faltan.join(", ")) + "</strong>. Mientras falte, la página usa la lista de respaldo.</div>" : "") +
          lista.map((g) => {
            const items = filas.map((r, i) => [r, i]).filter((x) => grupoDe(x[0]) === g);
            return '<div class="tl-grupo-fila"><h3 class="tl-grupo">' + esc(g) + " <span>(" + items.length + ")</span></h3>" +
              ((hoja.grupo.fijo || []).indexOf(g) !== -1 ? "" : '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="nuevo" data-grupo="' + esc(g) + '">' + IC.mas + esc((hoja.grupo.agregar || {})[g] || hoja.agregarTxt || (g === "Galería" ? "Agregar foto" : "Agregar")) + "</button>") + "</div>" +
              (items.length ? '<ul class="tl-lista">' + items.map((x) => itemHtml(x[0], x[1])).join("") + "</ul>" : '<p class="tl-grupo-vacio">' + esc((hoja.grupo.vacio || {})[g] || hoja.grupo.vacioTxt || "Sin opciones.") + "</p>");
          }).join("");
      } else {
        cuerpo = '<ul class="tl-lista">' + filas.map((r, i) => itemHtml(r, i)).join("") + "</ul>";
      }
      main.innerHTML =
        '<div class="tl-head"><div><h1>' + esc(hoja.pestana) + "</h1><p>" + esc(hoja.ayuda) + "</p></div>" +
        '<div class="tl-head-btns">' + (hoja.ver ? '<a class="tl-btn tl-btn--sec" href="' + hoja.ver + '" target="_blank" rel="noopener">Ver en la página</a>' : "") +
        ((filas.length || existe || hoja.sinPlanilla) && (hoja.nuevoEn || !(hoja.grupo && hoja.grupo.agregar)) ? '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo"' + (hoja.nuevoEn ? ' data-grupo="' + esc(hoja.nuevoEn) + '"' : "") + ">" + IC.mas + esc(hoja.nuevo) + "</button>" : "") + "</div></div>" +
        htmlSeccion() +
        (!existe && hoja.avisoInicial ? '<p class="tl-aviso-info">' + esc(hoja.avisoInicial) + "</p>" : "") +
        
        cuerpo +
        (existe || hoja.sinPlanilla ? '<p class="tl-ayuda-hoja" style="margin-top:22px">Los cambios se ven en guscake.cl al recargar la página.' + (hoja.sinPlanilla ? "" : ' <button type="button" class="tl-enlace" data-acc="importar">Volver a copiar desde la planilla</button>') + "</p>" : "");
    }
    pintar();

    main.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      const li = b.closest("[data-i]");
      const i = li ? +li.dataset.i : null;
      try {
        if (a === "importar") {
          if (existe && !(await confirmar("Copiar desde la planilla", "Se reemplazará lo que hay en «" + hoja.pestana + "» por lo que tenga hoy la planilla de Google. Los cambios hechos en este panel se perderán.", "Reemplazar"))) return;
          let nuevas = await conBoton(b, () => importarPlanilla(hoja));
          if (!nuevas.length) return toast("La planilla no tiene filas en esa pestaña.", true);
          // En Avisos, la planilla solo trae ventanas: las decoraciones y promociones se conservan.
          if (clave === "avisos") nuevas = filas.filter((r) => tipoAviso(r) !== "ventana").concat(nuevas);
          await guardar(nuevas, nuevas.length + " filas copiadas desde la planilla");
        }
        if (a === "nuevo") formFilaWeb(hoja, filas, null, b.dataset.grupo || "", guardar);
        if (a === "editar") formFilaWeb(hoja, filas, i, "", guardar);
        if (a === "subir" || a === "bajar") {
          const g = grupoDe(filas[i]);
          const mismos = filas.map((x, j) => j).filter((j) => grupoDe(filas[j]) === g);
          const otro = mismos[mismos.indexOf(i) + (a === "subir" ? -1 : 1)];
          if (otro == null) return;
          const nuevas = filas.slice();
          nuevas[i] = filas[otro]; nuevas[otro] = filas[i];
          await guardar(nuevas, "Orden guardado");
        }
      } catch (ex) { toast(errMsg(ex), true); }
    };
    main.onchange = async (e) => {
      if (e.target.dataset.seccion) {
        await cambiarSeccion(e.target);
        return pintar();
      }
      if (e.target.dataset.k !== "sw") return;
      const i = +e.target.closest("[data-i]").dataset.i;
      const nuevas = filas.slice();
      nuevas[i] = Object.assign({}, filas[i], { [hoja.sw.k]: e.target.checked ? "si" : "no" });
      // Una decoración a la vez: al encender una, la otra se apaga.
      const t = clave === "avisos" ? tipoAviso(nuevas[i]) : "";
      if (e.target.checked && (t === "navidad" || t === "anonuevo")) {
        nuevas.forEach((x, j) => { if (j !== i && (tipoAviso(x) === "navidad" || tipoAviso(x) === "anonuevo") && esSi(x.activo)) nuevas[j] = Object.assign({}, x, { activo: "no" }); });
      }
      e.target.disabled = true;
      try { await guardar(nuevas, "«" + hoja.titulo(nuevas[i], i, nuevas) + "»: " + (e.target.checked ? hoja.sw.si : hoja.sw.no).toLowerCase()); }
      catch (ex) { e.target.checked = !e.target.checked; e.target.disabled = false; toast(errMsg(ex), true); }
    };
  }

  function formFilaWeb(hoja, filas, i, grupoInicial, guardar) {
    const previa = i != null ? filas[i] : null;
    const r = previa || limpiarFila(hoja, hoja.nuevaFila(grupoInicial, filas));
    const esFoto = !!(hoja.esFoto && hoja.esFoto(r));
    const campos = (esFoto ? hoja.camposFoto : hoja.camposDe ? hoja.camposDe(r) : hoja.campos);
    const fijo = !!(hoja.fijo && hoja.fijo(r));
    let fotoNueva = null, quitarFoto = false, urlPrev = null;

    const campoHtml = (c) => {
      const v = r[c.k] || "";
      const cond = c.si ? ' data-si="' + c.si[0] + ":" + c.si[1].join("|") + '"' : c.no ? ' data-no="' + c.no[0] + ":" + c.no[1].join("|") + '"' : "";
      const ayuda = c.ayuda ? "<small>" + esc(c.ayuda) + "</small>" : "";
      let control;
      const tope = c.max ? ' maxlength="' + c.max + '"' : "";
      if (c.t === "info") return '<p class="tl-ayuda-hoja tl-form-info">' + esc(c.texto) + "</p>";
      if (c.t === "previa") return '<div class="tl-campo"><span>Vista previa</span><div data-previa></div></div>';
      if (c.t === "formato") return '<fieldset class="tl-campo tl-formatos"><legend>' + esc(c.l) + "</legend><div>" + Object.keys(FORMATOS_AVISO).map((k) =>
        '<label><input type="radio" name="' + c.k + '" value="' + k + '"' + (k === (v || "franja") ? " checked" : "") + '><i aria-hidden="true">' + FORMATOS_AVISO[k].emoji + "</i><strong>" + esc(FORMATOS_AVISO[k].nombre) + "</strong><small>" + esc(FORMATOS_AVISO[k].texto) + "</small></label>").join("") + "</div></fieldset>";
      if (c.t === "tono") return '<fieldset class="tl-campo tl-tonos"><legend>' + esc(c.l) + "</legend><div>" + COLORES_AVISO.map(([k, n]) =>
        '<label title="' + esc(n) + '"><input type="radio" name="' + c.k + '" value="' + k + '"' + (k === (v || "dorado") ? " checked" : "") + ' aria-label="' + esc(n) + '"><i style="--c:' + COLOR_AVISO_HEX[k] + '" aria-hidden="true"></i><span>' + esc(n) + "</span></label>").join("") + "</div></fieldset>";
      if (c.t === "area") control = '<textarea name="' + c.k + '"' + tope + ' placeholder="' + esc(c.ph || "") + '">' + esc(v) + "</textarea>";
      else if (c.t === "pct") control = '<input name="' + c.k + '" type="number" inputmode="numeric" min="1" max="90" step="1" placeholder="%" value="' + esc(v) + '">';
      else if (c.t === "cats") {
        const elegidas = String(v).split(",").filter(Boolean);
        control = '<div class="tl-chips tl-chips--cats" data-cats="' + c.k + '">' + Object.keys(CATEGORIAS_VITRINA).map((k) =>
          '<label class="tl-chip tl-chip-check"><input type="checkbox" value="' + esc(k) + '"' + (elegidas.indexOf(k) !== -1 ? " checked" : "") + "><span>" + esc(CATEGORIAS_VITRINA[k]) + "</span></label>").join("") + "</div>";
        return '<div class="tl-campo"><span>' + esc(c.l) + "</span>" + control + ayuda + "</div>";
      }
      else if (c.t === "num") control = '<input name="' + c.k + '" type="number" inputmode="numeric" min="0" step="1" placeholder="$" value="' + esc(v === "" ? "" : Math.round(num(v))) + '">';
      else if (c.t === "fecha") control = '<input name="' + c.k + '" type="date" value="' + esc(esIso(v) ? v : "") + '">';
      else if (c.t === "sel") {
        const op = c.op.slice();
        if (v && !op.some((o) => o[0] === v || sinTilde(o[0]) === sinTilde(v))) op.push([v, v]);
        control = '<select name="' + c.k + '">' + op.map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === v || sinTilde(o[0]) === sinTilde(v) ? " selected" : "") + ">" + esc(o[1]) + "</option>").join("") + "</select>";
      } else if (c.t === "lista") {
        control = '<input name="' + c.k + '" list="dl-' + c.k + '" value="' + esc(v) + '" autocomplete="off"><datalist id="dl-' + c.k + '">' +
          (hoja.sugerencias ? hoja.sugerencias(filas) : hoja.grupo.lista(filas)).filter((g) => g !== "Galería").map((g) => '<option value="' + esc(g) + '">').join("") + "</datalist>";
      } else if (c.t === "color") {
        const hex = /^#[0-9a-f]{6}$/i.test(v) ? v : "";
        control = '<div class="tl-color"><label class="tl-switch"><input type="checkbox" data-color-auto' + (hex ? "" : " checked") + "><span>Automático</span></label>" +
          '<input type="color" name="' + c.k + '" value="' + esc(hex || "#e8c98e") + '"' + (hex ? "" : " disabled") + "></div>";
      } else if (c.t === "foto") {
        control = '<div class="tl-foto-prev" id="fw-prev"></div>' +
          '<label class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:10px">' + IC.camara + 'Subir o tomar foto<input type="file" accept="image/*" id="fw-file" hidden></label>' + AYUDA_PEGAR +
          '<input name="' + c.k + '" value="' + esc(/supabase\.co\//.test(v) ? "" : v) + '" placeholder="…o pega un enlace de Google Drive" style="margin-top:8px">';
      } else control = '<input name="' + c.k + '"' + tope + ' value="' + esc(v) + '" placeholder="' + esc(c.ph || "") + '">';
      return '<label class="tl-campo"' + cond + "><span>" + esc(c.l) + "</span>" + control + ayuda + "</label>";
    };
    // Los campos marcados «par» van de a dos por fila.
    let html = "";
    for (let k = 0; k < campos.length; k++) {
      const c = campos[k], sig = campos[k + 1];
      if (c.par && sig && sig.par) { html += '<div class="tl-fila">' + campoHtml(c) + campoHtml(sig) + "</div>"; k++; }
      else html += campoHtml(c);
    }
    const sw = hoja.sw;
    const m = abrirModal({
      titulo: esFoto ? (previa ? "Foto de la galería" : "Agregar foto a la galería") : fijo ? hoja.titulo(r, i, filas) : previa ? "Editar" : (hoja.grupo && hoja.grupo.agregar && hoja.grupo.agregar[grupoInicial]) || hoja.nuevo,
      html: '<form class="tl-form" novalidate>' + html +
        '<label class="tl-opcion"><input type="checkbox" name="__sw"' + (esSi(r[sw.k]) ? " checked" : "") + "><span><strong>" + esc(sw.etiqueta) + "</strong><small>" + esc(sw.ayuda) + "</small></span></label>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (previa && !fijo ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
    });
    const f = m.el.querySelector("form");

    // Campos que dependen de otro (ej.: precio base solo en «Tamaño»).
    function condiciones() {
      f.querySelectorAll("[data-si],[data-no]").forEach((el) => {
        const [k, vals] = (el.dataset.si || el.dataset.no).split(":");
        const dentro = vals.split("|").indexOf(f.elements[k] ? f.elements[k].value : "") !== -1;
        el.hidden = el.dataset.si ? !dentro : dentro;
      });
    }
    condiciones();
    // Vista previa: se redibuja mientras se escribe.
    const $previa = f.querySelector("[data-previa]");
    const pintarPrevia = () => { if ($previa) $previa.innerHTML = hoja.previa(Object.fromEntries(new FormData(f))); };
    pintarPrevia();
    f.addEventListener("input", pintarPrevia);
    f.addEventListener("change", (e) => {
      condiciones();
      pintarPrevia();
      if (e.target.matches("[data-color-auto]")) f.querySelector("input[type=color]").disabled = e.target.checked;
    });

    const $prev = m.el.querySelector("#fw-prev");
    function pintarFoto() {
      if (!$prev) return;
      if (urlPrev) { URL.revokeObjectURL(urlPrev); urlPrev = null; }
      const enlace = f.elements.foto_drive.value.trim();
      let src = "";
      if (fotoNueva) src = urlPrev = URL.createObjectURL(fotoNueva);
      else if (enlace) src = fotoProducto({ foto: enlace });
      else if (!quitarFoto && r.foto_drive) src = fotoProducto({ foto: r.foto_drive });
      $prev.innerHTML = src ? '<img src="' + esc(src) + '" alt="Foto de la galería" referrerpolicy="no-referrer">' : "<span>Sin foto</span>";
    }
    if ($prev) {
      pintarFoto();
      f.elements.foto_drive.addEventListener("input", () => { fotoNueva = null; quitarFoto = true; pintarFoto(); });
      const usarFoto = async (file) => {
        try { fotoNueva = await achicarFoto(file, 1600); f.elements.foto_drive.value = ""; pintarFoto(); return true; }
        catch (ex) { toast(errMsg(ex), true); }
      };
      m.el.querySelector("#fw-file").addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        await usarFoto(file);
        e.target.value = "";
      });
      pegarFoto(m, async (file) => { if (await usarFoto(file)) toast("Foto pegada: guarda para subirla"); });
    }

    m.el.addEventListener("click", async (e) => {
      if (!e.target.closest("[data-acc=borrar]")) return;
      if (!(await confirmar("Eliminar", "Se borrará «" + hoja.titulo(previa, i, filas) + "» de la página. Si solo quieres ocultarlo por un tiempo, usa el interruptor.") )) return;
      try {
        const nuevas = filas.slice(); nuevas.splice(i, 1);
        await guardar(nuevas, "Eliminado");
        if (/supabase\.co\//.test(previa.foto_drive || "") && api.borrarFoto) api.borrarFoto(previa.foto_drive).catch(() => {});
        m.cerrar();
      } catch (ex) { toast(errMsg(ex), true); }
    });

    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = Object.assign({}, r);
      campos.forEach((c) => {
        if (c.t === "info" || c.t === "previa") return;
        if (c.t === "formato" || c.t === "tono") { fila[c.k] = f.elements[c.k].value; return; }
        if (c.t === "cats") { fila[c.k] = [...f.querySelectorAll('[data-cats="' + c.k + '"] input:checked')].map((x) => x.value).join(","); return; }
        const el = f.elements[c.k];
        const oculto = el && el.closest("[hidden]");
        if (c.t === "color") fila[c.k] = oculto || f.querySelector("[data-color-auto]").checked ? "" : el.value;
        else if (c.t === "foto") fila[c.k] = el.value.trim() || (quitarFoto ? "" : r[c.k] || "");
        else fila[c.k] = oculto || !el ? "" : el.value.trim();
      });
      fila[sw.k] = f.elements.__sw.checked ? "si" : "no";
      const falta = campos.find((c) => c.req && !fila[c.k]);
      if (falta) { err.textContent = "Completa «" + falta.l.replace(" *", "") + "»."; err.hidden = false; return; }
      const pega = hoja.revisar ? hoja.revisar(fila) : "";
      if (pega) { err.textContent = pega; err.hidden = false; return; }
      if (esFoto && !fotoNueva && !fila.foto_drive) { err.textContent = "Sube o pega una foto, o usa un enlace de Drive."; err.hidden = false; return; }
      if (fila.desde && fila.hasta && fila.hasta < fila.desde) { err.textContent = "La fecha «hasta» es anterior a «desde»."; err.hidden = false; return; }
      if (campos.some((c) => c.t === "pct") && !(num(fila.porcentaje) >= 1 && num(fila.porcentaje) <= 90)) { err.textContent = "El descuento debe ser entre 1% y 90%."; err.hidden = false; return; }
      // Decoraciones: una a la vez.
      const tDecor = hoja.fijo && hoja.fijo(fila) ? fila.tipo : "";
      if (tDecor && fila[sw.k] === "si") filas = filas.map((x, j) => (j !== i && hoja.fijo(x) && esSi(x[sw.k]) ? Object.assign({}, x, { [sw.k]: "no" }) : x));
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          if (fotoNueva) fila.foto_drive = await api.subirFoto(fotoNueva, (hoja === HOJAS.galeria ? "tortas-" : "galeria-") + Date.now().toString(36) + ".jpg");
          const limpia = limpiarFila(hoja, fila);
          const nuevas = filas.slice();
          if (previa) nuevas[i] = limpia;
          else {
            // Se agrega al final de su grupo, para que quede junto a los de su tipo.
            const g = hoja.grupo ? hoja.grupo.de(limpia) : "";
            let ultimo = -1;
            nuevas.forEach((x, j) => { if (hoja.grupo && hoja.grupo.de(x) === g) ultimo = j; });
            if (ultimo === -1) nuevas.push(limpia); else nuevas.splice(ultimo + 1, 0, limpia);
          }
          await guardar(nuevas, previa ? "Cambios guardados" : "Agregado");
          if (previa && previa.foto_drive !== limpia.foto_drive && /supabase\.co\//.test(previa.foto_drive || "") && api.borrarFoto) api.borrarFoto(previa.foto_drive).catch(() => {});
        });
        m.cerrar();
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    });
  }

  /* ------------------------------------------------------------------
     QUIZ «¿No sabes qué pedir?»: el botón flotante de guscake.cl.
     Resultados posibles (perfiles), preguntas con sus respuestas y los
     textos de la portada. Se guarda en contenido «quiz»; quiz.js lo lee.
     ------------------------------------------------------------------ */
  const QUIZ_INICIAL = [
    {"tipo":"config","titulo":"¿No sabes qué pedir?","lead":"","boton":"Descubrirlo ✨"},
    {"tipo":"perfil","clave":"clasico","nombre":"Clásico de corazón","emoji":"🍯","texto":"Sabes que lo tradicional nunca falla. Eres cálido, leal y con alma de once en familia: el manjar corre por tus venas.","productos":"alfajor de amor, manjar nuez, hoja manjar, tres leches, alfajor tradicional, alfajor maicena, barquillos","activo":"si"},
    {"tipo":"perfil","clave":"choco","nombre":"Chocolatero sin remedio","emoji":"🍫","texto":"Intenso, apasionado y sin medias tintas. Cuando algo te gusta, te gusta de verdad (y si lleva chocolate, mejor).","productos":"choco ganache, choco brownie, cookies and cream, alfajor tradicional, muffins","activo":"si"},
    {"tipo":"perfil","clave":"frutal","nombre":"Fresco y frutal","emoji":"🍋","texto":"Luminoso y lleno de energía. Te encanta el equilibrio entre lo dulce y un toque ácido que despierta los sentidos.","productos":"pie de limon, frambuesa, maracuya, kuchen, macarons, muffins","activo":"si"},
    {"tipo":"perfil","clave":"elegante","nombre":"Elegante y detallista","emoji":"✨","texto":"Te fijas en cada detalle y disfrutas lo bonito. Para ti, un dulce también se come con los ojos.","productos":"red velvet, frambuesa, hoja manjar, macarons","activo":"si"},
    {"tipo":"perfil","clave":"compartir","nombre":"Alma de la fiesta","emoji":"🎉","texto":"Donde llegas hay celebración. Lo tuyo es compartir, probar un poquito de todo y que nadie se quede sin su parte.","productos":"tres leches, cookies and cream, choco ganache, box empolvados, gusbox, pastelitos premium, mix de tartas","activo":"si"},
    {"tipo":"perfil","clave":"sureno","nombre":"Corazón sureño","emoji":"🌧️","texto":"Lluvia en la ventana, chimenea y algo rico al horno. Te gustan los sabores honestos que abrazan.","productos":"kuchen, tres leches, carrot cake, box empolvados, alfajor hojarasca","activo":"si"},
    {"tipo":"perfil","clave":"navidad","nombre":"Espíritu navideño","emoji":"🎄","texto":"Para ti diciembre es el mejor mes del año. Luces, regalos y el aroma de las especias te hacen feliz.","productos":"carrot cake, red velvet, kuchen, pan de pascua grande, galletas jengibre, box navideno","activo":"si"},
    {"tipo":"pregunta","pregunta":"¿Cuál es tu plan ideal para un sábado?","respuestas":"[{\"emoji\":\"🛋️\",\"texto\":\"Maratón de series con manta\",\"suma\":[\"choco\"]},{\"emoji\":\"🧺\",\"texto\":\"Picnic al aire libre\",\"suma\":[\"frutal\"]},{\"emoji\":\"🥳\",\"texto\":\"Junta con amigos hasta tarde\",\"suma\":[\"compartir\"]},{\"emoji\":\"☕\",\"texto\":\"Once con la familia\",\"suma\":[\"clasico\",\"sureno\"]}]","activo":"si"},
    {"tipo":"pregunta","pregunta":"Elige la palabra que mejor te define","respuestas":"[{\"emoji\":\"🔥\",\"texto\":\"Intenso\",\"suma\":[\"choco\"]},{\"emoji\":\"🌿\",\"texto\":\"Fresco\",\"suma\":[\"frutal\"]},{\"emoji\":\"💎\",\"texto\":\"Detallista\",\"suma\":[\"elegante\"]},{\"emoji\":\"🤎\",\"texto\":\"Auténtico\",\"suma\":[\"clasico\"]}]","activo":"si"},
    {"tipo":"pregunta","pregunta":"¿Qué no puede faltar en tu mesa?","respuestas":"[{\"emoji\":\"🍯\",\"texto\":\"Manjar, siempre manjar\",\"suma\":[\"clasico\"]},{\"emoji\":\"🍓\",\"texto\":\"Algo con un toque ácido\",\"suma\":[\"frutal\"]},{\"emoji\":\"🍰\",\"texto\":\"Variedad: un poquito de todo\",\"suma\":[\"compartir\"]},{\"emoji\":\"📸\",\"texto\":\"Algo lindo para la foto\",\"suma\":[\"elegante\"]},{\"emoji\":\"🎄\",\"texto\":\"Pan de pascua y galletas de jengibre\",\"suma\":[\"navidad\",\"navidad\"],\"soloSi\":\"navidad\"}]","activo":"si"},
    {"tipo":"pregunta","pregunta":"Si fueras un lugar de Chile, serías…","respuestas":"[{\"emoji\":\"🌲\",\"texto\":\"El sur, con lluvia y chimenea\",\"suma\":[\"sureno\"]},{\"emoji\":\"🏜️\",\"texto\":\"El desierto: intenso y sorprendente\",\"suma\":[\"choco\"]},{\"emoji\":\"🏖️\",\"texto\":\"La playa en pleno verano\",\"suma\":[\"frutal\"]},{\"emoji\":\"🎨\",\"texto\":\"Valparaíso: colorido y lleno de vida\",\"suma\":[\"elegante\",\"compartir\"]}]","activo":"si"},
  ];
  const QZ_MAX_RESP = 6;
  // Igual que en quiz.js: palabras con que un producto que nadie eligió se asigna solo a un resultado.
  const QUIZ_PALABRAS = {
    clasico: ["manjar", "hojarasca", "alfajor", "tres leches", "lucuma", "vainilla", "merengue", "milhoja", "barquillo", "maicena"],
    choco: ["choco", "brownie", "cacao", "oreo", "cookies", "nutella", "bitter", "trufa", "ganache"],
    frutal: ["limon", "frambuesa", "maracuya", "frutilla", "mango", "naranja", "fruta", "berries", "arandano", "pina", "durazno", "frutos rojos"],
    elegante: ["red velvet", "macaron", "pistacho", "mousse", "frutos del bosque"],
    compartir: ["box", "mix", "surtido", "pack", "bandeja", "cupcake", "empolvado", "pastelito", "mini"],
    sureno: ["kuchen", "nuez", "manzana", "canela", "zanahoria", "carrot", "murta", "calafate", "miel"],
    navidad: ["pascua", "jengibre", "navid", "pascuero", "reno"],
  };
  const QZ_GRANDES_INI = ["tortas", "tartas"];
  const qzNorm = (s) => sinTilde(s).replace(/\s+/g, " ");
  const qzActivo = (v) => (/^no$/i.test(String(v || "")) ? "no" : "si");
  function quizDesdeFilas(filas) {
    const src = filas && filas.length ? filas : QUIZ_INICIAL;
    const cfg = src.find((f) => f.tipo === "config") || {};
    const perfiles = src.filter((f) => f.tipo === "perfil" && f.clave).map((f) => ({
      clave: String(f.clave), nombre: String(f.nombre || ""), emoji: String(f.emoji || ""), texto: String(f.texto || ""),
      productos: String(f.productos || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean), activo: qzActivo(f.activo),
      palabras: String(f.palabras || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
    }));
    const preguntas = src.filter((f) => f.tipo === "pregunta").map((f) => {
      let resp = [];
      try { resp = JSON.parse(f.respuestas || "[]"); } catch (e) { resp = []; }
      return {
        pregunta: String(f.pregunta || ""), activo: qzActivo(f.activo),
        respuestas: (Array.isArray(resp) ? resp : []).map((r) => ({ emoji: String(r.emoji || ""), texto: String(r.texto || ""), suma: Array.isArray(r.suma) ? r.suma.map(String) : [], soloSi: r.soloSi ? String(r.soloSi) : "" })),
      };
    });
    const grandes = String(cfg.grandes || "").split(",").map((x) => x.trim()).filter(Boolean);
    return { config: { titulo: String(cfg.titulo || ""), lead: String(cfg.lead || ""), boton: String(cfg.boton || ""), grandes: grandes.length ? grandes : QZ_GRANDES_INI.slice() }, perfiles, preguntas };
  }
  function quizAFilas(q) {
    return [{ tipo: "config", titulo: q.config.titulo, lead: q.config.lead, boton: q.config.boton, grandes: (q.config.grandes || QZ_GRANDES_INI).join(",") }]
      .concat(q.perfiles.map((p) => { const o = { tipo: "perfil", clave: p.clave, nombre: p.nombre, emoji: p.emoji, texto: p.texto, productos: p.productos.join(", "), activo: p.activo }; if (p.palabras && p.palabras.length) o.palabras = p.palabras.join(", "); return o; }))
      .concat(q.preguntas.map((x) => ({
        tipo: "pregunta", pregunta: x.pregunta, activo: x.activo,
        respuestas: JSON.stringify(x.respuestas.map((r) => { const o = { emoji: r.emoji, texto: r.texto, suma: r.suma }; if (r.soloSi) o.soloSi = r.soloSi; return o; })),
      })));
  }
  // Lo que impide que la página use el quiz del panel (usa entonces el original).
  function quizProblemas(q) {
    const claves = q.perfiles.filter((p) => p.activo !== "no" && p.nombre).map((p) => p.clave);
    const validas = q.preguntas.filter((x) => x.activo !== "no" && x.pregunta &&
      x.respuestas.filter((r) => r.texto && r.suma.some((k) => claves.indexOf(k) !== -1)).length >= 2);
    const out = [];
    if (claves.length < 2) out.push("Se necesitan al menos 2 resultados encendidos.");
    if (!validas.length) out.push("Se necesita al menos 1 pregunta encendida con 2 respuestas que sumen a resultados encendidos.");
    return out;
  }

  async function vistaQuiz(main, vigente) {
    const [leidas, prods, , , ocultasQz] = await Promise.all([
      api.leerContenido("quiz"),
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      leerSecciones(),
      api.listar("categorias", { orden: ["orden", "creado"] }).then(cargarCategorias).catch(() => null),
      api.listar("categorias_ocultas").catch(() => []),
    ]);
    if (!vigente()) return;
    let existe = Array.isArray(leidas) && leidas.length > 0;
    let q = quizDesdeFilas(existe ? leidas : null);
    marcarSubtabs();
    // A la venta = lo que se ve en la vitrina: publicado, no agotado y en una categoría encendida.
    const catOff = new Set((ocultasQz || []).map((c) => c.categoria));
    const aVenta = (prods || []).filter((p) => p.visible !== false && !p.agotado && !/^agotado$/i.test(p.etiqueta || "") && p.nombre && CATEGORIAS_VITRINA[p.categoria] && !catOff.has(p.categoria) && (p.opciones || []).some((o) => num(o.price) > 0));
    const coincidencias = (frag) => { const f = qzNorm(frag); return f ? aVenta.filter((p) => qzNorm(p.nombre).indexOf(f) !== -1) : []; };
    const elegidosDe = (p) => { const out = []; p.productos.forEach((fr) => coincidencias(fr).forEach((x) => { if (out.indexOf(x) === -1) out.push(x); })); return out; };
    const palabrasDe = (p) => (p.palabras && p.palabras.length ? p.palabras : QUIZ_PALABRAS[p.clave] || []).map(qzNorm).filter(Boolean);
    // Lo mismo que hace quiz.js: primero los elegidos y luego los que nadie eligió y calzan con sus palabras.
    function reparto() {
      const activos = q.perfiles.filter((p) => p.activo !== "no");
      const reclamados = new Set();
      activos.forEach((p) => elegidosDe(p).forEach((x) => reclamados.add(x)));
      const auto = new Map();
      activos.forEach((p) => {
        const pals = palabrasDe(p);
        auto.set(p.clave, pals.length ? aVenta.filter((x) => !reclamados.has(x) && pals.some((w) => (qzNorm(x.nombre) + " " + qzNorm(x.categoria) + " " + qzNorm(x.descripcion || "")).indexOf(w) !== -1)) : []);
      });
      const conAuto = new Set();
      auto.forEach((l) => l.forEach((x) => conAuto.add(x)));
      return { reclamados, auto, conAuto, sinResultado: aVenta.filter((x) => !reclamados.has(x) && !conAuto.has(x)) };
    }
    const productosDe = (p) => { const r = reparto(); return elegidosDe(p).concat((r.auto.get(p.clave) || []).filter((x) => elegidosDe(p).indexOf(x) === -1)); };
    const copia = () => JSON.parse(JSON.stringify(q));

    async function guardar(nuevo, msg) {
      await api.guardarContenido("quiz", quizAFilas(nuevo));
      q = nuevo; existe = true;
      if (msg) toast(msg);
      pintar();
    }

    function pintar() {
      const probs = quizProblemas(q);
      const usados = {};
      q.preguntas.forEach((x) => { if (x.activo !== "no") x.respuestas.forEach((r) => r.suma.forEach((k) => { usados[k] = (usados[k] || 0) + 1; })); });
      const nPreg = q.preguntas.filter((x) => x.activo !== "no").length;
      const preguntasHtml = q.preguntas.map((x, i) => {
        const on = x.activo !== "no";
        return '<li class="tl-item tl-prod' + (on ? "" : " is-oculto") + '" data-q="' + i + '">' +
          '<span class="tl-orden"><button type="button" data-acc="subir" aria-label="Subir"' + (i === 0 ? " disabled" : "") + ">" + IC.arriba + "</button>" +
          '<button type="button" data-acc="bajar" aria-label="Bajar"' + (i === q.preguntas.length - 1 ? " disabled" : "") + ">" + IC.abajo + "</button></span>" +
          '<button type="button" class="tl-prod-abrir" data-acc="pregunta" aria-label="Editar pregunta">' +
          '<span class="tl-prod-ico tl-qz-num" aria-hidden="true">' + (i + 1) + "</span>" +
          '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(x.pregunta || "(sin pregunta)") + "</span>" +
          '<span class="tl-item-linea"><span class="tl-item-sub">' + esc(corto(x.respuestas.map((r) => (r.emoji ? r.emoji + " " : "") + r.texto).join(" · "), 110) || "Sin respuestas") + "</span></span></span></button>" +
          '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-sw="pregunta"' + (on ? " checked" : "") + "><span>" + (on ? "Encendida" : "Apagada") + "</span></label></li>";
      }).join("");
      const perfilesHtml = q.perfiles.map((p, i) => {
        const on = p.activo !== "no";
        const lista = productosDe(p);
        const nAuto = lista.length - elegidosDe(p).length;
        const etq = !on ? null : !usados[p.clave] ? ["Ninguna respuesta lo suma", "agotado"] : !lista.length ? ["Sin productos a la venta", "agotado"] : null;
        const sub = lista.length
          ? lista.length + (lista.length === 1 ? " producto a la venta" : " productos a la venta") + (nAuto > 0 ? " (" + nAuto + " automático" + (nAuto === 1 ? "" : "s") + ")" : "") + ": " + lista.slice(0, 3).map((x) => x.nombre).join(", ") + (lista.length > 3 ? "…" : "")
          : "Ningún producto a la venta coincide";
        return '<li class="tl-item tl-prod' + (on ? "" : " is-oculto") + '" data-p="' + i + '">' +
          '<button type="button" class="tl-prod-abrir" data-acc="perfil" aria-label="Editar resultado">' +
          '<span class="tl-prod-ico" aria-hidden="true">' + esc(p.emoji || "🍰") + "</span>" +
          '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.nombre || "(sin nombre)") + "</span>" +
          '<span class="tl-item-linea"><span class="tl-item-sub">' + esc(corto(sub, 110)) + "</span>" +
          (etq ? '<span class="tl-etq tl-etq--' + etq[1] + '">' + esc(etq[0]) + "</span>" : "") + "</span></span></button>" +
          '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-sw="perfil"' + (on ? " checked" : "") + "><span>" + (on ? "Encendido" : "Apagado") + "</span></label></li>";
      }).join("");
      const c = q.config;
      const rp = reparto();
      const nElegidos = aVenta.filter((x) => rp.reclamados.has(x)).length;
      const nAutoT = aVenta.filter((x) => !rp.reclamados.has(x) && rp.conAuto.has(x)).length;
      const coberturaHtml = '<div class="tl-card tl-qz-cob">' +
        '<h3 class="tl-grupo">Productos de la vitrina en el quiz</h3>' +
        '<div class="tl-qz-cob-barra" role="img" aria-label="' + nElegidos + " elegidos, " + nAutoT + " automáticos y " + rp.sinResultado.length + ' sin resultado">' +
        (aVenta.length ? '<i class="is-eleg" style="flex:' + nElegidos + '"></i><i class="is-auto" style="flex:' + nAutoT + '"></i><i class="is-sin" style="flex:' + rp.sinResultado.length + '"></i>' : "") + "</div>" +
        '<ul class="tl-qz-cob-ley"><li><i class="is-eleg"></i><b>' + nElegidos + "</b> elegidos en un resultado</li>" +
        '<li><i class="is-auto"></i><b>' + nAutoT + "</b> asignados solos por su nombre o descripción</li>" +
        '<li><i class="is-sin"></i><b>' + rp.sinResultado.length + "</b> sin resultado</li></ul>" +
        (rp.sinResultado.length
          ? '<p class="tl-qz-cob-txt">Estos productos a la venta no salen en ningún resultado (solo aparecerían para completar). Tócalos para sumarlos a uno:</p><div class="tl-qz-cob-chips">' +
            rp.sinResultado.map((x) => '<button type="button" class="tl-chip" data-acc="asignar" data-prod="' + x.id + '">' + IC.mas + esc(x.nombre) + "</button>").join("") + "</div>"
          : '<p class="tl-qz-cob-txt">✅ Todos los productos a la venta (' + aVenta.length + ") pueden salir en el quiz. Los productos nuevos se asignan solos según su nombre; si quieres decidirlo tú, agrégalos en el resultado que corresponda.</p>") +
        "</div>";
      main.innerHTML =
        '<div class="tl-head"><div><h1>Quiz «¿No sabes qué pedir?»</h1><p>El botón flotante de guscake.cl: unas preguntas rápidas y, según lo que responda cada persona, un resultado con 3 productos de la vitrina (2 grandes y 1 dulce más pequeño). Usa solo productos a la venta: si uno se agota o se oculta, deja de salir.</p></div>' +
        '<div class="tl-head-btns"><a class="tl-btn tl-btn--sec" href="../#quiz" target="_blank" rel="noopener">Probar en la página</a></div></div>' +
        htmlSeccionWeb("quiz") +
        (!existe ? '<p class="tl-aviso-info">Este es el quiz que hoy muestra la página. Al guardar el primer cambio queda en este panel.</p>' : "") +
        (probs.length ? '<div class="tl-aviso-error">' + esc(probs.join(" ")) + " Mientras falte, la página usa el quiz original.</div>" : "") +
        coberturaHtml +
        '<form class="tl-card tl-qz-textos" data-form="textos">' +
        '<h3 class="tl-grupo">Textos y productos del resultado</h3>' +
        '<div class="tl-form"><div class="tl-fila">' +
        '<label class="tl-campo"><span>Título</span><input name="titulo" maxlength="40" value="' + esc(c.titulo) + '" placeholder="¿No sabes qué pedir?"><small>Se lee en el botón flotante y arriba del quiz.</small></label>' +
        '<label class="tl-campo"><span>Botón para empezar</span><input name="boton" maxlength="30" value="' + esc(c.boton) + '" placeholder="Descubrirlo ✨"></label></div>' +
        '<label class="tl-campo"><span>Texto de bienvenida</span><input name="lead" maxlength="160" value="' + esc(c.lead) + '" placeholder="Responde ' + nPreg + ' preguntas rápidas y descubre el dulce que va con tu personalidad."><small>Vacío = el texto de ejemplo, con el número de preguntas al día.</small></label>' +
        '<div class="tl-campo"><span>Productos «grandes» del resultado</span><div class="tl-chips tl-chips--cats">' +
        Object.keys(CATEGORIAS_VITRINA).map((k) => '<label class="tl-chip tl-chip-check"><input type="checkbox" name="grandes" value="' + esc(k) + '"' + ((c.grandes || QZ_GRANDES_INI).indexOf(k) !== -1 ? " checked" : "") + "><span>" + esc(CATEGORIAS_VITRINA[k]) + "</span></label>").join("") +
        "</div><small>El resultado muestra 2 productos de estas categorías y 1 más pequeño de las demás.</small></div>" +
        '<div class="tl-qz-textos-pie"><button type="submit" class="tl-btn tl-btn--pri tl-btn--sm">Guardar</button></div></div></form>' +
        '<div class="tl-grupo-fila"><h3 class="tl-grupo">Preguntas <span>(' + q.preguntas.length + ")</span></h3>" +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="nueva-pregunta">' + IC.mas + "Agregar pregunta</button></div>" +
        (q.preguntas.length ? '<ul class="tl-lista">' + preguntasHtml + "</ul>" : '<p class="tl-grupo-vacio">Sin preguntas.</p>') +
        '<div class="tl-grupo-fila"><h3 class="tl-grupo">Resultados posibles <span>(' + q.perfiles.length + ")</span></h3>" +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="nuevo-perfil">' + IC.mas + "Agregar resultado</button></div>" +
        (q.perfiles.length ? '<ul class="tl-lista">' + perfilesHtml + "</ul>" : '<p class="tl-grupo-vacio">Sin resultados.</p>') +
        '<p class="tl-ayuda-hoja" style="margin-top:22px">Cada respuesta suma un punto a los resultados que tenga marcados y gana el que junte más. Los cambios se ven en guscake.cl al recargar la página. ' +
        '<button type="button" class="tl-enlace" data-acc="restaurar">Restaurar el quiz original</button></p>';
    }
    pintar();

    /* ---- Ventana: resultado (perfil) ---- */
    function formPerfil(i) {
      const previa = i != null ? q.perfiles[i] : null;
      const p = previa || { clave: "", nombre: "", emoji: "", texto: "", productos: [], activo: "si" };
      const frags = p.productos.slice();
      const m = abrirModal({
        titulo: previa ? "Editar resultado" : "Nuevo resultado",
        html: '<form class="tl-form" novalidate>' +
          '<div class="tl-fila tl-qz-fila-emoji"><label class="tl-campo"><span>Emoji</span><input name="emoji" maxlength="8" value="' + esc(p.emoji) + '" placeholder="🍰"></label>' +
          '<label class="tl-campo"><span>Nombre del resultado *</span><input name="nombre" maxlength="50" value="' + esc(p.nombre) + '" placeholder="Ej.: Chocolatero sin remedio"></label></div>' +
          '<label class="tl-campo"><span>Descripción</span><textarea name="texto" maxlength="300" placeholder="Lo que se lee al obtener este resultado.">' + esc(p.texto) + "</textarea></label>" +
          '<div class="tl-campo"><span>Productos que recomienda</span><div class="tl-qz-frags" id="qz-frags"></div>' +
          '<select id="qz-elegir" class="tl-qz-elegir" aria-label="Agregar un producto de la vitrina"><option value="">＋ Elegir un producto de la vitrina…</option>' +
          Object.keys(CATEGORIAS_VITRINA).filter((k) => aVenta.some((x) => x.categoria === k)).map((k) => '<optgroup label="' + esc(CATEGORIAS_VITRINA[k]) + '">' +
            aVenta.filter((x) => x.categoria === k).map((x) => '<option value="' + esc(x.nombre) + '">' + esc(x.nombre) + "</option>").join("") + "</optgroup>").join("") + "</select>" +
          '<div class="tl-qz-agregar"><input id="qz-frag" maxlength="60" placeholder="O escribe parte del nombre, ej.: tres leches" autocomplete="off">' +
          '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="frag">' + IC.mas + "Agregar</button></div>" +
          "<small>En orden de preferencia. Basta una parte del nombre: «manjar nuez» encuentra todos los productos con ese nombre. Se muestran 2 productos grandes y 1 dulce más pequeño; si faltan, se completa con otros de la vitrina.</small></div>" +
          '<label class="tl-campo"><span>Palabras para productos nuevos</span><input name="palabras" maxlength="200" value="' + esc((p.palabras && p.palabras.length ? p.palabras : QUIZ_PALABRAS[p.clave] || []).join(", ")) + '" placeholder="Ej.: chocolate, brownie, cacao">' +
          "<small>Un producto que no está en la lista de ningún resultado se suma solo a este si su nombre o descripción tiene alguna de estas palabras.</small></label>" +
          '<label class="tl-opcion"><input type="checkbox" name="__sw"' + (p.activo !== "no" ? " checked" : "") + "><span><strong>Encendido</strong><small>Apágalo para que nadie obtenga este resultado por un tiempo.</small></span></label>" +
          '<div class="tl-error" hidden></div>' +
          '<div class="tl-modal-acciones">' + (previa ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
          '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
      });
      const $fr = m.el.querySelector("#qz-frags"), $in = m.el.querySelector("#qz-frag");
      function pintarFrags() {
        $fr.innerHTML = frags.length ? frags.map((fr, k) => {
          const hay = coincidencias(fr);
          return '<span class="tl-qz-frag' + (hay.length ? "" : " is-vacio") + '" title="' + esc(hay.length ? hay.map((x) => x.nombre).join(", ") : "Ningún producto a la venta tiene ese nombre") + '">' +
            "<b>" + esc(fr) + "</b><small>" + (hay.length ? hay.length + (hay.length === 1 ? " producto" : " productos") : "sin coincidencias") + "</small>" +
            '<button type="button" data-quitar="' + k + '" aria-label="Quitar ' + esc(fr) + '">×</button></span>';
        }).join("") : '<span class="tl-qz-sin">Todavía no hay productos: agrega al menos uno.</span>';
      }
      pintarFrags();
      const agregar = () => {
        const v = $in.value.trim().slice(0, 60);
        if (!v) return;
        if (!frags.some((x) => qzNorm(x) === qzNorm(v))) frags.push(v);
        $in.value = ""; pintarFrags(); $in.focus();
      };
      $in.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } });
      m.el.querySelector("#qz-elegir").addEventListener("change", (e) => {
        const v = e.target.value;
        if (v && !frags.some((x) => qzNorm(x) === qzNorm(v))) frags.push(v);
        e.target.value = ""; pintarFrags();
      });
      m.el.addEventListener("click", async (e) => {
        if (e.target.closest("[data-acc=frag]")) return agregar();
        const qt = e.target.closest("[data-quitar]");
        if (qt) { frags.splice(+qt.dataset.quitar, 1); return pintarFrags(); }
        if (!e.target.closest("[data-acc=borrar]")) return;
        if (!(await confirmar("Eliminar resultado", "Se borrará «" + (previa.nombre || "este resultado") + "» y se quitará de las respuestas que lo sumaban."))) return;
        const n = copia();
        n.perfiles.splice(i, 1);
        n.preguntas.forEach((x) => x.respuestas.forEach((r) => { r.suma = r.suma.filter((k) => k !== previa.clave); }));
        try { await guardar(n, "Resultado eliminado"); m.cerrar(); } catch (ex) { toast(errMsg(ex), true); }
      });
      const f = m.el.querySelector("form");
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = f.querySelector(".tl-error");
        err.hidden = true;
        if ($in.value.trim()) agregar();
        const nombre = f.elements.nombre.value.trim();
        if (!nombre) { err.textContent = "Escribe el nombre del resultado."; err.hidden = false; return; }
        const n = copia();
        const fila = { clave: p.clave, nombre, emoji: f.elements.emoji.value.trim() || "🍰", texto: f.elements.texto.value.trim(), productos: frags.slice(), activo: f.elements.__sw.checked ? "si" : "no" };
        const pals = f.elements.palabras.value.split(",").map((x) => x.trim()).filter(Boolean);
        const palsIni = QUIZ_PALABRAS[p.clave] || [];
        // Solo se guardan si cambian respecto de las de siempre.
        fila.palabras = pals.join(",") === palsIni.join(",") ? [] : pals;
        if (!fila.clave) {
          const base = sinTilde(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "resultado";
          let k = base, c = 2;
          while (n.perfiles.some((x) => x.clave === k)) k = base + "-" + c++;
          fila.clave = k;
        }
        if (previa) n.perfiles[i] = fila; else n.perfiles.push(fila);
        try {
          await conBoton(f.querySelector("[type=submit]"), () => guardar(n, previa ? "Resultado guardado" : "Resultado agregado: márcalo en las respuestas que deben sumarle"));
          m.cerrar();
        } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
      });
    }

    /* ---- Ventana: pregunta con sus respuestas ---- */
    function formPregunta(i) {
      const previa = i != null ? q.preguntas[i] : null;
      const vacia = () => ({ emoji: "", texto: "", suma: [], soloSi: "" });
      const resp = previa ? JSON.parse(JSON.stringify(previa.respuestas)) : [vacia(), vacia(), vacia(), vacia()];
      while (resp.length < 2) resp.push(vacia());
      const cats = Object.keys(CATEGORIAS_VITRINA);
      const m = abrirModal({
        titulo: previa ? "Editar pregunta " + (i + 1) : "Nueva pregunta",
        ancha: true,
        html: '<form class="tl-form" novalidate>' +
          '<label class="tl-campo"><span>Pregunta *</span><input name="pregunta" maxlength="90" value="' + esc(previa ? previa.pregunta : "") + '" placeholder="Ej.: ¿Cuál es tu plan ideal para un sábado?"></label>' +
          '<div class="tl-campo"><span>Respuestas</span><small style="margin:0 0 8px">De 2 a ' + QZ_MAX_RESP + '. Marca a qué resultados suma cada una (puede ser más de uno).</small><div id="qz-resp" class="tl-qz-resps"></div>' +
          '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="resp" style="margin-top:10px">' + IC.mas + "Agregar respuesta</button></div>" +
          '<label class="tl-opcion"><input type="checkbox" name="__sw"' + (!previa || previa.activo !== "no" ? " checked" : "") + "><span><strong>Encendida</strong><small>Apágala para saltarla sin borrarla.</small></span></label>" +
          '<div class="tl-error" hidden></div>' +
          '<div class="tl-modal-acciones">' + (previa ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
          '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
      });
      const $r = m.el.querySelector("#qz-resp");
      // Del formulario a la lista (una respuesta que valía doble lo sigue valiendo).
      function leer() {
        $r.querySelectorAll("[data-r]").forEach((el) => {
          const r = resp[+el.dataset.r];
          r.emoji = el.querySelector("[name=emoji]").value.trim();
          r.texto = el.querySelector("[name=texto]").value.trim();
          const marcados = [].slice.call(el.querySelectorAll("[data-suma]:checked")).map((x) => x.value);
          const antes = r.suma;
          r.suma = [];
          marcados.forEach((k) => { const n = Math.max(1, antes.filter((x) => x === k).length); for (let j = 0; j < n; j++) r.suma.push(k); });
          r.soloSi = el.querySelector("[name=soloSi]").value;
        });
      }
      function pintarResp() {
        $r.innerHTML = resp.map((r, k) =>
          '<div class="tl-qz-resp" data-r="' + k + '">' +
          '<div class="tl-qz-resp-top"><input name="emoji" class="tl-qz-emoji" maxlength="8" value="' + esc(r.emoji) + '" placeholder="🙂" aria-label="Emoji de la respuesta ' + (k + 1) + '">' +
          '<input name="texto" maxlength="70" value="' + esc(r.texto) + '" placeholder="Respuesta ' + (k + 1) + '" aria-label="Texto de la respuesta ' + (k + 1) + '">' +
          '<button type="button" class="tl-icono-btn" data-quitar="' + k + '" aria-label="Quitar la respuesta ' + (k + 1) + '"' + (resp.length <= 2 ? " disabled" : "") + ">" + IC.basura + "</button></div>" +
          '<div class="tl-chips tl-chips--cats tl-qz-suma">' + q.perfiles.map((p) =>
            '<label class="tl-chip tl-chip-check' + (p.activo === "no" ? " is-off" : "") + '"><input type="checkbox" data-suma value="' + esc(p.clave) + '"' + (r.suma.indexOf(p.clave) !== -1 ? " checked" : "") + "><span>" + esc((p.emoji ? p.emoji + " " : "") + p.nombre) + "</span></label>").join("") + "</div>" +
          '<select name="soloSi" class="tl-qz-solo" aria-label="Cuándo se muestra la respuesta ' + (k + 1) + '"><option value="">Se muestra siempre</option>' +
          cats.map((cat) => '<option value="' + esc(cat) + '"' + (r.soloSi === cat ? " selected" : "") + ">Solo si hay productos de " + esc(CATEGORIAS_VITRINA[cat]) + "</option>").join("") +
          (r.soloSi && cats.indexOf(r.soloSi) === -1 ? '<option value="' + esc(r.soloSi) + '" selected>Solo si hay productos de ' + esc(r.soloSi) + "</option>" : "") +
          "</select></div>").join("");
        m.el.querySelector("[data-acc=resp]").disabled = resp.length >= QZ_MAX_RESP;
      }
      pintarResp();
      m.el.addEventListener("click", async (e) => {
        if (e.target.closest("[data-acc=resp]")) {
          leer(); resp.push(vacia()); pintarResp();
          const ult = $r.querySelector("[data-r]:last-child [name=texto]");
          if (ult) ult.focus();
          return;
        }
        const qt = e.target.closest("[data-quitar]");
        if (qt) { leer(); resp.splice(+qt.dataset.quitar, 1); return pintarResp(); }
        if (!e.target.closest("[data-acc=borrar]")) return;
        if (!(await confirmar("Eliminar pregunta", "Se borrará «" + (previa.pregunta || "esta pregunta") + "» del quiz. Si solo quieres saltarla por un tiempo, usa el interruptor."))) return;
        const n = copia();
        n.preguntas.splice(i, 1);
        try { await guardar(n, "Pregunta eliminada"); m.cerrar(); } catch (ex) { toast(errMsg(ex), true); }
      });
      const f = m.el.querySelector("form");
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = f.querySelector(".tl-error");
        err.hidden = true;
        leer();
        const pregunta = f.elements.pregunta.value.trim();
        const listas = resp.filter((r) => r.texto);
        const fallar = (t) => { err.textContent = t; err.hidden = false; };
        if (!pregunta) return fallar("Escribe la pregunta.");
        if (listas.length < 2) return fallar("Escribe al menos 2 respuestas.");
        const sinPerfil = listas.find((r) => !r.suma.length);
        if (sinPerfil) return fallar("Marca al menos un resultado en «" + sinPerfil.texto + "».");
        const n = copia();
        const fila = { pregunta, respuestas: listas, activo: f.elements.__sw.checked ? "si" : "no" };
        if (previa) n.preguntas[i] = fila; else n.preguntas.push(fila);
        try {
          await conBoton(f.querySelector("[type=submit]"), () => guardar(n, previa ? "Pregunta guardada" : "Pregunta agregada"));
          m.cerrar();
        } catch (ex) { fallar(errMsg(ex)); }
      });
    }

    main.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      const liP = b.closest("[data-p]"), liQ = b.closest("[data-q]");
      try {
        if (a === "perfil") formPerfil(+liP.dataset.p);
        if (a === "nuevo-perfil") formPerfil(null);
        if (a === "pregunta") formPregunta(+liQ.dataset.q);
        if (a === "nueva-pregunta") formPregunta(null);
        if (a === "asignar") {
          const prod = aVenta.find((x) => String(x.id) === b.dataset.prod);
          if (!prod) return;
          const activos = q.perfiles.map((p, i) => [p, i]).filter((x) => x[0].activo !== "no");
          const mm = abrirModal({
            titulo: "¿En qué resultado sale «" + prod.nombre + "»?",
            html: '<div class="tl-qz-asignar">' + activos.map((x) => '<button type="button" class="tl-btn tl-btn--sec" data-i="' + x[1] + '"><span aria-hidden="true">' + esc(x[0].emoji || "🍰") + "</span> " + esc(x[0].nombre) + "</button>").join("") + "</div>" +
              '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button></div>',
          });
          mm.el.addEventListener("click", async (ev) => {
            const bi = ev.target.closest("[data-i]");
            if (!bi) return;
            const n = copia();
            n.perfiles[+bi.dataset.i].productos.push(prod.nombre);
            try { await guardar(n, "«" + prod.nombre + "» agregado a " + n.perfiles[+bi.dataset.i].nombre); mm.cerrar(); } catch (ex) { toast(errMsg(ex), true); }
          });
        }
        if (a === "subir" || a === "bajar") {
          const i = +liQ.dataset.q, j = i + (a === "subir" ? -1 : 1);
          if (j < 0 || j >= q.preguntas.length) return;
          const n = copia();
          const t = n.preguntas[i]; n.preguntas[i] = n.preguntas[j]; n.preguntas[j] = t;
          await guardar(n, "Orden guardado");
        }
        if (a === "restaurar") {
          if (!(await confirmar("Restaurar el quiz original", "Las preguntas, los resultados y los textos vuelven a ser los del quiz original. Lo que cambiaste aquí se perderá.", "Restaurar"))) return;
          await guardar(quizDesdeFilas(null), "Quiz original restaurado");
        }
      } catch (ex) { toast(errMsg(ex), true); }
    };
    main.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.form !== "textos") return;
      const n = copia();
      const grandes = [].slice.call(f.querySelectorAll("[name=grandes]:checked")).map((x) => x.value);
      if (!grandes.length) return toast("Marca al menos una categoría de productos grandes.", true);
      n.config = { titulo: f.elements.titulo.value.trim(), lead: f.elements.lead.value.trim(), boton: f.elements.boton.value.trim(), grandes };
      try { await conBoton(f.querySelector("[type=submit]"), () => guardar(n, "Cambios guardados")); }
      catch (ex) { toast(errMsg(ex), true); }
    };
    main.onchange = async (e) => {
      const t = e.target;
      if (t.dataset.seccion) {
        await cambiarSeccion(t);
        return pintar();
      }
      if (!t.dataset.sw) return;
      const on = t.checked;
      const n = copia();
      if (t.dataset.sw === "perfil") n.perfiles[+t.closest("[data-p]").dataset.p].activo = on ? "si" : "no";
      else n.preguntas[+t.closest("[data-q]").dataset.q].activo = on ? "si" : "no";
      t.disabled = true;
      try { await guardar(n, t.dataset.sw === "perfil" ? (on ? "Resultado encendido" : "Resultado apagado") : (on ? "Pregunta encendida" : "Pregunta apagada")); }
      catch (ex) { t.checked = !on; t.disabled = false; toast(errMsg(ex), true); }
    };
  }

  /* ------------------------------------------------------------------
     PRODUCTOS VENDIDOS: lo que se vendió en cada pedido (para el reporte
     del mes y el ranking). Los pedidos antiguos, escritos a mano, se leen
     desde su texto («2x Torta (20 p), 1x Muffin»).
     ------------------------------------------------------------------ */
  const normNombre = (s) => sinTilde(s).replace(/[^a-z0-9]+/g, " ").trim();
  function itemsDe(p) {
    if (Array.isArray(p.items) && p.items.length) {
      return p.items.map((it) => ({ pid: it.pid, slug: it.slug || "", nombre: String(it.nombre || "").trim(), opcion: String(it.opcion || ""), cantidad: Math.max(1, Math.round(num(it.cantidad)) || 1), precio: Math.round(num(it.precio)) || 0 }))
        .filter((it) => it.nombre);
    }
    const txt = String(p.producto || "").trim();
    if (!txt) return [];
    const out = txt.split(/\s*,\s*(?=\d+\s*[x×]\s*)/i).map((t) => {
      const m = t.match(/^(\d+)\s*[x×]\s*(.+?)(?:\s*\(([^()]*)\))?$/i);
      return m ? { nombre: m[2].trim(), opcion: m[3] || "", cantidad: +m[1] || 1, precio: 0 } : { nombre: t, opcion: "", cantidad: 1, precio: 0 };
    });
    // Sin precios por producto: el total del pedido se reparte por unidad.
    const unidades = out.reduce((s, it) => s + it.cantidad, 0);
    out.forEach((it) => { it.precio = unidades ? Math.round((p.total || 0) / unidades) : 0; });
    return out;
  }
  function rankingDe(pedidos, productos) {
    const porId = new Map(productos.map((x) => [String(x.id), x]));
    const porSlug = new Map(productos.map((x) => [x.slug, x]));
    const porNombre = new Map(productos.map((x) => [normNombre(x.nombre), x]));
    const filas = new Map();
    pedidos.forEach((p) => {
      if (p.estado === "cancelado") return;
      itemsDe(p).forEach((it) => {
        const prod = (it.pid != null && porId.get(String(it.pid))) || (it.slug && porSlug.get(it.slug)) || porNombre.get(normNombre(it.nombre)) || null;
        const key = prod ? "p" + prod.id : "n" + normNombre(it.nombre);
        let f = filas.get(key);
        if (!f) { f = { key, nombre: prod ? prod.nombre : it.nombre, categoria: prod ? prod.categoria : "", pid: prod ? prod.id : null, unidades: 0, ingresos: 0, pedidos: new Set(), opciones: {} }; filas.set(key, f); }
        f.unidades += it.cantidad;
        f.ingresos += it.precio * it.cantidad;
        f.pedidos.add(p.id);
        if (it.opcion && !/^precio único$/i.test(it.opcion)) f.opciones[it.opcion] = (f.opciones[it.opcion] || 0) + it.cantidad;
      });
    });
    return Array.from(filas.values()).map((f) => Object.assign(f, { nPedidos: f.pedidos.size }));
  }
  // Descarga una tabla como archivo para Excel (separado por punto y coma, con tildes).
  function descargarCSV(nombre, filas) {
    const txt = "\uFEFF" + filas.map((r) => r.map((c) => {
      const v = c == null ? "" : String(c);
      return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  // ▲ 12% más que noviembre (flecha + texto, nunca solo color).
  function deltaHtml(actual, previo, mesPrevio, menosEsMejor) {
    if (!previo) return actual ? '<small class="tl-delta">Sin datos de ' + esc(mesPrevio) + "</small>" : "";
    const dif = Math.round(((actual - previo) / Math.abs(previo)) * 100);
    if (!dif) return '<small class="tl-delta">Igual que ' + esc(mesPrevio) + "</small>";
    const bueno = menosEsMejor ? dif < 0 : dif > 0;
    return '<small class="tl-delta tl-delta--' + (bueno ? "bien" : "mal") + '">' + (dif > 0 ? "▲ " : "▼ ") + Math.abs(dif) + "% vs " + esc(mesPrevio) + "</small>";
  }
  const barrasHtml = (lista, max, etiqueta) => '<ul class="tl-gx-cats">' + lista.map((x) =>
    '<li data-tip="' + esc(x.tip || x.nombre) + '"><div class="tl-gx-cat-txt"><span>' + esc(x.nombre) + "</span><strong>" + esc(x.valor + (x.extra && x.extra.length > 4 ? " · " + x.extra : "")) + "</strong>" + (x.extra && x.extra.length <= 4 ? "<em>" + esc(x.extra) + "</em>" : "") + "</div>" +
    '<span class="tl-gx-barra"><i style="width:' + Math.max(2, max ? (x.n / max) * 100 : 0).toFixed(1) + '%"></i></span></li>').join("") + "</ul>" + (etiqueta || "");
  const nombreCat = (c) => (CATEGORIAS_VITRINA[c] || c || "Sin categoría").replace(/\s*\p{Extended_Pictographic}+/gu, "").trim();

  /* ------------------------------------------------------------------
     CLIENTES: historial por teléfono (o nombre), frecuentes y los que
     dejaron de comprar. También avisa en el pedido si el cliente ya compró.
     ------------------------------------------------------------------ */
  const digitosTel = (t) => { let d = String(t || "").replace(/\D/g, ""); if (d.length > 9 && d.indexOf("56") === 0) d = d.slice(2); return d.length >= 8 ? d.slice(-9) : ""; };
  function indiceClientes(pedidos) {
    const porClave = {}, nombreATel = {};
    const vivos = pedidos.filter((p) => p.estado !== "cancelado" && String(p.cliente || "").trim());
    const sumar = (k, tel, p) => { (porClave[k] = porClave[k] || { clave: k, tel, pedidos: [] }).pedidos.push(p); };
    vivos.forEach((p) => {
      const t = digitosTel(p.telefono);
      if (!t) return;
      sumar("t" + t, t, p);
      const nn = normNombre(p.cliente);
      nombreATel[nn] = nombreATel[nn] === undefined || nombreATel[nn] === "t" + t ? "t" + t : null;
    });
    // Pedidos sin teléfono: se juntan con el cliente del mismo nombre (si hay uno solo).
    vivos.forEach((p) => { if (digitosTel(p.telefono)) return; const nn = normNombre(p.cliente); sumar(nombreATel[nn] || "n" + nn, "", p); });
    return Object.keys(porClave).map((k) => {
      const c = porClave[k];
      c.pedidos.sort((a, b) => String(b.fecha_entrega).localeCompare(String(a.fecha_entrega)));
      c.nombre = String(c.pedidos[0].cliente || "").toUpperCase();
      c.telefono = (c.pedidos.find((p) => p.telefono) || {}).telefono || "";
      c.direccion = (c.pedidos.find((p) => p.direccion) || {}).direccion || "";
      c.n = c.pedidos.length;
      c.total = c.pedidos.reduce((s2, p) => s2 + (p.total || 0), 0);
      c.ultimo = c.pedidos[0].fecha_entrega;
      c.primero = c.pedidos[c.n - 1].fecha_entrega;
      return c;
    });
  }
  const diasDesde = (f) => Math.round((desdeIso(hoyIso()) - desdeIso(f)) / 864e5);
  function estadoCliente(c) {
    const dias = diasDesde(c.ultimo);
    if (c.n >= 2 && dias > 120) return ["perdido", "Dejó de comprar"];
    if (c.n >= 3) return ["frecuente", "Frecuente"];
    if (c.n === 2) return ["volvio", "Volvió a comprar"];
    return ["nuevo", dias <= 60 ? "Nuevo" : "Una compra"];
  }
  let cacheClientes = null;
  async function clientesConocidos() {
    if (cacheClientes && Date.now() - cacheClientes.t < 120000) return cacheClientes.l;
    const l = indiceClientes(await api.listar("pedidos", { orden: ["-fecha_entrega"] }));
    cacheClientes = { t: Date.now(), l };
    return l;
  }
  // Busca al cliente de un pedido (por teléfono o, si no hay, por nombre).
  function clienteDe(lista, cliente, telefono) {
    const t = digitosTel(telefono);
    if (t) return lista.find((c) => c.tel === t) || null;
    const nn = normNombre(cliente);
    const l = nn.length >= 3 ? lista.filter((c) => normNombre(c.nombre) === nn) : [];
    return l.length === 1 ? l[0] : null;
  }
  const textoConocido = (c, prev) => "⭐ Cliente conocido: " + prev.length + (prev.length === 1 ? " pedido anterior" : " pedidos anteriores") +
    " · último el " + fechaCorta(prev[0].fecha_entrega) + " · " + plata(prev.reduce((s2, p) => s2 + (p.total || 0), 0)) + " en total";
  // En el formulario del pedido: sugiere clientes conocidos y avisa si vuelve a comprar.
  function enlazarClientes(f, actual) {
    const inCli = f.elements.cliente, inTel = f.elements.telefono;
    if (!inCli || !inTel) return;
    const caja = document.createElement("div");
    caja.className = "tl-cli-match"; caja.hidden = true;
    inTel.closest(".tl-campo").after(caja);
    let lista = null;
    const previos = (c) => c.pedidos.filter((p) => !actual || String(p.id) !== String(actual.id));
    function revisar() {
      if (!lista) return;
      const t = digitosTel(inTel.value), nn = normNombre(inCli.value), tq = String(inTel.value || "").replace(/\D/g, "");
      const exacto = clienteDe(lista, inCli.value, inTel.value);
      if (exacto && previos(exacto).length) {
        const prev = previos(exacto);
        const otroNombre = nn && normNombre(exacto.nombre) !== nn ? " (antes como " + exacto.nombre + ")" : "";
        caja.innerHTML = '<div class="tl-cli-conocido">' + esc(textoConocido(exacto, prev) + otroNombre) + "</div>";
        caja.hidden = false; return;
      }
      const cand = lista.filter((c) => previos(c).length && ((nn.length >= 3 && normNombre(c.nombre).indexOf(nn) > -1) || (tq.length >= 4 && c.tel.indexOf(tq.slice(-9)) > -1)))
        .sort((a, b) => b.n - a.n).slice(0, 4);
      if (!cand.length || (t && !cand.length)) { caja.hidden = true; caja.innerHTML = ""; return; }
      caja.innerHTML = '<small>¿Es un cliente conocido?</small>' + cand.map((c) =>
        '<button type="button" class="tl-cli-sug" data-cli="' + esc(c.clave) + '"><strong>' + esc(c.nombre) + "</strong><span>" +
        esc((c.telefono ? c.telefono + " · " : "") + c.n + (c.n === 1 ? " pedido" : " pedidos") + " · último " + fechaCorta(c.ultimo)) + "</span></button>").join("");
      caja.hidden = false;
    }
    caja.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cli]");
      if (!b) return;
      const c = lista.find((x) => x.clave === b.dataset.cli);
      if (!c) return;
      inCli.value = c.nombre;
      if (c.telefono) inTel.value = c.telefono;
      const dir = f.elements.direccion;
      if (dir && !dir.value && c.direccion) {
        dir.value = c.direccion;
        if (f.elements.entrega.value === "delivery") dir.dispatchEvent(new Event("change"));   // comuna, costo y mapa
      }
      [inCli, inTel].forEach((x) => x.dispatchEvent(new Event("input", { bubbles: true })));
      revisar();
    });
    inCli.addEventListener("input", revisar);
    inTel.addEventListener("input", revisar);
    clientesConocidos().then((l) => { lista = l; revisar(); }).catch(() => {});
  }

  const ECL = { filtro: "", buscar: "", orden: "total" };
  async function vistaClientes(main, vigente) {
    const pedidos = await api.listar("pedidos", { orden: ["-fecha_entrega"] });
    if (!vigente()) return;
    const lista = indiceClientes(pedidos);
    const iniMes = hoyIso().slice(0, 8) + "01";
    const volvioMes = (c) => c.ultimo >= iniMes && c.pedidos.some((p) => p.fecha_entrega < iniMes);
    const FILTROS = [["", "Todos"], ["frecuente", "Frecuentes"], ["volvio-mes", "Volvieron este mes"], ["perdido", "Dejaron de comprar"], ["nuevo", "Una sola compra"]];
    const pasa = (c) => !ECL.filtro || (ECL.filtro === "volvio-mes" ? volvioMes(c) : ECL.filtro === "nuevo" ? c.n === 1 : estadoCliente(c)[0] === ECL.filtro);
    const cuenta = (k) => lista.filter((c) => (k === "volvio-mes" ? volvioMes(c) : k === "nuevo" ? c.n === 1 : estadoCliente(c)[0] === k)).length;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Clientes</h1><p>Quiénes compran más, cuándo fue su último pedido y quiénes dejaron de comprar. Se reconocen por su teléfono (o por su nombre si no lo dejaron).</p></div></div>' +
      '<div class="tl-metricas tl-metricas--4">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Clientes</span><strong>' + lista.length + "</strong></div>" +
      '<div class="tl-metrica"><span>Frecuentes (3+ pedidos)</span><strong>' + cuenta("frecuente") + "</strong></div>" +
      '<div class="tl-metrica"><span>Volvieron este mes</span><strong class="tl-pos">' + cuenta("volvio-mes") + "</strong></div>" +
      '<div class="tl-metrica"><span>Dejaron de comprar</span><strong class="tl-neg">' + cuenta("perdido") + "</strong>" + '<small class="tl-delta">Sin pedidos hace más de 4 meses</small></div></div>' +
      '<section class="tl-card"><div class="tl-cli-filtros"><div class="tl-chips tl-chips--envolver" role="group" aria-label="Filtrar clientes">' + FILTROS.map(([k, n]) =>
        '<button type="button" class="tl-chip' + (ECL.filtro === k ? " is-activo" : "") + '" data-filtro="' + k + '" aria-pressed="' + (ECL.filtro === k) + '">' + esc(n) + "</button>").join("") + "</div>" +
      '<div class="tl-act-fila"><input id="cli-buscar" type="text" inputmode="search" autocomplete="off" placeholder="Buscar por nombre o teléfono…" aria-label="Buscar cliente" value="' + esc(ECL.buscar) + '">' +
      '<select id="cli-orden" aria-label="Ordenar"><option value="total">Más compras ($)</option><option value="n">Más pedidos</option><option value="ultimo">Último pedido</option><option value="nombre">Nombre</option></select></div></div>' +
      '<ul class="tl-cli-lista" id="cli-lista"></ul></section>';
    const $l = document.getElementById("cli-lista");
    document.getElementById("cli-orden").value = ECL.orden;
    function pintar() {
      const q = normNombre(ECL.buscar), qd = String(ECL.buscar).replace(/\D/g, "");
      const l = lista.filter((c) => pasa(c) && (!q || normNombre(c.nombre).indexOf(q) > -1 || (qd.length >= 3 && c.tel.indexOf(qd) > -1)))
        .sort((a, b) => ECL.orden === "n" ? b.n - a.n || b.total - a.total : ECL.orden === "ultimo" ? String(b.ultimo).localeCompare(String(a.ultimo)) : ECL.orden === "nombre" ? a.nombre.localeCompare(b.nombre, "es") : b.total - a.total);
      $l.innerHTML = l.length ? l.slice(0, 300).map((c, i) => {
        const est = estadoCliente(c), dias = diasDesde(c.ultimo);
        return '<li><button type="button" class="tl-cli" data-cli="' + esc(c.clave) + '"><span class="tl-cli-pos">' + (i + 1) + "</span>" +
          '<span class="tl-cli-cuerpo"><strong>' + esc(c.nombre) + ' <em class="tl-cli-est tl-cli-est--' + est[0] + '">' + esc(est[1]) + "</em></strong>" +
          "<small>" + esc((c.telefono ? c.telefono + " · " : "") + "cliente desde " + fechaCorta(c.primero) + (String(c.primero).slice(0, 4) !== hoyIso().slice(0, 4) ? " de " + String(c.primero).slice(0, 4) : "")) + "</small></span>" +
          '<span class="tl-cli-dato"><strong>' + c.n + "</strong><small>" + (c.n === 1 ? "pedido" : "pedidos") + "</small></span>" +
          '<span class="tl-cli-dato"><strong>' + esc(plata(c.total)) + "</strong><small>en total</small></span>" +
          '<span class="tl-cli-dato tl-cli-dato--ult"><strong>' + esc(fechaCorta(c.ultimo)) + "</strong><small>" + esc(dias < 0 ? "por entregar" : dias === 0 ? "hoy" : "hace " + dias + (dias === 1 ? " día" : " días")) + "</small></span></button></li>";
      }).join("") : '<li class="tl-vacio">' + (lista.length ? "Ningún cliente coincide." : "Todavía no hay pedidos con cliente.") + "</li>";
    }
    pintar();
    main.oninput = (e) => { if (e.target.id === "cli-buscar") { ECL.buscar = e.target.value; pintar(); } };
    main.onchange = (e) => { if (e.target.id === "cli-orden") { ECL.orden = e.target.value; pintar(); } };
    main.onclick = (e) => {
      const ch = e.target.closest("[data-filtro]");
      if (ch) { ECL.filtro = ch.dataset.filtro; main.querySelectorAll("[data-filtro]").forEach((b) => { const on = b === ch; b.classList.toggle("is-activo", on); b.setAttribute("aria-pressed", String(on)); }); return pintar(); }
      const b = e.target.closest("[data-cli]");
      if (b) { const c = lista.find((x) => x.clave === b.dataset.cli); if (c) verCliente(c); }
    };
  }
  function verCliente(c) {
    const wa = numeroWhatsApp(c.telefono);
    const est = estadoCliente(c);
    const { el } = abrirModal({
      titulo: c.nombre,
      html: '<div style="margin:-6px 0 12px;display:flex;gap:6px;flex-wrap:wrap"><em class="tl-cli-est tl-cli-est--' + est[0] + '">' + esc(est[1]) + "</em></div>" +
        '<dl class="tl-desglose"><div><dt>Teléfono</dt><dd>' + esc(c.telefono || "—") + "</dd></div>" +
        (c.direccion ? "<div><dt>Dirección</dt><dd>" + esc(c.direccion) + "</dd></div>" : "") +
        "<div><dt>Pedidos</dt><dd>" + c.n + "</dd></div><div><dt>Total comprado</dt><dd>" + esc(plata(c.total)) + "</dd></div>" +
        "<div><dt>Cliente desde</dt><dd>" + esc(fechaLarga(c.primero)) + "</dd></div></dl>" +
        '<h3 class="tl-cambios-dia">Sus pedidos</h3><ul class="tl-cambios">' + c.pedidos.map((p) =>
          '<li class="tl-cambio"><span class="tl-cambio-txt">' + esc(p.producto || "Pedido") + "<small>" + esc(fechaLarga(p.fecha_entrega) + " · " + estadoTxt(p)) + "</small></span>" +
          '<strong class="tl-num">' + esc(plata(p.total || 0)) + "</strong></li>").join("") + "</ul>" +
        (wa ? '<a class="tl-btn tl-btn--oro tl-btn--full" style="margin-top:12px" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent("Hola " + c.nombre.split(" ")[0] + ", te escribimos de Gus Cake 🎂") + '">' + IC.whatsapp + "Escribirle por WhatsApp</a>" : ""),
    });
    void el;
  }

  /* ------------------------------------------------------------------
     REPORTES · Reporte del mes (en un clic: PDF o Excel)
     ------------------------------------------------------------------ */
  const ERM = { y: new Date().getFullYear(), m: new Date().getMonth() };
  async function vistaReporte(main, vigente) {
    const prev = new Date(ERM.y, ERM.m - 1, 1);
    const desde = primerDia(prev.getFullYear(), prev.getMonth()), hasta = ultimoDia(ERM.y, ERM.m);
    // El mismo mes del año pasado (comparación por temporada).
    const iniA = primerDia(ERM.y - 1, ERM.m), finA = ultimoDia(ERM.y - 1, ERM.m);
    const [pedidosT, gastosT, catalogo, pedidosA, gastosA] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", desde], ["fecha_entrega", "lte", hasta]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("gastos", { filtros: [["fecha", "gte", desde], ["fecha", "lte", hasta]], orden: ["fecha"] }),
      cargarCatalogo().catch(() => ({ productos: [] })),
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", iniA], ["fecha_entrega", "lte", finA]] }).catch(() => []),
      api.listar("gastos", { filtros: [["fecha", "gte", iniA], ["fecha", "lte", finA]] }).catch(() => []),
    ]);
    if (!vigente()) return;
    const ini = primerDia(ERM.y, ERM.m);
    const esteMes = (f) => f >= ini && f <= hasta;
    const resumen = (peds, gs) => {
      const act = peds.filter((p) => p.estado !== "cancelado");
      const ventas = act.reduce((s, p) => s + (p.total || 0), 0);
      const gastos = gs.reduce((s, g) => s + (g.monto || 0), 0);
      return {
        act, ventas, gastos, resultado: ventas - gastos, n: act.length,
        // Clientes distintos: por teléfono (solo dígitos) o, si no hay, por nombre.
        clientes: new Set(act.map((p) => String(p.telefono || "").replace(/\D/g, "").slice(-8) || String(p.cliente || "").trim().toLowerCase()).filter(Boolean)).size,
        unidades: act.reduce((s, p) => s + itemsDe(p).reduce((u, it) => u + it.cantidad, 0), 0),
        cobrado: act.reduce((s, p) => s + (pagado(p) ? p.total || 0 : p.abono || 0), 0),
        porCobrar: act.reduce((s, p) => s + saldo(p), 0),
        cancelados: peds.length - act.length,
        descuentos: act.reduce((s, p) => s + (p.descuento || 0), 0),
        conCupon: act.filter((p) => p.cupon).length,
      };
    };
    const pedidos = pedidosT.filter((p) => esteMes(p.fecha_entrega) && !(eliminado(p) && p.eliminado_motivo === "error"));
    const gastos = gastosT.filter((g) => esteMes(g.fecha));
    const R = resumen(pedidos, gastos);
    const P = resumen(pedidosT.filter((p) => !esteMes(p.fecha_entrega)), gastosT.filter((g) => !esteMes(g.fecha)));
    const mesTxt = mesNombre(ERM.y, ERM.m);
    const mesPrevio = mesNombre(prev.getFullYear(), prev.getMonth()).split(" ")[0];
    // Este mes contra el mismo mes del año pasado.
    function htmlAnual() {
      const A = resumen(pedidosA || [], gastosA || []);
      const mesA = mesNombre(ERM.y - 1, ERM.m), mesE = mesNombre(ERM.y, ERM.m);
      const tit = '<h2>' + esc(mesE.replace(/^./, (c) => c.toUpperCase())) + " vs " + esc(mesA) + "</h2>";
      if (!A.n && !A.gastos) return '<section class="tl-card tl-anual">' + tit + '<p class="tl-mini-vacio">No hay pedidos ni gastos de ' + esc(mesA) + " para comparar. Desde el próximo año verás aquí cómo te fue en la misma temporada.</p></section>";
      const filas = [["Ventas", R.ventas, A.ventas, true], ["Pedidos", R.n, A.n], ["Clientes", R.clientes, A.clientes], ["Productos vendidos", R.unidades, A.unidades], ["Gastos", R.gastos, A.gastos, true, true], ["Resultado", R.resultado, A.resultado, true]];
      return '<section class="tl-card tl-anual">' + tit + '<p class="tl-ayuda-hoja" style="margin:-4px 0 12px">Útil por la temporada: cómo te va este mes comparado con el mismo mes del año pasado.</p>' +
        '<div class="tl-anual-ley"><span><i class="is-este"></i>' + ERM.y + '</span><span><i class="is-ant"></i>' + (ERM.y - 1) + "</span></div>" +
        '<ul class="tl-anual-lista">' + filas.map(([n, a, b, dinero, inverso]) => {
          const max = Math.max(Math.abs(a), Math.abs(b)) || 1;
          const fmt = (v) => (dinero ? plata(v) : String(v));
          return '<li><div class="tl-anual-txt"><span>' + esc(n) + "</span>" + deltaHtml(a, b, String(ERM.y - 1), inverso) + "</div>" +
            '<div class="tl-anual-barras"><div><i class="is-este" style="width:' + Math.max(1, (Math.abs(a) / max) * 100).toFixed(1) + '%"></i><b>' + esc(fmt(a)) + "</b></div>" +
            '<div><i class="is-ant" style="width:' + Math.max(1, (Math.abs(b) / max) * 100).toFixed(1) + '%"></i><b>' + esc(fmt(b)) + "</b></div></div></li>";
        }).join("") + "</ul></section>";
    }
    const ranking = rankingDe(pedidos, catalogo.productos).sort((a, b) => b.unidades - a.unidades || b.ingresos - a.ingresos);
    // Ventas por semana del mes.
    const finMes = new Date(ERM.y, ERM.m + 1, 0).getDate();
    const semanas = [[1, 7], [8, 14], [15, 21], [22, 28]].concat(finMes > 28 ? [[29, finMes]] : []).map(([a, b]) => {
      const total = R.act.filter((p) => { const d = desdeIso(p.fecha_entrega).getDate(); return d >= a && d <= b; }).reduce((s, p) => s + (p.total || 0), 0);
      return { a, b, total };
    });
    const maxSem = Math.max(1, ...semanas.map((x) => x.total));
    const mejorSem = semanas.reduce((m, x, k) => (x.total > semanas[m].total ? k : m), 0);
    const porCat = {};
    gastos.forEach((g) => { porCat[g.categoria] = (porCat[g.categoria] || 0) + (g.monto || 0); });
    const catsG = Object.keys(porCat).sort((a, b) => porCat[b] - porCat[a]);
    const web = R.act.filter((p) => p.origen === "web");
    const despacho = R.act.filter((p) => p.entrega === "delivery");
    const pagados = R.act.filter(pagado).length, abonados = R.act.filter((p) => !pagado(p) && p.abono > 0).length;
    const tile = (tit, val, delta, cls, sCls) => '<div class="tl-metrica' + (cls ? " " + cls : "") + '"><span>' + esc(tit) + '</span><strong data-contar' + (sCls ? ' class="' + sCls + '"' : "") + '>' + val + "</strong>" + (delta || "") + "</div>";

    main.innerHTML =
      '<div class="tl-head"><div><h1>Reporte del mes</h1><p>Todo el mes en una página: ventas, gastos, productos y pedidos.</p></div>' +
      '<div class="tl-head-acc tl-no-print"><button type="button" class="tl-btn tl-btn--sec" data-acc="csv">⬇ Excel</button>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="pdf">⬇ Descargar PDF</button></div></div>' +
      '<div class="tl-rep-print-cab"><img src="../img/logo-icon.png" alt=""><div><strong>GusCake · Reporte de ' + esc(mesTxt) + "</strong><small>Generado el " + esc(new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })) + "</small></div></div>" +
      '<section class="tl-card tl-rep-mes">' +
      '<button type="button" class="tl-icono-btn tl-no-print" data-acc="ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
      '<div class="tl-rep-mes-tit"><span>' + esc(mesTxt) + '</span><strong class="tl-num">' + plata(R.ventas) + "</strong><small>en ventas · " + R.n + (R.n === 1 ? " pedido" : " pedidos") + "</small></div>" +
      '<button type="button" class="tl-icono-btn tl-no-print" data-acc="sig" aria-label="Mes siguiente">' + IC.der + "</button></section>" +
      '<div class="tl-metricas tl-metricas--4">' +
      tile("Ventas", plata(R.ventas), deltaHtml(R.ventas, P.ventas, mesPrevio), "tl-metrica--oscura") +
      tile("Gastos", plata(R.gastos), deltaHtml(R.gastos, P.gastos, mesPrevio, true)) +
      tile("Resultado", plata(R.resultado), deltaHtml(R.resultado, P.resultado, mesPrevio), "", R.resultado >= 0 ? "tl-pos" : "tl-neg") +
      tile("Pedidos", String(R.n), deltaHtml(R.n, P.n, mesPrevio)) +
      tile("Clientes", String(R.clientes), deltaHtml(R.clientes, P.clientes, mesPrevio)) +
      tile("Productos vendidos", String(R.unidades), deltaHtml(R.unidades, P.unidades, mesPrevio)) +
      tile("Cobrado", plata(R.cobrado)) +
      tile("Por cobrar", plata(R.porCobrar), "", "", R.porCobrar ? "tl-neg" : "") +
      "</div>" +
      htmlAnual() +
      '<div class="tl-dos tl-rep-dos">' +
      '<section class="tl-card"><h2>Ventas por semana</h2>' +
      (R.ventas ? '<div class="tl-gx-cols tl-rep-cols" role="group" aria-label="Ventas por semana">' + semanas.map((x, k) => {
        const et = "Días " + x.a + " al " + x.b + ": " + plata(x.total);
        return '<div class="tl-gx-col' + (k === mejorSem && x.total ? " is-sel" : "") + '" tabindex="0" aria-label="' + esc(et) + '" data-tip="' + esc(et) + '">' +
          '<span class="tl-gx-col-valor">' + (x.total ? esc(plataCorta(x.total)) : "") + "</span>" +
          '<span class="tl-gx-col-pista"><i style="height:' + (x.total ? Math.max(4, (x.total / maxSem) * 100) : 0).toFixed(1) + '%"></i></span>' +
          '<span class="tl-gx-col-mes">' + x.a + "–" + x.b + "</span></div>";
      }).join("") + '</div><table class="tl-sr"><caption>Ventas por semana</caption>' + semanas.map((x) => "<tr><td>Días " + x.a + " al " + x.b + "</td><td>" + plata(x.total) + "</td></tr>").join("") + "</table>"
        : '<div class="tl-vacio">Sin ventas este mes.</div>') + "</section>" +
      '<section class="tl-card"><h2>Lo más vendido</h2>' +
      (ranking.length ? barrasHtml(ranking.slice(0, 6).map((f) => ({ nombre: f.nombre, valor: f.unidades + " u.", extra: f.ingresos ? plataCorta(f.ingresos) : "", n: f.unidades, tip: f.nombre + ": " + f.unidades + " unidades · " + plata(f.ingresos) })), ranking[0].unidades,
        '<a class="tl-enlace tl-no-print" href="#/reportes/ranking" style="display:inline-block;margin-top:12px">Ver el ranking completo →</a>')
        : '<div class="tl-vacio">Aún no hay productos vendidos este mes.</div>') + "</section></div>" +
      '<div class="tl-dos tl-rep-dos">' +
      '<section class="tl-card"><h2>Gastos por categoría</h2>' +
      (catsG.length ? barrasHtml(catsG.map((c) => ({ nombre: c, valor: plata(porCat[c]), extra: Math.round((porCat[c] / R.gastos) * 100) + "%", n: porCat[c] })), porCat[catsG[0]]) : '<div class="tl-vacio">Sin gastos este mes.</div>') +
      "</section>" +
      '<section class="tl-card"><h2>Cómo fueron los pedidos</h2><dl class="tl-desglose">' +
      "<div><dt>Desde la página web</dt><dd>" + web.length + " · " + plata(web.reduce((s, p) => s + (p.total || 0), 0)) + "</dd></div>" +
      "<div><dt>Anotados en el panel</dt><dd>" + (R.n - web.length) + " · " + plata(R.ventas - web.reduce((s, p) => s + (p.total || 0), 0)) + "</dd></div>" +
      "<div><dt>Despacho / retiro</dt><dd>" + despacho.length + " / " + (R.n - despacho.length) + "</dd></div>" +
      "<div><dt>Pagados / con abono / pendientes</dt><dd>" + pagados + " / " + abonados + " / " + (R.n - pagados - abonados) + "</dd></div>" +
      "<div><dt>Con cupón de descuento</dt><dd>" + R.conCupon + (R.descuentos ? " · −" + plata(R.descuentos) : "") + "</dd></div>" +
      "<div><dt>Cancelados</dt><dd>" + R.cancelados + "</dd></div></dl></section></div>" +
      '<section class="tl-card tl-bloque-sep tl-rep-pedidos"><h2>Pedidos del mes <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + pedidos.length + ")</span></h2>" +
      (pedidos.length ? '<div class="tl-tabla-scroll"><table class="tl-tabla"><thead><tr><th>Fecha</th><th>Cliente</th><th>Productos</th><th class="tl-der">Total</th><th>Pago</th><th>Estado</th></tr></thead><tbody>' +
        pedidos.map((p) => "<tr" + (p.estado === "cancelado" ? ' class="is-cancelado"' : "") + "><td>" + esc(fechaCorta(p.fecha_entrega)) + "</td><td>" + esc(p.cliente) + (p.origen === "web" ? ' <span class="tl-web">web</span>' : "") + "</td><td>" + esc(p.producto) +
          '</td><td class="tl-der tl-num">' + plata(p.total) + "</td><td>" + (pagado(p) ? "Pagado" : p.abono ? "Abono " + plata(p.abono) : "Pendiente") + "</td><td>" + esc(estadoTxt(p)) + "</td></tr>").join("") +
        "</tbody></table></div>" : '<div class="tl-vacio">No hay pedidos con entrega este mes.</div>') + "</section>";
    activarTooltips(main);
    main.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "ant" || a === "sig") { const d = new Date(ERM.y, ERM.m + (a === "sig" ? 1 : -1), 1); ERM.y = d.getFullYear(); ERM.m = d.getMonth(); return navegar(); }
      if (a === "pdf") { document.title = "Reporte GusCake " + mesTxt; window.print(); return; }
      if (a === "csv") {
        const f = [["Reporte GusCake", mesTxt], [],
          ["Ventas", R.ventas], ["Gastos", R.gastos], ["Resultado", R.resultado], ["Pedidos", R.n], ["Clientes", R.clientes],
          ["Productos vendidos", R.unidades], ["Cobrado", R.cobrado], ["Por cobrar", R.porCobrar], ["Descuentos con cupón", R.descuentos], [],
          ["PEDIDOS"], ["Fecha", "Cliente", "Productos", "Unidades", "Total", "Abono", "Pago", "Estado", "Origen", "Cupón"]]
          .concat(pedidos.map((p) => [p.fecha_entrega, p.cliente, p.producto, itemsDe(p).reduce((s, it) => s + it.cantidad, 0), p.total || 0, p.abono || 0, pagado(p) ? "Pagado" : "Pendiente", estadoTxt(p), p.origen === "web" ? "Web" : "Panel", p.cupon || ""]))
          .concat([[], ["GASTOS"], ["Fecha", "Categoría", "Descripción", "Monto"]], gastos.map((g) => [g.fecha, g.categoria, g.descripcion || "", g.monto || 0]))
          .concat([[], ["PRODUCTOS VENDIDOS"], ["Producto", "Categoría", "Unidades", "Ingresos", "Pedidos"]], ranking.map((r) => [r.nombre, nombreCat(r.categoria), r.unidades, r.ingresos, r.nPedidos]));
        descargarCSV("guscake-reporte-" + ERM.y + "-" + String(ERM.m + 1).padStart(2, "0") + ".csv", f);
        toast("Reporte descargado");
      }
    };
  }

  /* ------------------------------------------------------------------
     REPORTES · Ranking de productos
     ------------------------------------------------------------------ */
  const ERK = { periodo: "mes", medida: "unidades", cat: "todas" };
  const PERIODOS = { mes: "Este mes", anterior: "Mes pasado", tres: "Últimos 3 meses", anio: "Este año", todo: "Desde siempre" };
  async function vistaRanking(main, vigente) {
    const h = new Date();
    const rango = {
      mes: [primerDia(h.getFullYear(), h.getMonth()), ultimoDia(h.getFullYear(), h.getMonth())],
      anterior: [primerDia(h.getFullYear(), h.getMonth() - 1), ultimoDia(h.getFullYear(), h.getMonth() - 1)],
      tres: [primerDia(h.getFullYear(), h.getMonth() - 2), ultimoDia(h.getFullYear(), h.getMonth())],
      anio: [h.getFullYear() + "-01-01", h.getFullYear() + "-12-31"],
      todo: ["2000-01-01", "2100-12-31"],
    }[ERK.periodo];
    const [pedidos, catalogo] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", rango[0]], ["fecha_entrega", "lte", rango[1]]] }),
      cargarCatalogo().catch(() => ({ productos: [] })),
    ]);
    if (!vigente()) return;
    const todos = rankingDe(pedidos, catalogo.productos);
    const catsPresentes = Array.from(new Set(todos.map((f) => f.categoria || "")));
    if (ERK.cat !== "todas" && catsPresentes.indexOf(ERK.cat) === -1) ERK.cat = "todas";
    const medida = (f) => (ERK.medida === "ingresos" ? f.ingresos : f.unidades);
    const lista = todos.filter((f) => ERK.cat === "todas" || (f.categoria || "") === ERK.cat).sort((a, b) => medida(b) - medida(a) || b.unidades - a.unidades);
    const totalMedida = lista.reduce((s, f) => s + medida(f), 0);
    const totalU = lista.reduce((s, f) => s + f.unidades, 0), totalI = lista.reduce((s, f) => s + f.ingresos, 0);
    const fmt = (f) => (ERK.medida === "ingresos" ? plata(f.ingresos) : f.unidades + (f.unidades === 1 ? " unidad" : " unidades"));
    const pct = (f) => (totalMedida ? Math.round((medida(f) / totalMedida) * 100) : 0);
    const sub = (f) => [nombreCat(f.categoria), f.nPedidos + (f.nPedidos === 1 ? " pedido" : " pedidos"),
      Object.keys(f.opciones).sort((a, b) => f.opciones[b] - f.opciones[a]).slice(0, 3).map((o) => o + " ×" + f.opciones[o]).join(", ")].filter(Boolean).join(" · ");
    const vendidos = new Set(todos.map((f) => f.pid).filter((x) => x != null).map(String));
    const sinVentas = catalogo.productos.filter((p) => p.visible && !vendidos.has(String(p.id)) && (ERK.cat === "todas" || p.categoria === ERK.cat));
    const porCat = {};
    todos.forEach((f) => { const c = f.categoria || ""; porCat[c] = (porCat[c] || 0) + medida(f); });
    const cats = Object.keys(porCat).sort((a, b) => porCat[b] - porCat[a]);
    const medallas = ["🥇", "🥈", "🥉"];
    const max = lista.length ? medida(lista[0]) : 0;

    main.innerHTML =
      '<div class="tl-head"><div><h1>Ranking de productos</h1><p>Lo que más se vende, según los pedidos (sin contar los cancelados).</p></div>' +
      (lista.length ? '<button type="button" class="tl-btn tl-btn--sec" data-acc="csv">⬇ Excel</button>' : "") + "</div>" +
      '<div class="tl-chips" role="group" aria-label="Período">' + Object.keys(PERIODOS).map((k) =>
        '<button type="button" class="tl-chip' + (ERK.periodo === k ? " is-activo" : "") + '" data-periodo="' + k + '" aria-pressed="' + (ERK.periodo === k) + '">' + PERIODOS[k] + "</button>").join("") + "</div>" +
      '<div class="tl-rk-barra"><div class="tl-segmento" role="group" aria-label="Ordenar por">' +
      '<button type="button" data-medida="unidades" aria-pressed="' + (ERK.medida === "unidades") + '">Unidades</button>' +
      '<button type="button" data-medida="ingresos" aria-pressed="' + (ERK.medida === "ingresos") + '">Ingresos</button></div>' +
      (catsPresentes.length > 1 ? '<select class="tl-input tl-rk-cat" aria-label="Categoría"><option value="todas">Todas las categorías</option>' +
        catsPresentes.map((c) => '<option value="' + esc(c) + '"' + (ERK.cat === c ? " selected" : "") + ">" + esc(nombreCat(c)) + "</option>").join("") + "</select>" : "") + "</div>" +
      '<div class="tl-metricas tl-metricas--4">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Productos vendidos</span><strong data-contar>' + totalU + "</strong></div>" +
      '<div class="tl-metrica"><span>Ingresos por productos</span><strong data-contar>' + plata(totalI) + "</strong></div>" +
      '<div class="tl-metrica"><span>Productos distintos</span><strong data-contar>' + lista.length + "</strong></div>" +
      '<div class="tl-metrica"><span>Pedidos</span><strong data-contar>' + pedidos.filter((p) => p.estado !== "cancelado").length + "</strong></div></div>" +
      (!lista.length ? '<div class="tl-vacio">No hay productos vendidos en este período. Cuando anotes pedidos eligiendo productos de la vitrina, aparecerán aquí.</div>'
        : '<div class="tl-podio">' + lista.slice(0, 3).map((f, k) =>
            '<div class="tl-podio-item tl-podio-item--' + (k + 1) + '"><span class="tl-podio-medalla" aria-hidden="true">' + medallas[k] + "</span>" +
            '<span class="tl-podio-pos">' + (k + 1) + "º lugar</span><strong>" + esc(f.nombre) + "</strong>" +
            '<span class="tl-podio-valor tl-num">' + esc(fmt(f)) + "</span><small>" + pct(f) + "% del total · " + esc(nombreCat(f.categoria)) + "</small></div>").join("") + "</div>" +
          '<section class="tl-card"><h2>Ranking completo</h2><ol class="tl-rk">' + lista.map((f, k) =>
            '<li class="tl-rk-fila" data-tip="' + esc(f.nombre + ": " + f.unidades + " unidades · " + plata(f.ingresos) + " · " + f.nPedidos + " pedidos") + '">' +
            '<span class="tl-rk-pos' + (k < 3 ? " is-top" : "") + '">' + (k + 1) + "</span>" +
            '<span class="tl-rk-cuerpo"><span class="tl-rk-tit"><strong>' + esc(f.nombre) + '</strong><b class="tl-num">' + esc(fmt(f)) + "</b></span>" +
            '<span class="tl-gx-barra"><i style="width:' + Math.max(2, max ? (medida(f) / max) * 100 : 0).toFixed(1) + '%"></i></span>' +
            '<small>' + esc(sub(f)) + " · " + pct(f) + "%</small></span></li>").join("") + "</ol></section>" +
          '<div class="tl-dos tl-rep-dos">' +
          '<section class="tl-card"><h2>Por categoría</h2>' + barrasHtml(cats.map((c) => ({ nombre: nombreCat(c), valor: ERK.medida === "ingresos" ? plata(porCat[c]) : porCat[c] + " u.", n: porCat[c] })), porCat[cats[0]]) + "</section>" +
          '<section class="tl-card"><h2>Sin ventas en este período</h2>' +
          (sinVentas.length ? '<p class="tl-ayuda-hoja" style="margin:-4px 0 10px">Productos visibles en la vitrina que nadie pidió. Quizás convenga destacarlos o sacarlos.</p><div class="tl-rk-sin">' +
            sinVentas.slice(0, 40).map((p) => "<span>" + esc(p.nombre) + "</span>").join("") + (sinVentas.length > 40 ? "<span>y " + (sinVentas.length - 40) + " más</span>" : "") + "</div>"
            : '<div class="tl-vacio">¡Todos los productos de la vitrina tuvieron ventas!</div>') + "</section></div>");
    activarTooltips(main);
    main.onclick = (e) => {
      const per = e.target.closest("[data-periodo]");
      if (per) { ERK.periodo = per.dataset.periodo; return navegar(); }
      const med = e.target.closest("[data-medida]");
      if (med) { ERK.medida = med.dataset.medida; return navegar(); }
      if (e.target.closest("[data-acc=csv]")) {
        descargarCSV("guscake-ranking-" + ERK.periodo + ".csv", [["Ranking de productos GusCake", PERIODOS[ERK.periodo]], [], ["Puesto", "Producto", "Categoría", "Unidades", "Ingresos", "Pedidos", "% del total"]]
          .concat(lista.map((f, k) => [k + 1, f.nombre, nombreCat(f.categoria), f.unidades, f.ingresos, f.nPedidos, pct(f)])));
        toast("Ranking descargado");
      }
    };
    main.onchange = (e) => { if (e.target.classList.contains("tl-rk-cat")) { ERK.cat = e.target.value; navegar(); } };
  }

  /* ------------------------------------------------------------------
     PÁGINA WEB · Ofertas por producto (contenido «ofertas»)
     Un producto puntual con descuento por tiempo limitado, p. ej.
     Gusbox −10% solo hoy. La página (promo.js) las lee y muestra el
     precio tachado; al terminar el plazo vuelve sola al precio normal.
     ------------------------------------------------------------------ */
  function estadoOferta(o) {
    const h = hoyIso();
    if (/^no$/i.test(o.activo || "")) return ["Apagada", "off"];
    if (o.hasta && o.hasta < h) return ["Terminada", "off"];
    if (o.desde && o.desde > h) return ["Programada", "prog"];
    return ["Activa", "ok"];
  }
  // «Solo hoy», «hasta mañana», «hasta el vie 3 ene»…
  function vigenciaOferta(o) {
    const h = hoyIso(), man = iso(sumarDias(new Date(), 1));
    const hasta = o.hasta ? (o.hasta === h ? "hoy" : o.hasta === man ? "mañana" : fechaCorta(o.hasta)) : "";
    if (o.desde && o.desde > h) return "Empieza el " + fechaCorta(o.desde) + (o.hasta ? (o.hasta === o.desde ? " (solo ese día)" : " · hasta el " + fechaCorta(o.hasta)) : "");
    if (!o.hasta) return "Sin fecha de término";
    if (o.hasta < h) return "Terminó el " + fechaCorta(o.hasta);
    if (o.hasta === h) return "Solo hoy, hasta las 23:59";
    return "Hasta " + (hasta === "mañana" ? "mañana" : "el " + hasta) + " a las 23:59";
  }
  const precioOferta = (n, pct) => Math.round(n * (1 - pct / 100));
  // Duraciones rápidas del formulario: [clave, texto, () => [desde, hasta]]
  const DURACIONES_OFERTA = [
    ["hoy", "Solo hoy", () => [hoyIso(), hoyIso()]],
    ["manana", "Hoy y mañana", () => [hoyIso(), iso(sumarDias(new Date(), 1))]],
    ["finde", "Hasta el domingo", () => { const d = new Date(); return [hoyIso(), iso(sumarDias(d, (7 - d.getDay()) % 7))]; }],
    ["semana", "Una semana", () => [hoyIso(), iso(sumarDias(new Date(), 6))]],
    ["fechas", "Elegir fechas", null],
  ];

  function seccionOfertas(ofertas, productos) {
    const porSlug = new Map(productos.map((p) => [p.slug, p]));
    const orden = { ok: 0, prog: 1, off: 2 };
    const lista = ofertas.slice().sort((a, b) => orden[estadoOferta(a)[1]] - orden[estadoOferta(b)[1]] || String(b.creado || "").localeCompare(String(a.creado || "")));
    const activas = ofertas.filter((o) => estadoOferta(o)[1] === "ok").length;
    const terminadas = ofertas.filter((o) => estadoOferta(o)[0] === "Terminada").length;
    return '<section class="tl-cp-sec" id="ofertas">' +
      '<div class="tl-cp-cab"><div><h2>Ofertas por producto</h2><p>Elige un producto, el descuento y por cuánto tiempo. En guscake.cl se ve el precio normal tachado y el de oferta; al terminar vuelve solo al precio normal.</p></div>' +
      '<span class="tl-cp-cont">' + (activas ? activas + (activas === 1 ? " activa ahora" : " activas ahora") : "Ninguna activa ahora") + "</span></div>" +
      (lista.length ? '<ul class="tl-lista">' + lista.map((o) => {
        const est = estadoOferta(o);
        const p = porSlug.get(o.producto);
        const foto = p ? fotoProducto(p) : "";
        const pct = Math.round(num(o.porcentaje));
        const precios = p ? (p.opciones || []).map((x) => num(x.price)).filter((n) => n > 0) : [];
        const min = precios.length ? Math.min.apply(null, precios) : 0;
        const aviso = !p ? "Este producto ya no existe en el inventario: la oferta no se ve."
          : !p.visible ? "El producto está oculto en la vitrina: la oferta no se ve hasta que lo publiques."
            : (p.agotado || /^agotado$/i.test(p.etiqueta || "")) ? "El producto está marcado como agotado." : "";
        return '<li class="tl-item tl-cupon tl-oferta' + (est[1] === "off" ? " is-off" : "") + '" data-oferta="' + esc(o.id) + '">' +
          '<span class="tl-oferta-foto">' + (foto ? '<img src="' + esc(foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + '<b>−' + pct + "%</b></span>" +
          '<button type="button" class="tl-cupon-abrir" data-acc="editar-oferta" aria-label="Editar la oferta de ' + esc(o.nombre || (p && p.nombre) || "") + '">' +
          '<span class="tl-item-titulo">' + esc((p && p.nombre) || o.nombre || "Producto") + '<span class="tl-estado-cupon tl-estado-cupon--' + est[1] + '">' + est[0] + "</span></span>" +
          '<span class="tl-item-sub">' + esc(vigenciaOferta(o)) + (min ? ' · <s>' + esc(plata(min)) + "</s> → <strong>" + esc(plata(precioOferta(min, pct))) + "</strong>" + (precios.length > 1 ? " (el tamaño más chico)" : "") : "") + "</span>" +
          (aviso && est[1] !== "off" ? '<span class="tl-oferta-aviso">' + esc(aviso) + "</span>" : "") + "</button>" +
          '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-k="oferta-activa"' + (!/^no$/i.test(o.activo || "") ? " checked" : "") + "><span>" + (!/^no$/i.test(o.activo || "") ? "Encendida" : "Apagada") + "</span></label></li>";
      }).join("") + "</ul>" +
        (terminadas ? '<button type="button" class="tl-enlace tl-cp-limpiar" data-acc="limpiar-ofertas">' + (terminadas === 1 ? "Borrar la oferta terminada" : "Borrar las " + terminadas + " ofertas terminadas") + "</button>" : "")
        : '<div class="tl-vacio tl-vacio--grande"><span class="tl-vacio-ico" aria-hidden="true">🏷️</span><strong>Sin ofertas por producto</strong>Por ejemplo: <b>Gusbox con 10% de descuento solo por hoy</b>. Tócala en «Nueva oferta».</div>') +
      "</section>";
  }

  function formOferta(o, ofertas, productos, alGuardar) {
    const v = o || { porcentaje: 10, desde: hoyIso(), hasta: hoyIso(), activo: "si" };
    const visibles = productos.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    const cats = Object.keys(CATEGORIAS_VITRINA).filter((c) => visibles.some((p) => p.categoria === c));
    const otras = visibles.filter((p) => !CATEGORIAS_VITRINA[p.categoria]);
    const opcion = (p) => '<option value="' + esc(p.slug) + '"' + (p.slug === v.producto ? " selected" : "") + ">" + esc(p.nombre) + (p.visible ? "" : " (oculto)") + "</option>";
    const durIni = !o ? "hoy" : "fechas";
    const m = abrirModal({
      titulo: o ? "Editar oferta" : "Nueva oferta por producto",
      html: '<form class="tl-form" novalidate>' +
        '<label class="tl-campo"><span>Producto *</span><select name="producto"><option value="">Elige un producto…</option>' +
        cats.map((c) => '<optgroup label="' + esc(CATEGORIAS_VITRINA[c]) + '">' + visibles.filter((p) => p.categoria === c).map(opcion).join("") + "</optgroup>").join("") +
        (otras.length ? '<optgroup label="Otros">' + otras.map(opcion).join("") + "</optgroup>" : "") +
        "</select><small>Puede ser cualquier producto del inventario. Si tiene varios tamaños, el descuento va en todos.</small></label>" +
        '<div class="tl-campo"><span>Descuento *</span><div class="tl-oferta-pct">' +
        [5, 10, 15, 20, 25, 30].map((n) => '<button type="button" class="tl-chip" data-pct="' + n + '">' + n + "%</button>").join("") +
        '<label class="tl-oferta-pct-otro"><input name="porcentaje" type="number" inputmode="numeric" min="1" max="90" step="1" value="' + esc(v.porcentaje) + '" aria-label="Porcentaje de descuento"><i>%</i></label></div></div>' +
        '<div class="tl-campo"><span>¿Por cuánto tiempo?</span><div class="tl-chips tl-oferta-dur">' +
        DURACIONES_OFERTA.map((x) => '<button type="button" class="tl-chip' + (x[0] === durIni ? " is-activo" : "") + '" data-dur="' + x[0] + '">' + esc(x[1]) + "</button>").join("") + "</div></div>" +
        '<div class="tl-fila tl-oferta-fechas"><label class="tl-campo"><span>Desde</span><input name="desde" type="date" value="' + esc(v.desde || "") + '"></label>' +
        '<label class="tl-campo"><span>Hasta (incluido, hasta las 23:59)</span><input name="hasta" type="date" value="' + esc(v.hasta || "") + '"></label></div>' +
        '<div class="tl-oferta-prev" aria-live="polite"></div>' +
        '<label class="tl-opcion"><input type="checkbox" name="activo"' + (!/^no$/i.test(v.activo || "") ? " checked" : "") + "><span><strong>Encendida</strong><small>Apágala para quitar la oferta de la página al instante, sin borrarla.</small></span></label>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (o ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">' + (o ? "Guardar" : "Publicar oferta") + "</button></div></form>",
    });
    const f = m.el.querySelector("form");
    const prev = f.querySelector(".tl-oferta-prev");
    const marcarPct = () => f.querySelectorAll("[data-pct]").forEach((b) => b.classList.toggle("is-activo", +b.dataset.pct === Math.round(num(f.porcentaje.value))));
    function verPrev() {
      marcarPct();
      const p = productos.find((x) => x.slug === f.producto.value);
      const pct = Math.round(num(f.porcentaje.value));
      if (!p || !(pct > 0 && pct <= 90)) { prev.innerHTML = ""; return; }
      const ops = (p.opciones || []).filter((x) => num(x.price) > 0).slice(0, 4);
      const t = { desde: f.desde.value, hasta: f.hasta.value };
      prev.innerHTML = '<strong>' + esc(p.nombre) + " −" + pct + "%</strong>" +
        '<span class="tl-oferta-prev-lin">' + ops.map((x) => esc(x.label) + ": <s>" + esc(plata(num(x.price))) + "</s> <b>" + esc(plata(precioOferta(num(x.price), pct))) + "</b>").join("<br>") + "</span>" +
        '<small>' + esc(vigenciaOferta(t)) + (p.visible ? "" : " · Ojo: el producto está oculto en la vitrina.") + "</small>";
    }
    f.addEventListener("click", (e) => {
      const bp = e.target.closest("[data-pct]");
      if (bp) { f.porcentaje.value = bp.dataset.pct; verPrev(); return; }
      const bd = e.target.closest("[data-dur]");
      if (bd) {
        f.querySelectorAll("[data-dur]").forEach((x) => x.classList.toggle("is-activo", x === bd));
        const d = DURACIONES_OFERTA.find((x) => x[0] === bd.dataset.dur);
        if (d && d[2]) { const r = d[2](); f.desde.value = r[0]; f.hasta.value = r[1]; }
        else f.hasta.focus();
        verPrev();
      }
    });
    f.addEventListener("input", (e) => {
      if (e.target.name === "desde" || e.target.name === "hasta") f.querySelectorAll("[data-dur]").forEach((x) => x.classList.toggle("is-activo", x.dataset.dur === "fechas"));
      verPrev();
    });
    f.addEventListener("change", verPrev);
    verPrev();
    const guardarTodo = (filas) => api.guardarContenido("ofertas", filas);
    const borrar = f.querySelector("[data-acc=borrar]");
    if (borrar) borrar.addEventListener("click", async () => {
      if (!(await confirmar("Eliminar oferta", "Se eliminará la oferta de «" + (o.nombre || "este producto") + "». El producto vuelve a su precio normal en la página.", "Eliminar"))) return;
      try { await guardarTodo(ofertas.filter((x) => x.id !== o.id)); toast("Oferta eliminada"); m.cerrar(); alGuardar(); }
      catch (ex) { toast(errMsg(ex), true); }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const falla = (t) => { err.textContent = t; err.hidden = false; };
      const p = productos.find((x) => x.slug === d.producto);
      const pct = Math.round(num(d.porcentaje));
      if (!p) return falla("Elige el producto que quieres poner en oferta.");
      if (!(pct > 0)) return falla("Escribe el porcentaje de descuento.");
      if (pct > 90) return falla("El descuento no puede ser mayor a 90%.");
      if (!esIso(d.desde) || !esIso(d.hasta)) return falla("Indica desde y hasta qué día dura la oferta.");
      if (d.hasta < d.desde) return falla("La fecha «hasta» es anterior a «desde».");
      if (d.hasta < hoyIso()) return falla("La fecha «hasta» ya pasó. Elige hoy o un día futuro.");
      const fila = { id: o ? o.id : "o" + Date.now().toString(36), producto: p.slug, nombre: p.nombre, porcentaje: pct, desde: d.desde, hasta: d.hasta, activo: f.activo.checked ? "si" : "no", creado: (o && o.creado) || new Date().toISOString() };
      const choca = ofertas.find((x) => x.id !== fila.id && x.producto === p.slug && !/^no$/i.test(x.activo || "") && fila.activo === "si" && !(x.hasta < fila.desde || x.desde > fila.hasta));
      if (choca && !(await confirmar("Ya hay otra oferta", "«" + p.nombre + "» ya tiene una oferta de " + choca.porcentaje + "% en esas fechas. Si ambas coinciden, en la página se aplica la mayor. ¿Guardar igual?", "Guardar igual"))) return;
      const filas = o ? ofertas.map((x) => (x.id === o.id ? fila : x)) : [fila].concat(ofertas);
      try {
        await conBoton(f.querySelector("[type=submit]"), () => guardarTodo(filas));
        toast(o ? "Oferta guardada" : "Oferta publicada: " + p.nombre + " −" + pct + "%");
        m.cerrar(); alGuardar();
      } catch (ex) { falla(errMsg(ex)); }
    });
  }

  /* ------------------------------------------------------------------
     PÁGINA WEB · Cupones de descuento (misma pestaña que las ofertas)
     ------------------------------------------------------------------ */
  function estadoCupon(c, usos) {
    const h = hoyIso();
    if (!c.activo) return ["Apagado", "off"];
    if (c.hasta && c.hasta < h) return ["Vencido", "off"];
    if (c.usos_max && usos >= c.usos_max) return ["Agotado", "off"];
    if (c.desde && c.desde > h) return ["Programado", "prog"];
    return ["Activo", "ok"];
  }
  async function vistaCupones(main, vigente) {
    const [cuponesLeidos, usados, productos, catFilas, ofertasLeidas] = await Promise.all([
      api.listar("cupones", { orden: ["-creado"] }).catch(() => null),
      api.listar("pedidos", { filtros: [["cupon", "neq", ""]] }).catch(() => []),
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
      api.leerContenido("ofertas").catch(() => null),
    ]);
    if (!vigente()) return;
    if (catFilas) cargarCategorias(catFilas);
    const ofertas = (ofertasLeidas || []).filter((o) => o && o.producto);
    const sinTablaCupones = cuponesLeidos === null;
    const cupones = cuponesLeidos || [];
    const usos = {};
    usados.filter((p) => p.cupon && p.estado !== "cancelado").forEach((p) => {
      const u = usos[p.cupon] || (usos[p.cupon] = { n: 0, desc: 0 });
      u.n++; u.desc += p.descuento || 0;
    });
    const activos = cupones.filter((c) => estadoCupon(c, (usos[c.codigo] || {}).n || 0)[1] === "ok").length;
    const totalUsos = Object.keys(usos).reduce((s, k) => s + usos[k].n, 0);
    const totalDesc = Object.keys(usos).reduce((s, k) => s + usos[k].desc, 0);
    const vigencia = (c) => (c.desde || c.hasta) ? ((c.desde ? "desde " + fechaCorta(c.desde) : "") + (c.hasta ? " hasta " + fechaCorta(c.hasta) : "")).trim() : "Sin fecha de término";
    main.innerHTML =
      '<div class="tl-head"><div><h1>Cupones y ofertas</h1><p>Los descuentos de guscake.cl: <strong>ofertas</strong> en productos puntuales por tiempo limitado y <strong>cupones</strong> que el cliente escribe en la boleta.</p></div>' +
      '<div class="tl-head-acc"><button type="button" class="tl-btn tl-btn--oro" data-acc="nueva-oferta">' + IC.mas + "Nueva oferta</button>" +
      '<button type="button" class="tl-btn tl-btn--sec" data-acc="nuevo">' + IC.mas + "Nuevo cupón</button></div></div>" +
      '<nav class="tl-cp-saltos" aria-label="Ir a"><a href="#ofertas" data-salto="ofertas">🏷️ Ofertas por producto</a><a href="#cupones" data-salto="cupones">🎟️ Cupones de descuento</a></nav>' +
      seccionOfertas(ofertas, productos) +
      '<section class="tl-cp-sec" id="cupones"><div class="tl-cp-cab"><div><h2>Cupones de descuento</h2><p>Códigos que el cliente escribe en la boleta de guscake.cl para obtener un descuento. También puedes aplicarlos al anotar un pedido.</p></div></div>' +
      (sinTablaCupones ? '<div class="tl-aviso-error">Falta ejecutar el <strong>supabase.sql</strong> actualizado (paso 2 de la guía) para crear la tabla de cupones.</div></section>' :
      '<div class="tl-metricas">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Cupones activos</span><strong data-contar>' + activos + "</strong></div>" +
      '<div class="tl-metrica"><span>Veces usados</span><strong data-contar>' + totalUsos + "</strong></div>" +
      '<div class="tl-metrica"><span>Descuento entregado</span><strong data-contar>' + plata(totalDesc) + "</strong></div>" +
      '<div class="tl-metrica"><span>Total de cupones</span><strong data-contar>' + cupones.length + "</strong></div></div>" +
      (cupones.length ? '<ul class="tl-lista">' + cupones.map((c) => {
        const u = usos[c.codigo] || { n: 0, desc: 0 };
        const est = estadoCupon(c, u.n);
        return '<li class="tl-item tl-cupon' + (est[1] === "off" ? " is-off" : "") + '" data-id="' + c.id + '">' +
          '<span class="tl-cupon-ticket" aria-hidden="true"><b>' + (c.tipo === "monto" ? esc(plataCorta(c.valor)) : c.valor + "%") + "</b><small>dcto.</small></span>" +
          '<button type="button" class="tl-cupon-abrir" data-acc="editar" aria-label="Editar cupón ' + esc(c.codigo) + '">' +
          '<span class="tl-item-titulo"><span class="tl-cupon-cod">' + esc(c.codigo) + '</span><span class="tl-estado-cupon tl-estado-cupon--' + est[1] + '">' + est[0] + "</span></span>" +
          '<span class="tl-item-sub">' + esc([c.descripcion, vigencia(c), (c.minimo ? "compras desde " + plata(c.minimo) : ""), "usado " + u.n + (c.usos_max ? " de " + c.usos_max : "") + (u.n === 1 ? " vez" : " veces")].filter(Boolean).join(" · ")) + "</span></button>" +
          '<button type="button" class="tl-icono-btn" data-acc="copiar" aria-label="Copiar el código ' + esc(c.codigo) + '" title="Copiar código">' + IC.copiar + "</button>" +
          '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-k="activo"' + (c.activo ? " checked" : "") + "><span>" + (c.activo ? "Encendido" : "Apagado") + "</span></label></li>";
      }).join("") + "</ul>"
        : '<div class="tl-vacio tl-vacio--grande"><span class="tl-vacio-ico" aria-hidden="true">🎟️</span><strong>Aún no hay cupones</strong>Crea uno, por ejemplo <b>VERANO10</b> con 10% de descuento, y compártelo en tus redes.</div>') + "</section>");
    main.onclick = async (e) => {
      const salto = e.target.closest("[data-salto]");
      if (salto) { e.preventDefault(); const sec = document.getElementById(salto.dataset.salto); if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const lo = b.closest("[data-oferta]");
      const of = lo && ofertas.find((x) => x.id === lo.dataset.oferta);
      if (b.dataset.acc === "nueva-oferta") return formOferta(null, ofertas, productos, navegar);
      if (b.dataset.acc === "editar-oferta" && of) return formOferta(of, ofertas, productos, navegar);
      if (b.dataset.acc === "limpiar-ofertas") {
        const quedan = ofertas.filter((o) => estadoOferta(o)[0] !== "Terminada");
        if (!(await confirmar("Borrar ofertas terminadas", "Se borrarán " + (ofertas.length - quedan.length) + " ofertas cuya fecha ya pasó. Las demás no cambian.", "Borrar"))) return;
        try { await api.guardarContenido("ofertas", quedan); toast("Ofertas terminadas borradas"); navegar(); }
        catch (ex) { toast(errMsg(ex), true); }
        return;
      }
      if (b.dataset.acc === "nuevo" && sinTablaCupones) return toast("Falta ejecutar el supabase.sql actualizado (paso 2 de la guía).", true);
      const li = b.closest("[data-id]");
      const c = li && cupones.find((x) => String(x.id) === li.dataset.id);
      if (b.dataset.acc === "nuevo") return formCupon(null, 0, navegar);
      if (b.dataset.acc === "editar" && c) return formCupon(c, (usos[c.codigo] || {}).n || 0, navegar);
      if (b.dataset.acc === "copiar" && c) {
        try { await navigator.clipboard.writeText(c.codigo); toast("Código «" + c.codigo + "» copiado"); }
        catch (ex) { toast("No se pudo copiar. El código es " + c.codigo, true); }
      }
    };
    main.onchange = async (e) => {
      if (e.target.dataset.k === "oferta-activa") {
        const o = ofertas.find((x) => x.id === e.target.closest("[data-oferta]").dataset.oferta);
        const valor = e.target.checked;
        if (!o) return;
        e.target.disabled = true;
        const filas = ofertas.map((x) => (x === o ? Object.assign({}, x, { activo: valor ? "si" : "no" }) : x));
        try { await api.guardarContenido("ofertas", filas); toast("Oferta de «" + (o.nombre || "producto") + "» " + (valor ? "encendida" : "apagada: el producto vuelve a su precio normal")); navegar({ silencioso: true }); }
        catch (ex) { e.target.checked = !valor; e.target.disabled = false; toast(errMsg(ex), true); }
        return;
      }
      if (e.target.dataset.k !== "activo") return;
      const li = e.target.closest("[data-id]");
      const c = cupones.find((x) => String(x.id) === li.dataset.id);
      const valor = e.target.checked;
      e.target.disabled = true;
      try { await api.actualizar("cupones", c.id, { activo: valor }); c.activo = valor; toast("Cupón «" + c.codigo + "» " + (valor ? "encendido" : "apagado")); navegar(); }
      catch (ex) { e.target.checked = !valor; e.target.disabled = false; toast(errMsg(ex), true); }
    };
  }
  function formCupon(c, usos, alGuardar) {
    const v = c || { tipo: "porcentaje", valor: 10, minimo: 0, activo: true };
    const m = abrirModal({
      titulo: c ? "Cupón " + c.codigo : "Nuevo cupón",
      html: '<form class="tl-form" novalidate>' +
        '<div class="tl-campo"><span>Código *</span><div class="tl-dir-fila"><input name="codigo" class="tl-cupon-input" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ej.: VERANO10" value="' + esc(v.codigo || "") + '"' + (c ? " readonly" : "") + ">" +
        (c ? "" : '<button type="button" class="tl-btn tl-btn--sec" data-acc="generar">Generar</button>') + "</div>" +
        "<small>" + (c ? "El código no se puede cambiar" + (usos ? " (ya se usó " + usos + (usos === 1 ? " vez" : " veces") + ")" : "") + "." : "Letras, números, guion o guion bajo. Sin espacios.") + "</small></div>" +
        '<label class="tl-campo"><span>Descripción (solo para el equipo)</span><input name="descripcion" maxlength="120" placeholder="Ej.: Sorteo de Instagram" value="' + esc(v.descripcion || "") + '"></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Tipo de descuento</span><select name="tipo"><option value="porcentaje"' + (v.tipo !== "monto" ? " selected" : "") + '>Porcentaje (%)</option><option value="monto"' + (v.tipo === "monto" ? " selected" : "") + ">Monto fijo ($)</option></select></label>" +
        '<label class="tl-campo"><span data-valor-tit>' + (v.tipo === "monto" ? "Monto ($) *" : "Porcentaje (%) *") + '</span><input name="valor" type="number" inputmode="numeric" min="1" step="1" value="' + esc(v.valor || "") + '"></label></div>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Compra mínima ($)</span><input name="minimo" type="number" inputmode="numeric" min="0" step="1" placeholder="Sin mínimo" value="' + (v.minimo || "") + '"></label>' +
        '<label class="tl-campo"><span>Usos máximos</span><input name="usos_max" type="number" inputmode="numeric" min="1" step="1" placeholder="Sin límite" value="' + (v.usos_max || "") + '"></label></div>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Válido desde</span><input name="desde" type="date" value="' + esc(v.desde || "") + '"></label>' +
        '<label class="tl-campo"><span>Válido hasta</span><input name="hasta" type="date" value="' + esc(v.hasta || "") + '"></label></div>' +
        '<div class="tl-cupon-prev" aria-live="polite"></div>' +
        '<label class="tl-opcion"><input type="checkbox" name="activo"' + (v.activo ? " checked" : "") + "><span><strong>Encendido</strong><small>Apágalo para que deje de funcionar sin borrarlo.</small></span></label>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (c ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
    });
    const f = m.el.querySelector("form");
    const prev = f.querySelector(".tl-cupon-prev");
    const verPrev = () => {
      const tipo = f.tipo.value, val = Math.round(num(f.valor.value)), min = Math.round(num(f.minimo.value));
      f.querySelector("[data-valor-tit]").textContent = tipo === "monto" ? "Monto ($) *" : "Porcentaje (%) *";
      const cod = f.codigo.value.trim().toUpperCase() || "CÓDIGO";
      prev.innerHTML = val > 0 ? '<span class="tl-cupon-ticket"><b>' + (tipo === "monto" ? esc(plataCorta(val)) : val + "%") + '</b><small>dcto.</small></span><span>El cliente escribe <strong class="tl-cupon-cod">' + esc(cod) + "</strong> y recibe " +
        (tipo === "monto" ? plata(val) : val + "%") + " de descuento" + (min ? " en compras desde " + plata(min) : "") + ".</span>" : "";
    };
    f.addEventListener("input", (e) => { if (e.target.name === "codigo") { const p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase().replace(/\s+/g, ""); try { e.target.setSelectionRange(p, p); } catch (x) { /* */ } } verPrev(); });
    f.tipo.addEventListener("change", verPrev);
    verPrev();
    const gen = f.querySelector("[data-acc=generar]");
    if (gen) gen.addEventListener("click", () => {
      const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let s = "GUS";
      for (let k = 0; k < 5; k++) s += abc[Math.floor(Math.random() * abc.length)];
      f.codigo.value = s; verPrev();
    });
    const borrar = f.querySelector("[data-acc=borrar]");
    if (borrar) borrar.addEventListener("click", async () => {
      if (!(await confirmar("Eliminar cupón", "Se eliminará el cupón «" + c.codigo + "». Los pedidos que ya lo usaron no cambian.", "Eliminar"))) return;
      try { await api.borrar("cupones", c.id); toast("Cupón eliminado"); m.cerrar(); alGuardar(); }
      catch (ex) { toast(errMsg(ex), true); }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = {
        descripcion: d.descripcion.trim(), tipo: d.tipo === "monto" ? "monto" : "porcentaje",
        valor: Math.round(num(d.valor)), minimo: Math.max(0, Math.round(num(d.minimo))),
        usos_max: d.usos_max ? Math.max(1, Math.round(num(d.usos_max))) : null,
        desde: d.desde || null, hasta: d.hasta || null, activo: !!f.activo.checked,
      };
      const codigo = d.codigo.trim().toUpperCase();
      const falla = (t) => { err.textContent = t; err.hidden = false; };
      if (!c && !/^[A-Z0-9_-]{3,30}$/.test(codigo)) return falla("El código debe tener entre 3 y 30 letras o números, sin espacios.");
      if (!(fila.valor > 0)) return falla("Escribe el valor del descuento.");
      if (fila.tipo === "porcentaje" && fila.valor > 90) return falla("El porcentaje no puede ser mayor a 90%.");
      if (fila.desde && fila.hasta && fila.hasta < fila.desde) return falla("La fecha «hasta» es anterior a «desde».");
      try {
        await conBoton(f.querySelector("[type=submit]"), () => (c ? api.actualizar("cupones", c.id, fila) : api.crear("cupones", Object.assign({ codigo }, fila))));
        cacheCatalogo = null;
        toast(c ? "Cupón guardado" : "Cupón «" + codigo + "» creado");
        m.cerrar(); alGuardar();
      } catch (ex) {
        falla(ex && ex.code === "23505" ? "Ya existe un cupón con ese código." : /cupones/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." : errMsg(ex));
      }
    });
  }

  /* ------------------------------------------------------------------
     PÁGINA WEB · Días bloqueados (no se reciben pedidos)
     ------------------------------------------------------------------ */
  // Feriados de fecha fija en Chile (para sugerirlos con un toque en Inicio).
  const FERIADOS = [["01-01", "Año Nuevo"], ["05-01", "Día del Trabajo"], ["05-21", "Glorias Navales"], ["08-15", "Asunción de la Virgen"],
    ["09-18", "Fiestas Patrias"], ["09-19", "Glorias del Ejército"], ["11-01", "Día de Todos los Santos"], ["12-08", "Inmaculada Concepción"], ["12-25", "Navidad"]];
  const finBloq = (b) => (esIso(b.hasta) && b.hasta >= b.desde ? b.hasta : b.desde);
  const rangoBloq = (b) => (finBloq(b) === b.desde ? fechaLarga(b.desde) : fechaCorta(b.desde) + " al " + fechaCorta(finBloq(b)));
  async function guardarBloqueos(filas) {
    try { await api.guardarContenido("bloqueos", filas); }
    catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
    cacheCatalogo = null;
  }
  // Ventana para bloquear (o editar el bloqueo de) uno o varios días. i = posición en «filas» o null si es nuevo.
  function formBloqueo(filas, i, desde, alGuardar) {
    const b = i === null ? { desde: desde || "", hasta: "", motivo: "", activo: "si" } : filas[i];
    const hIso = hoyIso();
    const feriado = (f) => { const x = FERIADOS.find(([md]) => String(f).slice(5) === md); return x ? x[1] : ""; };
    const motivos = ["Vacaciones", "Feriado", "Agenda llena", "Evento privado"];
    const m = abrirModal({
      titulo: i === null ? "Bloquear " + (desde ? fechaLarga(desde) : "días") : "Editar bloqueo",
      html: '<form class="tl-form" novalidate>' +
        '<p class="tl-ayuda-hoja" style="margin:0">Ese día no se podrá elegir al encargar en guscake.cl (boleta, Arma tu torta y Banquetería). Desde el panel sí puedes anotar pedidos (te avisa).</p>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Desde *</span><input name="desde" type="date" min="' + hIso + '" value="' + esc(b.desde || "") + '"></label>' +
        '<label class="tl-campo"><span>Hasta</span><input name="hasta" type="date" value="' + esc(b.hasta || "") + '"><small>Vacío = solo ese día.</small></label></div>' +
        '<label class="tl-campo"><span>Motivo</span><input name="motivo" maxlength="60" placeholder="Ej.: Vacaciones" value="' + esc(b.motivo || (i === null ? feriado(desde) : "")) + '"><small>El cliente lo ve: «Ese día no recibimos pedidos (Vacaciones)».</small></label>' +
        '<div class="tl-chips">' + motivos.map((t) => '<button type="button" class="tl-chip" data-motivo="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones">' + (i !== null ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Desbloquear</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
        '<button type="submit" class="tl-btn tl-btn--pri">' + (i === null ? "🔒 Bloquear" : "Guardar") + "</button></div></form>",
    });
    const f = m.el.querySelector("form");
    f.addEventListener("click", (e) => { const c = e.target.closest("[data-motivo]"); if (c) f.motivo.value = c.dataset.motivo; });
    const borrar = f.querySelector("[data-acc=borrar]");
    if (borrar) borrar.addEventListener("click", async () => {
      try { const nuevas = filas.slice(); nuevas.splice(i, 1); await guardarBloqueos(nuevas); toast("Día desbloqueado: se puede encargar otra vez"); m.cerrar(); alGuardar(b.desde); }
      catch (ex) { toast(errMsg(ex), true); }
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      const falla = (t) => { err.textContent = t; err.hidden = false; };
      err.hidden = true;
      if (!esIso(d.desde)) return falla("Elige desde qué día.");
      if (d.hasta && d.hasta < d.desde) return falla("La fecha «hasta» es anterior a «desde».");
      const fila = { desde: d.desde, hasta: d.hasta && d.hasta !== d.desde ? d.hasta : "", motivo: d.motivo.trim(), activo: "si" };
      const nuevas = filas.slice();
      if (i === null) nuevas.push(fila); else nuevas[i] = fila;
      try {
        await conBoton(f.querySelector("[type=submit]"), () => guardarBloqueos(nuevas));
        toast(i === null ? rangoBloq(fila) + " bloqueado en guscake.cl" : "Bloqueo guardado");
        m.cerrar(); alGuardar(fila.desde);
      } catch (ex) { falla(errMsg(ex)); }
    });
  }

  /* ------------------------------------------------------------------
     RUTA DEL DÍA: los despachos ordenados para recorrerlos en el menor
     tiempo posible, respetando las horas comprometidas. Las distancias
     son estimadas (línea recta × factor de calles), sin servicios pagados.
     ------------------------------------------------------------------ */
  const ER = { fecha: null, salida: "", volver: false, horas: true, desde: "partida", aqui: null };
  const VEL_KMH = 28;          // velocidad promedio en ciudad
  const FACTOR_CALLES = 1.35;  // las calles no van en línea recta
  const MIN_PARADA = 5;        // minutos para entregar en cada parada
  const TOLERANCIA = 10;       // minutos de atraso aceptables
  const ANTES_MAX = 30;        // no llegar más de 30 min antes de la hora pedida

  function kmEntre(a, b) {
    if (!a || !b) return 0;
    const r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h)) * FACTOR_CALLES;
  }
  const minDeHora = (h) => { const x = String(h || "").split(":").map(Number); return x[0] * 60 + (x[1] || 0); };
  const horaDeMin = (m) => { const t = Math.round(m); return pad(Math.floor(t / 60) % 24) + ":" + pad(t % 60); };

  // Recorre las paradas en ese orden y calcula llegadas, km y atrasos.
  function simular(inicio, orden, salida, volver, horas) {
    let pos = inicio, t = salida, km = 0, atraso = 0;
    const llegadas = [];
    for (const p of orden) {
      const d = kmEntre(pos, p);
      km += d; t += (d / VEL_KMH) * 60;
      let espera = 0;
      if (horas && p.meta != null && t < p.meta - ANTES_MAX) { espera = p.meta - ANTES_MAX - t; t += espera; }
      const tarde = p.meta != null ? Math.max(0, t - (p.meta + TOLERANCIA)) : 0;
      atraso += tarde;
      llegadas.push({ llegada: t, tarde, espera, km: d });
      t += MIN_PARADA; pos = p;
    }
    if (volver && inicio && orden.length) { const d = kmEntre(pos, inicio); km += d; t += (d / VEL_KMH) * 60; }
    return { km, fin: t, atraso, llegadas, costo: km + (horas ? atraso * 2 : 0) };
  }

  // Busca el mejor orden: todas las combinaciones hasta 8 paradas; con más,
  // vecino más cercano y mejoras sucesivas (2-opt).
  function optimizar(inicio, paradas, salida, volver, horas) {
    const n = paradas.length;
    if (n <= 1) return paradas.slice();
    const costo = (o) => simular(inicio, o, salida, volver, horas).costo;
    if (n <= 8) {
      let mejor = null, mejorCosto = Infinity;
      const usado = new Array(n).fill(false), act = [];
      (function probar() {
        if (act.length === n) { const c = costo(act); if (c < mejorCosto) { mejorCosto = c; mejor = act.slice(); } return; }
        for (let i = 0; i < n; i++) {
          if (usado[i]) continue;
          usado[i] = true; act.push(paradas[i]); probar(); act.pop(); usado[i] = false;
        }
      })();
      return mejor;
    }
    const cercano = [];
    const quedan = paradas.slice();
    let pos = inicio || quedan[0];
    while (quedan.length) {
      let k = 0;
      quedan.forEach((p, i) => { if (kmEntre(pos, p) < kmEntre(pos, quedan[k])) k = i; });
      pos = quedan.splice(k, 1)[0]; cercano.push(pos);
    }
    const porHora = paradas.slice().sort((a, b) => (a.meta == null ? 9999 : a.meta) - (b.meta == null ? 9999 : b.meta));
    let orden = costo(cercano) <= costo(porHora) ? cercano : porHora;
    let actual = costo(orden);
    for (let vuelta = 0, mejoro = true; mejoro && vuelta < 60; vuelta++) {
      mejoro = false;
      for (let i = 0; i < n - 1; i++) {
        for (let j = i + 1; j < n; j++) {
          const prueba = orden.slice(0, i).concat(orden.slice(i, j + 1).reverse(), orden.slice(j + 1));
          const c = costo(prueba);
          if (c + 0.001 < actual) { orden = prueba; actual = c; mejoro = true; }
        }
      }
    }
    return orden;
  }

  const coord = (p) => p.lat + "," + p.lng;
  const enlaceGoogleIr = (p) => "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + coord(p);
  const enlaceAppleIr = (p) => "https://maps.apple.com/?daddr=" + coord(p) + "&dirflg=d";
  // Google Maps acepta hasta 9 paradas intermedias por enlace: si hay más, se divide en tramos.
  function tramosGoogle(inicio, orden, volver) {
    const pts = orden.map(coord);
    if (volver && inicio) pts.push(coord(inicio));
    const tramos = [];
    let origen = inicio ? coord(inicio) : "";
    for (let i = 0; i < pts.length; i += 10) {
      const g = pts.slice(i, i + 10);
      tramos.push({
        desde: i + 1, hasta: Math.min(i + g.length, orden.length),
        url: "https://www.google.com/maps/dir/?api=1&travelmode=driving" + (origen ? "&origin=" + origen : "") +
          "&destination=" + g[g.length - 1] + (g.length > 1 ? "&waypoints=" + encodeURIComponent(g.slice(0, -1).join("|")) : ""),
      });
      origen = g[g.length - 1];
    }
    return tramos;
  }

  async function vistaRuta(main, vigente) {
    if (!ER.fecha) ER.fecha = hoyIso();
    const pedidos = await api.listar("pedidos", { filtros: [["fecha_entrega", "eq", ER.fecha], ["entrega", "eq", "delivery"]], orden: ["hora_entrega"] });
    if (!vigente()) return;
    const vivos = pedidos.filter((p) => p.estado !== "cancelado");
    const pendientes = vivos.filter((p) => p.estado !== "entregado" && p.lat != null && p.lng != null).map((p) => Object.assign({}, p, { meta: p.hora_entrega ? minDeHora(p.hora_entrega) : null }));
    const sinUbicacion = vivos.filter((p) => p.estado !== "entregado" && (p.lat == null || p.lng == null));
    const entregados = vivos.filter((p) => p.estado === "entregado");
    const aj = S.ajustes || {};
    const partida = aj.partida_lat != null ? { lat: aj.partida_lat, lng: aj.partida_lng } : null;
    const esHoy = ER.fecha === hoyIso();
    let mapa = null;
    alSalirVista = () => { if (mapa) { mapa.remove(); mapa = null; } };

    function salidaPorDefecto() {
      if (esHoy) { const d = new Date(); return horaDeMin(Math.ceil((d.getHours() * 60 + d.getMinutes()) / 5) * 5); }
      const metas = pendientes.map((p) => p.meta).filter((m) => m != null);
      return metas.length ? horaDeMin(Math.max(6 * 60, Math.min.apply(null, metas) - 45)) : "10:00";
    }
    if (!ER.salida) ER.salida = salidaPorDefecto();

    function pintar() {
      const inicio = ER.desde === "aqui" && ER.aqui ? ER.aqui : partida;
      const salida = minDeHora(ER.salida);
      const orden = optimizar(inicio, pendientes, salida, ER.volver && !!partida, ER.horas);
      const sim = simular(inicio, orden, salida, ER.volver && !!partida, ER.horas);
      const tramos = orden.length ? tramosGoogle(inicio, orden, ER.volver && !!partida) : [];
      const sig = orden[0];
      const botonesIr = (p) =>
        '<a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceWaze(p)) + '">Waze</a>' +
        '<a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceGoogleIr(p)) + '">Google Maps</a>' +
        '<a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceAppleIr(p)) + '">Mapas</a>';
      const cobro = (p) => (pagado(p) ? '<span class="tl-pago tl-pago--si">Pagado</span>' : saldo(p) ? '<span class="tl-pago tl-pago--no">Cobrar ' + plata(saldo(p)) + "</span>" : '<span class="tl-pago tl-pago--no">Pago pendiente</span>');

      main.innerHTML =
        '<div class="tl-head"><div><h1>Ruta del día</h1><p class="tl-cap">' + esc(fechaLarga(ER.fecha)) + " · " + pendientes.length + (pendientes.length === 1 ? " despacho por entregar" : " despachos por entregar") + "</p></div>" +
        '<a class="tl-btn tl-btn--sec" href="#/inicio">' + IC.izq + "Inicio</a></div>" +
        '<section class="tl-card tl-ruta-ctrl"><div class="tl-form">' +
        '<div class="tl-fila"><label class="tl-campo"><span>Día</span><input type="date" id="rt-fecha" value="' + esc(ER.fecha) + '"></label>' +
        '<label class="tl-campo"><span>Hora de salida</span><input type="time" id="rt-salida" value="' + esc(ER.salida) + '"></label></div>' +
        '<label class="tl-campo"><span>Partir desde</span><select id="rt-desde">' +
        '<option value="partida"' + (ER.desde === "partida" ? " selected" : "") + ">" + (partida ? "La pastelería" + (aj.partida_direccion ? " (" + esc(aj.partida_direccion) + ")" : "") : "La pastelería (falta guardarla en Ajustes)") + "</option>" +
        '<option value="aqui"' + (ER.desde === "aqui" ? " selected" : "") + ">Mi ubicación actual</option></select>" +
        "<small>Durante el reparto, elige «Mi ubicación actual» para recalcular lo que queda.</small></label>" +
        '<div class="tl-ruta-opciones"><label class="tl-switch"><input type="checkbox" id="rt-horas"' + (ER.horas ? " checked" : "") + "><span>Respetar las horas de entrega</span></label>" +
        (partida ? '<label class="tl-switch"><input type="checkbox" id="rt-volver"' + (ER.volver ? " checked" : "") + "><span>Volver a la pastelería al final</span></label>" : "") + "</div>" +
        (!partida ? '<div class="tl-aviso">Guarda la dirección de la pastelería en <a href="#/web/ajustes">Ajustes</a> para calcular la ruta desde ahí.</div>' : "") +
        "</div></section>" +
        (!orden.length
          ? '<div class="tl-vacio">' + (vivos.length ? "No quedan despachos por entregar este día con ubicación en el mapa." : "No hay despachos para este día.") + "</div>"
          : '<div class="tl-metricas">' +
            '<div class="tl-metrica tl-metrica--oscura"><span>Paradas</span><strong>' + orden.length + "</strong></div>" +
            '<div class="tl-metrica"><span>Distancia aprox.</span><strong>' + dec(Math.round(sim.km * 10) / 10) + " km</strong></div>" +
            '<div class="tl-metrica"><span>Duración aprox.</span><strong>' + (sim.fin - salida >= 60 ? Math.floor((sim.fin - salida) / 60) + " h " : "") + Math.round((sim.fin - salida) % 60) + " min</strong></div>" +
            '<div class="tl-metrica"><span>Terminas cerca de</span><strong>' + horaDeMin(sim.fin) + "</strong></div></div>" +
            (sim.atraso > 0 ? '<div class="tl-aviso-error">Con esta salida no se alcanzan todas las horas comprometidas (marcadas en rojo). Prueba saliendo más temprano.</div>' : "") +
            '<section class="tl-card tl-ruta-sig"><span class="tl-ruta-sig-et">Siguiente parada</span>' +
            '<div class="tl-ruta-sig-tit"><b class="tl-num-parada">1</b><span><strong>' + esc(sig.cliente) + "</strong> · " + esc(sig.direccion || "") + "</span></div>" +
            '<div class="tl-ruta-btns">' + botonesIr(sig) + (sig.telefono ? '<a class="tl-btn tl-btn--sec tl-btn--sm" href="tel:' + esc(sig.telefono.replace(/[^\d+]/g, "")) + '">' + IC.tel + "Llamar</a>" : "") + "</div></section>" +
            '<section class="tl-card"><h2>Ruta completa</h2>' +
            '<div class="tl-ruta-btns">' + tramos.map((t) => '<a class="tl-btn tl-btn--oro tl-btn--sm" target="_blank" rel="noopener" href="' + esc(t.url) + '">Abrir en Google Maps' + (tramos.length > 1 ? " · paradas " + t.desde + "–" + t.hasta : "") + "</a>").join("") +
            '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="compartir">Compartir ruta</button></div>' +
            '<small class="tl-ayuda-hoja" style="display:block;margin:8px 0 0">Google Maps abre todas las paradas en orden. Waze y Mapas de iPhone navegan a un destino a la vez: usa los botones de cada parada.</small>' +
            '<div class="tl-mapa tl-mapa--ruta" id="rt-mapa"></div></section>' +
            '<ol class="tl-lista tl-ruta-lista">' + orden.map((p, i) => {
              const l = sim.llegadas[i];
              return '<li class="tl-item tl-ruta-item" data-id="' + p.id + '"><b class="tl-num-parada">' + (i + 1) + "</b>" +
                '<div class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) + " · " + esc(p.producto) + "</span>" +
                '<span class="tl-item-sub">' + esc(p.direccion || "") + "</span>" +
                '<span class="tl-ruta-hora' + (l.tarde > 0 ? " es-tarde" : "") + '">Llegas ~' + horaDeMin(l.llegada) + (p.meta != null ? " · comprometido " + hora(p.hora_entrega) : "") +
                (l.tarde > 0 ? " · ~" + Math.round(l.tarde) + " min tarde" : "") + (l.espera > 1 ? " · esperas " + Math.round(l.espera) + " min" : "") + "</span>" +
                cobro(p) +
                '<div class="tl-ruta-btns">' + botonesIr(p) + (p.telefono ? '<a class="tl-btn tl-btn--sec tl-btn--sm" href="tel:' + esc(p.telefono.replace(/[^\d+]/g, "")) + '">Llamar</a>' : "") +
                '<button type="button" class="tl-btn tl-btn--pri tl-btn--sm" data-acc="entregado">✓ Entregado</button></div></div></li>';
            }).join("") + "</ol>") +
        (sinUbicacion.length ? '<section class="tl-card"><h2>Sin ubicación en el mapa (' + sinUbicacion.length + ")</h2>" +
          '<p class="tl-ayuda-hoja" style="margin:0 0 8px">Edita estos pedidos y pulsa «Ubicar» para sumarlos a la ruta.</p><ul class="tl-lista">' +
          sinUbicacion.map((p) => '<li class="tl-item"><div class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) + " · " + esc(p.producto) + '</span><span class="tl-item-sub">' + esc(p.direccion || "Sin dirección") + "</span></div></li>").join("") + "</ul></section>" : "") +
        (entregados.length ? '<p class="tl-ayuda-hoja" style="margin-top:16px">✓ Ya entregados hoy: ' + entregados.map((p) => esc(p.cliente)).join(", ") + ".</p>" : "");

      // Mapa con las paradas numeradas
      if (mapa) { mapa.remove(); mapa = null; }
      const el = document.getElementById("rt-mapa");
      if (el && window.L) {
        mapa = window.L.map(el, { scrollWheelZoom: false });
        window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", referrerPolicy: "strict-origin-when-cross-origin" }).addTo(mapa);
        const puntos = [];
        if (inicio) {
          puntos.push([inicio.lat, inicio.lng]);
          window.L.marker([inicio.lat, inicio.lng], { icon: window.L.divIcon({ className: "tl-pin-casa", html: "<span>" + (ER.desde === "aqui" && ER.aqui ? "📍" : "🏠") + "</span>", iconSize: [34, 34], iconAnchor: [17, 17] }), keyboard: false }).addTo(mapa);
        }
        orden.forEach((p, i) => {
          puntos.push([p.lat, p.lng]);
          window.L.marker([p.lat, p.lng], { icon: window.L.divIcon({ className: "tl-pin-num" + (sim.llegadas[i].tarde > 0 ? " es-tarde" : ""), html: "<span>" + (i + 1) + "</span>", iconSize: [32, 32], iconAnchor: [16, 16] }), title: p.cliente })
            .bindPopup("<b>" + (i + 1) + ". " + esc(p.cliente) + "</b><br>" + esc(p.direccion || "")).addTo(mapa);
        });
        const linea = puntos.slice();
        if (ER.volver && partida && inicio) linea.push([inicio.lat, inicio.lng]);
        if (linea.length > 1) window.L.polyline(linea, { color: "#B8862F", weight: 3, dashArray: "6 8", opacity: 0.9 }).addTo(mapa);
        if (puntos.length > 1) mapa.fitBounds(puntos, { padding: [30, 30] }); else mapa.setView(puntos[0], 15);
        setTimeout(() => { if (mapa) mapa.invalidateSize(); }, 300);
      }
      main.__ruta = { orden, sim, tramos };
    }
    pintar();

    main.onchange = (e) => {
      const id = e.target.id;
      if (id === "rt-fecha") { if (e.target.value) { ER.fecha = e.target.value; ER.salida = ""; navegar(); } return; }
      if (id === "rt-salida") { if (e.target.value) { ER.salida = e.target.value; pintar(); } return; }
      if (id === "rt-horas") { ER.horas = e.target.checked; return pintar(); }
      if (id === "rt-volver") { ER.volver = e.target.checked; return pintar(); }
      if (id === "rt-desde") {
        if (e.target.value === "partida") { ER.desde = "partida"; return pintar(); }
        if (!navigator.geolocation) { toast("Este dispositivo no permite obtener la ubicación.", true); e.target.value = "partida"; return; }
        toast("Buscando tu ubicación…");
        navigator.geolocation.getCurrentPosition((pos) => {
          ER.desde = "aqui"; ER.aqui = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (esHoy) ER.salida = salidaPorDefecto();
          pintar();
        }, () => {
          toast("No se pudo obtener tu ubicación. Revisa que el permiso de ubicación esté activado.", true);
          ER.desde = "partida"; pintar();
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
      }
    };
    main.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "entregado") {
        const id = b.closest("[data-id]").dataset.id;
        try {
          await conBoton(b, () => api.actualizar("pedidos", Number(id), { estado: "entregado" }));
          toast("Marcado como entregado");
          navegar();
        } catch (ex) { toast(errMsg(ex), true); }
      }
      if (b.dataset.acc === "compartir") {
        const r = main.__ruta;
        const texto = "Ruta GusCake · " + fechaLarga(ER.fecha) + "\n" +
          r.orden.map((p, i) => (i + 1) + ". " + (p.hora_entrega ? hora(p.hora_entrega) + " " : "") + p.cliente + " — " + (p.direccion || "") +
            (p.telefono ? " — " + p.telefono : "") + (pagado(p) ? "" : saldo(p) ? " — Cobrar " + plata(saldo(p)) : " — Pago pendiente")).join("\n") +
          "\n\nGoogle Maps: " + r.tramos.map((t) => t.url).join("\n");
        try {
          if (navigator.share) await navigator.share({ title: "Ruta GusCake", text: texto });
          else { await navigator.clipboard.writeText(texto); toast("Ruta copiada: pégala en WhatsApp"); }
        } catch (ex) { if (ex && ex.name !== "AbortError") toast("No se pudo compartir la ruta.", true); }
      }
    };
  }

  /* ------------------------------------------------------------------
     GASTOS
     ------------------------------------------------------------------ */
  const CATEGORIAS = ["Insumos", "Envases y cajas", "Gas, luz y agua", "Arriendo", "Transporte y delivery", "Publicidad", "Equipamiento", "Sueldos y ayudantes", "Impuestos y trámites", "Otros"];
  const EG = { y: new Date().getFullYear(), m: new Date().getMonth() };

  async function vistaGastos(main, vigente) {
    // Mes elegido + los 5 anteriores, en una sola consulta (para el gráfico de 6 meses).
    const desde6 = new Date(EG.y, EG.m - 5, 1);
    const todos = await api.listar("gastos", { filtros: [["fecha", "gte", primerDia(desde6.getFullYear(), desde6.getMonth())], ["fecha", "lte", ultimoDia(EG.y, EG.m)]], orden: ["-fecha", "-creado"] });
    if (!vigente()) return;
    const mesDe = (g) => { const d = desdeIso(g.fecha); return d.getFullYear() * 12 + d.getMonth(); };
    const clave = EG.y * 12 + EG.m;
    const gastos = todos.filter((g) => mesDe(g) === clave);
    const total = gastos.reduce((s, g) => s + (g.monto || 0), 0);
    // Totales de los últimos 6 meses (el último es el elegido).
    const meses = Array.from({ length: 6 }, (_, k) => {
      const d = new Date(EG.y, EG.m - 5 + k, 1);
      const c = d.getFullYear() * 12 + d.getMonth();
      return { y: d.getFullYear(), m: d.getMonth(), total: todos.filter((g) => mesDe(g) === c).reduce((s, g) => s + (g.monto || 0), 0) };
    });
    const anterior = meses[4].total;
    const conDatos = meses.slice(0, 5).filter((x) => x.total > 0);
    const promedio = conDatos.length ? Math.round(conDatos.reduce((s, x) => s + x.total, 0) / conDatos.length) : 0;
    const porCat = {};
    gastos.forEach((g) => { porCat[g.categoria] = (porCat[g.categoria] || 0) + (g.monto || 0); });
    const cats = Object.keys(porCat).sort((a, b) => porCat[b] - porCat[a]);
    const max = cats.length ? porCat[cats[0]] : 0;
    const mesCorto = (x) => new Date(x.y, x.m, 1).toLocaleDateString("es-CL", { month: "short" }).replace(".", "");

    // Comparación con el mes anterior: flecha + texto (nunca solo el color).
    let comparacion = "";
    if (total > 0 && anterior > 0) {
      const dif = Math.round(((total - anterior) / anterior) * 100);
      comparacion = dif === 0 ? '<span class="tl-gx-delta">Igual que ' + esc(mesNombre(meses[4].y, meses[4].m).split(" ")[0]) + "</span>"
        : '<span class="tl-gx-delta tl-gx-delta--' + (dif > 0 ? "sube" : "baja") + '">' + (dif > 0 ? "▲ " : "▼ ") + Math.abs(dif) + "% " + (dif > 0 ? "más" : "menos") + " que " + esc(mesNombre(meses[4].y, meses[4].m).split(" ")[0]) + "</span>";
    } else if (total > 0) comparacion = '<span class="tl-gx-delta">Sin gastos el mes anterior</span>';

    // Columnas de 6 meses: el mes elegido en dorado, los demás atenuados.
    const maxMes = Math.max(1, ...meses.map((x) => x.total));
    const columnas = meses.map((x, k) => {
      const alto = x.total > 0 ? Math.max(4, (x.total / maxMes) * 100) : 0;
      const sel = k === 5;
      const etiqueta = mesNombre(x.y, x.m) + ": " + plata(x.total);
      return '<button type="button" class="tl-gx-col' + (sel ? " is-sel" : "") + '" data-acc="ir-mes" data-y="' + x.y + '" data-m="' + x.m + '" aria-label="' + esc(etiqueta) + '" data-tip="' + esc(etiqueta) + '">' +
        '<span class="tl-gx-col-valor">' + (x.total > 0 ? esc(plataCorta(x.total)) : "") + "</span>" +
        '<span class="tl-gx-col-pista"><i style="height:' + alto.toFixed(1) + '%"></i></span>' +
        '<span class="tl-gx-col-mes">' + esc(mesCorto(x)) + "</span></button>";
    }).join("");
    const tablaMeses = '<table class="tl-sr"><caption>Gastos de los últimos 6 meses</caption><tr><th>Mes</th><th>Total</th></tr>' +
      meses.map((x) => "<tr><td>" + esc(mesNombre(x.y, x.m)) + "</td><td>" + plata(x.total) + "</td></tr>").join("") + "</table>";

    main.innerHTML =
      '<div class="tl-head"><div><h1>Gastos</h1><p>Lo que sale de la caja, mes a mes.</p></div>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo gasto</button></div>" +
      '<section class="tl-card tl-gx-resumen">' +
      '<div class="tl-gx-mes"><button type="button" class="tl-icono-btn" data-acc="ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
      '<div class="tl-gx-total"><span>' + esc(mesNombre(EG.y, EG.m)) + '</span><strong class="tl-num" id="gx-total">' + plata(total) + "</strong>" + comparacion + "</div>" +
      '<button type="button" class="tl-icono-btn" data-acc="sig" aria-label="Mes siguiente">' + IC.der + "</button></div>" +
      '<dl class="tl-gx-datos"><div><dt>Movimientos</dt><dd>' + gastos.length + "</dd></div>" +
      "<div><dt>Categoría principal</dt><dd>" + (cats.length ? esc(cats[0]) : "—") + "</dd></div>" +
      "<div><dt>Promedio 5 meses previos</dt><dd>" + (promedio ? plata(promedio) : "—") + "</dd></div></dl>" +
      "</section>" +
      '<div class="tl-dos tl-gx-dos">' +
      '<section class="tl-card"><h2>Por categoría</h2>' +
      (cats.length ? '<ul class="tl-gx-cats">' + cats.map((c) => {
        const pct = total ? Math.round((porCat[c] / total) * 100) : 0;
        return '<li data-tip="' + esc(c + ": " + plata(porCat[c]) + " (" + pct + "%)") + '"><div class="tl-gx-cat-txt"><span>' + esc(c) + "</span><strong>" + plata(porCat[c]) + "</strong><em>" + pct + "%</em></div>" +
          '<span class="tl-gx-barra"><i style="width:' + Math.max(2, (porCat[c] / max) * 100).toFixed(1) + '%"></i></span></li>';
      }).join("") + "</ul>"
        : '<div class="tl-vacio">Sin gastos este mes.</div>') +
      "</section>" +
      '<section class="tl-card"><h2>Últimos 6 meses</h2><p class="tl-ayuda-hoja" style="margin:-4px 0 10px">Toca un mes para verlo.</p>' +
      '<div class="tl-gx-cols" role="group" aria-label="Gastos de los últimos 6 meses">' + columnas + "</div>" + tablaMeses +
      "</section></div>" +
      '<section class="tl-card tl-bloque-sep"><h2>Movimientos <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + gastos.length + ")</span></h2>" +
      (gastos.length ? '<ul class="tl-lista">' + gastos.map((g) => {
        const d = desdeIso(g.fecha);
        return '<li><button type="button" class="tl-item" data-acc="ver" data-id="' + g.id + '">' +
          '<span class="tl-fecha-chip"><b>' + d.getDate() + "</b><small>" + esc(d.toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" +
          '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(g.descripcion || g.categoria) + '</span><span class="tl-item-sub">' + esc(g.categoria) + "</span></span>" +
          '<span class="tl-item-der"><strong>' + plata(g.monto) + "</strong></span></button></li>";
      }).join("") + "</ul>" : '<div class="tl-vacio">No hay gastos registrados este mes.</div>') +
      "</section>";
    activarTooltips(main);
    main.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "ant" || a === "sig") {
        const d = new Date(EG.y, EG.m + (a === "sig" ? 1 : -1), 1);
        EG.y = d.getFullYear(); EG.m = d.getMonth();
        return navegar();
      }
      if (a === "ir-mes") { EG.y = +b.dataset.y; EG.m = +b.dataset.m; return navegar(); }
      const recargar = (fecha) => { if (fecha) { const d = desdeIso(fecha); EG.y = d.getFullYear(); EG.m = d.getMonth(); } navegar(); };
      if (a === "nuevo") return formGasto(null, recargar);
      if (a === "ver") { const g = gastos.find((x) => String(x.id) === b.dataset.id); if (g) formGasto(g, recargar); }
    };
  }

  // $1.250.000 → $1,3 M · $85.000 → $85 mil (etiquetas de las columnas)
  function plataCorta(n) {
    if (n >= 1e6) return "$" + dec(Math.round(n / 1e5) / 10) + " M";
    if (n >= 1e4) return "$" + Math.round(n / 1e3) + " mil";
    return plata(n);
  }

  // Tooltip para los gráficos: cualquier elemento con data-tip lo muestra al
  // pasar el mouse, al tocarlo o al llegar con el teclado.
  function activarTooltips(raiz) {
    if (raiz.__tips) return;   // una sola vez por contenedor
    raiz.__tips = true;
    let tip = document.getElementById("tl-tip");
    if (!tip) {
      tip = document.createElement("div");
      tip.id = "tl-tip";
      tip.className = "tl-tip";
      tip.setAttribute("role", "tooltip");
      document.body.appendChild(tip);
    }
    const mostrar = (el) => {
      tip.textContent = el.dataset.tip;
      tip.classList.add("is-visible");
      const r = el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      const x = Math.min(window.innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
      const y = r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8;
      tip.style.left = x + "px"; tip.style.top = y + "px";
    };
    const ocultar = () => tip.classList.remove("is-visible");
    raiz.addEventListener("pointerover", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrar(el); });
    raiz.addEventListener("pointerout", (e) => { if (e.target.closest("[data-tip]")) ocultar(); });
    raiz.addEventListener("focusin", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrar(el); });
    raiz.addEventListener("focusout", ocultar);
    window.addEventListener("scroll", ocultar, { passive: true, once: true });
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
      '<div class="tl-head"><div><h1>Mi perfil</h1><p class="tl-perfil-sub">' + esc(S.user.email) + " " + chipRol(S.perfil.rol) + "</p></div></div>" +
      '<ul class="tl-lista tl-nav-solo-movil-bloque" style="margin-bottom:14px">' +
      (tienePermiso("web") ? '<li><a class="tl-item tl-mas-item" href="#/web/ajustes">' + IC.ajustes.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Ajustes</span><span class="tl-item-sub">Cálculo, avisos de entregas y partida de la ruta</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" : "") +
      (esAdmin() ? '<li class="tl-mas-sep">' + iconoRol("admin") + "Administrador</li>" +
      '<li><a class="tl-item tl-mas-item tl-mas-item--admin" href="#/control">' + IC.control.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Panel de control</span><span class="tl-item-sub">Actividad del equipo y quién está conectado</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" +
      '<li><a class="tl-item tl-mas-item tl-mas-item--admin" href="#/control/usuarios">' + IC.usuarios.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Usuarios</span><span class="tl-item-sub">Quién puede entrar a Administración</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" : "") +
      "</ul>" +
      '<div class="tl-dos tl-dos--filas"><div>' +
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
      '<section class="tl-card" id="card-avisos"><h2>Avisos de entregas</h2>' +
      '<p class="tl-ayuda-hoja" style="margin:0 0 12px">Te avisamos antes de cada entrega pendiente. Cuándo, se elige en <a href="#/web/ajustes">Ajustes</a>.</p>' +
      ((S.ajustes && (S.ajustes.avisos_correos || []).length)
        ? '<div class="tl-aviso"><strong>Por correo:</strong> llegan a ' + S.ajustes.avisos_correos.map(esc).join(", ") + '. ' + (esAdmin() ? 'Se cambia en <a href="#/web/ajustes">Ajustes</a>.' : "Lo define el administrador.") + "</div>"
        : '<label class="tl-opcion"><input type="checkbox" id="av-correo"' + (p.aviso_correo === false ? "" : " checked") + '><span><strong>Por correo</strong><small>' + esc(S.user.email) + "</small></span></label>") +
      '<div id="av-push" class="tl-push"></div>' +
      '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" data-acc="probar-aviso" style="margin-top:10px">Enviar un aviso de prueba</button>' +
      '<small id="av-resultado" class="tl-av-resultado" hidden></small></section>' +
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
        const span = document.querySelector(".tl-top-nombre");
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
    prepararAvisos(main);
  }

  /* ------------------------------------------------------------------
     Notificaciones de entregas en este dispositivo (Web Push)
     ------------------------------------------------------------------ */
  const FN_AVISOS = "avisos-pedidos";
  const esIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const esInstalada = () => (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const pushCompatible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let swRegistro = null;
  function registrarSW() {
    if (!("serviceWorker" in navigator)) return Promise.resolve(null);
    if (!swRegistro) swRegistro = navigator.serviceWorker.register("sw.js").catch(() => null);
    return swRegistro;
  }
  const bytesB64u = (s) => {
    const t = String(s).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(t + "===".slice((t.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };
  function nombreDispositivo() {
    const ua = navigator.userAgent;
    return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || esIOS() ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Navegador";
  }
  const mensajeFuncion = (ex) => (ex && ex.message === "FUNCION_NO_INSTALADA"
    ? "Falta instalar la función «avisos-pedidos» en Supabase (guía, paso 13)."
    : errMsg(ex));

  function prepararAvisos(main) {
    const $push = main.querySelector("#av-push");
    const $res = main.querySelector("#av-resultado");
    if (!$push) return;
    let clave = null;
    // Se pide la clave antes: en iPhone el permiso debe pedirse apenas se toca el botón.
    if (pushCompatible() && api.funcion) api.funcion(FN_AVISOS, { accion: "clave" }).then((r) => { clave = r && r.clave; }).catch(() => {});

    async function suscripcionActual() {
      if (!pushCompatible()) return null;
      const reg = await navigator.serviceWorker.getRegistration();
      return reg ? reg.pushManager.getSubscription() : null;
    }
    async function pintar() {
      let html;
      if (!pushCompatible()) {
        html = esIOS() && !esInstalada()
          ? '<div class="tl-aviso"><strong>Notificaciones en iPhone:</strong> primero instala el panel. En Safari toca <strong>Compartir → Agregar a inicio</strong> y abre Administración desde ese ícono. Ahí aparecerá el botón para activarlas (iOS 16.4 o más nuevo).</div>'
          : '<div class="tl-aviso">Este navegador no permite notificaciones. Usa Chrome, Edge o Safari actualizados.</div>';
      } else if (Notification.permission === "denied") {
        html = '<div class="tl-aviso">Las notificaciones están <strong>bloqueadas</strong> en este dispositivo. ' +
          (esIOS() ? "Actívalas en Configuración → Notificaciones → GusCake." : "Actívalas en la configuración del sitio (candado junto a la dirección).") + "</div>";
      } else {
        const sub = await suscripcionActual().catch(() => null);
        html = sub
          ? '<div class="tl-push-ok"><span>✓ Notificaciones activadas en este ' + esc(nombreDispositivo()) + '</span><button type="button" class="tl-enlace" data-acc="push-off">Desactivar</button></div>'
          : '<button type="button" class="tl-btn tl-btn--oro tl-btn--full" data-acc="push-on">Activar notificaciones en este ' + esc(nombreDispositivo()) + "</button>";
      }
      $push.innerHTML = html;
    }
    pintar();
    registrarSW();

    const $avCorreo = main.querySelector("#av-correo");
    if ($avCorreo) $avCorreo.addEventListener("change", async (e) => {
      const valor = e.target.checked;
      try {
        await api.actualizar("perfiles", S.perfil.id, { aviso_correo: valor });
        S.perfil.aviso_correo = valor;
        toast(valor ? "Recibirás los avisos por correo" : "Ya no recibirás avisos por correo");
      } catch (ex) { e.target.checked = !valor; toast(errMsg(ex), true); }
    });

    main.querySelector("#card-avisos").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "push-on") {
        b.disabled = true;
        try {
          const permiso = await Notification.requestPermission();
          if (permiso !== "granted") { toast("No se dio permiso para mostrar notificaciones.", true); return pintar(); }
          await registrarSW();
          const reg = await navigator.serviceWorker.ready;
          if (!clave) clave = (await api.funcion(FN_AVISOS, { accion: "clave" })).clave;
          const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesB64u(clave) });
          const j = sub.toJSON();
          try { await api.crear("suscripciones_push", { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, dispositivo: nombreDispositivo() }); }
          catch (ex) { if (ex.code !== "23505") throw ex; }
          toast("Notificaciones activadas en este dispositivo");
        } catch (ex) { toast(mensajeFuncion(ex), true); }
        pintar();
      }
      if (b.dataset.acc === "push-off") {
        try {
          const sub = await suscripcionActual();
          if (sub) { await api.borrarDonde("suscripciones_push", "endpoint", sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
          toast("Notificaciones desactivadas en este dispositivo");
        } catch (ex) { toast(errMsg(ex), true); }
        pintar();
      }
      if (b.dataset.acc === "probar-aviso") {
        $res.hidden = true;
        try {
          const r = await conBoton(b, () => api.funcion(FN_AVISOS, { accion: "probar" }));
          const partes = [];
          if (r.correo === "ok") partes.push("✓ Correo enviado a " + ((r.para && r.para.length) ? r.para.join(", ") : S.user.email) + " (revisa también Spam).");
          else if (r.correo === "sin configurar") partes.push("✗ Correo: falta configurar el Gmail de la función (guía, paso 13).");
          else partes.push("✗ Correo: " + r.correo);
          if (r.push) partes.push("✓ Notificación enviada a " + r.push + (r.push === 1 ? " dispositivo." : " dispositivos."));
          else partes.push((r.pushErrores && r.pushErrores.length) ? "✗ Notificación: " + r.pushErrores[0] : "Sin notificaciones: no las has activado en ningún dispositivo.");
          $res.textContent = partes.join("\n");
          $res.hidden = false;
        } catch (ex) { toast(mensajeFuncion(ex), true); }
      }
    });
  }

  /* ------------------------------------------------------------------
     USUARIOS (solo admin): autorizar por correo, roles, acceso, eliminar
     ------------------------------------------------------------------ */
  const FN_USUARIOS = "gestionar-usuarios";
  function haceCuanto(t) {
    if (!t) return "nunca";
    const s = Math.round((Date.now() - new Date(t).getTime()) / 1000);
    if (s < 60) return "hace un momento";
    if (s < 3600) return "hace " + Math.round(s / 60) + " min";
    if (s < 86400) return "hace " + Math.round(s / 3600) + " h";
    if (s < 86400 * 7) { const d = Math.round(s / 86400); return "hace " + d + (d === 1 ? " día" : " días"); }
    return new Date(t).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
  }
  const horaCorta = (t) => new Date(t).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const errFuncion = (ex) => (ex && ex.message === "FUNCION_NO_INSTALADA")
    ? "Falta instalar la función «gestionar-usuarios» en Supabase (guía, paso 8)."
    : errMsg(ex);
  const rolTxt = (r) => (r === "admin" ? "Administrador" : "Usuario");
  const chipRol = (r) => '<span class="tl-rolchip tl-rolchip--' + (r === "admin" ? "admin" : "usuario") + '">' + iconoRol(r) + rolTxt(r) + "</span>";
  // Nivel de cada área (No / Solo ver / Ver y modificar), con atajos.
  const ATAJOS = [
    ["Todo", () => "editar"],
    ["Solo ver todo", () => "ver"],
    ["Ventas", (k) => (k === "pedidos" || k === "reportes" ? "editar" : "")],
    ["Cocina", (k) => (["pedidos", "costos", "gastos"].indexOf(k) > -1 ? "editar" : "")],
    ["Página web", (k) => (k === "productos" || k === "web" ? "editar" : "")],
  ];
  const opcionesNivel = (k) => (k === "reportes" ? [["", "No"], ["ver", "Ver"]] : [["", "No"], ["ver", "Solo ver"], ["editar", "Ver y modificar"]]);
  const htmlAreas = (p) =>
    '<div class="tl-campo tl-permisos tl-solo-usuario"><span>¿Qué podrá ver y modificar?</span>' +
    '<div class="tl-permisos-atajos"><small>Atajos:</small>' + ATAJOS.map(([n], i) => '<button type="button" class="tl-chip" data-atajo="' + i + '">' + esc(n) + "</button>").join("") + "</div>" +
    '<div class="tl-permisos-lista">' + AREAS.map(([k, n, d]) => {
      let nv = nivelDe(p, k);
      if (k === "reportes" && nv) nv = "ver";
      return '<div class="tl-perm"><div class="tl-perm-txt"><strong>' + esc(n) + "</strong><small>" + esc(d) + "</small></div>" +
        '<div class="tl-perm-nivel" role="radiogroup" aria-label="' + esc(n) + '">' + opcionesNivel(k).map(([v, t]) =>
          '<label><input type="radio" name="perm-' + k + '" value="' + v + '"' + (nv === v ? " checked" : "") + "><span>" + t + "</span></label>").join("") + "</div></div>";
    }).join("") + "</div>" +
    "<small>«Solo ver» deja revisar el área sin cambiar nada. Mi perfil está siempre disponible. El administrador puede todo, más el Panel de control.</small></div>";
  // Muestra u oculta lo que es solo para usuarios y activa los atajos.
  function enlazarAreas(form) {
    const sync = () => {
      const admin = (form.querySelector('[name="rol"]:checked') || form.rol).value === "admin";
      form.querySelectorAll(".tl-solo-usuario").forEach((x) => { x.hidden = admin; });
    };
    form.addEventListener("change", (e) => {
      if (e.target.name === "rol") sync();
      if (e.target.name === "con_horario") form.querySelector(".tl-horario-det").hidden = !e.target.checked;
    });
    form.addEventListener("click", (e) => {
      const b = e.target.closest("[data-atajo]");
      if (!b) return;
      const fn = ATAJOS[+b.dataset.atajo][1];
      AREAS.forEach(([k]) => {
        let v = fn(k);
        if (k === "reportes" && v) v = "ver";
        const x = form.querySelector('[name="perm-' + k + '"][value="' + v + '"]');
        if (x) x.checked = true;
      });
    });
    sync();
  }
  const leerAreas = (form) => {
    const l = [];
    AREAS.forEach(([k]) => {
      const x = form.querySelector('[name="perm-' + k + '"]:checked');
      const v = x ? x.value : "";
      if (v === "editar" || (k === "reportes" && v === "ver")) l.push(k);
      else if (v === "ver") l.push(k + ":ver");
    });
    return l;
  };
  const resumenAreas = (p) => {
    if (p.rol === "admin") return "Puede todo";
    const l = AREAS.filter(([k]) => nivelDe(p, k));
    if (!l.length) return "⚠ Sin permisos: solo verá Mi perfil";
    if (l.length === AREAS.length && l.every(([k]) => nivelDe(p, k) === "editar")) return "Puede: todas las áreas";
    return "Puede: " + l.map(([k, n]) => n + (k !== "reportes" && nivelDe(p, k) === "ver" ? " (solo ver)" : "")).join(" · ");
  };
  // Horario de acceso (solo para usuarios).
  function htmlHorario(p) {
    const h = p.horario && typeof p.horario === "object" ? p.horario : null;
    const hv = h || { dias: [1, 2, 3, 4, 5, 6], desde: "08:00", hasta: "20:00" };
    const dias = (hv.dias || []).map(Number);
    return '<div class="tl-campo tl-horario tl-solo-usuario"><span>Horario de acceso</span>' +
      '<label class="tl-switch"><input type="checkbox" name="con_horario"' + (h ? " checked" : "") + "> Solo puede entrar en un horario (por ejemplo, el laboral)</label>" +
      '<div class="tl-horario-det"' + (h ? "" : " hidden") + '><div class="tl-horario-dias" role="group" aria-label="Días">' +
      [1, 2, 3, 4, 5, 6, 7].map((d) => '<label><input type="checkbox" name="dia" value="' + d + '"' + (dias.indexOf(d) > -1 ? " checked" : "") + "><span>" + DIAS_SEM[d] + "</span></label>").join("") + "</div>" +
      '<div class="tl-fila"><label class="tl-campo"><span>Desde</span><input type="time" name="desde" value="' + esc(hv.desde || "08:00") + '"></label>' +
      '<label class="tl-campo"><span>Hasta</span><input type="time" name="hasta" value="' + esc(hv.hasta || "20:00") + '"></label></div></div>' +
      "<small>Hora de Chile. Fuera de ese horario no puede entrar ni modificar nada.</small></div>";
  }
  // Modal para cambiar el tipo de perfil, las áreas, el horario y cerrar sus sesiones.
  function formPerfilUsuario(p, alGuardar, aviso) {
    const { el, cerrar } = abrirModal({
      titulo: "Perfil de " + (p.nombre || p.email),
      html: (aviso ? '<div class="tl-aviso" style="margin-bottom:12px">' + esc(aviso) + "</div>" : "") +
        '<form class="tl-form" novalidate>' +
        '<div class="tl-campo"><span>Tipo de perfil</span>' +
        '<label class="tl-opcion"><input type="radio" name="rol" value="usuario"' + (p.rol !== "admin" ? " checked" : "") + "><span><strong>" + iconoRol("usuario") + "Usuario</strong><small>Solo las áreas que marques abajo.</small></span></label>" +
        '<label class="tl-opcion"><input type="radio" name="rol" value="admin"' + (p.rol === "admin" ? " checked" : "") + "><span><strong>" + iconoRol("admin") + "Administrador</strong><small>Todo, más el Panel de control y la gestión de usuarios.</small></span></label></div>" +
        htmlAreas(p) + htmlHorario(p) +
        '<div class="tl-perfil-ses"><div><strong>Cerrar sesión a distancia</strong><small>Por ejemplo, si perdió el celular. Deberá volver a ingresar con su contraseña en todos sus dispositivos.</small></div>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="cerrar-ses">Cerrar sus sesiones</button></div>' +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button><button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
    });
    const f = el.querySelector("form");
    enlazarAreas(f);
    f.querySelector("[data-cerrar]").onclick = cerrar;
    f.querySelector('[data-acc="cerrar-ses"]').onclick = (e) => cerrarSesionesDe(p, e.currentTarget);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const rol = f.querySelector('[name="rol"]:checked').value;
      const permisos = leerAreas(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      if (rol === "usuario" && !permisos.length) { err.textContent = "Marca al menos un área."; err.hidden = false; return; }
      let horario = null;
      if (rol === "usuario" && f.con_horario.checked) {
        const dias = [...f.querySelectorAll('[name="dia"]:checked')].map((x) => +x.value);
        if (!dias.length) { err.textContent = "Elige al menos un día del horario."; err.hidden = false; return; }
        if (!f.desde.value || !f.hasta.value || f.desde.value >= f.hasta.value) { err.textContent = "La hora de término debe ser después de la de inicio."; err.hidden = false; return; }
        horario = { dias, desde: f.desde.value, hasta: f.hasta.value };
      }
      const cambios = rol === "admin" ? { rol, horario: null } : { rol, permisos, horario };
      try {
        await conBoton(f.querySelector("[type=submit]"), () => api.actualizar("perfiles", p.id, cambios));
        cerrar();
        toast("Perfil actualizado. Si está conectado, lo verá al volver a entrar.");
        alGuardar();
      } catch (ex) { err.textContent = /horario|column/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado." : errMsg(ex); err.hidden = false; }
    };
  }
  async function cerrarSesionesDe(p, btn) {
    const quien = p.nombre || p.email;
    if (!(await confirmar("Cerrar sus sesiones", "Se cerrará la sesión de " + quien + " en todos sus dispositivos (celular, computador, app). Podrá volver a entrar con su contraseña.", "Cerrar sesiones"))) return;
    try {
      await conBoton(btn, () => api.rpc("cerrar_sesiones", { p_usuario: p.id }));
      toast("Listo: " + quien + " deberá volver a ingresar en todos sus dispositivos.");
    } catch (ex) { toast(/cerrar_sesiones|function/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado." : errMsg(ex), true); }
  }

  /* ---- Historial de cambios: qué hizo cada uno y deshacer errores ---- */
  const TABLAS_HIST = ["pedidos", "productos", "insumos", "recetas", "gastos", "cupones"];
  function nombreFila(t, d) {
    d = d || {};
    if (t === "pedidos") return d.cliente || "sin nombre";
    if (t === "cupones") return d.codigo || "";
    if (t === "gastos") return (d.descripcion || d.categoria || "sin descripción") + (d.monto != null ? " (" + plata(d.monto) + ")" : "");
    return "«" + (d.nombre || "sin nombre") + "»";
  }
  const precioMin = (ops) => { const l = (ops || []).map((o) => num(o.price)).filter((x) => x > 0); return l.length ? Math.min.apply(null, l) : 0; };
  function describirCambio(h) {
    const t = h.tabla, a = h.antes || {}, d = h.despues || {};
    const n = nombreFila(t, h.despues || h.antes);
    const que = { pedidos: "el pedido de " + n, productos: "el producto " + n, insumos: "el insumo " + n, recetas: "la receta " + n, gastos: "el gasto " + n, cupones: "el cupón " + n }[t] || t;
    const out = { tipo: "otro", texto: "" };
    if (h.op === "INSERT") {
      out.tipo = t === "pedidos" ? "pedido" : "crear";
      out.texto = t === "pedidos" ? "creó el pedido de " + n + (d.fecha_entrega ? " (entrega " + fechaCorta(d.fecha_entrega) + ")" : "")
        : (t === "gastos" ? "registró " : t === "recetas" || t === "cupones" ? "creó " : "agregó ") + que;
    } else if (h.op === "DELETE") {
      out.tipo = "borrar"; out.texto = "eliminó " + que;
    } else {
      const cambio = (k) => JSON.stringify(a[k]) !== JSON.stringify(d[k]);
      if (t === "productos" && cambio("opciones") && precioMin(a.opciones) !== precioMin(d.opciones)) { out.tipo = "precio"; out.texto = "cambió el precio de " + n + ": " + plata(precioMin(a.opciones)) + " → " + plata(precioMin(d.opciones)); }
      else if (t === "productos" && cambio("visible")) { out.tipo = d.visible ? "otro" : "ocultar"; out.texto = (d.visible ? "publicó " + n + " en la vitrina" : "ocultó " + n + " de la vitrina"); }
      else if (t === "productos" && cambio("agotado")) out.texto = "marcó " + n + (d.agotado ? " como agotado" : " como disponible");
      else if (t === "insumos" && (cambio("precio_compra") || cambio("cantidad_compra"))) { out.tipo = "precio"; out.texto = "cambió el precio del insumo " + n + ": " + plata(a.precio_compra) + " → " + plata(d.precio_compra); }
      else if (t === "pedidos" && cambio("estado") && eliminado(d)) { out.tipo = "borrar"; out.texto = "eliminó el pedido de " + n + " (" + motivoEliminado(d).toLowerCase() + ")"; }
      else if (t === "pedidos" && cambio("estado") && eliminado(a)) out.texto = "restauró el pedido de " + n;
      else if (t === "pedidos" && cambio("estado")) out.texto = "marcó el pedido de " + n + " como «" + estadoTxt(d) + "»";
      else if (t === "pedidos" && cambio("pago")) out.texto = "marcó el pedido de " + n + (d.pago === "pagado" ? " como pagado" : " como no pagado");
      else if (t === "pedidos" && cambio("fecha_entrega")) out.texto = "movió el pedido de " + n + " del " + fechaCorta(a.fecha_entrega) + " al " + fechaCorta(d.fecha_entrega);
      else if (t === "pedidos" && cambio("total")) { out.tipo = "precio"; out.texto = "cambió el total del pedido de " + n + ": " + plata(a.total) + " → " + plata(d.total); }
      else if (t === "gastos" && cambio("monto")) out.texto = "cambió el monto del gasto " + (d.descripcion || "") + ": " + plata(a.monto) + " → " + plata(d.monto);
      else if (t === "cupones" && cambio("activo")) out.texto = (d.activo ? "activó" : "pausó") + " el cupón " + n;
      else out.texto = "modificó " + que;
    }
    out.deshacer = h.op === "INSERT" ? "Quitar" : h.op === "DELETE" ? "Restaurar" : "Deshacer";
    return out;
  }
  // Solo el cambio más reciente de cada cosa se puede deshacer (el servidor lo vuelve a revisar).
  function ultimosPorFila(lista) {
    const vistos = {}, ok = new Set();
    lista.slice().sort((x, y) => y.id - x.id).forEach((h) => {
      if (h.deshecho) return;
      const k = h.tabla + ":" + h.fila_id;
      if (!vistos[k]) { vistos[k] = 1; ok.add(h.id); }
    });
    return ok;
  }
  const diaRel = (f) => (f === hoyIso() ? "Hoy" : f === iso(sumarDias(new Date(), -1)) ? "Ayer" : fechaLarga(f).replace(/^./, (c) => c.toUpperCase()));
  const diaDe = (t) => iso(new Date(t));
  function htmlCambios(lista, ultimos, nombreDe) {
    let dia = "", html = "";
    lista.forEach((h) => {
      const f = diaDe(h.creado);
      if (f !== dia) { if (dia) html += "</ul>"; dia = f; html += '<h3 class="tl-cambios-dia">' + esc(diaRel(f)) + '</h3><ul class="tl-cambios">'; }
      const dsc = describirCambio(h);
      const quien = nombreDe ? nombreDe(h.usuario) : "";
      html += '<li class="tl-cambio tl-cambio--' + dsc.tipo + (h.deshecho ? " is-deshecho" : "") + '"><span class="tl-cambio-txt">' +
        (quien ? "<strong>" + esc(quien) + "</strong> " : "") + esc(dsc.texto) +
        "<small>" + esc(horaCorta(h.creado)) + (h.deshecho ? " · deshecho" : "") + "</small></span>" +
        (!h.deshecho && TABLAS_HIST.indexOf(h.tabla) > -1
          ? (ultimos.has(h.id) ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="deshacer" data-hid="' + h.id + '">' + dsc.deshacer + "</button>"
            : '<span class="tl-cambio-nota" title="Primero deshaz el cambio más reciente de lo mismo">Hay cambios posteriores</span>')
          : "") + "</li>";
    });
    return html + (dia ? "</ul>" : "");
  }
  async function deshacerCambio(h, btn, alListo) {
    const dsc = describirCambio(h);
    const txt = h.op === "INSERT" ? "Se quitará lo que se creó" : h.op === "DELETE" ? "Se restaurará lo eliminado" : "Volverá a como estaba antes";
    if (!(await confirmar(dsc.deshacer + " este cambio", txt + ": " + dsc.texto + ".", dsc.deshacer))) return;
    try {
      await conBoton(btn, () => api.rpc("deshacer_cambio", { p_id: h.id }));
      cacheCatalogo = null;
      toast("Listo: cambio deshecho");
      alListo();
    } catch (ex) { toast(errMsg(ex), true); }
  }
  // Historial de una persona: lo que hizo en los últimos 7 días, sus ingresos y deshacer.
  async function formHistorialUsuario(p) {
    const { el } = abrirModal({ titulo: "Historial de " + (p.nombre || p.email), ancha: true, html: '<div class="tl-hist"><div class="tl-cargando"><span class="tl-spinner" aria-hidden="true"></span>Cargando…</div></div>' });
    const caja = el.querySelector(".tl-hist");
    async function cargar() {
      const desde = new Date(Date.now() - 7 * 864e5).toISOString();
      const [cambiosT, act, ingresos] = await Promise.all([
        api.listar("historial_cambios", { filtros: [["usuario", "eq", p.id], ["creado", "gte", desde]], orden: ["-creado"], limite: 300 }).catch(() => null),
        api.listar("actividad", { filtros: [["usuario", "eq", p.id], ["creado", "gte", desde]], orden: ["-creado"], limite: 200 }).catch(() => []),
        api.listar("ingresos", { filtros: [["usuario", "eq", p.id]], orden: ["-creado"], limite: 8 }).catch(() => null),
      ]);
      const cambios = (cambiosT || []).filter((h) => TABLAS_HIST.indexOf(h.tabla) > -1);
      const tipos = cambios.map((h) => describirCambio(h).tipo);
      const cuenta = (t) => tipos.filter((x) => x === t).length;
      const otros = (act || []).filter((a) => !/pedido|cupón|insumo|receta|gasto|producto/i.test(a.texto || ""));
      const ultimos = ultimosPorFila(cambios);
      caja.innerHTML =
        '<p class="tl-hist-sub">Últimos 7 días · ' + esc(p.email || "") + (p.horario ? " · 🕘 " + esc(textoHorario(p.horario)) : "") + "</p>" +
        '<div class="tl-hist-num">' +
        [["pedido", "Pedidos creados"], ["precio", "Precios cambiados"], ["ocultar", "Productos ocultados"], ["borrar", "Eliminaciones"]].map(([t, n]) =>
          '<div class="tl-hist-n tl-hist-n--' + t + '"><strong>' + cuenta(t) + "</strong><span>" + n + "</span></div>").join("") + "</div>" +
        (cambiosT === null ? '<div class="tl-aviso">Para ver el detalle de cada cambio y poder deshacerlo, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase.</div>' : "") +
        (cambios.length ? htmlCambios(cambios, ultimos) : cambiosT !== null ? '<p class="tl-mini-vacio">No hizo cambios en pedidos, productos, insumos, recetas, gastos ni cupones esta semana.</p>' : "") +
        (otros.length ? '<h3 class="tl-cambios-dia">Otros movimientos</h3><ul class="tl-cambios">' + otros.slice(0, 40).map((a) =>
          '<li class="tl-cambio"><span class="tl-cambio-txt">' + esc(a.texto) + "<small>" + esc(diaRel(diaDe(a.creado)) + " · " + horaCorta(a.creado)) + "</small></span></li>").join("") + "</ul>" : "") +
        (ingresos && ingresos.length ? '<h3 class="tl-cambios-dia">Últimos ingresos al panel</h3><ul class="tl-cambios">' + ingresos.map((g) =>
          '<li class="tl-cambio ' + (g.ok ? "" : "tl-cambio--borrar") + '"><span class="tl-cambio-txt">' + (g.ok ? "✓ Entró" : "✕ Intento fallido" + (g.motivo ? " · " + esc(g.motivo) : "")) +
          "<small>" + esc(diaRel(diaDe(g.creado)) + " · " + horaCorta(g.creado) + (g.dispositivo ? " · " + g.dispositivo : "")) + "</small></span></li>").join("") + "</ul>" : "");
      caja.onclick = (e) => {
        const b = e.target.closest("[data-acc=deshacer]");
        if (!b) return;
        const h = cambios.find((x) => String(x.id) === b.dataset.hid);
        if (h) deshacerCambio(h, b, cargar);
      };
    }
    await cargar();
  }

  async function vistaUsuarios(main, vigente) {
    const perfiles = await api.listar("perfiles", { orden: ["-activo", "nombre"] });
    if (!vigente()) return;
    const enLinea = new Set(listaConectados().map((c) => c.id));
    const fila = (p) => {
      const yo = p.id === S.user.id;
      return '<li class="tl-item tl-usuario" data-id="' + esc(p.id) + '" data-nombre="' + esc(p.nombre || p.email) + '">' +
        '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + (enLinea.has(p.id) ? '<i class="tl-punto" title="Conectado ahora"></i>' : "") +
        esc(p.nombre || "(sin nombre)") + (yo ? ' <small style="color:var(--suave)">(tú)</small>' : "") + " " + chipRol(p.rol) + "</span>" +
        '<span class="tl-item-sub">' + esc(p.email) + "</span>" +
        '<span class="tl-item-sub">Último acceso: ' + esc(haceCuanto(p.ultimo_acceso)) + "</span>" +
        '<span class="tl-item-sub tl-usuario-areas' + (p.rol !== "admin" && !permisosDe(p).length ? " is-vacio" : "") + '">' + esc(resumenAreas(p)) + "</span>" +
        (p.rol !== "admin" && p.horario ? '<span class="tl-item-sub tl-usuario-horario">🕘 ' + esc(textoHorario(p.horario)) + "</span>" : "") + "</span>" +
        '<span class="tl-usuario-acc">' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="historial">Historial</button>' +
        (yo ? "" : '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="perfil">Perfil y permisos</button>') +
        '<label class="tl-switch"><input type="checkbox" data-k="activo"' + (p.activo ? " checked" : "") + (yo ? " disabled" : "") + "> Acceso</label>" +
        (yo ? '<span class="tl-icono-btn tl-hueco" aria-hidden="true"></span>' : '<button type="button" class="tl-icono-btn" data-acc="eliminar" aria-label="Eliminar usuario" title="Eliminar usuario">' + IC.basura + "</button>") +
        "</span></li>";
    };
    const pend = perfiles.filter((p) => !p.activo).length;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Usuarios</h1><p>Quién puede entrar a Administración, con qué tipo de perfil y qué puede modificar.</p></div></div>' +
      (pend ? '<div class="tl-error" style="margin-bottom:14px">' + pend + " usuario(s) sin acceso. Márcalos con «Acceso» para autorizarlos.</div>" : "") +
      '<div class="tl-dos"><section class="tl-card"><h2>Equipo <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + perfiles.length + ")</span></h2>" +
      '<ul class="tl-lista">' + perfiles.map(fila).join("") + "</ul></section>" +
      '<section class="tl-card"><h2>Agregar un usuario</h2>' +
      '<form class="tl-form" id="f-invitar" novalidate>' +
      '<label class="tl-campo"><span>Correo electrónico *</span><input name="email" type="email" inputmode="email" autocomplete="off" placeholder="nombre@correo.cl" required></label>' +
      '<div class="tl-fila"><label class="tl-campo"><span>Nombre</span><input name="nombre" autocomplete="off"></label>' +
      '<label class="tl-campo"><span>Tipo de perfil</span><select name="rol"><option value="usuario">Usuario</option><option value="admin">Administrador</option></select></label></div>' +
      htmlAreas({ rol: "usuario", permisos: ["pedidos"] }) +
      '<div class="tl-campo"><span>¿Cómo entrará?</span>' +
      '<label class="tl-opcion"><input type="radio" name="metodo" value="invitar" checked><span><strong>Enviarle un correo</strong><small>Recibe un enlace y crea su propia contraseña.</small></span></label>' +
      '<label class="tl-opcion"><input type="radio" name="metodo" value="crear"><span><strong>Crear la cuenta yo</strong><small>Le entregas una contraseña temporal; luego puede cambiarla en «Mi perfil».</small></span></label></div>' +
      '<label class="tl-campo" data-clave hidden><span>Contraseña temporal (mínimo 8 caracteres)</span><input name="clave" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<div class="tl-error" hidden></div>' +
      '<button type="submit" class="tl-btn tl-btn--pri">Agregar usuario</button></form>' +
      '<div class="tl-aviso" style="margin-top:14px"><strong>Usuario:</strong> ve y modifica solo las áreas que le marques (puedes cambiarlas cuando quieras con «Perfil y permisos»).<br><strong>Administrador:</strong> todo, más el Panel de control y la gestión de usuarios.</div>' +
      '<div class="tl-aviso" style="margin-top:8px">Para quitarle el acceso a alguien sin borrar su cuenta, desmarca <strong>Acceso</strong>. El basurero elimina la cuenta por completo.</div>' +
      "</section></div>";

    const f = document.getElementById("f-invitar");
    const campoClave = f.querySelector("[data-clave]");
    enlazarAreas(f);
    f.addEventListener("change", () => { campoClave.hidden = f.metodo.value !== "crear"; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      d.email = (d.email || "").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { err.textContent = "Escribe un correo válido."; err.hidden = false; return; }
      if (perfiles.some((p) => (p.email || "").toLowerCase() === d.email)) { err.textContent = "Ese correo ya está en el equipo. Usa «Acceso» y «Rol» en la lista."; err.hidden = false; return; }
      const permisos = leerAreas(f);
      if (d.rol !== "admin" && !permisos.length) { err.textContent = "Marca al menos un área que podrá usar."; err.hidden = false; return; }
      if (d.metodo === "crear" && (d.clave || "").length < 8) { err.textContent = "La contraseña temporal debe tener al menos 8 caracteres."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          const res = await api.funcion(FN_USUARIOS, {
            accion: d.metodo, email: d.email, nombre: d.nombre, rol: d.rol,
            clave: d.metodo === "crear" ? d.clave : undefined,
            redirectTo: location.origin + location.pathname,
          });
          // Las áreas permitidas se guardan en su perfil recién creado.
          if (d.rol !== "admin" && res && res.id) await api.actualizar("perfiles", res.id, { permisos });
        });
        toast(d.metodo === "crear" ? "Cuenta creada con acceso" : "Invitación enviada a " + d.email);
        navegar();
      } catch (ex) { err.textContent = errFuncion(ex); err.hidden = false; }
    });

    main.onchange = async (e) => {
      const k = e.target.dataset.k;
      const li = e.target.closest(".tl-usuario");
      if (!k || !li) return;
      const valor = k === "activo" ? e.target.checked : e.target.value;
      e.target.disabled = true;
      try {
        await api.actualizar("perfiles", li.dataset.id, { [k]: valor });
        toast(valor ? "Acceso autorizado" : "Acceso desactivado");
        // Si recién se autoriza a alguien sin áreas, se le eligen de inmediato.
        const p = perfiles.find((x) => x.id === li.dataset.id);
        if (valor && p && p.rol !== "admin" && !permisosDe(p).length) {
          p.activo = true;
          formPerfilUsuario(p, navegar, "Ya tiene acceso. Ahora elige qué tipo de perfil tendrá y qué podrá modificar.");
        }
      } catch (ex) {
        toast(errMsg(ex), true);
        if (k === "activo") e.target.checked = !valor;
      } finally { e.target.disabled = false; }
    };
    main.onclick = async (e) => {
      const bh = e.target.closest("[data-acc=historial]");
      if (bh) { const p = perfiles.find((x) => x.id === bh.closest(".tl-usuario").dataset.id); if (p) formHistorialUsuario(p); return; }
      const bp = e.target.closest("[data-acc=perfil]");
      if (bp) { const p = perfiles.find((x) => x.id === bp.closest(".tl-usuario").dataset.id); if (p) formPerfilUsuario(p, navegar); return; }
      const b = e.target.closest("[data-acc=eliminar]");
      if (!b) return;
      const li = b.closest(".tl-usuario");
      if (!(await confirmar("Eliminar usuario", "Se eliminará la cuenta de " + li.dataset.nombre + ". Ya no podrá entrar y tendrías que invitarla de nuevo. Los pedidos y gastos que registró se conservan."))) return;
      try {
        await conBoton(b, () => api.funcion(FN_USUARIOS, { accion: "eliminar", id: li.dataset.id }));
        toast("Usuario eliminado");
        navegar();
      } catch (ex) { toast(errFuncion(ex), true); }
    };
  }

  /* ------------------------------------------------------------------
     PANEL DE CONTROL · Resumen: cómo va el mes, lo que necesita atención
     y el estado de guscake.cl, en una sola pantalla.
     ------------------------------------------------------------------ */
  async function vistaResumen(main, vigente) {
    const hoy = new Date(), hIso = hoyIso();
    const y = hoy.getFullYear(), m = hoy.getMonth();
    const ini = primerDia(y, m), finMes = ultimoDia(y, m);
    const prevD = new Date(y, m - 1, 1);
    const iniPrev = primerDia(prevD.getFullYear(), prevD.getMonth());
    // El mes anterior se compara «a la fecha»: del 1 al mismo día.
    const hastaPrev = iso(new Date(prevD.getFullYear(), prevD.getMonth(), Math.min(hoy.getDate(), new Date(y, m, 0).getDate())));
    const en7 = iso(sumarDias(hoy, 6));
    const leer = (k) => api.leerContenido(k).catch(() => null);
    const [pedidos, abiertos, webNuevos, perfiles, productos, cupones, avisos, bloqueos, galeria, faq, quiz, historial, , ofertas, fiados] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", iniPrev], ["fecha_entrega", "lte", en7 > finMes ? en7 : finMes]] }),
      api.listar("pedidos", { filtros: [["estado", "in", ["pendiente", "preparacion", "listo"]]] }),
      api.listar("pedidos", { filtros: [["origen", "eq", "web"], ["web_revisado", "eq", false]] })
        .then((l) => l.filter((p) => p.origen === "web" && p.web_revisado === false && p.estado !== "cancelado")).catch(() => []),
      api.listar("perfiles", { orden: ["nombre"] }),
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      api.listar("cupones", { orden: ["-creado"] }).catch(() => null),
      leer("avisos"), leer("bloqueos"), leer("galeria"), leer("faq"), leer("quiz"),
      api.listar("actividad", { orden: ["-creado"], limite: 5 }).catch(() => null),
      leerSecciones().catch(() => null),
      leer("ofertas"),
      sinPagarEntregados(),
    ]);
    if (!vigente()) return;

    const vivos = (l) => l.filter((p) => p.estado !== "cancelado");
    const suma = (l) => l.reduce((s, p) => s + (p.total || 0), 0);
    const entre = (a, b) => vivos(pedidos).filter((p) => p.fecha_entrega >= a && p.fecha_entrega <= b);
    const mesA = entre(ini, hIso), mesP = entre(iniPrev, hastaPrev);
    const ventas = suma(mesA), ventasP = suma(mesP);
    const agendado = suma(entre(iso(sumarDias(hoy, 1)), finMes));
    const conDeuda = fiados.concat(abiertos).filter((p) => saldo(p) > 0);
    const porCobrar = conDeuda.reduce((s, p) => s + saldo(p), 0), conSaldo = conDeuda.length;
    const mesTxt = mesNombre(y, m).split(" ")[0];
    const mesPrevTxt = mesNombre(prevD.getFullYear(), prevD.getMonth()).split(" ")[0];
    const vis = productos.filter((p) => p.visible);
    const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

    // ---- Lo que necesita atención (de lo más urgente a lo menos) ----
    const aten = [];
    const add = (nivel, emoji, texto, href, btn) => aten.push({ nivel, emoji, texto, href, btn });
    if (webNuevos.length) add("alta", "🛎️", plural(webNuevos.length, "pedido de la página sin revisar", "pedidos de la página sin revisar"), "#/inicio", "Revisar");
    const atrasados = abiertos.filter((p) => p.fecha_entrega && p.fecha_entrega < hIso);
    if (atrasados.length) add("alta", "⏰", plural(atrasados.length, "pedido atrasado", "pedidos atrasados") + ": su fecha de entrega ya pasó y siguen abiertos", "#/inicio", "Ver");
    const hoyImpagos = abiertos.filter((p) => p.fecha_entrega === hIso && saldo(p) > 0);
    if (hoyImpagos.length) add("media", "💳", plural(hoyImpagos.length, "entrega de hoy", "entregas de hoy") + " con saldo por cobrar (" + plata(hoyImpagos.reduce((s, p) => s + saldo(p), 0)) + ")", "#/inicio", "Ver");
    const esperan = perfiles.filter((p) => !p.activo);
    if (esperan.length) add("media", "👤", plural(esperan.length, "persona espera", "personas esperan") + " acceso al panel", "#/control/usuarios", "Autorizar");
    const sinFoto = vis.filter((p) => !String(p.foto || "").trim() && !String(p.imagen || "").trim());
    const sinPrecio = vis.filter((p) => !(p.opciones || []).some((o) => num(o.price) > 0));
    if (sinPrecio.length) add("media", "🏷️", plural(sinPrecio.length, "producto de la vitrina sin precio", "productos de la vitrina sin precio"), "#/web/productos", "Corregir");
    if (sinFoto.length) add("baja", "📷", plural(sinFoto.length, "producto de la vitrina sin foto", "productos de la vitrina sin foto"), "#/web/productos", "Ver");
    const en7Iso = iso(sumarDias(hoy, 7));
    const porVencer = (cupones || []).filter((c) => estadoCupon(c, 0)[1] === "ok" && c.hasta && c.hasta <= en7Iso);
    const ofHoy = (ofertas || []).filter((o) => o && o.producto && estadoOferta(o)[1] === "ok" && o.hasta === hIso);
    if (ofHoy.length) add("baja", "🏷️", plural(ofHoy.length, "oferta termina", "ofertas terminan") + " hoy a las 23:59 (" + ofHoy.slice(0, 3).map((o) => o.nombre).join(", ") + ")", "#/web/cupones", "Ver");
    if (porVencer.length) add("baja", "🎟️", plural(porVencer.length, "cupón vence", "cupones vencen") + " en los próximos 7 días (" + porVencer.slice(0, 3).map((c) => c.codigo).join(", ") + ")", "#/web/cupones", "Ver");
    const fotosGal = (galeria || []).filter((f) => !/^no$/i.test(f.activo || "") && f.foto_drive).length;
    if (!fotosGal) add("baja", "🖼️", "La galería «Tortas que hicimos» todavía no tiene fotos", "#/web/galeria", "Subir fotos");
    if (faq === null) add("baja", "❓", "Revisa las preguntas frecuentes: hoy se muestran las escritas a partir de los Términos", "#/web/faq", "Revisar");

    // ---- Próximos 7 días ----
    const finBloqueo = (b) => (esIso(b.hasta) && b.hasta >= b.desde ? b.hasta : b.desde);
    const bloqs = (bloqueos || []).filter((b) => esIso(b.desde));
    const bloqueadoEn = (f) => bloqs.some((b) => f >= b.desde && f <= finBloqueo(b));
    const dias = [];
    for (let k = 0; k < 7; k++) {
      const d = sumarDias(hoy, k), f = iso(d);
      const l = vivos(pedidos).filter((p) => p.fecha_entrega === f);
      dias.push({ f, d, n: l.length, total: suma(l), bloqueado: bloqueadoEn(f), domingo: d.getDay() === 0 });
    }
    const maxN = Math.max(0, ...dias.map((x) => x.n));
    // Escala fija desde 4 pedidos: así 1 pedido no se ve como un día lleno.
    const tope = maxN <= 4 ? 4 : Math.ceil(maxN / 2) * 2;
    const total7 = dias.reduce((s, x) => s + x.n, 0);
    const pedidos7 = vivos(pedidos).filter((p) => p.fecha_entrega >= hIso && p.fecha_entrega <= dias[6].f)
      .sort((a, b) => (a.fecha_entrega + (a.hora_entrega || "99")).localeCompare(b.fecha_entrega + (b.hora_entrega || "99")));
    const diaMasCargado = dias.reduce((m, x) => (x.n > m.n ? x : m), dias[0]);

    // ---- Estado de guscake.cl ----
    const vigenteAviso = (r) => esSi(r.activo) && !(esIso(r.desde) && r.desde > hIso) && !(esIso(r.hasta) && r.hasta < hIso);
    const avs = avisos || [];
    const off = (k) => SEC_WEB[k] === false;
    const deco = avs.find((r) => (tipoAviso(r) === "navidad" || tipoAviso(r) === "anonuevo") && vigenteAviso(r));
    const decoNav = !avisos && navidadPorFecha(hoy);
    const promo = avs.find((r) => tipoAviso(r) === "promo" && vigenteAviso(r) && num(r.porcentaje) > 0 && r.categorias);
    const agotados = vis.filter((p) => p.agotado).length;
    const cupActivos = (cupones || []).filter((c) => estadoCupon(c, 0)[1] === "ok").length;
    const ofActivas = (ofertas || []).filter((o) => o && o.producto && estadoOferta(o)[1] === "ok");
    const faqVis = faq ? faq.filter((f) => !/^no$/i.test(f.activo || "") && f.pregunta && f.respuesta).length : 0;
    const proxBloq = bloqs.filter((b) => finBloqueo(b) >= hIso).sort((a, b) => a.desde.localeCompare(b.desde))[0];
    const secOff = Object.keys(SECCION_INFO).filter(off).map((k) => SECCION_INFO[k].nombre);
    const avsActivos = avs.filter((r) => tipoAviso(r) === "aviso" && vigenteAviso(r)).length;
    const estado = [
      ["🧭", "Secciones", secOff.length ? "Apagado: " + secOff.join(", ") : "Todo encendido", secOff.length ? "off" : "ok", "#/web/secciones"],
      ["📢", "Avisos y mensajes", off("avisos") ? "Sección de avisos apagada" : avsActivos ? plural(avsActivos, "aviso a la vista", "avisos a la vista") : "Ninguno activo", avsActivos && !off("avisos") ? "ok" : "nada", "#/web/avisos"],
      ["🎄", "Decoración", off("avisos") ? "Sección de avisos apagada" : deco ? (tipoAviso(deco) === "navidad" ? "Navidad encendida" : "Año Nuevo encendido") : decoNav ? "Navidad encendida" : "Sin decoración", off("avisos") ? "off" : deco || decoNav ? "ok" : "nada", "#/web/avisos"],
      ["🏷️", "Promoción", off("avisos") ? "Apagada con la sección de avisos" : promo ? promo.porcentaje + "% · " + (promo.titulo || "Promoción especial") + (esIso(promo.hasta) ? " · hasta " + fechaCorta(promo.hasta) : "") : "Ninguna activa", off("avisos") ? "off" : promo ? "ok" : "nada", "#/web/avisos"],
      ["🧁", "Vitrina", plural(vis.length, "producto a la vista", "productos a la vista") + (agotados ? " · " + plural(agotados, "agotado", "agotados") : ""), vis.length ? (sinPrecio.length ? "alerta" : "ok") : "alerta", "#/web/productos"],
      ["🎟️", "Cupones", cupones === null ? "Falta ejecutar supabase.sql" : cupActivos ? plural(cupActivos, "cupón activo", "cupones activos") : "Ninguno activo", cupActivos ? "ok" : "nada", "#/web/cupones"],
      ["🏷️", "Ofertas por producto", ofActivas.length ? ofActivas.slice(0, 2).map((o) => (o.nombre || "Producto") + " −" + o.porcentaje + "%").join(", ") + (ofActivas.length > 2 ? " y " + (ofActivas.length - 2) + " más" : "") : "Ninguna activa", ofActivas.length ? "ok" : "nada", "#/web/cupones"],
      ["🍰", "Quiz", off("quiz") ? "Apagado" : quiz && quiz.length ? "Encendido · editado en el panel" : "Encendido · quiz original", off("quiz") ? "off" : "ok", "#/web/quiz"],
      ["🖼️", "Galería", fotosGal ? plural(fotosGal, "foto visible", "fotos visibles") : "Sin fotos todavía", fotosGal ? "ok" : "alerta", "#/web/galeria"],
      ["❓", "Preguntas frecuentes", faq ? plural(faqVis, "pregunta visible", "preguntas visibles") : "Las de la página, sin revisar", faq ? "ok" : "alerta", "#/web/faq"],
      ["🎂", "Arma tu torta", off("arma_torta") ? "Apagado" : "Encendido", off("arma_torta") ? "off" : "ok", "#/web/arma_torta"],
      ["🥂", "Banquetería", off("banqueteria") ? "En pausa" : "Encendida", off("banqueteria") ? "off" : "ok", "#/web/banqueteria"],
      ["📅", "Próximo día bloqueado", proxBloq ? (finBloqueo(proxBloq) === proxBloq.desde ? fechaCorta(proxBloq.desde) : fechaCorta(proxBloq.desde) + " al " + fechaCorta(finBloqueo(proxBloq))) + (proxBloq.desde <= hIso ? " · hoy no se reciben pedidos" : "") : "Ninguno programado", proxBloq && proxBloq.desde <= hIso ? "alerta" : "ok", "#/inicio"],
    ];
    const ESTADO_TXT = { ok: "Activo", off: "Apagado", nada: "Ninguno", alerta: "Revisar" };

    const h = hoy.getHours();
    const saludo = h < 12 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
    const nombre = String((S.perfil && S.perfil.nombre) || "").trim().split(/\s+/)[0];
    const paraHoy = vivos(pedidos).filter((p) => p.fecha_entrega === hIso).length;
    const altas = aten.filter((a) => a.nivel === "alta").length;
    const ico = (n) => IC[n].replace("<svg", '<svg width="22" height="22"');
    // Meta de ventas del mes (la fija el administrador).
    const ym = y + "-" + String(m + 1).padStart(2, "0");
    const meta = num(((S.ajustes && S.ajustes.metas) || {})[ym]);
    function htmlMeta() {
      if (!meta) return '<section class="tl-card tl-rs-meta tl-rs-meta--vacia"><div><h2>Meta de ventas de ' + esc(mesTxt) + "</h2><p>Fija cuánto quieres vender este mes y sigue el avance aquí.</p></div>" +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="meta">Fijar meta</button></section>';
      const total = ventas + agendado;
      const pv = Math.min(100, (ventas / meta) * 100), pa = Math.max(0, Math.min(100 - pv, (agendado / meta) * 100));
      const diasMes = new Date(y, m + 1, 0).getDate(), diaHoy = hoy.getDate();
      const esperado = (meta * diaHoy) / diasMes;
      const quedan = diasMes - diaHoy;
      const cumplida = total >= meta;
      return '<section class="tl-card tl-rs-meta">' +
        '<div class="tl-rs-meta-cab"><h2>Meta de ventas de ' + esc(mesTxt) + '</h2><button type="button" class="tl-link" data-acc="meta">Cambiar</button></div>' +
        '<p class="tl-rs-meta-num"><strong>' + esc(plata(total)) + "</strong> de " + esc(plata(meta)) + ' <span class="tl-rs-meta-pct' + (cumplida ? " is-ok" : "") + '">' + Math.round((total / meta) * 100) + "%</span></p>" +
        '<div class="tl-rs-meta-barra" role="img" aria-label="' + esc("Vendido " + plata(ventas) + ", agendado " + plata(agendado) + ", meta " + plata(meta)) + '">' +
        '<i class="is-vendido" style="width:' + pv.toFixed(1) + '%" title="Vendido a la fecha: ' + esc(plata(ventas)) + '"></i>' +
        (pa > 0 ? '<i class="is-agendado" style="width:' + pa.toFixed(1) + '%" title="Agendado para el resto del mes: ' + esc(plata(agendado)) + '"></i>' : "") +
        '<b class="tl-rs-meta-hoy" style="left:' + ((diaHoy / diasMes) * 100).toFixed(1) + '%" title="Dónde deberías ir hoy para llegar a la meta"></b></div>' +
        '<div class="tl-rs-meta-ley"><span><i class="is-vendido"></i>Vendido ' + esc(plata(ventas)) + '</span><span><i class="is-agendado"></i>Agendado ' + esc(plata(agendado)) + "</span><span><b></b>Ritmo para llegar</span></div>" +
        '<p class="tl-rs-meta-txt">' + (cumplida ? "🎉 ¡Meta cumplida" + (total > meta ? ", con " + esc(plata(total - meta)) + " de más" : "") + "!"
          : "Faltan <strong>" + esc(plata(meta - total)) + "</strong>" + (quedan > 0 ? " en " + quedan + (quedan === 1 ? " día" : " días") : "") + ". " +
            (ventas >= esperado ? "Vas al día con el ritmo." : "Para ir al ritmo deberías llevar " + esc(plata(esperado)) + " vendidos a hoy.")) + "</p></section>";
    }
    function formMeta() {
      const { el, cerrar } = abrirModal({
        titulo: "Meta de ventas de " + mesTxt,
        html: '<form class="tl-form" novalidate><label class="tl-campo"><span>¿Cuánto quieres vender en ' + esc(mesTxt) + "? ($)</span>" +
          '<input name="meta" type="text" inputmode="numeric" autocomplete="off" value="' + (meta ? esc(plata(meta).replace("$", "")) : "") + '" placeholder="Ej.: 1.500.000"><small>Se compara con lo vendido y lo agendado del mes. Déjalo vacío para quitar la meta.</small></label>' +
          '<div class="tl-error" hidden></div><div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button><button type="submit" class="tl-btn tl-btn--pri">Guardar meta</button></div></form>',
      });
      const f = el.querySelector("form");
      f.querySelector("[data-cerrar]").onclick = cerrar;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const txt = f.meta.value.trim();
        const v = Number(txt.replace(/[$\s.]/g, "").replace(/,\d*$/, "")) || 0;
        const $err = f.querySelector(".tl-error");
        if (txt && !(v > 0)) { $err.textContent = "Escribe la meta solo con números, por ejemplo 1.500.000."; $err.hidden = false; return; }
        const metas = Object.assign({}, (S.ajustes && S.ajustes.metas) || {});
        if (v > 0) metas[ym] = v; else delete metas[ym];
        try {
          await conBoton(f.querySelector("[type=submit]"), () => api.actualizar("ajustes", 1, { metas }));
          S.ajustes.metas = metas;
          cerrar(); toast(v > 0 ? "Meta guardada" : "Meta quitada"); navegar();
        } catch (ex) { const er = f.querySelector(".tl-error"); er.textContent = /metas|column/i.test((ex && ex.message) || "") ? "Falta ejecutar el supabase.sql actualizado." : errMsg(ex); er.hidden = false; }
      };
    }
    const kpi = (label, valor, delta, extra, href, oscura, cls) =>
      '<a class="tl-metrica tl-rs-kpi' + (oscura ? " tl-metrica--oscura" : "") + '" href="' + href + '"><span>' + esc(label) + "</span><strong" + (cls ? ' class="' + cls + '"' : "") + ">" + valor + "</strong>" + (delta || "") + (extra ? '<small class="tl-delta">' + esc(extra) + "</small>" : "") + "</a>";

    main.innerHTML =
      '<section class="tl-rs-hola">' +
      '<div><h1>' + esc(saludo + (nombre ? ", " + nombre : "")) + '</h1><p>' + esc(fechaLarga(hIso).replace(/^./, (c) => c.toUpperCase())) + " · " +
      esc(aten.length ? (altas ? plural(altas, "asunto urgente", "asuntos urgentes") + " y " + plural(aten.length - altas, "pendiente más", "pendientes más") : plural(aten.length, "cosa por revisar", "cosas por revisar")) : "Todo al día") + "</p></div>" +
      '<div class="tl-rs-hola-chips">' +
      '<a href="#/inicio"><strong>' + paraHoy + "</strong>" + (paraHoy === 1 ? "entrega hoy" : "entregas hoy") + "</a>" +
      '<a href="#/inicio"><strong>' + abiertos.length + "</strong>" + (abiertos.length === 1 ? "pedido abierto" : "pedidos abiertos") + "</a>" +
      '<a href="#/control/actividad"><strong id="rs-conectados">' + (S.conectados ? listaConectados().length : "–") + "</strong>conectados</a>" +
      "</div></section>" +

      '<div class="tl-metricas tl-rs-kpis">' +
      kpi("Vendido en " + mesTxt, esc(plata(ventas)), deltaHtml(ventas, ventasP, mesPrevTxt + " a la fecha"), agendado ? "+ " + plata(agendado) + " agendado este mes" : "", "#/reportes/mes", true) +
      kpi("Pedidos del mes", String(mesA.length), deltaHtml(mesA.length, mesP.length, mesPrevTxt + " a la fecha"), "", "#/reportes/mes") +
      kpi("Por cobrar", esc(plata(porCobrar)), "", conSaldo ? plural(conSaldo, "pedido con saldo", "pedidos con saldo") : "Todo cobrado", "#/inicio/cobrar", false, porCobrar ? "tl-neg" : "") +
      "</div>" +
      htmlMeta() +

      '<div class="tl-dos tl-rs-dos"><div class="tl-rs-col">' +
      '<section class="tl-card"><h2>Necesita tu atención' + (aten.length ? ' <span class="tl-rs-n">' + aten.length + "</span>" : "") + "</h2>" +
      (aten.length
        ? '<ul class="tl-rs-aten">' + aten.map((a) =>
          '<li class="tl-rs-aten-' + a.nivel + '"><span class="tl-rs-aten-ico" aria-hidden="true">' + a.emoji + "</span>" +
          '<span class="tl-rs-aten-txt">' + esc(a.texto) + '<small>' + (a.nivel === "alta" ? "Urgente" : a.nivel === "media" ? "Importante" : "Cuando puedas") + "</small></span>" +
          '<a class="tl-btn tl-btn--sec tl-btn--sm" href="' + a.href + '">' + esc(a.btn) + "</a></li>").join("") + "</ul>"
        : '<div class="tl-rs-ok"><span aria-hidden="true">✨</span><strong>Todo al día</strong><small>Sin pedidos atrasados, sin pedidos web por revisar y la vitrina completa.</small></div>') +
      "</section>" +

      '<section class="tl-card"><h2>Próximos 7 días <span class="tl-rs-sub">' + esc(plural(total7, "pedido", "pedidos")) + " · " + esc(plata(dias.reduce((s, x) => s + x.total, 0))) + "</span></h2>" +
      '<div class="tl-rs-graf">' +
      '<div class="tl-rs-eje" aria-hidden="true"><span>' + tope + "</span><span>" + (tope / 2) + "</span><span>0</span></div>" +
      '<div class="tl-rs-semana" role="list">' + dias.map((x, k) => {
        const etq = k === 0 ? "Hoy" : x.d.toLocaleDateString("es-CL", { weekday: "short" }).replace(".", "");
        const cerrado = x.bloqueado ? "Bloqueado" : x.domingo && !x.n ? "Cerrado" : "";
        const tip = fechaLarga(x.f) + ": " + (x.bloqueado ? "día bloqueado · " : x.domingo ? "domingo · " : "") + plural(x.n, "pedido", "pedidos") + (x.total ? " · " + plata(x.total) : "");
        return '<a class="tl-rs-dia' + (k === 0 ? " is-hoy" : "") + (cerrado ? " is-cerrado" : "") + (x.bloqueado ? " is-bloq" : "") + '" href="#/inicio" data-ir-dia="' + x.f + '" role="listitem" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
          '<span class="tl-rs-dia-barra">' + (x.n ? '<i style="height:' + ((x.n / tope) * 100).toFixed(1) + '%"><b>' + x.n + "</b></i>" : "") +
          (cerrado ? '<span class="tl-rs-dia-bloq">' + cerrado + "</span>" : "") + "</span>" +
          '<span class="tl-rs-dia-etq">' + esc(etq) + "<small>" + x.d.getDate() + "</small>" +
          '<em>' + (x.total ? esc(plataCorta(x.total)) : "&nbsp;") + "</em></span></a>";
      }).join("") + "</div></div>" +
      (total7 ? '<p class="tl-rs-graf-nota">El día con más trabajo es <strong>' + esc(diaMasCargado.f === hIso ? "hoy" : fechaLarga(diaMasCargado.f)) + "</strong> (" + esc(plural(diaMasCargado.n, "pedido", "pedidos")) + "). Toca un día para verlo en el calendario.</p>" : '<p class="tl-rs-graf-nota">No hay pedidos para los próximos 7 días.</p>') +
      (pedidos7.length ? '<h3 class="tl-rs-graf-tit">Próximas entregas</h3><ul class="tl-mini-lista">' + pedidos7.slice(0, 6).map((p) => itemCompacto(p, true)).join("") + "</ul>" +
        (pedidos7.length > 6 ? '<p class="tl-mini-mas">y ' + (pedidos7.length - 6) + ' más · <a href="#/inicio">ver en Inicio</a></p>' : "") : "") +
      "</section>" +

      "</div>" +

      '<div class="tl-rs-col">' +
      '<section class="tl-card"><h2>Estado de guscake.cl</h2><ul class="tl-rs-estado">' + estado.map((e) =>
        '<li><a href="' + e[4] + '"><span class="tl-rs-estado-ico" aria-hidden="true">' + e[0] + "</span>" +
        '<span class="tl-rs-estado-txt"><strong>' + esc(e[1]) + "</strong><small>" + esc(e[2]) + "</small></span>" +
        '<span class="tl-rs-punto tl-rs-punto--' + e[3] + '">' + ESTADO_TXT[e[3]] + "</span></a></li>").join("") + "</ul>" +
      '<p class="tl-ayuda-hoja" style="margin:12px 0 0"><a href="../" target="_blank" rel="noopener">Abrir guscake.cl ↗</a></p></section>' +

      '<section class="tl-card"><h2>Actividad reciente</h2>' +
      (historial && historial.length
        ? '<ul class="tl-feed">' + historial.map((e) =>
          '<li class="tl-feed-item"><span class="tl-avatar">' + esc(inicialDe(e.nombre)) + "</span>" +
          '<span class="tl-feed-txt"><span><strong>' + esc(e.nombre) + "</strong> " + esc(e.texto) + "</span><small>" + esc(haceCuanto(e.creado)) + "</small></span></li>").join("") + "</ul>"
        : '<p class="tl-ayuda-hoja" style="margin:0">' + (historial === null ? "Para guardar el historial, vuelve a ejecutar supabase.sql (guía, paso 2)." : "Todavía no hay actividad.") + "</p>") +
      '<a class="tl-btn tl-btn--sec tl-btn--full" href="#/control/actividad" style="margin-top:12px">Ver toda la actividad</a></section>' +
      '<section class="tl-card"><h2>Accesos rápidos</h2><div class="tl-atajos">' +
      '<a href="#/inicio" data-nuevo-pedido>' + ico("pedidos") + "<strong>Nuevo pedido</strong><small>Anotarlo ahora</small></a>" +
      '<a href="#/web/cupones">' + ico("web") + "<strong>Ofertas</strong><small>Descuento a un producto</small></a>" +
      '<a href="#/web/galeria">' + ico("web") + "<strong>Galería</strong><small>Subir fotos de encargos</small></a>" +
      '<a href="#/web/ajustes">' + ico("ajustes") + "<strong>Ajustes</strong><small>Pago en línea, precios y avisos</small></a>" +
      '<a href="#/reportes/mes">' + ico("reportes") + "<strong>Reporte del mes</strong><small>PDF o Excel en un clic</small></a>" +
      '<a href="https://analytics.google.com/" target="_blank" rel="noopener">' + ico("control") + "<strong>Visitas</strong><small>Google Analytics</small></a>" +
      "</div></section>" +
      "</div></div>";

    const alCambiar = () => { const el = document.getElementById("rs-conectados"); if (el && S.conectados) el.textContent = listaConectados().length; };
    document.addEventListener("gc:presencia", alCambiar);
    alSalirVista = () => document.removeEventListener("gc:presencia", alCambiar);
    // Tocar un día del gráfico abre Inicio con ese día elegido; tocar un pedido lo abre.
    main.onclick = (e) => {
      if (e.target.closest("[data-acc=meta]")) return formMeta();
      const d = e.target.closest("[data-ir-dia]");
      if (d) { const f = d.dataset.irDia, x = desdeIso(f); EP.y = x.getFullYear(); EP.m = x.getMonth(); EP.sel = f; EP.tab = "cal"; return; }
      const v = e.target.closest("[data-acc=ver-pedido]");
      if (v) { const p = pedidos.find((x) => String(x.id) === v.dataset.id); if (p) verPedido(p, () => navegar()); }
    };
  }


  /* ------------------------------------------------------------------
     PANEL DE CONTROL · Visitas de guscake.cl (anónimas, sin cookies)
     ------------------------------------------------------------------ */
  const EV = { dias: 30 };
  const PAGINAS_NOMBRE = { "/": "Inicio", "/index.html": "Inicio", "/encargos/": "Encargos y Arma tu torta", "/banqueteria-catering/": "Banquetería",
    "/galeria/": "Galería", "/preguntas-frecuentes/": "Preguntas frecuentes", "/cursos-online/": "Cursos", "/mayoristas.html": "Mayoristas" };
  const nombrePagina = (p) => PAGINAS_NOMBRE[p] || PAGINAS_NOMBRE[String(p).replace(/index\.html$/, "")] || p;
  function nombreOrigen(o) {
    const x = String(o || "");
    if (x === "directo") return "Directo (enlace guardado o escrito)";
    if (/google\./.test(x)) return "Google";
    if (/instagram/.test(x)) return "Instagram";
    if (/facebook|fb\.com/.test(x)) return "Facebook";
    if (/whatsapp|wa\.me/.test(x)) return "WhatsApp";
    if (/tiktok/.test(x)) return "TikTok";
    if (/bing\./.test(x)) return "Bing";
    return x;
  }
  async function vistaVisitas(main, vigente) {
    let R = null, error = null;
    try { R = await api.rpc("resumen_visitas", { p_dias: EV.dias }); } catch (e) { error = e; }
    if (!vigente()) return;
    const chips = '<div class="tl-chips" role="group" aria-label="Período">' + [[7, "7 días"], [30, "30 días"], [90, "90 días"]].map(([d, n]) =>
      '<button type="button" class="tl-chip' + (EV.dias === d ? " is-activo" : "") + '" data-dias="' + d + '" aria-pressed="' + (EV.dias === d) + '">' + n + "</button>").join("") + "</div>";
    const cab = '<div class="tl-head"><div><h1>Visitas de guscake.cl</h1><p>Cuántas personas entran, qué productos miran y cuántas terminan pidiendo. Sin cookies ni datos personales.</p></div>' + chips + "</div>";
    main.onclick = (e) => { const b = e.target.closest("[data-dias]"); if (b) { EV.dias = +b.dataset.dias; navegar(); } };
    if (error || !R) {
      main.innerHTML = cab + '<div class="tl-aviso">Para medir las visitas, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase y publica <strong>secciones.js</strong> y <strong>script.js</strong>. Desde ese momento se empiezan a contar.</div>';
      return;
    }
    const ses = R.sesiones || 0;
    const pct = (n, de) => (de ? Math.round((n / de) * 100) : 0);
    // Serie diaria completa (con ceros).
    const porDia = {}; (R.por_dia || []).forEach((x) => { porDia[x.d] = x.s; });
    const pedDia = {}; (R.pedidos_dia || []).forEach((x) => { pedDia[x.d] = x.n; });
    const dias = [];
    for (let i = EV.dias - 1; i >= 0; i--) { const f = iso(sumarDias(new Date(), -i)); dias.push({ f, s: porDia[f] || 0, p: pedDia[f] || 0 }); }
    const maxD = Math.max(4, ...dias.map((d) => d.s));
    const tope = maxD <= 4 ? 4 : Math.ceil(maxD / 4) * 4;
    const cadaEtq = EV.dias <= 7 ? 1 : EV.dias <= 30 ? 5 : 15;
    const embudo = [["Visitaron la página", ses], ["Miraron un producto", R.con_producto || 0], ["Agregaron al carrito", R.con_carrito || 0], ["Hicieron un pedido web", R.pedidos_web || 0]];
    const lista = (items, vacio) => items.length ? '<ul class="tl-vis-lista">' + items.map((x) =>
      '<li><span class="tl-vis-n">' + esc(x.n) + '</span><span class="tl-vis-barra"><i style="width:' + Math.max(2, x.pct).toFixed(1) + '%"></i></span><strong>' + esc(x.v) + "</strong></li>").join("") + "</ul>" : '<p class="tl-mini-vacio">' + vacio + "</p>";
    const maxProd = Math.max(1, ...(R.productos || []).map((x) => x.vistas + x.carrito));
    const maxPag = Math.max(1, ...(R.paginas_top || []).map((x) => x.n));
    const maxOri = Math.max(1, ...(R.origenes || []).map((x) => x.n));
    main.innerHTML = cab +
      '<div class="tl-metricas tl-metricas--4">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Visitas</span><strong>' + ses + '</strong><small class="tl-delta">personas distintas en ' + EV.dias + " días</small></div>" +
      '<div class="tl-metrica"><span>Páginas vistas</span><strong>' + (R.paginas || 0) + '</strong><small class="tl-delta">' + (ses ? (R.paginas / ses).toFixed(1).replace(".", ",") + " por visita" : "—") + "</small></div>" +
      '<div class="tl-metrica"><span>Agregaron al carrito</span><strong>' + (R.con_carrito || 0) + '</strong><small class="tl-delta">' + pct(R.con_carrito || 0, ses) + "% de las visitas</small></div>" +
      '<div class="tl-metrica"><span>Pedidos web</span><strong class="tl-pos">' + (R.pedidos_web || 0) + '</strong><small class="tl-delta">conversión ' + pct(R.pedidos_web || 0, ses) + "%</small></div></div>" +
      '<div class="tl-dos">' +
      '<section class="tl-card"><h2>Visitas por día</h2>' +
      '<div class="tl-vis-graf"><div class="tl-vis-eje"><span>' + tope + "</span><span>" + tope / 2 + "</span><span>0</span></div>" +
      '<div class="tl-vis-cols" role="img" aria-label="Visitas por día">' + dias.map((d, i) =>
        '<div class="tl-vis-col" data-tip="' + esc(fechaCorta(d.f) + ": " + d.s + (d.s === 1 ? " visita" : " visitas") + (d.p ? " · " + d.p + (d.p === 1 ? " pedido web" : " pedidos web") : "")) + '">' +
        '<i style="height:' + ((d.s / tope) * 100).toFixed(1) + '%"></i>' + (d.p ? '<b class="tl-vis-ped" aria-hidden="true"></b>' : "") +
        '<small>' + (i % cadaEtq === 0 || i === dias.length - 1 ? esc(desdeIso(d.f).getDate()) : "") + "</small></div>").join("") + "</div></div>" +
      '<p class="tl-vis-nota"><b class="tl-vis-ped"></b> día con pedidos web · Pasa el dedo o el mouse sobre una barra para ver el detalle.</p></section>' +
      '<section class="tl-card"><h2>Del interés al pedido</h2><ul class="tl-vis-embudo">' + embudo.map(([n, v], i) =>
        '<li><div><span>' + esc(n) + "</span><strong>" + v + (i ? ' <small>' + pct(v, ses) + "%</small>" : "") + '</strong></div><span class="tl-vis-barra tl-vis-barra--' + i + '"><i style="width:' + Math.max(2, pct(v, ses || 1)).toFixed(1) + '%"></i></span></li>').join("") + "</ul>" +
      '<p class="tl-vis-nota">Celular: <strong>' + pct(R.movil || 0, ses) + "%</strong> de las visitas · Computador: <strong>" + (ses ? 100 - pct(R.movil || 0, ses) : 0) + "%</strong></p></section></div>" +
      '<div class="tl-tres">' +
      '<section class="tl-card"><h2>Productos más mirados</h2>' + lista((R.productos || []).map((x) => ({ n: x.n, v: x.vistas + " vistas" + (x.carrito ? " · " + x.carrito + " al carrito" : ""), pct: ((x.vistas + x.carrito) / maxProd) * 100 })), "Todavía nadie ha mirado productos en este período.") + "</section>" +
      '<section class="tl-card"><h2>Páginas más visitadas</h2>' + lista((R.paginas_top || []).map((x) => ({ n: nombrePagina(x.p), v: String(x.n), pct: (x.n / maxPag) * 100 })), "Sin visitas en este período.") + "</section>" +
      '<section class="tl-card"><h2>De dónde llegan</h2>' + lista((R.origenes || []).map((x) => ({ n: nombreOrigen(x.o), v: String(x.n), pct: (x.n / maxOri) * 100 })), "Sin visitas en este período.") + "</section></div>" +
      '<p class="tl-vis-nota" style="margin-top:12px">Se cuenta cada visita con un número al azar que dura solo mientras la pestaña está abierta: sin cookies, sin IP y sin datos personales. No se cuentan los dispositivos del equipo ni los robots.</p>';
  }

  /* ------------------------------------------------------------------
     PANEL DE CONTROL · Seguridad: respaldo, ingresos y sesiones
     ------------------------------------------------------------------ */
  const ESG = { soloFallidos: false };
  async function vistaSeguridad(main, vigente) {
    const [ingresos, perfiles] = await Promise.all([
      api.listar("ingresos", { orden: ["-creado"], limite: 200 }).catch(() => null),
      api.listar("perfiles", { orden: ["nombre"] }),
    ]);
    if (!vigente()) return;
    const nombreDe = (g) => { const pf = perfiles.find((x) => x.id === g.usuario) || perfiles.find((x) => (x.email || "").toLowerCase() === (g.email || "").toLowerCase()); return pf ? pf.nombre || pf.email : g.email || "Desconocido"; };
    const fallidos24 = (ingresos || []).filter((g) => !g.ok && Date.now() - new Date(g.creado).getTime() < 864e5).length;
    const otros = perfiles.filter((p) => p.id !== S.user.id && p.activo);
    main.innerHTML =
      '<div class="tl-head"><div><h1>Seguridad y respaldo</h1><p>Descarga una copia de todo, revisa quién entró y desde dónde, y cierra sesiones a distancia.</p></div></div>' +
      '<div class="tl-dos">' +
      '<section class="tl-card tl-respaldo"><h2>Respaldo descargable</h2><p>Un archivo Excel con una hoja por cada cosa: pedidos, clientes, productos, insumos, recetas, gastos, cupones y usuarios. Guárdalo en tu computador o en Drive, por si acaso.</p>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="respaldo">⬇ Descargar respaldo (Excel)</button></section>' +
      '<section class="tl-card"><h2>Cerrar sesión a distancia</h2><p class="tl-ayuda-hoja" style="margin:-4px 0 10px">Si alguien pierde el celular o deja la sesión abierta en otro computador. Tendrá que volver a ingresar con su contraseña.</p>' +
      (otros.length ? '<ul class="tl-cambios">' + otros.map((p) => '<li class="tl-cambio"><span class="tl-cambio-txt">' + esc(p.nombre || p.email) + " " + chipRol(p.rol) +
        "<small>" + esc((p.ultimo_acceso ? "Último acceso " + haceCuanto(p.ultimo_acceso) : "Todavía no ha entrado") + (p.horario && p.rol !== "admin" ? " · 🕘 " + textoHorario(p.horario) : "")) + "</small></span>" +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="cerrar-ses" data-id="' + esc(p.id) + '">Cerrar sus sesiones</button></li>').join("") + "</ul>" : '<p class="tl-mini-vacio">No hay otras personas con acceso.</p>') + "</section></div>" +
      '<section class="tl-card"><div class="tl-cambios-cab"><h2>Registro de ingresos</h2><small>Cada vez que alguien entra al panel (desde qué dispositivo y a qué hora) y los intentos fallidos. Se guarda 6 meses.</small></div>' +
      (ingresos === null ? '<div class="tl-aviso">Para guardar los ingresos, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase.</div>' :
        (fallidos24 >= 5 ? '<div class="tl-error" style="margin-bottom:10px">⚠ ' + fallidos24 + " intentos fallidos en las últimas 24 horas. Si no fueron del equipo, cambia las contraseñas.</div>" : "") +
        '<div class="tl-chips" role="group" aria-label="Filtrar ingresos" style="margin-bottom:10px"><button type="button" class="tl-chip' + (!ESG.soloFallidos ? " is-activo" : "") + '" data-fil="todos">Todos</button>' +
        '<button type="button" class="tl-chip' + (ESG.soloFallidos ? " is-activo" : "") + '" data-fil="fallidos">Solo intentos fallidos (' + ingresos.filter((g) => !g.ok).length + ")</button></div>" +
        '<div id="seg-ingresos"></div>') + "</section>";
    function pintarIngresos() {
      const $i = document.getElementById("seg-ingresos");
      if (!$i) return;
      const l = ingresos.filter((g) => !ESG.soloFallidos || !g.ok);
      if (!l.length) { $i.innerHTML = '<p class="tl-mini-vacio">' + (ESG.soloFallidos ? "No hay intentos fallidos. 👍" : "Todavía no hay ingresos registrados.") + "</p>"; return; }
      let dia = "", html = "";
      l.forEach((g) => {
        const f = diaDe(g.creado);
        if (f !== dia) { if (dia) html += "</ul>"; dia = f; html += '<h3 class="tl-cambios-dia">' + esc(diaRel(f)) + '</h3><ul class="tl-cambios">'; }
        html += '<li class="tl-cambio ' + (g.ok ? "tl-cambio--ok" : "tl-cambio--borrar") + '"><span class="tl-cambio-txt"><strong>' + esc(nombreDe(g)) + "</strong> " + (g.ok ? "entró al panel" : "no pudo entrar" + (g.motivo ? " · " + esc(g.motivo) : "")) +
          "<small>" + esc(horaCorta(g.creado) + (g.dispositivo ? " · " + g.dispositivo : "") + (!g.ok && g.email ? " · " + g.email : "")) + "</small></span>" +
          '<span class="tl-ing-ico" aria-label="' + (g.ok ? "Correcto" : "Fallido") + '">' + (g.ok ? "✓" : "✕") + "</span></li>";
      });
      $i.innerHTML = html + "</ul>";
    }
    if (ingresos) pintarIngresos();
    main.onclick = async (e) => {
      const fil = e.target.closest("[data-fil]");
      if (fil) { ESG.soloFallidos = fil.dataset.fil === "fallidos"; main.querySelectorAll("[data-fil]").forEach((b) => b.classList.toggle("is-activo", b === fil)); return pintarIngresos(); }
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      if (b.dataset.acc === "respaldo") return descargarRespaldo(b);
      if (b.dataset.acc === "cerrar-ses") { const p = perfiles.find((x) => x.id === b.dataset.id); if (p) cerrarSesionesDe(p, b); }
    };
  }
  // Libro de Excel (formato XML de Excel: se abre directo en Excel, Numbers o Google Sheets).
  function libroExcel(hojas) {
    const x = (v) => String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const celda = (v) => {
      if (v == null || v === "") return "<Cell/>";
      if (typeof v === "number" && isFinite(v)) return '<Cell><Data ss:Type="Number">' + v + "</Data></Cell>";
      if (typeof v === "boolean") v = v ? "sí" : "no";
      if (typeof v === "object") v = JSON.stringify(v);
      return '<Cell><Data ss:Type="String">' + x(v) + "</Data></Cell>";
    };
    return '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Styles><Style ss:ID="c"><Font ss:Bold="1"/><Interior ss:Color="#F3E7D3" ss:Pattern="Solid"/></Style></Styles>' +
      hojas.map(([nombre, filas]) => {
        const cols = [];
        filas.forEach((f) => Object.keys(f).forEach((k) => { if (cols.indexOf(k) === -1) cols.push(k); }));
        return '<Worksheet ss:Name="' + x(nombre.replace(/[:\\/?*\[\]]/g, " ").slice(0, 31)) + '"><Table>' +
          (cols.length ? "<Row>" + cols.map((c) => '<Cell ss:StyleID="c"><Data ss:Type="String">' + x(c) + "</Data></Cell>").join("") + "</Row>" +
            filas.map((f) => "<Row>" + cols.map((c) => celda(f[c])).join("") + "</Row>").join("") : '<Row><Cell><Data ss:Type="String">Sin datos</Data></Cell></Row>') +
          "</Table></Worksheet>";
      }).join("") + "</Workbook>";
  }
  async function descargarRespaldo(btn) {
    try {
      await conBoton(btn, async () => {
        const leer = (t, o) => api.listar(t, o || { orden: ["id"] }).catch(() => []);
        const [pedidos, productos, insumos, recetas, recIns, gastos, cupones, categorias, perfiles] = await Promise.all([
          leer("pedidos"), leer("productos"), leer("insumos"), leer("recetas"), leer("receta_insumos"), leer("gastos"), leer("cupones"),
          leer("categorias", {}), leer("perfiles", { orden: ["nombre"] }),
        ]);
        const clientes = indiceClientes(pedidos).sort((a, b) => b.total - a.total).map((c) => ({ nombre: c.nombre, telefono: c.telefono, direccion: c.direccion, pedidos: c.n, total: c.total, primer_pedido: c.primero, ultimo_pedido: c.ultimo, estado: estadoCliente(c)[1] }));
        const nomIns = {}; insumos.forEach((i) => { nomIns[i.id] = i.nombre; });
        const nomRec = {}; recetas.forEach((r2) => { nomRec[r2.id] = r2.nombre; });
        const hojas = [
          ["Pedidos", pedidos], ["Clientes", clientes], ["Productos", productos], ["Insumos", insumos], ["Recetas", recetas],
          ["Insumos de cada receta", recIns.map((l) => Object.assign({ receta: nomRec[l.receta_id] || "", insumo: nomIns[l.insumo_id] || "" }, l))],
          ["Gastos", gastos], ["Cupones", cupones], ["Categorías", categorias],
          ["Usuarios", perfiles.map((p) => ({ nombre: p.nombre, email: p.email, perfil: rolTxt(p.rol), acceso: p.activo, permisos: p.rol === "admin" ? "todo" : (p.permisos || ["todo"]).join(", "), horario: p.horario ? textoHorario(p.horario) : "", ultimo_acceso: p.ultimo_acceso }))],
        ];
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["\ufeff" + libroExcel(hojas)], { type: "application/vnd.ms-excel;charset=utf-8" }));
        a.download = "respaldo-guscake-" + hoyIso() + ".xls";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
      toast("Respaldo descargado");
    } catch (ex) { toast(errMsg(ex), true); }
  }

  /* ------------------------------------------------------------------
     PANEL DE CONTROL (solo admin): quién está conectado y actividad
     ------------------------------------------------------------------ */
  const TIPOS_ACT = [["", "Todo"], ["pedidos", "Pedidos"], ["web", "Página web"], ["dinero", "Gastos y costos"], ["equipo", "Equipo"], ["conexion", "Conexiones"]];
  function tipoActividad(e) {
    const t = String(e.texto || "");
    if (e.tipo === "conexion" || /se ha conectado/.test(t)) return "conexion";
    if (/pedido/.test(t)) return "pedidos";
    if (/página|vitrina|categoría|inventario|cupón/.test(t)) return "web";
    if (/gasto|insumo|receta|ajustes/.test(t)) return "dinero";
    return "equipo";
  }
  const ECT = { persona: "", tipo: "", buscar: "", mas: false };   // filtros de la actividad (se conservan al recargar)
  async function vistaControl(main, vigente) {
    const [perfiles, abiertos, historial, cambiosRec] = await Promise.all([
      api.listar("perfiles", { orden: ["nombre"] }),
      api.listar("pedidos", { filtros: [["estado", "in", ["pendiente", "preparacion", "listo"]]] }),
      // null = falta ejecutar supabase.sql (tabla «actividad»)
      api.listar("actividad", { orden: ["-creado"], limite: ECT.mas ? 200 : 40 }).catch(() => null),
      // Cambios de los últimos 7 días que se pueden deshacer (null = falta ejecutar supabase.sql).
      api.listar("historial_cambios", { filtros: [["creado", "gte", new Date(Date.now() - 7 * 864e5).toISOString()]], orden: ["-creado"], limite: 150 })
        .then((l) => l.filter((h) => TABLAS_HIST.indexOf(h.tabla) > -1)).catch(() => null),
    ]);
    if (!vigente()) return;
    const tope = () => (ECT.mas ? 200 : 40);
    const pend = perfiles.filter((p) => !p.activo).length;
    const rutaTxt = (r) => { const k = RUTAS[r] ? r : ALIAS[r] ? ALIAS[r].split("/")[0] : ""; return RUTAS[k] ? RUTAS[k].titulo : "Inicio"; };
    void abiertos;

    // Actividad: lo guardado en la base + las conexiones vistas en esta sesión.
    const idsGuardados = new Set((historial || []).map((h) => h.id));
    let eventos = (historial || []).map((h) => ({ id: h.id, nombre: h.nombre, texto: h.texto, creado: h.creado, usuario: h.usuario }))
      .concat(S.eventos.filter((e) => !e.id || !idsGuardados.has(e.id)))
      .sort((a, b) => String(b.creado).localeCompare(String(a.creado)))
      .slice(0, tope());
    let hayMas = !ECT.mas && historial !== null && historial.length >= 40;
    const personas = () => Array.from(new Set(perfiles.map((p) => p.nombre || p.email).concat(eventos.map((e) => e.nombre)).filter(Boolean))).sort((a, b) => a.localeCompare(b, "es"));

    main.innerHTML =
      '<div class="tl-head"><div><h1>Actividad del equipo</h1><p>Quién está conectado y qué ha cambiado cada persona.</p></div>' +
      '<a class="tl-btn tl-btn--admin" href="#/control/usuarios">' + IC.usuarios + "Autorizar usuarios</a></div>" +

      '<section class="tl-card tl-cambios-card" id="cambios-card"></section>' +
      '<section class="tl-ctl-hero">' +
      '<div class="tl-ctl-hero-num"><span class="tl-envivo">En vivo</span><strong id="ctl-n">–</strong><span id="ctl-n-txt">conectados ahora</span></div>' +
      '<div class="tl-ctl-hero-gente" id="ctl-conectados"></div></section>' +

      (pend ? '<a class="tl-aviso tl-ctl-pend" href="#/control/usuarios">' + IC.usuarios + "<span><strong>" + (pend === 1 ? "1 persona espera" : pend + " personas esperan") + " acceso.</strong> Autorízalas en Usuarios →</span></a>" : "") +

      '<div class="tl-dos">' +
      '<section class="tl-card"><h2>Actividad reciente</h2>' +
      '<p class="tl-ayuda-hoja" style="margin:-4px 0 12px">Cada vez que alguien agrega, cambia o elimina algo, aparece aquí y te llega un aviso flotante.</p>' +
      (historial === null ? '<div class="tl-aviso" style="margin-bottom:10px">Para guardar el historial, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase (guía, paso 2). Mientras tanto solo se ven las conexiones de ahora.</div>' : "") +
      '<div class="tl-act-filtros">' +
      '<div class="tl-chips tl-chips--envolver" id="act-tipos" role="group" aria-label="Tipo de actividad">' + TIPOS_ACT.map((t) =>
        '<button type="button" class="tl-chip' + (ECT.tipo === t[0] ? " is-activo" : "") + '" data-tipo="' + t[0] + '" aria-pressed="' + (ECT.tipo === t[0]) + '">' + esc(t[1]) + "</button>").join("") + "</div>" +
      '<div class="tl-act-fila"><select id="act-persona" aria-label="Persona"></select>' +
      '<input id="act-buscar" type="text" inputmode="search" autocomplete="off" placeholder="Buscar en la actividad…" aria-label="Buscar en la actividad" value="' + esc(ECT.buscar) + '"></div></div>' +
      '<p class="tl-act-cuenta" id="act-cuenta" aria-live="polite"></p>' +
      '<ul class="tl-feed" id="ctl-feed"></ul>' +
      '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" id="act-mas" style="margin-top:12px" hidden>Ver actividad más antigua</button></section>' +
      '<section class="tl-card"><h2>Equipo</h2><ul class="tl-lista tl-equipo" id="ctl-equipo"></ul></section></div>';

    // Cambios recientes: deshacer un error (producto borrado, precio mal puesto, pedido eliminado…).
    const nombreDe = (id) => { const pf = perfiles.find((x) => x.id === id); return pf ? pf.nombre || pf.email : "Alguien"; };
    const $cambios = document.getElementById("cambios-card");
    function pintarCambios() {
      const tope8 = ECT.masCambios ? 150 : 6;
      $cambios.innerHTML = '<div class="tl-cambios-cab"><h2>Cambios recientes</h2><small>Si alguien se equivocó (borró un producto, puso mal un precio, eliminó un pedido), deshazlo aquí. Se guardan 45 días.</small></div>' +
        (cambiosRec === null ? '<div class="tl-aviso">Para poder deshacer cambios, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase.</div>'
          : cambiosRec.length ? htmlCambios(cambiosRec.slice(0, tope8), ultimosPorFila(cambiosRec), nombreDe) +
            (cambiosRec.length > tope8 ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" data-acc="mas-cambios" style="margin-top:10px">Ver los ' + cambiosRec.length + " cambios de la semana</button>" : "")
          : '<p class="tl-mini-vacio">Sin cambios en los últimos 7 días.</p>');
    }
    pintarCambios();
    $cambios.addEventListener("click", (e) => {
      if (e.target.closest("[data-acc=mas-cambios]")) { ECT.masCambios = true; return pintarCambios(); }
      const b = e.target.closest("[data-acc=deshacer]");
      if (!b) return;
      e.stopPropagation();
      const h = (cambiosRec || []).find((x) => String(x.id) === b.dataset.hid);
      if (h) deshacerCambio(h, b, () => navegar());
    });

    const $feed = document.getElementById("ctl-feed");
    const $persona = document.getElementById("act-persona");
    const $mas = document.getElementById("act-mas");
    function pintarPersonas() {
      const lista = personas();
      if (ECT.persona && lista.indexOf(ECT.persona) === -1) lista.push(ECT.persona);
      $persona.innerHTML = '<option value="">Todo el equipo</option>' + lista.map((n) => '<option' + (n === ECT.persona ? " selected" : "") + ">" + esc(n) + "</option>").join("");
    }
    const diaTxt = (f) => {
      const h = hoyIso();
      if (f === h) return "Hoy";
      if (f === iso(sumarDias(new Date(), -1))) return "Ayer";
      return fechaLarga(f).replace(/^./, (c) => c.toUpperCase());
    };
    function pintarFeed() {
      const q = sinTilde(ECT.buscar);
      const lista = eventos.filter((e) =>
        (!ECT.tipo || tipoActividad(e) === ECT.tipo) &&
        (!ECT.persona || e.nombre === ECT.persona) &&
        (!q || sinTilde(e.nombre + " " + e.texto).indexOf(q) !== -1));
      const filtrando = ECT.tipo || ECT.persona || q;
      document.getElementById("act-cuenta").textContent = filtrando
        ? (lista.length === 1 ? "1 movimiento" : lista.length + " movimientos") + " de " + eventos.length + " · "
        : "";
      if (filtrando) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "tl-enlace"; b.dataset.acc = "limpiar"; b.textContent = "Quitar filtros";
        document.getElementById("act-cuenta").appendChild(b);
      }
      let dia = "";
      $feed.innerHTML = lista.length
        ? lista.map((e) => {
          const d = e.creado ? iso(new Date(e.creado)) : "";
          const cab = d && d !== dia ? '<li class="tl-feed-dia">' + esc(diaTxt(d)) + "</li>" : "";
          if (d) dia = d;
          return cab + '<li class="tl-feed-item' + (tipoActividad(e) === "conexion" ? " is-conexion" : "") + '"><span class="tl-avatar">' + esc(inicialDe(e.nombre)) + "</span>" +
            '<span class="tl-feed-txt"><span><strong>' + esc(e.nombre) + "</strong> " + esc(e.texto) + "</span>" +
            "<small>" + esc(haceCuanto(e.creado)) + " · " + esc(horaCorta(e.creado)) + "</small></span></li>";
        }).join("")
        : '<li class="tl-vacio">' + (filtrando ? "Nada coincide con los filtros." : "Todavía no hay actividad. Aquí verás lo que el equipo agregue o cambie.") + "</li>";
      $mas.hidden = !hayMas;
    }
    pintarPersonas();
    main.onclick = async (e) => {
      const chip = e.target.closest("[data-tipo]");
      if (chip) {
        ECT.tipo = chip.dataset.tipo;
        main.querySelectorAll("[data-tipo]").forEach((b) => { const on = b === chip; b.classList.toggle("is-activo", on); b.setAttribute("aria-pressed", String(on)); });
        return pintarFeed();
      }
      if (e.target.closest("[data-acc=limpiar]")) {
        ECT.tipo = ""; ECT.persona = ""; ECT.buscar = "";
        document.getElementById("act-buscar").value = "";
        main.querySelectorAll("[data-tipo]").forEach((b) => { const on = !b.dataset.tipo; b.classList.toggle("is-activo", on); b.setAttribute("aria-pressed", String(on)); });
        pintarPersonas();
        return pintarFeed();
      }
      if (e.target === $mas) {
        try {
          const todo = await conBoton($mas, () => api.listar("actividad", { orden: ["-creado"], limite: 200 }));
          ECT.mas = true; hayMas = false;
          const ids = new Set(todo.map((h) => h.id));
          eventos = todo.map((h) => ({ id: h.id, nombre: h.nombre, texto: h.texto, creado: h.creado, usuario: h.usuario }))
            .concat(eventos.filter((x) => !x.id || !ids.has(x.id)))
            .sort((a, b) => String(b.creado).localeCompare(String(a.creado))).slice(0, 200);
          pintarPersonas();
          pintarFeed();
        } catch (ex) { toast(errMsg(ex), true); }
      }
    };
    $persona.addEventListener("change", () => { ECT.persona = $persona.value; pintarFeed(); });
    document.getElementById("act-buscar").addEventListener("input", (e) => { ECT.buscar = e.target.value; pintarFeed(); });

    let espera = 0;
    function pintarConectados() {
      const el = document.getElementById("ctl-conectados");
      if (!el) return;
      const lista = listaConectados();
      const enLinea = {};
      lista.forEach((c) => { enLinea[c.id] = c; });
      // Equipo: conectados primero, luego por último acceso
      const equipo = perfiles.slice().sort((a, b) =>
        (enLinea[b.id] ? 1 : 0) - (enLinea[a.id] ? 1 : 0) || String(b.ultimo_acceso || "").localeCompare(String(a.ultimo_acceso || "")));
      document.getElementById("ctl-equipo").innerHTML = equipo.map((p) => {
        const c = enLinea[p.id];
        return '<li class="tl-item"><span class="tl-avatar">' + esc(inicialDe(p.nombre || p.email)) + (c ? '<i class="tl-punto"></i>' : "") + "</span>" +
          '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.nombre || p.email) + (p.id === S.user.id ? ' <small style="color:var(--suave)">(tú)</small>' : "") + "</span>" +
          '<span class="tl-item-sub">' + (c
            ? '<span class="tl-pos">Conectado ahora</span> · en ' + esc(rutaTxt(c.ruta)) + " · " + esc((c.dispositivos || []).join(" y ") || "—")
            : p.ultimo_acceso ? "Última vez " + esc(haceCuanto(p.ultimo_acceso)) : "Todavía no ha entrado") + "</span></span>" +
          '<span class="tl-item-der">' + (p.activo ? chipRol(p.rol) : '<span class="tl-estado tl-estado--cancelado">Sin acceso</span>') + "</span></li>";
      }).join("");

      if (!S.conectados) {
        el.innerHTML = espera < 6
          ? '<span class="tl-ctl-hero-nota"><span class="tl-spinner"></span> Conectando…</span>'
          : '<span class="tl-ctl-hero-nota">No se pudo activar la vista en vivo. Vuelve a ejecutar <strong>supabase.sql</strong> (guía, paso 2) y recarga.</span>';
        return;
      }
      document.getElementById("ctl-n").textContent = lista.length;
      document.getElementById("ctl-n-txt").textContent = lista.length === 1 ? "conectado ahora" : "conectados ahora";
      el.innerHTML = lista.map((c) =>
        '<span class="tl-ctl-persona"><span class="tl-avatar">' + esc(inicialDe(c.nombre)) + '<i class="tl-punto"></i></span>' +
        "<span><strong>" + esc(c.nombre) + (c.id === S.user.id ? " (tú)" : "") + "</strong>" +
        "<small>En " + esc(rutaTxt(c.ruta)) + " · " + esc((c.dispositivos || []).join(" y ") || "—") + "</small></span></span>").join("");
    }
    pintarFeed();
    pintarConectados();
    const alCambiar = () => pintarConectados();
    const alActividad = (ev) => {
      eventos.unshift(ev.detail);
      eventos = eventos.slice(0, tope());
      pintarFeed();
    };
    const reloj = setInterval(() => { espera++; if (!S.conectados) pintarConectados(); }, 1000);
    const relojFeed = setInterval(pintarFeed, 60000); // refresca «hace X min»
    document.addEventListener("gc:presencia", alCambiar);
    document.addEventListener("gc:actividad", alActividad);
    alSalirVista = () => {
      document.removeEventListener("gc:presencia", alCambiar);
      document.removeEventListener("gc:actividad", alActividad);
      clearInterval(reloj); clearInterval(relojFeed);
    };
  }

  /* ------------------------------------------------------------------
     AJUSTES DEL CÁLCULO
     ------------------------------------------------------------------ */
  const OPCIONES_AVISO = [[2880, "2 días antes"], [1440, "1 día antes"], [240, "4 horas antes"], [120, "2 horas antes"], [60, "1 hora antes"], [30, "30 minutos antes"]];

  // Interruptor del pago en línea. Se guarda junto a las secciones de la página
  // (clave «pago») y lo respeta la función «pagos» de Supabase.
  function htmlPagoWeb(on, detalle, alerta) {
    return '<div class="tl-seccion-web' + (on ? "" : " is-off") + '">' +
      '<span class="tl-seccion-web-ico" aria-hidden="true">' + (on ? "💳" : "🔴") + "</span>" +
      '<div class="tl-seccion-web-txt"><strong>Pago en línea ' + (on ? "activado" : "desactivado") + "</strong><small>" + esc(detalle) + "</small></div>" +
      '<label class="tl-cat-switch tl-seccion-web-sw"><input type="checkbox" role="switch" aria-label="Pago en línea" data-pago-web' + (on ? " checked" : "") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (on ? "Activado" : "Desactivado") + "</span></label>" +
      (alerta ? '<div class="tl-aviso tl-pago-alerta" role="alert">' + esc(alerta) + "</div>" : "") + "</div>";
  }
  // Pregunta a la función «pagos» lo mismo que ve un cliente. null = no se pudo saber.
  async function pagoWebReal() {
    try {
      const r = await fetch(CFG.supabaseUrl + "/functions/v1/pagos", {
        method: "POST", headers: { apikey: CFG.supabaseKey, "Content-Type": "application/json" }, body: JSON.stringify({ accion: "config" }),
      });
      const d = await r.json();
      return typeof d.activo === "boolean" ? d : null;
    } catch (e) { return null; }
  }
  async function montarPagoWeb(caja) {
    let turno = 0;
    const pintar = async (on) => {
      const mio = ++turno;
      const texto = on ? "Los clientes ven «Pagar ahora» en su boleta." : "Los clientes no ven «Pagar ahora»: solo pueden pedir por WhatsApp.";
      caja.innerHTML = htmlPagoWeb(on, texto);
      const real = await pagoWebReal();
      if (mio !== turno || !caja.isConnected) return;
      const alerta = !real ? "No pudimos comprobar cómo lo ven los clientes. Recarga esta página en un momento."
        : !on && real.activo ? "La página todavía permite pagar en línea: falta actualizar la función «pagos» en Supabase (paso 16 de la guía)."
        : on && !real.activo ? "Está activado aquí, pero los clientes no ven el botón: revisa en Supabase que PAGO_MODO diga «real» y que estén las claves de la pasarela."
        : "";
      if (!alerta && !(on && real.pasarela)) return;
      const foco = caja.contains(document.activeElement);
      caja.innerHTML = htmlPagoWeb(on, on && real && real.activo && real.pasarela ? "Los clientes ven «Pagar ahora» en su boleta y pagan con " + real.pasarela + "." : texto, alerta);
      if (foco) caja.querySelector("[data-pago-web]").focus();
    };
    caja.addEventListener("change", async (e) => {
      const sw = e.target.closest("[data-pago-web]");
      if (!sw) return;
      const on = sw.checked;
      turno++;
      sw.disabled = true;
      try {
        await guardarSeccion("pago", on);
        toast(on ? "Pago en línea activado" : "Pago en línea desactivado: los pedidos llegan por WhatsApp");
        pintar(on);
      } catch (ex) { sw.checked = !on; sw.disabled = false; toast(errMsg(ex), true); }
    });
    try {
      const f = ((await api.leerContenido("secciones")) || []).find((x) => x && x.clave === "pago");
      await pintar(!(f && /^no$/i.test(f.activo || "")));
    } catch (ex) { caja.innerHTML = '<div class="tl-aviso">No pudimos leer el estado del pago en línea. Recarga la página.</div>'; }
  }

  async function vistaAjustes(main) {
    const a = S.ajustes;
    const campo = (nombre, etiqueta, ayuda, step) =>
      '<label class="tl-campo"><span>' + etiqueta + '</span><input name="' + nombre + '" type="number" inputmode="decimal" min="0" step="' + step + '" value="' + esc(a[nombre]) + '"><small>' + ayuda + "</small></label>";
    const avisos = Array.isArray(a.avisos_minutos) ? a.avisos_minutos : [1440, 120];
    main.innerHTML =
      '<div class="tl-head"><div><h1>Ajustes</h1><p>Pago en línea, cálculo de precios, avisos de entregas y punto de partida de la ruta.</p></div></div>' +
      '<div id="aj-pago" class="tl-pago-web"></div>' +
      '<div class="tl-dos tl-dos--filas"><div>' +
      '<section class="tl-card"><h2>Cálculo de precios</h2><form class="tl-form" id="f-aj" novalidate>' +
      campo("valor_hora", "Valor de tu hora de trabajo ($)", "Cuánto quieres ganar por cada hora que dedicas a un producto.", "100") +
      campo("gastos_fijos_pct", "Gastos operativos (%)", "Porcentaje que se suma al costo para cubrir gas, electricidad, agua, arriendo y desgaste de equipos. Cada receta puede tener el suyo.", "0.5") +
      campo("margen_pct", "Ganancia general (%)", "Se aplica sobre el costo total. Cada receta puede tener su propio porcentaje.", "1") +
      campo("redondeo", "Redondear el precio a múltiplos de ($)", "Ej: 500 → un precio de $17.230 se sugiere como $17.500. Usa 0 para no redondear.", "10") +
      '<button type="submit" class="tl-btn tl-btn--pri">Guardar cálculo</button></form></section>' +
      '<section class="tl-card"><h2>Cómo se calcula</h2><ol style="margin:0;padding-left:18px;font-size:0.9rem;display:grid;gap:8px">' +
      "<li><strong>Insumos:</strong> lo que cuesta la cantidad usada de cada ingrediente, según el precio al que lo compraste.</li>" +
      "<li><strong>+ Mano de obra:</strong> horas de trabajo × valor hora.</li>" +
      "<li><strong>+ Extras:</strong> caja, base, toppers, velas…</li>" +
      "<li><strong>+ Gastos operativos (gas, electricidad…):</strong> el porcentaje de arriba sobre todo lo anterior. Así se obtiene el <strong>costo total</strong>.</li>" +
      "<li><strong>+ Ganancia:</strong> el porcentaje sobre el costo total, y se redondea hacia arriba.</li></ol>" +
      '<div class="tl-aviso" style="margin-top:14px">Si emites boletas con IVA, recuerda que el precio sugerido no incluye impuestos.</div></section>' +
      "</div><div>" +
      '<section class="tl-card"><h2>Avisos de entregas</h2><form class="tl-form" id="f-avisos" novalidate>' +
      '<p class="tl-ayuda-hoja" style="margin:0">Cuándo avisar antes de cada entrega pendiente. También se avisa de cada pedido nuevo hecho en la página web. Llegan por correo y como notificación a los celulares donde cada persona las activó (en <a href="#/perfil">Mi perfil</a>).</p>' +
      '<div class="tl-chips tl-chips--envolver">' + OPCIONES_AVISO.map((o) =>
        '<label class="tl-chip tl-chip-check"><input type="checkbox" name="av" value="' + o[0] + '"' + (avisos.indexOf(o[0]) !== -1 ? " checked" : "") + "><span>" + o[1] + "</span></label>").join("") + "</div>" +
      "<small style=\"color:var(--suave)\">Si un pedido no tiene hora, se calcula como si fuera a las 10:00. No se avisa de pedidos entregados ni eliminados.</small>" +
      '<div class="tl-campo"><span>Enviar los correos de aviso a</span><div class="tl-correos" id="av-correos"></div>' +
      (esAdmin()
        ? '<div class="tl-dir-fila"><input type="email" id="av-nuevo" inputmode="email" placeholder="correo@ejemplo.cl" autocomplete="off"><button type="button" class="tl-btn tl-btn--sec" data-acc="add-correo">Agregar</button></div>' +
          "<small>Agrega uno o más correos. Si no agregas ninguno, cada persona del equipo los recibe en su propio correo.</small>"
        : "<small>Los correos de aviso los elige el administrador.</small>") + "</div>" +
      '<button type="submit" class="tl-btn tl-btn--pri">Guardar avisos</button></form></section>' +
      '<section class="tl-card"><h2>Partida de la ruta del día</h2><form class="tl-form" id="f-partida" novalidate>' +
      '<label class="tl-campo"><span>Dirección de la pastelería</span><div class="tl-dir-fila"><input name="partida_direccion" placeholder="Calle 123, San Pedro de la Paz" autocomplete="off" value="' + esc(a.partida_direccion || "") + '">' +
      '<button type="button" class="tl-btn tl-btn--sec" data-acc="ubicar-partida">Ubicar</button></div></label>' +
      '<div class="tl-mapa" id="aj-mapa"></div><small id="aj-geo" style="color:var(--suave)">' + (a.partida_lat != null ? "📍 Ubicación guardada. Arrastra el pin si necesitas corregirla." : "Escribe la dirección y pulsa Ubicar, o toca el mapa.") + "</small>" +
      '<button type="submit" class="tl-btn tl-btn--pri">Guardar partida</button></form></section>' +
      "</div></div>";

    montarPagoWeb(document.getElementById("aj-pago"));

    const guardarAjustes = async (btn, fila, msg) => {
      fila.actualizado = new Date().toISOString();
      try {
        const nuevo = await conBoton(btn, () => api.actualizar("ajustes", 1, fila));
        S.ajustes = Object.assign({}, S.ajustes, fila, nuevo || {});
        toast(msg);
      } catch (ex) { toast(errMsg(ex), true); }
    };

    const f = document.getElementById("f-aj");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = leerForm(f);
      guardarAjustes(f.querySelector("[type=submit]"), {
        valor_hora: Math.max(0, Math.round(num(d.valor_hora))),
        gastos_fijos_pct: Math.max(0, num(d.gastos_fijos_pct)),
        margen_pct: Math.max(0, num(d.margen_pct)),
        redondeo: Math.max(0, Math.round(num(d.redondeo))),
      }, "Cálculo guardado");
    });

    const fa = document.getElementById("f-avisos");
    // Lista de correos que reciben los avisos (solo el administrador la cambia).
    let correos = (Array.isArray(a.avisos_correos) ? a.avisos_correos : []).slice();
    const $correos = document.getElementById("av-correos");
    const pintarCorreos = () => {
      $correos.innerHTML = correos.length
        ? correos.map((c, i) => '<span class="tl-correo">' + esc(c) + (esAdmin() ? '<button type="button" data-quitar="' + i + '" aria-label="Quitar ' + esc(c) + '">×</button>' : "") + "</span>").join("")
        : '<span class="tl-correo tl-correo--vacio">Cada persona del equipo, en su propio correo</span>';
    };
    pintarCorreos();
    const agregarCorreo = () => {
      const $n = document.getElementById("av-nuevo");
      const c = $n.value.trim().toLowerCase();
      if (!c) return;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return toast("Ese correo no parece válido.", true);
      if (correos.indexOf(c) === -1) correos.push(c);
      $n.value = ""; pintarCorreos();
      toast("Correo agregado: pulsa «Guardar avisos»");
    };
    fa.addEventListener("click", (e) => {
      const q = e.target.closest("[data-quitar]");
      if (q) { correos.splice(+q.dataset.quitar, 1); pintarCorreos(); return; }
      if (e.target.closest("[data-acc=add-correo]")) agregarCorreo();
    });
    const $nuevo = document.getElementById("av-nuevo");
    if ($nuevo) $nuevo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); agregarCorreo(); } });
    fa.addEventListener("submit", (e) => {
      e.preventDefault();
      const pendiente = $nuevo && $nuevo.value.trim();
      if (pendiente) agregarCorreo();
      const elegidos = Array.prototype.map.call(fa.querySelectorAll("[name=av]:checked"), (x) => Number(x.value)).sort((x, y) => y - x);
      const fila = { avisos_minutos: elegidos };
      if (esAdmin()) fila.avisos_correos = correos.slice();
      guardarAjustes(fa.querySelector("[type=submit]"), fila, elegidos.length ? "Avisos guardados" : "Avisos desactivados");
    });

    // Punto de partida con mapa (mismo buscador que los pedidos).
    const fp = document.getElementById("f-partida");
    const geo = document.getElementById("aj-geo");
    let lat = a.partida_lat, lng = a.partida_lng;
    const mapa = crearMapa(document.getElementById("aj-mapa"), lat, lng, true, (ll) => {
      lat = ll.lat; lng = ll.lng;
      geo.textContent = "📍 Pin movido. Pulsa «Guardar partida».";
    });
    async function ubicar() {
      const texto = fp.partida_direccion.value.trim();
      if (texto.length < 5) { geo.textContent = "Escribe la dirección con su comuna."; return; }
      geo.textContent = "Buscando…";
      try {
        const r = await api.geocodificar(texto);
        if (!r) { geo.textContent = "No la encontré. Revisa la dirección o toca el punto en el mapa."; return; }
        lat = r.lat; lng = r.lng;
        if (mapa) mapa.mover(lat, lng);
        geo.textContent = "📍 " + r.nombre + ". Si el pin no está exacto, arrástralo.";
      } catch (ex) { geo.textContent = "No se pudo buscar la dirección ahora."; }
    }
    fp.querySelector("[data-acc=ubicar-partida]").addEventListener("click", ubicar);
    fp.partida_direccion.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ubicar(); } });
    fp.addEventListener("submit", (e) => {
      e.preventDefault();
      guardarAjustes(fp.querySelector("[type=submit]"), { partida_direccion: fp.partida_direccion.value.trim(), partida_lat: lat == null ? null : lat, partida_lng: lng == null ? null : lng }, "Punto de partida guardado");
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
    api = envolverActividad(api);

    api.onAuth((evento) => {
      if (evento === "PASSWORD_RECOVERY") { modoClave = true; pantallaNuevaClave(); }
      if (evento === "SIGNED_OUT" && S.user && !saliendo) { salirPresencia(); S.user = S.perfil = null; pantallaLogin(); }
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
