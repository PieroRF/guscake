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
    cobro: svg('<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18.5h2M12 18.5h4M16 15v0"/>'),
    gastos: svg('<path d="M3 7h18v12H3z"/><path d="M3 7l3-3h12l3 3"/><circle cx="12" cy="13" r="2.5"/>'),
    perfil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    usuarios: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>'),
    ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
    inventario: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    camara: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    // Íconos de rol: corona = administrador, gorro de chef = pastelero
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
      escucharCambios(tablas, alCambiar) {
        let ch = sb.channel("cambios-panel");
        tablas.forEach((t) => { ch = ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => alCambiar(t)); });
        ch.subscribe();
        return { salir: () => sb.removeChannel(ch) };
      },
      // Pedidos que llegan desde la página web, al instante.
      escucharPedidos(alNuevo) {
        const ch = sb.channel("pedidos-web")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "pedidos", filter: "origen=eq.web" }, (m) => alNuevo(m.new))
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
  const enlaceGoogleMaps = (p) => p.lat != null
    ? "https://www.google.com/maps/search/?api=1&query=" + p.lat + "," + p.lng
    : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.direccion);
  const enlaceWaze = (p) => p.lat != null
    ? "https://waze.com/ul?ll=" + p.lat + "," + p.lng + "&navigate=yes"
    : "https://waze.com/ul?q=" + encodeURIComponent(p.direccion) + "&navigate=yes";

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
      };
      if (sinMovimiento()) return fin();
      fondo.classList.add("is-cerrando");
      setTimeout(fin, 170);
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

  let saliendo = false;
  async function salir() {
    saliendo = true;
    salirPresencia();
    try { await api.salir(); } catch (e) { /* sin conexión: igual se limpia */ }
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
      texto: "Todo lo que se ve en guscake.cl: los productos de la vitrina y las demás secciones.",
      tabs: [
        ["productos", "Productos", vistaInventario],
        ["avisos", "Avisos", vistaHoja("avisos")],
        ["cupones", "Cupones", vistaCupones],
        ["bloqueos", "Días bloqueados", vistaBloqueos],
        ["arma_torta", "Arma tu torta", vistaHoja("arma_torta")],
        ["banqueteria", "Banquetería", vistaHoja("banqueteria")],
      ],
    },
    reportes: {
      titulo: "Reportes",
      texto: "Cómo va el negocio: el resumen del mes y los productos que más se venden.",
      tabs: [
        ["mes", "Reporte del mes", vistaReporte],
        ["ranking", "Ranking de productos", vistaRanking],
      ],
    },
    control: {
      titulo: "Panel de control",
      texto: "Solo para administradores: actividad del equipo y quién puede entrar.",
      admin: true,
      tabs: [
        ["actividad", "Actividad", vistaControl],
        ["usuarios", "Usuarios", vistaUsuarios],
      ],
    },
  };
  function vistaGrupo(clave) {
    return async (main, vigente) => {
      const g = GRUPOS[clave];
      const sub = g.tabs.find((x) => x[0] === subRuta()) || g.tabs[0];
      main.innerHTML =
        '<div class="tl-grupo-cab' + (g.admin ? " tl-grupo-cab--admin" : "") + '">' +
        '<div class="tl-grupo-tit"><h1>' + (g.admin ? iconoRol("admin") : "") + esc(g.titulo) + "</h1><p>" + esc(g.texto) + "</p></div>" +
        '<nav class="tl-subtabs" aria-label="' + esc(g.titulo) + '">' + g.tabs.map((x) =>
          '<a href="#/' + clave + "/" + x[0] + '"' + (x === sub ? ' class="is-activo" aria-current="page"' : "") + ">" + esc(x[1]) + "</a>").join("") +
        "</nav></div>" +
        '<div class="tl-sub">' + ESQUELETO.replace('<div class="tl-esq tl-esq--tit"></div><div class="tl-esq tl-esq--sub"></div>', "") + "</div>";
      document.title = sub[1] + " · " + g.titulo + " · Administración GusCake";
      if (clave === "web") leerSecciones().then(() => { if (vigente()) marcarSubtabs(); });
      await sub[2](main.querySelector(".tl-sub"), vigente);
    };
  }
  // Las pestañas de secciones apagadas en la página llevan una marca «apagada».
  function marcarSubtabs() {
    document.querySelectorAll('.tl-subtabs a[href^="#/web/"]').forEach((a) => {
      const k = a.getAttribute("href").split("/")[2];
      if (!SECCION_INFO[k]) return;
      const off = SEC_WEB[k] === false;
      a.classList.toggle("is-off", off);
      a.title = off ? "Sección apagada en guscake.cl" : "";
    });
  }
  // Direcciones antiguas que ahora viven dentro de un grupo.
  const ALIAS = { pedidos: "inicio", inventario: "web/productos", usuarios: "control/usuarios" };

  const RUTAS = {
    inicio: { titulo: "Inicio", icono: "inicio", vista: vistaInicio },
    cobro: { titulo: "Costos", icono: "cobro", vista: vistaCobro },
    gastos: { titulo: "Gastos", icono: "gastos", vista: vistaGastos },
    reportes: { titulo: "Reportes", icono: "reportes", vista: vistaGrupo("reportes") },
    web: { titulo: "Página web", icono: "web", vista: vistaGrupo("web") },
    ruta: { titulo: "Ruta del día", icono: "pedidos", vista: vistaRuta, oculta: true },
    ajustes: { titulo: "Ajustes", icono: "ajustes", vista: vistaAjustes, pc: true },
    perfil: { titulo: "Mi perfil", icono: "perfil", vista: vistaPerfil },
    control: { titulo: "Panel de control", icono: "control", vista: vistaGrupo("control"), pc: true, admin: true },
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
    if (!RUTAS[rutaActual()] && !ALIAS[rutaActual()]) history.replaceState(null, "", location.pathname + "#/inicio");
    navegar();
    // Registro del último acceso y aviso de presencia (no bloquean la pantalla).
    api.actualizar("perfiles", user.id, { ultimo_acceso: new Date().toISOString() }).catch(() => {});
    entrarPresencia();
    escucharPedidosWeb();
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
  }

  /* ------------------------------------------------------------------
     Actividad del equipo: cada cambio queda anotado y el administrador
     lo ve al instante en una ventana flotante (3 segundos).
     ------------------------------------------------------------------ */
  const HOJAS_NOMBRE = { avisos: "Avisos", arma_torta: "Arma tu torta", banqueteria: "Banquetería", secciones: "secciones encendidas", vitrina: "orden de la vitrina", bloqueos: "días bloqueados" };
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
      if (solo("estado")) return "marcó un pedido como «" + (ESTADOS[d.estado] || d.estado) + "»";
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
  function envolverActividad(base) {
    const a = Object.assign({}, base);
    const anotar = (texto) => {
      ultimaEscritura = Date.now();
      if (!texto || !base.anotar || !S.user) return;
      const nombre = String((S.perfil && S.perfil.nombre) || S.user.email || "").slice(0, 80);
      Promise.resolve().then(() => base.anotar(nombre, texto)).catch(() => { /* sin tabla aún: no molesta */ });
    };
    a.crear = async (tabla, fila) => { const r = await base.crear(tabla, fila); anotar(textoActividad("crear", tabla, fila)); return r; };
    a.crearVarios = async (tabla, filas) => { const r = await base.crearVarios(tabla, filas); if (filas && filas.length) anotar(textoActividad("crear", tabla, filas[0])); return r; };
    a.actualizar = async (tabla, id, cambios) => { const r = await base.actualizar(tabla, id, cambios); anotar(textoActividad("actualizar", tabla, cambios, id)); return r; };
    a.borrar = async (tabla, id) => { const r = await base.borrar(tabla, id); anotar(textoActividad("borrar", tabla, null, id)); return r; };
    a.borrarDonde = async (tabla, col, val) => { const r = await base.borrarDonde(tabla, col, val); anotar(textoActividad("borrar", tabla, { [col]: val })); return r; };
    if (base.guardarContenido) a.guardarContenido = async (clave, filas) => { const r = await base.guardarContenido(clave, filas); anotar("actualizó la página web (" + (HOJAS_NOMBRE[clave] || clave) + ")"); return r; };
    if (base.cambiarClave) a.cambiarClave = async (clave) => { const r = await base.cambiarClave(clave); anotar("cambió su contraseña"); return r; };
    return a;
  }

  /* ------------------------------------------------------------------
     Datos al día: cuando alguien del equipo agrega o cambia algo (en este
     u otro equipo), la pantalla abierta se vuelve a cargar sola.
     ------------------------------------------------------------------ */
  const TABLAS_DE = {
    inicio: ["pedidos", "gastos", "contenido"], ruta: ["pedidos"], gastos: ["gastos"],
    cobro: ["insumos", "recetas", "receta_insumos", "ajustes", "productos"],
    web: ["productos", "categorias", "categorias_ocultas", "contenido", "cupones", "pedidos"],
    reportes: ["pedidos", "gastos", "productos"],
    ajustes: ["ajustes"],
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
  function escucharCambios() {
    if (canalCambios || !api.escucharCambios) return;
    const todas = Array.from(new Set([].concat.apply([], Object.keys(TABLAS_DE).map((k) => TABLAS_DE[k]))));
    try {
      canalCambios = api.escucharCambios(todas, (t) => {
        // Lo que acaba de guardar esta misma pantalla ya se ve: no hace falta recargar.
        if (Date.now() - ultimaEscritura < 2500) return;
        pedirRefresco(t);
      });
    } catch (e) { canalCambios = null; }
  }
  // Al volver a la app (iPhone, otra pestaña), se trae lo último si pasó un rato.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { ocultoDesde = Date.now(); return; }
    if (refrescoPendiente || (ocultoDesde && Date.now() - ocultoDesde > 20000)) pedirRefresco();
  });

  S.eventos = [];
  let canalActividad = null;
  function escucharEquipo() {
    if (!esAdmin() || canalActividad || !api.escucharActividad) return;
    try {
      canalActividad = api.escucharActividad((fila) => {
        if (!fila || fila.usuario === S.user.id) return;
        nuevoEvento({ id: fila.id, nombre: fila.nombre, texto: fila.texto, creado: fila.creado });
      });
    } catch (e) { canalActividad = null; }
  }
  // Un evento nuevo: ventana flotante y aviso al panel de control (si está abierto).
  function nuevoEvento(ev) {
    S.eventos.unshift(ev);
    S.eventos.length = Math.min(S.eventos.length, 50);
    avisoFlotante(ev);
    document.dispatchEvent(new CustomEvent("gc:actividad", { detail: ev }));
  }
  const inicialDe = (n) => String(n || "?").trim().charAt(0).toUpperCase() || "?";
  let $flotantes = null;
  function avisoFlotante(ev) {
    if (!$flotantes) {
      $flotantes = document.createElement("div");
      $flotantes.className = "tl-flotantes";
      $flotantes.setAttribute("role", "status");
      $flotantes.setAttribute("aria-live", "polite");
      document.body.appendChild($flotantes);
    }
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
  // Aviso inmediato cuando entra un pedido desde la página web.
  let canalPedidos = null;
  function escucharPedidosWeb() {
    if (canalPedidos || !api.escucharPedidos) return;
    try {
      canalPedidos = api.escucharPedidos((p) => {
        toast("🛒 Nuevo pedido web: " + (p.cliente || "") + " · " + (p.producto || ""));
        const r = rutaActual();
        if ((r === "inicio" || r === "pedidos") && !$modalRoot.children.length) navegar();
      });
    } catch (e) { canalPedidos = null; }
  }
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

  // Saludo e inicial de la franja superior
  const saludoTop = () => {
    const primer = String(S.perfil.nombre || "").trim().split(/\s+/)[0];
    return primer ? "Hola, " + primer : S.user.email;
  };
  const inicialTop = () => (String(S.perfil.nombre || S.user.email || "?").trim()[0] || "?").toUpperCase();

  function pintarShell() {
    const nombre = S.perfil.nombre || S.user.email;
    const admin = esAdmin();
    const rolCls = admin ? "admin" : "pastelero";
    const fechaTop = new Date().toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
    const enlaces = Object.keys(RUTAS)
      .filter((k) => (!RUTAS[k].admin || esAdmin()) && !RUTAS[k].oculta)
      .map((k) => {
        const r = RUTAS[k];
        const cls = (r.pc ? "tl-nav-solo-pc" : "") + (r.admin ? " tl-nav-admin" : "");
        const txt = k === "perfil" ? '<span class="tl-nav-solo-pc" style="display:contents">Mi perfil</span>' : esc(r.titulo);
        return (r.admin ? '<span class="tl-nav-sep tl-nav-solo-pc">Administrador</span>' : "") +
          '<a href="#/' + k + '" data-ruta="' + k + '" class="' + cls + '">' + IC[r.icono] +
          (k === "perfil" ? '<span class="tl-nav-txt-perfil">Más</span>' : "<span>" + txt + "</span>") + "</a>";
      }).join("");
    $app.innerHTML =
      '<div class="tl-shell">' +
      '<header class="tl-top tl-top--' + rolCls + '">' +
      '<div class="tl-top-marca"><span class="tl-top-logo"><img src="../img/logo-icon.png" alt=""></span>' +
      '<div class="tl-top-tit"><strong>Administración<span class="tl-top-ico" title="' + esc(rolTxt(S.perfil.rol)) + '">' + (admin ? IC.corona : IC.gorro) + "</span></strong>" +
      "<small>" + (admin ? "Perfil administrador" : "Perfil pastelero") + " · GusCake</small></div></div>" +
      '<div class="tl-top-user"><div class="tl-top-quien"><span class="tl-top-nombre">' + esc(saludoTop()) + '</span><span class="tl-top-fecha">' + esc(fechaTop) + "</span></div>" +
      '<span class="tl-top-avatar" title="' + esc(nombre) + '" aria-hidden="true">' + esc(inicialTop()) + "</span>" +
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
    if (!RUTAS[ruta] || (RUTAS[ruta].admin && !esAdmin())) {
      ruta = "inicio";
      history.replaceState(null, "", location.pathname + "#/inicio");
    }
    document.querySelectorAll(".tl-nav a").forEach((a) => {
      const activo = a.dataset.ruta === ruta || (ruta === "ruta" && a.dataset.ruta === "inicio") || (ruta === "ajustes" || ruta === "control") && a.dataset.ruta === "perfil" && !window.matchMedia("(min-width: 900px)").matches;
      a.classList.toggle("is-activo", activo);
      if (activo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = RUTAS[ruta].titulo + " · Administración GusCake";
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
  const ESTADOS = {
    pendiente: "Pendiente",
    preparacion: "En preparación",
    listo: "Listo",
    entregado: "Entregado",
    cancelado: "Cancelado",
  };
  const PAGOS = { pendiente: "Pago pendiente", pagado: "Pagado" };
  const abierto = (p) => p.estado !== "entregado" && p.estado !== "cancelado";
  const pagado = (p) => p.pago === "pagado";
  const saldo = (p) => (pagado(p) ? 0 : Math.max(0, (p.total || 0) - (p.abono || 0)));
  const chipEstado = (e) => '<span class="tl-estado tl-estado--' + esc(e) + '">' + esc(ESTADOS[e] || e) + "</span>";
  const chipPago = (p) => '<span class="tl-pago tl-pago--' + (pagado(p) ? "si" : "no") + '">' + (pagado(p) ? "Pagado" : "Pago pendiente") + "</span>";
  const modalidad = (p) => (p.entrega === "delivery" ? "Despacho" : "Retiro");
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
    return '<li><button type="button" class="tl-item" data-acc="ver-pedido" data-id="' + p.id + '">' +
      (conFecha ? '<span class="tl-fecha-chip"><b>' + d.getDate() + "</b><small>" + esc(d.toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" : "") +
      '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.cliente) +
      (p.origen === "web" ? ' <span class="tl-web' + (p.web_revisado === false ? " tl-web--nuevo" : "") + '">' + (p.web_revisado === false ? "Nuevo · web" : "Web") + "</span>" : "") +
      '</span><span class="tl-item-sub">' + esc(sub) + "</span></span>" +
      '<span class="tl-item-der">' + chipEstado(p.estado) +
      (p.estado !== "cancelado" ? '<small class="tl-item-sub tl-item-pago">' + iconoPago(p) + (pagado(p) ? '<span class="tl-pos">Pagado</span>' : saldo(p) ? "Debe " + plata(saldo(p)) : "Pago pendiente") + "</small>" : "") +
      "</span></button></li>";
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
    const esDespacho = p.entrega === "delivery";
    const m = abrirModal({
      titulo: p.cliente,
      html:
        '<div style="margin:-6px 0 14px;display:flex;gap:6px;flex-wrap:wrap">' + chipEstado(p.estado) + chipPago(p) + (p.origen === "web" ? '<span class="tl-web">Pedido web</span>' : "") + "</div>" +
        (p.origen === "web" && p.web_revisado === false
          ? '<div class="tl-web-aviso"><strong>🛒 Pedido recibido desde la página web.</strong> Confírmalo con el cliente por WhatsApp, completa lo que falte (hora, abono) y márcalo como revisado.' +
            '<button type="button" class="tl-btn tl-btn--oro tl-btn--sm tl-btn--full" data-acc="revisado" style="margin-top:10px">✓ Marcar como revisado</button></div>'
          : "") +
        '<dl class="tl-desglose">' +
        (Array.isArray(p.items) && p.items.length
          ? '<div class="tl-ver-items"><span class="tl-ver-items-tit">Productos</span><ul>' + p.items.map((it) =>
              '<li><span class="tl-ver-cant">' + (it.cantidad || 1) + '×</span><span class="tl-ver-nom">' + esc(it.nombre) + (it.opcion && !/^precio único$/i.test(it.opcion) ? " <small>" + esc(it.opcion) + "</small>" : "") +
              (it.nota ? '<em>' + esc(it.nota) + "</em>" : "") + "</span>" + '<span class="tl-ver-precio tl-num">' + (it.precio ? plata(it.precio * (it.cantidad || 1)) : "") + "</span></li>").join("") + "</ul></div>"
          : fila("Producto", esc(p.producto))) +
        (p.cupon ? fila("Cupón", esc(p.cupon) + (p.descuento ? " · −" + plata(p.descuento) : "")) : "") +
        fila("Entrega", esc(fechaLarga(p.fecha_entrega)) + (p.hora_entrega ? " · " + esc(hora(p.hora_entrega)) : "")) +
        fila("Modalidad", esDespacho ? "Despacho a domicilio" : "Retiro en tienda") +
        fila("Dirección", esc(p.direccion)) +
        fila("Teléfono", esc(p.telefono)) +
        (p.costo_despacho ? "<div><dt>Despacho</dt><dd>" + plata(p.costo_despacho) + "</dd></div>" : "") +
        "<div><dt>Total</dt><dd>" + plata(p.total) + "</dd></div>" +
        (p.motivo_total ? '<div class="tl-ver-motivo"><dt>Total cambiado a mano</dt><dd>' + esc(p.motivo_total) + "</dd></div>" : "") +
        (p.abono && !pagado(p) ? "<div><dt>Abono</dt><dd>" + plata(p.abono) + "</dd></div>" : "") +
        "<div><dt>Por cobrar</dt><dd class=\"" + (saldo(p) ? "tl-neg" : "tl-pos") + "\">" + (pagado(p) ? "Pagado" : plata(saldo(p))) + "</dd></div>" +
        "</dl>" +
        '<button type="button" class="tl-btn tl-btn--full tl-btn--sm ' + (pagado(p) ? "tl-btn--sec" : "tl-btn--oro") + '" style="margin-top:10px" data-acc="pago">' +
        (pagado(p) ? "Marcar pago como pendiente" : "✓ Marcar como pagado") + "</button>" +
        (esDespacho && (p.direccion || p.lat != null)
          ? (p.lat != null ? '<div class="tl-mapa" id="pd-ver-mapa"></div>' : '<div class="tl-aviso" style="margin-top:12px">Esta dirección no tiene pin en el mapa. Edita el pedido y pulsa «Ubicar».</div>') +
            '<div class="tl-modal-acciones" style="margin-top:10px"><a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceGoogleMaps(p)) + '">Google Maps</a>' +
            '<a class="tl-btn tl-btn--sec tl-btn--sm" target="_blank" rel="noopener" href="' + esc(enlaceWaze(p)) + '">Waze</a></div>'
          : "") +
        (p.detalle ? '<div class="tl-aviso" style="margin-top:12px"><strong>Detalle:</strong> ' + esc(p.detalle) + "</div>" : "") +
        (p.notas ? '<div class="tl-aviso" style="margin-top:8px"><strong>Notas internas:</strong> ' + esc(p.notas) + "</div>" : "") +
        '<div class="tl-campo" style="margin-top:16px"><span>Cambiar estado</span><div style="display:flex;flex-wrap:wrap;gap:6px">' +
        Object.keys(ESTADOS).map((e) => '<button type="button" class="tl-btn tl-btn--sm ' + (e === p.estado ? "tl-btn--pri" : "tl-btn--sec") + '" data-estado="' + e + '">' + ESTADOS[e] + "</button>").join("") +
        "</div></div>" +
        (wa ? '<div class="tl-modal-acciones" style="margin-top:16px">' +
          '<a class="tl-btn tl-btn--sec" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">' + IC.whatsapp + "WhatsApp</a>" +
          '<a class="tl-btn tl-btn--sec" href="tel:+' + wa + '">' + IC.tel + "Llamar</a></div>" : "") +
        '<div class="tl-modal-acciones">' +
        '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Eliminar</button>" +
        '<button type="button" class="tl-btn tl-btn--pri" data-acc="editar">Editar</button></div>',
    });
    const $mapa = m.el.querySelector("#pd-ver-mapa");
    if ($mapa) crearMapa($mapa, p.lat, p.lng, false);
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
      if (b.dataset.acc === "pago") {
        const nuevo = pagado(p) ? "pendiente" : "pagado";
        try {
          await conBoton(b, () => api.actualizar("pedidos", p.id, { pago: nuevo }));
          toast(nuevo === "pagado" ? "Pedido pagado" : "Pago pendiente");
          m.cerrar(); alCambiar();
        } catch (ex) { toast(errMsg(ex), true); }
      }
      if (b.dataset.acc === "revisado") {
        try {
          await conBoton(b, () => api.actualizar("pedidos", p.id, { web_revisado: true }));
          toast("Pedido revisado");
          m.cerrar(); alCambiar();
        } catch (ex) { toast(errMsg(ex), true); }
      }
      if (b.dataset.acc === "editar") { m.cerrar(); formPedido(p, null, alCambiar); }
      if (b.dataset.acc === "borrar") {
        if (!(await confirmar("Eliminar pedido", "Se borrará el pedido de " + p.cliente + ". Esta acción no se puede deshacer."))) return;
        try { await api.borrar("pedidos", p.id); toast("Pedido eliminado"); m.cerrar(); alCambiar(); }
        catch (ex) { toast(errMsg(ex), true); }
      }
    });
  }

  // Datos para el formulario de pedidos: productos de la vitrina, cupones y días
  // bloqueados. Se guardan unos segundos para abrir el formulario al tiro.
  let cacheCatalogo = null;
  async function cargarCatalogo(forzar) {
    if (!forzar && cacheCatalogo && Date.now() - cacheCatalogo.t < 30000) return cacheCatalogo;
    const [productos, categorias, cupones, bloqueos] = await Promise.all([
      api.listar("productos", { orden: ["orden", "id"] }).catch(() => []),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
      api.listar("cupones").catch(() => null),
      api.leerContenido ? api.leerContenido("bloqueos").catch(() => null) : null,
    ]);
    cargarCategorias(categorias);
    cacheCatalogo = { t: Date.now(), productos, cupones, bloqueos: bloqueos || [] };
    return cacheCatalogo;
  }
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
    let cat;
    try { cat = await cargarCatalogo(); } catch (e) { cat = { productos: [], cupones: null, bloqueos: [] }; }
    const v = p || { fecha_entrega: fechaPorDefecto || hoyIso(), entrega: "retiro", estado: "pendiente", pago: "pendiente" };
    // Catálogo: cada producto con cada uno de sus tamaños.
    const ordenCats = Object.keys(CATEGORIAS_VITRINA);
    const CAT = [];
    cat.productos.slice().sort((a, b) => (ordenCats.indexOf(a.categoria) - ordenCats.indexOf(b.categoria)) || ((a.orden || 0) - (b.orden || 0)))
      .forEach((pr) => (pr.opciones && pr.opciones.length ? pr.opciones : [{ label: "", price: 0 }]).forEach((o) => {
        CAT.push({ pid: pr.id, slug: pr.slug, nombre: pr.nombre, opcion: o.label || "", precio: num(o.price) || 0, categoria: pr.categoria, oculto: !pr.visible, unica: (pr.opciones || []).length <= 1 });
      }));
    const idxDe = (it) => CAT.findIndex((c) => it.pid != null && String(c.pid) === String(it.pid) && c.opcion === (it.opcion || ""));
    let items = Array.isArray(v.items) && v.items.length
      ? v.items.map((it) => Object.assign({}, it, { cantidad: Math.max(1, Math.round(num(it.cantidad)) || 1), precio: Math.round(num(it.precio)) || 0, nuevo: it.pid == null }))
      : v.producto ? [{ nombre: v.producto, precio: v.total || 0, cantidad: 1, nuevo: true, legado: true }] : [{ cantidad: 1 }];
    const cupones = (cat.cupones || []).filter((c) => cuponVigente(c) || c.codigo === v.cupon);
    const opcionesCat = (sel) => {
      let html = '<option value="">Elige un producto…</option>', grupo = null;
      CAT.forEach((c, i) => {
        if (c.categoria !== grupo) { if (grupo !== null) html += "</optgroup>"; grupo = c.categoria; html += '<optgroup label="' + esc(CATEGORIAS_VITRINA[c.categoria] || c.categoria) + '">'; }
        const tam = c.unica && /^(precio único)?$/i.test(c.opcion) ? "" : " · " + c.opcion;
        html += '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + esc(c.nombre + tam + (c.precio ? " — " + plata(c.precio) : "") + (c.oculto ? " (oculto)" : "")) + "</option>";
      });
      return html + (grupo !== null ? "</optgroup>" : "");
    };
    const catsSelect = (actual) => Object.keys(CATEGORIAS_VITRINA).map((k) => '<option value="' + esc(k) + '"' + (k === actual ? " selected" : "") + ">" + esc(CATEGORIAS_VITRINA[k]) + "</option>").join("");
    function filaItem(it, k) {
      const i = it.nuevo ? -1 : idxDe(it);
      const perdido = !it.nuevo && i === -1 && it.nombre;   // producto que ya no está en la vitrina
      return '<div class="tl-it' + (it.nuevo ? " tl-it--nuevo" : "") + '" data-k="' + k + '">' +
        '<div class="tl-it-fila">' +
        (it.nuevo
          ? '<span class="tl-it-badge">' + (it.legado ? "Producto" : "Nuevo") + '</span><input class="tl-it-nombre" data-f="nombre" placeholder="Nombre del producto" value="' + esc(it.nombre || "") + '" aria-label="Nombre del producto">'
          : '<select class="tl-it-sel" data-f="sel" aria-label="Producto">' + opcionesCat(i) + (perdido ? '<option value="x" selected>' + esc(it.nombre + (it.opcion ? " · " + it.opcion : "") + " (ya no está en la vitrina)") + "</option>" : "") + "</select>") +
        '<div class="tl-cant" role="group" aria-label="Cantidad">' +
        '<button type="button" data-acc="it-menos" aria-label="Uno menos"' + (it.cantidad <= 1 ? " disabled" : "") + ">−</button>" +
        '<input data-f="cantidad" type="number" inputmode="numeric" min="1" max="999" value="' + (it.cantidad || 1) + '" aria-label="Cantidad">' +
        '<button type="button" data-acc="it-mas" aria-label="Uno más">+</button></div></div>' +
        '<div class="tl-it-fila tl-it-fila--2">' +
        '<label class="tl-it-precio"><span>$</span><input data-f="precio" type="number" inputmode="numeric" min="0" step="1" placeholder="Precio c/u" value="' + (it.precio || "") + '" aria-label="Precio por unidad"></label>' +
        '<input class="tl-it-nota" data-f="nota" placeholder="Observación (sabor, mensaje…)" value="' + esc(it.nota || "") + '" aria-label="Observación">' +
        '<strong class="tl-it-sub tl-num" data-sub>' + (it.precio ? plata(it.precio * (it.cantidad || 1)) : "") + "</strong>" +
        '<button type="button" class="tl-icono-btn tl-it-quitar" data-acc="it-quitar" aria-label="Quitar producto" title="Quitar">' + IC.basura + "</button></div>" +
        (it.nuevo && !it.legado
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
        '<label class="tl-campo"><span>Cliente *</span><input name="cliente" value="' + esc(v.cliente) + '" autocomplete="off" required></label>' +
        '<label class="tl-campo"><span>Teléfono / WhatsApp</span><input name="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678" value="' + esc(v.telefono) + '"></label>' +
        '<div class="tl-campo tl-items-campo"><span>Productos *</span>' +
        '<div class="tl-items" data-items></div>' +
        '<div class="tl-items-acc"><button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="it-agregar">' + IC.mas + "Agregar producto</button>" +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="it-nuevo">' + IC.mas + "Producto nuevo</button></div>" +
        '<small class="tl-items-ayuda">Elige de la vitrina para llevar la cuenta de lo vendido. Si no está, usa «Producto nuevo».</small></div>' +
        (cupones.length ? '<label class="tl-campo"><span>Cupón de descuento</span><select name="cupon"><option value="">Sin cupón</option>' +
          cupones.map((c) => '<option value="' + esc(c.codigo) + '"' + (c.codigo === v.cupon ? " selected" : "") + ">" + esc(textoCupon(c)) + "</option>").join("") + "</select></label>" : "") +
        '<label class="tl-campo"><span>Detalle para el cliente</span><textarea name="detalle" placeholder="Sabor, decoración, mensaje…">' + esc(v.detalle) + "</textarea></label>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Fecha de entrega *</span><input name="fecha_entrega" type="date" value="' + esc(v.fecha_entrega) + '" required></label>' +
        '<label class="tl-campo"><span>Hora</span><input name="hora_entrega" type="time" value="' + esc(hora(v.hora_entrega)) + '"></label></div>' +
        '<p class="tl-fecha-bloqueada" data-bloqueo hidden></p>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Retiro o despacho</span>' + sel("entrega", { retiro: "Retiro en tienda", delivery: "Despacho" }, v.entrega) + "</label>" +
        '<label class="tl-campo"><span>Estado del pedido</span>' + sel("estado", ESTADOS, v.estado) + "</label></div>" +
        '<div class="tl-campo" data-dir><span>Dirección de despacho</span>' +
        '<div class="tl-dir-fila"><input name="direccion" placeholder="Calle 123, San Pedro de la Paz" autocomplete="off" value="' + esc(v.direccion) + '">' +
        '<button type="button" class="tl-btn tl-btn--sec" data-acc="ubicar">Ubicar</button></div>' +
        '<div class="tl-mapa" id="pd-mapa"></div>' +
        '<small id="pd-geo">' + (v.lat != null ? "📍 Ubicación guardada. Arrastra el pin si necesitas corregirla." : "Escribe la dirección con su comuna: el pin aparece solo. También puedes tocar el mapa.") + "</small>" +
        '<input type="hidden" name="lat" value="' + (v.lat != null ? v.lat : "") + '"><input type="hidden" name="lng" value="' + (v.lng != null ? v.lng : "") + '">' +
        '<label class="tl-campo tl-despacho-costo"><span>Costo del despacho ($)</span><input name="costo_despacho" type="number" inputmode="numeric" min="0" step="1" placeholder="0" value="' + (v.costo_despacho || "") + '"></label></div>' +
        '<div class="tl-items-total" data-items-total aria-live="polite"></div>' +
        '<div class="tl-total-manual" data-manual hidden>' +
        '<label class="tl-campo"><span>Total que vas a cobrar ($)</span><input name="total" type="number" inputmode="numeric" min="0" step="1" value="' + (v.total || "") + '"></label>' +
        '<p class="tl-total-aviso" data-aviso-total hidden></p>' +
        '<label class="tl-campo" data-motivo hidden><span>Observación del cambio de precio *</span><textarea name="motivo_total" rows="2" placeholder="Ej.: precio especial por cliente frecuente, incluye vela…">' + esc(v.motivo_total) + "</textarea></label></div>" +
        '<div class="tl-fila"><label class="tl-campo"><span>Estado de pago</span>' + sel("pago", PAGOS, v.pago || "pendiente") + "</label>" +
        '<label class="tl-campo" data-abono><span>Abono recibido ($)</span><input name="abono" type="number" inputmode="numeric" min="0" step="1" placeholder="Opcional" value="' + (v.abono || "") + '"></label></div>' +
        '<p class="tl-saldo-vivo" data-saldo aria-live="polite"></p>' +
        '<label class="tl-campo"><span>Notas internas</span><textarea name="notas" placeholder="Solo las ve el equipo">' + esc(v.notas) + "</textarea></label>" +
        '<div class="tl-error" hidden></div>' +
        '<div class="tl-modal-acciones"><button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button><button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div>' +
        "</form>",
    });
    const f = m.el.querySelector("form");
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
    const verSaldo = () => {
      const t = totalFinal(), a = Math.max(0, Math.round(num(f.abono.value)));
      if (f.pago.value === "pagado") $saldo.innerHTML = t ? "Pagado completo: <strong>" + plata(t) + "</strong>" : "";
      else if (!t) $saldo.textContent = "";
      else if (a > t) $saldo.innerHTML = '<span class="tl-neg">El abono supera el total en ' + plata(a - t) + "</span>";
      else $saldo.innerHTML = (a ? "Abonado " + plata(a) + " · " : "") + "Saldo por cobrar: <strong>" + plata(t - a) + "</strong>";
    };
    const verAbono = () => { abono.hidden = f.pago.value === "pagado"; verSaldo(); };
    f.entrega.addEventListener("change", () => { verDir(); pintarTotal(); });
    f.pago.addEventListener("change", verAbono);
    f.abono.addEventListener("input", verSaldo);

    // ----- Productos del pedido -----
    const $items = f.querySelector("[data-items]");
    const $tot = f.querySelector("[data-items-total]");
    const cuponSel = () => (f.cupon ? cupones.find((c) => c.codigo === f.cupon.value) || null : null);
    const subtotal = () => items.reduce((s, it) => s + (it.precio || 0) * (it.cantidad || 1), 0);
    const esDespacho = () => f.entrega.value === "delivery";
    const costoDespacho = () => (esDespacho() ? Math.max(0, Math.round(num(f.costo_despacho.value))) : 0);
    const calculado = () => subtotal() - descuentoDe(cuponSel(), subtotal()) + costoDespacho();
    // El total se calcula solo. Si lo cambias a mano y no coincide, se pide una observación.
    let totalManual = !!p && Math.round(num(p.total)) !== calculado();
    const calcInicial = calculado();
    const totalFinal = () => (totalManual ? Math.max(0, Math.round(num(f.total.value))) : calculado());
    const $manual = f.querySelector("[data-manual]"), $aviso = f.querySelector("[data-aviso-total]"), $motivo = f.querySelector("[data-motivo]");
    // ¿Hay que exigir la observación? Solo si el total no coincide y algo cambió respecto de lo guardado.
    const exigeMotivo = () => totalManual && totalFinal() !== calculado() && !(p && totalFinal() === Math.round(num(p.total)) && calculado() === calcInicial && p.motivo_total);
    function pintarItems() { $items.innerHTML = items.map(filaItem).join(""); pintarTotal(); }
    function pintarTotal() {
      const sub = subtotal(), c = cuponSel(), desc = descuentoDe(c, sub), unidades = items.reduce((s, it) => s + (it.nombre ? it.cantidad || 1 : 0), 0);
      const calc = calculado(), envio = costoDespacho();
      if (!totalManual) f.total.value = calc || "";
      const fin = totalFinal(), distinto = totalManual && fin !== calc;
      const linea = (t, val, cls) => "<div class='tl-tot-linea" + (cls ? " " + cls : "") + "'><span>" + t + "</span><b class='tl-num'>" + val + "</b></div>";
      $tot.innerHTML =
        linea(unidades ? unidades + (unidades === 1 ? " producto" : " productos") : "Sin productos", plata(sub)) +
        (c ? (desc ? linea("Cupón " + esc(c.codigo), "−" + plata(desc), "tl-pos") : "<div class='tl-tot-linea tl-neg'><span>El cupón " + esc(c.codigo) + " aplica desde " + plata(c.minimo) + "</span></div>") : "") +
        (esDespacho() ? linea("Despacho", envio ? plata(envio) : "Por definir", envio ? "" : "tl-tot-tenue") : "") +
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
        if (!c) { if (e.target.value === "") Object.assign(it, { pid: null, slug: "", nombre: "", opcion: "", precio: 0 }); }
        else Object.assign(it, { pid: c.pid, slug: c.slug, nombre: c.nombre, opcion: c.opcion, precio: c.precio });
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
        if (!items.length) items.push({ cantidad: 1 });
        pintarItems();
      }
    });
    f.querySelector(".tl-items-acc").addEventListener("click", (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      items.push(b.dataset.acc === "it-nuevo" ? { cantidad: 1, nuevo: true } : { cantidad: 1 });
      pintarItems();
      const ult = $items.lastElementChild;
      if (ult) { ult.classList.add("is-nueva"); const c = ult.querySelector(b.dataset.acc === "it-nuevo" ? "[data-f=nombre]" : "[data-f=sel]"); if (c) c.focus(); }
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
    pintarItems(); verDir(); verAbono(); verBloqueo();

    // Geocodificación automática: al terminar de escribir la dirección (o con «Ubicar»).
    async function ubicar(forzar) {
      const texto = f.direccion.value.trim();
      if (!texto || (!forzar && texto === buscada)) return;
      buscada = texto;
      geo.textContent = "Buscando la dirección…";
      try {
        const r = await api.geocodificar(texto);
        if (f.direccion.value.trim() !== texto) return; // cambió mientras buscaba
        if (r) { if (mapa) mapa.mover(r.lat, r.lng); fijar({ lat: r.lat, lng: r.lng }); geo.textContent = "📍 " + r.nombre + " — si el pin no está exacto, arrástralo."; }
        else geo.textContent = "No encontramos esa dirección. Agrega la comuna (ej.: «Los Aromos 455, San Pedro de la Paz») o toca el mapa para marcar el lugar.";
      } catch (ex) { geo.textContent = errMsg(ex); }
    }
    f.direccion.addEventListener("change", () => ubicar(false));
    f.direccion.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ubicar(true); } });
    m.el.querySelector("[data-acc=ubicar]").addEventListener("click", () => ubicar(true));

    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const lista = items.filter((it) => String(it.nombre || "").trim()).map((it) => Object.assign({}, it, { nombre: String(it.nombre).trim(), nota: String(it.nota || "").trim() }));
      if (!d.cliente || !lista.length || !d.fecha_entrega) { err.textContent = !lista.length ? "Agrega al menos un producto (elígelo de la lista o usa «Producto nuevo»)." : "Completa cliente y fecha de entrega."; err.hidden = false; return; }
      if (items.some((it) => it.nuevo && !String(it.nombre || "").trim() && (it.precio || it.nota))) { err.textContent = "Escribe el nombre del producto nuevo."; err.hidden = false; return; }
      const despacho = d.entrega === "delivery";
      if (despacho && !d.direccion) { err.textContent = "Escribe la dirección de despacho."; err.hidden = false; return; }
      const fila = {
        cliente: d.cliente, telefono: d.telefono, producto: resumenItems(lista).slice(0, 300), detalle: d.detalle,
        fecha_entrega: d.fecha_entrega, hora_entrega: d.hora_entrega || null,
        entrega: d.entrega, direccion: despacho ? d.direccion : "",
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
      fila.descuento = descuentoDe(c, subtotal());
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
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
            if (/items|cupon|descuento|costo_despacho|motivo_total/i.test((ex && ex.message) || "")) throw { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía) para guardar los productos del pedido." };
            throw ex;
          }
        });
        toast(p ? "Pedido actualizado" : "Pedido agregado");
        m.cerrar(); alGuardar(fila.fecha_entrega);
      } catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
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

  // Fila compacta para los cuadros de próximas entregas.
  function itemCompacto(p, conFecha) {
    const d = desdeIso(p.fecha_entrega);
    const cuando = conFecha
      ? d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric" }).replace(".", "")
      : (hora(p.hora_entrega) || "Sin hora");
    return '<li><button type="button" class="tl-mini" data-acc="ver-pedido" data-id="' + p.id + '">' +
      '<span class="tl-mini-cuando">' + esc(cuando) + "</span>" +
      '<span class="tl-mini-txt"><strong>' + esc(p.cliente) + "</strong><small>" + esc([p.producto, modalidad(p)].filter(Boolean).join(" · ")) + "</small></span>" +
      iconoPago(p) + "</button></li>";
  }

  async function vistaInicio(main, vigente) {
    const hoy = new Date();
    const y = hoy.getFullYear(), mm = hoy.getMonth();
    const hIso = iso(hoy), mIso = iso(sumarDias(hoy, 1)), semana = iso(sumarDias(hoy, 7));
    const calDesde = primerDia(EP.y, EP.m), calHasta = ultimoDia(EP.y, EP.m);
    const desde = [calDesde, primerDia(y, mm), hIso].sort()[0];
    const hasta = [calHasta, ultimoDia(y, mm), semana].sort()[2];
    const [pedidos, abiertos, gastos, nuevosWeb, bloqueosIni] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", desde], ["fecha_entrega", "lte", hasta]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("pedidos", { filtros: [["estado", "in", ABIERTOS]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("gastos", { filtros: [["fecha", "gte", primerDia(y, mm)], ["fecha", "lte", ultimoDia(y, mm)]] }),
      api.listar("pedidos", { filtros: [["origen", "eq", "web"], ["web_revisado", "eq", false]], orden: ["-creado"] })
        .then((l) => l.filter((p) => p.origen === "web" && p.web_revisado === false)).catch(() => []),
      api.leerContenido ? api.leerContenido("bloqueos").catch(() => null) : null,
    ]);
    if (!vigente()) return;

    const activos = pedidos.filter((p) => p.estado !== "cancelado");
    const deHoy = activos.filter((p) => p.fecha_entrega === hIso);
    const deManana = activos.filter((p) => p.fecha_entrega === mIso);
    const proximos = activos.filter((p) => p.fecha_entrega > mIso && p.fecha_entrega <= semana && abierto(p));
    const atrasados = abiertos.filter((p) => p.fecha_entrega < hIso);
    const porCobrar = abiertos.reduce((s, p) => s + saldo(p), 0);
    const delMes = activos.filter((p) => p.fecha_entrega >= primerDia(y, mm) && p.fecha_entrega <= ultimoDia(y, mm));
    const ventasMes = delMes.reduce((s, p) => s + (p.total || 0), 0);
    const gastosMes = gastos.reduce((s, g) => s + (g.monto || 0), 0);
    const resultado = ventasMes - gastosMes;
    const despachosHoy = deHoy.filter((p) => p.entrega === "delivery" && abierto(p)).length;
    const nombre = (S.perfil.nombre || "").split(" ")[0];
    const todos = pedidos.concat(abiertos, nuevosWeb);

    // ----- Calendario (o lista de pendientes) -----
    function htmlCalendario() {
      const delCal = pedidos.filter((p) => p.fecha_entrega >= calDesde && p.fecha_entrega <= calHasta);
      const top =
        '<div class="tl-cal-top">' +
        '<div class="tl-cal-head"><button type="button" class="tl-icono-btn" data-acc="mes-ant" aria-label="Mes anterior">' + IC.izq + "</button>" +
        "<h2>" + esc(EP.tab === "cal" ? mesNombre(EP.y, EP.m) : "Pedidos pendientes") + "</h2>" +
        '<button type="button" class="tl-icono-btn" data-acc="mes-sig" aria-label="Mes siguiente">' + IC.der + "</button></div>" +
        '<div class="tl-tabs tl-tabs--mini" role="tablist"><button type="button" role="tab" data-tab="cal" class="' + (EP.tab === "cal" ? "is-activo" : "") + '">Calendario</button>' +
        '<button type="button" role="tab" data-tab="lista" class="' + (EP.tab === "lista" ? "is-activo" : "") + '">Pendientes</button></div></div>';
      if (EP.tab === "lista") {
        const grupos = {};
        abiertos.forEach((p) => { (grupos[p.fecha_entrega] = grupos[p.fecha_entrega] || []).push(p); });
        return top.replace(/<button type="button" class="tl-icono-btn" data-acc="mes-(ant|sig)"[^]*?<\/button>/g, "") +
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
      ["L", "M", "M", "J", "V", "S", "D"].forEach((d) => { celdas += '<div class="tl-cal-dow">' + d + "</div>"; });
      for (let i = 0; i < offset; i++) celdas += '<div class="tl-dia is-fuera"></div>';
      for (let d = 1; d <= dias; d++) {
        const f = iso(new Date(EP.y, EP.m, d));
        const lista = (porDia[f] || []).filter((p) => p.estado !== "cancelado");
        const nivel = Math.min(lista.length, 5); // 0 = sin pedidos … 5 = 5 o más (color más intenso)
        const bloq = bloqueoDe(f, bloqueosIni);
        const cls = ["tl-dia", nivel ? "tl-dia--n" + nivel : "", f === hIso ? "is-hoy" : "", f === EP.sel ? "is-sel" : "", bloq ? "is-bloqueado" : ""].join(" ");
        const cuenta = { pagado: 0, abonado: 0, nopagado: 0 };
        lista.forEach((p) => { cuenta[estadoPago(p)]++; });
        const resumenPago = Object.keys(cuenta).filter((k) => cuenta[k]).map((k) => cuenta[k] + " " + PAGO_TXT[k].toLowerCase()).join(", ");
        celdas += '<button type="button" class="' + cls + '" data-dia="' + f + '"' + (bloq ? ' title="' + esc("Día bloqueado" + (bloq.motivo ? ": " + bloq.motivo : "")) + '"' : "") + ' aria-label="' + esc(fechaLarga(f)) + (bloq ? ", día bloqueado" : "") + (lista.length ? ", " + lista.length + " pedido(s): " + resumenPago : "") + '">' +
          "<b>" + d + "</b>" +
          (lista.length ? '<span class="tl-dia-n">' + lista.length + "</span>" : "") +
          (lista.length ? '<span class="tl-dia-pagos" aria-hidden="true">' + lista.slice(0, 4).map(iconoPago).join("") + "</span>" : "") +
          '<span class="tl-dia-chips">' + lista.slice(0, 3).map((p) => '<span title="' + esc((hora(p.hora_entrega) ? hora(p.hora_entrega) + " · " : "") + p.cliente) + '">' + iconoPago(p) + esc(p.cliente) + "</span>").join("") +
          (lista.length > 3 ? "<span>+" + (lista.length - 3) + " más</span>" : "") + "</span></button>";
      }
      const resto = (7 - ((offset + dias) % 7)) % 7;
      for (let i = 0; i < resto; i++) celdas += '<div class="tl-dia is-fuera"></div>';
      const vivos = delCal.filter((p) => p.estado !== "cancelado");
      return top +
        '<div class="tl-cal">' + celdas + "</div>" +
        '<div class="tl-cal-leyenda">' +
        '<span class="tl-cal-escala" title="Cantidad de pedidos del día"><small>Menos</small><i class="tl-dia--n1"></i><i class="tl-dia--n2"></i><i class="tl-dia--n3"></i><i class="tl-dia--n4"></i><i class="tl-dia--n5"></i><small>Más pedidos</small></span>' +
        '<span class="tl-cal-pagos"><span><i class="tl-pi tl-pi--pagado"></i>Pagado</span><span><i class="tl-pi tl-pi--abonado"></i>Abonado</span><span><i class="tl-pi tl-pi--nopagado"></i>No pagado</span></span></div>' +
        '<div class="tl-cal-pie"><span>' + vivos.length + " pedidos en el mes · " + plata(vivos.reduce((s, p) => s + (p.total || 0), 0)) + "</span>" +
        '<button type="button" class="tl-link" data-acc="hoy">Ir a hoy</button></div>';
    }

    // ----- Detalle del día elegido -----
    function htmlDia() {
      const lista = pedidos.filter((p) => p.fecha_entrega === EP.sel);
      return '<h2 class="tl-cap">' + esc(fechaLarga(EP.sel)) + ' <span class="tl-num">(' + lista.length + ")</span></h2>" +
        (lista.length ? '<ul class="tl-lista">' + lista.map((p) => itemPedido(p)).join("") + "</ul>" : '<div class="tl-vacio">Sin pedidos este día.</div>') +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:12px" data-acc="nuevo-dia">' + IC.mas + "Agregar pedido este día</button>";
    }

    // ----- Cuadros pequeños de próximas entregas -----
    const MAX_MINI = 5;
    const mini = (titulo, lista, vacio, conFecha, extra) =>
      '<section class="tl-card tl-card--mini' + (extra || "") + '"><h3>' + titulo + ' <span class="tl-num">' + lista.length + "</span></h3>" +
      (lista.length
        ? '<ul class="tl-mini-lista">' + lista.slice(0, MAX_MINI).map((p) => itemCompacto(p, conFecha)).join("") + "</ul>" +
          (lista.length > MAX_MINI ? '<p class="tl-mini-mas">y ' + (lista.length - MAX_MINI) + " más en el calendario</p>" : "")
        : '<p class="tl-mini-vacio">' + vacio + "</p>") +
      "</section>";

    main.innerHTML =
      '<div class="tl-head"><div><h1>Hola' + (nombre ? ", " + esc(nombre) : "") + '</h1><p class="tl-cap">' + esc(fechaLarga(hIso)) + "</p></div>" +
      '<div class="tl-head-acc">' +
      (esAdmin() ? '<a class="tl-btn tl-btn--sec tl-solo-pc" href="#/control" id="chip-conectados" title="Panel de control"><i class="tl-punto"></i><span>Conectados</span></a>' : "") +
      '<a class="tl-btn tl-btn--sec" href="#/ruta">🚚 Ruta del día</a>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo pedido</button></div></div>" +
      '<div class="tl-metricas">' +
      '<div class="tl-metrica tl-metrica--oscura"><span>Entregas hoy</span><strong>' + deHoy.length + "</strong></div>" +
      '<div class="tl-metrica"><span>Próximos 7 días</span><strong>' + activos.filter((p) => p.fecha_entrega > hIso && p.fecha_entrega <= semana).length + "</strong></div>" +
      '<div class="tl-metrica"><span>Por cobrar</span><strong class="' + (porCobrar ? "tl-neg" : "") + '">' + plata(porCobrar) + "</strong></div>" +
      '<div class="tl-metrica"><span>Resultado del mes</span><strong class="' + (resultado >= 0 ? "tl-pos" : "tl-neg") + '">' + plata(resultado) + "</strong></div></div>" +
      (despachosHoy ? '<a class="tl-ruta-banner" href="#/ruta"><span>🚚 Hoy hay <strong>' + despachosHoy + "</strong> despacho(s) por entregar</span><span>Ver la ruta del día →</span></a>" : "") +
      (atrasados.length ? '<div class="tl-error tl-bloque">Hay <strong>' + atrasados.length + "</strong> pedido(s) con fecha pasada que no están marcados como entregados.</div>" : "") +
      (nuevosWeb.length ? '<section class="tl-card tl-card--web tl-bloque"><h2>🛒 Nuevos desde la página web <span class="tl-num">(' + nuevosWeb.length + ")</span></h2>" +
        '<p class="tl-ayuda-hoja" style="margin:0 0 10px">Ya están en la agenda. Ábrelos para confirmarlos y marcarlos como revisados.</p>' +
        '<ul class="tl-lista">' + nuevosWeb.map((p) => itemPedido(p, true)).join("") + "</ul></section>" : "") +
      '<div class="tl-agenda">' +
      '<section class="tl-card tl-cal-card" id="cal-card">' + htmlCalendario() + "</section>" +
      '<div class="tl-agenda-lado">' +
      '<section class="tl-card" id="dia-card">' + htmlDia() + "</section>" +
      '<section class="tl-card"><h2 class="tl-cap">' + esc(mesNombre(y, mm)) + '</h2><dl class="tl-desglose">' +
      "<div><dt>Pedidos del mes</dt><dd>" + delMes.length + "</dd></div>" +
      "<div><dt>Ventas (pedidos del mes)</dt><dd>" + plata(ventasMes) + "</dd></div>" +
      "<div><dt>Gastos registrados</dt><dd>" + plata(gastosMes) + "</dd></div>" +
      '<div><dt>Resultado</dt><dd class="' + (resultado >= 0 ? "tl-pos" : "tl-neg") + '">' + plata(resultado) + "</dd></div></dl>" +
      '<div class="tl-botones-2"><a class="tl-btn tl-btn--oro tl-rep-link" href="#/reportes/mes">' + IC.reportes + 'Reporte del mes</a><a class="tl-btn tl-btn--sec" href="#/gastos">Ver gastos</a></div>' +
      "</section></div></div>" +
      '<h2 class="tl-seccion">Próximas entregas</h2>' +
      '<div class="tl-proximas">' +
      mini("Hoy", deHoy, "No hay entregas hoy.") +
      mini("Mañana", deManana, "No hay entregas mañana.") +
      mini("Resto de la semana", proximos, "Nada más esta semana.", true) +
      (atrasados.length ? mini("Atrasados", atrasados, "", true, " tl-card--atrasado") : "") +
      "</div>";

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
    main.onclick = (e) => {
      const tab = e.target.closest("[data-tab]");
      if (tab) { EP.tab = tab.dataset.tab; return navegar(); }
      const dia = e.target.closest("[data-dia]");
      if (dia) {
        EP.sel = dia.dataset.dia;
        main.querySelectorAll(".tl-dia.is-sel").forEach((x) => x.classList.remove("is-sel"));
        dia.classList.add("is-sel");
        const card = document.getElementById("dia-card");
        card.innerHTML = htmlDia();
        if (!window.matchMedia("(min-width: 900px)").matches) card.scrollIntoView({ behavior: "smooth", block: "start" });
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
      if (a === "nuevo") return formPedido(null, EP.sel >= hIso ? EP.sel : hIso, recargar);
      if (a === "nuevo-dia") return formPedido(null, EP.sel, recargar);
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

  function costoLinea(l, insumos) {
    const ins = insumos[l.insumo_id];
    if (!ins || !num(l.cantidad)) return { costo: 0, ok: !!ins };
    if (FAMILIA[ins.unidad] !== FAMILIA[l.unidad]) return { costo: 0, ok: false };
    return { costo: costoBase(ins) * num(l.cantidad) * FACTOR[l.unidad], ok: true };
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
      const fam = FAMILIA[ins.unidad];
      if (FAMILIA[l.unidad] !== fam) return;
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
    const parte = porPeso ? pp / prep.peso : 1;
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
      porPeso, parte, pesoProd: pp, unidades: porPeso ? prep.peso / pp : 1,
      costoInsumos, manoObra, extra, fijos, gastosPct, costoTotal, margen, sugerido, ganancia: sugerido - costoTotal,
      venta: v, margenReal: v && costoTotal ? ((v - costoTotal) / costoTotal) * 100 : null,
    };
  }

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
        "<small>" + (etiqueta && etiqueta !== "Por unidad" ? esc(etiqueta) + " · " : "") + (c.porPeso ? "Salen " + dec(Math.floor(c.unidades * 10) / 10) + " por preparación" : "La preparación completa") + (c.extra ? " · incluye empaque" : "") + "</small></div>" : "") +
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
      (c.porPeso ? "<div><dt>Parte de la preparación <small>(" + gr(c.pesoProd) + ")</small></dt><dd>" + dec(Math.round(c.parte * 1000) / 10) + "%</dd></div>" : "") +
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
            : '<div class="tl-vacio" style="margin-bottom:14px">Aún no hay productos en la vitrina. Cuando los agregues en <a href="#/web/productos">Página web → Productos</a> aparecerán aquí para completar su receta.</div>') +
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
              (fam === "u" ? (num(i.peso_unidad) > 0 ? " · " + dec(num(i.peso_unidad)) + " g c/u" : ' · <span class="tl-neg">sin peso por unidad</span>') : "") + "</span></span>" +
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
        '<p style="font-size:0.8rem;color:var(--suave);margin-top:16px">Cada receta define su valor hora, gastos operativos, ganancia y redondeo. Una receta nueva parte con los de Ajustes: valor hora ' + plata(S.ajustes.valor_hora) + " · gastos " + dec(S.ajustes.gastos_fijos_pct) + "% · ganancia " + dec(S.ajustes.margen_pct) + "% · redondeo " + plata(S.ajustes.redondeo) + ' — <a href="#/ajustes">cambiar</a></p>';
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
        '<div class="tl-fila"><label class="tl-campo"><span>Cantidad comprada *</span><input name="cantidad_compra" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v.cantidad_compra) + '"></label>' +
        '<label class="tl-campo"><span>Unidad</span><select name="unidad">' + Object.keys(UNIDADES).map((u) => '<option value="' + u + '"' + (u === v.unidad ? " selected" : "") + ">" + UNIDADES[u] + "</option>").join("") + "</select></label></div>" +
        '<label class="tl-campo"><span>Precio pagado por esa cantidad ($) *</span><input name="precio_compra" type="number" inputmode="numeric" min="0" step="1" value="' + (v.precio_compra != null ? v.precio_compra : "") + '"></label>' +
        '<label class="tl-campo" id="ins-peso"><span>Peso de cada unidad (g)</span><input name="peso_unidad" type="number" inputmode="decimal" min="0" step="any" placeholder="Ej.: 55 (un huevo)" value="' + (num(v.peso_unidad) > 0 ? esc(v.peso_unidad) : "") + '"><small>Sirve para saber cuánto pesa la preparación. Déjalo vacío si no se come (cajas, velas).</small></label>' +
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
    const verPeso = () => { $peso.hidden = f.unidad.value !== "unidad"; };
    f.addEventListener("input", () => { actualizarRef(); verPeso(); }); actualizarRef(); verPeso();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      const fila = { nombre: d.nombre, unidad: d.unidad, cantidad_compra: num(d.cantidad_compra), precio_compra: Math.round(num(d.precio_compra)), notas: d.notas, actualizado: new Date().toISOString() };
      // Peso por unidad (columna nueva de supabase.sql): solo se envía si se usa.
      const pu = d.unidad === "unidad" ? num(d.peso_unidad) : 0;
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
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm tl-rc-add" data-acc="add">' + IC.mas + "Agregar insumo</button></section>" +
        '<section class="tl-rc-bloque"><h3 class="tl-rc-paso"><b>2</b>Mano de obra y costos</h3><div class="tl-rc-campos">' +
        '<label class="tl-campo"><span>Horas de trabajo</span><input name="horas_trabajo" type="number" inputmode="decimal" min="0" step="0.25" value="' + esc(v.horas_trabajo) + '"><small>De toda la preparación.</small></label>' +
        '<label class="tl-campo"><span>Valor hora ($)</span><input name="valor_hora" type="number" inputmode="numeric" min="0" step="1" value="' + esc(vInicial.valorHora) + '"><small>En Ajustes: ' + plata(S.ajustes.valor_hora) + "</small></label>" +
        '<label class="tl-campo"><span>Empaque c/u ($)</span><input name="costo_extra" type="number" inputmode="numeric" min="0" step="1" value="' + esc(v.costo_extra) + '"><small>Caja, base, cinta.</small></label>' +
        '<label class="tl-campo"><span>Gastos op. (%)</span><input name="gastos_pct" type="number" inputmode="decimal" min="0" step="0.5" value="' + esc(vInicial.gastosPct) + '"><small>Gas, luz, agua. Ajustes: ' + dec(S.ajustes.gastos_fijos_pct) + "%</small></label>" +
        '<label class="tl-campo"><span>Ganancia (%)</span><input name="margen_pct" type="number" inputmode="decimal" min="0" step="1" value="' + esc(vInicial.margen) + '"><small>Sobre el costo. Ajustes: ' + dec(S.ajustes.margen_pct) + "%</small></label>" +
        '<label class="tl-campo"><span>Redondear a ($)</span><input name="redondeo" type="number" inputmode="numeric" min="0" step="10" value="' + esc(vInicial.redondeo) + '"><small>0 = sin redondear.</small></label>' +
        "</div></section>" +
        '<section class="tl-rc-bloque"><h3 class="tl-rc-paso"><b>3</b>Pesos y gramaje</h3>' +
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
            : "Escribe cuántos gramos pesa una unidad (por ejemplo, un muffin de 150 g). Vacío = el producto es la preparación completa.") + "</small>";
      } else {
        $prods.innerHTML = '<div class="tl-fila"><label class="tl-campo"><span>Gramos de cada unidad</span><input type="number" inputmode="decimal" min="0" step="any" id="rc-peso-nuevo" placeholder="Vacío = la preparación completa" value="' + esc(pesoNuevo) + '"></label>' +
          '<label class="tl-campo"><span>Precio actual de venta ($)</span><input type="number" inputmode="numeric" min="0" step="1" id="rc-venta-nueva" placeholder="Opcional, para comparar" value="' + esc(ventaNueva) + '"></label></div>';
      }
    }

    function pintarLineas() {
      $lin.innerHTML = lineas.map((l, i) => {
        const ins = insumos[l.insumo_id];
        const fam = ins ? FAMILIA[ins.unidad] : null;
        const unidades = fam ? UNIDADES_DE[fam] : Object.keys(UNIDADES);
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
        el.querySelector(".tl-linea-costo").innerHTML = ins && num(l.cantidad) ? (c.ok ? plata(c.costo) : '<em class="tl-neg">No compatible</em>') : "—";
      });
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
          if (ins && FAMILIA[ins.unidad] !== FAMILIA[l.unidad]) l.unidad = BASE[FAMILIA[ins.unidad]];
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
      if (malas.length) { err.textContent = "Hay insumos con una unidad que no corresponde (por ejemplo, gramos para algo que se compra por litro)."; err.hidden = false; return; }
      const fila = {
        nombre: d.nombre,
        horas_trabajo: Math.max(0, num(d.horas_trabajo)),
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
  const EI = { cat: "todas", buscar: "" };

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
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? res(b) : rej({ message: "No se pudo procesar la foto." })), "image/jpeg", 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej({ message: "Ese archivo no parece una foto válida." }); };
      img.src = url;
    });
  }

  async function vistaInventario(main, vigente) {
    let vitrinaFilas;
    const [productos, ocultasFilas, nuevasFilas, vitrinaLeida] = await Promise.all([
      api.listar("productos", { orden: ["orden", "id"] }),
      // null = falta ejecutar supabase.sql (tabla nueva): el resto sigue funcionando
      api.listar("categorias_ocultas").catch(() => null),
      api.listar("categorias", { orden: ["orden", "creado"] }).catch(() => null),
      api.leerContenido ? api.leerContenido("vitrina").catch(() => null) : null,
    ]);
    if (!vigente()) return;
    cargarCategorias(nuevasFilas);
    vitrinaFilas = vitrinaLeida;
    // Orden de la vitrina: las categorías en el orden elegido y, dentro de cada una,
    // los productos por precio (como siempre) o en el orden manual que se haya elegido.
    const manual = new Set((vitrinaFilas || []).filter((f) => /^s[ií]$/i.test(f.manual || "")).map((f) => f.categoria));
    function ordenCategorias() {
      const base = Object.keys(CATEGORIAS_VITRINA);
      const pos = new Map((vitrinaFilas || []).map((f, k) => [f.categoria, k]));
      return base.slice().sort((a, b) => (pos.has(a) ? pos.get(a) : 1000 + base.indexOf(a)) - (pos.has(b) ? pos.get(b) : 1000 + base.indexOf(b)));
    }
    const precioMin = (p) => { const ps = (p.opciones || []).map((o) => num(o.price)).filter((n) => n > 0); return ps.length ? Math.min.apply(null, ps) : Infinity; };
    function delaCategoria(cat, lista) {
      const items = (lista || productos).filter((p) => p.categoria === cat);
      return manual.has(cat)
        ? items.sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.id - b.id)
        : items.sort((a, b) => precioMin(a) - precioMin(b) || (a.orden || 0) - (b.orden || 0));
    }
    async function guardarVitrina(cats) {
      const filas = cats.map((c) => ({ categoria: c, manual: manual.has(c) ? "si" : "no" }));
      try { await api.guardarContenido("vitrina", filas); }
      catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
      vitrinaFilas = filas;
    }
    const conCategorias = ocultasFilas !== null;
    const conNuevas = nuevasFilas !== null;
    if (EI.cat !== "todas" && !CATEGORIAS_VITRINA[EI.cat]) EI.cat = "todas";
    const apagadas = new Set((ocultasFilas || []).map((c) => c.categoria));
    const estaAgotado = (p) => !!p.agotado || /^agotado$/i.test(p.etiqueta || "");
    const enVitrina = (p) => p.visible && !apagadas.has(p.categoria);

    function pintar() {
      const visibles = productos.filter(enVitrina).length;
      const agotados = productos.filter((p) => enVitrina(p) && estaAgotado(p)).length;
      const q = EI.buscar.toLowerCase();
      const lista = productos.filter((p) => (EI.cat === "todas" || p.categoria === EI.cat) && (!q || p.nombre.toLowerCase().includes(q)));
      // Las categorías nuevas se muestran aunque estén vacías (para agregarles productos).
      const cats = ordenCategorias();
      const grupos = cats.map((c) => ({ c, items: delaCategoria(c, lista) }))
        .filter((g) => g.items.length || (CAT_NUEVAS.indexOf(g.c) > -1 && !q && (EI.cat === "todas" || EI.cat === g.c)));
      const puedeMover = !q;   // con una búsqueda activa no se mueve (la lista está incompleta)
      main.innerHTML =
        '<div class="tl-head"><div><h1>Productos de la vitrina</h1><p>Lo que cambies aquí se ve en guscake.cl al recargar la página.</p></div>' +
        '<div class="tl-head-acc">' + (conNuevas ? '<button type="button" class="tl-btn tl-btn--sec" data-acc="nueva-cat">' + IC.mas + "Nueva categoría</button>" : "") +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo producto</button></div></div>" +
        '<div class="tl-metricas">' +
        '<div class="tl-metrica tl-metrica--oscura"><span>En la vitrina</span><strong>' + visibles + "</strong></div>" +
        '<div class="tl-metrica"><span>Ocultos o apagados</span><strong>' + (productos.length - visibles) + "</strong></div>" +
        '<div class="tl-metrica"><span>Agotados</span><strong class="' + (agotados ? "tl-neg" : "") + '">' + agotados + "</strong></div>" +
        '<div class="tl-metrica"><span>Total</span><strong>' + productos.length + "</strong></div></div>" +
        '<p class="tl-ayuda-hoja tl-orden-ayuda">Usa las flechas <strong>↑ ↓</strong> para cambiar el orden de las categorías y de los productos en guscake.cl. Si no mueves nada, los productos se ordenan por precio.</p>' +
        '<div class="tl-chips">' + [["todas", "Todas"]].concat(cats.map((c) => [c, CATEGORIAS_VITRINA[c]]))
          .map((x) => '<button type="button" class="tl-chip' + (EI.cat === x[0] ? " is-activo" : "") + '" data-cat="' + x[0] + '">' + esc(x[1]) + "</button>").join("") + "</div>" +
        '<div class="tl-form" style="margin-bottom:12px"><input type="search" id="inv-buscar" placeholder="Buscar producto…" value="' + esc(EI.buscar) + '" aria-label="Buscar producto"></div>' +
        (!productos.length && !CAT_NUEVAS.length
          ? '<div class="tl-vacio">El inventario está vacío. Mientras lo esté, la vitrina sigue usando la planilla de Google.<br>Carga los productos actuales con <strong>productos-iniciales.sql</strong> (guía, paso 11) o crea el primero con «Nuevo producto».</div>'
          : grupos.length
            ? grupos.map((g) => {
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
              (nueva && !g.items.length ? '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="borrar-cat" data-slug="' + esc(g.c) + '">' + IC.basura + "Eliminar</button>" : "") +
              (conCategorias
                ? '<label class="tl-cat-switch" title="Encender o apagar toda la categoría en la página"><input type="checkbox" role="switch" data-cat-vis="' + esc(g.c) + '"' + (off ? "" : " checked") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (off ? "Categoría apagada" : "Categoría encendida") + "</span></label>"
                : "") + "</div></div>" +
              (g.items.length > 1 ? '<p class="tl-orden-modo">' + (esManual
                ? 'Productos en el orden que elegiste. <button type="button" class="tl-enlace" data-acc="por-precio" data-slug="' + esc(g.c) + '">Volver a ordenar por precio</button>'
                : "Productos ordenados por precio, de menor a mayor.") + "</p>" : "") +
              (off ? '<p class="tl-cat-aviso">Apagada: ninguno de estos productos se muestra en la página. Enciéndela para volver a mostrarlos.</p>' : "") +
              (!g.items.length ? '<div class="tl-cat-vacia"><span>Esta categoría aún no tiene productos. No se muestra en la página hasta que tenga al menos uno.</span>' +
                '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="nuevo" data-en="' + esc(g.c) + '">' + IC.mas + "Agregar producto</button></div>" : "") +
              '<ul class="tl-lista">' + g.items.map((p, pi) => {
                const foto = fotoProducto(p);
                const mover = puedeMover && g.items.length > 1 ? '<span class="tl-mover" role="group" aria-label="Mover ' + esc(p.nombre) + '">' +
                  '<button type="button" class="tl-mover-btn" data-acc="prod-subir"' + (pi === 0 ? " disabled" : "") + ' aria-label="Subir ' + esc(p.nombre) + '" title="Subir">' + IC.arriba + '</button>' +
                  '<button type="button" class="tl-mover-btn" data-acc="prod-bajar"' + (pi === g.items.length - 1 ? " disabled" : "") + ' aria-label="Bajar ' + esc(p.nombre) + '" title="Bajar">' + IC.abajo + '</button></span>' : puedeMover ? '<span class="tl-mover tl-mover--hueco" aria-hidden="true"></span>' : "";
                const ago = estaAgotado(p);
                return '<li class="tl-item tl-prod tl-prod--inv' + (p.visible ? "" : " is-oculto") + (ago ? " is-agotado" : "") + '" data-id="' + p.id + '">' +
                  '<button type="button" class="tl-prod-abrir" data-acc="editar" aria-label="Editar ' + esc(p.nombre) + '">' +
                  '<span class="tl-prod-foto">' + (foto ? '<img src="' + esc(foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + "</span>" +
                  '<span class="tl-item-cuerpo"><span class="tl-item-titulo">' + esc(p.nombre) + "</span>" +
                  '<span class="tl-item-linea"><span class="tl-item-sub">' + esc(precioDesde(p)) + ((p.opciones || []).length > 1 ? " · " + p.opciones.length + " tamaños" : "") + "</span>" +
                  (p.etiqueta && !/^agotado$/i.test(p.etiqueta) ? '<span class="tl-etq">' + esc(p.etiqueta) + "</span>" : "") +
                  "</span></span></button>" +
                  '<div class="tl-prod-ctrl">' + mover +
                  '<div class="tl-disp" role="radiogroup" aria-label="Disponibilidad de ' + esc(p.nombre) + '">' +
                  '<button type="button" role="radio" class="tl-disp-si" data-disp="si" aria-checked="' + !ago + '">Disponible</button>' +
                  '<button type="button" role="radio" class="tl-disp-no" data-disp="no" aria-checked="' + ago + '">Agotado</button></div>' +
                  '<label class="tl-switch tl-prod-vis" title="Mostrar u ocultar en la vitrina"><input type="checkbox" data-k="visible"' + (p.visible ? " checked" : "") + "><span>" + (p.visible ? "En vitrina" : "Oculto") + "</span></label>" +
                  "</div></li>";
              }).join("") + "</ul></div>";
            }).join("")
            : '<div class="tl-vacio">Ningún producto coincide.</div>');
      const b = document.getElementById("inv-buscar");
      b.oninput = () => { EI.buscar = b.value; const pos = b.selectionStart; pintar(); const b2 = document.getElementById("inv-buscar"); b2.focus(); try { b2.setSelectionRange(pos, pos); } catch (e) { /* search */ } };
    }
    pintar();

    main.onclick = async (e) => {
      const chip = e.target.closest("[data-cat]");
      if (chip) { EI.cat = chip.dataset.cat; return pintar(); }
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
      if (b.dataset.acc === "nueva-cat") return formCategoria(navegar);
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
        if (productos.some((p) => p.categoria === slug)) return toast("Primero mueve o elimina los productos de " + nom + ".", true);
        if (!(await confirmar("Eliminar categoría", "Se eliminará la categoría «" + nom + "». No tiene productos, así que la página no cambia.", "Eliminar"))) return;
        try {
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
      // Encender o apagar una categoría completa en la página
      const cat = e.target.dataset.catVis;
      if (cat) {
        const encender = e.target.checked;
        e.target.disabled = true;
        try {
          if (encender) await api.borrarDonde("categorias_ocultas", "categoria", cat);
          else await api.crear("categorias_ocultas", { categoria: cat }).catch((ex) => { if (!ex || ex.code !== "23505") throw ex; });
          if (encender) apagadas.delete(cat); else apagadas.add(cat);
          toast(encender ? CATEGORIAS_VITRINA[cat] + " encendida: se muestra en la página" : CATEGORIAS_VITRINA[cat] + " apagada: no se muestra en la página");
        } catch (ex) { toast(errMsg(ex), true); }
        return pintar();
      }
      if (e.target.dataset.k !== "visible") return;
      const li = e.target.closest("[data-id]");
      const p = productos.find((x) => String(x.id) === li.dataset.id);
      const valor = e.target.checked;
      e.target.disabled = true;
      try {
        await api.actualizar("productos", p.id, { visible: valor, actualizado: new Date().toISOString() });
        p.visible = valor;
        toast(valor ? "«" + p.nombre + "» publicado en la vitrina" : "«" + p.nombre + "» oculto de la vitrina");
        li.classList.toggle("is-oculto", !valor);
        li.querySelector(".tl-prod-vis span").textContent = valor ? "En vitrina" : "Oculto";
      } catch (ex) { e.target.checked = !valor; toast(errMsg(ex), true); }
      finally { e.target.disabled = false; }
    };
  }

  function formCategoria(alGuardar) {
    const m = abrirModal({
      titulo: "Nueva categoría",
      html:
        '<form class="tl-form" novalidate>' +
        '<p class="tl-ayuda-hoja" style="margin:0">Aparece como una fila nueva en la vitrina de guscake.cl, al final de las demás categorías, en cuanto tenga al menos un producto visible. Después puedes moverla con las flechas ↑ ↓.</p>' +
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
        toast("Categoría «" + nombre + "» creada. Agrégale productos para que aparezca en la página.");
        m.cerrar(); alGuardar();
      } catch (ex) {
        err.textContent = ex && ex.code === "23505" ? "Ya existe una categoría con ese nombre." : /categorias/i.test((ex && ex.message) || "") ? "Falta ejecutar supabase.sql (tabla «categorias»)." : errMsg(ex);
        err.hidden = false;
      }
    });
  }

  function formProducto(prod, todos, alGuardar) {
    const v = prod || { categoria: EI.cat !== "todas" ? EI.cat : "tortas", opciones: [{ label: "Precio único", price: "" }], etiqueta: "", visible: true, orden: (todos.reduce((m, p) => Math.max(m, p.orden || 0), 0) + 1) };
    const opciones = (v.opciones && v.opciones.length ? v.opciones : [{ label: "", price: "" }]).map((o) => ({ label: o.label, price: o.price, peso: o.peso || "" }));
    let fotoNueva = null;      // Blob listo para subir
    let quitarFoto = false;
    const m = abrirModal({
      titulo: prod ? "Editar producto" : "Nuevo producto",
      ancha: true,
      html:
        '<form class="tl-form" novalidate><div class="tl-dos"><div class="tl-editor">' +
        '<label class="tl-campo"><span>Nombre *</span><input name="nombre" value="' + esc(v.nombre) + '" placeholder="Ej: Torta Tres Leches" required></label>' +
        '<div class="tl-fila"><label class="tl-campo"><span>Categoría</span><select name="categoria">' +
        Object.keys(CATEGORIAS_VITRINA).map((c) => '<option value="' + c + '"' + (c === v.categoria ? " selected" : "") + ">" + esc(CATEGORIAS_VITRINA[c]) + "</option>").join("") + "</select></label>" +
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
        '<label class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:10px">' + IC.camara + 'Subir o tomar foto<input type="file" accept="image/*" id="pr-file" hidden></label>' +
        '<button type="button" class="tl-btn tl-btn--sec tl-btn--full tl-btn--sm" style="margin-top:8px" data-acc="quitar-foto">Quitar foto</button>' +
        "<small style=\"display:block;margin-top:8px;color:var(--suave)\">Se achica sola antes de subirla. Si no hay foto, la vitrina usa la de respaldo de la carpeta del sitio o el emoji de la categoría.</small></div>" +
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
      else if (!quitarFoto) src = fotoProducto(Object.assign({}, v, { foto: v.foto }));
      else src = v.imagen ? "../" + v.imagen : "";
      $prev.innerHTML = src ? '<img src="' + esc(src) + '" alt="Foto del producto" referrerpolicy="no-referrer">' : '<span>Sin foto</span>';
    }
    pintarOpciones(); pintarFoto();

    $op.addEventListener("input", (e) => {
      const fila = e.target.closest(".tl-op");
      if (fila) opciones[+fila.dataset.i][e.target.dataset.k] = e.target.value;
    });
    m.el.querySelector("#pr-file").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try { fotoNueva = await achicarFoto(file, 1400); quitarFoto = false; pintarFoto(); }
      catch (ex) { toast(errMsg(ex), true); }
      e.target.value = "";
    });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const a = b.dataset.acc;
      if (a === "add-op") { if (opciones.length >= 6) return toast("Máximo 6 tamaños por producto", true); opciones.push({ label: "", price: "", peso: "" }); pintarOpciones(); $op.querySelectorAll("[data-k=label]")[opciones.length - 1].focus(); }
      if (a === "quitar-op") { opciones.splice(+b.closest(".tl-op").dataset.i, 1); if (!opciones.length) opciones.push({ label: "", price: "", peso: "" }); pintarOpciones(); }
      if (a === "quitar-foto") { fotoNueva = null; quitarFoto = true; pintarFoto(); }
      if (a === "borrar") {
        if (!(await confirmar("Eliminar producto", "Se borrará «" + prod.nombre + "» del inventario y desaparecerá de la vitrina. Si solo quieres ocultarlo por un tiempo, desmarca «Publicado en la vitrina»."))) return;
        try { await api.borrar("productos", prod.id); if (prod.foto && api.borrarFoto) api.borrarFoto(prod.foto).catch(() => {}); toast("Producto eliminado"); m.cerrar(); alGuardar(); }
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
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          if (fotoNueva) fila.foto = await api.subirFoto(fotoNueva, slug + "-" + Date.now() + ".jpg");
          else if (quitarFoto) fila.foto = "";
          if (prod) await api.actualizar("productos", prod.id, fila);
          else await api.crear("productos", Object.assign({ slug, imagen: "" }, fila));
          if (prod && prod.foto && (fotoNueva || quitarFoto) && api.borrarFoto) api.borrarFoto(prod.foto).catch(() => {});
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
  const tipoAviso = (r) => (["navidad", "anonuevo", "promo"].indexOf(r && r.tipo) !== -1 ? r.tipo : "ventana");
  const GRUPO_AVISO = { navidad: "Decoraciones de temporada", anonuevo: "Decoraciones de temporada", promo: "Promociones con descuento", ventana: "Ventanas al entrar" };
  // Mientras no se guarden, la Navidad sigue sus fechas de siempre (1 de noviembre al 1 de enero).
  function navidadPorFecha(hoy) {
    const y = hoy.getMonth() === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear();
    return hoy >= new Date(y, 10, 1) && hoy <= new Date(y + 1, 0, 1, 23, 59, 59);
  }
  const HOJAS_CAMPOS_VENTANA = [
    { k: "titulo", l: "Título", ph: "Ej.: 🎉 ¡Sorteo hoy!" },
    { k: "texto", l: "Texto *", t: "area", req: true, ph: "Ej.: Gana una torta para 4 personas." },
    { k: "detalle", l: "Detalle (letra más chica)", t: "area", ph: "Opcional" },
    { k: "boton", l: "Texto del botón", ph: "Ej.: Ver catálogo", par: 1 },
    { k: "enlace", l: "El botón lleva a", ph: "#vitrina o https://…", par: 1 },
    { k: "desde", l: "Mostrar desde", t: "fecha", par: 1, ayuda: "Vacío = desde ya." },
    { k: "hasta", l: "Mostrar hasta", t: "fecha", par: 1, ayuda: "Vacío = sin término." },
    { k: "color", l: "Color", t: "sel", op: COLORES_AVISO, par: 1 },
    { k: "redes", l: "Botones de Instagram y TikTok", t: "sel", op: [["no", "No"], ["si", "Sí (ideal para sorteos)"]], par: 1 },
  ];
  // Secciones de la página que se encienden o apagan (Página web → Avisos, Arma tu torta, Banquetería).
  const SEC_WEB = {};   // clave → true/false (sin dato = encendida)
  const SECCION_INFO = {
    avisos: { nombre: "Avisos", off: "No se muestra ninguna promoción ni decoración en guscake.cl.", on: "Las promociones y decoraciones encendidas se muestran en guscake.cl." },
    arma_torta: { nombre: "Arma tu torta", off: "El configurador y sus enlaces no aparecen en la página de Encargos.", on: "El configurador aparece en la página de Encargos." },
    banqueteria: { nombre: "Banquetería", off: "El menú no muestra Banquetería y su página avisa que está en pausa.", on: "La página de Banquetería y su cotizador están a la vista." },
  };
  async function leerSecciones() {
    const filas = await api.leerContenido("secciones").catch(() => null);
    Object.keys(SECCION_INFO).forEach((k) => { delete SEC_WEB[k]; });
    (filas || []).forEach((f) => { if (f && SECCION_INFO[f.clave]) SEC_WEB[f.clave] = !/^no$/i.test(f.activo || ""); });
    return filas;
  }
  async function guardarSeccion(clave, encendida) {
    const nuevo = Object.assign({}, SEC_WEB, { [clave]: encendida });
    const filas = Object.keys(SECCION_INFO).map((k) => ({ clave: k, activo: nuevo[k] === false ? "no" : "si" }));
    try { await api.guardarContenido("secciones", filas); }
    catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
    SEC_WEB[clave] = encendida;
  }

  // Descripción de cada pestaña: columnas, campos del formulario y cómo se resume cada fila.
  const HOJAS = {
    avisos: {
      pestana: "Avisos", nuevo: "Nueva promoción", sinPlanilla: true,
      ayuda: "Lo que se anuncia en guscake.cl: las decoraciones de temporada y las promociones con descuento. Enciende o apaga cada una con su interruptor.",
      columnas: ["tipo", "activo", "titulo", "texto", "boton", "enlace", "desde", "hasta", "color", "redes", "detalle", "porcentaje", "categorias"],
      sw: { k: "activo", si: "Encendido", no: "Apagado", etiqueta: "Encendido", ayuda: "Apágalo para guardarlo sin mostrarlo." },
      grupo: {
        k: "tipo",
        de: (r) => GRUPO_AVISO[tipoAviso(r)],
        lista: () => ["Decoraciones de temporada", "Promociones con descuento"],
        fijo: ["Decoraciones de temporada"],
        agregar: { "Promociones con descuento": "Nueva promoción" },
        vacio: { "Promociones con descuento": "Sin promociones. Crea una para poner precios rebajados en la vitrina por unos días." },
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
      nuevaFila: () => ({ tipo: "promo", activo: "si", color: "rojo", porcentaje: "10", titulo: "Promoción especial" }),
      ico: (r) => {
        const t = tipoAviso(r);
        if (t === "navidad") return { emoji: "🎄", color: "#7A1426" };
        if (t === "anonuevo") return { emoji: "🎆", color: "#121B3E" };
        return { emoji: t === "promo" ? "🏷️" : "📣", color: COLOR_AVISO_HEX[r.color] || COLOR_AVISO_HEX.dorado };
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
        const partes = [fechas];
        const color = COLORES_AVISO.find((c) => c[0] === r.color);
        partes.push(color ? color[1] : "Dorado");
        if (r.titulo && r.texto) partes.unshift(r.texto.length > 60 ? r.texto.slice(0, 60) + "…" : r.texto);
        return partes.join(" · ");
      },
      etiqueta: (r, i, filas) => {
        const h = hoyIso();
        if (esIso(r.hasta) && r.hasta < h) return ["Vencido", "agotado"];
        if (esIso(r.desde) && r.desde > h) return ["Programado", ""];
        if (!esSi(r.activo)) return null;
        if (SEC_WEB.avisos === false) return ["Sección apagada", "agotado"];
        const t = tipoAviso(r);
        const vigente = (x) => esSi(x.activo) && !(esIso(x.desde) && x.desde > h) && !(esIso(x.hasta) && x.hasta < h);
        const delTipo = (tipos) => filas.findIndex((x) => tipos.indexOf(tipoAviso(x)) !== -1 && vigente(x) && (tipoAviso(x) !== "promo" || (num(x.porcentaje) > 0 && x.categorias)) && (tipoAviso(x) !== "ventana" || x.titulo || x.texto));
        if (t === "navidad" || t === "anonuevo") return delTipo(["navidad", "anonuevo"]) === i ? ["Se muestra ahora", ""] : null;
        if (t === "promo") return delTipo(["promo"]) === i ? ["Se muestra ahora", ""] : null;
        if (delTipo(["promo"]) !== -1) return delTipo(["ventana"]) === i ? ["En pausa por la promoción", ""] : null;
        return delTipo(["ventana"]) === i ? ["Se muestra ahora", ""] : null;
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
        return HOJAS_CAMPOS_VENTANA;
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
    filas = (filas || []).map((r) => limpiarFila(hoja, r));
    if (hoja.asegurar) filas = hoja.asegurar(filas).map((r) => limpiarFila(hoja, r));
    marcarSubtabs();

    async function guardar(nuevas, msg) {
      await api.guardarContenido(clave, nuevas);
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
    function htmlSeccion() {
      const info = SECCION_INFO[clave];
      if (!info) return "";
      const on = SEC_WEB[clave] !== false;
      return '<div class="tl-seccion-web' + (on ? "" : " is-off") + '">' +
        '<span class="tl-seccion-web-ico" aria-hidden="true">' + (on ? "🟢" : "⏸️") + "</span>" +
        '<div class="tl-seccion-web-txt"><strong>Sección «' + esc(info.nombre) + "» " + (on ? "encendida" : "apagada") + " en guscake.cl</strong><small>" + esc(on ? info.on : info.off) + "</small></div>" +
        '<label class="tl-cat-switch tl-seccion-web-sw"><input type="checkbox" role="switch" data-seccion="' + clave + '"' + (on ? " checked" : "") + '><span class="tl-cat-pista" aria-hidden="true"></span><span class="tl-cat-txt">' + (on ? "Encendida" : "Apagada") + "</span></label></div>";
    }

    function pintar() {
      let cuerpo;
      if (!filas.length) {
        cuerpo = '<div class="tl-vacio">' + (existe
          ? "No hay nada en esta sección todavía. Agrega el primero con el botón de arriba."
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
              ((hoja.grupo.fijo || []).indexOf(g) !== -1 ? "" : '<button type="button" class="tl-btn tl-btn--sec tl-btn--sm" data-acc="nuevo" data-grupo="' + esc(g) + '">' + IC.mas + esc((hoja.grupo.agregar || {})[g] || (g === "Galería" ? "Agregar foto" : "Agregar")) + "</button>") + "</div>" +
              (items.length ? '<ul class="tl-lista">' + items.map((x) => itemHtml(x[0], x[1])).join("") + "</ul>" : '<p class="tl-grupo-vacio">' + esc((hoja.grupo.vacio || {})[g] || "Sin opciones.") + "</p>");
          }).join("");
      } else {
        cuerpo = '<ul class="tl-lista">' + filas.map((r, i) => itemHtml(r, i)).join("") + "</ul>";
      }
      main.innerHTML =
        '<div class="tl-head"><div><h1>' + esc(hoja.pestana) + "</h1><p>" + esc(hoja.ayuda) + "</p></div>" +
        ((filas.length || existe) && !(hoja.grupo && hoja.grupo.agregar) ? '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + esc(hoja.nuevo) + "</button>" : "") + "</div>" +
        htmlSeccion() +
        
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
        const on = e.target.checked;
        e.target.disabled = true;
        try {
          await guardarSeccion(clave, on);
          toast("«" + SECCION_INFO[clave].nombre + "» " + (on ? "encendida: se muestra en guscake.cl" : "apagada: no se muestra en guscake.cl"));
        } catch (ex) { toast(errMsg(ex), true); }
        marcarSubtabs();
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
    const r = previa || limpiarFila(hoja, hoja.nuevaFila(grupoInicial));
    const esFoto = !!(hoja.esFoto && hoja.esFoto(r));
    const campos = (esFoto ? hoja.camposFoto : hoja.camposDe ? hoja.camposDe(r) : hoja.campos);
    const fijo = !!(hoja.fijo && hoja.fijo(r));
    let fotoNueva = null, quitarFoto = false, urlPrev = null;

    const campoHtml = (c) => {
      const v = r[c.k] || "";
      const cond = c.si ? ' data-si="' + c.si[0] + ":" + c.si[1].join("|") + '"' : c.no ? ' data-no="' + c.no[0] + ":" + c.no[1].join("|") + '"' : "";
      const ayuda = c.ayuda ? "<small>" + esc(c.ayuda) + "</small>" : "";
      let control;
      if (c.t === "info") return '<p class="tl-ayuda-hoja tl-form-info">' + esc(c.texto) + "</p>";
      if (c.t === "area") control = '<textarea name="' + c.k + '" placeholder="' + esc(c.ph || "") + '">' + esc(v) + "</textarea>";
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
          hoja.grupo.lista(filas).filter((g) => g !== "Galería").map((g) => '<option value="' + esc(g) + '">').join("") + "</datalist>";
      } else if (c.t === "color") {
        const hex = /^#[0-9a-f]{6}$/i.test(v) ? v : "";
        control = '<div class="tl-color"><label class="tl-switch"><input type="checkbox" data-color-auto' + (hex ? "" : " checked") + "><span>Automático</span></label>" +
          '<input type="color" name="' + c.k + '" value="' + esc(hex || "#e8c98e") + '"' + (hex ? "" : " disabled") + "></div>";
      } else if (c.t === "foto") {
        control = '<div class="tl-foto-prev" id="fw-prev"></div>' +
          '<label class="tl-btn tl-btn--sec tl-btn--full" style="margin-top:10px">' + IC.camara + 'Subir o tomar foto<input type="file" accept="image/*" id="fw-file" hidden></label>' +
          '<input name="' + c.k + '" value="' + esc(/supabase\.co\//.test(v) ? "" : v) + '" placeholder="…o pega un enlace de Google Drive" style="margin-top:8px">';
      } else control = '<input name="' + c.k + '" value="' + esc(v) + '" placeholder="' + esc(c.ph || "") + '">';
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
    f.addEventListener("change", (e) => {
      condiciones();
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
      m.el.querySelector("#fw-file").addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try { fotoNueva = await achicarFoto(file, 1600); f.elements.foto_drive.value = ""; pintarFoto(); }
        catch (ex) { toast(errMsg(ex), true); }
        e.target.value = "";
      });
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
        if (c.t === "info") return;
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
      if (esFoto && !fotoNueva && !fila.foto_drive) { err.textContent = "Sube una foto o pega un enlace de Drive."; err.hidden = false; return; }
      if (fila.desde && fila.hasta && fila.hasta < fila.desde) { err.textContent = "La fecha «hasta» es anterior a «desde»."; err.hidden = false; return; }
      if (campos.some((c) => c.t === "pct") && !(num(fila.porcentaje) >= 1 && num(fila.porcentaje) <= 90)) { err.textContent = "El descuento debe ser entre 1% y 90%."; err.hidden = false; return; }
      // Decoraciones: una a la vez.
      const tDecor = hoja.fijo && hoja.fijo(fila) ? fila.tipo : "";
      if (tDecor && fila[sw.k] === "si") filas = filas.map((x, j) => (j !== i && hoja.fijo(x) && esSi(x[sw.k]) ? Object.assign({}, x, { [sw.k]: "no" }) : x));
      try {
        await conBoton(f.querySelector("[type=submit]"), async () => {
          if (fotoNueva) fila.foto_drive = await api.subirFoto(fotoNueva, "galeria-" + Date.now().toString(36) + ".jpg");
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
     REPORTES · Reporte del mes (en un clic: PDF o Excel)
     ------------------------------------------------------------------ */
  const ERM = { y: new Date().getFullYear(), m: new Date().getMonth() };
  async function vistaReporte(main, vigente) {
    const prev = new Date(ERM.y, ERM.m - 1, 1);
    const desde = primerDia(prev.getFullYear(), prev.getMonth()), hasta = ultimoDia(ERM.y, ERM.m);
    const [pedidosT, gastosT, catalogo] = await Promise.all([
      api.listar("pedidos", { filtros: [["fecha_entrega", "gte", desde], ["fecha_entrega", "lte", hasta]], orden: ["fecha_entrega", "hora_entrega"] }),
      api.listar("gastos", { filtros: [["fecha", "gte", desde], ["fecha", "lte", hasta]], orden: ["fecha"] }),
      cargarCatalogo().catch(() => ({ productos: [] })),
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
        ticket: act.length ? Math.round(ventas / act.length) : 0,
        unidades: act.reduce((s, p) => s + itemsDe(p).reduce((u, it) => u + it.cantidad, 0), 0),
        cobrado: act.reduce((s, p) => s + (pagado(p) ? p.total || 0 : p.abono || 0), 0),
        porCobrar: act.reduce((s, p) => s + saldo(p), 0),
        cancelados: peds.length - act.length,
        descuentos: act.reduce((s, p) => s + (p.descuento || 0), 0),
        conCupon: act.filter((p) => p.cupon).length,
      };
    };
    const pedidos = pedidosT.filter((p) => esteMes(p.fecha_entrega));
    const gastos = gastosT.filter((g) => esteMes(g.fecha));
    const R = resumen(pedidos, gastos);
    const P = resumen(pedidosT.filter((p) => !esteMes(p.fecha_entrega)), gastosT.filter((g) => !esteMes(g.fecha)));
    const mesTxt = mesNombre(ERM.y, ERM.m);
    const mesPrevio = mesNombre(prev.getFullYear(), prev.getMonth()).split(" ")[0];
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
      tile("Ticket promedio", plata(R.ticket), deltaHtml(R.ticket, P.ticket, mesPrevio)) +
      tile("Productos vendidos", String(R.unidades), deltaHtml(R.unidades, P.unidades, mesPrevio)) +
      tile("Cobrado", plata(R.cobrado)) +
      tile("Por cobrar", plata(R.porCobrar), "", "", R.porCobrar ? "tl-neg" : "") +
      "</div>" +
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
          '</td><td class="tl-der tl-num">' + plata(p.total) + "</td><td>" + (pagado(p) ? "Pagado" : p.abono ? "Abono " + plata(p.abono) : "Pendiente") + "</td><td>" + esc(ESTADOS[p.estado] || p.estado) + "</td></tr>").join("") +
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
          ["Ventas", R.ventas], ["Gastos", R.gastos], ["Resultado", R.resultado], ["Pedidos", R.n], ["Ticket promedio", R.ticket],
          ["Productos vendidos", R.unidades], ["Cobrado", R.cobrado], ["Por cobrar", R.porCobrar], ["Descuentos con cupón", R.descuentos], [],
          ["PEDIDOS"], ["Fecha", "Cliente", "Productos", "Unidades", "Total", "Abono", "Pago", "Estado", "Origen", "Cupón"]]
          .concat(pedidos.map((p) => [p.fecha_entrega, p.cliente, p.producto, itemsDe(p).reduce((s, it) => s + it.cantidad, 0), p.total || 0, p.abono || 0, pagado(p) ? "Pagado" : "Pendiente", ESTADOS[p.estado] || p.estado, p.origen === "web" ? "Web" : "Panel", p.cupon || ""]))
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
     PÁGINA WEB · Cupones de descuento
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
    const [cupones, usados] = await Promise.all([
      api.listar("cupones", { orden: ["-creado"] }).catch(() => null),
      api.listar("pedidos", { filtros: [["cupon", "neq", ""]] }).catch(() => []),
    ]);
    if (!vigente()) return;
    if (cupones === null) {
      main.innerHTML = '<div class="tl-head"><div><h1>Cupones de descuento</h1></div></div><div class="tl-aviso-error">Falta ejecutar el <strong>supabase.sql</strong> actualizado (paso 2 de la guía) para crear la tabla de cupones.</div>';
      return;
    }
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
      '<div class="tl-head"><div><h1>Cupones de descuento</h1><p>Códigos que el cliente escribe en la boleta de guscake.cl para obtener un descuento. También puedes aplicarlos al anotar un pedido.</p></div>' +
      '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Nuevo cupón</button></div>" +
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
        : '<div class="tl-vacio tl-vacio--grande"><span class="tl-vacio-ico" aria-hidden="true">🎟️</span><strong>Aún no hay cupones</strong>Crea uno, por ejemplo <b>VERANO10</b> con 10% de descuento, y compártelo en tus redes.</div>');
    main.onclick = async (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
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
  const EBQ = { y: new Date().getFullYear(), m: new Date().getMonth() };
  // Feriados de fecha fija en Chile (para sugerirlos con un toque).
  const FERIADOS = [["01-01", "Año Nuevo"], ["05-01", "Día del Trabajo"], ["05-21", "Glorias Navales"], ["08-15", "Asunción de la Virgen"],
    ["09-18", "Fiestas Patrias"], ["09-19", "Glorias del Ejército"], ["11-01", "Día de Todos los Santos"], ["12-08", "Inmaculada Concepción"], ["12-25", "Navidad"]];
  async function vistaBloqueos(main, vigente) {
    let filas = await api.leerContenido("bloqueos").catch(() => null);
    if (!vigente()) return;
    filas = (filas || []).filter((b) => esIso(b.desde));
    const hIso = hoyIso();
    const finDe = (b) => (esIso(b.hasta) && b.hasta >= b.desde ? b.hasta : b.desde);
    const ordenadas = () => filas.map((b, i) => [b, i]).sort((a, b) => a[0].desde.localeCompare(b[0].desde));
    async function guardar(nuevas, msg) {
      try { await api.guardarContenido("bloqueos", nuevas); }
      catch (ex) { throw /check constraint|contenido_clave/i.test((ex && ex.message) || "") ? { message: "Falta ejecutar el supabase.sql actualizado (paso 2 de la guía)." } : ex; }
      filas = nuevas; cacheCatalogo = null;
      if (msg) toast(msg);
      pintar();
    }
    const diasDe = (b) => Math.round((desdeIso(finDe(b)) - desdeIso(b.desde)) / 864e5) + 1;
    const rangoTxt = (b) => finDe(b) === b.desde ? fechaLarga(b.desde) : fechaCorta(b.desde) + " al " + fechaCorta(finDe(b));
    function pintar() {
      const proximos = ordenadas().filter(([b]) => finDe(b) >= hIso);
      const pasados = ordenadas().filter(([b]) => finDe(b) < hIso);
      const y = new Date().getFullYear();
      const sugeridos = [y, y + 1].flatMap((a) => FERIADOS.map(([md, n]) => [a + "-" + md, n]))
        .filter(([f]) => f >= hIso && !filas.some((b) => f >= b.desde && f <= finDe(b))).slice(0, 4);
      // Calendario del mes.
      const primero = new Date(EBQ.y, EBQ.m, 1);
      const offset = (primero.getDay() + 6) % 7, dias = new Date(EBQ.y, EBQ.m + 1, 0).getDate();
      let celdas = ["L", "M", "M", "J", "V", "S", "D"].map((d) => '<div class="tl-cal-dow">' + d + "</div>").join("");
      for (let k = 0; k < offset; k++) celdas += '<div class="tl-bq-dia is-fuera"></div>';
      for (let d = 1; d <= dias; d++) {
        const f = iso(new Date(EBQ.y, EBQ.m, d));
        const b = filas.find((x) => !/^no$/i.test(x.activo || "") && f >= x.desde && f <= finDe(x));
        const dom = new Date(EBQ.y, EBQ.m, d).getDay() === 0;
        const tip = b ? "Bloqueado" + (b.motivo ? ": " + b.motivo : "") : dom ? "Domingo: siempre cerrado" : f < hIso ? "" : "Toca para bloquear";
        celdas += '<button type="button" class="tl-bq-dia' + (b ? " is-bloq" : "") + (dom ? " is-dom" : "") + (f === hIso ? " is-hoy" : "") + (f < hIso ? " is-pasado" : "") + '" data-dia="' + f + '"' + (f < hIso || dom ? " disabled" : "") +
          ' aria-label="' + esc(fechaLarga(f) + (tip ? ". " + tip : "")) + '"' + (tip ? ' data-tip="' + esc(tip) + '"' : "") + ">" + d + "</button>";
      }
      const item = ([b, i]) => '<li class="tl-item tl-bq-item' + (/^no$/i.test(b.activo || "") ? " is-oculto" : "") + '" data-i="' + i + '">' +
        '<span class="tl-fecha-chip"><b>' + desdeIso(b.desde).getDate() + "</b><small>" + esc(desdeIso(b.desde).toLocaleDateString("es-CL", { month: "short" }).replace(".", "")) + "</small></span>" +
        '<button type="button" class="tl-item-cuerpo tl-bq-abrir" data-acc="editar"><span class="tl-item-titulo">' + esc(b.motivo || "Día bloqueado") + '</span><span class="tl-item-sub">' + esc(rangoTxt(b)) + " · " + diasDe(b) + (diasDe(b) === 1 ? " día" : " días") + "</span></button>" +
        '<label class="tl-switch tl-prod-vis"><input type="checkbox" data-k="activo"' + (/^no$/i.test(b.activo || "") ? "" : " checked") + "><span>" + (/^no$/i.test(b.activo || "") ? "Pausado" : "Bloqueado") + "</span></label></li>";
      main.innerHTML =
        '<div class="tl-head"><div><h1>Días bloqueados</h1><p>Los días bloqueados no se pueden elegir al encargar en guscake.cl (boleta, Arma tu torta y Banquetería). Los domingos ya están cerrados siempre.</p></div>' +
        '<button type="button" class="tl-btn tl-btn--oro" data-acc="nuevo">' + IC.mas + "Bloquear días</button></div>" +
        (sugeridos.length ? '<div class="tl-bq-sug"><span>Feriados próximos:</span>' + sugeridos.map(([f, n]) => '<button type="button" class="tl-chip" data-acc="feriado" data-f="' + f + '" data-n="' + esc(n) + '">' + IC.mas + esc(fechaCorta(f) + " · " + n) + "</button>").join("") + "</div>" : "") +
        '<div class="tl-dos tl-bq-dos">' +
        '<section class="tl-card tl-bq-cal"><div class="tl-cal-head"><button type="button" class="tl-icono-btn" data-acc="ant" aria-label="Mes anterior">' + IC.izq + "</button><h2>" + esc(mesNombre(EBQ.y, EBQ.m)) + '</h2><button type="button" class="tl-icono-btn" data-acc="sig" aria-label="Mes siguiente">' + IC.der + "</button></div>" +
        '<div class="tl-bq-grilla">' + celdas + "</div>" +
        '<p class="tl-bq-ley"><i class="is-bloq"></i>Bloqueado <i class="is-dom"></i>Domingo (cerrado)</p></section>' +
        '<section class="tl-card"><h2>Próximos bloqueos <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + proximos.length + ")</span></h2>" +
        (proximos.length ? '<ul class="tl-lista">' + proximos.map(item).join("") + "</ul>" : '<div class="tl-vacio">No hay días bloqueados. Toca un día del calendario para bloquearlo.</div>') +
        (pasados.length ? '<details class="tl-bq-pasados"><summary>Bloqueos pasados (' + pasados.length + ')</summary><ul class="tl-lista">' + pasados.map(item).join("") + '</ul><button type="button" class="tl-enlace" data-acc="limpiar">Borrar los bloqueos pasados</button></details>' : "") +
        "</section></div>";
      activarTooltips(main);
    }
    pintar();
    main.onclick = async (e) => {
      const b = e.target.closest("[data-acc], [data-dia]");
      if (!b) return;
      try {
        if (b.dataset.dia) {
          const f = b.dataset.dia;
          const i = filas.findIndex((x) => f >= x.desde && f <= finDe(x));
          return formBloqueo(i === -1 ? { desde: f, activo: "si" } : filas[i], i === -1 ? null : i);
        }
        const a = b.dataset.acc;
        if (a === "ant" || a === "sig") { const d = new Date(EBQ.y, EBQ.m + (a === "sig" ? 1 : -1), 1); EBQ.y = d.getFullYear(); EBQ.m = d.getMonth(); return pintar(); }
        if (a === "nuevo") return formBloqueo({ desde: "", activo: "si" }, null);
        if (a === "feriado") return guardar(filas.concat([{ desde: b.dataset.f, hasta: "", motivo: b.dataset.n, activo: "si" }]), fechaCorta(b.dataset.f) + " bloqueado (" + b.dataset.n + ")");
        if (a === "editar") { const i = +b.closest("[data-i]").dataset.i; return formBloqueo(filas[i], i); }
        if (a === "limpiar") {
          if (!(await confirmar("Borrar bloqueos pasados", "Se borrarán los bloqueos que ya terminaron. No afecta a los próximos.", "Borrar"))) return;
          return guardar(filas.filter((x) => finDe(x) >= hIso), "Bloqueos pasados borrados");
        }
      } catch (ex) { toast(errMsg(ex), true); }
    };
    main.onchange = async (e) => {
      if (e.target.dataset.k !== "activo") return;
      const i = +e.target.closest("[data-i]").dataset.i;
      const nuevas = filas.slice();
      nuevas[i] = Object.assign({}, filas[i], { activo: e.target.checked ? "si" : "no" });
      try { await guardar(nuevas, e.target.checked ? "Día bloqueado otra vez" : "Bloqueo en pausa: ese día se puede encargar"); }
      catch (ex) { toast(errMsg(ex), true); pintar(); }
    };
    function formBloqueo(b, i) {
      const m = abrirModal({
        titulo: i === null ? "Bloquear días" : "Editar bloqueo",
        html: '<form class="tl-form" novalidate>' +
          '<div class="tl-fila"><label class="tl-campo"><span>Desde *</span><input name="desde" type="date" min="' + hIso + '" value="' + esc(b.desde || "") + '"></label>' +
          '<label class="tl-campo"><span>Hasta</span><input name="hasta" type="date" value="' + esc(b.hasta || "") + '"><small>Vacío = solo ese día.</small></label></div>' +
          '<label class="tl-campo"><span>Motivo</span><input name="motivo" maxlength="60" placeholder="Ej.: Vacaciones, Feriado, Agenda llena" value="' + esc(b.motivo || "") + '"><small>El cliente lo ve: «Ese día no recibimos pedidos (Vacaciones)».</small></label>' +
          '<div class="tl-error" hidden></div>' +
          '<div class="tl-modal-acciones">' + (i !== null ? '<button type="button" class="tl-btn tl-btn--peligro" data-acc="borrar">' + IC.basura + "Desbloquear</button>" : '<button type="button" class="tl-btn tl-btn--sec" data-cerrar>Cancelar</button>') +
          '<button type="submit" class="tl-btn tl-btn--pri">Guardar</button></div></form>',
      });
      const f = m.el.querySelector("form");
      const borrar = f.querySelector("[data-acc=borrar]");
      if (borrar) borrar.addEventListener("click", async () => {
        try { const nuevas = filas.slice(); nuevas.splice(i, 1); await guardar(nuevas, "Días desbloqueados"); m.cerrar(); }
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
        const fila = { desde: d.desde, hasta: d.hasta && d.hasta !== d.desde ? d.hasta : "", motivo: d.motivo.trim(), activo: b.activo || "si" };
        const nuevas = filas.slice();
        if (i === null) nuevas.push(fila); else nuevas[i] = fila;
        try { await conBoton(f.querySelector("[type=submit]"), () => guardar(nuevas, i === null ? "Días bloqueados en guscake.cl" : "Bloqueo guardado")); m.cerrar(); }
        catch (ex) { falla(errMsg(ex)); }
      });
    }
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
        (!partida ? '<div class="tl-aviso">Guarda la dirección de la pastelería en <a href="#/ajustes">Ajustes</a> para calcular la ruta desde ahí.</div>' : "") +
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
      '<li><a class="tl-item tl-mas-item" href="#/ajustes">' + IC.ajustes.replace("<svg", '<svg width="22" height="22"') + '<span class="tl-item-cuerpo"><span class="tl-item-titulo">Ajustes</span><span class="tl-item-sub">Cálculo, avisos de entregas y partida de la ruta</span></span>' + IC.der.replace("<svg", '<svg width="18" height="18"') + "</a></li>" +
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
      '<p class="tl-ayuda-hoja" style="margin:0 0 12px">Te avisamos antes de cada entrega pendiente. Cuándo, se elige en <a href="#/ajustes">Ajustes</a>.</p>' +
      ((S.ajustes && (S.ajustes.avisos_correos || []).length)
        ? '<div class="tl-aviso"><strong>Por correo:</strong> llegan a ' + S.ajustes.avisos_correos.map(esc).join(", ") + '. ' + (esAdmin() ? 'Se cambia en <a href="#/ajustes">Ajustes</a>.' : "Lo define el administrador.") + "</div>"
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
        if (span) span.textContent = saludoTop();
        const av = document.querySelector(".tl-top-avatar");
        if (av) av.textContent = inicialTop();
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
  const rolTxt = (r) => (r === "admin" ? "Administrador" : "Pastelero");
  const chipRol = (r) => '<span class="tl-rolchip tl-rolchip--' + (r === "admin" ? "admin" : "pastelero") + '">' + iconoRol(r) + rolTxt(r) + "</span>";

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
        '<span class="tl-item-sub">Último acceso: ' + esc(haceCuanto(p.ultimo_acceso)) + "</span></span>" +
        '<span class="tl-usuario-acc">' +
        '<span class="tl-form"><select data-k="rol" aria-label="Rol"' + (yo ? " disabled" : "") + ">" +
        '<option value="pastelero"' + (p.rol === "pastelero" ? " selected" : "") + ">Pastelero</option>" +
        '<option value="admin"' + (p.rol === "admin" ? " selected" : "") + ">Administrador</option></select></span>" +
        '<label class="tl-switch"><input type="checkbox" data-k="activo"' + (p.activo ? " checked" : "") + (yo ? " disabled" : "") + "> Acceso</label>" +
        (yo ? '<span class="tl-icono-btn tl-hueco" aria-hidden="true"></span>' : '<button type="button" class="tl-icono-btn" data-acc="eliminar" aria-label="Eliminar usuario" title="Eliminar usuario">' + IC.basura + "</button>") +
        "</span></li>";
    };
    const pend = perfiles.filter((p) => !p.activo).length;
    main.innerHTML =
      '<div class="tl-head"><div><h1>Usuarios</h1><p>Quién puede entrar a Administración y con qué permisos.</p></div></div>' +
      (pend ? '<div class="tl-error" style="margin-bottom:14px">' + pend + " usuario(s) sin acceso. Márcalos con «Acceso» para autorizarlos.</div>" : "") +
      '<div class="tl-dos"><section class="tl-card"><h2>Equipo <span class="tl-num" style="font-size:0.85rem;color:var(--suave)">(' + perfiles.length + ")</span></h2>" +
      '<ul class="tl-lista">' + perfiles.map(fila).join("") + "</ul></section>" +
      '<section class="tl-card"><h2>Autorizar a una persona</h2>' +
      '<form class="tl-form" id="f-invitar" novalidate>' +
      '<label class="tl-campo"><span>Correo electrónico *</span><input name="email" type="email" inputmode="email" autocomplete="off" placeholder="nombre@correo.cl" required></label>' +
      '<div class="tl-fila"><label class="tl-campo"><span>Nombre</span><input name="nombre" autocomplete="off"></label>' +
      '<label class="tl-campo"><span>Rol</span><select name="rol"><option value="pastelero">Pastelero</option><option value="admin">Administrador</option></select></label></div>' +
      '<div class="tl-campo"><span>¿Cómo entrará?</span>' +
      '<label class="tl-opcion"><input type="radio" name="metodo" value="invitar" checked><span><strong>Enviarle un correo</strong><small>Recibe un enlace y crea su propia contraseña.</small></span></label>' +
      '<label class="tl-opcion"><input type="radio" name="metodo" value="crear"><span><strong>Crear la cuenta yo</strong><small>Le entregas una contraseña temporal; luego puede cambiarla en «Mi perfil».</small></span></label></div>' +
      '<label class="tl-campo" data-clave hidden><span>Contraseña temporal (mínimo 8 caracteres)</span><input name="clave" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<div class="tl-error" hidden></div>' +
      '<button type="submit" class="tl-btn tl-btn--pri">Autorizar acceso</button></form>' +
      '<div class="tl-aviso" style="margin-top:14px"><strong>Pastelero:</strong> pedidos, gastos, insumos, recetas y cálculo de cobro.<br><strong>Administrador:</strong> todo lo anterior, más el panel de control, los usuarios y los ajustes.</div>' +
      '<div class="tl-aviso" style="margin-top:8px">Para quitarle el acceso a alguien sin borrar su cuenta, desmarca <strong>Acceso</strong>. El basurero elimina la cuenta por completo.</div>' +
      "</section></div>";

    const f = document.getElementById("f-invitar");
    const campoClave = f.querySelector("[data-clave]");
    f.addEventListener("change", () => { campoClave.hidden = f.metodo.value !== "crear"; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = leerForm(f);
      const err = f.querySelector(".tl-error");
      err.hidden = true;
      d.email = (d.email || "").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { err.textContent = "Escribe un correo válido."; err.hidden = false; return; }
      if (perfiles.some((p) => (p.email || "").toLowerCase() === d.email)) { err.textContent = "Ese correo ya está en el equipo. Usa «Acceso» y «Rol» en la lista."; err.hidden = false; return; }
      if (d.metodo === "crear" && (d.clave || "").length < 8) { err.textContent = "La contraseña temporal debe tener al menos 8 caracteres."; err.hidden = false; return; }
      try {
        await conBoton(f.querySelector("[type=submit]"), () => api.funcion(FN_USUARIOS, {
          accion: d.metodo, email: d.email, nombre: d.nombre, rol: d.rol,
          clave: d.metodo === "crear" ? d.clave : undefined,
          redirectTo: location.origin + location.pathname,
        }));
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
        toast(k === "activo" ? (valor ? "Acceso autorizado" : "Acceso desactivado") : "Rol actualizado");
      } catch (ex) {
        toast(errMsg(ex), true);
        if (k === "activo") e.target.checked = !valor;
      } finally { e.target.disabled = false; }
    };
    main.onclick = async (e) => {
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
     PANEL DE CONTROL (solo admin): quién está conectado y actividad
     ------------------------------------------------------------------ */
  async function vistaControl(main, vigente) {
    const [perfiles, abiertos, historial] = await Promise.all([
      api.listar("perfiles", { orden: ["nombre"] }),
      api.listar("pedidos", { filtros: [["estado", "in", ["pendiente", "preparacion", "listo"]]] }),
      // null = falta ejecutar supabase.sql (tabla «actividad»)
      api.listar("actividad", { orden: ["-creado"], limite: 40 }).catch(() => null),
    ]);
    if (!vigente()) return;
    const hIso = hoyIso();
    const activos = perfiles.filter((p) => p.activo).length;
    const pend = perfiles.length - activos;
    const paraHoy = abiertos.filter((p) => p.fecha_entrega === hIso).length;
    const porCobrar = abiertos.reduce((s, p) => s + saldo(p), 0);
    const rutaTxt = (r) => (RUTAS[r] ? RUTAS[r].titulo : "Inicio");
    const ico = (n) => IC[n].replace("<svg", '<svg width="22" height="22"');

    // Actividad: lo guardado en la base + las conexiones vistas en esta sesión.
    const idsGuardados = new Set((historial || []).map((h) => h.id));
    let eventos = (historial || []).map((h) => ({ id: h.id, nombre: h.nombre, texto: h.texto, creado: h.creado, usuario: h.usuario }))
      .concat(S.eventos.filter((e) => !e.id || !idsGuardados.has(e.id)))
      .sort((a, b) => String(b.creado).localeCompare(String(a.creado)))
      .slice(0, 40);

    main.innerHTML =
      '<div class="tl-head"><div><h1>Actividad del equipo</h1><p>Quién está conectado y qué ha cambiado cada persona.</p></div>' +
      '<a class="tl-btn tl-btn--admin" href="#/control/usuarios">' + IC.usuarios + "Autorizar usuarios</a></div>" +

      '<section class="tl-ctl-hero">' +
      '<div class="tl-ctl-hero-num"><span class="tl-envivo">En vivo</span><strong id="ctl-n">–</strong><span id="ctl-n-txt">conectados ahora</span></div>' +
      '<div class="tl-ctl-hero-gente" id="ctl-conectados"></div></section>' +

      '<div class="tl-ctl-stats">' +
      '<a class="tl-ctl-stat" href="#/inicio"><span class="tl-ctl-stat-ico">' + ico("pedidos") + "</span>" +
      '<span><small>Pedidos abiertos</small><strong>' + abiertos.length + "</strong><em>" + (paraHoy ? paraHoy + " para entregar hoy" : "Nada para hoy") + "</em></span></a>" +
      '<a class="tl-ctl-stat" href="#/inicio"><span class="tl-ctl-stat-ico">' + ico("cobro") + "</span>" +
      '<span><small>Por cobrar</small><strong class="' + (porCobrar ? "tl-neg" : "") + '">' + plata(porCobrar) + "</strong><em>En pedidos abiertos</em></span></a>" +
      '<a class="tl-ctl-stat' + (pend ? " tl-ctl-stat--alerta" : "") + '" href="#/control/usuarios"><span class="tl-ctl-stat-ico">' + ico("usuarios") + "</span>" +
      '<span><small>Equipo con acceso</small><strong>' + activos + "</strong><em>" + (pend ? pend + (pend === 1 ? " persona espera" : " personas esperan") + " acceso →" : "Nadie esperando acceso") + "</em></span></a></div>" +

      '<div class="tl-dos">' +
      '<section class="tl-card"><h2>Actividad reciente</h2>' +
      '<p class="tl-ayuda-hoja" style="margin:-4px 0 12px">Cada vez que alguien agrega, cambia o elimina algo, aparece aquí y te llega un aviso flotante.</p>' +
      (historial === null ? '<div class="tl-aviso" style="margin-bottom:10px">Para guardar el historial, vuelve a ejecutar <strong>supabase.sql</strong> en Supabase (guía, paso 2). Mientras tanto solo se ven las conexiones de ahora.</div>' : "") +
      '<ul class="tl-feed" id="ctl-feed"></ul></section>' +
      "<div>" +
      '<section class="tl-card"><h2>Equipo</h2><ul class="tl-lista tl-equipo" id="ctl-equipo"></ul></section>' +
      '<section class="tl-card"><h2>Accesos rápidos</h2><div class="tl-atajos">' +
      '<a href="#/control/usuarios">' + ico("usuarios") + "<strong>Usuarios</strong><small>Autorizar y cambiar roles</small></a>" +
      '<a href="#/ajustes">' + ico("ajustes") + "<strong>Ajustes</strong><small>Precios, avisos y ruta</small></a>" +
      '<a href="#/web">' + ico("web") + "<strong>Página web</strong><small>Avisos, arma tu torta…</small></a>" +
      '<a href="https://analytics.google.com/" target="_blank" rel="noopener">' + ico("control") + "<strong>Visitas</strong><small>Google Analytics</small></a>" +
      "</div></section></div></div>";

    const $feed = document.getElementById("ctl-feed");
    function pintarFeed() {
      $feed.innerHTML = eventos.length
        ? eventos.map((e) =>
          '<li class="tl-feed-item' + (e.tipo === "conexion" ? " is-conexion" : "") + '"><span class="tl-avatar">' + esc(inicialDe(e.nombre)) + "</span>" +
          '<span class="tl-feed-txt"><span><strong>' + esc(e.nombre) + "</strong> " + esc(e.texto) + "</span>" +
          "<small>" + esc(haceCuanto(e.creado)) + " · " + esc(horaCorta(e.creado)) + "</small></span></li>").join("")
        : '<li class="tl-vacio">Todavía no hay actividad. Aquí verás lo que el equipo agregue o cambie.</li>';
    }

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
      eventos = eventos.slice(0, 40);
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

  async function vistaAjustes(main) {
    const a = S.ajustes;
    const campo = (nombre, etiqueta, ayuda, step) =>
      '<label class="tl-campo"><span>' + etiqueta + '</span><input name="' + nombre + '" type="number" inputmode="decimal" min="0" step="' + step + '" value="' + esc(a[nombre]) + '"><small>' + ayuda + "</small></label>";
    const avisos = Array.isArray(a.avisos_minutos) ? a.avisos_minutos : [1440, 120];
    main.innerHTML =
      '<div class="tl-head"><div><h1>Ajustes</h1><p>Cálculo de precios, avisos de entregas y punto de partida de la ruta.</p></div></div>' +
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
      "<small style=\"color:var(--suave)\">Si un pedido no tiene hora, se calcula como si fuera a las 10:00. No se avisa de pedidos entregados ni cancelados.</small>" +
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
