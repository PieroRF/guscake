-- =====================================================================
-- ADMINISTRACIÓN GUSCAKE · Base de datos de la sección privada
--
-- Cómo usarlo: en Supabase → SQL Editor → New query → pega TODO este
-- archivo → Run. Se puede volver a ejecutar sin perder datos.
--
-- Perfiles:
--   admin      → todo, más el panel de control y la gestión de usuarios.
--   usuario    → solo las áreas que el administrador le permita (ver «PERMISOS POR ÁREA», al final).
-- Una persona sin perfil activo no puede leer ni escribir nada.
-- =====================================================================

-- ---------- Perfiles (uno por usuario de Supabase Auth) ----------
create table if not exists public.perfiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  nombre     text not null default '',
  telefono   text not null default '',
  rol        text not null default 'usuario' check (rol in ('admin', 'usuario')),
  activo     boolean not null default false,
  creado     timestamptz not null default now()
);

-- Último ingreso al panel (lo ve el administrador en el Panel de control).
alter table public.perfiles add column if not exists ultimo_acceso timestamptz;

-- Al crear un usuario en Supabase se crea su perfil, INACTIVO hasta que
-- el administrador lo active desde Administración.
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email, nombre)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- Perfiles para usuarios que ya existían antes de ejecutar este archivo.
insert into public.perfiles (id, email, nombre)
select id, email, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ---------- Funciones de permiso ----------
create or replace function public.es_activo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo);
$$;

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo and rol = 'admin');
$$;

-- Nadie puede cambiarse a sí mismo el rol ni activarse: solo un admin.
create or replace function public.proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Desde el editor SQL de Supabase (sin usuario conectado) se permite todo:
  -- así se nombra al primer administrador.
  if auth.uid() is null then
    return new;
  end if;
  if (new.rol is distinct from old.rol or new.activo is distinct from old.activo) and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar el rol o el acceso.';
  end if;
  -- Un admin no puede quitarse a sí mismo el acceso (evita quedarse sin administradores).
  if old.id = auth.uid() and (new.rol <> 'admin' or not new.activo) and old.rol = 'admin' then
    raise exception 'No puedes quitarte a ti mismo el rol de administrador.';
  end if;
  new.email := old.email;
  return new;
end $$;

drop trigger if exists antes_de_editar_perfil on public.perfiles;
create trigger antes_de_editar_perfil before update on public.perfiles
  for each row execute function public.proteger_perfil();

-- ---------- Ajustes del cálculo de cobro (una sola fila) ----------
create table if not exists public.ajustes (
  id                 int primary key default 1 check (id = 1),
  valor_hora         int     not null default 4000,   -- $ por hora de trabajo
  gastos_fijos_pct   numeric not null default 10,     -- % sobre el costo (gas, luz, agua…)
  margen_pct         numeric not null default 60,     -- % de ganancia sobre el costo
  redondeo           int     not null default 500,    -- el precio sugerido se redondea a este múltiplo
  actualizado        timestamptz not null default now()
);
insert into public.ajustes (id) values (1) on conflict (id) do nothing;

-- ---------- Insumos (ingredientes y materiales) ----------
create table if not exists public.insumos (
  id               bigint generated always as identity primary key,
  nombre           text    not null,
  unidad           text    not null check (unidad in ('kg', 'g', 'l', 'ml', 'unidad')),
  cantidad_compra  numeric not null check (cantidad_compra > 0),   -- p. ej. 1 (kg), 12 (unidades)
  precio_compra    int     not null check (precio_compra >= 0),    -- lo que se pagó por esa cantidad
  notas            text    not null default '',
  actualizado      timestamptz not null default now(),
  creado_por       uuid default auth.uid() references auth.users(id) on delete set null
);

-- ---------- Recetas / productos a cotizar ----------
create table if not exists public.recetas (
  id              bigint generated always as identity primary key,
  nombre          text    not null,
  rinde           int     not null default 1 check (rinde > 0),   -- porciones o unidades que salen
  horas_trabajo   numeric not null default 0 check (horas_trabajo >= 0),
  costo_extra     int     not null default 0 check (costo_extra >= 0),   -- caja, base, decoración…
  margen_pct      numeric,                                          -- vacío = el de Ajustes
  precio_venta    int,                                              -- precio actual en la web (opcional, para comparar)
  notas           text    not null default '',
  actualizado     timestamptz not null default now(),
  creado_por      uuid default auth.uid() references auth.users(id) on delete set null
);

create table if not exists public.receta_insumos (
  id         bigint generated always as identity primary key,
  receta_id  bigint  not null references public.recetas(id) on delete cascade,
  insumo_id  bigint  not null references public.insumos(id) on delete restrict,
  cantidad   numeric not null check (cantidad > 0),
  unidad     text    not null check (unidad in ('kg', 'g', 'l', 'ml', 'unidad'))
);
create index if not exists receta_insumos_receta on public.receta_insumos(receta_id);

-- ---------- Pedidos (calendario) ----------
create table if not exists public.pedidos (
  id             bigint generated always as identity primary key,
  cliente        text    not null,
  telefono       text    not null default '',
  producto       text    not null,
  detalle        text    not null default '',
  fecha_entrega  date    not null,
  hora_entrega   time,
  entrega        text    not null default 'retiro' check (entrega in ('retiro', 'delivery')),
  direccion      text    not null default '',
  total          int     not null default 0 check (total >= 0),
  abono          int     not null default 0 check (abono >= 0),
  estado         text    not null default 'pendiente'
                 check (estado in ('pendiente', 'preparacion', 'listo', 'entregado', 'cancelado')),
  notas          text    not null default '',
  creado         timestamptz not null default now(),
  creado_por     uuid default auth.uid() references auth.users(id) on delete set null
);
create index if not exists pedidos_fecha on public.pedidos(fecha_entrega);
-- Estado de pago y ubicación exacta del despacho (pin en el mapa).
alter table public.pedidos add column if not exists pago text not null default 'pendiente';
alter table public.pedidos drop constraint if exists pedidos_pago_check;
alter table public.pedidos add constraint pedidos_pago_check check (pago in ('pendiente', 'pagado'));
alter table public.pedidos add column if not exists lat double precision;
alter table public.pedidos add column if not exists lng double precision;
-- Productos del pedido (elegidos de la vitrina o nuevos), cupón y descuento.
-- items: [{"pid":3,"slug":"p3","nombre":"Torta Tres Leches","opcion":"20 p","precio":38000,"cantidad":2,"nota":"","nuevo":false}]
alter table public.pedidos add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.pedidos add column if not exists cupon text not null default '';
alter table public.pedidos add column if not exists descuento int not null default 0;
alter table public.pedidos add column if not exists costo_despacho int not null default 0;
alter table public.pedidos add column if not exists motivo_total text not null default '';
-- Cuándo se marcó como enviada la boleta al cliente (vacío = falta enviarla).
alter table public.pedidos add column if not exists boleta_enviada timestamptz;
-- Pedidos eliminados: no se borran, quedan de respaldo con estado «cancelado».
--   eliminado_motivo = 'error' (error de ingreso) | 'cancelado' (pedido cancelado) | 'otro'
--   eliminado_nota   = la observación que se escribe con «Otro motivo»
--   eliminado_estado = estado que tenía, para poder restaurarlo
alter table public.pedidos add column if not exists eliminado_motivo text not null default '';
alter table public.pedidos add column if not exists eliminado_nota   text not null default '';
alter table public.pedidos add column if not exists eliminado_estado text not null default '';
alter table public.pedidos add column if not exists eliminado_en     timestamptz;
alter table public.pedidos add column if not exists eliminado_por    text not null default '';
-- «En preparación» ya no se usa: esos pedidos pasan a pendientes.
update public.pedidos set estado = 'pendiente' where estado = 'preparacion';

-- Gastos operativos propios de una receta (vacío = el % general de Ajustes).
alter table public.recetas add column if not exists gastos_pct numeric;

-- ---------- Inventario: productos de la vitrina de guscake.cl ----------
create table if not exists public.productos (
  id           bigint generated always as identity primary key,
  slug         text    not null unique,          -- identificador para el carrito (p1, p2…)
  nombre       text    not null,
  descripcion  text    not null default '',
  categoria    text    not null check (categoria ~ '^[a-z0-9-]{1,40}$'),  -- tortas, tartas… o una categoría nueva
  opciones     jsonb   not null default '[]'::jsonb,  -- [{"label":"Torta 10 porciones","price":25500}, …]
  etiqueta     text    not null default '',      -- Destacado, Nuevo, Agotado, Edición limitada
  imagen       text    not null default '',      -- foto de respaldo en la carpeta img/productos
  foto         text    not null default '',      -- foto subida desde el panel (o enlace de Drive)
  visible      boolean not null default true,    -- publicado en la vitrina
  hasta        date,                             -- se oculta solo después de esta fecha (opcional)
  orden        int     not null default 0,
  actualizado  timestamptz not null default now()
);
-- Disponible / agotado (botón rápido del inventario). Si es true, la vitrina
-- lo muestra con la etiqueta «Agotado» y sin botón para agregar.
alter table public.productos add column if not exists agotado boolean not null default false;

-- Categorías apagadas: sus productos no se muestran en la página
-- (por ejemplo, apagar toda la categoría Navidad fuera de temporada).
create table if not exists public.categorias_ocultas (
  categoria    text primary key,
  creado       timestamptz not null default now()
);
alter table public.categorias_ocultas enable row level security;
drop policy if exists categorias_ver on public.categorias_ocultas;
create policy categorias_ver on public.categorias_ocultas for select to anon, authenticated using (true);
drop policy if exists categorias_editar on public.categorias_ocultas;
create policy categorias_editar on public.categorias_ocultas for all to authenticated
  using (public.es_activo()) with check (public.es_activo());
grant select on public.categorias_ocultas to anon;
grant select, insert, update, delete on public.categorias_ocultas to authenticated;

create or replace function public.categoria_visible(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.categorias_ocultas where categoria = c)
$$;
grant execute on function public.categoria_visible(text) to anon, authenticated;

-- Categorías nuevas, creadas en Página web → Productos → «Nueva categoría».
-- Las cinco de siempre (Navidad, Tortas, Tartas, Dulce variedad y Peque-Dulces)
-- van en el código; aquí solo se guardan las que agregue el equipo.
-- (Antes la columna productos.categoria solo aceptaba esas cinco.)
alter table public.productos drop constraint if exists productos_categoria_check;
alter table public.productos drop constraint if exists productos_categoria_formato;
alter table public.productos add constraint productos_categoria_formato check (categoria ~ '^[a-z0-9-]{1,40}$');
create table if not exists public.categorias (
  slug         text primary key check (slug ~ '^[a-z0-9-]{1,40}$'),
  nombre       text not null check (char_length(nombre) between 1 and 40),
  emoji        text not null default '' check (char_length(emoji) <= 8),
  orden        int  not null default 0,
  creado       timestamptz not null default now()
);
alter table public.categorias enable row level security;
drop policy if exists categorias_nuevas_ver on public.categorias;
create policy categorias_nuevas_ver on public.categorias for select to anon, authenticated using (true);
drop policy if exists categorias_nuevas_editar on public.categorias;
create policy categorias_nuevas_editar on public.categorias for all to authenticated
  using (public.es_activo()) with check (public.es_activo());
