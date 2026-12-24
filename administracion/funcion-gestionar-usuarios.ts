// =====================================================================
// ADMINISTRACIÓN GUSCAKE · Edge Function «gestionar-usuarios»
//
// Se instala en Supabase → Edge Functions → Deploy a new function →
// Via Editor → nombre: gestionar-usuarios → pega TODO este archivo → Deploy.
//
// Corre en los servidores de Supabase con la clave secreta (que nunca llega
// al navegador). Antes de hacer nada comprueba que quien la llama tiene la
// sesión iniciada y es ADMINISTRADOR ACTIVO.
//
// Acciones:
//   invitar  → envía un correo de invitación; la persona crea su contraseña.
//   crear    → crea la cuenta con una contraseña temporal (sin correo).
//   eliminar → borra la cuenta.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

function claveSecreta(): string {
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legado) return legado;
  try {
    const nuevas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return nuevas.default ?? Object.values(nuevas)[0] ?? "";
  } catch { return ""; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const admin = createClient(url, claveSecreta(), { auth: { persistSession: false, autoRefreshToken: false } });

  // 1) ¿Quién llama? Debe tener sesión y ser administrador activo.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return responder({ error: "Debes iniciar sesión." }, 401);
  const { data: quien, error: errQuien } = await admin.auth.getUser(token);
  if (errQuien || !quien?.user) return responder({ error: "Tu sesión expiró. Vuelve a ingresar." }, 401);
  const { data: perfil, error: errPerfil } = await admin.from("perfiles").select("rol, activo").eq("id", quien.user.id).maybeSingle();
  if (errPerfil) return responder({ error: "La función no pudo leer los perfiles: " + errPerfil.message }, 500);
  if (!perfil || perfil.rol !== "admin" || !perfil.activo) {
    return responder({ error: "Solo un administrador puede gestionar usuarios." }, 403);
  }

  // 2) ¿Qué pide?
  let datos: Record<string, string> = {};
  try { datos = await req.json(); } catch { return responder({ error: "Solicitud inválida." }, 400); }
  const accion = datos.accion;
  const email = String(datos.email ?? "").trim().toLowerCase();
  const nombre = String(datos.nombre ?? "").trim().slice(0, 80);
  const rol = datos.rol === "admin" ? "admin" : "pastelero";

  // Activa el perfil recién creado con el rol elegido (el perfil lo crea un trigger).
  async function activarPerfil(id: string) {
    const cambios: Record<string, unknown> = { rol, activo: true };
    if (nombre) cambios.nombre = nombre;
    const { error } = await admin.from("perfiles").update(cambios).eq("id", id);
    if (error) throw error;
  }

  try {
    if (accion === "invitar" || accion === "crear") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder({ error: "Correo no válido." }, 400);

      if (accion === "invitar") {
        // Solo se aceptan direcciones de retorno de la propia página.
        const redirectTo = /^https:\/\/(www\.)?guscake\.cl\/administracion\/?$|^http:\/\/localhost(:\d+)?\//.test(String(datos.redirectTo ?? ""))
          ? String(datos.redirectTo) : undefined;
        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { nombre } });
        if (error) {
          if (/already|registered|exists/i.test(error.message)) return responder({ error: "Ese correo ya tiene una cuenta." }, 409);
          if (/rate limit|sending|smtp|email/i.test(error.message)) {
            return responder({ error: "Supabase no pudo enviar el correo (límite de envíos o correo sin configurar). Configura el envío de correos (guía, paso 9) o usa «Crear la cuenta yo»." }, 502);
          }
          throw error;
        }
        await activarPerfil(data.user.id);
        return responder({ ok: true, id: data.user.id });
      }

      const clave = String(datos.clave ?? "");
      if (clave.length < 8) return responder({ error: "La contraseña temporal debe tener al menos 8 caracteres." }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email, password: clave, email_confirm: true, user_metadata: { nombre },
      });
      if (error) {
        if (/already|registered|exists/i.test(error.message)) return responder({ error: "Ese correo ya tiene una cuenta." }, 409);
        if (/password/i.test(error.message)) return responder({ error: "La contraseña es muy débil. Usa una más larga o con números." }, 400);
        throw error;
      }
      await activarPerfil(data.user.id);
      return responder({ ok: true, id: data.user.id });
    }

    if (accion === "eliminar") {
      const id = String(datos.id ?? "");
      if (!id) return responder({ error: "Falta el usuario." }, 400);
      if (id === quien.user.id) return responder({ error: "No puedes eliminar tu propia cuenta." }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw error;
      return responder({ ok: true });
    }

    return responder({ error: "Acción desconocida." }, 400);
  } catch (e) {
    console.error(e);
    return responder({ error: "No se pudo completar: " + ((e as Error)?.message ?? "error desconocido") }, 500);
  }
});
