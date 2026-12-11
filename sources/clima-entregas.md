# Clima: entregas y registro operativo

Este documento registra preparación y evidencia, no certifica producción sin
comprobación fechada. Contrato en [Clima](clima.md).

| Entrega | Alcance | PR / SHA | Migraciones | Banderas | Verificación y estado |
|---|---|---|---|---|---|
| 1 | Neuquén, proveedor, caché, reglas y pantalla | [PR #116](https://github.com/RadikeCosa/family-utils/pull/116), producción `f9828e5401dce5e698ce09d0850f717766745968` | 0074_weather_forecast aplicada | WEATHER_ENABLED=true | Desplegado y habilitado; humo autenticado aprobado |
| 2 | Lugares familiares y selección personal | [PR #117](https://github.com/RadikeCosa/family-utils/pull/117), producción `a476738ddc6e5ee558cde641e48e8cf49243964d` | 0075_weather_family_places aplicada | WEATHER_ENABLED=true | Desplegado y habilitado; humo autenticado aprobado |
| 3 | Ubicación actual opcional | Pendiente | Sin migración prevista | WEATHER_GEOLOCATION_ENABLED=false | Pendiente |

## Preparación: 5 de diciembre de 2026

Trabajo aislado de la rama de temporizadores; no modifica sus archivos pendientes.
Datos de proveedor públicos, ensayos familiares exclusivamente ficticios.
Neuquén confirmado por catálogo 3843123. Probabilidades válidas 168/168.
Calibración real disponible 21/11–04/12: 6/14 días sobre 25/40; se conserva.
Ropa: mediana fija, justificada por tarde cálida del 28/10. JSON y procedencia
en `tests/fixtures/weather/README.md`.

### Pendientes

- Revisión estacional del viento: otra estación, 14 días completos, mismo criterio.
- Producción: antes de pedir autorización, registrar candidato, main vigente,
  suite completa, destino, migraciones, recuperación y evidencia privada sin secretos.
- Tras autorización: aplicar migración aditiva, publicar, humo con bandera autorizada,
  registrar fecha/hora de Argentina, PR/SHA, CI, despliegue y resultado.
- Si se autoriza solo despliegue, registrar «desplegado, bandera apagada» y mantener
  aquí el paso final de activación pendiente de autorización.

## Criterio de cierre por entrega

PR integrado, migración aplicada si corresponde, humo productivo con banderas en
estado autorizado, contrato/variables/proveedores actualizados, ramas propias
locales/remotas eliminadas y árbol limpio sin tocar trabajo ajeno. Sin permiso
productivo: preparado, pendiente de autorización; no terminado. La entrega 3 puede
ser descartada expresamente sin afectar las anteriores. Conservar publicaciones
anteriores como entradas fechadas, no reemplazarlas por afirmaciones actuales.

### Verificación local de entrega 1

PostgreSQL 18 exclusivo en loopback, base `champions_test`; migración aplicada y
65 hashes verificados. Tipos, lint y build aprobados durante preparación.
26 pruebas de reglas/caché/navegación, una integración de rutas y tres recorridos
móviles (Chromium iPhone/Android y WebKit iPhone) aprobados, sin omisiones.
Axe detectó enlaces de atribución sin subrayar: corregido y verificado.
WebKit se ensaya en imagen Playwright instalada porque al host le faltan libs.
La evidencia completa de CI y el SHA se registran en el PR antes de producción.

## Publicación de entrega 1: 6 de diciembre de 2026, 17:35 Argentina

Autorización explícita en el chat para migrar, integrar #116 y habilitar Clima.
Candidato `6db50fa66849ee309c532ac4e5470640a734ec7a`, main previo
`9e8c42b0ce77d6a78c7fe41f80549ac74e6886d6`.
[Suite completa previa](https://github.com/RadikeCosa/family-utils/actions/runs/47542570235):
1.008 pruebas aprobadas, sin omisiones. Control previo aprobado el 06/12/2026;
respaldo privado renovado y restaurado en PostgreSQL 18.7 aislado. No se utilizó
producción como fixture.

Destino: Neon `green-meadow-92440811`, rama `br-lucky-bird-b5jop51y`, `neondb`;
Vercel proyecto Family Utils. Migración `0074_weather_forecast` aplicada antes
del merge; 65 migraciones y hashes verificados, Neuquén sembrado confirmado.
SHA integrado/productivo `f9828e5401dce5e698ce09d0850f717766745968`.
[Despliegue READY](https://vercel.com/radikecosas-projects/family-utils/DFRkyr6gcXbKa9rYYmEgzmATS1b7).
`WEATHER_ENABLED=true` exclusivamente en producción; GPS permanece ausente/apagado.

Prueba humo sin sesión: `/api/weather` devuelve 401 y `/clima` redirige a
`/acceso` con respuesta privada no cacheable. Falta prueba autenticada del
pronóstico: el navegador integrado no tiene sesión. No se declara cerrado ese
paso. [CI completo posterior del main](https://github.com/RadikeCosa/family-utils/actions/runs/47698375687)
en curso al registrar esta entrada. Los resultados posteriores se añaden fechados.

Recuperación: rollback de Vercel al despliegue previo
`dpl_5MKGmKgyJsDE6LLfbxo9zBwtNyPz`, compatible con tablas aditivas, o apagar
`WEATHER_ENABLED` y redesplegar. No borrar tablas ni restaurar toda la base por
una incidencia de presentación. Las entregas 2 y 3 no están publicadas ni
autorizadas para producción.

### Prueba autenticada: 6 de diciembre de 2026, 17:38 Argentina

Sesión iniciada por la persona usuaria en el navegador integrado. Pronóstico
real de Neuquén cargado, siete días disponibles, consulta de hoy limitada a las
horas restantes y detalle del día siguiente comprobados. Se verificaron resumen
de precipitación en el séptimo día, episodios entre fechas, viento, ropa por
franjas y regreso a Hoy. Consulta exitosa conservada en caché a las 17:36.
No se agregaron familias ficticias ni se modificaron datos personales para el humo.
Rama propia `codex/clima-1` eliminada local y remotamente; copia aislada limpia.
El trabajo pendiente de temporizadores permanece intacto. Esta entrada resuelve
el pendiente de humo de la entrada de publicación anterior.

### Segundo control de entrega 1: 6 de diciembre de 2026, 18:01 Argentina

La suite completa de `main` posterior al merge terminó correctamente:
[CI 47698375687](https://github.com/RadikeCosa/family-utils/actions/runs/47698375687),
SHA `f9828e5401dce5e698ce09d0850f717766745968`. Resuelve el pendiente de
comprobación automática registrado a las 17:35. La primera entrega permanece
publicada y habilitada; las revisiones de las siguientes aún no están publicadas.

### Cierre de preparación de entrega 1

Se añadieron casos de medianoche (ocho días almacenados, siete visibles),
vencimiento local de 24 h sin conexión, episodios de varios días, probabilidad
vacía y cantidades pequeñas sin probabilidad. La pantalla se reinicia por
integrante y retira el pronóstico al perder acceso. Pruebas de reglas/caché y
preflight: 25 aprobadas. Recorridos móviles finales de la entrega 1 aprobados.

La suite completa local anterior a estos últimos ajustes aprobó todos los grupos
sin omisiones; no sustituye la suite completa del SHA candidato actualizado.
CI debe aprobar el candidato final y la ejecución manual previa a producción.

Recuperación preparada: respaldo privado restaurado con PostgreSQL 18.7 aislado;
no se usó producción como fixture. El código desplegado 9e8c42b funciona con el
esquema ampliado usando datos ficticios. Ensayo desde 64 migraciones con filas
ficticias existentes e históricas: ambas migraciones conservan datos y relaciones.
El control previo también reconoce versiones empaquetadas de pg_dump; se corrigió
su parser anterior y se cubrieron salidas upstream, Ubuntu y Debian.

## Preparación de entrega 2: 5 de diciembre de 2026

Migración aditiva `0075_weather_family_places`: vínculos, preferencias aisladas,
caché de búsqueda y límites persistentes. Neuquén se vincula idempotentemente a
familias existentes; trigger para nuevas familias. No modifica migraciones previas.
El PR se apila sobre la entrega 1; publicar después de ella y autorización propia.
Reversión al código anterior compatible; conservar tablas y caché.

Validación de entrega 2: migraciones y 66 hashes aprobados en PostgreSQL 18
aislado exclusivo; rutas reales comprueban aislamiento, rol, eliminación,
preferencias, límite de 20 bajo concurrencia y 429 del buscador. Seis recorridos
Chromium/WebKit con axe aprobados, incluida cancelación de búsqueda.

### Ampliación solicitada: 6 de diciembre de 2026

Se agregan Canals (Córdoba) y Córdoba capital como lugares iniciales junto a
Neuquén. IDs, coordenadas y zonas verificadas contra respuestas reales del
catálogo guardadas sin editar. La migración 0075 todavía no aplicada en producción
se amplía para sembrar los tres lugares en familias existentes y nuevas. La
migración 0074 publicada permanece intacta; selección inicial y retorno: Neuquén.

Revisión UX/UI: accesos directos a los tres lugares, resumen rápido y enlaces
a cada recomendación, cambios de ropa antes de sus detalles, explicación de
porcentajes/ráfagas y tabla horaria agrupada legible en teléfono. Confirmación
al quitar un lugar. Sin dependencias nuevas ni cambios en umbrales o proveedor.
Esta revisión invalida como candidato final la suite de `2c9a10c`; debe acreditar
su propio SHA actualizado antes de pedir autorización de publicación.

Verificación de esta ampliación: tipos, lint, build y 66 hashes de migración
aprobados. 23 pruebas de reglas/catálogo/rutas y seis recorridos móviles
Chromium/WebKit aprobados sin omisiones, con axe, teclado y capturas en 360,
390, 768, 1024 y 1440 px. La tabla horaria no requiere desplazamiento horizontal
en esas anchuras. Se verificó elegir Canals/Córdoba capital, persistir selección,
cancelar una eliminación y volver a Neuquén. Ensayo desde esquema 65 con familias
y tareas ficticias existentes e históricas: tres lugares por familia, trigger
para nuevas familias, idempotencia y aislamiento aprobados. Sin escrituras
productivas para esta ampliación.

## Publicación de entrega 2: 6 de diciembre de 2026, 19:12 Argentina

Autorización explícita en el chat para aplicar 0075 y publicar #117. Candidato
`62c61fb5a8682f6c47bb9610243c92272793bdf5`, main previo
`f9828e5401dce5e698ce09d0850f717766745968`.
[Suite completa previa](https://github.com/RadikeCosa/family-utils/actions/runs/47702096956):
1.014 pruebas aprobadas, sin fallos ni omisiones. Control requerido del PR también
aprobado. Preflight de solo lectura revalidado antes de aplicar la migración.
Respaldo privado restaurado en PostgreSQL 18.7 aislado; código anterior compatible
con esquema ampliado y ensayos sintéticos de conservación/concurrencia aprobados.

Destino: Neon `green-meadow-92440811`, rama `br-lucky-bird-b5jop51y`, `neondb`;
Vercel proyecto Family Utils. Migración 0075 aplicada antes del merge, 66 hashes
verificados y tres lugares presentes en todas las familias. SHA productivo
`a476738ddc6e5ee558cde641e48e8cf49243964d`.
[Despliegue READY](https://vercel.com/radikecosas-projects/family-utils/5kBkdAk5V71Cb4CrBBrMZrubJzWA).
WEATHER_ENABLED permanece true; no se habilita ubicación actual.

Humo autenticado: tres lugares visibles, pronósticos reales de Canals y Córdoba
capital con siete días, regreso a Neuquén y detalle horario/recomendaciones
verificados. Sin sesión, GET de lugares devuelve 401. Se restauró la navegación
que estaba abierta al terminar la prueba. No se crearon familias ni se quitaron
lugares reales. Rama `codex/clima-2` eliminada local y remotamente; copias limpias
sin tocar el trabajo de temporizadores. [CI posterior de main](https://github.com/RadikeCosa/family-utils/actions/runs/47708468180)
en curso al registrar la publicación; añadir resultado posterior fechado.

Recuperación: rollback a `dpl_DFRkyr6gcXbKa9rYYmEgzmATS1b7`, compatible con
el esquema aditivo, o apagar WEATHER_ENABLED y redesplegar; conservar tablas.

### Ajuste de interacción durante la publicación

La persona usuaria pidió un modo de elección más común: desplegable en lugar
de accesos directos. El seguimiento de la misma revisión UX cambia el control
por un select nativo visible. Conserva los tres lugares, preferencias y permisos;
«Agregar o administrar lugares» queda separado. Sin migración ni nuevas banderas.

## Preparación de revisión UX y presión: 11 de diciembre de 2026

Base `6be555beff6b6c1bbe4f3cf1cedd82dbeee9c6b8`: selector nativo existente;
sin presión ni `/clima/comparar`. Rama de trabajo `codex/clima-presion`.
Presión horaria opcional con degradación independiente, clasificación tras
redondear, resumen de Hoy y mediana futura, microleyendas neutras solo Hoy.
Filas horarias expandibles móviles, accesos rápidos en dos columnas y encabezado
compacto. Sin migraciones ni cambios de permisos, servicios o dependencias.

Estado: en preparación, pendiente de publicar. No se declara terminada hasta
PR integrado, despliegue autorizado y verificado, CI correcto y limpieza de ramas
propias sin tocar trabajo ajeno. Autorización explícita antes de integrar si el
merge publica automáticamente. Recuperación: despliegue anterior compatible;
conservar caché, tablas y configuración de lugares.

## Publicación UX y presión: 11 de diciembre de 2026, 13:17 Argentina

Publicación autorizada explícitamente para integrar [PR #125](https://github.com/RadikeCosa/family-utils/pull/125).
Candidato `3f91ebccfd3de445c3cbec32e41865f5eed77d9c`, main previo
`6be555beff6b6c1bbe4f3cf1cedd82dbeee9c6b8`, SHA integrado/productivo
`5b87b4f812de4720129bfbe1c08e6cb493664213`, mismo árbol de código que el candidato.
[CI manual completo previo](https://github.com/RadikeCosa/family-utils/actions/runs/48814218113):
1098 pruebas aprobadas, cero omisiones. Preflight code aprobado antes del merge.
Sin migraciones, dependencias ni nuevas activaciones.
[Despliegue READY](https://vercel.com/radikecosas-projects/family-utils/DndJFjUix5UMWN8sFDVK1Ro7oXkM),
dominio productivo asignado. [CI posterior de main](https://github.com/RadikeCosa/family-utils/actions/runs/48823025152);
el resultado final y limpieza se registran en el PR.

Humo autenticado: selector y presión real renovada, badge y descripción de Hoy,
mediana futura sin descripción, valores horarios, fila móvil expandible, acceso
a presión con foco y explicación comprobados; sin desbordamiento a 390 px.
Ciudad, URL y viewport originales restaurados. No se crearon fixtures productivos.
Sin sesión, API 401 y página 307 a acceso. Los registros antiguos sin presión
conservaban temporalmente los demás datos; eso motiva el ajuste siguiente.
Los logs mostraron un aviso SSL de pg-connection-string previo a esta entrega,
sin fallo funcional ni cambio de configuración. No fue necesario rollback.
Recuperación autorizada: `dpl_GABQytRa4NtmKTQQhWcYygTTJ3zN` (`6be555b`).

## Ajuste de claridad y carga de presión: preparación del 11 de diciembre de 2026

Revisión solicitada al probar la publicación: la ayuda y su utilidad no eran claras
y una caché antigua reciente podía ocultar presión hasta tres horas. La rama
`codex/clima-presion-claridad` añade una renovación única de ese formato antiguo,
conservando lease, exclusión concurrente, fallback y espera de cinco minutos.
Respuestas nuevas con null conservan la vigencia habitual, sin reconsultas continuas.

La explicación pasa a lenguaje meteorológico, hPa y rangos numéricos; elimina las
preguntas de bienestar. «Valor central del día» sustituye el rótulo técnico de
mediana y se explica en la ayuda. Ausencia de presión informa que los demás datos
siguen disponibles. Sin datos históricos, variación de tres horas, dependencias,
migraciones ni servicios nuevos. Estado: en preparación, pendiente de verificar
y autorizar la publicación del nuevo SHA; la autorización del PR #125 no publica
esta corrección automáticamente.