grant select on public.categorias to anon;
grant select, insert, update, delete on public.categorias to authenticated;

-- Recetas unidas a los productos de la vitrina: en Costos → Recetas aparece
-- cada producto (y cada tamaño) que se vende, listo para completar con insumos.
-- opcion = el tamaño del producto (por ejemplo «Torta 10 porciones»).
alter table public.recetas add column if not exists producto_id bigint references public.productos(id) on delete set null;
alter table public.recetas add column if not exists opcion text not null default '';
create index if not exists recetas_producto on public.recetas (producto_id);

-- Cálculo por peso. La receta es la PREPARACIÓN COMPLETA; cada producto se
-- lleva la parte que le toca según su peso (el peso de cada tamaño se guarda
-- en productos.opciones, junto a su precio).
--   recetas.peso_total  = peso final de la preparación (vacío = suma de los insumos)
--   recetas.peso_unidad = peso de cada producto (solo recetas de productos nuevos)
--   insumos.peso_unidad = gramos de cada unidad (por ejemplo, 1 huevo = 55 g)
alter table public.recetas add column if not exists peso_total  numeric check (peso_total is null or peso_total > 0);
alter table public.recetas add column if not exists peso_unidad numeric check (peso_unidad is null or peso_unidad > 0);
alter table public.insumos add column if not exists peso_unidad numeric check (peso_unidad is null or peso_unidad > 0);
-- Valores que el pastelero define en cada receta (vacío = los de Ajustes).
-- Los gastos operativos y la ganancia ya estaban (gastos_pct, margen_pct).
alter table public.recetas add column if not exists valor_hora int check (valor_hora is null or valor_hora >= 0);
alter table public.recetas add column if not exists redondeo   int check (redondeo is null or redondeo >= 0);

-- ---------- Gastos ----------
create table if not exists public.gastos (
  id           bigint generated always as identity primary key,
  fecha        date not null default current_date,
  categoria    text not null default 'Insumos',
  descripcion  text not null default '',
  monto        int  not null check (monto >= 0),
  creado       timestamptz not null default now(),
  creado_por   uuid default auth.uid() references auth.users(id) on delete set null
);
create index if not exists gastos_fecha on public.gastos(fecha);

-- ---------- Seguridad: Row Level Security ----------
alter table public.perfiles       enable row level security;
alter table public.ajustes        enable row level security;
alter table public.insumos        enable row level security;
alter table public.recetas        enable row level security;
alter table public.receta_insumos enable row level security;
alter table public.pedidos        enable row level security;
alter table public.gastos         enable row level security;

-- Perfiles: cada uno ve y edita el suyo; el admin ve y edita todos.
drop policy if exists perfiles_ver on public.perfiles;
create policy perfiles_ver on public.perfiles for select to authenticated
  using (id = auth.uid() or public.es_admin());
drop policy if exists perfiles_editar on public.perfiles;
create policy perfiles_editar on public.perfiles for update to authenticated
  using (id = auth.uid() or public.es_admin())
  with check (id = auth.uid() or public.es_admin());

-- Ajustes del cálculo (más abajo se limita por área).
drop policy if exists ajustes_ver on public.ajustes;
create policy ajustes_ver on public.ajustes for select to authenticated using (public.es_activo());
drop policy if exists ajustes_editar on public.ajustes;
create policy ajustes_editar on public.ajustes for update to authenticated
  using (public.es_activo()) with check (public.es_activo());

-- Inventario: cualquiera puede VER los productos publicados (la vitrina los
-- lee sin sesión); solo el equipo activo los crea, edita o quita.
alter table public.productos enable row level security;
drop policy if exists productos_publico on public.productos;
create policy productos_publico on public.productos for select to anon, authenticated
  using ((visible and public.categoria_visible(categoria)) or public.es_activo());
drop policy if exists productos_editar on public.productos;
create policy productos_editar on public.productos for all to authenticated
  using (public.es_activo()) with check (public.es_activo());
grant select on public.productos to anon;
grant select, insert, update, delete on public.productos to authenticated;

-- ---------- Contenido de la página (lo que antes se editaba en la planilla) ----------
-- Una fila por pestaña: avisos (ventana emergente) y
-- banqueteria (cotizador y galería). «filas» guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'banqueteria')),
  filas        jsonb not null default '[]'::jsonb,
  actualizado  timestamptz not null default now()
);
alter table public.contenido enable row level security;
drop policy if exists contenido_publico on public.contenido;
create policy contenido_publico on public.contenido for select to anon, authenticated using (true);
drop policy if exists contenido_editar on public.contenido;
create policy contenido_editar on public.contenido for all to authenticated
  using (public.es_activo()) with check (public.es_activo());
grant select on public.contenido to anon;
-- Más claves: «secciones» (encender o apagar cada sección de la página), «cursos»
-- (nombre, precio y estado de los cursos online) y «vitrina» (el orden de las categorías de la vitrina).
alter table public.contenido drop constraint if exists contenido_clave_check;
-- «Encargos» y «Arma tu torta» ya no existen: se quitan sus opciones, sus interruptores,
-- los botones de avisos que llevaban ahí, la etiqueta «Por encargo» y su mención en las preguntas.
delete from public.contenido where clave = 'arma_torta';
update public.contenido
   set filas = coalesce((select jsonb_agg(f order by n) from jsonb_array_elements(filas) with ordinality t(f, n)
                          where f->>'clave' not in ('encargos', 'arma_torta')), '[]'::jsonb), actualizado = now()
 where clave = 'secciones' and filas @? '$[*] ? (@.clave == "encargos" || @.clave == "arma_torta")';
update public.contenido
   set filas = (select jsonb_agg(case when f->>'enlace' like 'encargos/%' then f || '{"enlace": "", "boton": ""}' else f end order by n)
                  from jsonb_array_elements(filas) with ordinality t(f, n)), actualizado = now()
 where clave = 'avisos' and exists (select 1 from jsonb_array_elements(filas) f where f->>'enlace' like 'encargos/%');
update public.contenido
   set filas = replace(replace(replace(filas::text,
         ', arma tu torta en Encargos o cotiza', ', o cotiza'),
         ' en el formulario de Encargos o por WhatsApp', ' por WhatsApp'),
         'en los encargos personalizados', 'en las tortas personalizadas')::jsonb, actualizado = now()
 where clave = 'faq' and filas::text ~ '(torta en Encargos o cotiza|formulario de Encargos|en los encargos personalizados)';
update public.productos set etiqueta = '' where etiqueta ~* '^\s*(solo )?por encargo\s*$';
alter table public.contenido add constraint contenido_clave_check
  check (clave in ('avisos', 'banqueteria', 'secciones', 'vitrina', 'bloqueos', 'galeria', 'faq', 'quiz', 'ofertas', 'cursos'));
-- Las «ventanas al entrar» de la planilla antigua ya no existen: en Avisos quedan las
-- decoraciones de temporada, las promociones y los avisos creados en el panel.
update public.contenido
   set filas = coalesce((select jsonb_agg(f) from jsonb_array_elements(filas) f
                          where f->>'tipo' in ('navidad', 'anonuevo', 'promo', 'aviso')), '[]'::jsonb),
       actualizado = now()
 where clave = 'avisos'
   and exists (select 1 from jsonb_array_elements(filas) f where coalesce(f->>'tipo', '') not in ('navidad', 'anonuevo', 'promo', 'aviso'));
grant select, insert, update, delete on public.contenido to authenticated;

-- Fotos de los productos (almacenamiento público de solo lectura).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
drop policy if exists fotos_subir on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and public.es_activo());
drop policy if exists fotos_cambiar on storage.objects;
create policy fotos_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'productos' and public.es_activo());
drop policy if exists fotos_borrar on storage.objects;
create policy fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'productos' and public.es_activo());

-- Tablas de trabajo: cualquier usuario ACTIVO (más abajo se limita por área).
do $$
declare t text;
begin
  foreach t in array array['insumos', 'recetas', 'receta_insumos', 'pedidos', 'gastos'] loop
    execute format('drop policy if exists %1$s_todo on public.%1$s', t);
    execute format('create policy %1$s_todo on public.%1$s for all to authenticated
                    using (public.es_activo()) with check (public.es_activo())', t);
  end loop;
end $$;

-- Los visitantes sin sesión (anon) no tienen ningún acceso.
revoke all on public.perfiles, public.ajustes, public.insumos, public.recetas,
              public.receta_insumos, public.pedidos, public.gastos from anon;

-- Usuarios con sesión: permisos de tabla (las políticas de arriba deciden qué filas).
grant usage on schema public to authenticated;
grant select, update on public.perfiles, public.ajustes to authenticated;
grant select, insert, update, delete on public.insumos, public.recetas,
              public.receta_insumos, public.pedidos, public.gastos to authenticated;
revoke execute on function public.crear_perfil(), public.proteger_perfil() from anon, authenticated, public;
grant execute on function public.es_activo(), public.es_admin() to authenticated;

-- ---------- Presencia en vivo («Conectados ahora») ----------
-- Canal privado de Realtime: solo usuarios ACTIVOS pueden anunciarse y ver
-- quién más está conectado. Nadie de fuera puede escuchar.
drop policy if exists presencia_ver on realtime.messages;
create policy presencia_ver on realtime.messages for select to authenticated
  using (realtime.topic() = 'presencia' and public.es_activo());
drop policy if exists presencia_anunciar on realtime.messages;
create policy presencia_anunciar on realtime.messages for insert to authenticated
  with check (realtime.topic() = 'presencia' and public.es_activo());

-- ---------- Actividad del equipo ----------
-- Cada cambio que alguien hace en el panel (agregar un pedido, editar un
-- insumo, etc.) deja una línea aquí. Solo el administrador la puede leer, y
-- le llega al instante como aviso flotante. Se borra sola después de 60 días.
create table if not exists public.actividad (
  id           bigint generated always as identity primary key,
  usuario      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre       text not null default '' check (char_length(nombre) <= 80),
  texto        text not null check (char_length(texto) <= 200),
  creado       timestamptz not null default now()
);
create index if not exists actividad_creado_idx on public.actividad (creado desc);
alter table public.actividad enable row level security;
drop policy if exists actividad_anotar on public.actividad;
create policy actividad_anotar on public.actividad for insert to authenticated
  with check (usuario = auth.uid() and public.es_activo());
drop policy if exists actividad_ver on public.actividad;
create policy actividad_ver on public.actividad for select to authenticated using (public.es_admin());
grant select, insert on public.actividad to authenticated;

create or replace function public.limpiar_actividad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.actividad where creado < now() - interval '60 days';
  return null;
end $$;
drop trigger if exists actividad_limpiar on public.actividad;
create trigger actividad_limpiar after insert on public.actividad
  for each statement execute function public.limpiar_actividad();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'actividad') then
    alter publication supabase_realtime add table public.actividad;
  end if;
