// =====================================================================
// ADMINISTRACIÓN GUSCAKE · Edge Function «pagos» (Mercado Pago o Flow)
//
// Se instala en Supabase → Edge Functions → Deploy a new function →
// Via Editor → nombre: pagos → pega TODO este archivo → Deploy.
// Desactiva «Verify JWT» (la función hace sus propias comprobaciones).
//
// Secretos que necesita (Edge Functions → Secrets):
//   PAGO_PASARELA      → mercadopago | flow
//   PAGO_MODO          → prueba | real | apagado   (si falta: prueba)
//   PAGO_CODIGO_PRUEBA → código inventado por ti, de 12 letras o más. En modo
//                        prueba solo quien lo conoce ve el botón de pago.
//   Mercado Pago (Checkout Pro con la API de Orders):
//   MP_ACCESS_TOKEN    → Access Token de tu aplicación (el de Prueba o el de
//                        Producción, según PAGO_MODO)
//   MP_WEBHOOK_SECRET  → firma secreta de los Webhooks de esa aplicación
//                        (evento «Order (Mercado Pago)»)
//   Flow (prueba usa sandbox.flow.cl; real usa www.flow.cl):
//   FLOW_API_KEY       → API Key de tu cuenta de Flow
//   FLOW_SECRET_KEY    → Secret Key de tu cuenta de Flow
//
// Acciones (POST con JSON):
//   config → ¿se muestra el botón «Pagar ahora»? y primera fecha posible.
//   crear  → recalcula el pedido con los precios de la base de datos y
//            prepara el pago. Lo que diga el navegador sobre precios no vale.
//   estado → estado de un pago (lo usa la página /pago/).
//   ?flow=aviso  → aviso de Flow. Solo trae un token: el pago se consulta
//                  directamente a Flow, así un aviso falso no sirve.
//   ?flow=volver → Flow devuelve aquí al cliente y se le lleva a /pago/.
//   Aviso de Mercado Pago (webhook): se comprueba la firma y después se
//   consulta la orden directamente a Mercado Pago.
//
// El pedido entra al panel SOLO cuando la pasarela confirma el pago.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const HORAS_ANTICIPACION = 48;   // solo para pagos en línea
const HORA_APERTURA = 9;         // el plazo se cuenta hasta la apertura (09:00) del día de entrega
const DIAS_MAXIMO = 120;
const MINUTOS_PARA_PAGAR = 60;
const ZONA = "America/Santiago";
const MP = "https://api.mercadopago.com";
const NOMBRE: Record<string, string> = { flow: "Flow", mercadopago: "Mercado Pago" };
// Las mismas tarifas de despacho.js: si cambias una, cámbiala en los dos archivos.
const DESPACHO: Record<string, number> = {
  "Concepción": 4000,
  "Coronel": 5000,
  "San Pedro de la Paz": 3000,
  "Chiguayante": 5000,
};
// Igual que SEASON_DEADLINES de script.js: último día de venta de una categoría.
const TEMPORADA: Record<string, string> = { navidad: "2026-12-24" };

const ORIGENES = /^(https:\/\/(www\.)?guscake\.cl|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const cors = (req: Request) => {
  const o = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGENES.test(o) ? o : "https://guscake.cl",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};

// Error que se le puede mostrar tal cual al cliente.
class Aviso extends Error {
  campo: string;
  constructor(texto: string, campo = "") { super(texto); this.campo = campo; }
}

function claveSecreta(): string {
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legado) return legado;
  try {
    const nuevas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return nuevas.default ?? Object.values(nuevas)[0] ?? "";
  } catch { return ""; }
}
const secreto = (n: string) => (Deno.env.get(n) ?? "").trim();
const modo = () => {
  const m = (secreto("PAGO_MODO") || secreto("MP_MODO")).toLowerCase();
  return m === "real" || m === "apagado" ? m : "prueba";
};

const pasarela = () => {
  const p = secreto("PAGO_PASARELA").toLowerCase().replace(/\s/g, "");
  return p === "flow" || p === "mercadopago" ? p : secreto("FLOW_API_KEY") ? "flow" : "mercadopago";
};

