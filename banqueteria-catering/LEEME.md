# Carpeta `banqueteria-catering/`

Página de **Banquetería / Catering** (guscake.cl/banqueteria-catering/). Tiene un **cotizador**: el cliente elige productos y cantidades, ve el total estimado y envía la cotización por WhatsApp con los datos del evento.

| Archivo | Qué contiene |
|---|---|
| `index.html` | La página (textos de la presentación y del cotizador). |
| `banqueteria.css` | Estilos de la página y del cotizador. |
| `cotizador.js` | El cotizador: lee la planilla, calcula el total y arma el mensaje de WhatsApp. |
| `banqueteria.csv` | Plantilla para crear la pestaña en la planilla de Google. |
| `img/` | **Fotos de la galería de esta sección** (`foto-1.jpg`, `foto-2.jpg`…). |

## Pestaña `banqueteria` de la planilla

**Cómo se calcula:** el cliente elige de a una unidad (cada « + » suma 1). Total = cantidad × `precio_unidad` de cada producto, sumado.

| Columna | Qué poner |
|---|---|
| `categoria` | Tipo de producto (`Clásicos`, `Premium`, `Mini dulces`…). Todos se muestran en una sola lista, en el orden de la planilla; la categoría no se ve en la página; en el mensaje de WhatsApp los de categoría `Premium` aparecen con "(línea premium)" (no escribas "premium" en el nombre). Al final de la lista se agrega sola una tarjeta "¿Buscas otro dulce?" que completa la última fila. |
| `producto` | Nombre que ve el cliente. |
| `descripcion` | Texto corto bajo el nombre (opcional). |
| `precio_unidad` | Valor de **una unidad**, sin puntos ni `$` (ej. `1200`). Vacío = "Precio por confirmar". |
| `disponible` | `si` o `no`. Con `no` el producto no aparece (sin borrarlo). |

- Las filas vacías y las que empiezan con `AYUDA` no aparecen en la página.
- Si la planilla no responde, la página usa la lista de respaldo de `cotizador.js` (`BANQ_RESPALDO`).
- El enlace CSV publicado de la pestaña va en `BANQ_SHEET_URL`, al inicio de `cotizador.js`.
- Ajustes rápidos (en `BANQ_AJUSTES`, al inicio de `cotizador.js`): número de WhatsApp y días mínimos de anticipación del evento (hoy: 3).
- La selección del cliente queda guardada en su navegador: si vuelve a la página, sigue ahí.

## Fotos de la galería (carpeta `img/`)

Las fotos que aparecen arriba del cotizador están en **`banqueteria-catering/img/`** y se llaman `foto-1.jpg`, `foto-2.jpg`, `foto-3.jpg`… La página las busca sola: no hay que tocar el código.

**Para agregar una foto:** pégala en esa carpeta con el número que sigue (si la última es `foto-3.jpg`, la nueva es `foto-4.jpg`) y sube el sitio a Vercel.

- Formatos: `.jpg`, `.jpeg`, `.png` o `.webp`. Las fotos HEIC del iPhone no sirven: conviértelas a JPG antes (al enviártelas por WhatsApp o correo suelen llegar ya en JPG).
- Nombre en minúsculas, con guion y sin espacios: `foto-4.jpg` ✔ · `Foto 4.jpg` ✘ · `foto4.jpg` ✘.
- Los números deben ser seguidos: si falta uno (por ejemplo, hay `foto-3` y `foto-5` pero no `foto-4`), la página se detiene en el que falta.
- El orden de los números es el orden en que aparecen.
- **Cambiar una foto:** reemplaza el archivo con el mismo nombre. **Quitar una:** bórrala y renumera las siguientes.
- Tamaño recomendado: horizontal (4:3), unos 1200 px de ancho y menos de 400 KB, para que la página cargue rápido.
- Con 3 fotos se muestran las 3 lado a lado; con 4 o más, la galería pasa a ser un carrusel con flechas que avanza solo.

## Fotos desde Google Drive (sin subir el sitio)

También puedes poner las fotos de la galería en Google Drive y pegarlas en la planilla; aparecen en la página sin volver a subir el sitio.

1. Sube la foto a Drive → clic derecho → **Compartir** → en « Acceso general » elige **Cualquier persona con el enlace** (Lector) → **Copiar enlace**.
2. En la pestaña `banqueteria` agrega (una sola vez) la columna **`foto_drive`** al final.
3. Por cada foto, una fila con `categoria` = **`Galería`** y el enlace en `foto_drive`. Las demás celdas pueden quedar vacías. El orden de las filas es el orden de las fotos. Con `disponible` = `no` la foto se oculta sin borrarla.

- La foto de la 1.ª fila `Galería` reemplaza a `foto-1` de la carpeta, la de la 2.ª a `foto-2`, y así. Las fotos de la carpeta sin reemplazo se siguen mostrando a continuación (para mostrar menos fotos, borra las sobrantes de la carpeta).
- **Respaldo:** si la foto N de Drive no carga, se muestra `img/foto-N` de la carpeta; si tampoco existe, esa foto se oculta.
- Google entrega la foto ya achicada (1400 px de ancho), así que el peso del archivo original no afecta mucho; igual conviene no subir fotos de más de 5 MB.
- Las filas `Galería` no aparecen como productos en el cotizador.