end $$;

-- ---------- Permisos de las funciones del servidor ----------
-- Las Edge Functions (gestionar-usuarios, avisos-pedidos) usan el rol
-- interno service_role. En proyectos nuevos Supabase no siempre se los da.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- ---------- Avisos de entregas (correo y notificación en el celular) ----------
-- Cuánto antes de cada entrega se avisa (en minutos: 1440 = 1 día, 120 = 2 horas)
-- y punto de partida de la «Ruta del día».
alter table public.ajustes add column if not exists avisos_minutos   int[] not null default '{1440,120}';
alter table public.ajustes add column if not exists partida_direccion text not null default '';
alter table public.ajustes add column if not exists partida_lat       double precision;
alter table public.ajustes add column if not exists partida_lng       double precision;
-- Cada persona elige si recibe los avisos por correo.
alter table public.perfiles add column if not exists aviso_correo boolean not null default true;

-- Celulares y computadores donde cada persona activó las notificaciones.
create table if not exists public.suscripciones_push (
  id           bigint generated always as identity primary key,
  usuario      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  dispositivo  text not null default '',
  creado       timestamptz not null default now()
);
alter table public.suscripciones_push enable row level security;
drop policy if exists push_propias on public.suscripciones_push;
create policy push_propias on public.suscripciones_push for all to authenticated
  using (usuario = auth.uid() and public.es_activo())
  with check (usuario = auth.uid() and public.es_activo());
revoke all on public.suscripciones_push from anon;
grant select, insert, delete on public.suscripciones_push to authenticated;

-- Registro de avisos ya enviados (para no repetirlos). Solo lo usa el servidor.
create table if not exists public.avisos_enviados (
  pedido_id  bigint not null references public.pedidos(id) on delete cascade,
  minutos    int    not null,
  enviado    timestamptz not null default now(),
  primary key (pedido_id, minutos)
);
alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_enviados from anon, authenticated;

-- Datos privados del servidor (claves de notificación y clave del reloj
-- automático). Sin políticas: ni visitantes ni usuarios pueden leerla.
create table if not exists public.ajustes_privados (
  id            int primary key default 1 check (id = 1),
  cron_secreto  text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  vapid         jsonb
);
insert into public.ajustes_privados (id) values (1) on conflict (id) do nothing;
alter table public.ajustes_privados enable row level security;
revoke all on public.ajustes_privados from anon, authenticated;

-- Si cambian la fecha o la hora de un pedido, sus avisos se vuelven a enviar.
create or replace function public.reiniciar_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fecha_entrega is distinct from old.fecha_entrega or new.hora_entrega is distinct from old.hora_entrega then
    delete from public.avisos_enviados where pedido_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists pedidos_reiniciar_avisos on public.pedidos;
create trigger pedidos_reiniciar_avisos after update on public.pedidos
  for each row execute function public.reiniciar_avisos();
revoke execute on function public.reiniciar_avisos() from anon, authenticated, public;

-- Avisos que toca enviar ahora (hora de Chile; sin hora de entrega = 10:00).
create or replace function public.avisos_por_enviar()
returns table (pedido_id bigint, minutos int, entrega timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, m, x.entrega
  from public.pedidos p
  cross join public.ajustes a
  cross join lateral unnest(a.avisos_minutos) as m
  cross join lateral (select ((p.fecha_entrega + coalesce(p.hora_entrega, time '10:00')) at time zone 'America/Santiago') as entrega) x
  where a.id = 1
    and p.estado not in ('entregado', 'cancelado')
    and now() >= x.entrega - make_interval(mins => m)
    and now() < x.entrega
    and not exists (select 1 from public.avisos_enviados e where e.pedido_id = p.id and e.minutos = m)
$$;
revoke execute on function public.avisos_por_enviar() from anon, authenticated, public;
grant execute on function public.avisos_por_enviar() to service_role;

-- Correos que reciben los avisos (los elige el administrador en Ajustes).
-- Vacío = se envían al correo de cada persona del equipo que los tenga activados.
alter table public.ajustes add column if not exists avisos_correos text[] not null default '{}';
create or replace function public.proteger_ajustes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.avisos_correos is distinct from old.avisos_correos and not public.es_admin() then
    raise exception 'Solo el administrador puede cambiar los correos de aviso.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists ajustes_proteger on public.ajustes;
create trigger ajustes_proteger before update on public.ajustes
  for each row execute function public.proteger_ajustes();
revoke execute on function public.proteger_ajustes() from anon, authenticated, public;

-- ---------- Pedidos hechos en la página web ----------
-- El carrito y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

-- ---------- Cupones de descuento ----------
-- Los códigos no se pueden leer desde la página: solo se validan uno a uno
-- con validar_cupon(). Los usos se cuentan con los pedidos que lo llevan.
create table if not exists public.cupones (
  id           bigint generated always as identity primary key,
  codigo       text    not null unique check (codigo ~ '^[A-Z0-9_-]{3,30}$'),
  descripcion  text    not null default '',
  tipo         text    not null default 'porcentaje' check (tipo in ('porcentaje', 'monto')),
  valor        int     not null check (valor > 0),
  minimo       int     not null default 0 check (minimo >= 0),
  desde        date,
  hasta        date,
  usos_max     int     check (usos_max is null or usos_max > 0),
  activo       boolean not null default true,
  creado       timestamptz not null default now(),
  check (tipo <> 'porcentaje' or valor <= 90)
);
alter table public.cupones enable row level security;
drop policy if exists cupones_equipo on public.cupones;
create policy cupones_equipo on public.cupones for all to authenticated
  using (public.es_activo()) with check (public.es_activo());
grant select, insert, update, delete on public.cupones to authenticated;

create or replace function public.validar_cupon(codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_cod text := upper(btrim(coalesce(codigo, '')));
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  c public.cupones;
begin
  if v_cod = '' then raise exception 'Escribe el código del cupón.' using errcode = '22023'; end if;
  select * into c from public.cupones where cupones.codigo = v_cod;
  if not found or not c.activo then raise exception 'Ese cupón no existe o ya no está activo.' using errcode = '22023'; end if;
  if c.desde is not null and v_hoy < c.desde then raise exception 'Ese cupón todavía no está disponible.' using errcode = '22023'; end if;
  if c.hasta is not null and v_hoy > c.hasta then raise exception 'Ese cupón ya venció.' using errcode = '22023'; end if;
  if c.usos_max is not null and (select count(*) from public.pedidos p where p.cupon = c.codigo and p.estado <> 'cancelado') >= c.usos_max then
    raise exception 'Ese cupón ya se usó todas las veces permitidas.' using errcode = '22023';
  end if;
  return jsonb_build_object('codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'minimo', c.minimo, 'descripcion', c.descripcion);
end $$;
revoke all on function public.validar_cupon(text) from public;
grant execute on function public.validar_cupon(text) to anon, authenticated;

-- Días bloqueados (Página web → Días bloqueados): ese día no se reciben pedidos.
create or replace function public.dia_bloqueado(d date) returns text
language sql stable security definer set search_path = public as $$
  select 'Ese día no recibimos pedidos' || coalesce(' (' || nullif(f->>'motivo', '') || ')', '') || '. Elige otra fecha.'
    from public.contenido c, jsonb_array_elements(c.filas) f
   where c.clave = 'bloqueos'
     and coalesce(f->>'activo', 'si') <> 'no'
     and d >= (case when f->>'desde' ~ '^\d{4}-\d{2}-\d{2}$' then (f->>'desde')::date end)
     and d <= coalesce(case when f->>'hasta' ~ '^\d{4}-\d{2}-\d{2}$' then (f->>'hasta')::date end,
                       case when f->>'desde' ~ '^\d{4}-\d{2}-\d{2}$' then (f->>'desde')::date end)
   limit 1
$$;
grant execute on function public.dia_bloqueado(date) to anon, authenticated;

-- ¿Todos los productos del pedido son cursos? (códigos curso-1, curso-2…)
create or replace function public.solo_cursos(items jsonb) returns boolean
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0
    then not exists (select 1 from jsonb_array_elements(items) e where coalesce(e->>'slug', '') !~ '^curso-[0-9]{1,4}$')
    else false end;
$$;

-- Única puerta de entrada para visitantes sin sesión: valida y limita los
-- datos, y no deja leer ni cambiar nada más.
create or replace function public.registrar_pedido_web(datos jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_cliente  text := left(btrim(coalesce(datos->>'cliente', '')), 80);
  v_tel      text := left(btrim(regexp_replace(coalesce(datos->>'telefono', ''), '[^0-9+ ]', '', 'g')), 20);
  v_producto text := left(btrim(coalesce(datos->>'producto', '')), 200);
  v_detalle  text := left(coalesce(datos->>'detalle', ''), 2000);
  v_entrega  text := case when datos->>'entrega' = 'delivery' then 'delivery' else 'retiro' end;
  v_dir      text := left(btrim(coalesce(datos->>'direccion', '')), 200);
  v_notas    text := left(coalesce(datos->>'notas', ''), 600);
  v_total    int := 0;
  v_fecha    date;
  v_id       bigint;
  v_items    jsonb := '[]'::jsonb;
  v_cupon    text := '';
  v_desc     int := 0;
  v_envio    int := 0;   -- despacho según la comuna (despacho.js); ya viene sumado en el total
  v_bloqueo  text;
  v_gemelo   jsonb;
  -- Hora elegida en la boleta (vacía = por coordinar).
  v_hora     time := case when datos->>'hora' ~ '^(09|1[0-8]):[03]0$' then (datos->>'hora')::time end;
begin
  begin v_fecha := (datos->>'fecha')::date; exception when others then v_fecha := null; end;
  begin v_total := greatest(0, least(round(coalesce((datos->>'total')::numeric, 0)), 10000000))::int; exception when others then v_total := 0; end;
  if v_cliente = '' or v_producto = '' or v_fecha is null then
    raise exception 'Faltan datos del pedido.' using errcode = '22023';
  end if;
  if v_fecha < current_date - 1 or v_fecha > current_date + 400 then
    raise exception 'La fecha no es válida.' using errcode = '22023';
  end if;
  if v_entrega = 'delivery' and v_dir = '' then v_entrega := 'retiro'; end if;
  if v_entrega = 'delivery' then
    begin v_envio := greatest(0, least(round(coalesce((datos->>'costo_despacho')::numeric, 0)), 100000))::int; exception when others then v_envio := 0; end;
  end if;
  v_bloqueo := public.dia_bloqueado(v_fecha);
  -- Un pedido solo de cursos (archivos digitales) no usa un día de entrega.
  if v_bloqueo is not null and not public.solo_cursos(datos->'items') then
    raise exception '%', v_bloqueo using errcode = '22023';
  end if;
  -- Productos del carrito (limpios y con límites).
  if jsonb_typeof(datos->'items') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'slug', left(coalesce(t.e->>'slug', ''), 60),
             'nombre', left(coalesce(t.e->>'nombre', ''), 120),
             'opcion', left(coalesce(t.e->>'opcion', ''), 80),
             'precio', least(case when t.e->>'precio' ~ '^\d{1,8}(\.\d+)?$' then round((t.e->>'precio')::numeric)::int else 0 end, 10000000),
             'cantidad', greatest(1, least(case when t.e->>'cantidad' ~ '^\d{1,4}$' then (t.e->>'cantidad')::int else 1 end, 999)),
             'nota', left(coalesce(t.e->>'nota', ''), 200)
           )), '[]'::jsonb)
      into v_items
      from (select e from jsonb_array_elements(datos->'items') as x(e) where jsonb_typeof(e) = 'object' limit 40) t
     where coalesce(t.e->>'nombre', '') <> '';
  end if;
  -- Cupón: se vuelve a validar aquí; si no sirve, el pedido entra sin cupón.
  if coalesce(datos->>'cupon', '') <> '' then
    begin
      perform public.validar_cupon(datos->>'cupon');
      v_cupon := upper(btrim(datos->>'cupon'));
      begin v_desc := greatest(0, least(round(coalesce((datos->>'descuento')::numeric, 0)), 10000000))::int; exception when others then v_desc := 0; end;
    exception when others then v_cupon := ''; v_desc := 0;
    end;
  end if;
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = upper(v_cliente) and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes' and estado <> 'cancelado'
   limit 1;
  if v_id is not null then
    -- Si lo reenvía con otra hora, vale la última (mientras el equipo no lo haya revisado).
    update public.pedidos set hora_entrega = v_hora
     where id = v_id and not web_revisado and telefono = v_tel and v_hora is not null and hora_entrega is distinct from v_hora;
    return v_id;
  end if;
  -- Si el equipo ya lo ingresó en el panel, tampoco: se deja anotado en ese pedido.
  v_gemelo := jsonb_build_object('cliente', v_cliente, 'telefono', v_tel, 'producto', v_producto, 'detalle', v_detalle,
                                 'fecha', v_fecha, 'hora', to_char(v_hora, 'HH24:MI'), 'entrega', v_entrega, 'direccion', v_dir, 'items', v_items);
  v_id := public.pedido_gemelo(v_gemelo, v_total, true);
  if v_id is not null then
    update public.pedidos p
       set notas = btrim(p.notas || E'\nEl cliente también lo envió desde guscake.cl: no se creó otro pedido.' || public.datos_distintos(p, v_gemelo), E'\n')
     where p.id = v_id and position('también lo envió desde guscake.cl' in p.notas) = 0;
    update public.pedidos set hora_entrega = v_hora where id = v_id and hora_entrega is null and v_hora is not null;
    return v_id;
  end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por,
                              items, cupon, descuento, costo_despacho, hora_entrega)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null,
          v_items, v_cupon, v_desc, v_envio, v_hora)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.registrar_pedido_web(jsonb) from public;
