# Clima: entregas y registro operativo

Este documento registra preparación y evidencia, no certifica producción sin
comprobación fechada. Contrato en [Clima](clima.md).

| Entrega | Alcance | PR / SHA | Migraciones | Banderas | Verificación y estado |
|---|---|---|---|---|---|
| 1 | Neuquén, proveedor, caché, reglas y pantalla | [PR #116](https://github.com/RadikeCosa/family-utils/pull/116), producción `f9828e5401dce5e698ce09d0850f717766745968` | 0074_weather_forecast aplicada | WEATHER_ENABLED=true | Desplegado y habilitado; humo autenticado aprobado |
| 2 | Lugares familiares y selección personal | [PR #117](https://github.com/RadikeCosa/family-utils/pull/117), seguimiento [#119](https://github.com/RadikeCosa/family-utils/pull/119), producción `70e299ff8a350e8262a261f3b7300f091e0fdd88` | 0075_weather_family_places aplicada | WEATHER_ENABLED=true | Desplegado y habilitado; humo autenticado aprobado |
| 3 | Ubicación actual opcional | [PR #118](https://github.com/RadikeCosa/family-utils/pull/118) | Sin migración | WEATHER_GEOLOCATION_ENABLED=false | Preparado; CI final en curso; no publicado |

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

## Preparación de entrega 3: 5 de diciembre de 2026

Sin migración. GPS detrás de WEATHER_GEOLOCATION_ENABLED=false, independiente.
Cotejo estricto y elección manual; no se habilita nombre+país porque no se dispone
de diez respuestas legítimas del proveedor inverso. Catálogos reales de Open-Meteo
sí registrados; pendiente comparación empírica según contrato.
Revisión de términos y uso gratuito documentada en contrato. CSP local acotada al
origen oficial; comprobar encabezados efectivos del despliegue antes de publicar.
Reversión: apagar bandera GPS y redesplegar; Clima/lugares permanecen operativos.

Verificación de entrega 3: 20 pruebas de reglas/caché/lugares/GPS aprobadas;
rutas reales y nueve recorridos de navegador aprobados en la presentación
unificada, con axe y capturas en 360, 390, 768, 1024 y 1440 px. Recorridos GPS
también aprobados en presentación anterior. Timeout tardío de WebKit corregido
y verificado: una respuesta posterior a cinco segundos se descarta.

### Estado de los candidatos finales

Los tres PR están preparados y sin cambios pendientes en sus copias aisladas.
Las banderas permanecen apagadas por defecto. Publicación, migraciones y
activaciones siguen pendientes de autorización explícita; no se considera cierre
productivo. Antes de integrar cada PR apilado, actualizar su base a main vigente
y acreditar la suite completa sobre ese candidato. El paso final autorizado y el
humo se registran en una entrada fechada posterior, conservando esta preparación.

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

## Segundo control de entrega 2: 6 de diciembre de 2026, 19:34 Argentina

[CI completo de main 47708468180](https://github.com/RadikeCosa/family-utils/actions/runs/47708468180)
aprobado para `a476738ddc6e5ee558cde641e48e8cf49243964d`. Resuelve el
pendiente del registro de publicación de las 19:12; se conserva esa evidencia.

## Seguimiento del selector: 6 de diciembre de 2026, 19:50 Argentina

[PR #119](https://github.com/RadikeCosa/family-utils/pull/119) integrado tras la
autorización explícita del chat para publicarlo. El intento anterior fue rechazado
por revisión automática por requerir autorización separada; no se usaron otras
vías. La nueva autorización precedió al merge.

Candidato `03ab6c05e83452c601174c82f47d37b1ae37766c`, main previo
`a476738ddc6e5ee558cde641e48e8cf49243964d`.
[Suite completa previa](https://github.com/RadikeCosa/family-utils/actions/runs/47709406664):
1.014 pruebas aprobadas sin fallos ni omisiones.
[CI requerido del PR](https://github.com/RadikeCosa/family-utils/actions/runs/47709403621)
aprobado; preflight code revalidado antes del merge. Sin migración ni cambios de
banderas: WEATHER_ENABLED=true, ubicación actual no publicada.

SHA productivo `70e299ff8a350e8262a261f3b7300f091e0fdd88`.
[Despliegue READY](https://vercel.com/radikecosas-projects/family-utils/76VpqUD2PHWX2UeTVh73ZcZJ8Nu6).
Humo autenticado aprobado: select nativo visible sin abrir una sección, tres
opciones iniciales, pronósticos reales de Canals y Córdoba capital, persistencia
al recargar y restauración de lugar/fecha originales. No se agregaron ni quitaron
lugares reales para probar. Captura privada del selector en producción.
Rama `codex/clima-selector` eliminada local y remotamente; copias limpias,
trabajo pendiente de temporizadores preservado.

[CI posterior de main](https://github.com/RadikeCosa/family-utils/actions/runs/47712202048)
en curso al registrar este seguimiento. Recuperación: rollback a
`dpl_5kBkdAk5V71Cb4CrBBrMZrubJzWA`, sin restaurar datos ni retirar tablas.
La entrega 3 sigue preparada y sin autorización de publicación.
