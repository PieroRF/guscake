-- =====================================================================
-- ADMINISTRACIÓN GUSCAKE · Base de datos de la sección privada
--
-- Cómo usarlo: en Supabase → SQL Editor → New query → pega TODO este
-- archivo → Run. Se puede volver a ejecutar sin perder datos.
--
-- Perfiles:
--   admin      → todo, más el panel de control y la gestión de usuarios.
--   pastelero  → pedidos, mapa, gastos, costos, ajustes e inventario de la vitrina.
-- Una persona sin perfil activo no puede leer ni escribir nada.
-- =====================================================================

-- ---------- Perfiles (uno por usuario de Supabase Auth) ----------
create table if not exists public.perfiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  nombre     text not null default '',
  telefono   text not null default '',
  rol        text not null default 'pastelero' check (rol in ('admin', 'pastelero')),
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

-- Gastos operativos propios de una receta (vacío = el % general de Ajustes).
alter table public.recetas add column if not exists gastos_pct numeric;

-- ---------- Inventario: productos de la vitrina de guscake.cl ----------
create table if not exists public.productos (
  id           bigint generated always as identity primary key,
  slug         text    not null unique,          -- identificador para el carrito (p1, p2…)
  nombre       text    not null,
  descripcion  text    not null default '',
  categoria    text    not null check (categoria ~ '^[a-z0-9-]{1,40}
  opciones     jsonb   not null default '[]'::jsonb,  -- [{"label":"Torta 10 porciones","price":25500}, …]
  etiqueta     text    not null default '',      -- Destacado, Nuevo, Agotado, Edición limitada, Por encargo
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
alter table public.productos add constraint productos_categoria_formato check (categoria ~ '^[a-z0-9-]{1,40}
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
),  -- tortas, tartas… o una categoría nueva
  opciones     jsonb   not null default '[]'::jsonb,  -- [{"label":"Torta 10 porciones","price":25500}, …]
  etiqueta     text    not null default '',      -- Destacado, Nuevo, Agotado, Edición limitada, Por encargo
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
);
create table if not exists public.categorias (
  slug         text primary key check (slug ~ '^[a-z0-9-]{1,40}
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
),  -- tortas, tartas… o una categoría nueva
  opciones     jsonb   not null default '[]'::jsonb,  -- [{"label":"Torta 10 porciones","price":25500}, …]
  etiqueta     text    not null default '',      -- Destacado, Nuevo, Agotado, Edición limitada, Por encargo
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
),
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
),  -- tortas, tartas… o una categoría nueva
  opciones     jsonb   not null default '[]'::jsonb,  -- [{"label":"Torta 10 porciones","price":25500}, …]
  etiqueta     text    not null default '',      -- Destacado, Nuevo, Agotado, Edición limitada, Por encargo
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

-- Ajustes del cálculo: los define el propio pastelero (cualquier usuario activo).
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
-- Una fila por pestaña: avisos (ventana emergente), arma_torta (opciones y
-- precios de «Arma tu torta») y banqueteria (cotizador y galería). «filas»
-- guarda la lista con las mismas columnas que tenía la planilla.
create table if not exists public.contenido (
  clave        text primary key check (clave in ('avisos', 'arma_torta', 'banqueteria')),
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

-- Tablas de trabajo: cualquier usuario ACTIVO (admin o pastelero).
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
-- El carrito, «Arma tu torta» y el cotizador de banquetería registran el
-- pedido aquí (además del WhatsApp). Llegan como «Pendiente» y marcados como
-- nuevos hasta que alguien del equipo los revisa.
alter table public.pedidos add column if not exists origen text not null default 'panel';
alter table public.pedidos drop constraint if exists pedidos_origen_check;
alter table public.pedidos add constraint pedidos_origen_check check (origen in ('panel', 'web'));
alter table public.pedidos add column if not exists web_revisado  boolean not null default true;
alter table public.pedidos add column if not exists web_notificado boolean not null default true;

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
  -- Límites contra el abuso
  if (select count(*) from public.pedidos where origen = 'web' and creado > now() - interval '1 hour') >= 40 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  if v_tel <> '' and (select count(*) from public.pedidos where origen = 'web' and telefono = v_tel and creado > now() - interval '10 minutes') >= 3 then
    raise exception 'Demasiados pedidos en poco tiempo.' using errcode = '54000';
  end if;
  -- Si la persona pulsa dos veces el botón, no se duplica.
  select id into v_id from public.pedidos
   where origen = 'web' and cliente = v_cliente and producto = v_producto and fecha_entrega = v_fecha
     and creado > now() - interval '15 minutes'
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.pedidos (cliente, telefono, producto, detalle, fecha_entrega, entrega, direccion,
                              total, abono, estado, pago, notas, origen, web_revisado, web_notificado, creado_por)
  values (v_cliente, v_tel, v_producto, v_detalle, v_fecha, v_entrega, case when v_entrega = 'delivery' then v_dir else '' end,
          v_total, 0, 'pendiente', 'pendiente', v_notas, 'web', false, false, null)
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
-- PRIMER ADMINISTRADOR
-- Después de crear tu usuario en Authentication → Users, ejecuta esta
-- línea (con tu correo) en una consulta nueva:
--
--   update public.perfiles set rol = 'admin', activo = true where email = 'TU_CORREO@ejemplo.com';
--
-- (El editor SQL de Supabase tiene permisos de administrador, por eso
-- puede hacerlo aunque el panel no lo permita.)
-- =====================================================================