grant execute on function public.registrar_pedido_web(jsonb) to anon, authenticated;

-- Aviso al instante en el panel cuando entra un pedido (tiempo real).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedidos') then
    alter publication supabase_realtime add table public.pedidos;
  end if;
end $$;

-- Tiempo real: el panel se actualiza solo cuando alguien del equipo agrega,
-- cambia o borra algo (pedidos, gastos, costos, vitrina y página web).
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['gastos', 'insumos', 'recetas', 'receta_insumos', 'productos',
                             'categorias', 'categorias_ocultas', 'contenido', 'ajustes', 'cupones'] loop
      if exists (select 1 from pg_tables where schemaname = 'public' and tablename = t)
         and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Reloj automático: cada 10 minutos le pide a la función «avisos-pedidos»
-- que revise si hay que avisar algo.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule(
  'avisos-pedidos',
  '*/10 * * * *',
  $cron$
    select net.http_post(
      url := 'https://qnouwlstcidixjdqzbpk.supabase.co/functions/v1/avisos-pedidos',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron', (select cron_secreto from public.ajustes_privados where id = 1)),
      body := '{"accion":"revisar"}'::jsonb,
      timeout_milliseconds := 25000
    );
  $cron$
);

-- =====================================================================
-- PERFILES «USUARIO» Y PERMISOS POR ÁREA
-- El perfil «pastelero» pasa a llamarse «usuario». El administrador elige
-- qué áreas puede usar y modificar cada usuario:
--   pedidos   → Inicio: pedidos, calendario, días bloqueados y ruta del día
--   costos    → Costos: insumos, recetas y cálculo de cobro
--   gastos    → Gastos
--   reportes  → Reportes (solo lectura)
--   productos → Página web: productos, categorías, cupones y ofertas
--   web       → Página web: avisos, Banquetería, galería,
--               preguntas frecuentes, quiz y ajustes
-- permisos vacío (null) = todas las áreas (así siguen los usuarios que ya
-- existían). El administrador siempre puede todo.
-- La base de datos hace cumplir los permisos al MODIFICAR: aunque alguien
-- intente saltarse el panel, no puede escribir fuera de sus áreas.
-- =====================================================================
alter table public.perfiles add column if not exists permisos text[];
alter table public.perfiles alter column permisos set default '{}'::text[];
alter table public.perfiles drop constraint if exists perfiles_rol_check;
update public.perfiles set rol = 'usuario' where rol = 'pastelero';
alter table public.perfiles alter column rol set default 'usuario';
alter table public.perfiles add constraint perfiles_rol_check check (rol in ('admin', 'usuario'));

-- Quien no es administrador no puede cambiar su rol, su acceso ni sus permisos.
create or replace function public.proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Compatibilidad: si algo antiguo envía «pastelero», se guarda como «usuario».
  if new.rol = 'pastelero' then new.rol := 'usuario'; end if;
  -- Desde el editor SQL o las funciones de Supabase (sin usuario conectado) se permite todo.
  if auth.uid() is null then
    return new;
  end if;
  if (new.rol is distinct from old.rol or new.activo is distinct from old.activo
      or new.permisos is distinct from old.permisos) and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar el perfil, el acceso o los permisos.';
  end if;
  if old.id = auth.uid() and (new.rol <> 'admin' or not new.activo) and old.rol = 'admin' then
    raise exception 'No puedes quitarte a ti mismo el rol de administrador.';
  end if;
  new.email := old.email;
  return new;
end $$;

-- ¿El usuario conectado puede modificar esta área?
create or replace function public.puede(area text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo
                 and (rol = 'admin' or permisos is null or area = any(permisos)));
$$;
-- Contenido de la página: cada clave pertenece a un área.
create or replace function public.puede_contenido(c text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when c = 'bloqueos' then public.puede('pedidos')
    when c in ('vitrina', 'ofertas') then public.puede('productos')
    when c = 'secciones' then public.puede('productos') or public.puede('web')
    else public.puede('web') end;
$$;
revoke execute on function public.puede(text), public.puede_contenido(text) from anon, public;
grant execute on function public.puede(text), public.puede_contenido(text) to authenticated;

-- Tablas de trabajo: todo el equipo activo las VE; solo modifica quien tiene el área.
do $$
declare t text; a text;
begin
  foreach t in array array['pedidos', 'gastos', 'insumos', 'recetas', 'receta_insumos'] loop
    a := case t when 'pedidos' then 'pedidos' when 'gastos' then 'gastos' else 'costos' end;
    execute format('drop policy if exists %1$s_ver on public.%1$s', t);
    execute format('create policy %1$s_ver on public.%1$s for select to authenticated using (public.es_activo())', t);
    execute format('drop policy if exists %1$s_todo on public.%1$s', t);
    execute format('create policy %1$s_todo on public.%1$s for all to authenticated
                    using (public.puede(%2$L)) with check (public.puede(%2$L))', t, a);
  end loop;
end $$;

-- Ajustes (precios, avisos y punto de partida): Costos o Página web.
drop policy if exists ajustes_editar on public.ajustes;
create policy ajustes_editar on public.ajustes for update to authenticated
  using (public.puede('costos') or public.puede('web')) with check (public.puede('costos') or public.puede('web'));

-- Productos: «productos» todo; «costos» actualiza precios desde las recetas;
-- «pedidos» puede guardar un producto nuevo OCULTO al anotar un pedido.
drop policy if exists productos_editar on public.productos;
drop policy if exists productos_crear on public.productos;
create policy productos_crear on public.productos for insert to authenticated
  with check (public.puede('productos') or (public.puede('pedidos') and not visible));
drop policy if exists productos_cambiar on public.productos;
create policy productos_cambiar on public.productos for update to authenticated
  using (public.puede('productos') or public.puede('costos')) with check (public.puede('productos') or public.puede('costos'));
drop policy if exists productos_borrar on public.productos;
create policy productos_borrar on public.productos for delete to authenticated using (public.puede('productos'));

drop policy if exists categorias_editar on public.categorias_ocultas;
create policy categorias_editar on public.categorias_ocultas for all to authenticated
  using (public.puede('productos')) with check (public.puede('productos'));
drop policy if exists categorias_nuevas_editar on public.categorias;
create policy categorias_nuevas_editar on public.categorias for all to authenticated
  using (public.puede('productos')) with check (public.puede('productos'));

drop policy if exists cupones_ver on public.cupones;
create policy cupones_ver on public.cupones for select to authenticated using (public.es_activo());
drop policy if exists cupones_equipo on public.cupones;
create policy cupones_equipo on public.cupones for all to authenticated
  using (public.puede('productos')) with check (public.puede('productos'));

drop policy if exists contenido_editar on public.contenido;
create policy contenido_editar on public.contenido for all to authenticated
  using (public.puede_contenido(clave)) with check (public.puede_contenido(clave));

drop policy if exists fotos_subir on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and (public.puede('productos') or public.puede('web')));
drop policy if exists fotos_cambiar on storage.objects;
create policy fotos_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'productos' and (public.puede('productos') or public.puede('web')));
drop policy if exists fotos_borrar on storage.objects;
create policy fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'productos' and (public.puede('productos') or public.puede('web')));

-- =====================================================================
-- PANEL DE CONTROL: EQUIPO, CLIENTES, VISITAS Y SEGURIDAD
--   · Horario de acceso por usuario y «cerrar sesión a distancia».
--   · Permiso «solo ver» (permisos «area:ver»: ven, pero no modifican).
--   · Historial de cambios para deshacer errores (30-45 días).
--   · Metas de ventas por mes.
--   · Nombres de clientes y direcciones siempre en MAYÚSCULAS.
--   · Visitas de guscake.cl (anónimas, sin cookies ni IP).
--   · Registro de ingresos al panel (y los intentos fallidos).
-- =====================================================================
alter table public.perfiles add column if not exists horario jsonb;          -- {"dias":[1..7],"desde":"08:00","hasta":"20:00"}
alter table public.perfiles add column if not exists cerrar_antes timestamptz; -- sesiones iniciadas antes de esto quedan cerradas

