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
  const wa = (texto, frase, pri) => `<a class="pago-btn${pri ? " pago-btn--pri" : ""}" target="_blank" rel="noopener" href="https://wa.me/56920679622?text=${encodeURIComponent(texto)}">${frase}</a>`;
  const inicio = (frase, pri) => `<a class="pago-btn${pri ? " pago-btn--pri" : ""}" href="../">${frase}</a>`;

  function pintar(tipo, icono, titulo, html, r) {
    caja.innerHTML = `<div class="pago-ico pago-ico--${tipo}" aria-hidden="true">${icono}</div>` +
      (r && r.prueba ? '<span class="pago-prueba">MODO PRUEBA · sin dinero real</span>' : "") + `<h1>${titulo}</h1>` + html;
  }
  function detalle(r) {
    const precio = (it) => (it.precio ? clp(it.precio * it.cantidad) : "");
    const abono = r.enlace && r.abono;
    const l = (a, b, c) => `<div${c ? ` class="${c}"` : ""}><span>${a}</span><span>${b}</span></div>`;
    return '<div class="pago-detalle">' +
      r.items.map((it) => l(`${it.cantidad} × ${esc(it.nombre)}${!it.opcion || /^precio único$/i.test(it.opcion) ? "" : " · " + esc(it.opcion)}${it.nota ? ` “${esc(it.nota)}”` : ""}`, precio(it))).join("") +
      (r.descuento ? l("Cupón de descuento", "−" + clp(r.descuento)) : "") + (r.costo_despacho ? l("Despacho", clp(r.costo_despacho)) : "") +
      (r.digital ? l("Archivo digital", "PDF por WhatsApp") : l(r.entrega === "delivery" ? "Entrega a domicilio" : "Retiro en tienda", dia(r.fecha))) +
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
    const num = r.pedido ? "Nº " + r.pedido : "";
    const ayuda = wa(`Hola, tengo una duda con el link de pago de mi pedido ${num}.`, "Tengo una duda");
    const CIERRE = {
      pagado: ["si", "✓", "Este pedido ya está pagado", "No necesitas pagar de nuevo. ¡Gracias!"],
      anulado: ["duda", "!", "Este pedido ya no está activo", "Escríbenos por WhatsApp y te ayudamos."],
      cambio: ["duda", "!", "El monto de tu pedido cambió", "Este link ya no sirve. Pídenos uno nuevo por WhatsApp."],
      vencido: ["duda", "!", "Este link ya venció", "Pídenos uno nuevo por WhatsApp y te lo enviamos."],
    }[r.motivo];
    if (CIERRE) return pintar(CIERRE[0], CIERRE[1], CIERRE[2], `<p>${CIERRE[3]}</p>` + wa(`Hola, abrí el link de pago de mi pedido ${num}. ${r.motivo === "pagado" ? "¿Me confirman que está pagado?" : "¿Me envían uno nuevo?"}`, "Escribir por WhatsApp", true), r);

    const rechazado = r.estado === "rechazado";
    pintar(rechazado ? "no" : "link", rechazado ? "✕" : "$", rechazado ? "El pago no se completó" : "Paga tu pedido",
      (num ? `<div class="pago-num">Pedido ${num}</div>` : "") +
      (rechazado ? "<p>No se hizo ningún cobro. Puedes intentar con otra tarjeta o medio de pago.</p>"
        : vuelve ? "<p>Todavía no recibimos tu pago. Si ya pagaste, <b>no pagues de nuevo</b>: espera un minuto y recarga esta página.</p>" : "") +
      detalle(r) +
      '<form class="pago-form" novalidate><label for="pago-correo">Tu correo</label>' +
      '<input id="pago-correo" type="email" inputmode="email" autocomplete="email" maxlength="80" placeholder="nombre@correo.cl" aria-describedby="pago-correo-nota pago-error" required>' +
      '<small id="pago-correo-nota">Ahí te llegará el comprobante de Mercado Pago.</small>' +
      '<p class="pago-error" id="pago-error" role="alert"></p>' +
      `<button type="submit" class="pago-btn pago-btn--pri">Pagar ${clp(r.total)}</button></form>` + ayuda +
      '<p class="pago-seguro">Pagas en el sitio de Mercado Pago. GusCake no ve los datos de tu tarjeta.</p>', r);

    const form = caja.querySelector(".pago-form"), correo = form.querySelector("input"), boton = form.querySelector("button"), error = form.querySelector(".pago-error");
    const frase = boton.textContent;
    const falla = (texto, enCorreo) => {
      error.textContent = texto; boton.disabled = false; boton.textContent = frase;
      correo.setAttribute("aria-invalid", enCorreo ? "true" : "false");
      if (enCorreo) correo.focus();
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (boton.disabled) return;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim())) return falla("Escribe un correo válido.", true);
      error.textContent = ""; boton.disabled = true; boton.textContent = "Abriendo Mercado Pago…";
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
      const num = r.pedido ? "Nº " + r.pedido : "";
      return pintar("si", "✓", "¡Pago recibido!",
        (r.enlace ? "<p>¡Gracias! Tu pago quedó registrado en tu pedido.</p>" : r.digital ? "<p>¡Gracias por tu compra! Te enviaremos el <b>PDF por WhatsApp</b> dentro de 24 horas en días de atención.</p>"
          : `<p>Tu pedido quedó confirmado. Te escribiremos por WhatsApp para coordinar la hora de entrega${r.cursos ? " y enviarte el curso" : ""}.</p>`) + detalle(r) +
        "<p>Guarda una captura de esta pantalla.</p>" + (r.digital ? wa(`¡Hola! Pagué en línea mi curso (pedido ${num}): ${r.items.map((it) => it.nombre).join(", ")}. ¿Me envían el PDF?`, "Pedir mi PDF por WhatsApp", true)
          : wa(`¡Hola! Pagué en línea mi pedido ${num} para el ${dia(r.fecha)}. ${r.enlace ? "¡Gracias!" : "¿Coordinamos la hora?"}`, r.enlace ? "Avisar por WhatsApp" : "Coordinar la hora por WhatsApp", true)) + inicio("Volver a la vitrina"), r);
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
