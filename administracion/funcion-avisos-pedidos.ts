// =====================================================================
// ADMINISTRACIÓN GUSCAKE · Edge Function «avisos-pedidos»
//
// Se instala en Supabase → Edge Functions → Deploy a new function →
// Via Editor → nombre: avisos-pedidos → pega TODO este archivo → Deploy.
// Desactiva «Verify JWT» (la función hace su propia verificación).
//
// Secretos que necesita (Edge Functions → Secrets):
//   GMAIL_USER          → el Gmail desde el que salen los avisos
//   GMAIL_APP_PASSWORD  → su contraseña de aplicación (16 letras)
// Las notificaciones al celular no necesitan nada: sus claves se crean
// solas la primera vez y quedan guardadas en la base de datos.
//
// Acciones:
//   revisar → la llama el reloj automático (pg_cron) cada 10 minutos.
//             Avisa de los pedidos nuevos hechos en la página web y de las
//             entregas que se acercan (1 día, 2 horas…).
//   Los correos van a las direcciones elegidas en Ajustes; si no hay
//   ninguna, al correo de cada persona del equipo que los tenga activados.
//   clave   → entrega la clave pública para activar notificaciones.
//   probar  → manda un aviso de prueba a quien lo pide.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

const PANEL = "https://www.guscake.cl/administracion/";
const ZONA = "America/Santiago";

function claveSecreta(): string {
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legado) return legado;
  try {
    const nuevas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return nuevas.default ?? Object.values(nuevas)[0] ?? "";
  } catch { return ""; }
}

// ---------------------------------------------------------------------
// Web Push (RFC 8291 + VAPID RFC 8292) con WebCrypto, sin librerías.
// ---------------------------------------------------------------------
const te = new TextEncoder();
const unir = (...partes: Uint8Array[]) => {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
};
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const desdeB64u = (s: string) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, largo: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, largo * 8));
}

type Vapid = { publico: string; privado: JsonWebKey };

async function crearVapid(): Promise<Vapid> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const publico = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  return { publico: b64u(publico), privado: await crypto.subtle.exportKey("jwk", par.privateKey) as JsonWebKey };
}

// Cifra el mensaje para un navegador (aes128gcm, un solo registro).
export async function cifrar(mensaje: Uint8Array, p256dh: string, auth: string) {
  const uaPublica = desdeB64u(p256dh);
  const secretoAuth = desdeB64u(auth);
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const uaClave = await crypto.subtle.importKey("raw", uaPublica, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaClave }, par.privateKey, 256));
  const ikm = await hkdf(secretoAuth, ecdh, unir(te.encode("WebPush: info\0"), uaPublica, asPublica), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const clave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, clave, unir(mensaje, new Uint8Array([2]))));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return unir(sal, rs, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

// Firma VAPID: identifica a GusCake ante el servicio de notificaciones.
export async function encabezadoVapid(endpoint: string, vapid: Vapid) {
  const cab = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const datos = b64u(te.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: "https://www.guscake.cl",
  })));
  const k = await crypto.subtle.importKey("jwk", vapid.privado, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(cab + "." + datos)));
  return `vapid t=${cab}.${datos}.${b64u(firma)}, k=${vapid.publico}`;
}

type Suscripcion = { id: number; endpoint: string; p256dh: string; auth: string };

// Devuelve "ok", "vencida" (hay que borrarla) o un texto de error.
async function enviarPush(s: Suscripcion, vapid: Vapid, contenido: Record<string, string>) {
  try {
    const cuerpo = await cifrar(te.encode(JSON.stringify(contenido)), s.p256dh, s.auth);
    const r = await fetch(s.endpoint, {
      method: "POST",
      headers: {
        Authorization: await encabezadoVapid(s.endpoint, vapid),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "21600",
        Urgency: "high",
      },
      body: cuerpo,
    });
    if (r.status === 404 || r.status === 410) return "vencida";
    if (!r.ok) return `error ${r.status}: ${(await r.text()).slice(0, 160)}`;
    return "ok";
  } catch (e) {
    return "error: " + String((e as Error)?.message ?? e);
  }
}

// ---------------------------------------------------------------------
// Correo (Gmail con contraseña de aplicación)
// ---------------------------------------------------------------------
function transporteCorreo() {
  const user = Deno.env.get("GMAIL_USER");
  const pass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!user || !pass) return null;
  return {
    de: user,
    t: nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s+/g, "") } }),
  };
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const plata = (n: number) => "$" + new Intl.NumberFormat("es-CL").format(Math.round(n || 0));