-- ¿Ahora (hora de Chile) está dentro del horario? Sin horario = siempre.
create or replace function public.en_horario(h jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare ahora timestamp := now() at time zone 'America/Santiago'; d text; v_desde time; v_hasta time;
begin
  if h is null or jsonb_typeof(h) <> 'object' then return true; end if;
  d := extract(isodow from ahora)::int::text;
  if jsonb_typeof(h->'dias') = 'array' and not exists (select 1 from jsonb_array_elements_text(h->'dias') x where x = d) then return false; end if;
  begin v_desde := coalesce(nullif(h->>'desde', '')::time, '00:00'); exception when others then v_desde := '00:00'; end;
  begin v_hasta := coalesce(nullif(h->>'hasta', '')::time, '23:59:59'); exception when others then v_hasta := '23:59:59'; end;
  return ahora::time >= v_desde and ahora::time < v_hasta + interval '1 minute';
end $$;

-- ¿La sesión se inició después del último «cerrar sesión a distancia»?
-- (usa la hora de inicio de sesión que trae el token de Supabase).
create or replace function public.sesion_vigente(corte timestamptz) returns boolean
language plpgsql stable set search_path = public as $$
declare t text;
begin
  if corte is null then return true; end if;
  t := auth.jwt()->'amr'->0->>'timestamp';
  if t is null or t !~ '^\d{9,11}$' then return true; end if;
  return to_timestamp(t::bigint) > corte;
end $$;

create or replace function public.es_activo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo
                 and (rol = 'admin' or public.en_horario(horario)) and public.sesion_vigente(cerrar_antes));
$$;
create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo and rol = 'admin' and public.sesion_vigente(cerrar_antes));
$$;
-- Modificar un área: «area» en permisos (con «area:ver» solo se mira).
create or replace function public.puede(area text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo and public.sesion_vigente(cerrar_antes)
                 and (rol = 'admin' or (public.en_horario(horario) and (permisos is null or area = any(permisos)))));
$$;

-- Solo el administrador cambia perfil, acceso, permisos, horario o cierra sesiones.
create or replace function public.proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.rol = 'pastelero' then new.rol := 'usuario'; end if;
  if auth.uid() is null then
    return new;
  end if;
  if (new.rol is distinct from old.rol or new.activo is distinct from old.activo
      or new.permisos is distinct from old.permisos or new.horario is distinct from old.horario
      or new.cerrar_antes is distinct from old.cerrar_antes) and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar el perfil, el acceso, los permisos o el horario.';
  end if;
  if old.id = auth.uid() and (new.rol <> 'admin' or not new.activo) and old.rol = 'admin' then
    raise exception 'No puedes quitarte a ti mismo el rol de administrador.';
  end if;
  new.email := old.email;
  return new;
end $$;

-- Cerrar sesión a distancia: corta todas las sesiones abiertas de un usuario.
create or replace function public.cerrar_sesiones(p_usuario uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede cerrar sesiones.' using errcode = '42501'; end if;
  update public.perfiles set cerrar_antes = now() where id = p_usuario;
  -- Además invalida las sesiones guardadas (si Supabase lo permite).
  begin delete from auth.sessions where user_id = p_usuario; exception when others then null; end;
end $$;
revoke execute on function public.cerrar_sesiones(uuid) from anon, public;
grant execute on function public.cerrar_sesiones(uuid) to authenticated;

-- ---------- Metas de ventas: {"2026-12": 1500000, …} (solo el administrador) ----------
alter table public.ajustes add column if not exists metas jsonb not null default '{}'::jsonb;
create or replace function public.proteger_ajustes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (new.avisos_correos is distinct from old.avisos_correos or new.metas is distinct from old.metas) and not public.es_admin() then
    raise exception 'Solo el administrador puede cambiar los correos de aviso y las metas.' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- Clientes: nombre y dirección siempre en MAYÚSCULAS ----------
create or replace function public.pedido_mayusculas() returns trigger
language plpgsql set search_path = public as $$
begin
  new.cliente := upper(btrim(coalesce(new.cliente, '')));
  new.direccion := upper(btrim(coalesce(new.direccion, '')));
  return new;
end $$;
drop trigger if exists pedidos_mayusculas on public.pedidos;
create trigger pedidos_mayusculas before insert or update of cliente, direccion on public.pedidos
  for each row execute function public.pedido_mayusculas();
update public.pedidos set cliente = upper(btrim(cliente)), direccion = upper(btrim(direccion))
 where cliente is distinct from upper(btrim(cliente)) or direccion is distinct from upper(btrim(direccion));

-- ---------- Historial de cambios (para ver qué hizo cada uno y deshacer) ----------
create table if not exists public.historial_cambios (
  id            bigint generated always as identity primary key,
  creado        timestamptz not null default now(),
  usuario       uuid references auth.users(id) on delete set null,
  tabla         text not null,
  fila_id       text not null,
  op            text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  antes         jsonb,
  despues       jsonb,
  deshecho      timestamptz,
  deshecho_por  uuid references auth.users(id) on delete set null
);
create index if not exists historial_cambios_creado on public.historial_cambios (creado desc);
create index if not exists historial_cambios_fila on public.historial_cambios (tabla, fila_id);
create index if not exists historial_cambios_usuario on public.historial_cambios (usuario, creado desc);
alter table public.historial_cambios enable row level security;
drop policy if exists historial_ver on public.historial_cambios;
create policy historial_ver on public.historial_cambios for select to authenticated using (public.es_admin());
revoke all on public.historial_cambios from anon;
grant select on public.historial_cambios to authenticated;

-- Anota cada cambio hecho por alguien del equipo (no los de la página web ni los automáticos).
create or replace function public.anotar_cambio() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb;
begin
  if auth.uid() is null or coalesce(current_setting('gc.deshaciendo', true), '') = '1' then return null; end if;
  if tg_op = 'INSERT' then
    if tg_table_name = 'receta_insumos' then return null; end if;
    v_new := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old);
  else
    if tg_table_name = 'receta_insumos' then return null; end if;
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    if (v_old - 'actualizado' - 'web_notificado') = (v_new - 'actualizado' - 'web_notificado') then return null; end if;
  end if;
  insert into public.historial_cambios (usuario, tabla, fila_id, op, antes, despues)
  values (auth.uid(), tg_table_name, coalesce(v_new, v_old)->>'id', tg_op, v_old, v_new);
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['pedidos', 'productos', 'insumos', 'recetas', 'receta_insumos', 'gastos', 'cupones'] loop
    execute format('drop trigger if exists anotar_cambio on public.%I', t);
    execute format('create trigger anotar_cambio after insert or update or delete on public.%I for each row execute function public.anotar_cambio()', t);
  end loop;
end $$;
create or replace function public.limpiar_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.historial_cambios where creado < now() - interval '45 days';
  return null;
end $$;
drop trigger if exists historial_limpiar on public.historial_cambios;
create trigger historial_limpiar after insert on public.historial_cambios
  for each statement execute function public.limpiar_historial();
revoke execute on function public.anotar_cambio(), public.limpiar_historial(), public.pedido_mayusculas() from anon, authenticated, public;

