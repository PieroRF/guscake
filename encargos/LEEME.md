# Carpeta `encargos/`

Página de **Encargos** del sitio (guscake.cl/encargos/). Tiene dos secciones:

1. **Pedidos especiales**: formulario que llega por Formspree.
2. **Arma tu torta**: configurador paso a paso que envía la torta por WhatsApp.

| Archivo | Qué contiene |
|---|---|
| `index.html` | La página (textos de ambas secciones). |
| `encargos.css` | Estilos de la página y del configurador. |
| `encargos.js` | Menú, formulario de pedidos especiales y transiciones. |
| `arma-tu-torta.js` | El configurador: lee la planilla, dibuja la torta, calcula el precio y arma el mensaje de WhatsApp. |
| `arma_tu_torta.csv` | Plantilla para crear la pestaña en la planilla de Google. |

## Pestaña `arma_tu_torta` de la planilla

**Cómo se calcula el precio**

> **Precio final = `precio_base` del tamaño + `precio_extra` del bizcocho + `precio_extra` del relleno + `precio_extra` de la cobertura**
>
> Ejemplo: 10 porciones (26.500) + Red velvet (1.000) + Manjar nuez (1.000) + Ganache bitter (1.500) = **30.000**

Columnas (la primera fila lleva estos nombres):

| Columna | Qué poner |
|---|---|
| `paso` | `Tamaño`, `Bizcocho`, `Relleno` o `Cobertura`. |
| `opcion` | Nombre que ve el cliente (ej. *Manjar nuez*). |
| `descripcion` | Texto corto bajo el nombre (opcional). |
| `precio_base` | **Solo en Tamaño**: lo que cuesta la torta de ese tamaño con las opciones sin costo extra. |
| `precio_extra` | **Solo en Bizcocho, Relleno y Cobertura**: lo que se suma si el cliente elige esa opción. `0` = sin costo extra. |
| `disponible` | `si` o `no`. Con `no` la opción no aparece (sin borrarla). |
| `color` | Opcional, color del dibujo en formato `#RRGGBB`. Si queda vacío se elige solo según el nombre. |

- Las filas vacías y las filas que empiezan con `AYUDA` no aparecen en la página: sirven para ordenar y explicar.
- Las secciones **Tamaño, Bizcocho, Relleno y Cobertura** deben tener al menos una opción disponible; si alguna queda vacía, la página usa la lista de respaldo de `arma-tu-torta.js`.
- El precio se muestra recién cuando el cliente completa tamaño, bizcocho, relleno, cobertura y fecha.
- Opcional: si agregas una columna `multiplicador` en las filas de Tamaño (ej. `1.5`), los precios extra se multiplican por ese número en ese tamaño. Sin esa columna, el precio extra es el mismo para todos los tamaños.
- El enlace CSV publicado de la pestaña va en `ARMA_TORTA_SHEET_URL`, al inicio de `arma-tu-torta.js`.
