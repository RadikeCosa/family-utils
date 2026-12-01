# Compras

## Uso y permisos

Todos los perfiles activos consultan las listas de su familia y pueden crear
listas. Si no se indica nombre, se guarda el nombre del perfil creador. Dueño
actual y creador original son independientes. El dueño elige editores por
perfil, renombra, archiva y restaura; archivar conserva permisos pero impide
modificar productos. Dueño y editores agregan, corrigen, quitan y marcan
productos; también pueden desmarcar todos con confirmación. Se permiten
productos repetidos y cantidades de texto libre.

Los administradores existentes pueden transferir propiedad a un perfil activo
indicando motivo; la operación elimina todos los editores anteriores. Archivar
un perfil no transfiere sus listas. La recuperación mantiene el perfil y sus
permisos entre dispositivos. Los enlaces funcionan solamente dentro de la
familia; no se agregan códigos ni acceso público.

Pendientes y comprados mantienen el orden original de incorporación, incluso
al desmarcar. El catálogo aprende el nombre vigente al marcar comprado,
normaliza espacios, mayúsculas y acentos para deduplicar y conserva la primera
forma escrita para mostrar. Todos los integrantes activos pueden ocultar y
restaurar sugerencias. Comprar nuevamente no reactiva una sugerencia oculta.

## Contratos

Todos los endpoints usan sesión y membresía activa, y se restringen a la familia.
Las mutaciones reciben JSON. `expectedVersion` es un entero tomado de la lectura
anterior. Versiones obsoletas devuelven 409, falta de permiso 403 y recursos
ajenos/inexistentes 404. Validaciones devuelven 400.

| Endpoint | Método y operación |
| --- | --- |
| `/api/shopping` | GET estado familiar, permisos, productos y catálogo; POST `{name?}` crea lista |
| `/api/shopping/:listId` | PATCH `{action: rename/archive/restore, name?, expectedVersion}` |
| `/api/shopping/:listId/editors` | PUT `{memberIds, expectedVersion}` reemplaza editores |
| `/api/shopping/:listId/transfer` | POST `{ownerMemberId, reason, expectedVersion}` |
| `/api/shopping/:listId/items` | POST `{name, brand?, quantity?}` |
| `/api/shopping/:listId/items/:itemId` | PATCH `{name, brand?, quantity?, expectedVersion}`; DELETE `{expectedVersion}` |
| `/api/shopping/:listId/items/:itemId/purchased` | PUT `{purchased: boolean}` |
| `/api/shopping/:listId/reset` | POST `{}` desmarca los comprados existentes al ejecutarse |
| `/api/shopping/suggestions/:suggestionId` | PATCH `{hidden: boolean, expectedVersion}` |

Nombre y marca de producto: hasta 160 caracteres; cantidad: hasta 100. Nombre
de lista: hasta 160; motivo de transferencia obligatorio: hasta 1.000.

Todas las escrituras bloquean familia y después lista, revalidan el perfil y el
dispositivo dentro de la transacción y escriben auditoría/revisión atómicamente.
La creación y el catálogo solo necesitan el bloqueo familiar. La versión de
contenido del producto es independiente del estado comprado; repetir el mismo
estado no genera auditoría ni revisión. Operaciones opuestas se serializan y
prevalece la última. Las ediciones concurrentes de distintos productos no
producen conflictos de versión entre sí.

La lectura usa una instantánea consistente. El ETag incluye familia, integrante,
revisión propia de compras y revisión familiar de acceso. Los 304 también
revalidan membresía. No hay caché compartida ni escritura offline. El refresco
se pausa tras dos minutos sin teclado, toque o clic, con pestaña oculta o sin
conexión; ocurre cada 30 segundos mientras hay actividad. Respuestas obsoletas
no reemplazan datos nuevos. Los conflictos y permisos revocados conservan
borradores en memoria hasta que se descarten o se abandone la página; no se
reenvían automáticamente.

## Migración y entrega

`0009_shopping_lists` agrega cuatro tablas y `families.shopping_revision`.
La migración se ensayó con conexión directa en una rama aislada de Neon,
comprobando integridad, segunda ejecución sin cambios y preservación de las 19
tablas existentes. Después se aplicó en producción y se verificaron el historial
de diez migraciones, el hash aplicado, las cuatro tablas nuevas y que no había
listas ni productos de compras creados por el despliegue. Las pruebas de rutas
usan PostgreSQL aislado; nunca ejecutar sus fixtures contra producción.

