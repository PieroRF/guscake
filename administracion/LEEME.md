# Administración GusCake: sección privada

Es la zona de gestión interna de la pastelería. Tiene:

- **Inicio:** las entregas de hoy y de mañana, lo que queda por cobrar y el resultado del mes.
- **Pedidos:** calendario de entregas, pedidos pendientes, cambios de estado y aviso al cliente por WhatsApp.
- **Cobro:** insumos con su precio de compra y recetas. Calcula el precio sugerido de cada producto.
- **Gastos:** gastos por mes y por categoría.
- **Mi perfil:** nombre, teléfono y cambio de contraseña.
- **Usuarios** (solo el administrador): quién entra a Administración y con qué rol.
- **Ajustes:** valor hora, gastos fijos, ganancia y redondeo. Solo el administrador puede cambiarlos.

**Cómo se entra:** en la página principal, pulsa el **candado tenue** arriba a la derecha, junto al carrito. También puedes tocar **5 veces seguidas** el texto «© 2026 Gus Cake — Pastelería de autor» del pie de página. También puedes ir directo a `https://guscake.cl/administracion/` y guardarlo en favoritos o en la pantalla de inicio del celular.

La sección no aparece en Google:
- tiene etiquetas `noindex`;
- el servidor envía la cabecera `X-Robots-Tag`;
- no está enlazada en ningún lugar visible ni aparece en el sitemap.

Sin usuario y contraseña no se ve ningún dato. La base de datos misma bloquea el acceso.

---

## Paso a paso (lo que tienes que hacer tú)

### 1. Crear el proyecto en Supabase
1. Entra a **https://supabase.com** y crea una cuenta. Puedes usar «Continue with GitHub» o tu correo.
2. Pulsa **New project** y completa:
   - **Name:** `guscake`
   - **Database password:** pulsa *Generate* y **guárdala** en un lugar seguro. No la vas a usar en la página.
   - **Region:** **South America (São Paulo)**, la más cercana a Chile.
   - **Plan:** Free.
3. Espera 1 o 2 minutos a que el proyecto quede listo.

### 2. Crear las tablas
1. En el menú izquierdo, abre **SQL Editor** y pulsa **New query**.
2. Abre el archivo `administracion/supabase.sql`, copia **todo** su contenido y pégalo.
3. Pulsa **Run**. Debe aparecer «Success. No rows returned».

### 3. Cerrar el registro público (importante)
1. Ve a **Authentication → Sign In / Providers**.
2. Desactiva **Allow new users to sign up** y guarda.
   Así nadie puede crearse una cuenta por su cuenta: solo tú agregas usuarios.
3. Ve a **Authentication → URL Configuration**:
   - **Site URL:** `https://guscake.cl/administracion/`
   - **Redirect URLs:** agrega `https://guscake.cl/administracion/`

   Esto hace que los correos de invitación y de recuperar contraseña lleven a Administración.

### 4. Crear tu usuario (administrador)
1. Ve a **Authentication → Users → Add user → Create new user**.
2. Escribe tu correo y una contraseña de al menos 8 caracteres, marca **Auto Confirm User** y pulsa **Create user**.
3. Vuelve a **SQL Editor → New query**. Pega esta línea con **tu correo** y pulsa **Run**:

   ```sql
   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
   ```

   Debe decir «Success. 1 row affected».

### 5. Conectar la página con Supabase
1. En Supabase, abre **Project Settings → API Keys** (o el botón **Connect**). Ahí copia:
   - la **Project URL**, que se ve como `https://abcdefghijk.supabase.co`;
   - la **Publishable key**, que empieza con `sb_publishable_…`. Si tu proyecto solo muestra claves antiguas, usa la **anon public**.
2. Abre `administracion/config.js` y reemplaza los dos textos `PEGA_AQUI…` por esos valores.
   También puedes enviármelos y lo hago yo.

> ⚠️ **Nunca** pegues la **secret key** ni la **service_role**. Esas claves saltan toda la seguridad.
> La *publishable key* sí se puede publicar: por sí sola no permite leer nada sin usuario y contraseña.

### 6. Publicar
Sube los cambios a Vercel como siempre. Después entra a `https://guscake.cl/administracion/` e ingresa con tu correo y contraseña.

### 7. Agregar al pastelero u otras personas
Hay dos formas:
- **Invitación:** en Supabase ve a **Authentication → Users → Add user → Send invitation** y escribe su correo. Le llega un enlace para crear su contraseña.
- **Crear la cuenta tú:** usa **Create new user** con una contraseña y marca **Auto Confirm User**. Luego dale esa contraseña a la persona.

Después:
1. Entra a Administración → **Usuarios**. La persona aparece **sin acceso**.
2. Elige su rol (**Pastelero** o **Administrador**) y marca **Acceso**.

Para quitarle el acceso a alguien, desmarca **Acceso**. Para borrarlo del todo, elimínalo en Supabase → Authentication → Users.

---

## Roles
| | Pastelero | Administrador |
|---|:---:|:---:|
| Pedidos, calendario y gastos | ✅ | ✅ |
| Insumos, recetas y cálculo de cobro | ✅ | ✅ |
| Ver los ajustes del cálculo | ✅ | ✅ |
| Cambiar los ajustes del cálculo | — | ✅ |
| Activar usuarios y cambiar roles | — | ✅ |

## Cómo se calcula el precio sugerido
```
insumos usados (según el precio de compra de cada uno)
+ horas de trabajo × valor hora
+ extras (caja, base, decoración…)
= costo directo
+ gastos fijos (%)                    → costo total
× (1 + ganancia %)                    → se redondea hacia arriba (por ejemplo, a múltiplos de $500)
```
Las unidades se convierten solas: un insumo comprado por kilo se puede usar en gramos, y uno comprado por litro, en ml.

## Bueno saber
- **El plan gratis de Supabase pausa el proyecto si pasa 7 días sin uso.** Con el uso normal del panel no pasa. Si llega a pausarse, entra a supabase.com y pulsa **Restore project**. Los datos no se pierden.
- **Correos:** el servidor de correo incluido en Supabase manda pocos correos por hora (invitaciones y recuperación de contraseña). Para un equipo chico alcanza. Si en algún momento no llegan, espera un rato o crea el usuario con contraseña.
- **Respaldo:** el plan gratis no incluye copias de seguridad automáticas descargables. De vez en cuando puedes ir a **Table Editor**, abrir cada tabla y usar **Export → CSV**.
- **Seguridad:** en un computador compartido, cierra sesión al terminar (botón arriba a la derecha).