-- Deshacer: vuelve una fila a como estaba (restaura lo eliminado, revierte lo
-- modificado o quita lo creado). Solo el cambio más reciente de cada cosa.
create or replace function public.deshacer_cambio(p_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare h public.historial_cambios; cols text; n int;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede deshacer cambios.' using errcode = '42501'; end if;
  select * into h from public.historial_cambios where id = p_id for update;
  if not found then raise exception 'Ese cambio ya no está en el historial.'; end if;
  if h.deshecho is not null then raise exception 'Ese cambio ya se deshizo.'; end if;
  if h.tabla not in ('pedidos', 'productos', 'insumos', 'recetas', 'gastos', 'cupones') then raise exception 'Este cambio no se puede deshacer.'; end if;
  if exists (select 1 from public.historial_cambios x where x.tabla = h.tabla and x.fila_id = h.fila_id and x.id > h.id and x.deshecho is null) then
    raise exception 'Hay cambios posteriores en lo mismo: deshaz primero el más reciente.';
  end if;
  perform set_config('gc.deshaciendo', '1', true);
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns where table_schema = 'public' and table_name = h.tabla and column_name <> 'id'
     and h.antes ? column_name;   -- las columnas agregadas después del cambio conservan su valor
  if h.op = 'INSERT' then
    execute format('delete from public.%I where id = $1', h.tabla) using h.fila_id::bigint;
  elsif h.op = 'DELETE' then
    begin
      execute format('insert into public.%I (id, %s) overriding system value select id, %s from jsonb_populate_record(null::public.%I, $1)', h.tabla, cols, cols, h.tabla) using h.antes;
    exception
      when unique_violation then raise exception 'Ya existe otra vez: no hace falta restaurarlo.';
      when foreign_key_violation then raise exception 'No se puede restaurar: depende de algo que también se eliminó.';
    end;
  else
    execute format('update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = $2', h.tabla, cols, cols, h.tabla)
      using h.antes, h.fila_id::bigint;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Ya no existe: se eliminó después.'; end if;
  end if;
  -- Una receta vuelve con los insumos que tenía en ese momento.
  if h.tabla = 'recetas' and h.op in ('UPDATE', 'DELETE') and exists (
      select 1 from public.historial_cambios x where x.tabla = 'receta_insumos' and x.op = 'DELETE'
         and x.antes->>'receta_id' = h.fila_id and x.creado between h.creado - interval '3 seconds' and h.creado + interval '15 seconds') then
    delete from public.receta_insumos where receta_id = h.fila_id::bigint;
    insert into public.receta_insumos overriding system value
      select (jsonb_populate_record(null::public.receta_insumos, x.antes)).*
        from public.historial_cambios x
       where x.tabla = 'receta_insumos' and x.op = 'DELETE' and x.antes->>'receta_id' = h.fila_id
         and x.creado between h.creado - interval '3 seconds' and h.creado + interval '15 seconds'
      on conflict do nothing;
  end if;
  update public.historial_cambios set deshecho = now(), deshecho_por = auth.uid() where id = h.id;
  return 'ok';
end $$;
revoke execute on function public.deshacer_cambio(bigint) from anon, public;
grant execute on function public.deshacer_cambio(bigint) to authenticated;

-- ---------- Visitas de guscake.cl (anónimas: sin cookies, sin IP) ----------
create table if not exists public.visitas (
  id      bigint generated always as identity primary key,
  creado  timestamptz not null default now(),
  sesion  text not null check (sesion ~ '^[a-z0-9]{8,32}$'),
  tipo    text not null check (tipo in ('visita', 'producto', 'carrito')),
  pagina  text not null default '' check (char_length(pagina) <= 120),
  dato    text not null default '' check (char_length(dato) <= 120),
  origen  text not null default '' check (char_length(origen) <= 80),
  movil   boolean not null default false
);
create index if not exists visitas_creado on public.visitas (creado desc);
create index if not exists visitas_sesion on public.visitas (sesion, creado desc);
alter table public.visitas enable row level security;
revoke all on public.visitas from anon, authenticated;

create or replace function public.registrar_visita(e jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_s text := lower(left(coalesce(e->>'s', ''), 32)); v_t text := coalesce(e->>'t', '');
begin
  if v_s !~ '^[a-z0-9]{8,32}$' or v_t not in ('visita', 'producto', 'carrito') then return; end if;
  if (select count(*) from public.visitas where sesion = v_s and creado > now() - interval '1 hour') >= 150 then return; end if;
  if (select count(*) from public.visitas where creado > now() - interval '1 minute') >= 300 then return; end if;
  insert into public.visitas (sesion, tipo, pagina, dato, origen, movil)
  values (v_s, v_t, left(coalesce(e->>'p', ''), 120), left(coalesce(e->>'d', ''), 120), left(lower(coalesce(e->>'o', '')), 80), coalesce(e->>'m', '') = 'true');
  if random() < 0.01 then delete from public.visitas where creado < now() - interval '400 days'; end if;
exception when others then return;
end $$;
revoke execute on function public.registrar_visita(jsonb) from public;
grant execute on function public.registrar_visita(jsonb) to anon, authenticated;

-- Resumen para el Panel de control (solo el administrador).
create or replace function public.resumen_visitas(p_dias int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_dias int := greatest(1, least(coalesce(p_dias, 30), 365));
  v_desde timestamptz := (date_trunc('day', now() at time zone 'America/Santiago') - make_interval(days => v_dias - 1)) at time zone 'America/Santiago';
  r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el administrador.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'dias', v_dias,
    'sesiones', (select count(distinct sesion) from public.visitas where creado >= v_desde),
    'paginas', (select count(*) from public.visitas where creado >= v_desde and tipo = 'visita'),
    'movil', (select count(distinct sesion) from public.visitas where creado >= v_desde and movil),
    'con_producto', (select count(distinct sesion) from public.visitas where creado >= v_desde and tipo = 'producto'),
    'con_carrito', (select count(distinct sesion) from public.visitas where creado >= v_desde and tipo = 'carrito'),
    'pedidos_web', (select count(*) from public.pedidos where origen = 'web' and creado >= v_desde and estado <> 'cancelado'),
    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 's', s) order by d), '[]'::jsonb) from (
        select (creado at time zone 'America/Santiago')::date d, count(distinct sesion) s from public.visitas where creado >= v_desde group by 1) x),
    'pedidos_dia', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]'::jsonb) from (
        select (creado at time zone 'America/Santiago')::date d, count(*) n from public.pedidos where origen = 'web' and creado >= v_desde and estado <> 'cancelado' group by 1) x),
    'productos', (select coalesce(jsonb_agg(jsonb_build_object('n', dato, 'vistas', vistas, 'carrito', carrito) order by vistas + carrito desc), '[]'::jsonb) from (
        select dato, count(*) filter (where tipo = 'producto') vistas, count(*) filter (where tipo = 'carrito') carrito
          from public.visitas where creado >= v_desde and tipo in ('producto', 'carrito') and dato <> ''
         group by dato order by count(*) desc limit 10) x),
    'paginas_top', (select coalesce(jsonb_agg(jsonb_build_object('p', pagina, 'n', n) order by n desc), '[]'::jsonb) from (
        select pagina, count(*) n from public.visitas where creado >= v_desde and tipo = 'visita' group by pagina order by n desc limit 8) x),
    'origenes', (select coalesce(jsonb_agg(jsonb_build_object('o', o, 'n', n) order by n desc), '[]'::jsonb) from (
        select coalesce(nullif(origen, ''), 'directo') o, count(distinct sesion) n from public.visitas
         where creado >= v_desde and tipo = 'visita' group by 1 order by n desc limit 8) x)
  ) into r;
  return r;
end $$;
revoke execute on function public.resumen_visitas(int) from anon, public;
grant execute on function public.resumen_visitas(int) to authenticated;

-- ---------- Registro de ingresos al panel (y los intentos fallidos) ----------
create table if not exists public.ingresos (
  id           bigint generated always as identity primary key,
  creado       timestamptz not null default now(),
  usuario      uuid references auth.users(id) on delete set null,
  email        text not null default '' check (char_length(email) <= 120),
  ok           boolean not null,
  motivo       text not null default '' check (char_length(motivo) <= 80),
  dispositivo  text not null default '' check (char_length(dispositivo) <= 80)
);
create index if not exists ingresos_creado on public.ingresos (creado desc);
alter table public.ingresos enable row level security;
drop policy if exists ingresos_ver on public.ingresos;
create policy ingresos_ver on public.ingresos for select to authenticated using (public.es_admin());
revoke all on public.ingresos from anon;
grant select on public.ingresos to authenticated;