En una reversión, volver a la aplicación previa y conservar las tablas y
columnas aditivas. No restaurar un respaldo completo para revertir esta función.

Etapas de entrega: esquema/contratos; CRUD del dueño; comprado/archivo/reutilización;
colaboración/transferencia; sugerencias; refresco y pulido. Cada etapa depende de
la migración, y permisos y versiones deben existir desde el primer endpoint.

## Verificación y medición pendiente de uso real

Las pruebas de rutas usan dos conexiones reales para verificar ambos órdenes de
revocación y escritura, además de archivo de perfil. Playwright cubre iPhone y
Android, conflictos con borrador, red fallida, respuestas atrasadas, permisos,
archivo, catálogo, accesibilidad y pausa/reanudación del polling.

Presupuesto estático por GET con membresía válida, sin contar consultas de
Better Auth ni BEGIN/COMMIT: tres SELECT para un 304 (contexto de miembro,
revalidación y revisión); ocho SELECT para respuesta completa con listas
(los tres anteriores más perfiles, listas, productos, editores y catálogo).
Sin listas, se omiten las consultas a productos y editores.

Medición local del 2026-10-10 con PostgreSQL 18, una lista, un producto y sesión
vigente: la respuesta 200 ejecutó **10 SELECT + BEGIN/COMMIT** y la respuesta
304 ejecutó **5 SELECT + BEGIN/COMMIT**, incluyendo Better Auth. Se contaron
sentencias del servidor con un `application_name` exclusivo y logging temporal
solo en el contenedor aislado; la configuración de logs se restauró después.
Estos conteos no representan latencia ni cómputo medido en Neon.

Con cuatro dispositivos continuamente activos, el polling genera como máximo
8 solicitudes por minuto, 480 por hora de actividad conjunta. No extrapolar
24 horas de actividad diaria: la pausa por inactividad es parte del presupuesto.
Las acciones propias y los eventos de regreso/conexión agregan solicitudes.