function iguales(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// ¿Esta persona puede pagar en línea? En prueba, solo con el código.
function habilitado(codigo: unknown) {
  const m = modo();
  const claves = pasarela() === "flow" ? secreto("FLOW_API_KEY") && secreto("FLOW_SECRET_KEY") : secreto("MP_ACCESS_TOKEN");
  if (m === "apagado" || !claves) return false;
  if (m === "real") return true;
  const esperado = secreto("PAGO_CODIGO_PRUEBA") || secreto("MP_CODIGO_PRUEBA");
  return esperado.length >= 12 && iguales(String(codigo ?? "").trim(), esperado);
}

// ---------------------------------------------------------------------
// Fechas (siempre en hora de Chile)
// ---------------------------------------------------------------------
const isoChile = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
// Momento exacto en que son las HORA_APERTURA en Chile ese día (considera el cambio de hora).
function apertura(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  const utc = Date.UTC(a, m - 1, d, HORA_APERTURA);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  }).formatToParts(new Date(utc)).map((x) => [x.type, Number(x.value)]));
  return utc + (utc - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute));
}
const masDias = (iso: string, n: number) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};
const esDomingo = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay() === 0;
const alcanza = (iso: string) => apertura(iso) >= Date.now() + HORAS_ANTICIPACION * 3600e3;

type Fila = Record<string, string>;
const limpias = (filas: unknown): Fila[] => (Array.isArray(filas) ? filas : []).map((o) =>
  Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, String(v ?? "").trim()])));
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const vigente = (r: Fila, hoy: string) =>
  !(ES_FECHA.test(r.desde ?? "") && hoy < r.desde) && !(ES_FECHA.test(r.hasta ?? "") && hoy > r.hasta);

// Interruptor del panel (Página web → Ajustes → Pago en línea). Sin dato = encendido.
const encendidoEnPanel = (c: Record<string, Fila[]>) => !c.secciones.some((s) => s.clave === "pago" && /^no$/i.test(s.activo ?? ""));

function diaBloqueado(iso: string, bloqueos: Fila[]) {
  return bloqueos.some((b) => ES_FECHA.test(b.desde ?? "") && !/^no$/i.test(b.activo ?? "") &&
    iso >= b.desde && iso <= (ES_FECHA.test(b.hasta ?? "") ? b.hasta : b.desde));
}
function primeraFecha(bloqueos: Fila[]) {
  let iso = isoChile(new Date());
  for (let i = 0; i < DIAS_MAXIMO; i++, iso = masDias(iso, 1)) {
    if (alcanza(iso) && !esDomingo(iso) && !diaBloqueado(iso, bloqueos)) return iso;
  }
  return "";
}

// deno-lint-ignore no-explicit-any
type Db = any;
async function leerContenido(db: Db): Promise<Record<string, Fila[]>> {
  const { data, error } = await db.from("contenido").select("clave, filas").in("clave", ["avisos", "ofertas", "secciones", "bloqueos"]);
  if (error) throw error;
  const c: Record<string, Fila[]> = { avisos: [], ofertas: [], secciones: [], bloqueos: [] };
  for (const f of data ?? []) c[f.clave] = limpias(f.filas);
  return c;
}