create or replace function public.registrar_ingreso(p_email text, p_ok boolean, p_motivo text, p_dispositivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(left(btrim(coalesce(p_email, '')), 120)); v_usuario uuid;
begin
  if coalesce(p_ok, false) then
    if auth.uid() is null then return; end if;
    v_usuario := auth.uid();
    select coalesce(email, v_email) into v_email from public.perfiles where id = v_usuario;
  else
    if (select count(*) from public.ingresos where not ok and email = v_email and creado > now() - interval '1 hour') >= 20 then return; end if;
    if (select count(*) from public.ingresos where not ok and creado > now() - interval '1 hour') >= 300 then return; end if;
    select id into v_usuario from public.perfiles where lower(email) = v_email limit 1;
  end if;
  insert into public.ingresos (usuario, email, ok, motivo, dispositivo)
  values (v_usuario, coalesce(v_email, ''), coalesce(p_ok, false), left(coalesce(p_motivo, ''), 80), left(coalesce(p_dispositivo, ''), 80));
  if random() < 0.02 then delete from public.ingresos where creado < now() - interval '180 days'; end if;
exception when others then return;
end $$;
revoke execute on function public.registrar_ingreso(text, boolean, text, text) from public;
grant execute on function public.registrar_ingreso(text, boolean, text, text) to anon, authenticated;

-- =====================================================================
-- PAGOS EN LÍNEA (Flow o Mercado Pago) · los maneja la Edge Function «pagos»
-- =====================================================================
-- Datos del pago en cada pedido.
--   pago_id       = código interno del pago en la pasarela ('' = no pagó en línea).
--                   En Mercado Pago es el de la orden (ORD…): no se muestra.
--   pago_operacion = N.° de operación oficial de Mercado Pago (el que se muestra)
--   pago_pasarela = '' | flow | mercadopago
--   pago_estado   = '' | aprobado | devuelto | disputa | contracargo
--   pago_devuelto = monto devuelto al cliente (devolución total o parcial)
--   pago_prueba   = pedido hecho con una tarjeta de prueba (no es dinero real)
alter table public.pedidos add column if not exists pago_id       text    not null default '';
alter table public.pedidos add column if not exists pago_estado   text    not null default '';
alter table public.pedidos add column if not exists pago_devuelto int     not null default 0;
alter table public.pedidos add column if not exists pago_prueba   boolean not null default false;
alter table public.pedidos add column if not exists pago_pasarela text   not null default '';
alter table public.pedidos add column if not exists pago_operacion text  not null default '';
update public.pedidos set pago_pasarela = 'mercadopago' where pago_id <> '' and pago_pasarela = '';
-- El número se puede repetir entre pasarelas, y entre pruebas y pagos reales.
drop index if exists public.pedidos_pago_id;
create unique index if not exists pedidos_pago_unico on public.pedidos (pago_pasarela, pago_prueba, pago_id) where pago_id <> '';

-- Intentos de pago. Pasan a «pedidos» solo cuando la pasarela los aprueba.
create table if not exists public.pagos_web (
  ref          uuid primary key default gen_random_uuid(),
  creado       timestamptz not null default now(),
  modo         text not null check (modo in ('prueba', 'real')),
  telefono     text not null default '',
  datos        jsonb not null,
  total        int  not null check (total > 0),
  estado       text not null default 'creado'
               check (estado in ('creado', 'pendiente', 'rechazado', 'aprobado', 'devuelto', 'disputa', 'contracargo', 'revisar')),
  preferencia  text not null default '',
  url          text not null default '',
  vence        timestamptz not null,
  consultado   timestamptz not null default 'epoch',
  pago_id      text not null default '',
  pedido_id    bigint references public.pedidos(id) on delete set null
);
alter table public.pagos_web add column if not exists pasarela text not null default 'mercadopago';
-- true = link de pago enviado desde el panel: paga un pedido que YA existe (pedido_id).
alter table public.pagos_web add column if not exists enlace boolean not null default false;
create index if not exists pagos_web_pedido on public.pagos_web (pedido_id);
-- N.° de operación oficial de Mercado Pago del pago aprobado.
alter table public.pagos_web add column if not exists operacion text not null default '';
create index if not exists pagos_web_creado on public.pagos_web (creado desc);
-- Nadie la lee ni la cambia desde la página: solo la función del servidor.
alter table public.pagos_web enable row level security;
revoke all on public.pagos_web from anon, authenticated;
grant all on public.pagos_web to service_role;

-- ---------- Pedidos repetidos ----------
-- Pedidos que el equipo ya comparó con este y dijo que son distintos.
alter table public.pedidos add column if not exists no_duplicado bigint[] not null default '{}';

-- Texto sin tildes, mayúsculas ni espacios de más, para comparar.
create or replace function public.texto_simple(t text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun'), '\s+', ' ', 'g'));
$$;
-- Productos de un pedido en un solo texto, sin importar el orden (null = sin productos).
create or replace function public.productos_clave(items jsonb) returns text
language sql immutable set search_path = public as $$
  select string_agg(k || '|' || n, ';' order by k) from (
    select case when e->>'slug' = 'placa' then 'placa'
           else public.texto_simple(e->>'nombre') || '|' || replace(public.texto_simple(e->>'opcion'), 'precio unico', '') end as k,
           sum(case when e->>'cantidad' ~ '^\d{1,4}$' then (e->>'cantidad')::int else 1 end) as n
      from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) e
     where jsonb_typeof(e) = 'object' and coalesce(e->>'nombre', '') <> ''
     group by 1) x;
$$;
-- ¿Es la misma persona? Por el teléfono; si falta en alguno de los dos, por el nombre.
create or replace function public.misma_persona(tel1 text, nom1 text, tel2 text, nom2 text) returns boolean
language sql immutable set search_path = public as $$
  select case
    when length(regexp_replace(coalesce(tel1, ''), '\D', '', 'g')) >= 8 and length(regexp_replace(coalesce(tel2, ''), '\D', '', 'g')) >= 8
      then right(regexp_replace(tel1, '\D', '', 'g'), 8) = right(regexp_replace(tel2, '\D', '', 'g'), 8)
    else public.texto_simple(nom1) <> '' and public.texto_simple(nom1) = public.texto_simple(nom2) end;
$$;
-- Busca el pedido SIN PAGAR que ya está en el panel y es el mismo que llega de la
-- página: misma persona, misma fecha, mismo monto y mismos productos. Si a ese
-- pedido se le envió un link de pago, basta con persona, fecha y monto.
create or replace function public.pedido_gemelo(d jsonb, p_total int, p_solo_panel boolean) returns bigint
language sql stable security definer set search_path = public as $$
  select p.id
    from public.pedidos p
    cross join lateral (select exists (select 1 from public.pagos_web w where w.pedido_id = p.id and w.enlace) as con_link) l
   where p.estado <> 'cancelado' and p.pago = 'pendiente' and p.pago_id = '' and not p.pago_prueba
     and p.creado > now() - interval '30 days'
     and (not p_solo_panel or p.origen <> 'web')
     and p_total > 0 and p.total - p.abono = p_total
     and (p.fecha_entrega::text = left(d->>'fecha', 10) or (public.solo_cursos(p.items) and public.solo_cursos(d->'items')))
     and public.misma_persona(p.telefono, p.cliente, d->>'telefono', d->>'cliente')
     and ((public.productos_clave(p.items) = public.productos_clave(d->'items') and p.entrega = coalesce(d->>'entrega', 'retiro'))
          or (l.con_link and not p_solo_panel))
   order by l.con_link desc, (p.origen = 'web'), p.id
   limit 1;
$$;
-- Lo que el cliente escribió en la página y no está en el pedido del panel.
create or replace function public.datos_distintos(p public.pedidos, d jsonb) returns text
language sql stable set search_path = public as $$
  select case when public.productos_clave(p.items) is distinct from public.productos_clave(d->'items') or p.entrega <> coalesce(d->>'entrega', 'retiro')
      then E'\nOJO, compara este pedido: en la página el cliente eligió ' || coalesce(d->>'producto', '') ||
           case when d->>'entrega' = 'delivery' then ', con despacho a ' || coalesce(d->>'direccion', '') else ', con retiro' end || '.'
      when p.entrega = 'delivery' and public.texto_simple(p.direccion) <> public.texto_simple(d->>'direccion')
      then E'\nDirección que escribió en la página: ' || coalesce(d->>'direccion', '') || '.' else '' end ||
    case when p.hora_entrega is not null and coalesce(d->>'hora', '') <> '' and to_char(p.hora_entrega, 'HH24:MI') <> d->>'hora'
      then E'\nHora que eligió en la página: ' || (d->>'hora') || '.' else '' end ||
    case when btrim(coalesce(d->>'detalle', '')) <> '' and position(public.texto_simple(d->>'detalle') in public.texto_simple(p.detalle)) = 0
      then E'\nDetalle que escribió en la página: ' || left(btrim(d->>'detalle'), 600) else '' end;
$$;
-- Al pagarse un pedido, su copia web sin pagar pasa a «Pedidos eliminados» (se puede restaurar).
create or replace function public.quitar_copias_web(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare p public.pedidos; c record;
begin
  select * into p from public.pedidos where id = p_id;
  if not found or p.pago <> 'pagado' or p.pago_prueba or p.estado = 'cancelado' then return; end if;
  for c in
    select x.id from public.pedidos x
     where x.id <> p.id and x.origen = 'web' and x.estado = 'pendiente' and x.pago = 'pendiente' and x.pago_id = '' and x.abono = 0
       and x.creado > now() - interval '30 days' and x.total = p.total and x.entrega = p.entrega
       and (x.fecha_entrega = p.fecha_entrega or (public.solo_cursos(x.items) and public.solo_cursos(p.items)))
       and public.misma_persona(x.telefono, x.cliente, p.telefono, p.cliente)
       and public.productos_clave(x.items) = public.productos_clave(p.items)
       and not (x.id = any(p.no_duplicado) or p.id = any(x.no_duplicado))
     order by x.id limit 1
       for update
  loop
    update public.pedidos
       set estado = 'cancelado', eliminado_motivo = 'error', eliminado_estado = estado, eliminado_en = now(),
           eliminado_por = 'Revisión automática', web_revisado = true,
           notas = btrim(notas || E'\nRepetido: el cliente pagó el pedido Nº ' || p.id || '.', E'\n')
     where id = c.id;
    update public.pedidos set notas = btrim(notas || E'\nSe quitó la copia que había llegado desde la página web (Nº ' || c.id || ').', E'\n') where id = p.id;
  end loop;
end $$;
revoke all on function public.texto_simple(text), public.productos_clave(jsonb), public.misma_persona(text, text, text, text),
  public.pedido_gemelo(jsonb, int, boolean), public.datos_distintos(public.pedidos, jsonb), public.quitar_copias_web(bigint) from public, anon, authenticated;

-- Panel: «Dejar uno solo». Pasa el pago, el abono y las notas al pedido que se
-- queda, y el otro va a «Pedidos eliminados».
create or replace function public.unir_pedidos(p_deja bigint, p_quita bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.pedidos; b public.pedidos; v_monto int; v_falta int; v_nota text; v_quien text;
begin
  if not public.puede('pedidos') then raise exception 'Tu cuenta no permite cambiar pedidos.' using errcode = '42501'; end if;
  if p_deja = p_quita then raise exception 'Elige dos pedidos distintos.'; end if;
  perform 1 from public.pedidos where id in (p_deja, p_quita) order by id for update;
  select * into a from public.pedidos where id = p_deja;
  select * into b from public.pedidos where id = p_quita;
  if a.id is null or b.id is null or a.estado = 'cancelado' or b.estado = 'cancelado' then
    raise exception 'Uno de los dos pedidos ya se eliminó. Actualiza la página.';
  end if;
  if a.pago_prueba or b.pago_prueba then raise exception 'Uno de los pedidos es de prueba: elimínalo directamente.'; end if;
  select left(coalesce(nullif(nombre, ''), email, 'El equipo'), 80) into v_quien from public.perfiles where id = auth.uid();
  v_nota := 'Se unió con el pedido Nº ' || b.id || ', que estaba repetido.';
  -- Lo que ya pagó el cliente en el pedido que se quita.
  v_monto := case when b.pago = 'pagado' then b.total else b.abono end;
  v_falta := a.total - a.abono;

  -- El pago en línea no puede estar en dos pedidos a la vez: primero se libera.
  update public.pedidos
     set estado = 'cancelado', eliminado_motivo = 'error', eliminado_estado = estado, eliminado_en = now(), eliminado_por = coalesce(v_quien, ''),
         web_revisado = true, notas = btrim(notas || E'\nRepetido: se unió con el pedido Nº ' || a.id || '.', E'\n'),
         pago_id      = case when a.pago_id = '' then '' else pago_id end,
         pago         = case when a.pago_id = '' and b.pago_id <> '' then 'pendiente' else pago end
   where id = b.id;

  if v_monto > 0 or b.pago_id <> '' then
    if a.pago = 'pagado' then
      if a.pago_id = '' and b.pago_id <> '' then
        v_nota := v_nota || ' El pago en línea quedó en este pedido.';
      elsif b.pago = 'pagado' and b.pago_id <> '' then
        v_nota := v_nota || E'\nOJO, PAGO REPETIDO: el otro pedido también estaba pagado en línea (operación ' || coalesce(nullif(b.pago_operacion, ''), b.pago_id) || '). Devuelve uno de los dos.';
      end if;
    elsif v_monto > v_falta then
      v_nota := v_nota || E'\nOJO: el cliente pagó $' || replace(to_char(v_monto, 'FM999,999,999'), ',', '.') || ', más que lo que faltaba en este pedido. Revisa si hay que devolver la diferencia.';
    elsif v_monto > 0 and v_monto < v_falta then
      v_nota := v_nota || E'\nOJO: el cliente pagó $' || replace(to_char(v_monto, 'FM999,999,999'), ',', '.') || '. Falta cobrar la diferencia.';
    end if;
  end if;
  update public.pedidos
     set pago           = case when a.pago = 'pagado' or (v_monto > 0 and v_monto >= v_falta) then 'pagado' else 'pendiente' end,
         abono          = case when a.pago = 'pagado' or v_monto >= v_falta then abono else abono + v_monto end,
         pago_id        = case when a.pago_id = '' then b.pago_id else pago_id end,
         pago_pasarela  = case when a.pago_id = '' then b.pago_pasarela else pago_pasarela end,
         pago_operacion = case when a.pago_id = '' then b.pago_operacion else pago_operacion end,
         pago_estado    = case when a.pago_id = '' then b.pago_estado else pago_estado end,
         pago_devuelto  = case when a.pago_id = '' then b.pago_devuelto else pago_devuelto end,
         boleta_enviada = coalesce(boleta_enviada, b.boleta_enviada),
         telefono       = case when telefono = '' then b.telefono else telefono end,
         detalle        = case when detalle = '' then b.detalle else detalle end,
         hora_entrega   = coalesce(hora_entrega, b.hora_entrega),
         web_revisado   = true,
         notas          = btrim(concat_ws(E'\n', nullif(notas, ''), nullif(b.notas, ''), v_nota), E'\n')
   where id = a.id;
  -- Las novedades del pago (N.° de operación, devoluciones) y los links siguen al pedido que queda.
  update public.pagos_web set pedido_id = a.id where pedido_id = b.id;
  insert into public.actividad (usuario, nombre, texto)
  values (auth.uid(), coalesce(v_quien, ''), left('unió dos pedidos repetidos de ' || a.cliente, 200));
end $$;
revoke all on function public.unir_pedidos(bigint, bigint) from public, anon;
grant execute on function public.unir_pedidos(bigint, bigint) to authenticated;

-- Aplica lo que informa la pasarela. Se puede llamar muchas veces con el
-- mismo pago (los avisos se repiten): el pedido se crea una sola vez.
create or replace function public.aplicar_pago_web(p_ref uuid, p_pago_id text, p_estado text, p_monto int, p_devuelto int, p_medio text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v    public.pagos_web;
  d    jsonb;
  v_id bigint;
  v_nota text;
  v_con  text;
  v_op   text;
  p      public.pedidos;
begin
  select * into v from public.pagos_web where ref = p_ref for update;
  if not found then return null; end if;
  d := v.datos;
  v_con := case v.pasarela when 'flow' then 'Flow' else 'Mercado Pago' end;
  -- En Mercado Pago esto se cambia enseguida por el N.° oficial (anotar_operacion).
  v_op  := case v.pasarela when 'flow' then 'Operación Nº ' else 'Orden ' end || p_pago_id;

  -- 1) Todavía no hay pago aprobado para este pedido.
  if v.pago_id = '' then
    if p_estado in ('pendiente', 'rechazado') then
      update public.pagos_web set estado = p_estado where ref = p_ref;
      return null;
    end if;
    if p_estado <> 'aprobado' then return null; end if;
    if p_monto is distinct from v.total then
      update public.pagos_web set estado = 'revisar' where ref = p_ref;
      return null;
    end if;
    v_nota := 'Pagado en línea con ' || v_con || '. ' || v_op || coalesce(' (' || nullif(btrim(p_medio), '') || ')', '') || '.';
    if v.modo = 'prueba' then v_nota := 'PEDIDO DE PRUEBA: no es una venta real, no lo prepares. ' || v_nota; end if;

    -- Link de pago: se paga el pedido que ya está en el panel, sin crear otro.
    if v.enlace then
      -- Aviso en el panel (Actividad) a nombre de quien preparó el link.
      insert into public.actividad (usuario, nombre, texto)
      select u.id, v_con, left('recibió el pago del pedido de ' || (d->>'cliente'), 160) || ': $' || replace(to_char(v.total, 'FM999,999,999'), ',', '.')
        from auth.users u where u.id::text = d->>'por';
      select * into p from public.pedidos where id = v.pedido_id for update;
      if found then
        v_nota := 'Pagó $' || replace(to_char(v.total, 'FM999,999,999'), ',', '.') || ' con el link de pago (' || v_con || '). ' || v_op || coalesce(' (' || nullif(btrim(p_medio), '') || ')', '') || '.';
        if p.pago = 'pagado' then
          -- Ya estaba pagado (transferencia u otro link): no se toca el pago anterior.
          update public.pedidos
             set notas = btrim(notas || E'\nOJO, PAGO REPETIDO: el pedido ya estaba pagado. ' || v_nota || ' Devuélvelo en ' || v_con || '.', E'\n'),
                 web_revisado = case when origen = 'web' then false else web_revisado end
           where id = p.id;
        else
          if p.estado = 'cancelado' then
            v_nota := v_nota || E'\nOJO: el pedido estaba eliminado cuando se pagó. Restáuralo o devuelve el dinero en ' || v_con || '.';
          end if;
          if v.total < p.total - p.abono then
            v_nota := v_nota || E'\nOJO: el total del pedido subió después de enviar el link. Falta cobrar la diferencia.';
          elsif v.total > p.total - p.abono then
            v_nota := v_nota || E'\nOJO: el total del pedido bajó después de enviar el link. Devuelve la diferencia en ' || v_con || '.';
          end if;
          update public.pedidos
             set pago          = case when v.total >= p.total - p.abono then 'pagado' else 'pendiente' end,
                 abono         = case when v.total >= p.total - p.abono then abono else abono + v.total end,
                 notas         = btrim(notas || E'\n' || v_nota, E'\n'),
                 pago_pasarela = v.pasarela, pago_id = p_pago_id, pago_operacion = '', pago_estado = 'aprobado',
                 pago_devuelto = coalesce(p_devuelto, 0), pago_prueba = v.modo = 'prueba',
                 web_revisado  = case when origen = 'web' then false else web_revisado end
           where id = p.id;
        end if;
        update public.pagos_web set estado = 'aprobado', pago_id = p_pago_id where ref = p_ref;
        perform public.quitar_copias_web(p.id);
        return p.id;
      end if;
      -- El pedido se borró de la base: se busca otro igual y, si no hay, se vuelve a crear para no perder el pago.
    end if;

    -- El cliente pagó en la página un pedido que YA está en el panel (por ejemplo,
    -- le enviaste el link y volvió a armar el carrito): se paga ese, sin crear otro.
    if v.modo = 'real' then
      -- Dos pagos de la misma persona al mismo tiempo se atienden de a uno.
      perform pg_advisory_xact_lock(hashtext('pedido:' || right(regexp_replace(coalesce(d->>'telefono', ''), '\D', '', 'g'), 8)));
      v_id := public.pedido_gemelo(d, v.total, false);
      if v_id is not null then
        select * into p from public.pedidos where id = v_id and pago = 'pendiente' and pago_id = '' and estado <> 'cancelado' for update;
        if found then
          update public.pedidos
             set pago = 'pagado',
                 notas = btrim(notas || E'\n' || v_nota || E'\nSe unió a este pedido, que ya estaba en el panel: no se creó otro.' || public.datos_distintos(p, d), E'\n'),
                 telefono = case when telefono = '' then coalesce(d->>'telefono', '') else telefono end,
                 hora_entrega = coalesce(hora_entrega, nullif(d->>'hora', '')::time),
                 pago_pasarela = v.pasarela, pago_id = p_pago_id, pago_operacion = '', pago_estado = 'aprobado',
                 pago_devuelto = coalesce(p_devuelto, 0), pago_prueba = false,
                 web_revisado = case when origen = 'web' then false else web_revisado end
           where id = p.id;
          update public.pagos_web set estado = 'aprobado', pago_id = p_pago_id, pedido_id = p.id where ref = p_ref;
          if not v.enlace then
            insert into public.actividad (usuario, nombre, texto)
            select u.id, v_con, left('recibió el pago del pedido de ' || p.cliente, 160) || ': $' || replace(to_char(v.total, 'FM999,999,999'), ',', '.')
              from auth.users u where u.id = p.creado_por;
          end if;
          perform public.quitar_copias_web(p.id);
          return p.id;
        end if;
      end if;
    end if;
    if v.enlace then
      v_nota := v_nota || E'\nOJO: se pagó con un link, pero el pedido original ya no existe. Se creó de nuevo con sus datos.';
    end if;
    if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d->'items') = 'array' then d->'items' else '[]'::jsonb end) e where e->>'slug' ~ '^curso-[0-9]+$') then
      v_nota := v_nota || E'\nCURSO ONLINE: envía el PDF al cliente por WhatsApp dentro de 24 horas.';
    end if;
    if not public.solo_cursos(d->'items') and (d->>'fecha')::date <= (now() at time zone 'America/Santiago')::date + 1 then
      v_nota := v_nota || E'\nOJO: el pago se aprobó muy cerca de la fecha de entrega. Confírmala con el cliente.';
    end if;
    insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                                total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por,
                                items, cupon, descuento, costo_despacho, pago_pasarela, pago_id, pago_estado, pago_devuelto, pago_prueba, hora_entrega)
    values (d->>'cliente', d->>'telefono', case when v.modo = 'prueba' then 'PRUEBA · ' else '' end || (d->>'producto'), d->>'detalle',
            (d->>'fecha')::date, d->>'entrega', d->>'direccion', v.total, 0, 'pendiente', 'pagado', v_nota, 'web', false, false, null,
            d->'items', d->>'cupon', (d->>'descuento')::int, (d->>'costo_despacho')::int, v.pasarela, p_pago_id, 'aprobado', coalesce(p_devuelto, 0), v.modo = 'prueba', nullif(d->>'hora', '')::time)
    returning id into v_id;
    update public.pagos_web set estado = 'aprobado', pago_id = p_pago_id, pedido_id = v_id where ref = p_ref;
    return v_id;
  end if;

  -- 2) El cliente pagó dos veces lo mismo: se avisa en el pedido para devolver uno.
  if v.pago_id <> p_pago_id then
    -- datos.repetidos recuerda cuáles ya se avisaron (Mercado Pago repite los avisos).
    if p_estado = 'aprobado' and not coalesce(d->'repetidos', '[]'::jsonb) ? p_pago_id then
      update public.pagos_web set datos = d || jsonb_build_object('repetidos', coalesce(d->'repetidos', '[]'::jsonb) || to_jsonb(p_pago_id)) where ref = p_ref;
      update public.pedidos
         set notas = notas || E'\nOJO, PAGO REPETIDO: también se recibió otro pago. ' || v_op || '. Devuélvelo en ' || v_con || '.',
             web_revisado = false
       where id = v.pedido_id and position(p_pago_id in notas) = 0;
    end if;
    return v.pedido_id;
  end if;

  -- 3) Novedades del mismo pago: devolución, disputa o contracargo.
  if p_estado not in ('aprobado', 'devuelto', 'disputa', 'contracargo') then return v.pedido_id; end if;
  update public.pagos_web set estado = p_estado where ref = p_ref and estado <> p_estado;
  update public.pedidos
     set pago_estado   = p_estado,
         pago_devuelto = greatest(0, coalesce(p_devuelto, 0)),
         pago          = case when p_estado in ('devuelto', 'contracargo') then 'pendiente' when p_estado = 'aprobado' and pago_estado <> 'aprobado' then 'pagado' else pago end,
         web_revisado  = false
   where id = v.pedido_id and pago_id = p_pago_id and (pago_estado <> p_estado or pago_devuelto <> greatest(0, coalesce(p_devuelto, 0)));
  return v.pedido_id;
