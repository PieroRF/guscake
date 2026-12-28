/* =====================================================================
   GUS CAKE · Tarifas de despacho por comuna
   Las usan la boleta de guscake.cl (script.js) y el formulario de pedidos
   de Administración (administracion/app.js). Para cambiar un precio o
   agregar una comuna, se edita esta lista y la lista DESPACHO de
   administracion/funcion-pagos.ts (el pago en línea recalcula el total).
   Cualquier otra comuna se evalúa por WhatsApp.
   ===================================================================== */
window.GC_DESPACHO = (function () {
  const COMUNAS = [
    { nombre: "Concepción", costo: 4000 },
    { nombre: "Coronel", costo: 5000 },
    { nombre: "San Pedro de la Paz", costo: 3000 },
    { nombre: "Chiguayante", costo: 5000 },
  ];
  const limpio = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const buscar = (nombre) => COMUNAS.find((c) => limpio(c.nombre) === limpio(nombre)) || null;
  // Las direcciones se escriben «Calle 123, Comuna · más información».
  const base = (dir) => String(dir || "").split(" · ")[0].trim();
  return {
    COMUNAS,
    base,
    // Valor del despacho a una comuna (0 = no tiene tarifa: hay que evaluarla).
    tarifa: (nombre) => (buscar(nombre) || { costo: 0 }).costo,
    // Comuna con tarifa a la que pertenece una dirección ("" si no se reconoce).
    comunaDe(dir) {
      const partes = base(dir).split(",");
      for (let i = partes.length - 1; i > 0; i--) { const c = buscar(partes[i]); if (c) return c.nombre; }
      return "";
    },
    // La misma dirección, con la comuna elegida al final.
    conComuna(dir, nombre) {
      const texto = String(dir || "").trim();
      if (!texto || !nombre || this.comunaDe(texto) === nombre) return texto;
      const partes = base(texto).split(",").map((x) => x.trim()).filter(Boolean);
      const info = texto.split(" · ").slice(1).join(" · ");
      if (partes.length > 1 && buscar(partes[partes.length - 1])) partes.pop();
      return partes.concat(nombre).join(", ") + (info ? " · " + info : "");
    },
  };
})();
