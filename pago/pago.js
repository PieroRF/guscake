/* =====================================================================
   GUS CAKE · Resultado del pago en línea
   La pasarela (Flow o Mercado Pago) devuelve aquí a la persona. La dirección no prueba nada:
   el resultado se pregunta a la función «pagos», que lo confirma con
   la pasarela.
   ===================================================================== */
(function () {
  const caja = document.getElementById("pago");
  const { ref, pago, vuelta: vuelve } = window.GC_PAGO || {};
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clp = (n) => Number(n || 0).toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
  const dia = (iso) => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }); };
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.945C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51a12.784 12.784 0 00-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.71.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>',
    candado: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    torta: svg('<path d="M4 20v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M4 16c1.3 1.2 2.7 1.2 4 0s2.7-1.2 4 0 2.7 1.2 4 0 2.7-1.2 4 0"/><path d="M2.5 20h19M12 12V8M12 5.5v-1"/>'),
    entrega: svg('<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    archivo: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  };
  const wa = (texto, frase, pri) => `<a class="pago-btn${pri ? " pago-btn--pri" : ""}" target="_blank" rel="noopener" href="https://wa.me/56920679622?text=${encodeURIComponent(texto)}">${IC.wa}${frase}</a>`;
  // Cómo se nombra el pedido al cliente. El número es solo del panel de administración.
  const pedidoDe = (r) => (r.digital ? "mi curso (" + r.items.map((it) => it.nombre).join(", ") + ")" : "mi pedido" + (r.fecha ? " para el " + dia(r.fecha) : ""));
  const inicio = (frase, pri) => `<a class="pago-btn${pri ? " pago-btn--pri" : ""}" href="../">${frase}</a>`;

  // Encabezado con el logo (y una marca con el resultado) y el contenido debajo.
  function pintar(tipo, icono, titulo, html, r) {
    const entrega = !r || !r.items || !(r.fecha || r.digital) || r.motivo && r.estado !== "aprobado" ? ""
      : r.digital ? IC.archivo + "Archivo PDF por WhatsApp" : IC.entrega + "<span>" + (r.entrega === "delivery" ? "Entrega a domicilio" : "Retiro en tienda") + " · <b>" + dia(r.fecha) + (r.hora ? ", " + esc(r.hora) : "") + "</b></span>";
    caja.innerHTML = '<header class="pago-cab">' +
      '<a class="pago-logo" href="../" aria-label="GusCake, ir al inicio"><img src="../img/logo-icon.png" alt="" width="104" height="104">' +
      (icono ? `<span class="pago-marca pago-marca--${tipo}" aria-hidden="true">${icono}</span>` : "") + "</a>" +
      `<h1>${titulo}</h1>` + (entrega ? `<p class="pago-entrega">${entrega}</p>` : "") +
      (r && r.prueba ? '<span class="pago-prueba">MODO PRUEBA · sin dinero real</span>' : "") + "</header>" +
      `<div class="pago-cuerpo">${html}</div>`;
    ponerFotos();
  }
  // Foto de cada producto, tomada de la vitrina. Si no está, queda el dibujo de la torta.
  const clave = (s) => String(s || "").trim().toLowerCase();
  let vitrina = null;
  async function ponerFotos() {
    const marcos = Array.from(caja.querySelectorAll("[data-foto]"));
    if (!marcos.length || !window.GC_SITIO || !GC_SITIO.foto) return;
    try {
      vitrina = vitrina || fetch(GC_SITIO.url + "/rest/v1/productos?select=nombre,imagen,foto&visible=eq.true", { headers: { apikey: GC_SITIO.clave } }).then((x) => (x.ok ? x.json() : []));
      const filas = await vitrina;
      marcos.forEach((m) => {
        const p = filas.find((f) => clave(f.nombre) === clave(m.dataset.foto));
        const nube = p ? GC_SITIO.foto(p.foto, 200) : "", local = p && p.imagen ? new URL(p.imagen, new URL("../", location.href)).href : "";
        const poner = (dir, respaldo) => {
          if (!/^https?:/.test(dir)) return;
          const img = new Image();
          img.alt = ""; img.referrerPolicy = "no-referrer";
          img.onload = () => m.replaceChildren(img);
          img.onerror = () => { if (respaldo) poner(respaldo); };
          img.src = dir;
        };
        poner(nube || local, nube ? local : "");
      });
    } catch (e) { vitrina = null; /* sin fotos no pasa nada: se puede pagar igual */ }
  }
  function detalle(r) {
    const precio = (it) => (it.precio ? clp(it.precio * it.cantidad) : "");
    const abono = r.enlace && r.abono;
    const l = (a, b, c) => `<div${c ? ` class="${c}"` : ""}><span>${a}</span><span>${b}</span></div>`;
    const producto = (it) => {
      const sub = [!it.opcion || /^precio único$/i.test(it.opcion) ? "" : esc(it.opcion), it.nota ? "“" + esc(it.nota) + "”" : "", it.cantidad > 1 ? it.cantidad + " unidades" : ""].filter(Boolean).join(" · ");
      return `<li><span class="pago-foto" data-foto="${esc(it.nombre)}">${/PDF/.test(it.opcion) ? IC.archivo : IC.torta}</span><span class="pago-prod"><strong>${esc(it.nombre)}</strong>${sub ? `<small>${sub}</small>` : ""}</span><b>${precio(it)}</b></li>`;
    };
    return '<div class="pago-detalle"><ul class="pago-items">' + r.items.map(producto).join("") + "</ul>" +
      (r.descuento ? l("Cupón de descuento", "−" + clp(r.descuento)) : "") + (r.costo_despacho ? l("Despacho", clp(r.costo_despacho)) : "") +
      (abono ? l("Total del pedido", clp(r.total + r.abono)) + l("Abono recibido", "−" + clp(r.abono)) : "") +
      l(r.enlace && r.estado !== "aprobado" ? "Total a pagar" : r.enlace ? "Pagaste" : "Total", clp(r.total), "pago-total") + "</div>";
  }
  const reintentar = (r) => (/^https:\/\/([\w-]+\.)*(flow\.cl|mercadopago\.(cl|com))\//.test(r.url || "") ? `<a class="pago-btn pago-btn--pri" href="${esc(r.url)}">Intentar el pago de nuevo</a>` : "");

  const URL_PAGO = /^https:\/\/([\w-]+\.)*mercadopago\.(cl|com)\//;
  const pedir = (datos) => fetch(GC_SITIO.url + "/functions/v1/pagos", {
    method: "POST", headers: { apikey: GC_SITIO.clave, "Content-Type": "application/json" }, body: JSON.stringify(datos),
  });

  // Link de pago enviado desde el panel: detalle, correo y botón para pagar.
  function mostrarLink(r) {
    const ayuda = wa(`Hola, tengo una duda con el link de pago de ${pedidoDe(r)}.`, "¿Tienes una duda? Escríbenos").replace("pago-btn", "pago-duda");
    const CIERRE = {
      pagado: ["si", "✓", "Este pedido ya está pagado", "No necesitas pagar de nuevo. ¡Gracias!"],
      anulado: ["duda", "!", "Este pedido ya no está activo", "Escríbenos por WhatsApp y te ayudamos."],
      cambio: ["duda", "!", "El monto de tu pedido cambió", "Este link ya no sirve. Pídenos uno nuevo por WhatsApp."],
      vencido: ["duda", "!", "Este link ya venció", "Pídenos uno nuevo por WhatsApp y te lo enviamos."],
    }[r.motivo];
    if (CIERRE) return pintar(CIERRE[0], CIERRE[1], CIERRE[2], `<p>${CIERRE[3]}</p>` + wa(`Hola, abrí el link de pago de ${pedidoDe(r)}. ${r.motivo === "pagado" ? "¿Me confirman que está pagado?" : "¿Me envían uno nuevo?"}`, "Escribir por WhatsApp", true), r);

    const rechazado = r.estado === "rechazado";
    pintar(rechazado ? "no" : "link", rechazado ? "✕" : "", rechazado ? "El pago no se completó" : "Paga tu pedido",
      (rechazado ? "<p>No se hizo ningún cobro. Puedes intentar con otra tarjeta o medio de pago.</p>"
        : vuelve ? "<p>Todavía no recibimos tu pago. Si ya pagaste, <b>no pagues de nuevo</b>: espera un minuto y recarga esta página.</p>" : "") +
      detalle(r) +
      '<form class="pago-form" novalidate><label for="pago-correo">Tu correo</label>' +
      '<input id="pago-correo" type="email" inputmode="email" autocomplete="email" maxlength="80" placeholder="nombre@correo.cl" aria-describedby="pago-correo-nota pago-error" required>' +
      '<small id="pago-correo-nota">Ahí te llegará el comprobante de Mercado Pago.</small>' +
      '<p class="pago-error" id="pago-error" role="alert"></p>' +
      `<button type="submit" class="pago-btn pago-btn--pri">${IC.candado}<span>Pagar ${clp(r.total)}</span></button></form>` +
      '<p class="pago-seguro"><b>Pago seguro con Mercado Pago.</b> Pagas en su sitio y GusCake no ve los datos de tu tarjeta.</p>' + ayuda, r);

    const form = caja.querySelector(".pago-form"), correo = form.querySelector("input"), boton = form.querySelector("button"), error = form.querySelector(".pago-error");
    const letrero = boton.querySelector("span"), frase = letrero.textContent;
    const falla = (texto, enCorreo) => {
      error.textContent = texto; boton.disabled = false; letrero.textContent = frase;
      correo.setAttribute("aria-invalid", enCorreo ? "true" : "false");
      if (enCorreo) correo.focus();
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (boton.disabled) return;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim())) return falla("Escribe un correo válido.", true);
      error.textContent = ""; boton.disabled = true; letrero.textContent = "Abriendo Mercado Pago…";
      try {
        const res = await pedir({ accion: "pagar", ref, correo: correo.value.trim() });
        const d = await res.json();
        if (d.recargar) return revisar(5);
        if (URL_PAGO.test(d.url || "")) { location.href = d.url; return; }
        falla(d.error || "No pudimos abrir el pago. Intenta de nuevo.", d.campo === "correo");
      } catch (ex) { falla("No hay conexión. Revisa tu internet e intenta de nuevo."); }
    });
  }
  // Si vuelve con la flecha «atrás» desde Mercado Pago, la página se pone al día.
  window.addEventListener("pageshow", (e) => { if (e.persisted && ref && window.GC_SITIO) revisar(6); });

  function mostrar(r) {
    if (r.enlace && (r.estado === "creado" || r.estado === "rechazado")) return mostrarLink(r);
    if (r.estado === "aprobado") {
      try { sessionStorage.removeItem("gc_carrito_pago"); } catch (e) { /* modo privado */ }
      if (!r.prueba && typeof gtag === "function") {
        let medido = false;
        try { medido = sessionStorage.getItem("gc_compra") === ref; sessionStorage.setItem("gc_compra", ref); } catch (e) { /* modo privado */ }
        if (!medido) gtag("event", "purchase", { transaction_id: String(r.pedido), currency: "CLP", value: r.total, items: r.items.map((it) => ({ item_name: it.nombre, item_variant: it.opcion, price: it.precio, quantity: it.cantidad })) });
      }
      return pintar("si", "✓", "¡Pago recibido!",
        (r.enlace ? "<p>¡Gracias! Tu pago quedó registrado en tu pedido.</p>" : r.digital ? "<p>¡Gracias por tu compra! Te enviaremos el <b>PDF por WhatsApp</b> dentro de 24 horas en días de atención.</p>"
          : `<p>Tu pedido quedó confirmado. Te escribiremos por WhatsApp para ${r.hora ? "confirmar la entrega" : "coordinar la hora de entrega"}${r.cursos ? " y enviarte el curso" : ""}.</p>`) + detalle(r) +
        "<p>Guarda una captura de esta pantalla.</p>" + (r.digital ? wa(`¡Hola! Pagué en línea ${pedidoDe(r)}. ¿Me envían el PDF?`, "Pedir mi PDF por WhatsApp", true)
          : wa(`¡Hola! Pagué en línea ${pedidoDe(r)}. ${r.enlace || r.hora ? "¡Gracias!" : "¿Coordinamos la hora?"}`, r.enlace || r.hora ? "Avisar por WhatsApp" : "Coordinar la hora por WhatsApp", true)) + inicio("Volver a la vitrina"), r);
    }
    if (r.estado === "pendiente") return pintar("duda", "…", "Tu pago está en revisión", `<p>${esc(r.pasarela || "La pasarela de pago")} todavía lo está revisando. <b>No pagues de nuevo.</b> Cuando se apruebe, tu pedido quedará confirmado y te escribiremos.</p>` + detalle(r) + wa("Hola, hice un pago en línea y aparece en revisión.", "Escribir por WhatsApp", true) + inicio("Volver a la vitrina"), r);
    if (r.estado === "rechazado") return pintar("no", "✕", "El pago no se aprobó", "<p>No se hizo ningún cobro. Puedes intentar con otra tarjeta o medio de pago.</p>" + detalle(r) + (reintentar(r) || inicio("Intentar de nuevo", true)) + wa("Hola, no pude pagar en línea mi pedido. ¿Me ayudan?", "Pedir ayuda por WhatsApp") + (r.url ? inicio("Volver a mi boleta") : ""), r);
    if (r.estado === "creado") return pintar("duda", "!", "Aún no hay un pago", "<p>No recibimos un pago para este pedido. Si ya pagaste, espera un minuto y recarga esta página: no pagues dos veces.</p>" + detalle(r) + reintentar(r) + wa("Hola, tengo una duda con el pago en línea de mi pedido.", "Escribir por WhatsApp") + inicio("Volver a mi boleta"), r);
    if (r.estado === "devuelto") return pintar("duda", "↩", "Pago devuelto", "<p>El dinero de este pedido fue devuelto a tu medio de pago. Puede tardar unos días en aparecer.</p>" + inicio("Volver a la vitrina"), r);
    pintar("duda", "!", "Estamos revisando tu pago", "<p>Escríbenos por WhatsApp y te ayudamos de inmediato.</p>" + wa("Hola, necesito ayuda con el pago en línea de mi pedido.", "Escribir por WhatsApp", true), r);
  }

  const error = () => pintar("duda", "!", "No pudimos revisar el pago", "<p>Si ya pagaste, <b>no pagues de nuevo</b>: recarga esta página en un momento o escríbenos.</p>" + wa("Hola, pagué en línea y no pude ver la confirmación.", "Escribir por WhatsApp", true) + inicio("Volver al inicio"));

  async function revisar(vuelta) {
    let r = null;
    try {
      const res = await pedir({ accion: "estado", ref, pago });
      r = await res.json();
      if (res.status === 422) return error();   // ese pago no existe
    } catch (e) { r = null; }
    // El resultado puede tardar unos segundos en llegar: se vuelve a preguntar.
    const listo = r && r.estado && !["creado", "pendiente"].includes(r.estado);
    if (listo) return mostrar(r);
    // Quien recién abre un link de pago no tiene nada que esperar.
    if (r && r.enlace && r.estado === "creado" && (!vuelve || r.motivo)) return mostrar(r);
    if (r && r.estado === "pendiente") mostrar(r);
    if (vuelta >= 6) return r && r.estado ? mostrar(r) : error();
    setTimeout(() => revisar(vuelta + 1), 3500);
  }
  if (ref && window.GC_SITIO) revisar(1); else error();
})();