end $$;
revoke all on function public.aplicar_pago_web(uuid, text, text, int, int, text) from public, anon, authenticated;
grant execute on function public.aplicar_pago_web(uuid, text, text, int, int, text) to service_role;

-- Guarda el N.° de operación oficial de Mercado Pago y lo pone en el pedido y
-- en sus notas, en lugar del código interno de la orden.
create or replace function public.anotar_operacion(p_ref uuid, p_pago_id text, p_operacion text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_pedido bigint;
begin
  if p_operacion !~ '^[0-9]{6,20}$' or coalesce(p_pago_id, '') = '' then return; end if;
  update public.pagos_web set operacion = p_operacion where ref = p_ref and pago_id = p_pago_id and operacion <> p_operacion;
  select pedido_id into v_pedido from public.pagos_web where ref = p_ref;
  update public.pedidos
     set pago_operacion = case when pago_id = p_pago_id then p_operacion else pago_operacion end,
         notas = replace(replace(notas, 'Orden ' || p_pago_id, 'Operación Nº ' || p_operacion), p_pago_id, p_operacion)
   where id = v_pedido and pago_pasarela in ('', 'mercadopago')
     and ((pago_id = p_pago_id and pago_operacion <> p_operacion) or position(p_pago_id in notas) > 0);
end $$;
revoke all on function public.anotar_operacion(uuid, text, text) from public, anon, authenticated;
grant execute on function public.anotar_operacion(uuid, text, text) to service_role;

-- Primera venta con Mercado Pago (pedido 46): se corrige su N.° de operación.
do $$
declare f record;
begin
  for f in select w.ref, w.pago_id from public.pagos_web w join public.pedidos p on p.id = w.pedido_id
            where p.id = 46 and p.total = 1000 and p.pago_operacion = '' and p.pago_id = w.pago_id and p.pago_id like 'ORD01MB16HR4%' loop
    perform public.anotar_operacion(f.ref, f.pago_id, '196870513331');
  end loop;
end $$;

-- =====================================================================
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
