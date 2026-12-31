# Administración GusCake: sección privada

Es la zona de gestión interna de la pastelería. Tiene:

- **Inicio** (incluye los pedidos): resumen del día, el **calendario de pedidos** en grande, el detalle del día elegido, la pestaña **Pendientes** y, abajo, cuadros pequeños con las **próximas entregas** (hoy, mañana, resto de la semana y atrasados). Desde aquí se crean y editan los pedidos. El botón café **Nuevo pedido** está siempre a la vista en todas las secciones: flotando abajo a la derecha en el celular y la tablet (al bajar por la página se encoge a un «+»), y arriba del menú en el computador. (Lo ven quienes pueden modificar pedidos.)
- **Alerta del IVA:** los días **18, 19 y 20** de cada mes, todos los que se conectan al panel ven una ventana que recuerda pagar el IVA del mes anterior (Formulario 29) y una barra en Inicio. El día 20 sale en rojo. Los días se cambian en `DIAS_IVA`, dentro de `app.js`.
- **Costos y gastos**, en dos pestañas: **Costos** (insumos con su precio de compra y recetas; calcula el precio sugerido de cada producto) y **Gastos** (gastos por mes y por categoría).
- **Página web:** todo lo que se ve en guscake.cl, en cinco pestañas: **Secciones** (enciende o apaga cada parte, en el orden de la página), **Productos** (Catálogo, Arma tu torta, Cursos y Banquetería), **Promociones** (Avisos y Cupones y ofertas), **Contenido** (Galería, Quiz y Preguntas frecuentes) y **Ajustes** (valor hora, gastos fijos, ganancia, redondeo, avisos de entregas y partida de la ruta).
- Las direcciones antiguas (#/cobro, #/gastos, #/ajustes) siguen funcionando: llevan a su nueva pestaña.
- **Mi perfil:** nombre, teléfono, notificaciones y cambio de contraseña.
- **Panel de control** (solo el administrador, en color morado): pestañas **Actividad** (quién está conectado y qué cambió el equipo) y **Usuarios** (agregar personas, elegir su tipo de perfil y qué pueden modificar, o quitarles el acceso).

Cada persona tiene un ícono según su rol: **corona** 👑 = administrador, **gorro de chef** = usuario. Se ve en la franja superior, junto a la palabra «Administración» (la franja es morada para el administrador y dorada para los usuarios), en Mi perfil y en la lista de usuarios.

**Cómo se entra:** en la página principal, pulsa el **candado tenue** arriba a la derecha, junto al carrito. También puedes ir directo a `https://www.guscake.cl/administracion/` y guardarlo en favoritos o en la pantalla de inicio del celular. Al cerrar sesión, la página vuelve sola a la portada de guscake.cl.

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
   - **Site URL:** `https://www.guscake.cl/administracion/`
   - **Redirect URLs:** agrega `https://www.guscake.cl/administracion/`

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
Sube los cambios a Vercel como siempre. Después entra a `https://www.guscake.cl/administracion/` e ingresa con tu correo y contraseña.

### 7. Agregar usuarios (desde el panel)
1. Entra a Administración → **Panel de control → Usuarios**. En el celular: **Más → Usuarios**.
2. En **Agregar un usuario**, escribe su correo y su nombre, elige el **tipo de perfil** (Usuario o Administrador) y, si es Usuario, marca **qué podrá ver y modificar** (hay atajos: Todo, Ventas, Cocina, Página web). Luego elige cómo entrará:
   - **Enviarle un correo:** le llega un enlace para crear su contraseña. Necesita los pasos 8 y 9.
   - **Crear la cuenta yo:** escribes una contraseña temporal y se la entregas. Necesita el paso 8.
3. Pulsa **Agregar usuario**. La persona queda con acceso de inmediato.

En la lista **Equipo** cada persona muestra lo que puede hacer. Con **Perfil y permisos** cambias su tipo de perfil y sus áreas (lo verá al volver a entrar). También puedes quitar el acceso (desmarcando **Acceso**) o eliminar la cuenta (basurero).

### 8. Instalar la función de usuarios (una sola vez)
Autorizar y eliminar cuentas necesita la clave secreta de Supabase. Por eso esa parte corre **dentro de Supabase** y no en la página: la clave nunca llega al navegador.
1. En Supabase, abre **Edge Functions** en el menú izquierdo.
2. Pulsa **Deploy a new function → Via Editor**.
3. Como nombre escribe exactamente: `gestionar-usuarios`
4. Borra el código de ejemplo y pega **todo** el archivo `administracion/funcion-gestionar-usuarios.ts`.
5. Pulsa **Deploy function** y espera a que diga que está desplegada.
6. Si en los detalles de la función aparece la opción **Verify JWT** (o «Enforce JWT verification»), **desactívala** y guarda. La función ya comprueba por sí misma que quien la usa es un administrador.

### 9. Configurar el envío de correos (para las invitaciones)
El servicio de correo que trae Supabase **solo envía a los miembros de tu cuenta de Supabase** y muy pocos correos por hora. Para que las invitaciones lleguen a cualquier persona, conecta un Gmail:
1. Entra a la cuenta de Gmail que enviará los correos (se recomienda la de la pastelería) → **Gestionar tu cuenta de Google → Seguridad**.
2. Activa la **Verificación en 2 pasos** si no la tienes.
3. Busca **Contraseñas de aplicaciones** (o entra a https://myaccount.google.com/apppasswords), crea una llamada `Supabase` y copia la clave de 16 letras.
4. En Supabase: **Authentication → Emails → SMTP Settings** → activa **Enable custom SMTP** y completa:
   - **Sender email:** el Gmail · **Sender name:** `Gus Cake`
   - **Host:** `smtp.gmail.com` · **Port:** `465`
   - **Username:** el Gmail · **Password:** la clave de 16 letras
5. Guarda. (Opcional) En **Authentication → Emails → Templates → Invite user** puedes traducir el correo al español.

Mientras no hagas este paso, usa **Crear la cuenta yo**.

### 10. Panel de control (administrador)
En **Panel de control** (en el celular: **Más → Panel de control**) hay cinco pestañas:
- **Resumen:** **meta de ventas del mes** (botón «Fijar meta»: una barra muestra lo vendido, lo agendado y una marca de dónde deberías ir hoy para llegar); saludo con las entregas de hoy, pedidos abiertos y conectados; lo vendido en el mes, pedidos y saldo por cobrar (comparados con el mes anterior a la misma fecha); **Necesita tu atención** (pedidos web sin revisar, atrasados, entregas de hoy con saldo, personas esperando acceso, productos sin foto o sin precio, cupones que vencen en 7 días, galería y preguntas frecuentes por revisar); **Próximos 7 días** (gráfico de pedidos por día con escala fija desde 4, monto de cada día, domingos y días bloqueados marcados, el día con más trabajo y la lista de las próximas entregas; tocar un día lo abre en el calendario de Inicio); **Estado de guscake.cl** (decoración, promoción, vitrina, cupones, quiz, galería, preguntas frecuentes, Arma tu torta, Banquetería y próximo día bloqueado, cada uno con su enlace), la actividad reciente y accesos rápidos.
- **Actividad:** **Cambios recientes** arriba (ver «Deshacer cambios» más abajo); **conectados ahora**, en vivo (quién tiene abierto el panel, en qué sección y desde qué dispositivo) y todo lo que el equipo agrega, cambia o elimina, agrupado por día. Se filtra por tipo (pedidos, página web, gastos y costos, equipo, conexiones), por persona y con un buscador; «Ver actividad más antigua» trae hasta 200 movimientos. Se guarda 60 días.
- **Usuarios:** quién puede entrar, con qué tipo de perfil y qué puede modificar. El botón **Historial** de cada persona muestra lo que hizo en los últimos 7 días: pedidos creados, precios cambiados, productos ocultados y eliminaciones (con su botón para deshacer), otros movimientos y sus últimos ingresos al panel.
- **Visitas:** cuántas personas entran a guscake.cl (7, 30 o 90 días), páginas vistas, gráfico de visitas por día (con un punto verde los días con pedidos web), el camino **visitaron → miraron un producto → agregaron al carrito → hicieron un pedido web**, productos más mirados, páginas más visitadas y de dónde llegan (Instagram, Google, WhatsApp, directo). Es gratis y anónimo: cada visita usa un número al azar que dura mientras la pestaña está abierta, sin cookies, sin IP ni datos personales. No se cuentan los dispositivos del equipo (los que han entrado al panel), los robots ni las pruebas en el computador. Los datos se guardan 400 días.
- **Seguridad:** **Respaldo descargable** (un Excel con una hoja por cada cosa: pedidos, clientes, productos, insumos, recetas, insumos de cada receta, gastos, cupones, categorías y usuarios); **Cerrar sesión a distancia** (saca a alguien de todos sus dispositivos, por ejemplo si pierde el celular; tendrá que volver a ingresar con su contraseña); y el **Registro de ingresos**: quién entró, a qué hora y desde qué dispositivo, más los intentos fallidos (contraseña incorrecta, fuera de horario). Si hay 5 o más intentos fallidos en 24 horas aparece una alerta. Se guarda 6 meses.

**Deshacer cambios:** en **Actividad → Cambios recientes** (y en el Historial de cada persona) aparecen los cambios de pedidos, productos, insumos, recetas, gastos y cupones de los últimos 45 días. Cada uno tiene su botón: **Restaurar** (algo eliminado vuelve tal como estaba; una receta vuelve con sus insumos), **Deshacer** (un cambio vuelve al valor anterior, por ejemplo un precio mal puesto) o **Quitar** (algo creado por error se elimina). Solo se puede deshacer el cambio **más reciente** de cada cosa: si después hubo otro cambio sobre lo mismo, primero se deshace ese. Solo el administrador puede deshacer.

**Barra superior:** muestra tu nombre completo y tu tipo de perfil (corona = administrador, gorro de chef = usuario; al tocarlo se abre «Mi perfil»), la fecha y hora en vivo y la **campana de avisos**. El punto junto a la hora está verde mientras el panel se actualiza solo, y naranjo si se cortó internet.

**Campana y pedidos nuevos:** cuando entra un pedido (de la página o anotado por otra persona) aparece una tarjeta por 12 segundos, suena un aviso corto y la pantalla se pone al día sola; si estás escribiendo o tienes una ventana abierta, se actualiza cuando terminas. Lo reciben todos los usuarios con acceso a Pedidos que tengan el panel abierto. En la campana quedan los últimos pedidos (al tocarlos se abren) y, para el administrador, los pagos en línea recibidos y los pedidos eliminados. Lo demás que hace el equipo se revisa en **Panel de control → Actividad**, sin avisos. El número rojo es lo que no has visto. Ahí mismo se apaga el sonido y se activa «Avisarme también en otra pestaña». El panel revisa además los pedidos cada 20 segundos, por si falla la conexión en vivo. Con el panel cerrado, los avisos llegan por la función del paso 13.

**Avisos flotantes:** mientras tienes Administración abierta, cada vez que alguien del equipo se conecta o cambia algo aparece arriba una ventana del tipo «Gustavo Riquelme se ha conectado» o «Gustavo Riquelme agregó un pedido». Desaparece sola a los 3 segundos. Solo los ve el administrador, y no aparecen por tus propios cambios.

Los clientes que visitan la página pública son anónimos. Cuántos hay en este momento se ve en **Google Analytics → Informes → Tiempo real**.

### 11. Cargar los productos de la vitrina (una sola vez)
1. Vuelve a ejecutar **todo** `supabase.sql` en el SQL Editor. Se puede repetir sin perder datos, y agrega lo nuevo: inventario, estado de pago, mapa y fotos.
2. Abre `productos-iniciales.sql`, copia todo, pégalo en una consulta nueva y pulsa **Run**. Así se copian al inventario los 31 productos que hoy están en la planilla de Google.
3. Desde ese momento la vitrina de guscake.cl se maneja desde **Página web → Productos → Catálogo**. La pestaña de productos de la planilla de Google queda solo como respaldo: se usa únicamente si el inventario está vacío o Supabase no responde.

### 12. Pasar el resto de la planilla al panel (una sola vez)
En **Página web** (en el celular está en la barra de abajo) están las pestañas **Catálogo** y estas tres: **Avisos** (promociones y mensajes), **Arma tu torta** (opciones y precios) y **Banquetería** (productos, precios por unidad y fotos de la galería).
1. Abre cada sección y pulsa **Copiar desde la planilla de Google**. Se copia lo que la planilla tiene en ese momento.
2. Desde ese momento esa parte de la página se maneja desde el panel, y la planilla deja de usarse para ella. Si Supabase no respondiera, la página vuelve a leer la planilla como respaldo.
3. Si alguna vez editas la planilla y quieres traer esos cambios, abajo de cada sección está **Volver a copiar desde la planilla**. Esto reemplaza lo que haya en el panel.

Con los pasos 11 y 12, todo lo que antes se cambiaba en la planilla lo puede hacer cualquier usuario con el área «Contenido de la página» o «Productos y ofertas».

### 13. Avisos de entregas: instalar la función (una sola vez)
Los avisos los manda una función de Supabase que un reloj automático despierta cada 10 minutos. El reloj ya queda creado al ejecutar `supabase.sql`.
1. Supabase → **Edge Functions → Deploy a new function → Via Editor**. Nombre: `avisos-pedidos`. Borra el ejemplo, pega **todo** `funcion-avisos-pedidos.ts` y pulsa **Deploy**.
2. En la función, si aparece la opción **Verify JWT** (o «Enforce JWT»), **desactívala** y guarda.
3. Supabase → **Edge Functions → Secrets** → agrega dos secretos:
   - `GMAIL_USER` → el Gmail desde el que saldrán los avisos (el mismo del paso 9).
   - `GMAIL_APP_PASSWORD` → la contraseña de aplicación de 16 letras (la misma del paso 9).
4. En el panel: **Mi perfil → Enviar un aviso de prueba**. Debe llegar un correo (revisa también Spam).

### 14. Notificaciones en el celular (cada persona, en cada celular)
- **iPhone (iOS 16.4 o más nuevo):** en Safari abre `https://www.guscake.cl/administracion/`, toca **Compartir → Agregar a inicio** y abre Administración **desde ese ícono**. Luego **Mi perfil → Activar notificaciones** y acepta el permiso.
- **Android o computador:** **Mi perfil → Activar notificaciones** y acepta el permiso.
- Cuándo se avisa (1 día antes, 2 horas antes, etc.) se elige en **Página web → Ajustes → Avisos de entregas**. Los correos se pueden apagar por persona en **Mi perfil**.

### 15. Elegir a qué correos llegan los avisos (administrador)
En **Página web → Ajustes → Avisos de entregas → Enviar los correos de aviso a**, escribe un correo y pulsa **Agregar** (puedes poner varios). Luego pulsa **Guardar avisos**.
- Si la lista tiene correos, **todos** los avisos por correo (entregas y pedidos nuevos de la página) llegan solo a esos correos.
- Si la lista está vacía, cada persona del equipo los recibe en su propio correo (salvo quien los apagó en Mi perfil).
- Solo el administrador puede cambiar la lista. Los usuarios la ven, pero no la pueden modificar.
- Las notificaciones en el celular no cambian: llegan a cada celular donde se activaron.
- **Mi perfil → Enviar un aviso de prueba** manda la prueba a los correos de la lista.

### 16. Pago en línea con Mercado Pago
El cliente paga el 100% en la boleta de la página, para entregas con 36 horas de anticipación o más (contadas hasta las 09:00 del día de entrega: hasta las 21:00 se puede pedir para pasado mañana). El pedido entra al panel, ya pagado, solo cuando Mercado Pago confirma el pago. Otras comunas, productos «Por encargo», Arma tu torta y Banquetería siguen por WhatsApp.

> ⚠️ El **Access Token** y la **clave secreta** van solo en los secretos de Supabase. Nunca en un archivo de la página, un correo o un chat.

**A. Preparar Mercado Pago**
1. Entra a `https://www.mercadopago.cl/developers` → **Tus integraciones → Crear aplicación**. Solución: **Checkout Pro**. Tipo de API: **API de Orders** (la de Preferences será descontinuada y esta función ya no la usa).
2. En la aplicación → **Configuración de Webhooks**: pega `https://qnouwlstcidixjdqzbpk.supabase.co/functions/v1/pagos`, marca el evento **Order (Mercado Pago)** y guarda. Hazlo con el selector en **Prueba** y otra vez en **Producción**. Copia la **firma secreta**.
3. Si es una instalación nueva: ejecuta `supabase.sql` (paso 2) y, en Supabase → **Edge Functions**, crea la función `pagos` pegando **todo** `funcion-pagos.ts`, con **Verify JWT** desactivado. Si ya existía, reemplaza su código y pulsa **Deploy**.

**B. Probar (los clientes no ven el botón)**
1. Supabase → **Edge Functions → Secrets**, en este orden:

| Secreto | Valor |
|---|---|
| `PAGO_MODO` | `prueba` |
| `PAGO_CODIGO_PRUEBA` | Un código inventado por ti, de 12 letras o números o más, sin espacios |
| `MP_ACCESS_TOKEN` | Access Token con el selector en **Prueba** (también empieza con `APP_USR`) |
| `MP_WEBHOOK_SECRET` | Firma secreta de los Webhooks (la de Prueba, si son distintas) |
| `PAGO_PASARELA` | `mercadopago` |

2. Abre una ventana de incógnito, **sin** iniciar sesión en Mercado Pago.
3. Ahí abre `https://www.guscake.cl/?pago=TU_CODIGO`, agrega un producto y pulsa **Pagar ahora**. Debe decir «MODO PRUEBA».
4. Tarjeta de prueba: `5416 7526 0258 2580`, código `123`, vencimiento `11/30`, titular `APRO`, documento «otro» `123456789`. Con el titular `OTHE` el pago se rechaza.
5. Revisa que el pedido llegue al panel como «Pagado en línea» y «PRUEBA», y después elimínalo (**Error de ingreso**).

**C. Abrirlo a los clientes**
1. Activa el ambiente de **producción** de la aplicación y reemplaza `MP_ACCESS_TOKEN` por el Access Token **de producción**. Si la firma secreta de producción es distinta, reemplaza también `MP_WEBHOOK_SECRET`.
2. Cambia `PAGO_MODO` a `real`. El botón aparece de inmediato para todos.
3. Haz una compra chica con una tarjeta tuya y revisa el panel, Mercado Pago y el comprobante.

**Link de pago (pedidos aprobados por ti, también para el mismo día)**
1. Anota o abre el pedido en el panel y revisa que el total esté bien (con el despacho, si corresponde).
2. Pulsa el ícono de la cadena 🔗 (**Enviar link de pago**), junto a **Comprobante**, y luego **Enviar por WhatsApp**. El mensaje ya lleva el monto y el link. También puedes copiarlo.
3. El cliente abre el link, escribe su correo y paga. El pedido queda **pagado solo** y aparece un aviso en el panel.
- Cobra lo que falta: el total menos el abono. Dura 24 horas; si se vence o cambias el total, vuelve a pulsar el botón y envía el nuevo.
- Funciona aunque el **Pago en línea** esté desactivado para los clientes, y no exige las 36 horas. Solo con Mercado Pago y en modo real.
- Si el cliente ya te transfirió, márcalo como pagado: el link deja de servir. Si alcanzó a pagar dos veces, el pedido dice **PAGO REPETIDO** en las notas y debes devolver uno.
- Necesita el `supabase.sql` y el `funcion-pagos.ts` actualizados (en ese orden).

**Uso diario**
- **Activarlo o desactivarlo:** panel → **Página web → Ajustes → Pago en línea**. Desactivado, queda solo WhatsApp. Quien ya estaba en la página de pago puede terminar (tiene hasta 60 minutos) y su pedido entra igual al panel. Si el panel avisa que falta actualizar la función, vuelve a pegar `funcion-pagos.ts` (parte A, paso 3). `PAGO_MODO` en `apagado` también lo apaga, y manda sobre el panel.
- **Días sin entregas** (feriados, vacaciones): agrégalos en **Días bloqueados**; si no, alguien puede pagar para ese día. Los domingos ya están cerrados.
- **Devoluciones:** se hacen en Mercado Pago (total o parcial, por ejemplo el 85%) y el panel se entera solo. Eliminar un pedido en el panel **no** devuelve el dinero.
- **N.° de operación:** el panel, las notas del pedido y el comprobante muestran el mismo número que Mercado Pago (12 dígitos). El código que empieza con `ORD` es interno y no se muestra.
- **Correo del cliente:** Mercado Pago lo exige y ahí llega el comprobante. GusCake no lo guarda en el pedido.
- **Tarifas de despacho:** están en `despacho.js` y en `funcion-pagos.ts`. Si cambias una, cambia las dos y vuelve a pegar la función en Supabase.
- **El botón no aparece:** revisa el interruptor del panel, que `PAGO_MODO` diga `real` y que **Verify JWT** esté desactivado. En prueba, que el código sea idéntico y tenga 12 caracteres o más.
- **«Mercado Pago no respondió»:** casi siempre es el Access Token mal copiado. El detalle queda en Supabase → Edge Functions → `pagos` → **Logs**.

**Volver a Flow.** La función también lo soporta, uno a la vez: `PAGO_PASARELA` = `flow`, con `FLOW_API_KEY` y `FLOW_SECRET_KEY` de flow.cl. **No borres esas claves** aunque uses Mercado Pago: sirven para registrar pagos de Flow que quedaron en curso. Flow no informa las devoluciones al panel. Los textos legales y las preguntas frecuentes nombran la pasarela: hay que cambiarlos también.

---

## Página web: avisos, decoraciones y secciones
> **Galería, Preguntas frecuentes, Quiz, Cursos, avisos propios y Ofertas por producto necesitan el supabase.sql actualizado.** Vuelve a ejecutarlo completo en Supabase (paso 2); no borra datos. Si no, al guardar aparece «Falta ejecutar el supabase.sql actualizado».

Todo se maneja en **Página web**, sin tocar la planilla ni el código.

- **Secciones** recorre guscake.cl de arriba hacia abajo: los Avisos, el menú (Historia, Catálogo, Encargos con Arma tu torta, Galería, Cursos, Banquetería y Precios Mayoristas), el Quiz y el pago en línea, y las Preguntas frecuentes del pie. Dentro de Catálogo están las **categorías** en el orden de la vitrina; al tocar una se despliegan sus **productos**, cada uno con su interruptor. Se guarda al tocar. Una sección apagada desaparece del menú y su página, si tiene, dice que está en pausa y ofrece WhatsApp. **En todo el panel, rojo es apagado y verde es encendido** (secciones, productos, categorías, cupones, avisos).
- **Cursos**: nombre, descripción, precio, sello y estado (*a la venta* o *próximamente*) de cada curso. El cliente lo agrega al carrito y lo paga con Mercado Pago, solo o junto a otros productos. **El PDF no se envía solo**: el pedido llega al panel con el botón **Enviar PDF**, que abre el WhatsApp del cliente, y tú adjuntas el archivo. Los cupones también valen para cursos; las promociones no. La vista previa de la página sale de `cursos-online/pdf/cursoN.pdf` (N es el número del curso).
- **Avisos** tiene tres grupos:
  - **Avisos propios**: «Nuevo aviso» → eliges cómo se ve (*franja superior*, *cinta en movimiento*, *mensaje flotante*, *ventana* o *cartel dentro de la página*), el color, el texto, un botón opcional, si sale solo en la portada o en todas las páginas, y las fechas. Antes de guardar ves cómo queda. Se muestra uno por formato: el primero de la lista que esté encendido. Si el visitante lo cierra, no vuelve a salir en esa visita. Si hay una promoción con cuenta regresiva, su ventana sale primero.
  - **Decoraciones de temporada**: *Navidad* (la misma de siempre) y *Año Nuevo* (fuegos artificiales, confeti, letrero con el año). Se enciende una a la vez: al encender una, la otra se apaga. Puedes ponerles fechas «desde / hasta». Mientras no se guarde nada en Avisos, la Navidad sigue sus fechas de siempre (1 de noviembre al 1 de enero).
  - **Promociones con descuento**: porcentaje, categorías con descuento y fechas. La vitrina muestra el precio tachado, la boleta aplica el descuento y aparece la ventana con la cuenta regresiva.
- El mismo interruptor de cada sección está también arriba de su pestaña. La parte apagada se ve en rojo con la marca «apagada», y su pestaña de arriba lleva un punto rojo.
- **Cupones y ofertas** tiene dos partes:
  - **Ofertas por producto**: «Nueva oferta» → eliges cualquier producto del inventario, el descuento (5 %, 10 %… o el que escribas) y cuánto dura (*Solo hoy*, *Hoy y mañana*, *Hasta el domingo*, *Una semana* o *Elegir fechas*; el último día vale hasta las 23:59). Antes de publicar ves cómo quedan los precios de cada tamaño. En guscake.cl el producto muestra la cinta «Oferta −10 % · solo hoy», el precio normal tachado y el rebajado; la boleta y el WhatsApp llevan el descuento. Al terminar, la página vuelve sola al precio normal. El interruptor de cada oferta la apaga al instante sin borrarla; tócala para editarla o eliminarla, y «Borrar las ofertas terminadas» limpia la lista. Una oferta por producto manda sobre la promoción de su categoría (no se suman) y funciona aunque la sección Avisos esté apagada. Si el producto está oculto o agotado, el panel lo advierte.
  - **Cupones**: crea códigos de descuento (por ejemplo VERANO10) por porcentaje o monto fijo, con compra mínima, fechas y límite de usos. El cliente lo escribe en la boleta de guscake.cl y se valida en el momento. Cada cupón muestra si está activo, programado o vencido, y cuántas veces se usó. También puedes elegir un cupón al anotar un pedido.
- **Días bloqueados** (ahora en **Inicio**, junto al calendario): toca un día en el calendario (por ejemplo, el 30 de diciembre) y arriba del cuadro de ese día aparecen **Nuevo pedido** y **🔒 Bloquear día**, con un motivo (Vacaciones, Feriado, Agenda llena… o el que escribas) y, si quieres, hasta qué día. Un día bloqueado muestra el aviso con «Editar» y el botón **🔓 Desbloquear**. Para bloquear varios días seguidos, elige el primero y completa «hasta» en el formulario; si el día es feriado, el motivo se completa solo. Esos días no se pueden elegir en la boleta, Arma tu torta ni Banquetería y aparecen con 🔒 en el calendario. Los domingos ya están cerrados siempre. Desde el panel sí puedes anotar un pedido ese día (te avisa).
- **Galería** («Tortas que hicimos», guscake.cl/galeria): sube fotos reales de encargos desde el celular (o pega un enlace de Drive) con su ocasión (cumpleaños, bautizo, matrimonio, baby shower… o una que escribas), título y descripción. En la página se filtran por ocasión, se abren en grande y tienen el botón «Quiero una así» por WhatsApp. El interruptor de cada foto la oculta sin borrarla.
- **Preguntas frecuentes** (guscake.cl/preguntas-frecuentes): preguntas y respuestas agrupadas por tema. Las que trae la página se escribieron a partir de los Términos y condiciones: **revísalas**; al guardar el primer cambio quedan todas en el panel. Google también las lee (datos estructurados).
- **Quiz** (botón flotante «¿No sabes qué pedir?»): interruptor para encenderlo o apagarlo, el cuadro **Productos de la vitrina en el quiz** (cuántos productos a la venta están elegidos en un resultado, cuántos se asignan solos por su nombre o descripción, y cuáles no salen en ninguno: tócalos para sumarlos a un resultado), los textos del botón y la bienvenida, qué categorías cuentan como productos «grandes» del resultado, las preguntas (con ↑ ↓ para ordenarlas; cada respuesta suma a uno o más resultados y puede mostrarse solo si hay productos de una categoría) y los resultados posibles, con los productos que recomienda cada uno (elígelos de la lista de la vitrina o escribe una parte del nombre; el panel avisa si no coincide con ningún producto a la venta) y las **palabras para productos nuevos**: un producto que no está en la lista de ningún resultado se suma solo al que tenga una de esas palabras en su nombre o descripción. El quiz solo recomienda productos a la venta (publicados, no agotados y en una categoría encendida). «Probar en la página» abre el quiz y «Restaurar el quiz original» vuelve al de fábrica. Si falta lo mínimo (2 resultados y 1 pregunta válidos), la página usa el quiz original.
- **Productos**: los cuadros de arriba (**En la vitrina**, **Ocultos o apagados**, **Agotados** y **Total**) se pueden tocar para ver solo esa lista; «Ver todos» (o tocar otra vez el cuadro) quita el filtro. Los productos con una oferta activa llevan la marca «Oferta −X %».
- **Categorías nuevas**: al crear una («Nueva categoría») se abre **Agregar productos**: puedes **crear un producto nuevo** o elegir productos que ya existen y **copiarlos** (quedan también en su categoría; la copia se edita aparte) o **moverlos**, publicados u ocultos. El botón «Agregar productos» de cada categoría creada por el equipo vuelve a abrir esa ventana. Todo producto queda guardado en la base de datos: si eliminas una categoría que tiene productos, no se borran; pasan ocultos a **Guardados para después 📦** (al final de la lista y como filtro), listos para usarlos en una sección futura con «Elegir categoría». Al crear o editar un producto también puedes elegir directamente «Guardados para después».
- **Productos (orden)**: con las flechas ↑ ↓ cambias el orden de las **categorías** en la vitrina (por ejemplo, Navidad al final) y el de los **productos** dentro de cada una. Si no mueves los productos de una categoría, se ordenan por precio como siempre; «Volver a ordenar por precio» deshace el orden manual.

## Pedidos con productos de la vitrina
El formulario y el detalle de un pedido están divididos en secciones: **Cliente**, **Productos**, **Entrega**, **Observaciones** (o Notas internas) y **Pago**, cada una con sus botones. Al anotar un pedido se ven solo las **categorías** (Tortas, Tartas…): al presionar una se despliegan sus productos, y tocas el que quieras para agregarlo; tocarlo otra vez suma uno, y con **− / +** ajustas la cantidad. Se muestran las mismas categorías de la vitrina y en su mismo orden: las **apagadas** y las que ya pasaron su fecha (Navidad, después del 24 de diciembre) no aparecen, y las categorías o productos nuevos se suman solos. Si el producto no existe, **Producto nuevo** permite escribirlo con su observación y, si quieres, guardarlo también en Productos (queda oculto en la vitrina). El total se calcula solo (productos − cupón + despacho). Si eliges **Despacho**, aparece el campo **Costo del despacho** y se suma al total. Con «Cobrar otro monto» puedes poner un total distinto: el panel avisa que los valores no coinciden y pide una **observación obligatoria** del cambio de precio, que queda visible en el detalle del pedido. Bajo el saldo, **Guardar y enviar link de pago** guarda el pedido nuevo y abre de inmediato el link de Mercado Pago para mandarlo por WhatsApp o copiarlo (aparece solo si queda saldo por cobrar). Los pedidos de la página web también llegan con su lista de productos. Si el cliente agregó la **placa personalizada de chocolate** ($1.000, hasta 3 palabras), aparece como un producto más, con el texto que hay que escribir debajo. Se puede pedir en «Tu boleta» y en «Arma tu torta». Su precio está en tres archivos: `script.js` y `funcion-pagos.ts` (busca `PLACA`), y `encargos/arma-tu-torta.js` (busca `placa:`); si lo cambias, cámbialo en los tres, en `terminos.html` y vuelve a instalar la función.

## Reportes
- **Reporte del mes**: ventas, gastos, resultado, pedidos, clientes (personas distintas que compraron), productos vendidos, lo cobrado y lo por cobrar, comparado con el mes anterior; ventas por semana, lo más vendido, gastos por categoría y la lista de pedidos. Se descarga en **PDF** (botón «Descargar PDF», elige «Guardar como PDF») o en **Excel**. También está en el botón «Reporte del mes» de Inicio.
- **Comparación anual** (dentro del Reporte del mes): este mes contra el mismo mes del año pasado (por ejemplo, diciembre 2026 vs diciembre 2025) en ventas, pedidos, clientes, productos vendidos, gastos y resultado. Útil por la temporada.
- **Ranking de productos**: lo más vendido por unidades o por ingresos, por período y categoría, con podio, ventas por categoría y productos visibles que nadie pidió. Los pedidos antiguos (anotados como texto, por ejemplo «2x Torta Tres Leches») se cuentan leyendo ese texto; los nuevos usan la lista exacta de productos.

- **Clientes**: quiénes compran más, cuántos pedidos y cuánto llevan, cuándo fue su último pedido y desde cuándo son clientes. Filtros: **Frecuentes** (3 o más pedidos), **Volvieron este mes** (clientes con pedidos anteriores que compraron este mes), **Dejaron de comprar** (2 o más pedidos y ninguno en más de 4 meses) y **Una sola compra**. Tocar un cliente muestra todos sus pedidos y un enlace a WhatsApp. Se reconocen por el **teléfono** (o por el nombre, si no dejaron teléfono).

**Clientes conocidos al anotar un pedido:** mientras escribes el nombre o el teléfono, el panel sugiere clientes que ya compraron; al tocar uno se completan nombre, teléfono y dirección. Si el teléfono coincide con un cliente anterior aparece «⭐ Cliente conocido: N pedidos anteriores · último el …». El aviso también aparece al abrir un pedido.

**Mayúsculas:** el nombre del cliente y la dirección de cada pedido se guardan siempre en MAYÚSCULAS, sin importar cómo se escriban (también los que llegan desde la página web). Los pedidos antiguos se pasan a mayúsculas al ejecutar `supabase.sql`.

## Datos siempre al día
El panel se actualiza solo: cuando alguien agrega o cambia un pedido, gasto, insumo, receta o producto (en cualquier equipo), la pantalla abierta se vuelve a cargar en unos segundos, sin perder el lugar. Si hay una ventana abierta o estás escribiendo, espera a que termines. Al volver a la app en el celular, también trae lo último. En el pedido, el **saldo por cobrar** se calcula mientras escribes el total y el abono.

> Para esto hay que volver a ejecutar **supabase.sql** completo (paso 2) después de esta actualización.

---

## Pedidos que llegan desde la página web
Cuando un cliente pulsa el botón de WhatsApp en la **boleta** de la portada, en **Arma tu torta** o en el **cotizador de banquetería**, el pedido además se anota solo en la agenda. El mensaje de WhatsApp sigue llegando igual que siempre.
- Para poder agendarlo, la página ahora pide **nombre** y **fecha de entrega** (obligatorios), **teléfono** (opcional) y **retiro o despacho** (con dirección si es despacho). Estos datos también van en el mensaje de WhatsApp.
- En el panel aparece al instante un aviso «🛒 Nuevo pedido web», y en **Inicio** el bloque **Nuevos desde la página web**. En las listas lleva la etiqueta **Nuevo · web**.
- A los pocos minutos (máximo 10) llega además un correo y una notificación al celular «🛒 Nuevo pedido web».
- Ábrelo, confírmalo con el cliente por WhatsApp, completa lo que falte (hora, abono) y pulsa **Marcar como revisado**. Si lo editas y guardas, también queda como revisado.
- El precio que llega es el estimado de la página. Las cotizaciones de banquetería llegan como «Banquetería: N unidades (cotización)», con el detalle de productos.
- Si un cliente no termina de enviar el WhatsApp, el pedido igual queda anotado. Si no se concreta, pulsa **Eliminar → Pedido cancelado**.
- Todos los pedidos de la página exigen **36 horas de anticipación** (también los del carrito que se envían por WhatsApp; Banquetería, 3 días). El cliente elige la **hora** entre las 09:00 y las 18:30, o «Por coordinar», y llega anotada en el pedido. Si elige una fecha antes de ese plazo, la página se lo explica y le ofrece **Consultar por WhatsApp** con el pedido ya escrito (esa consulta no queda anotada en el panel).
- Protección contra abusos: como máximo 40 pedidos web por hora y 3 por teléfono cada 10 minutos. Si alguien pulsa dos veces, no se duplica.

**Pedidos repetidos**
- Si el cliente paga en la página un pedido que ya está en el panel (misma persona, fecha, monto y productos), el pago se une a ese pedido: queda uno solo, pagado y con la boleta enviada. Si le habías enviado un link de pago, basta con que coincidan la persona, la fecha y el monto.
- Si la copia de la página todavía no estaba pagada, pasa sola a **Eliminados** cuando se paga el pedido del panel.
- Si se parecen pero no son idénticos (por ejemplo, otro total), Inicio muestra **Posible pedido repetido**. Elige **Dejar uno solo** (se queda el que tiene el pago confirmado y la boleta enviada; si ninguno está pagado, el del panel) o **Son distintos**.
- Al agregar un pedido que ya existe para ese cliente y ese día, el panel avisa antes de guardarlo.
- Necesita el `supabase.sql` actualizado.

## Estados de un pedido y pedidos eliminados
- Los estados son **Pendiente**, **Listo** y **Entregado**. Cuando un pedido está **pagado y entregado**, su recuadro se pone verde; si está **entregado pero falta el pago**, rosado con borde rojo; mientras no se entregue, amarillo crema.
- La ficha de un pedido queda abierta mientras cambias el estado, el pago o la boleta: se cierra con el botón **Cerrar** (o la ✕).
- Al pulsar **Eliminar** se elige el motivo: **Error de ingreso**, **Pedido cancelado** u **Otro motivo** (escribes la observación, que queda guardada en Eliminados). El pedido sale de la agenda, los totales y los clientes, pero no se borra.
- Para verlos o restaurarlos: **Inicio → Ver pedidos eliminados** (al final de la página). El reporte del mes cuenta los cancelados, pero no los errores de ingreso.

## Las cuatro funciones principales
1. **Costos:** registra los insumos con su precio. Al crear un insumo eliges **cómo lo compras**: por gramaje (g o kg), por mililitros (ml o litros) o por unidad. En las recetas, **cualquier insumo se puede agregar por unidad, gramos o mililitros** y el costo se convierte solo: 1 ml ≈ 1 g, y para pasar entre unidades y gramos se usa el **peso de 1 unidad** del insumo (por ejemplo, 1 huevo = 55 g, 1 barra de chocolate = 20 g). Si falta ese peso (por ejemplo, anotas los huevos en gramos y el insumo no dice cuánto pesa 1 huevo), la receta te lo pide ahí mismo: escribes «1 huevo = 55 g», pulsas Guardar y queda guardado en el insumo para todas las recetas. En cada receta indica qué insumos usa, las horas de trabajo, el % de gastos operativos (gas, luz) y el % de ganancia. El sistema calcula el precio de venta sugerido. Si no pones un % en la receta, se usa el de **Ajustes**.
   - **Cálculo por peso:** la receta es la preparación completa y cada producto se lleva la parte que le toca según su peso (ver «Cómo se calcula el precio sugerido»).
   - **Recetas de los productos que ya vendes:** en Costos → Recetas aparece cada producto de la vitrina (y cada tamaño), agrupado por categoría. Los que no tienen receta dicen **Completar receta**: al tocarlo se abre la receta con el nombre y el precio de la vitrina ya puestos, y solo agregas los insumos. Arriba se ve cuántos productos tienen receta y se puede filtrar por «Sin receta».
   - **Producto nuevo:** el botón **Nueva receta** sirve para un producto que todavía no está en la vitrina. Cuando lo publiques, abre la receta y elígelo en «Producto de la vitrina» para unirlos.
2. **Pedidos:** producto, fecha, hora, **retiro o despacho**, dirección y **estado de pago** (pagado o pendiente). En el detalle hay un botón para marcarlo como pagado.
3. **Mapa:** al escribir la dirección de despacho (con la comuna) aparece sola en el mapa con un pin. Si el pin no está exacto, arrástralo o toca el punto correcto del mapa. En el detalle del pedido hay botones para abrir la ruta en Google Maps o Waze. Usa OpenStreetMap, que es gratis y no necesita clave.
   - **Comuna y costo del despacho:** al elegir la comuna, el costo se suma solo al total: Concepción $4.000, Coronel $5.000, San Pedro de la Paz $3.000 y Chiguayante $5.000. Con «Otra comuna» se escribe el valor acordado con el cliente. Los precios y las comunas se cambian en un solo archivo, `despacho.js`, y valen para la página y el panel.
   - **Pedidos web a otra comuna:** llegan con el aviso «Despacho por evaluar» y el total sin despacho. Al editar el pedido y poner el costo, se suma solo.
   - **Comprobante:** al guardar un pedido nuevo se abre el comprobante para descargarlo o compartirlo como imagen o PDF. También está en el detalle de cualquier pedido. No muestra las notas internas y no reemplaza la boleta.
   - **Necesita el `supabase.sql` actualizado** (paso 2) para que el costo de despacho de los pedidos web quede en su propia casilla.
4. **Productos de la vitrina** (Página web → Productos): agrega, edita, oculta o elimina productos de la vitrina. El interruptor **En vitrina / Oculto** publica o retira un producto al instante, sin borrarlo. Las fotos se pueden subir o tomar con el celular: se achican solas y se guardan en Supabase. En el computador también puedes copiar una imagen y pegarla con **Ctrl+V** con la ventana del producto (o de la foto de la galería) abierta. Los cambios se ven en la página al recargarla.
   - **Disponible / Agotado:** al lado de cada producto. Solo uno de los dos queda marcado. Agotado se ve en la página con la etiqueta gris «Agotado» y sin botón para agregar.
   - **Apagar una categoría completa:** junto al título de cada categoría (por ejemplo, Navidad) hay un interruptor. Apagada, ninguno de sus productos se muestra en la página, aunque cada uno siga marcado «En vitrina». Al encenderla vuelven todos como estaban.
   - **Crear una categoría nueva:** botón **Nueva categoría** (arriba, junto a «Nuevo producto»). Pide el nombre y un emoji opcional. La categoría aparece en la vitrina como una fila nueva, después de las de siempre, en cuanto tenga al menos un producto visible. Una categoría creada por el equipo se puede eliminar mientras no tenga productos. (Necesita haber ejecutado el `supabase.sql` actualizado.)

**Cuadros de Inicio:** al tocarlos se ve de dónde sale cada número: **Entregas hoy** y **Próximos 7 días** abren esos pedidos; **Por cobrar**, los que tienen saldo (primero los entregados sin pagar, que también se suman, y luego los por entregar); **Resultado del mes** lleva al reporte del mes.

**Calendario de pedidos:** el fondo café de cada día es más intenso mientras más pedidos tiene, y cada pedido lleva el color de las listas: amarillo = por entregar, verde = pagado y entregado, rojo = entregado sin pagar. En el teléfono se ven como puntos de esos colores. En computador y tablet, cada pedido lleva un ícono de pago: ✓ verde = pagado, círculo a medias naranjo = abonado (pagó una parte), círculo rojo vacío = no pagado. La leyenda está debajo del calendario.

## Ruta del día
En **Inicio → Ruta del día** (o desde el aviso en Inicio) se ordenan los despachos del día para hacer el menor recorrido posible, respetando las horas comprometidas.
- Primero guarda la dirección de la pastelería en **Página web → Ajustes → Partida de la ruta del día**.
- Puedes elegir la hora de salida, partir desde tu ubicación actual (útil a mitad del reparto) y volver a la pastelería al final.
- **Google Maps** abre la ruta completa con todas las paradas en orden (si hay más de 10, se divide en tramos). **Waze** y **Mapas de iPhone** navegan a un destino a la vez: cada parada tiene sus botones, y arriba está siempre la siguiente.
- **Compartir ruta** manda la lista ordenada (dirección, teléfono y lo que hay que cobrar) por WhatsApp a quien reparte.
- Al marcar una parada como **Entregado**, sale de la ruta.
- Las distancias y horas son aproximadas (calculadas sin servicios pagados). Los pedidos sin ubicación en el mapa aparecen aparte: edítalos y pulsa **Ubicar**.

## Perfiles y permisos
Hay dos tipos de perfil:
- **Administrador** 👑: puede todo, más el **Panel de control** y la gestión de usuarios.
- **Usuario** (gorro de chef): solo ve y modifica las áreas que el administrador le marque.

| Área | Qué incluye |
|---|---|
| Pedidos y calendario | Inicio: anotar y editar pedidos, bloquear días, ruta del día |
| Costos | Insumos, recetas y cálculo de cobro |
| Gastos | Anotar y editar gastos |
| Reportes | Reporte del mes, ranking y clientes (solo ver) |
| Productos y ofertas | Página web → Productos (Catálogo) y Promociones (Cupones y ofertas) |
| Contenido de la página | Página web → Secciones, Avisos, Arma tu torta, Galería, Cursos, Banquetería, Preguntas frecuentes, Quiz y Ajustes |

Cada área tiene tres niveles: **No**, **Solo ver** (puede revisar el área pero no cambiar nada, por ejemplo ver los costos sin tocar las recetas; arriba aparece el aviso «Solo puedes ver esta sección») y **Ver y modificar**. Los atajos (Todo, Solo ver todo, Ventas, Cocina, Página web) marcan varias áreas de una vez.

**Horario de acceso:** en «Perfil y permisos» se puede limitar a un usuario a ciertos días y horas (hora de Chile), por ejemplo lunes a viernes de 08:00 a 19:00. Fuera de ese horario ve la pantalla «Fuera de tu horario», no puede entrar y la base de datos tampoco le deja modificar nada. Al administrador no se le aplica.

- **Mi perfil** está siempre disponible. Un usuario sin áreas solo ve Mi perfil.
- Las secciones que no tiene permitidas no aparecen en su menú.
- La base de datos también hace cumplir los permisos: aunque alguien intente saltarse el panel, no puede modificar nada fuera de sus áreas. Sí puede **ver** los datos del equipo (por ejemplo, los gastos del mes en Inicio).
- Los usuarios que ya existían antes de este cambio conservan **todas** las áreas, hasta que el administrador las cambie.

## Cómo se calcula el precio sugerido
La **receta es la preparación completa** (toda la masa, todo el relleno). En la ventana de cada receta el pastelero define todo, en tres pasos:

1. **Ingredientes** de la preparación completa (insumo, cantidad, unidad; el costo de cada uno aparece al lado).
2. **Mano de obra y costos:** horas de trabajo, valor hora, empaque por unidad, gastos operativos (%), ganancia (%) y redondeo. Cada receta guarda los suyos; una receta nueva parte con los de **Ajustes**.
3. **Cuántos salen, pesos y gramaje:** **¿cuántos productos salen de esta receta?** (botones − y +; por ejemplo, si con la receta haces 3 tortas, pon 3), el **peso final** de la preparación y, si quieres, cuántos gramos pesa una unidad (o cada tamaño).

**Por unidades o por peso:** si no escribes el gramaje, la preparación se divide en partes iguales según **cuántos salen**: con 3 tortas, cada una lleva 1/3 de los insumos y de la mano de obra, más su empaque, gastos y ganancia, y ese es el precio por unidad. Si escribes el gramaje de la unidad, se reparte por peso (y el panel te avisa). Si el producto tiene varios tamaños, cada uno necesita su gramaje.

El **precio sugerido** se muestra de dos formas: **1 kg** del producto (sin empaque) y **por unidad**, según el gramaje definido. Cada unidad se lleva la parte de la preparación que le toca según su **peso**:

```
parte del producto = peso del producto ÷ peso de la preparación

insumos de la preparación × parte
+ horas de trabajo × valor hora × parte   (mano de obra)
+ caja o empaque (por cada producto)
= costo directo
+ gastos operativos: gas, luz (%)        → costo del producto
× (1 + ganancia %)                       → precio sugerido por unidad, redondeado hacia arriba

precio de 1 kg = (insumos + mano de obra) ÷ peso de la preparación × 1.000
                 + gastos operativos (%) + ganancia (%), redondeado
```

**Ejemplo (muffins):** la masa cuesta $4.625 en insumos, más 1 hora de trabajo ($4.000), y ya horneada pesa 1.400 g. Un muffin de 150 g se lleva 150 ÷ 1.400 = 10,7 % de eso. Con $200 de empaque, 10 % de gastos y 60 % de ganancia, cuesta $1.237 y el sugerido es **$2.000 por unidad**; el kilo sale a **$11.000**. La caja de 6 (900 g) sale con la misma receta: sugerido **$10.500**.

- **Peso de cada tamaño:** se escribe en Página web → Productos → Catálogo (columna «Peso (g)») o directo en la receta, en la tabla «Productos que salen de esta preparación». No se muestra en la página.
- **Peso de la preparación:** se suma solo con los insumos (gramos y ml). Como al hornear se pierde agua, lo más exacto es pesar el resultado y escribirlo en «Peso final».
- **Insumos por unidad** (huevos): en Insumos indica cuánto pesa cada uno (por ejemplo, 55 g) para que cuenten en el peso. Las cajas o velas no se comen: déjalas sin peso.
- **Sin peso:** si un producto de un solo tamaño no tiene peso, se entiende que es la preparación completa (por ejemplo, una torta entera). Si tiene varios tamaños, cada uno necesita su peso; si falta, aparece «Falta el peso».
- **Redondeo:** el que defina la receta (al crearla trae el de Ajustes, por ejemplo $500). Para productos chicos (menos de 10 veces ese valor) se redondea más fino, a la quinta parte ($100), para que un muffin no suba de $1.600 a $2.000 solo por redondear.
- Las unidades se convierten solas: un insumo comprado por kilo se puede usar en gramos, y uno comprado por litro, en ml.

## Bueno saber
- **El plan gratis de Supabase pausa el proyecto si pasa 7 días sin uso.** Con el uso normal del panel no pasa. Si llega a pausarse, entra a supabase.com y pulsa **Restore project**. Los datos no se pierden.
- **Correos:** el servidor de correo incluido en Supabase manda pocos correos por hora (invitaciones y recuperación de contraseña). Para un equipo chico alcanza. Si en algún momento no llegan, espera un rato o crea el usuario con contraseña.
- **Respaldo:** el plan gratis no incluye copias de seguridad automáticas descargables. De vez en cuando puedes ir a **Table Editor**, abrir cada tabla y usar **Export → CSV**.
- **Seguridad:** en un computador compartido, cierra sesión al terminar (botón arriba a la derecha).