El plan inicial pedía siete días antes y después del piloto. La ventana previa
no se registró y no puede reconstruirse como una línea base medida. El
[issue #10](https://github.com/RadikeCosa/family-utils/issues/10) define la
medición desde el **18 de octubre de 2026**, sus fuentes y criterio de cierre.
Si el historial no alcanza, observar del 18/10 al 25/10 y revisar el 25/10,
registrando cobertura real y huecos. Toda proyección mensual con pocos días es
preliminar; los totales de la plataforma no prueban incrementos causados por
Compras. No habilitar consumo pago.

El ensayo, el despliegue y las mediciones de uso real se registran con fecha y
resultados en las secciones siguientes. La validación operativa sigue abierta
hasta completar una medición de siete días y su proyección mensual.

## Antecedentes históricos de la entrega

Las secciones del 10/10 describen ese momento. El estado vigente y los recursos
conservados se registran en el cierre del 12/10, más abajo. Los antecedentes
se preservan aunque se retiren las ramas que los originaron.

### Ensayo en Neon — 2026-10-10

Se comprobó la base configurada mediante una transacción explícita de solo
lectura: PostgreSQL 18.6, migraciones `0000` a `0008_meal_planner` aplicadas
y coincidentes con los archivos del repositorio, y ninguna tabla de compras.
Esta fue la comprobación inicial, anterior a la publicación.

La integración de Neon permitió confirmar el proyecto `family-utils`
(`green-meadow-92440811`), PostgreSQL 18 y plan `free_v3`. Desde su rama
`production` (`br-lucky-bird-b5jop51y`) se creó
`shopping-migration-test-2026-10-10` (`br-fragrant-surf-b54zr3qy`), aislada y no
predeterminada, con cómputo mínimo y máximo de 0,25 CU. Se conservó el tiempo de
suspensión del servicio, porque este plan no permite modificarlo.

Se aplicó `0009_shopping_lists` mediante Drizzle y conexión directa a la rama
temporal. Antes y después se compararon conteos y resúmenes del contenido de las
19 tablas existentes, conservando las columnas originales: ninguna fila cambió.
Se comprobaron las cuatro tablas nuevas y la revisión inicial de familias en
cero. Una segunda ejecución conservó datos e historial de diez migraciones sin
reaplicar cambios. `.env.local` conservó su contenido original.

La comprobación inicial de producción confirmó nueve migraciones y ninguna tabla
de compras antes del despliegue.

La primera ejecución de pruebas de rutas agotó el límite local de 90 segundos
por la latencia remota. Se agregó `FAMILY_UTILS_TEST_TIMEOUT_MS` para ampliar el
límite del recorrido en Neon, manteniendo 90 segundos por defecto. La repetición
usó 300000 ms y la conexión agrupada de la rama temporal, igual que la aplicación.
Pasaron **9 pruebas, sin fallos ni omisiones**, en 181,8 segundos: creación,
aislamiento familiar, editores, productos repetidos y campos opcionales,
conflictos de contenido, marcado idempotente, ETag privado, sugerencias ocultas
y restauración, ambos órdenes de revocación contra escritura, ambos órdenes de
archivo de perfil contra escritura, archivo/restauración de listas y
transferencia administrativa con motivo y revocación de permisos anteriores.
Las comprobaciones de concurrencia usaron conexiones independientes y esperaron
bloqueos reales de PostgreSQL. También pasó lint tras ajustar el límite de prueba.

El ensayo de migración y contratos quedó validado. La rama temporal sigue
disponible para revisión y puede retirarse después de cerrar la vista previa
usando la herramienta de administración de Neon, verificando la rama antes de
confirmar su eliminación. La publicación y la medición de uso real se registran
en la sección de despliegue.

### Preparación de publicación — 2026-10-10

La vista previa del [PR #8](https://github.com/RadikeCosa/family-utils/pull/8)
usaba credenciales exclusivas de
la rama temporal, sin acceso a producción. Conservó la protección de Vercel;
el enlace temporal autorizado para verificación no se registra en el repositorio.

Durante la preparación local se especificó `DATABASE_URL`, pero el comando de
migración utiliza `DATABASE_URL_UNPOOLED`. Esto aplicó la migración aditiva a
producción antes del orden previsto. La comprobación posterior de solo lectura
confirmó diez migraciones, el hash correcto de `0009_shopping_lists`, las cuatro
tablas nuevas y cero listas y productos. No se ejecutaron fixtures en producción.
La aplicación de producción seguía en la versión anterior en ese momento.

Se corrigió el aislamiento de identidades de accesibilidad: cada fixture utiliza
una dirección reservada para pruebas distinta para no compartir el límite de
acceso de Better Auth entre pruebas rápidas. Lint, tipos y las dos pruebas de
accesibilidad locales pasaron con PostgreSQL aislado y todas las conexiones
explícitas.

### Publicación — 2026-10-10

El PR [#8](https://github.com/RadikeCosa/family-utils/pull/8) se incorporó a
`main` después de que CI, Vercel Preview y GitGuardian aprobaran. Commit de
incorporación: `df4982d159c567888d002b418049a5ca744719f2`. El despliegue de
producción `dpl_42LZvjRhfyQq7qDtQtTWBx7hazub` quedó `READY` con ese mismo SHA.
La aplicación está publicada en
[family-utils-umber.vercel.app](https://family-utils-umber.vercel.app); la
portada enlaza Compras y `/compras` dirige a acceso a visitantes sin sesión.

La vista previa de rama se verificó con credenciales exclusivas de ensayo y un
enlace privado temporal autorizado. El recorrido confirmó sesión, creación de
una lista con nombre por defecto, campos opcionales, compra persistida y
aprendizaje de sugerencias. Los datos temporales de prueba se eliminaron. La
protección de la aplicación productiva no se desactivó.

Durante la preparación de la publicación, un error al seleccionar la variable
de conexión hizo que la migración llegara a producción antes del orden previsto.
Se comprobó después, mediante consultas de solo lectura, el historial de diez
migraciones, el hash de `0009_shopping_lists`, las cuatro tablas nuevas y cero
listas y productos. No se ejecutaron fixtures ni se insertaron datos de prueba
en producción. La migración ya había pasado el ensayo directo en Neon, con
preservación de datos en la rama clonada.

## Estado operativo y orden del repositorio — 2026-10-12

### Versión comprobada

Comprobación cerrada a las **13:53 ART (16:53 UTC)**. Es una instantánea previa
a incorporar este PR documental, no una promesa de que producción nunca cambie.

| Comprobación | Evidencia y resultado |
| --- | --- |
| Producción frente a main remoto | Despliegue activo `dpl_EvWXKV9UoWJoVDn9GSs2wzkL3p2n`, READY; SHA `13b6bea1892b7a4b81afe26f341e5351e4eab2f5`, igual a `origin/main`. Creado el 10/10 a las 16:40:19 ART y listo a las 16:40:56. No se promovió ni desplegó manualmente. |
| Incorporación de Compras | [PR #8](https://github.com/RadikeCosa/family-utils/pull/8), integración [df4982d](https://github.com/RadikeCosa/family-utils/commit/df4982d159c567888d002b418049a5ca744719f2). El extremo `36056de9546f799fa459ba854e29b732a4f74269` es ancestro de main. |
| Incorporación documental | [PR #9](https://github.com/RadikeCosa/family-utils/pull/9), integración [13b6bea](https://github.com/RadikeCosa/family-utils/commit/13b6bea1892b7a4b81afe26f341e5351e4eab2f5). El extremo `66f82d590e98742df89f691615958d782600b396` es ancestro de main. |
| Migraciones productivas | Diez hashes coincidentes, desde `0000` hasta `0009`. Hash SHA-256 de `0009`: `91302db67d5b152a856ebd92b1fa13f444eaff6bd26adf2258ad4255ef2ccd8d`. Las cuatro tablas, `families.shopping_revision`, columnas, índices y restricciones coinciden con la migración. |
| Lecturas de la base | SQL Editor, PostgreSQL 18.6. El editor conecta con `neondb_owner`; no es un rol lector. Se ejecutaron exclusivamente los bloques de consulta aprobados individualmente, con `BEGIN READ ONLY`, comprobación de `transaction_read_only=on` y `ROLLBACK`. El intento de `SET LOCAL ROLE family_utils_backup_reader` fue rechazado y revertido. No se cambiaron permisos. |
| Acceso a Compras | Portada pública 200 con enlace a Compras; `/compras` redirige 307 a acceso sin sesión. Existe actividad guardada en las tablas productivas. El recorrido autenticado se verificó durante la entrega del 10/10; no se repitió con una sesión familiar el 12/10. No se crearon fixtures ni datos de prueba productivos. |
| Respaldo | Última ejecución diaria revisada: [38232273766](https://github.com/RadikeCosa/family-utils-backups/actions/runs/38232273766), exitosa el 12/10, con restauración aislada. El enlace requiere acceso al repositorio privado. |

### Limpieza realizada y recursos conservados

El usuario aprobó la limpieza identificada, condicionada a las comprobaciones.
Se retiraron **solo las ramas locales** `codex/listas-compras` y
`codex/documentar-publicacion-compras` con borrado normal, después de comprobar
su incorporación y la ausencia de PR abiertos como origen o destino. Sus commits,
PR y documentación permanecen disponibles. No se necesitó borrado forzado.

Ramas locales al preparar este documento: `main` y `codex/orden-repo`.
Ramas remotas conservadas: `main`, las dos ramas históricas indicadas y la rama
documental de este PR cuando se publique. El checkout de main no se modificó.

**No se retiraron recursos externos.** El conector disponible de Vercel permite
inspeccionarlos, pero no expone su borrado; la consola web requiere sesión.
Mientras sus vistas previas estén disponibles, se conservan las ramas remotas,
la rama de ensayo de Neon y su rol. El cierre externo sigue pendiente: no se
considera completado por haber documentado sus pasos.

Inventario exacto de retiro pendiente, dentro del proyecto Vercel `family-utils`
(`prj_SYvr9uLiDCRbuOLyZjNLVaVKn9bO`):

| Recurso | Identificador o nombre | Estado |
| --- | --- | --- |
| Preview documental del PR #9 | `dpl_B4ouA8C6LbNhjRJ727HtxTQyTado` | READY, conservado |
| Preview de Compras del PR #8 | `dpl_HRr4rHvchGfYrgyTzac7u4wqna8q` | READY, conservado |
| Ensayo de Compras, target staging | `dpl_BF4cnVmVnD2TLMyUAQvdw83snMnD` | READY, conservado |
| Preview anterior de Compras | `dpl_s7FJ4XWHK6TzHaxF4Ubme66ddk43` | READY, conservado |
| Alias documental | `family-utils-git-codex-documentar-p-8a120a-radikecosas-projects.vercel.app` | Conservado |
| Alias Compras | `family-utils-git-codex-listas-compras-radikecosas-projects.vercel.app` | Conservado |
| Variables Preview exclusivas de Compras | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `CODE_PEPPER`, `BETTER_AUTH_URL`, limitadas a `codex/listas-compras` | Conservadas; no publicar sus valores |
| Rama Neon de ensayo | `shopping-migration-test-2026-10-10` / `br-fragrant-surf-b54zr3qy` | Conservada; sin ramas hijas entre las tres existentes |
| Rol Neon exclusivo del ensayo | `shopping_preview_20261010` | Conservado; ausente de producción |
| Ramas Git remotas | `codex/listas-compras`, `codex/documentar-publicacion-compras` | Incorporadas, conservadas hasta cerrar Preview |

Se preservan producción (`br-lucky-bird-b5jop51y`), `family-utils-preview`,
los otros despliegues no relacionados y los roles productivos.

La comparación de 23 tablas por huellas encontró diferencias en cinco tablas.
La clasificación posterior por identidad y columnas mostró:

- `families`: mismo registro, revisiones y fecha anteriores en ensayo.
- `task_occurrences`: mismos registros; versiones anteriores a completarlas en
  producción, sin diferencias de título, descripción o responsables originales.
- `session`: mismas identidades; fechas de renovación y vencimiento anteriores.
- `code_rate_limits` y `rateLimit`: contadores técnicos antiguos y contadores
  exclusivos del ensayo. No contienen contenido familiar que deba migrarse.
- Las cuatro tablas de Compras están vacías en ensayo. No se detectó contenido
  familiar exclusivo que rescatar. Las lecturas fueron sucesivas entre ramas,
  no una instantánea atómica compartida; repetir la comprobación si hay actividad
  posterior del ensayo antes de retirarlo.

Las credenciales locales inspeccionadas apuntan a producción; no se encontraron
referencias locales activas al ensayo. El repositorio de la app y sus entornos
no tienen secretos de Actions. El respaldo privado usa un secreto `DATABASE_URL`
actualizado el 29/09, anterior a la creación del rol de ensayo; su workflow está
activo y el respaldo funciona. La consola confirma un rol productivo separado
`family_utils_backup_reader`. El valor del secreto de GitHub no es recuperable:
no se afirma haber inspeccionado su cadena ni se modificó para comprobarla.

El retiro externo se realiza en un único lote cuando el acceso esté disponible:

1. Revalidar producción, dependencias y PR abiertos. La medición usa producción;
   no depende de estos recursos de ensayo. Cualquier comprobación incompleta
   bloquea el recurso afectado.
2. Retirar las cuatro variables exclusivas de Preview, conservando evidencia
   sin secretos; retirar los cuatro despliegues y los dos alias. Confirmar que
   sus URLs ya no ofrecen la aplicación y que no queda Preview de esas ramas.
3. Con la vista previa cerrada, confirmar el retiro específico del rol y rama
   de Neon antes del borrado irreversible. No tocar producción ni respaldo.
4. Retirar las dos ramas Git remotas incorporadas y conservar esta documentación
   como antecedente histórico. Actualizar este inventario con fecha y resultado.

### Medición desde el 18 de octubre

Seguimiento único: [issue #10](https://github.com/RadikeCosa/family-utils/issues/10).
Permanece abierto hasta registrar período, fuentes, cobertura, resultados,
limitaciones y proyección preliminar frente a cuotas gratuitas.

| Fuente | Plan confirmado | Ventana y disponibilidad |
| --- | --- | --- |
| Vercel | Hobby, confirmado por el contexto Git del conector el 12/10 | [Observability](https://vercel.com/docs/observability/observability-plus#limitations): 12 h; logs de ejecución: 1 h. Sin Plus hay restricciones de desglose por ruta y latencia. [Query](https://vercel.com/docs/query) editable requiere Plus. La consulta de prueba del conector devolvió 400; no prueba ausencia de actividad. Granularidad y acceso efectivo por métrica pendientes de revisar en consola. |
| Neon | Free, confirmado en consola el 12/10 | [Monitoring](https://github.com/neondatabase/website/blob/main/content/docs/introduction/plans.md): 1 día. La consola ofrece 1/3/6/12 h, un día y Custom; algunos gráficos tienen disponibilidad parcial. Granularidad y consultas/consumo facturable pendientes. La restauración de seis horas es otra retención. |

La ventana prospectiva propuesta es **18/10 00:00 a 25/10 00:00 ART**, con
revisión el **25/10/2026**. Capturas cada seis horas sirven solo para fuentes
accesibles con retención suficiente; los logs de una hora necesitan intervalos
menores a una hora para cobertura continua. No hay automatización de capturas
instalada. No sumar ventanas solapadas ni convertir huecos en ceros.

Medir solicitudes/304 de Compras, consultas y CU-h de Neon, invocaciones y
duración de funciones; distinguir métricas por utilidad de totales del proyecto.
Si el plan gratuito no permite una métrica, mantenerla pendiente con fecha y
próximo paso en el issue. No crear una línea base ficticia ni atribuir incrementos
sin evidencia. No se habilitaron servicios pagos ni se instrumentó la app.

### Estrategia para las próximas ramas

`main` es la base estable. Cada cambio usa una rama corta `codex/…` creada desde
main actualizado y se incorpora por PR con CI correcto. Separar cambios de
esquema de publicación cuando corresponda y verificar expresamente el destino
de la migración. Retirar la rama incorporada al cerrar sus dependencias Preview;
los antecedentes se enlazan por PR y commits, no por URLs de ramas temporales.

Este cierre cambia únicamente documentación y referencias locales. La nueva
utilidad familiar todavía no tiene requisitos, contratos ni esquema definidos.
Los retiros externos y la medición futura quedan explícitos; no se confunden
con funcionalidades terminadas.

## Cantidades estructuradas — entrega 1

Esta sección describe el cambio preparado; no acredita publicación en producción.
La migración aditiva `0072_shopping_quantities` conserva cantidades anteriores sin
interpretarlas y agrega columnas tipadas opcionales. `quantitySpec` tiene versión
1 y modalidades `unit`, `measure` y `container`. Las medidas decimales viajan como
cadenas: punto o coma de entrada, punto canónico, sin miles/exponentes ni redondeo.
`numeric(12,3)` admite valores positivos hasta 999999999.999; unidades/envases
exigen enteros, máximo 999999999. El contenido de un envase es opcional, con valor
y unidad juntos. La cantidad de envases puede faltar: “frasco de 450 g” no implica
un frasco. Bulto cerrado no admite contenido interior en esta entrega.

El servidor genera `quantity` al cambiar la estructura y guarda ese texto literal.
Ni lectura, edición de marca/nombre ni reenvío idéntico lo regeneran. POST/PATCH de
productos admiten `quantitySpec`; omitirlo conserva una estructura anterior si el
texto reenviado coincide exactamente con el persistido, antes de recortar espacios.
Cambiar ese texto desde el contrato anterior devuelve 409. Para reemplazar por
texto libre se exige `quantitySpec:null`. Sin cambios efectivos no se incrementan
versión, revisión ni auditoría. El guard SQL bloquea escritores anteriores que
cambien únicamente texto dejando la estructura intacta; CHECK valida la estructura.
El servidor de envío v1 de Recetas preserva estructuras y rechaza reemplazos con
`REVIEW_CHANGED`. No cambia huellas, tokens, ingredientes, Menús ni estado comprado.
No hay conversiones de unidades, suma ni fusión de filas.

La descripción usa español: “1 litro”, “2 litros”, “1 paquete”, “3 paquetes”, con
coma decimal y símbolos g/kg/ml invariantes. La marca sigue siendo opcional.
Variantes y el editor de envío estructurado desde Recetas pertenecen a entregas
posteriores, con sus propios PR y migraciones.

Recuperación: configurar `SHOPPING_QUANTITY_EDITOR_ENABLED=false` y publicar el
mismo servidor compatible. Se oculta el editor; las filas estructuradas conservan
su texto y pueden cambiar nombre/marca o comprado. No eliminar columnas ni datos.
El código anterior funciona con las columnas nuevas para datos antiguos y lecturas
compatibles; no usarlo para reemplazar cantidades estructuradas (el guard lo
impide). La recuperación preferida conserva el servidor de esta entrega.

Antes de producción: revalidar destino y mayor de PostgreSQL, respaldo/restauración,
hashes y prefijo de migraciones; ensayar en base local aislada con datos ficticios,
ejecutar CI completo del candidato y preflight, y solicitar autorización concreta.
Aplicar solo la migración pendiente autorizada antes de publicar aplicación. Ante
un fallo, detener los pasos siguientes. La migración no requiere backfill.
Consulta de solo lectura del 30/11/2026: producción Neon informó PostgreSQL 18.7;
el ensayo usa PostgreSQL 18. Confirmar nuevamente antes de la entrega.

La entrega 2 agregará variantes (tabla, identidad única, aprendizaje y ocultación);
la 3, editor en el envío desde Recetas y huellas versionadas. Cada una tendrá PR,
ensayo y autorización propia; esta entrega funciona sin ambas.

Comprobaciones locales de la entrega 1 (30/11/2026): seis reglas unitarias,
ensayo de migración con datos previos y guard SQL, 37 pruebas de rutas de
Compras/Recetas/Menús, y 28 recorridos móviles de Compras/Menús (26 existentes
más dos nuevos, sin reintentos tras corregir el selector del control en el test).
La copia del código anterior `0d1fb0a` compiló y aprobó sus 23 pruebas de rutas de
Compras/Recetas contra el esquema ampliado. Las instalaciones de las cuatro skills
se verificaron contra el lock del proyecto, sin reemplazar copias personales.
Estos resultados no sustituyen CI completa del SHA candidato ni autorización.

## Presentaciones compradas — entrega 2

La entrega 2 se integró por el [PR #111](https://github.com/RadikeCosa/family-utils/pull/111)
y se publicó en producción con autorización expresa, SHA
`1af6e54a4eaec9b90af5dbb188dc125f6aa0d6ae`. La migración aditiva
`0073_shopping_variants` agrega el catálogo familiar de presentaciones.
No interpreta cantidades de texto ni aprende de compras históricas. La tabla
nueva no modifica listas, productos, sugerencias existentes, Recetas ni Menús.

Al pasar una fila a comprado se aprende únicamente si su cantidad tiene modalidad
`container`. Se guarda producto, marca y contenido opcional por envase; nunca el
número comprado. Unidad, medidas sueltas, cantidad ausente y texto libre no generan
variantes. El nombre sigue aprendiéndose en el catálogo anterior como hasta ahora.
Aprendizaje, compra, auditoría y revisión se confirman en la misma transacción.
Una falla al aprender revierte toda la compra. Repetir comprado sin cambio es no-op.

Identidad: familia + `normalize_name_v1(producto)` +
`coalesce(normalize_name_v1(marca),'')` + envase + contenido/unidad opcionales.
Las claves se generan en PostgreSQL con la función v1 existente; el cliente no
reimplementa la normalización. El índice único usa centinelas inequívocos para
contenido ausente; `ON CONFLICT DO NOTHING` conserva la primera presentación y
sus ocultaciones al recomprar o comprar concurrentemente. `500 g` y `0,5 kg`
son distintas. No hay conversiones, sumas ni fusión de filas.

`GET /api/shopping` añade `variants` y `variantsEnabled`. Cada variante incluye
`id,name,brand,presentation,hidden,productHidden,version`; `presentation` es una
cantidad estructurada de envase versión 1 con `amount:null`. El ETag incorpora
el estado del control de Variantes para invalidar lecturas al apagarlo.
`GET /api/shopping/variants?name=...` devuelve solo variantes visibles del producto
normalizado dentro de la familia activa, con `Cache-Control: private, no-store`.
`PATCH /api/shopping/variants/:id` recibe `{hidden,expectedVersion}`. Todos los
integrantes activos pueden ocultar/restaurar, igual que las sugerencias existentes.
Se mantienen bloqueo familiar, versión, auditoría y revisión; recursos de otras
familias devuelven 404. La FK compuesta impide asociar una variante con una
sugerencia de otra familia. La base sigue siendo Neon con autorización en servidor;
no se incorpora Supabase ni una vía directa desde el navegador a PostgreSQL.

La selección de una presentación es explícita: carga marca y envase y deja la
cantidad sin indicar. La cantidad original comprada no se reutiliza. Se puede
continuar cargando manualmente si falla la consulta, y se conservan los borradores.
Respuestas atrasadas se abortan y no reemplazan la consulta vigente; al cambiar de
perfil el selector se reinicia. La gestión permite ocultar una variante puntual.
Ocultar el producto oculta efectivamente todas; restaurarlo conserva ocultaciones
individuales. Comprar de nuevo no restaura ninguna ocultación.

Recuperación: `SHOPPING_VARIANTS_ENABLED=false` desactiva aprendizaje y selección,
conservando tabla y datos. El nombre del producto continúa aprendiéndose al comprar.
La cantidad estructurada y los permisos siguen funcionando. El servidor anterior
(entrega 1, `cf5d098`) aprobó sus 25 pruebas de rutas de Compras/Recetas sobre
el esquema ampliado, sin depender de la tabla nueva. Antes de migrar,
revalidar destino/hashes, respaldo restaurable, CI completa, preflight y autorización
final de esta entrega. La integración estructurada del envío desde Recetas y las
huellas v2 quedan para la entrega 3.


### Verificación local de la entrega 2

PostgreSQL local 18.6: ensayo aditivo `0072 → 0073` con datos ficticios,
conservación de filas anteriores, identidad concurrente y restricciones aprobados.
La suite de Compras aprobó 13 pruebas, incluidas compra/aprendizaje atómicos,
aislamiento entre familias y recuperación con Variantes desactivadas. Las 14
pruebas móviles de Compras aprobaron en iPhone y Android, incluida selección
explícita sin recuperar cantidad anterior, ocultación individual, accesibilidad
y conservación del borrador cuando falla la consulta. Reglas unitarias, tipos,
lint, compilación y comprobaciones de metadatos/skills aprobados. La CI del PR y
el preflight del SHA final siguen siendo condiciones previas a producción.

### Cierre publicado de la entrega 1

La entrega 1 se integró por el [PR #110](https://github.com/RadikeCosa/family-utils/pull/110),
con autorización expresa. La migración aditiva `0072` se aplicó antes del merge;
se conservaron las filas y cantidades anteriores sin backfill. Producción quedó
en `4b44327b5c072903f3cc19f35bf85c1301f4b661`. La
[CI de main](https://github.com/RadikeCosa/family-utils/actions/runs/46504716042)
terminó correctamente. Se comprobaron respuesta pública y protección de Compras,
Recetas y Menús sin sesión. Los recorridos autenticados se verificaron en local y
CI con datos ficticios; no se realizaron escrituras de prueba en producción.


### Publicación de la entrega 2

La [CI del PR](https://github.com/RadikeCosa/family-utils/actions/runs/46530199372)
aprobó 877 pruebas, sin fallos ni omisiones, para el candidato `9d0b036` y la base
`4b44327`. Se contrastaron por API el candidato, la base vigente y el digest del
artefacto. El preflight de esquema y la restauración de un respaldo consistente
aprobaron antes de aplicar 0073. PostgreSQL productivo 18.7 y ensayo local 18.6
coinciden en versión mayor. La restauración portátil conservó el dump original;
no acredita una restauración nativa de Neon.

Tras aplicar 0073 se verificaron 64 hashes de migración, identidad única activa,
restricciones validadas, tabla nueva vacía y conservación de compras/sugerencias.
El control operativo inicial contó también las restricciones NOT NULL que
PostgreSQL 18 registra separadamente; se detuvo el merge hasta completar una
verificación de lectura por nombre/tipo. No se repitió ni cambió la migración.

Vercel sirve el SHA integrado en el alias de producción. Se comprobaron respuesta
pública y protección sin sesión de Compras, Variantes, Recetas y Menús; sin
escrituras de prueba productivas. Los recorridos autenticados se verificaron en
local/CI con datos ficticios. La
[CI posterior de main](https://github.com/RadikeCosa/family-utils/actions/runs/46572259073)
es un control adicional para cerrar la entrega; no sustituye la evidencia previa.
