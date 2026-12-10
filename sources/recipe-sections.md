# Recetas con secciones propias

## Contrato

Cada receta conserva sus campos generales y una parte Principal implícita. Puede
agregar hasta 20 secciones propias, ordenadas, sin referencias a otras recetas.
Cada sección tiene UUID estable, nombre obligatorio de hasta 160 caracteres y
preparación opcional. Los ingredientes sin sección pertenecen a Principal.

La consulta y el editor muestran cada parte abierta, con ingredientes y preparación
juntos. Principal permanece primero. Las otras partes se pueden renombrar, subir,
bajar o quitar. Quitar una parte con contenido requiere confirmación y afecta
solamente el borrador hasta guardar. Los ingredientes pueden moverse entre partes
sin cambiar UUID ni cantidad. No hay anidamiento, escalado ni sincronización.

Las recetas existentes conservan sus ingredientes, preparación y presentación.
No se interpreta ni divide el texto anterior. Una parte puede estar incompleta.
Se mantienen 100 ingredientes y 20.000 caracteres de preparación como máximos
**totales** por receta. Rendimiento, notas y etiquetas siguen siendo generales.

## API, versiones y Compras

Los GET de ficha agregan `sections: [{id,name,preparation}]`. La lista única
`ingredients` agrega `sectionId` únicamente cuando hay asociación. POST/PATCH
aceptan estos campos; el orden de `sections` es el orden visible. El editor nuevo
envía `sectionsVersion: 1`, una declaración explícita que el GET no devuelve. `sections: []`
elimina las secciones si los ingredientes se quitan o se reasignan a Principal en
el mismo guardado. Omitir campos conserva sus valores.

La escritura valida identidades, relaciones, límites combinados y pertenencia
familiar dentro de la transacción existente. La versión, ETag, auditoría y copia
del borrador incluyen las secciones. Sin cambios no aumenta versión.

Crear o modificar partes de una receta dividida exige `sectionsVersion: 1` y
el conjunto de `sections`; de lo contrario devuelve 409 `SECTIONS_REQUIRED`.
Esto incluye clientes antiguos que devuelvan campos desconocidos por accidente. Así los clientes anteriores no
eliminan asociaciones silenciosamente. Los cambios de metadatos desde Menús y
las acciones de ocultar/restaurar conservan todas las partes.

Compras comienza con todos los ingredientes seleccionados y permite seleccionar
partes completas o filas individuales. La selección parcial tiene estado mixto
accesible. Se respeta orden Principal → secciones y luego el orden de ingredientes
por parte. Las partes sin ingredientes no ofrecen selección. No se avanza vacío.
La revisión muestra la parte como contexto, sin anexarla al nombre del producto.
Se conservan repetidos y el protocolo de confirmación/idempotencia actual.
Las copias enviadas a Compras no cambian al editar la receta. Menús sigue usando
el plato completo, sin crear selecciones nuevas por cada sección.

## Referencias y diseño

Comparación de estructura de contenido, consultada el 09/12/2026:

- [RecipeTin Eats](https://www.recipetineats.com/lasagna/): partes nombradas para las salsas y el armado.
- [Good Food](https://www.bbcgoodfood.com/recipes/classic-italian-lasagne): ingredientes agrupados por salsa y método general.
- [Paprika 3](https://paprikaapp.com/help/v3/ios/): encabezados de ingredientes y enlaces entre recetas; los enlaces quedan fuera de esta entrega.

Se eligieron secciones propias y lectura completa por parte con el usuario. La
maqueta móvil previa se revisó con contenido ficticio. No se incorporan el diseño
comercial, publicidad, cuentas ni funciones adicionales de esas referencias.

## Entrega y recuperación

La migración aditiva `0077_recipe_sections` agrega una tabla y una referencia
nullable a ingredientes. No reescribe el contenido existente. Conserva las claves
compuestas de familia y receta. No se agregan dependencias, servicios o endpoints.

La rama `codex/recipe-sections-compat` contiene esquema, lectura de las partes
y escritor compatible, sin el editor de creación ni selección por partes. Es la
versión de recuperación: conserva y permite consultar los datos nuevos y rechaza
las sustituciones antiguas incompatibles. El siguiente commit agrega el editor.
Antes de habilitarlo se debe certificar y preparar un despliegue recuperable del
candidato compatible; nunca restaurar directamente un escritor previo a esta entrega.

Antes de producir: confirmar main/candidato, suite completa exacta, historial y
hashes de migraciones, destino, respaldo/restauración y ensayo local con datos
ficticios. Solicitar autorización explícita que enumere migración, despliegue y
recuperación. Aplicar esquema expandido antes del código que lo consulta. Mantener
el esquema y los datos si se revierte el despliegue. No aplicar un down destructivo.

La vista previa autenticada requiere una base aislada y ficticia. No conectarla a
producción ni aprovisionar servicios con costo automáticamente. Registrar cualquier
limitación de la vista previa y verificar el recorrido móvil antes del cierre.

## Verificación

Las regresiones están registradas en las suites existentes de Recetas del catálogo:
`src/lib/recipes/rules.test.ts`, `tests/postgres-recipes-migrations.integration.test.mjs`,
`tests/recipes-routes.integration.mjs` y `tests/e2e/recipes.spec.ts`.
Cubren identidad, agrupación, límites, conservación, FK entre recetas/familias,
versiones, auditoría, clientes previos, envío parcial, edición, foco, cancelación,
conflictos, vista móvil y axe. La auditoría de dos snapshots máximos conserva el
presupuesto de 650 KB. La evidencia automatizada no acredita publicación ni una
sesión manual real con lector de pantalla.