function faltaTexto(entrega: Date) {
  const min = Math.max(1, Math.round((entrega.getTime() - Date.now()) / 60000));
  if (min >= 2160) return `en ${Math.round(min / 1440)} días`;
  if (min >= 1200) return "mañana";
  if (min >= 90) return `en ${Math.round(min / 60)} horas`;
  if (min >= 55) return "en 1 hora";
  return `en ${min} minutos`;
}

type Pedido = {
  id: number; cliente: string; telefono: string; producto: string; detalle: string;
  fecha_entrega: string; hora_entrega: string | null; entrega: string; direccion: string;
  total: number; abono: number; pago: string; estado: string; lat: number | null; lng: number | null;
};

function describir(p: Pedido, entrega: Date) {
  const cuando = entrega.toLocaleString("es-CL", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const porCobrar = p.pago === "pagado" ? 0 : Math.max(0, (p.total || 0) - (p.abono || 0));
  const modo = p.entrega === "delivery" ? `Despacho a ${p.direccion || "(sin dirección)"}` : "Retiro en tienda";
  const pago = p.pago === "pagado" ? "Pagado" : porCobrar ? `Por cobrar ${plata(porCobrar)}` : "Pago pendiente";
  const falta = faltaTexto(entrega);
  const titulo = `Entrega ${falta}: ${p.producto}`;
  const cuerpo = `${p.cliente} · ${p.hora_entrega ? p.hora_entrega.slice(0, 5) + " · " : ""}${modo} · ${pago}`;
  const mapa = p.lat != null ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}` : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#2B1D12">
    <div style="background:#1F1108;color:#F7EABD;padding:16px 20px;border-radius:14px 14px 0 0;font-size:18px"><b>GusCake</b> · Aviso de entrega</div>
    <div style="border:1px solid #E6D9BF;border-top:0;padding:20px;border-radius:0 0 14px 14px;background:#FBF6EC">
      <p style="font-size:20px;margin:0 0 6px"><b>${esc(p.producto)}</b></p>
      <p style="margin:0 0 16px;color:#B8862F;font-weight:bold">Se entrega ${esc(falta)} (${esc(cuando)})</p>
      <table style="width:100%;border-collapse:collapse;font-size:15px">
        <tr><td style="padding:6px 0;color:#7A6650">Cliente</td><td style="text-align:right"><b>${esc(p.cliente)}</b></td></tr>
        ${p.telefono ? `<tr><td style="padding:6px 0;color:#7A6650">Teléfono</td><td style="text-align:right"><a href="tel:${esc(p.telefono)}">${esc(p.telefono)}</a></td></tr>` : ""}
        <tr><td style="padding:6px 0;color:#7A6650">Modalidad</td><td style="text-align:right">${esc(modo)}</td></tr>
        <tr><td style="padding:6px 0;color:#7A6650">Pago</td><td style="text-align:right;color:${p.pago === "pagado" ? "#2F7D4F" : "#B3263A"}"><b>${esc(pago)}</b></td></tr>
        ${p.detalle ? `<tr><td style="padding:6px 0;color:#7A6650">Detalle</td><td style="text-align:right">${esc(p.detalle)}</td></tr>` : ""}
      </table>
      <p style="margin:20px 0 0">
        <a href="${PANEL}#/pedidos" style="background:#1F1108;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;display:inline-block">Abrir en Administración</a>
        ${mapa ? `<a href="${mapa}" style="color:#B8862F;margin-left:12px">Ver en el mapa</a>` : ""}
      </p>
    </div></div>`;
  return { titulo, cuerpo, html };
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", claveSecreta(), { auth: { persistSession: false, autoRefreshToken: false } });
  let datos: Record<string, unknown> = {};
  try { datos = await req.json(); } catch { /* sin cuerpo */ }

  if (!claveSecreta()) return responder({ error: "La función no recibió la clave secreta de Supabase (SUPABASE_SERVICE_ROLE_KEY)." }, 500);
  const { data: priv, error: errPriv } = await db.from("ajustes_privados").select("cron_secreto, vapid").eq("id", 1).maybeSingle();
  if (errPriv) return responder({ error: "La función no pudo leer la base de datos: " + errPriv.message }, 500);
  if (!priv) return responder({ error: "Falta ejecutar supabase.sql (tabla ajustes_privados)." }, 500);
  let vapid = priv.vapid as Vapid | null;
  if (!vapid?.publico) {
    vapid = await crearVapid();
    await db.from("ajustes_privados").update({ vapid }).eq("id", 1);
  }

  // ----- Reloj automático -----
  if (datos.accion === "revisar") {
    if (!priv.cron_secreto || req.headers.get("x-cron") !== priv.cron_secreto) return responder({ error: "No autorizado." }, 401);
    return responder(await revisar(db, vapid));
  }

  // ----- Acciones desde el panel: requieren sesión de un usuario activo -----
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quien } = token ? await db.auth.getUser(token) : { data: null };
  if (!quien?.user) return responder({ error: "Tu sesión expiró. Vuelve a ingresar." }, 401);
  const { data: perfil, error: errPerfil } = await db.from("perfiles").select("email, nombre, activo").eq("id", quien.user.id).maybeSingle();
  if (errPerfil) return responder({ error: "La función no pudo leer los perfiles: " + errPerfil.message }, 500);
  if (!perfil?.activo) return responder({ error: "Tu usuario no tiene acceso." }, 403);

  if (datos.accion === "clave") return responder({ clave: vapid.publico });

  if (datos.accion === "probar") {
    const resultado: Record<string, unknown> = { correo: "sin configurar", push: 0, pushErrores: [] as string[] };
    const correo = transporteCorreo();
    const { correos: elegidos } = await destinatarios(db);
    const { data: ajCorreos } = await db.from("ajustes").select("avisos_correos").eq("id", 1).maybeSingle();
    const para = (ajCorreos?.avisos_correos ?? []).length ? elegidos : [perfil.email];
    resultado.para = para;
    if (correo) {
      try {
        await correo.t.sendMail({
          from: `GusCake <${correo.de}>`, to: para.join(", "),
          subject: "✅ Prueba de avisos de GusCake",
          text: "Si lees esto, los avisos de entregas por correo funcionan.",
          html: `<div style="font-family:Arial,sans-serif;font-size:16px">✅ Si lees esto, los avisos de entregas por correo funcionan.<br><br><a href="${PANEL}">Abrir Administración</a></div>`,
        });
        resultado.correo = "ok";
      } catch (e) { resultado.correo = "error: " + String((e as Error)?.message ?? e); }
    }
    const { data: subs } = await db.from("suscripciones_push").select("id, endpoint, p256dh, auth").eq("usuario", quien.user.id);
    for (const s of (subs ?? []) as Suscripcion[]) {
      const r = await enviarPush(s, vapid, { title: "✅ Prueba de GusCake", body: "Las notificaciones de entregas funcionan en este dispositivo.", url: "/administracion/#/perfil", tag: "prueba" });
      if (r === "ok") (resultado.push as number)++;
      else if (r === "vencida") await db.from("suscripciones_push").delete().eq("id", s.id);
      else (resultado.pushErrores as string[]).push(r);
    }
    return responder(resultado);
  }

  return responder({ error: "Acción desconocida." }, 400);
});