// ---------------------------------------------------------------------
// Precio real del pedido: mismas reglas que promo.js y script.js, pero con
// los datos de la base. Del navegador solo se aceptan producto, tamaño y cantidad.
// ---------------------------------------------------------------------
function porcentajes(c: Record<string, Fila[]>, hoy: string) {
  const ofertas: Record<string, number> = {};
  for (const r of c.ofertas) {
    if (/^no$/i.test(r.activo ?? "") || !r.producto || !vigente(r, hoy)) continue;
    const pct = Math.round(Number(r.porcentaje));
    if (pct > 0 && pct < 100 && !(ofertas[r.producto] >= pct)) ofertas[r.producto] = pct;
  }
  const avisosApagados = c.secciones.some((s) => s.clave === "avisos" && /^no$/i.test(s.activo ?? ""));
  const promo = avisosApagados ? undefined : c.avisos.find((r) =>
    r.tipo === "promo" && /^s[ií]$/i.test(r.activo ?? "") && Number(r.porcentaje) > 0 && Number(r.porcentaje) < 100 && r.categorias && vigente(r, hoy));
  const categorias = (promo?.categorias ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const pctPromo = promo ? Math.round(Number(promo.porcentaje)) : 0;
  return (slug: string, categoria: string) => ofertas[slug] ?? (categorias.includes(categoria) ? pctPromo : 0);
}

type Item = { slug: string; nombre: string; opcion: string; precio: number; cantidad: number };

async function calcularItems(db: Db, pedidos: unknown, c: Record<string, Fila[]>): Promise<Item[]> {
  if (!Array.isArray(pedidos) || !pedidos.length) throw new Aviso("Tu boleta está vacía.");
  if (pedidos.length > 40) throw new Aviso("Son muchos productos distintos: escríbenos por WhatsApp.");
  const slugs = [...new Set(pedidos.map((p) => String(p?.slug ?? "")))];
  const [prods, ocultas] = await Promise.all([
    db.from("productos").select("slug, nombre, categoria, opciones, etiqueta, visible, agotado, hasta").in("slug", slugs),
    db.from("categorias_ocultas").select("categoria"),
  ]);
  if (prods.error) throw prods.error;
  if (ocultas.error) throw ocultas.error;
  const hoy = isoChile(new Date());
  const pctDe = porcentajes(c, hoy);
  const apagadas = new Set((ocultas.data ?? []).map((x: { categoria: string }) => x.categoria));

  return pedidos.map((pedido) => {
    const p = (prods.data ?? []).find((x: { slug: string }) => x.slug === String(pedido?.slug ?? ""));
    const nombre = p?.nombre || String(pedido?.nombre ?? "Un producto").slice(0, 80);
    const etiqueta = String(p?.etiqueta ?? "").trim();
    const limite = p?.hasta || TEMPORADA[p?.categoria] || "";
    if (!p || !p.visible || p.agotado || /^agotado$/i.test(etiqueta) || apagadas.has(p.categoria) || (limite && hoy > limite)) {
      throw new Aviso(`«${nombre}» ya no está disponible. Quítalo de la boleta para continuar.`);
    }
    if (/^(solo )?por encargo$/i.test(etiqueta)) throw new Aviso(`«${nombre}» se vende solo por encargo: coordínalo por WhatsApp.`);
    const opcion = String(pedido?.opcion ?? "").trim();
    // Mismos tamaños que muestra la vitrina: los 6 primeros, con precio, de menor a mayor.
    const op = (Array.isArray(p.opciones) ? p.opciones : []).slice(0, 6)
      .map((o: { label?: unknown; price?: unknown }) => ({ label: String(o?.label ?? "").trim() || "Precio único", price: Number(String(o?.price ?? "").replace(/[^\d]/g, "")) }))
      .filter((o: { price: number }) => o.price > 0)
      .sort((a: { price: number }, b: { price: number }) => a.price - b.price)
      .find((o: { label: string }) => o.label === opcion);
    if (!op) throw new Aviso(`El tamaño que elegiste de «${nombre}» ya no está disponible. Vuelve a agregarlo desde la vitrina.`);
    const cantidad = Number(pedido?.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 100) throw new Aviso(`Revisa la cantidad de «${nombre}».`);
    const pct = pctDe(p.slug, p.categoria);
    return { slug: p.slug, nombre: p.nombre, opcion: op.label, precio: pct ? Math.round(op.price * (1 - pct / 100)) : op.price, cantidad };
  });
}

const texto = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plata = (n: number) => "$" + new Intl.NumberFormat("es-CL").format(n);

// ---------------------------------------------------------------------
async function crear(db: Db, d: Record<string, unknown>, origen: string) {
  const c = habilitado(d.codigo) ? await leerContenido(db) : null;
  if (!c || !encendidoEnPanel(c)) throw new Aviso("El pago en línea no está disponible por ahora. Envíanos tu pedido por WhatsApp.");
  const m = modo(), con = pasarela();

  // Datos del cliente
  const cliente = texto(d.cliente, 80);
  const telefono = texto(String(d.telefono ?? "").replace(/[^\d+ ]/g, ""), 20);
  if (cliente.length < 4) throw new Aviso("Escribe tus nombres y apellidos.", "nombres");
  if (telefono.replace(/\D/g, "").length < 8) throw new Aviso("Escribe un teléfono válido: lo necesitamos para coordinar la entrega.", "telefono");
  // La pasarela exige un correo: ahí llega el comprobante. No se guarda en GusCake.
  const correo = texto(d.correo, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) throw new Aviso("Escribe un correo válido: ahí te llegará el comprobante del pago.", "correo");

  // Fecha
  const fecha = String(d.fecha ?? "");
  if (!ES_FECHA.test(fecha) || Number.isNaN(Date.parse(fecha)) || masDias(fecha, 0) !== fecha) throw new Aviso("Elige la fecha de entrega.", "fecha");
  if (!alcanza(fecha)) throw new Aviso(`Para pagar en línea necesitamos ${HORAS_ANTICIPACION} horas de anticipación. Elige otra fecha o escríbenos por WhatsApp.`, "fecha");
  if (esDomingo(fecha)) throw new Aviso("Los domingos no hacemos entregas. Elige otro día.", "fecha");
  if (diaBloqueado(fecha, c.bloqueos)) throw new Aviso("Ese día no recibimos pedidos. Elige otra fecha.", "fecha");
  if (fecha > masDias(isoChile(new Date()), DIAS_MAXIMO)) throw new Aviso("Esa fecha está muy lejos para pagar en línea. Escríbenos por WhatsApp.", "fecha");

  // Entrega
  const entrega = d.entrega === "delivery" ? "delivery" : "retiro";
  let direccion = "", comuna = "", envio = 0;
  if (entrega === "delivery") {
    comuna = String(d.comuna ?? "");
    if (!Object.hasOwn(DESPACHO, comuna)) throw new Aviso("El despacho a esa comuna se coordina por WhatsApp.", "comuna");
    envio = DESPACHO[comuna];
    const sinPunto = (v: unknown, n: number) => texto(v, n).replace(/\s*·\s*/g, " ");
    const calle = sinPunto(d.calle, 70), numero = sinPunto(d.numero, 12), info = sinPunto(d.info, 70);
    if (calle.length < 2) throw new Aviso("Escribe la calle para el despacho.", "calle");
    if (!numero) throw new Aviso("Escribe la numeración (si no tiene, pon S/N).", "numero");
    direccion = `${calle} ${numero}, ${comuna}${info ? " · " + info : ""}`;
  }

  // Productos, cupón y total
  const items = await calcularItems(db, d.items, c);
  const subtotal = items.reduce((s, it) => s + it.precio * it.cantidad, 0);
  let cupon = "", descuento = 0;
  if (texto(d.cupon, 30)) {
    const { data: v, error } = await db.rpc("validar_cupon", { codigo: texto(d.cupon, 30) });
    if (error) throw new Aviso(error.code === "22023" ? error.message : "No pudimos revisar el cupón. Intenta de nuevo.", "cupon");
    if (subtotal >= (v.minimo || 0)) {
      cupon = v.codigo;
      descuento = v.tipo === "monto" ? Math.min(v.valor, subtotal) : Math.round(subtotal * v.valor / 100);
    }
  }
  const total = subtotal - descuento + envio;
  if (total <= 0 || total > 10000000) throw new Aviso("Este pedido no se puede pagar en línea. Escríbenos por WhatsApp.");
  // El cliente siempre paga lo que vio en pantalla: si cambió algo, se le avisa.
  if (Number(d.esperado) !== total) {
    throw new Aviso(`Los precios se actualizaron: el total ahora es ${plata(total)}. Recarga la página para ver la boleta al día.`);
  }

  // Límites contra el abuso
  const desde = (min: number) => new Date(Date.now() - min * 60e3).toISOString();
  const [porHora, porFono] = await Promise.all([
    db.from("pagos_web").select("ref", { count: "exact", head: true }).gte("creado", desde(60)),
    db.from("pagos_web").select("ref", { count: "exact", head: true }).gte("creado", desde(10)).eq("telefono", telefono),
  ]);
  if (porHora.error || porFono.error) throw porHora.error ?? porFono.error;
  if (porHora.count >= 80 || porFono.count >= 8) throw new Aviso("Hay muchos intentos seguidos. Espera unos minutos o escríbenos por WhatsApp.");

  // Se guarda el pedido calculado; los intentos sin pago se borran solos a los 30 días.
  await db.from("pagos_web").delete().is("pedido_id", null).in("estado", ["creado", "pendiente", "rechazado"]).lt("creado", desde(30 * 24 * 60));
  const vence = new Date(Date.now() + MINUTOS_PARA_PAGAR * 60e3);
  const linea = (it: Item) => `${it.nombre}${/^precio único$/i.test(it.opcion) ? "" : ` (${it.opcion})`}`;
  const datos = {
    cliente, telefono, fecha, entrega, direccion, items, cupon, descuento, costo_despacho: envio, total,
    producto: items.map((it) => `${it.cantidad}x ${it.nombre} (${it.opcion})`).join(", ").slice(0, 200),
    detalle: items.map((it) => `${it.cantidad} × ${linea(it)} — ${plata(it.precio * it.cantidad)}`).join("\n").slice(0, 2000),
  };
  const { data: fila, error: errFila } = await db.from("pagos_web").insert({ pasarela: con, modo: m, telefono, datos, total, vence: vence.toISOString() }).select("ref").single();
  if (errFila) throw errFila;
  const ref = fila.ref as string;

  const cobro = con === "flow"
    ? await crearFlow(ref, m, total, fecha, correo, origen)
    : await crearMP(ref, items, linea, total, cupon, descuento, envio, comuna, correo, fecha, origen, m);
  if (!cobro.url) {
    await db.from("pagos_web").delete().eq("ref", ref);
    if (cobro.correoMalo) throw new Aviso(`${NOMBRE[con]} no aceptó ese correo. Revísalo e intenta de nuevo.`, "correo");
    throw new Aviso(`${NOMBRE[con]} no respondió. Intenta de nuevo en un momento o escríbenos por WhatsApp.`);
  }
  const { error: errUrl } = await db.from("pagos_web").update({ preferencia: cobro.id, url: cobro.url }).eq("ref", ref);
  if (errUrl) throw errUrl;
  return { ref, url: cobro.url, total };
}

type Cobro = { id: string; url: string; correoMalo?: boolean };

// ---------------------------------------------------------------------
// Flow (developers.flow.cl). Todo va firmado: HMAC-SHA256 de los parámetros
// en orden alfabético, «nombre + valor», con la Secret Key.
// ---------------------------------------------------------------------
async function hmac(clave: string, mensaje: string) {
  const te = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", te.encode(clave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, te.encode(mensaje)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function flow(metodo: "GET" | "POST", servicio: string, m: string, datos: Record<string, string>) {
  const p: Record<string, string> = { ...datos, apiKey: secreto("FLOW_API_KEY") };
  p.s = await hmac(secreto("FLOW_SECRET_KEY"), Object.keys(p).sort().map((k) => k + p[k]).join(""));
  const cuerpo = new URLSearchParams(p);
  const base = `https://${m === "prueba" ? "sandbox" : "www"}.flow.cl/api/${servicio}`;
  const r = await fetch(metodo === "GET" ? `${base}?${cuerpo}` : base, { method: metodo, signal: AbortSignal.timeout(9000), ...(metodo === "POST" && { body: cuerpo }) });
  return { ok: r.ok, status: r.status, datos: await r.json().catch(() => null) };
}

async function crearFlow(ref: string, m: string, total: number, fecha: string, correo: string, origen: string): Promise<Cobro> {
  const aqui = `${Deno.env.get("SUPABASE_URL")}/functions/v1/pagos`;
  try {
    const r = await flow("POST", "payment/create", m, {
      commerceOrder: ref,
      subject: `Pedido GusCake para el ${fecha.split("-").reverse().join("-")}`,
      currency: "CLP",
      amount: String(total),
      email: correo,
      paymentMethod: "9",   // todos los medios que tengas activos en Flow
      urlConfirmation: `${aqui}?flow=aviso`,
      urlReturn: `${aqui}?flow=volver&ref=${ref}${origen.includes("//www.") ? "&w=1" : ""}`,
      timeout: String(MINUTOS_PARA_PAGAR * 60),
    });
    if (r.ok && r.datos?.url && r.datos?.token) return { id: String(r.datos.token), url: `${r.datos.url}?token=${r.datos.token}` };
    console.error("Flow rechazó la orden", r.status, r.datos?.code, r.datos?.message);
    return { id: "", url: "", correoMalo: /e-?mail/i.test(String(r.datos?.message ?? "")) };
  } catch (e) {
    console.error("Flow no respondió", e);
    return { id: "", url: "" };
  }
}

// Consulta un pago a Flow y anota el resultado. «m» es el modo en que se creó.
async function revisarFlow(db: Db, token: string, m: string) {
  const r = await flow("GET", "payment/getStatus", m, { token });
  if (!r.ok) throw new Error(`Flow respondió ${r.status} (${r.datos?.code}: ${r.datos?.message})`);
  const o = r.datos, ref = String(o?.commerceOrder ?? "");
  if (!o?.flowOrder || !UUID.test(ref)) return;   // cobro hecho por otra vía (link de pago, etc.)
  const { data: fila, error: errFila } = await db.from("pagos_web").select("modo, pasarela").eq("ref", ref).maybeSingle();
  if (errFila) throw errFila;
  if (!fila || fila.pasarela !== "flow" || fila.modo !== m) return;   // un pago de prueba nunca paga un pedido real
  // 1 pendiente · 2 pagada · 3 rechazada · 4 anulada. Una orden recién creada
  // también dice 1: solo está «en revisión» si se generó un cupón de pago.
  const st = Number(o.status);
  const estado = st === 2 ? "aprobado" : st === 3 || st === 4 ? "rechazado" : st === 1 && o.pending_info?.media ? "pendiente" : "";
  if (!estado) return;
  const { error } = await db.rpc("aplicar_pago_web", {
    p_ref: ref,
    p_pago_id: String(o.flowOrder),
    p_estado: estado,
    p_monto: o.currency === "CLP" ? Math.round(Number(o.amount) || 0) : 0,
    p_devuelto: 0,   // Flow no informa aquí las devoluciones
    p_medio: texto(o.paymentData?.media, 60),
  });
  if (error) throw error;
}

async function avisoFlow(db: Db, req: Request) {
  const token = String(new URLSearchParams(await req.text()).get("token") ?? "");
  if (!/^[\w-]{10,100}$/.test(token)) return 400;
  const { data, error } = await db.from("pagos_web").select("modo").eq("preferencia", token).eq("pasarela", "flow").maybeSingle();
  if (error) throw error;
  await revisarFlow(db, token, data?.modo ?? (modo() === "prueba" ? "prueba" : "real"));
  return 200;
}

// Si un aviso se pierde y el cliente cerró la página, este repaso (se hace
// cuando alguien abre su boleta) encuentra el pago igual.
async function repasar(db: Db) {
  const hace = (min: number) => new Date(Date.now() - min * 60e3).toISOString();
  const { data } = await db.from("pagos_web").select("ref, pasarela, modo, preferencia").in("estado", ["creado", "pendiente"])
    .gte("creado", hace(3 * 24 * 60)).lt("creado", hace(4)).lt("consultado", hace(20)).order("consultado").limit(4);
  for (const f of data ?? []) {
    if (!f.preferencia) continue;
    await db.from("pagos_web").update({ consultado: new Date().toISOString() }).eq("ref", f.ref);
    try { await revisar(db, f); } catch (e) { console.error("Repaso de pagos:", e); }
  }
}
const revisar = (db: Db, f: { pasarela: string; preferencia: string; modo: string }) =>
  f.pasarela === "flow" ? revisarFlow(db, f.preferencia, f.modo) : revisarMP(db, f.preferencia);

// ---------------------------------------------------------------------
// Mercado Pago: Checkout Pro con la API de Orders. Cada pedido es una «order»;
// su número queda en pagos_web.preferencia.
// ---------------------------------------------------------------------
async function mp(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown, clave = "") {
  const r = await fetch(MP + ruta, {
    method: metodo, signal: AbortSignal.timeout(9000),
    headers: { Authorization: `Bearer ${secreto("MP_ACCESS_TOKEN")}`, ...(cuerpo ? { "Content-Type": "application/json", "X-Idempotency-Key": clave } : {}) },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
  });
  return { ok: r.ok, status: r.status, datos: await r.json().catch(() => null) };
}

async function crearMP(ref: string, items: Item[], linea: (it: Item) => string, total: number, cupon: string, descuento: number, envio: number, comuna: string, correo: string, fecha: string, origen: string, m: string): Promise<Cobro> {
  const volver = `${origen}/pago/?ref=${ref}`;
  // Los montos van como texto y sin decimales. La suma debe dar el total exacto.
  const lineas = descuento
    ? [{ title: `Pedido GusCake (con cupón ${cupon})`, quantity: 1, unit_price: String(total) }]
    : [
      ...items.map((it) => ({ title: linea(it).slice(0, 150), quantity: it.cantidad, unit_price: String(it.precio) })),
      ...(envio ? [{ title: `Despacho a ${comuna}`, quantity: 1, unit_price: String(envio) }] : []),
    ];
  try {
    const r = await mp("POST", "/v1/orders", {
      type: "online",
      processing_mode: "manual",
      capture_mode: "automatic_async",
      external_reference: ref,
      description: `Pedido GusCake para el ${fecha.split("-").reverse().join("-")}`,
      total_amount: String(total),
      expiration_time: `PT${MINUTOS_PARA_PAGAR}M`,
      payer: { email: correo },
      items: lineas,
      config: {
        online: { success_url: volver, pending_url: volver, failure_url: volver, auto_return: "all" },
        payment_method: { not_allowed_types: ["ticket"] },   // sin pago en efectivo: puede tardar días
      },
    }, ref);
    if (m === "real" && /^ORDTST/i.test(String(r.datos?.id ?? ""))) {
      console.error("PAGO_MODO dice «real», pero MP_ACCESS_TOKEN es el de prueba.");
      return { id: "", url: "" };
    }
    if (r.ok && r.datos?.id && r.datos?.checkout_url) return { id: String(r.datos.id), url: String(r.datos.checkout_url) };
    const motivo = JSON.stringify(r.datos?.errors ?? r.datos?.message ?? r.datos ?? "").slice(0, 500);
    console.error("Mercado Pago rechazó la orden", r.status, motivo);
    return { id: "", url: "", correoMalo: r.status < 500 && /payer\.email|invalid[_ ]email/i.test(motivo) };
  } catch (e) {
    console.error("Mercado Pago no respondió", e);
    return { id: "", url: "" };
  }
}

// ---------------------------------------------------------------------
// Pagos: siempre se leen de la pasarela, nunca del navegador ni del aviso.
// ---------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Consulta una orden a Mercado Pago y anota el resultado.
async function revisarMP(db: Db, id: string) {
  const r = await mp("GET", `/v1/orders/${encodeURIComponent(id)}`);
  if (r.status === 404 || r.status === 400) return;
  if (!r.ok) throw new Error(`Mercado Pago respondió ${r.status}`);
  const o = r.datos, ref = String(o?.external_reference ?? "");
  if (!o?.id || !UUID.test(ref)) return;   // cobro hecho por otra vía (link de pago, etc.)
  const { data: fila, error: errFila } = await db.from("pagos_web").select("modo, pasarela, preferencia").eq("ref", ref).maybeSingle();
  if (errFila) throw errFila;
  // Solo vale la orden que creó esta función para ese pedido.
  if (!fila || fila.pasarela !== "mercadopago" || fila.preferencia !== o.id) return;
  if (fila.modo === "real" && /^ORDTST/i.test(o.id)) return;   // un pago de prueba nunca paga un pedido real
  // deno-lint-ignore no-explicit-any
  const tx: any = o.transactions ?? {};
  const enDisputa = (tx.chargebacks ?? []).some((c: { status?: string }) => c.status === "in_process");
  const estado = ({
    processed: "aprobado",
    processing: "pendiente", action_required: "pendiente",
    failed: "rechazado", canceled: "rechazado", cancelled: "rechazado", expired: "rechazado",
    refunded: "devuelto", charged_back: enDisputa ? "disputa" : "contracargo",
  } as Record<string, string>)[o.status];
  if (!estado) return;
  const total = Math.round(Number(o.total_amount) || 0);
  const devuelto = (tx.refunds ?? []).filter((d: { status?: string }) => d.status === "processed")
    .reduce((s: number, d: { amount?: unknown }) => s + Math.round(Number(d.amount) || 0), 0);
  const pagos = tx.payments ?? [];
  // deno-lint-ignore no-explicit-any
  const p: any = pagos.find((x: { status?: string }) => x.status === "processed") ?? pagos[pagos.length - 1] ?? {};
  const operacion = p.reference?.id ?? p.payment_method?.reference ?? "";
  const { error } = await db.rpc("aplicar_pago_web", {
    p_ref: ref,
    p_pago_id: String(o.id),
    p_estado: estado,
    // El precio de la orden, no lo que pagó el cliente: con cuotas puede incluir intereses.
    p_monto: !o.currency || o.currency === "CLP" ? total : 0,
    p_devuelto: estado === "devuelto" ? devuelto || total : devuelto,
    p_medio: texto([p.payment_method?.type, p.payment_method?.id, operacion && `pago ${operacion}`].filter(Boolean).join(" "), 60),
  });
  if (error) throw error;
}

async function estado(db: Db, d: Record<string, unknown>) {
  const ref = String(d.ref ?? "").toLowerCase();
  if (!UUID.test(ref)) throw new Aviso("No encontramos ese pago.");
  const leer = async () => {
    const { data, error } = await db.from("pagos_web").select("ref, pasarela, modo, estado, total, datos, preferencia, url, vence, pedido_id").eq("ref", ref).maybeSingle();
    if (error) throw error;
    if (!data) throw new Aviso("No encontramos ese pago.");
    return data;
  };
  let f = await leer();
  // Si el aviso automático todavía no llega, se pregunta a la pasarela
  // (como máximo una vez cada 3 segundos por pago).
  if (["creado", "pendiente", "rechazado"].includes(f.estado)) {
    const { data: turno } = await db.from("pagos_web").update({ consultado: new Date().toISOString() })
      .eq("ref", ref).lt("consultado", new Date(Date.now() - 3000).toISOString()).select("ref");
    if (turno?.length) {
      try {
        if (f.preferencia) await revisar(db, f);
      } catch (e) { console.error("Consulta de pago:", e); }
      f = await leer();
    }
  }
  // Una orden rechazada no se reutiliza: se paga de nuevo desde la boleta.
  const porPagar = f.estado === "creado" && new Date(f.vence).getTime() > Date.now();
  // Nada de nombre, teléfono ni dirección: el enlace podría compartirse.
  return {
    estado: f.estado, pasarela: NOMBRE[f.pasarela], prueba: f.modo !== "real", total: f.total, pedido: f.pedido_id,
    fecha: f.datos.fecha, entrega: f.datos.entrega, costo_despacho: f.datos.costo_despacho, descuento: f.datos.descuento,
    items: f.datos.items.map((it: Item) => ({ nombre: it.nombre, opcion: it.opcion, cantidad: it.cantidad, precio: it.precio })),
    url: porPagar ? f.url : "",
  };
}

// Firma del aviso: HMAC-SHA256 de «id:…;request-id:…;ts:…;» con la clave secreta.
async function firmaValida(req: Request, idPago: string) {
  const clave = secreto("MP_WEBHOOK_SECRET");
  const partes = Object.fromEntries((req.headers.get("x-signature") ?? "").split(",").map((x) => x.split("=", 2).map((y) => y.trim())));
  if (!clave || !partes.ts || !partes.v1) return false;
  const rid = req.headers.get("x-request-id") ?? "";
  // El número de la orden trae letras: se acepta firmado en minúsculas o tal como llega.
  for (const id of new Set([idPago.toLowerCase(), idPago])) {
    const texto = (id ? `id:${id};` : "") + (rid ? `request-id:${rid};` : "") + `ts:${partes.ts};`;
    if (iguales(await hmac(clave, texto), partes.v1.toLowerCase())) return true;
  }
  return false;
}

async function aviso(db: Db, req: Request, url: URL) {
  const id = url.searchParams.get("data.id") ?? "";
  if (!(await firmaValida(req, id))) return 401;
  const tipo = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "";
  if (!/^order/i.test(tipo) || !/^ORD[A-Z0-9]{8,60}$/i.test(id)) return 200;
  await revisarMP(db, id.toUpperCase());   // si falla, responde 500 y Mercado Pago reintenta
  return 200;
}

// ---------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const responder = (cuerpo: unknown, estado = 200) =>
    new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const url = new URL(req.url);
  if (url.searchParams.get("flow") === "volver") {
    const ref = url.searchParams.get("ref") ?? "";
    const destino = `https://${url.searchParams.has("w") ? "www." : ""}guscake.cl/pago/${UUID.test(ref) ? "?ref=" + ref : ""}`;
    return new Response(null, { status: 303, headers: { Location: destino, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);
  try {
    if (!claveSecreta()) throw new Error("Falta la clave secreta de Supabase (SUPABASE_SERVICE_ROLE_KEY).");
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", claveSecreta(), { auth: { persistSession: false, autoRefreshToken: false } });
    if (url.searchParams.get("flow") === "aviso") {
      const codigo = await avisoFlow(db, req);
      return responder({ ok: codigo === 200 }, codigo);
    }
    if (req.headers.has("x-signature") || url.searchParams.has("data.id") || url.searchParams.has("topic")) {
      const codigo = await aviso(db, req, url);
      return responder({ ok: codigo === 200 }, codigo);
    }
    let d: Record<string, unknown> | null = null;
    try { d = await req.json(); } catch { /* cuerpo inválido */ }
    if (!d || typeof d !== "object") return responder({ error: "Solicitud inválida." }, 400);

    if (d.accion === "config") {
      // En segundo plano: no demora la boleta.
      const repaso = repasar(db).catch((e) => console.error("Repaso de pagos:", e));
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(repaso);
      if (!habilitado(d.codigo)) return responder({ activo: false });
      const c = await leerContenido(db);
      if (!encendidoEnPanel(c)) return responder({ activo: false });
      return responder({ activo: true, prueba: modo() !== "real", pasarela: NOMBRE[pasarela()], correo: true, desde: primeraFecha(c.bloqueos), horas: HORAS_ANTICIPACION });
    }
    if (d.accion === "crear") {
      const o = req.headers.get("Origin") ?? "";
      return responder(await crear(db, d, /^https:/.test(o) && ORIGENES.test(o) ? o : "https://guscake.cl"));
    }
    if (d.accion === "estado") return responder(await estado(db, d));
    return responder({ error: "Acción desconocida." }, 400);
  } catch (e) {
    if (e instanceof Aviso) return responder({ error: e.message, campo: e.campo }, 422);
    console.error(e);
    return responder({ error: "No pudimos procesar el pago en línea. Intenta de nuevo o escríbenos por WhatsApp." }, 500);
  }
});