// A quién se envían los avisos: correos elegidos en Ajustes (o el equipo)
// y todos los dispositivos con notificaciones activadas del equipo activo.
// deno-lint-ignore no-explicit-any
async function destinatarios(db: any) {
  const { data: aj } = await db.from("ajustes").select("avisos_correos").eq("id", 1).maybeSingle();
  const { data: equipo } = await db.from("perfiles").select("id, email, aviso_correo").eq("activo", true);
  const ids = (equipo ?? []).map((p: { id: string }) => p.id);
  const { data: subs } = ids.length ? await db.from("suscripciones_push").select("id, endpoint, p256dh, auth").in("usuario", ids) : { data: [] };
  const elegidos = ((aj?.avisos_correos ?? []) as string[]).map((c) => String(c).trim()).filter((c) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
  const correos = elegidos.length
    ? elegidos
    : (equipo ?? []).filter((p: { aviso_correo: boolean; email: string }) => p.aviso_correo !== false && p.email).map((p: { email: string }) => p.email);
  return { correos: [...new Set(correos)] as string[], subs: (subs ?? []) as Suscripcion[] };
}

// Pedidos nuevos hechos en la página web: un aviso apenas el reloj los ve.
// deno-lint-ignore no-explicit-any
async function avisarPedidosWeb(db: any, vapid: Vapid, correo: ReturnType<typeof transporteCorreo>, correos: string[], subs: Suscripcion[], resumen: { correos: number; push: number; web: number; errores: string[] }, vencidas: Set<number>) {
  const { data: nuevos } = await db.from("pedidos").select("*").eq("origen", "web").eq("web_notificado", false).limit(20);
  if (!nuevos?.length) return;
  await db.from("pedidos").update({ web_notificado: true }).in("id", nuevos.map((p: Pedido) => p.id));
  for (const p of nuevos as Pedido[]) {
    resumen.web++;
    const fecha = new Date(p.fecha_entrega + "T12:00:00").toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
    const modo = p.entrega === "delivery" ? `Despacho a ${p.direccion}` : "Retiro en tienda";
    const titulo = `Nuevo pedido web: ${p.producto}`;
    const cuerpo = `${p.cliente} · para el ${fecha} · ${modo}${p.total ? " · " + plata(p.total) : ""}`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#2B1D12">
      <div style="background:#1F1108;color:#F7EABD;padding:16px 20px;border-radius:14px 14px 0 0;font-size:18px"><b>GusCake</b> · Nuevo pedido desde la página web</div>
      <div style="border:1px solid #E6D9BF;border-top:0;padding:20px;border-radius:0 0 14px 14px;background:#FBF6EC">
        <p style="font-size:20px;margin:0 0 6px"><b>${esc(p.producto)}</b></p>
        <p style="margin:0 0 14px;color:#B8862F;font-weight:bold">Para el ${esc(fecha)}</p>
        <p style="margin:0 0 6px"><b>Cliente:</b> ${esc(p.cliente)}${p.telefono ? " · " + esc(p.telefono) : ""}</p>
        <p style="margin:0 0 6px"><b>Modalidad:</b> ${esc(modo)}</p>
        ${p.total ? `<p style="margin:0 0 6px"><b>Total estimado:</b> ${plata(p.total)}</p>` : ""}
        ${p.detalle ? `<p style="margin:10px 0 0;white-space:pre-line">${esc(p.detalle)}</p>` : ""}
        <p style="margin:18px 0 0"><a href="${PANEL}#/inicio" style="background:#1F1108;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;display:inline-block">Revisar en Administración</a></p>
      </div></div>`;
    if (correo) {
      for (const para of correos) {
        try { await correo.t.sendMail({ from: `GusCake <${correo.de}>`, to: para, subject: "🛒 " + titulo, text: titulo + "\n" + cuerpo + "\n\n" + PANEL, html }); resumen.correos++; }
        catch (e) { resumen.errores.push("correo: " + String((e as Error)?.message ?? e)); }
      }
    }
    for (const s of subs) {
      if (vencidas.has(s.id)) continue;
      const r = await enviarPush(s, vapid, { title: "🛒 " + titulo, body: cuerpo, url: "/administracion/#/inicio", tag: "web-" + p.id });
      if (r === "ok") resumen.push++;
      else if (r === "vencida") vencidas.add(s.id);
      else resumen.errores.push("push: " + r);
    }
  }
}

// Busca las entregas que se acercan y avisa a todo el equipo activo.
// deno-lint-ignore no-explicit-any
async function revisar(db: any, vapid: Vapid) {
  const { correos, subs } = await destinatarios(db);
  const correo = correos.length ? transporteCorreo() : null;
  const resumen = { avisos: 0, web: 0, correos: 0, push: 0, errores: [] as string[] };
  const vencidas = new Set<number>();
  await avisarPedidosWeb(db, vapid, correo, correos, subs, resumen, vencidas);

  const { data: filas, error } = await db.rpc("avisos_por_enviar");
  if (error) return { ...resumen, error: error.message };
  if (!filas?.length) {
    if (vencidas.size) await db.from("suscripciones_push").delete().in("id", [...vencidas]);
    return resumen;
  }

  // Si un pedido tiene varios avisos pendientes a la vez (ej.: se creó con poca
  // anticipación), se manda uno solo y se marcan todos como enviados.
  const porPedido = new Map<number, Date>();
  for (const f of filas) porPedido.set(f.pedido_id, new Date(f.entrega));
  const { error: errMarca } = await db.from("avisos_enviados")
    .upsert(filas.map((f: { pedido_id: number; minutos: number }) => ({ pedido_id: f.pedido_id, minutos: f.minutos })), { onConflict: "pedido_id,minutos", ignoreDuplicates: true });
  if (errMarca) return { ...resumen, error: errMarca.message };

  const { data: pedidos } = await db.from("pedidos").select("*").in("id", [...porPedido.keys()]);
  for (const p of (pedidos ?? []) as Pedido[]) {
    const d = describir(p, porPedido.get(p.id)!);
    resumen.avisos++;
    if (correo) {
      for (const para of correos) {
        try { await correo.t.sendMail({ from: `GusCake <${correo.de}>`, to: para, subject: "⏰ " + d.titulo, text: d.titulo + "\n" + d.cuerpo + "\n\n" + PANEL, html: d.html }); resumen.correos++; }
        catch (e) { resumen.errores.push("correo: " + String((e as Error)?.message ?? e)); }
      }
    }
    for (const s of subs) {
      if (vencidas.has(s.id)) continue;
      const r = await enviarPush(s, vapid, { title: "⏰ " + d.titulo, body: d.cuerpo, url: "/administracion/#/pedidos", tag: "pedido-" + p.id });
      if (r === "ok") resumen.push++;
      else if (r === "vencida") vencidas.add(s.id);
      else resumen.errores.push("push: " + r);
    }
  }
  if (vencidas.size) await db.from("suscripciones_push").delete().in("id", [...vencidas]);
  return resumen;
}
