## Mapa anual del Diario

Día por día muestra semanas en columnas y días en filas, con selección de año
civil. El resumen anual agrega duraciones de sesiones realizadas y no archivadas.
Los colores conservan los tramos de 15, 30 y 60 minutos. Los descansos tienen
un patrón propio y los días futuros un borde punteado. El detalle conserva la
duración y las acciones del día seleccionado.

GET /api/training/summary?year=YYYY devuelve los días del año, el primer año
con anotaciones y el contexto habitual. La consulta semanal sigue disponible.
Los enlaces a fechas de años anteriores permiten consultar su historial.

# Rediseño del calendario y registro diario

El calendario mensual muestra cuadros compactos con el tiempo acumulado de
actividades realizadas y no archivadas. Los tramos son hasta 15, 30, 60 minutos
y más de 60. Los tiempos conocidos se suman en segundos y se muestran redondeados
hacia arriba a minutos. `~` indica suma parcial y «Sin tiempo» indica que ninguna
actividad realizada tiene duración. El descanso se identifica con D.

Con el Diario y el formulario habilitados, se puede registrar actividad o descanso
para hoy y fechas anteriores del mes. El descanso requiere un día sin anotaciones
activas. Registrar actividad sobre un descanso requiere confirmación y archiva
el descanso en la misma transacción. Se conserva el historial. Planificar se retira
de esta vista.

El resumen semanal agrega durationSeconds, durationSessions y rest a cada día.
POST entries con action=record-day admite fecha, tipo, actividad y referencia
versionada al descanso a reemplazar cuando corresponda. Usa las claves de operación
existentes. Los contratos anteriores siguen disponibles.

## Temporizador en construcción

La pestaña Temporizador y sus enlaces anteriores muestran «En construcción» con
regreso al Diario. La ejecución, biblioteca, recuperación y observaciones del
temporizador dejan de montarse en la interfaz. El Cronómetro se retira de la navegación.
Se conservan las API, los datos y las migraciones existentes.

## Cronómetro retirado

La pestaña y sus enlaces dejan de abrir el Cronómetro. Temporizador muestra
«En construcción». Los registros del Diario se conservan.

# Diario personal de entrenamiento (contrato 3)

> El Temporizador muestra «En construcción» también después de la transición.
> Estado actual del reinicio: después de la transición, Diario muestra únicamente
> el mes calendario en curso, en consulta. Resumen, Registrar
> actividad, Anotar descanso y Planificar entrenamiento muestran «En construcción».
> Las secciones posteriores que describen formularios o ejecución son antecedentes;
> no habilitan esas funciones en esta etapa. No se alteran API, permisos, migraciones
> ni registros históricos. Antes de la transición se conserva la presentación antigua.

## Consulta mensual

Semanas de lunes a domingo, celdas de al menos 44 px y selección inicial de hoy.
Solo se muestra el mes actual de la zona familiar; enlaces a otras fechas vuelven
al día actual con aviso. Al cambiar el día o volver a la app se actualiza la lectura.
Se reutilizan los agregados semanales completos, sin paginación, para contar solo
entrenamientos realizados. Descansos realizados tienen indicador propio, incluso
si coinciden con actividad; planes pendientes y no realizados no aumentan intensidad.
La cantidad, leyenda y etiqueta accesible complementan el color. Los días futuros
se distinguen y permiten consultar planes. Una semana fallida se muestra como
indisponible, nunca como actividad cero; carga, error y reintento son explícitos.

El día muestra entradas activas en todos sus estados, con paginación y detalle
completo de consulta. Se excluyen archivadas igual que en el resumen. Los detalles
archivados, ajenos/inexistentes o fuera del mes vuelven al Diario con aviso genérico.
No se montan editores, recuperación de formularios, temporizadores ni estadísticas;
los enlaces anteriores no activan escrituras. Los tres botones de acciones abren
vistas en construcción con regreso a Diario. Autenticación y su mantenimiento de
sesión siguen vigentes; las lecturas no escriben ni materializan datos del dominio.

Verificación: paquete específico de hasta 120 s según `sources/verification.md`;
además, `training-diary.spec.ts` debe aprobar separadamente en todos sus proyectos
sobre el SHA candidato antes de autorizar publicación, con duración informada.


## Estado de la entrega

Implementación aditiva detrás de `TRAINING_DIARY_ENABLED=false`. No se activa
al desplegar ni al cambiar esa variable. No aplicar ni activar automáticamente
en producción. Los ensayos usan exclusivamente PostgreSQL local sintético.

El diario es privado del integrante, incluidos búsqueda, resumen, cursores,
operaciones y formularios recuperables. La zona horaria es la familiar. Las fechas
son DATE civiles entre 1900-01-01 y 2200-12-31, sin conversión al migrar.

## Contratos y estados

El contrato 1 requiere origen y métricas; el 2 permite métricas NULL bajo sus
banderas anteriores. Ambos mantienen sus tablas/validadores originales. El 3
requiere `X-Training-Contract: 3` y usa `training_entries`.

Entrada: `{ date, kind: "training"|"rest", plan, result,
disposition: "open"|"skipped", sourceRoutineId }`. Plan/resultado son NULL o
`{ title?, text?, blocks?, durationSeconds?, effort? }`. Descanso acepta `{}` y
no admite bloques/métricas. Entrenamiento exige título, texto o bloques válidos.
No se permiten dos NULL. El resultado no puede estar en el futuro.

La presencia de resultado implica realizado. Sin resultado, `skipped` implica
omisión manual; de otro modo, fecha anterior a hoy implica no realizado derivado,
y hoy/futuro implica planificado. Archivo es independiente y se excluye del
resumen. Los estados derivados nunca modifican versión ni generan auditoría.

El día informa conteos por tipo/estado. Prioridad: entrenamiento no realizado,
planificado, realizado; descanso no realizado, planificado, realizado; vacío.
Un descanso activo por fecha puede coexistir con entrenamientos. Copiar, mover y
restaurar respetan su unicidad con error REST_ALREADY_EXISTS sin cambios parciales.

## API

- GET `/api/training/entries?date=YYYY-MM-DD&archived=false&limit=20&cursor=…`.
- POST `/api/training/entries`: `{ input, operationKey }`.
- POST copia: `{ action:"copy", sourceId, content:"plan"|"result", date, operationKey }`.
- GET `/api/training/entries/[id]`: detalle completo.
- PATCH: `{ action:"edit", input, version, operationKey }` o
  `{ action:"result", content, version, operationKey }`.
- PATCH acciones `skip`, `archive`, `restore`: `{ action, version, operationKey }`.
- PATCH reprogramar: `{ action:"reschedule", date, version, operationKey }`.
- POST `/api/training/search`: `{ query, archived?, limit?, cursor? }`.
- GET `/api/training/summary?weekStart=YYYY-MM-DD` (lunes).

Respuestas con contexto `{ today, timeZone, serverNow, nextDayAt, writable }`.
Listado con `{ items, nextCursor, revision }`; detalle/escritura con `{ item }`.
Listados contienen extractos sin bloques; detalle contiene plan/resultado completos.

Orden `date DESC,id DESC`; páginas de 20, máximo 50. Cursor ligado a propietario,
familia, filtros, búsqueda, hoy y revisión. LIST_CHANGED (409) exige volver a la
primera página conservando lo mostrado. Resumen agrupado de la semana, sin N+1.

Texto 2000 caracteres y título 120 por contenido; hasta 20 bloques, 30 ejercicios
por bloque, límites numéricos anteriores. Cuerpo 512 KiB. Hasta 100 entradas activas
por fecha; creación, cambio de fecha y restauración se serializan por propietario.
La migración conserva el historial existente aunque ya supere el cupo.

Operaciones UUID por propietario, con hash canónico y confirmación transaccional.
Se consultan antes del control de versión. La misma clave/contenido confirma el
intento original y devuelve el estado actual; distinta huella: OPERATION_CONFLICT.
Retención sin TTL mientras existan los datos del perfil, incluidas entradas
archivadas. Solo metadatos, nunca copias de textos. Ante respuesta perdida se
congela el intento. Conflictos de versión conservan el borrador hasta revisar la
versión actual o descartarlo explícitamente.

Reprogramar mantiene identidad, incrementa versión y audita fechas; solo hacia
hoy/futuro sin resultado. Plan futuro exige reprogramación antes de registrar
resultado. Corregir resultado conserva plan. Copia muestra origen/vista previa y
siempre produce un plan nuevo. Las rutinas y su FK compuesta con ON DELETE RESTRICT
se conservan; editar una entrada vinculada conserva `sourceRoutineId`.

## Interfaz de rutinas retirada

Después de la transición, el Diario ya no ofrece una sección/gestor de Plantillas
ni un selector de rutinas al planificar o registrar actividad. Un enlace antiguo
con `seccion=plantillas` se normaliza a la vista Diario. Los registros, rutinas,
vínculos y endpoints no se borran. `/api/training/routines` permanece disponible,
aunque el Diario nuevo no lo usa. Hay una diferencia heredada para
`/api/training/sessions`: desde la transición sus lecturas y escrituras responden
`CLIENT_UPDATE_REQUIRED` (409), según el contrato de convivencia; los registros
creados antes por esa API quedan disponibles y editables en el Diario. Mantener
esta respuesta es necesario para dirigir al cliente viejo a la fuente actual.
Antes de la transición sigue disponible la pantalla antigua como compatibilidad.

## Convivencia y transición

La migración 0067 no altera SQL/hashes anteriores. Instala validación, índices,
revisiones por sentencia, operaciones, tabla singleton y triggers. La carga y la
instalación se realizan bajo bloqueo de `training_sessions` en una transacción.
Fechas fuera de rango abortan la migración completa sin corregir datos.

Antes de la transición, INSERT/UPDATE de sesiones se reflejan transaccionalmente
en entradas realizadas, con misma identidad, versión y contenido, sin crear planes.
El archivo de sesiones antiguas no existe; archivar rutinas no cambia sesiones.
No hay sincronización inversa.

`training_diary_transition()` toma un bloqueo exclusivo sobre la marca; los
escritores antiguos toman bloqueo compartido. Espera a sus commits y verifica
correspondencia antes de fijar transitioned_at. La ejecución se reserva al rol
migrador; no está otorgada a PUBLIC. Después se bloquean escrituras antiguas
también desde conexiones anteriores mediante el trigger P3001.

Orden de publicación:

1. Verificar migraciones/hashes y respaldo cifrado/restaurado; ensayar con datos
   sintéticos. Verificar ACL y permisos de respaldo para las cuatro tablas nuevas.
2. Aplicar 0067 mediante conexión directa; desplegar versión compatible en todas
   las instancias con bandera apagada. La app antigua sigue operativa.
3. Completar ensayos aislados de diario, rendimiento y navegador. Revisar también
   logs del proveedor/telemetría: la prueba local no certifica servicios externos.
4. Configurar TRAINING_DIARY_ENABLED=true. Antes de la marca sigue sirviéndose
   la app antigua; el cambio de variable no ejecuta transición.
5. Ejecutar explícitamente con conexión directa del migrador:

   ```sh
   npm run training:diary:transition -- --activate --confirm-compatible-deploy --confirm-backup --confirm-observability --confirm-performance
   ```

   El script exige la bandera y DATABASE_URL_UNPOOLED explícitas; no carga .env.

Después de la marca, contratos 1/2 reciben CLIENT_UPDATE_REQUIRED para sesiones.
No hay recarga automática ni pérdida del formulario. La reversión permitida es
esta versión compatible con la bandera apagada: conserva lector por fecha,
detalle y búsqueda de todos los tipos; deniega escrituras nuevas y antiguas. No
volver al binario original, que no conoce descanso/plan/sesiones sin rutina.
No revertir destructivamente el esquema ni borrar la marca.

Si hay rol de aplicación distinto al migrador: otorgar SELECT sobre estado,
SELECT/INSERT/UPDATE sobre entradas y revisiones, SELECT/INSERT sobre operaciones,
permisos de auditoría existentes y ejecución de funciones de validación/proyección.
Mantener revocado el acceso directo de PUBLIC/anon/authenticated. El rol de respaldo
necesita SELECT en las cuatro tablas y las funciones deben incluirse en pg_dump.

## Formularios y búsqueda privada

Única excepción a no persistir borradores: «Conservar y actualizar» en el editor
anterior. `sessionStorage`, clave por familia/integrante/formulario, caducidad
absoluta de 30 minutos, sin renovación. Se elimina al guardar, descartar, vencer,
salir o cambiar perfil; BroadcastChannel comunica cambios a otras pestañas.
Recuperación con acción explícita y verificación de identidad. Almacenamiento
bloqueado: conservar formulario y pedir copiar. No hay localStorage ni escritura
offline. Una pestaña del binario previo no puede adquirir esta recuperación:
copiar datos antes de actualizar. El navegador puede restaurar una sesión cerrada.

La búsqueda vive en `#q=…` y se envía en cuerpo POST; nunca en ?q=. Recientes y
orígenes guardados descartan fragmentos. No registrar cuerpos, términos ni cursores.
Proyección normalizada `normalize_name_v1` y GIN trigramas, 3–200 caracteres;
fragmento literal, sin operadores. Se incluyen textos y nombres de bloques y
ejercicios en ambos contenidos, no solo el extracto. Archivadas excluidas salvo
filtro explícito. Si falla rendimiento, agregar btree_gin multicolumna y volver a
medir; si sigue fallando, subir mínimo a cinco y actualizar contrato/UI/pruebas.

## Verificación reproducible

La conexión de pruebas debe ser local y terminar en `_test`. Las suites del diario
crean y eliminan bases propias con migraciones completas; nunca fijan la marca en
la base suministrada ni consultan producción.

```sh
npm run build
npm run test:training:diary
TRAINING_DIARY_PERFORMANCE=1 npm run test:training:diary
npm run test:training:diary:e2e
npm run lint
npm run typecheck
npm run db:check
```

Todas requieren FAMILY_UTILS_TEST_DATABASE_URL para las comprobaciones reales.
Rendimiento se mide por HTTP, incluyendo autenticación y respuesta, 25 muestras
por consulta con 100000 entradas sintéticas; p95 <=500 ms. Evidencia en
`test-results-training-diary/performance.json`. Capturas, trazas y accesibilidad en
`test-results-training-diary/browser`. No versionar datos familiares ni credenciales.

## Evidencia local — 10/11/2026

- Compilación de producción, tipos, lint, `db:check`, `drizzle-kit check` y
  comprobación de espacios del diff satisfactorios.
- 185 pruebas generales y ocho comprobaciones de rutas anteriores satisfactorias.
- 18 comprobaciones específicas del diario, incluida migración sobre historial
  existente, aborto transaccional por fechas fuera de rango, bloqueo concurrente
  de transición, privacidad entre familias/integrantes/administradores,
  idempotencia y reversión en modo consulta.
- 15 recorridos nuevos de navegador en Chromium móvil/escritorio y WebKit móvil,
  más seis recorridos anteriores en iPhone/Android. Incluyen axe, revisión de
  capturas, formularios conservados al actualizar, respuesta perdida, cambio de
  día con editor abierto, dispositivo en Asia/Tokyo, lector anterior, conflictos
  y conservación de omisiones manuales al corregir un plan.
- PostgreSQL 18 local, 100000 entradas sintéticas más contenido con 20 bloques y
  30 ejercicios por bloque en plan y resultado. p95 HTTP: resumen 11,5 ms, día
  11,4 ms, búsqueda común de tres caracteres 76,7 ms, búsqueda selectiva 17,6 ms,
  búsqueda en contenido máximo 15,4 ms. 25 muestras por consulta, sin necesitar
  aumentar el mínimo de búsqueda ni agregar índices multicolumna.
- Los ensayos no aplican migraciones, banderas ni transición en producción.
  Permanecen pendientes para publicar: ensayo/respaldo del destino, permisos
  efectivos y auditoría de registros/telemetría del proveedor, según el cierre
  operativo anterior. Las confirmaciones del script no sustituyen esas pruebas.

## Registro de actividad y horarios (0068)

`TRAINING_ACTIVITY_FORM_ENABLED=false` incorpora la API y el editor compatibles
sin habilitar el formulario nuevo. Con la bandera en `true` y el diario habilitado,
«Registrar actividad» admite una frase o una rutina opcional, duración manual en
minutos e intensidad percibida. «Planificar entrenamiento» guarda exclusivamente
planes y también admite duración en minutos. El campo acepta minutos enteros de 1
a 1440 y puede quedar vacío. La intensidad es 1–3 suave, 4–7 moderada, 8–10 muy
intensa. No se bloquean superposiciones.

La API mantiene `durationSeconds` y el formato histórico de intervalos. El cliente
nuevo envía `durationMode:"manual"` y el contenido afectado; los minutos se
convierten a segundos. Sin cambios en duración, editar texto conserva segundos y
horarios históricos. Si el valor tiene segundos sobrantes, el campo muestra el
minuto redondeado y aclara la duración exacta, que no se redondea al guardar.
Corregir duración, cambiar la fecha, copiar o reprogramar elimina los horarios del
contenido afectado y conserva su duración cuando no se cambió. El plan histórico
no se altera al registrar o corregir un resultado.

Cada contenido admite `timing: {startAt,endAt,timeZone}`: instantes UTC ISO
normalizados y zona IANA. La duración se calcula en el servidor y se guarda en
`durationSeconds`; cualquier duración enviada junto a horarios se ignora. Máximo
inclusivo de 86400 segundos reales. La interfaz resuelve horas inexistentes o
repetidas según la zona familiar; no infiere finalizar al día siguiente. Fechas
locales inicial y final dentro de DIARY_MIN/DIARY_MAX (1900–2200).

El inicio del resultado determina la fecha de la entrada; si no hay resultado,
la determina el inicio del plan. El plan histórico se conserva aunque corresponda
a otra fecha. PATCH `action:result` admite `date` explícita para mover y registrar
atómicamente, conservando identidad y plan. La interfaz confirma el movimiento.
PATCH `action:reschedule` admite `timing` completo para mover planes con horarios.
La copia también admite `timing` para establecer horarios en su fecha de destino.

En ediciones, timing omitido conserva; `timing:null` borra horarios y duración.
Cambiar la fecha de una entrada con horarios exige reenviar el objeto completo;
omitirlo o enviarlo null devuelve 409 TIMING_REQUIRED_FOR_DATE_CHANGE. Sin horarios,
duración omitida conserva la histórica; null la elimina. La API distingue presencia
antes de normalizar y de persistir. Reintentos se resuelven antes del reloj, la
versión y el cupo; modificar horarios con la misma clave produce OPERATION_CONFLICT.

Los clientes compatibles anuncian `X-Training-Timing: 1`. Sin esa cabecera la API
omite timing en la respuesta, de modo que los validadores estrictos de pestañas
anteriores puedan leer y editar; sus escrituras no eliminan intervalos guardados.
Se aceptan también las huellas de operaciones confirmadas antes de esta ampliación.

La base valida intervalo, zona, duración y fecha; el trigger de ahora solo se
aplica a horarios reales nuevos/modificados. Una edición de texto no reevalúa
el reloj ni cambia la zona histórica. Planes admiten horarios futuros; resultados
no pueden finalizar después de ahora. Donde haya totales deben sumar sesiones,
sin unir intervalos, bajo «Tiempo acumulado de sesiones». Actualmente el resumen
semanal solo contiene conteos; no hay totales ni exportaciones de duración.

Inventario de accesos: /entrenamiento, fecha/detalle explícitos, navegación
unificada Diario/Resumen, acciones del día, detalle de plan, estado vacío y
recuperación del formulario temporal. Los registros de sesiones heredadas
desembocan en DiaryEditor tras la transición; TrainingEditor y la gestión de
rutinas quedan para la presentación previa a la transición.

Orden de entrega: migración 0068 y versión compatible con la nueva bandera apagada;
ensayos aislados; habilitar variable y redesplegar. Reversión funcional: apagar
TRAINING_ACTIVITY_FORM_ENABLED y redesplegar la versión compatible, sin revertir
0068 ni la transición del diario. No revertir a código previo a esta compatibilidad.
Los ensayos incluyen datos históricos sin horarios, cliente sin cabecera nueva,
cambios de fecha, DST, movimiento/resultado atómico, duración manual, preservación
de segundos históricos y cupo 100 con reintentos.

### Verificación del registro de actividad

Ensayo local aislado con PostgreSQL 18 y Next compilado: 187 pruebas generales,
29 pruebas del diario/API/migraciones y 27 recorridos de navegador (9 por cada
proyecto: Chromium móvil, escritorio con zona del dispositivo diferente y WebKit).
Incluye edición con TRAINING_ACTIVITY_FORM_ENABLED=false conservando horarios,
lectura para validadores antiguos, cambio de fecha con error específico, copia y
reprogramación con timing, DST y guardado corregible tras un horario incompleto.
Axe sin incidencias graves/críticas en el formulario y sin desbordamiento horizontal.
La medición con 100.000 entradas sintéticas dio p95 máximo de 84 ms frente al
presupuesto de 500 ms. Compilación, tipos, lint de archivos cambiados, metadatos de
Drizzle y orden de las 59 migraciones verificados. Capturas y muestras en
`test-results-training-diary/`. La bandera nueva permanece apagada por defecto;
este ensayo no aplica 0068 ni activa el formulario en producción.

## Temporizador único — evolución de interfaz

La interfaz actual del repositorio usa una secuencia editable única. La aprobación
visual y la implementación por fases se documentan en [Temporizador único](training-timer-unification.md),
con límites, precedencia, fórmulas, compatibilidad y verificación. Conserva el
formato/API de configuraciones por bloques y las banderas existentes, sin migración
ni activación automática. HIIT y Fuerza dejan de ofrecerse como pantallas; los
modos persistidos siguen aceptándose y no seleccionan la nueva interfaz. Se
conservan historial, motores y pruebas de compatibilidad.

Las secciones siguientes de HIIT, Fuerza y presentación describen los antecedentes;
la nueva interfaz y sus textos se rigen por el documento de temporizador único.

## Temporizador HIIT

`TRAINING_HIIT_ENABLED=false` expone un temporizador rápido solo después de la
transición del diario. Puede ejecutarse en modo de consulta; el guardado sigue
requiriendo `TRAINING_DIARY_ENABLED=true`. No cambia el esquema ni crea endpoints. Admite
preparación 0–3600 s, trabajo 1–3600 s, descanso 0–3600 s y 1–100 rondas; la
duración total, incluida preparación y sin el descanso final, no supera cuatro
horas. La tarjeta HIIT ofrece el preset editable 40/20 × 8; Fuerza reemplaza la tarjeta 20/10. El motor conserva compatibilidad con configuraciones 20/10. La duración visible usa
mm:ss e incluye la preparación configurada: 20/10 dura 4:00 y 40/20 dura 7:50.
La preparación y la ausencia de descanso final se explicitan también en las
configuraciones personalizadas. Durante la sesión, el modo foco oculta navegación
y encabezados; se puede salir sin detener la sesión. El reloj no se anuncia cada
segundo: los anuncios accesibles ocurren al cambiar de etapa o ronda, al pausar,
reanudar y finalizar.

La sesión vive en memoria. Usa intervalos de trabajo/descanso y permite pausar,
descartar o terminar parcialmente. Al ocultarse el documento se pausa; una demora
de tick mayor a 2000 ms también pausa sin consumir ese salto. El tiempo de diario
es trabajo más descansos efectivamente ejecutados, truncado a segundos; preparación
y pausas se muestran por separado. Para registrar se requiere al menos 1000 ms de
trabajo acumulado. La fecha es la fecha civil familiar del primer trabajo.

El resumen ofrece registro editable en el diario. La clave de operación pertenece
a la sesión terminada y se conserva para reintentos; repetir inicia otra sesión.
No se conserva estado al recargar. Cambio de perfil descarta la sesión y sus
intentos locales; una escritura ya confirmada en el servidor permanece en el
perfil original. Wake Lock y audio dependen del navegador y requieren comprobación
manual en dispositivos reales.

## Temporizador por bloques

El modo «Por bloques» se ofrece como tercera tarjeta junto a Fuerza y al programa
HIIT 40/20, en la misma zona del temporizador. Seleccionarlo abre su configuración;
desde allí se puede volver a HIIT. Sin preferencias previas, HIIT es el modo
predeterminado; después se recuerda el último modo elegido por el perfil. Los modos
mantienen configuración y sesión separadas. El circuito inicial editable propone
bici 5:00, descanso 0:40, cuatro ejercicios de 1:00 y descanso 1:30, por seis
vueltas; los cambios son de 3 s y se omite únicamente el último descanso. Su
duración prevista es 67:30. El borrador personal se recupera entre recargas según
el contrato de configuraciones reutilizables que sigue.

Cada vuelta expande trabajo y descanso en fases; «Cambio» se intercala entre
fases ejecutadas. Se permite 1–50 bloques, 1–100 vueltas, bloques de 1–3600 s,
cambios de 0–60 s y una duración expandida máxima de cuatro horas. La omisión
solo aplica si el último bloque configurado es descanso; también elimina el
cambio previo a ese descanso en la última vuelta. Si el circuito termina en
trabajo, la opción no aplica. La secuencia debe contener trabajo.

El reloj usa marcas monotónicas, excluye pausas del progreso y pausa al ocultar
la pantalla. Una interrupción superior a `HIIT_MAX_GAP_MS` (2000 ms) también
pausa sin consumir el salto. Reanudar es manual. Los tonos de inicio de fase,
cuenta final de 3/2/1 s en bloques de más de 3 s y fin de sesión reutilizan el
audio del HIIT.

El resumen parcial detalla trabajo, descansos, cambios y pausas. El diario suma
solo trabajo y descansos ejecutados, requiere al menos un segundo de trabajo y
usa la fecha civil familiar del primer trabajo incluso si la sesión cruza
medianoche. El formulario existente propone título, duración y texto editable;
si el texto rebasa `LIMITS.note` (2000 caracteres), resume nombres del circuito
antes de truncar su descripción y conserva los tiempos ejecutados completos.
La sesión y su clave de operación permanecen en memoria para reintentos; no se
recupera la sesión en marcha al recargar; la configuración se conserva por separado.
El modo de consulta permite
ejecutar y revisar, pero no registrar en el diario.


## Temporizador guiado de fuerza

Fuerza reemplaza la tarjeta 20/10 y conserva 40/20 y Por bloques. No añade
persistencia, API, esquema ni permisos. Calentamiento y circuito usan el reloj
monotónico compartido; solo Fuerza añade sonido al entrar en Cambio. La sesión
y configuración viven en memoria. Repetir usa la misma configuración terminada;
los campos no se ofrecen durante ejecución ni pausa. Ocultar la app o un salto
superior a 2000 ms pausa; reanudar es manual.

Configuración (enteros, mínimo–máximo; inicial): vueltas 1–100; 3,
segundos por articulación 1–3600; 15, duración por lado 1–3600; 30,
cambios dentro del grupo 0–60; 3, cambios entre grupos 0–60; 5,
descanso entre vueltas 0–3600; 60. Vacíos y valores inválidos bloquean inicio.
Vista previa y botón validan además el total máximo de cuatro horas, con mensaje
visible. Cero omite la fase. Una vuelta no tiene descanso; con descanso cero,
las vueltas se encadenan sin transición adicional.

Calentamiento único: hombros, codos, muñecas, cadera, rodillas, tobillos,
sin separar lados. Sus seis transiciones (incluida salida a abdominales) usan
cambios entre grupos. Duración: 6 × segundos por articulación + 6 × cambio largo.
Cada vuelta: abdominales una sola vez; hombros (flexión, extensión, aducción,
abducción, rotación interna, rotación externa); brazos (bíceps, tríceps);
cadera (flexión, extensión, aducción, abducción); rodillas (flexión, extensión);
tobillos (flexión plantar). Cada movimiento salvo abdominales se hace derecho
y luego izquierdo antes de pasar al siguiente. Hay 31 bloques activos,
25 cambios internos y 5 cambios entre grupos por vuelta. Descanso entre vueltas
reemplaza todo cambio; no hay descanso ni cambio final.

Por defecto: calentamiento y salida 2:00; cada vuelta 17:10; dos descansos de
1:00; total 55:30. Vista previa resume etapas y permite expandir una sola vuelta.
Cartel grande con movimiento y lado, reloj (oculto en Cambio), etapa, vuelta
y siguiente ejercicio. Sonido opcional: 660 Hz corto al entrar en actividad,
440 Hz corto al entrar en cambio o descanso; cuenta de 3/2/1 con tono corto
solo en actividad o descanso de más de 3 s; 880 Hz largo al finalizar. Sin cuenta
sonora en cambios ni señales para fases omitidas. En una frontera solo suena la
fase entrante; al finalizar, solo el tono final. Reutiliza el aviso de audio no
disponible y permite continuar visualmente.

El resumen editable «Entrenamiento de fuerza» separa calentamiento, ejercicios,
descansos, cambios y pausas ejecutados. Por decisión deliberada el diario suma
calentamiento + ejercicios + descansos entre vueltas, excluyendo cambios y pausas.
El calentamiento aporta 1:30 registrado de 2:00 planificados; una sesión completa
aporta 50:00 de 55:30, con 5:30 de cambios excluidos. El resumen explica la
diferencia. Requiere un segundo activo (también calentamiento), usa fecha civil
familiar de la primera actividad y conserva la clave de operación en reintentos.
El modo de consulta ejecuta y revisa sin registrar. Audio, Wake Lock y suficiencia
de los cambios de 3 s quedan sujetos a prueba manual en dispositivo real.


## Presentación del modo foco

En la ejecución de rutinas, la pantalla de foco usa una superficie oscura
adaptada al tema activo. Cada tema define fondo, panel y acentos de etapa en
los tokens centrales. El reloj y el ejercicio predominan, mientras que el
paso actual y el tiempo restante de sesión aparecen junto a los controles.
El tiempo transcurrido y la duración total se consultan en el libreto.
Siguiente y los controles tienen superficies propias. El ejercicio
conserva el contraste aunque la plataforma aplique estilos globales a los
encabezados. El libreto desplaza el paso actual dentro de su panel sin mover
el foco del teclado. Las pruebas de contraste de esta pantalla verifican
al menos 7:1 para texto principal y acento sobre el fondo, y 3:1 para los
indicadores sobre su pista.

HIIT, Fuerza y Por bloques comparten presentación solo en ejecución y pausa.
No cambia configuración, resumen, API, persistencia, permisos, audio, tiempos,
secuencias ni cómputo del diario. HIIT conserva su vista al salir del foco.
Preparación y calentamiento usan ámbar `#FFC857`, trabajo verde `#38D986`,
descanso azul `#4DA6FF`, Cambio violeta `#B39AFF` y pausa gris `#D9E1E8`.
Las etiquetas distinguen siempre los estados; preparación y calentamiento no
se identifican exclusivamente por color. Texto oscuro `#101820`, panel Siguiente
y controles oscuros con texto blanco. Los pares de color se verifican automáticamente.

Fuerza separa grupo, movimiento y lado estructurados; omite campos ausentes sin
interpretar ausencia de lado como ambos lados. Los nombres libres de bloques
se conservan completos, sin deducir lateralidad ni truncarlos. Siguiente muestra
la próxima fase no Cambio. Durante Cambio ese destino ocupa el área principal:
no hay panel duplicado ni reloj visible. Una barra no numérica muestra el avance
de Cambio usando el snapshot existente. Su final se reconoce por la nueva etapa
y el tono entrante existente, si el sonido está activo y disponible; no se añade
cuenta sonora durante Cambio.

Pausar conserva actividad, contexto, Siguiente y progreso. El reloj de trabajo,
descanso o preparación queda congelado; en Cambio sigue oculto y su barra se
congela. Reanudar restaura el fondo de etapa. No se agregan cuentas iniciales,
transiciones ni pantallas de finalización. Al terminar aparece el resumen existente.

La vista ocupa `100dvh`, con contenido desplazable y una zona inferior persistente
para progreso total, Pausar/Reanudar, sonido con icono y texto, y Más opciones.
El disclosure usa botón con `aria-expanded`/`aria-controls`, Enter/Espacio y Tab
normales, Escape para cerrar y devolver foco; no usa roles de menú ni altera
el reloj. HIIT ofrece salir del foco y descartar; terminar y revisar solo pausado.
Fuerza y Por bloques conservan terminar y revisar, descartar y cambiar de modo.
Las confirmaciones de descarte/cambio siguen iguales; terminar no añade confirmación.

Textos fluidos en rem, reloj con numerales tabulares, nombres multilínea, zonas
seguras y reflow permiten ampliar al 200 %. La navegación oculta no deja columnas,
márgenes ni límites de ancho; el fondo cubre documento y overscroll solo durante
foco. Se conserva orden DOM/visual, foco doble visible, objetivos de 44 px, movimiento
reducido y colores del sistema en `forced-colors`.

Una única región `status` anuncia cambios de fase/vuelta, pausa y reanudación.
En Cambio incluye destino y lado; omite campos ausentes. No se actualiza por tick,
progreso, sonido ni opciones. Al terminar se conserva el foco del resumen existente.

La verificación aislada de presentación no requiere base: cubre adaptadores,
contraste, matriz visual, teclado, reflow y casos sin lado/nombres largos.
Los recorridos autenticados usan PostgreSQL 18 local con datos ficticios.
NVDA/Firefox y VoiceOver/Safari reales, audio/Wake Lock y lectura a distancia
requieren revisión manual. No se consideran aprobados por emulación de viewport.
Protocolo a distancia: pantalla de al menos 13 pulgadas, 2 metros, zoom 100 %,
brillo e iluminación habituales; 10 muestras entre modos, etapas y lados, con
identificación correcta en hasta 3 segundos de etapa/ejercicio/lado y final de
Cambio. Registrar dispositivo, resolución, distancia y cada resultado; repetir
los casos fallidos tras ajustar. Esta documentación no acredita esa prueba ni publicación.

Criterios de aceptación de presentación: WCAG 2.2 1.4.1, 1.4.3, 1.4.4,
1.4.10, 1.4.11, 2.3.1, 2.4.7, 2.5.8 y 4.1.3. Contraste de texto de al menos
4,5:1 y controles/indicadores de al menos 3:1; foco visible en cada fondo.
El reloj usa al menos 96 px en vertical y escritorio, 80 px en horizontal bajo;
ejercicio al menos 32 px (48 px desde 1024 px), lado 28 px (32 px en escritorio)
y auxiliares 16 px. Los tamaños crecen con texto ampliado; se permite reflow y
desplazamiento sin truncar. El área principal ocupa al menos 60 % de su grilla
en escritorio y 50 % en móvil a tamaño normal. La zona de controles no se
mueve más de 1 px entre etapas o al abrir opciones a igual viewport y zoom.
La regresión visual incluye los estilos reales de shell y entrenamiento para
impedir que sus reglas genéricas reduzcan el reloj o las etiquetas. En horizontal
bajo, actividad y reloj comparten columnas en orden de lectura; se compactan
espacios de controles y opciones para conservarlos accesibles con texto ampliado.

Durante el foco, el aviso de modo de consulta se conserva dentro del área
desplazable, sin sumar altura por fuera del temporizador. El ajuste de scroll
del disclosure solo acompaña el foco de teclado; no mueve acciones bajo un toque.


## Configuraciones reutilizables del temporizador por bloques

Implementación aditiva; este contrato no certifica publicación ni autoriza migrar
producción. Se requiere Entrenamiento y temporizador habilitados. La escritura
respeta `TRAINING_DIARY_ENABLED`; consulta usa el mismo perfil activo autorizado,
nunca el perfil de otro integrante. No se añaden dependencias ni servicios.

### Persistencia y API

GET `/api/training/timer` devuelve `{scope,writable,preferences,draft,saved,recent}`.
POST en la misma ruta acepta estas acciones (sin query parameters):

- `preferences`: `mode?` (`hiit|blocks|strength`), `sound?`; actualización por campo.
- `draft`: `version`, `config`, `sourceSaved` (`null` o `{id,version}`).
- `use`: `operationId` UUID del cliente por inicio y `config` completo.
- `create`: `name`, `config`; devuelve `item` con identificador y versión 1.
- `update`: `id`, `version`, `config`; modifica solo configuración.
- `rename`: `id`, `version`, `name`; modifica solo nombre y fecha de actualización.
- `delete`: `id`, `version`; ausencia devuelve 404, tratado como éxito por el cliente.

Las escrituras devuelven además el estado actualizado. El cliente envía
`X-Timer-Scope`; un contexto distinto devuelve `403 NO_ACCESS`. El servidor deriva
propietario y familia de la sesión, verifica dispositivo y pertenencia y devuelve
`Cache-Control: private, no-store`. Consulta rechaza escritura con
`503 DIARY_READ_ONLY`; datos inválidos con `400 INVALID`; cuerpo máximo 64 KiB,
comprobado durante lectura, con `413 TOO_LARGE`.

Borrador: 0–50 bloques, nombres hasta 80 caracteres, vueltas null o 1–100,
duraciones null o 1–3600 s y cambio null o 0–60 s; omisión final booleana. Acepta
incompletos y duración calculada mayor a cuatro horas. Iniciar, registrar reciente
y crear/actualizar un guardado exigen validación completa y máximo cuatro horas.
El error del circuito no se presenta como fallo del autoguardado.

Nombres permanentes de 1–120 caracteres Unicode tras trim y colapso de espacios;
se admiten duplicados. Hasta 100 guardados, ordenados por actualización e id DESC;
la creación serializada por perfil impide superar el cupo y devuelve
`409 SAVED_TIMER_LIMIT_REACHED`. Actualizar y renombrar siguen disponibles.

### Recientes e idempotencia

Los 10 últimos circuitos distintos usan copia independiente, sin vínculo con
Guardados. La huella SHA-256 se calcula en servidor con serialización canónica de
`schemaVersion:1`, bloques en orden (nombres con espacios normalizados, tipo y
duración), vueltas, cambios y omisión final. Cuenta el nombre de los bloques;
sonido, nombre del guardado y metadatos quedan fuera. Unicidad `(perfil,huella)`.
Formatos futuros conviven sin deduplicarse entre versiones y comparten el cupo.

Cada inicio, incluido Repetir, genera un UUID. Una transacción por perfil poda
comprobantes vencidos, comprueba la operación, inserta comprobante, hace upsert y
poda recientes. Comprobantes mínimos: perfil, UUID, huella y primera aceptación;
retención siete días sin renovación por reintentos, poda al siguiente registro de
uso del perfil. Misma clave/huella devuelve éxito sin cambiar orden ni fecha,
incluso con otro uso intermedio o reciente desplazado. Otra huella devuelve
`409 OPERATION_CONFLICT`. Tras vencer puede aceptarse como uso nuevo; el cliente
no reenvía pendientes de siete días. No hay `lastOperationId` ni limitador nuevo.

El reloj inicia sin esperar red; se intenta sincronizar el borrador pendiente y
registrar el reciente en paralelo. Reintentos de uso a los 2, 5 y 15 segundos con
el mismo UUID; después se ofrece reintento manual. Salir descarta usos pendientes.

### Borrador, conflictos y presentación

Autoguardado a 800 ms y una escritura en vuelo; las ediciones posteriores se
encolan. Borrador y cada guardado tienen versiones independientes. El primer
borrador usa versión esperada 0 e insert condicional que crea versión 1; el
perdedor concurrente recibe `409 VERSION_CONFLICT`.

Ante conflicto se conserva la última copia local, se detiene el debounce y no se
reenvía automáticamente. Se ofrece cargar remoto o reemplazar con copia local
usando la versión remota vigente. Actualizar y renombrar reutilizan ese patrón;
eliminar con conflicto muestra la versión actual y exige nueva confirmación.
Si coexisten conflictos de borrador y guardado, se conservan ambos y se resuelve
primero el borrador; las otras mutaciones esperan la resolución explícita.
Actualizar/renombrar un eliminado devuelve `404 SAVED_TIMER_NOT_FOUND`.

El vínculo `sourceSaved` se persiste como JSON sin clave foránea. Editar lo
conserva, cargar reciente lo limpia y cargar guardado lo reemplaza. Guardar como
nuevo establece el nuevo vínculo. Actualización o renombre propios renuevan la
versión conocida también en borrador sin perder ediciones posteriores. Recargar
conserva versión conocida; al detectar eliminación se limpia el vínculo y se
ofrece guardar como nuevo, conservando la configuración.

La línea base para confirmar carga es la última configuración cargada/restaurada
o guardada explícitamente. Autoguardar o cambiar sonido no la altera. No se
persiste la línea base: recargar usa el borrador restaurado como nueva base.
Una función compartida genera un único resumen español de bloques, vueltas y
duración, con indicadores de campos pendientes.

Estado en región aria-live polite. Cancelar carga devuelve foco al acceso; aceptar
lo mueve al encabezado del editor. Eliminar enfoca siguiente, anterior o encabezado
de Guardados. Consulta indica edición efímera sin recuperación al recargar.
En ocultamiento/pagehide se intenta envío keepalive sin garantía. Se abortan
solicitudes y descartan respuestas por perfil/generación tras cambio de identidad;
no se usa almacenamiento local ni producción como fixture.

### Ensayo y recuperación

Migración `0076_training_timer_configurations` aditiva. Ensayar en PostgreSQL 18
local aislado con perfiles ficticios; verificar carreras de cupo/deduplicación,
retención, conflictos y privacidad, además del recorrido móvil y teclado.
Rollback: volver al código anterior conservando las cinco tablas nuevas y sus
comprobantes; no modificar SQL/hashes aplicados ni borrar configuraciones. El
código anterior no consume estas tablas. Volver al código nuevo permite recuperar
los datos. Publicación, migración productiva y activación requieren autorización
explícita posterior y evidencia completa del SHA candidato.

## Resumen de actividad — primera entrega

`seccion=resumen` muestra días activos, sesiones, tiempo acumulado y duración
promedio. Sesión realizada: entrada training con resultado, sin archivar y con
fecha hasta hoy familiar; no requiere rutina ni métricas. Ambas tarjetas de tiempo
indican cobertura; no se sustituyen duraciones ausentes por cero ni por el plan.

GET `/api/training/analytics?period=4-semanas|semana|mes|todo`, contrato 3,
privado del integrante autenticado, incluidos administradores. No admite identidad
del cliente. Respuestas y errores `private, no-store`, `Vary: Cookie`.

La respuesta agrega `streaks: { currentWeeks: number, longestWeeks: number }`,
contando semanas lunes–domingo con actividad en al menos una fecha distinta.
`currentWeeks` cuenta semanas consecutivas hacia atrás desde la última semana
activa y vale cero si esta fue anterior a la semana pasada; así sigue vigente si
la última actividad fue esta semana o la anterior. `longestWeeks` abarca todo el
historial. `bestWeek` es `{ start: string, end: string, activeDays: number }` o
`null` sin historial, se calcula sobre todo el historial sin depender del período
y desempata a favor de la semana más reciente. Las fechas son civiles `YYYY-MM-DD`.

`series.scale` agrega máximos por barra para la serie completa:
`{ maxActiveDays: number, maxSessions: number, maxDurationSeconds: number | null }`.
Usa la misma granularidad semanal o mensual que las barras;
`maxDurationSeconds` es `null` si no hay duración registrada. Estos campos se
calculan con agregados SQL y no cambian el contrato ni la presentación de la
pantalla existente.

Cuatro semanas abarca hoy y 27 días anteriores y compara con los 28 previos.
Semana compara lunes–hoy con los mismos días anteriores. Mes compara 1–hoy con
el mismo rango del mes anterior, recortado al último día si es más corto y
aclarando longitudes distintas. Se omite comparación si comienza antes de la
primera actividad vigente. Todo comienza en esa actividad y no compara.

La entrega no requiere migración ni activa banderas o transición. Recuperación:
volver al despliegue compatible anterior. Pruebas y mediciones usan solo datos
sintéticos locales. Publicación y evidencia se registran por SHA en los PRs.

### Evolución, calendario y detalles del Resumen

La API admite `month=YYYY-MM` y `seriesPage=0..601`, sin identidad del cliente.
Devuelve agregados semanales (hasta 182 días) o mensuales (Todo más largo),
con fechas efectivas y marcas de tramo parcial. Cada página contiene hasta seis
barras, semanales o mensuales, y la página cero es la más reciente. La escala común
se calcula por barra para todo el período; cada respuesta incluye página y total
de páginas y mantiene los totales del período completo. La navegación del resumen
conserva `medidaSerie=dias|sesiones|tiempo`; sin parámetro abre en Días. El calendario
devuelve un mes, máximo 42 celdas; fechas fuera
del período o posteriores a hoy no se pueden abrir. No devuelve textos ni bloques.

`mes`, `periodo`, `paginaSerie` y `medidaSerie` se conservan al abrir un día y al regresar desde
Diario mediante Atrás, la pestaña, el menú unificado o Volver al resumen. Un cambio
de período restablece mes/página. Mes válido fuera del rango vuelve al último mes;
página válida excedida se recorta a la última disponible. Valores malformados de
la API se rechazan; la navegación los normaliza antes de consultar.

La intensidad solo muestra distribución 1–3 suave, 4–7 moderada, 8–10 muy intensa,
porcentajes entre las sesiones informadas y cobertura sobre todas las sesiones.
No se calcula promedio de intensidad ni tiempo promedio por día. Sesión más larga
y última actividad pertenecen al período seleccionado. Sin registros no significa
descanso. Respuestas atrasadas no cambian el filtro actual ni su mes/página.


## Temporizador de rutinas v2 — entrega A

Extensión separada documentada en [Temporizador de rutinas](training-routine-timer.md).
La plantilla fija no usa las configuraciones v1, no reemplaza sus borradores ni
registra en el Diario durante A. Reutiliza audio, Wake Lock y reloj monotónico.
Como excepción limitada al contrato anterior, la sesión v2 se recupera desde
almacenamiento local versionado y ligado al perfil, siempre en pausa tras recargar.
Se borra al cerrar sesión o cambiar de perfil. No guarda notas personales en A.
La persistencia v2 y el registro idempotente recuperable llegan en B; no se cambia
la API del Diario, la API v1 ni el esquema en A.

La biblioteca familiar v2 del temporizador conserva sesiones y notas privadas en
sus tablas propias. Su registro crea una entrada actual con tiempo ejecutado y
vínculo desde la sesión, sin reutilizar `sourceRoutineId` ni las Plantillas
retiradas. Ver [contrato del temporizador de rutinas](training-routine-timer.md#entrega-b--biblioteca-y-sesiones-personales).

### Navegación de Fuerza y banco de ejercicios

El corte 1 de UX/UI separa Mi rutina, Rutinas y Ejercicios, conserva notas privadas
y borradores y añade búsqueda local respetando la ñ e inicio desde tarjeta con el
mismo flujo de sesión. Ver [contrato y estados de Fuerza](training-routine-timer.md#uxui-de-fuerza--corte-1-16122026).
No modifica el editor de rutinas, el modo foco, los contratos de red ni el registro
en Diario. La disponibilidad en código no acredita su publicación.

El corte 2 de UX/UI mejora la presentación del editor de Fuerza (estructura/bloque,
búsqueda local y duraciones minutos/segundos). Mantiene borradores, conflictos,
actualizaciones explícitas y formato de segundos. Ver el [contrato del corte 2](training-routine-timer.md#uxui-de-fuerza--corte-2-editor-16122026).
No acredita publicación ni cambios de ejecución/resumen.

El [corte 3 de UX/UI de Fuerza](training-routine-timer.md#uxui-de-fuerza--corte-3-ejecución-y-resumen-16122026)
separa la lectura de instrucciones del reloj y ordena el resumen de sesión. No
modifica tiempos, datos del diario, notas privadas ni protección contra registros
duplicados. Su presencia no acredita publicación ni activación.

## Temporizador simple

La pestaña Temporizador reutiliza la visibilidad existente de Entrenamiento.
Configura trabajo y descanso de hasta 60 minutos, 1–100 rondas y preparación
de 0–60 segundos. El total, incluida la preparación, no supera cuatro horas.
El descanso final se omite. La sesión continúa en memoria al cambiar de sección.
Reiniciar con progreso requiere confirmación. FIN permanece hasta reiniciar.
No se escribe en el Diario ni en almacenamiento del navegador.

Un compilador transforma pasos y grupos repetidos, con parches por estación y vuelta,
en una línea de tiempo con offsets. El motor consume esa línea y conserva un
registro en memoria de eventos de inicio, pausa, reanudación, final de paso,
cambio de fase, fin y reinicio. Los pasos omitidos no se registran como realizados.
La recompilación conserva el prefijo ejecutado y la posición del paso actual.

Con muestras visibles separadas hasta 2 s se usa el reloj monotónico.
Ante ocultamiento o un hueco mayor se usa el avance civil positivo, limitado
a la duración restante. Un salto civil hacia atrás se reancla inmediatamente.
Los cambios manuales del reloj durante un hueco largo pueden alterar el avance.
Al restaurar un estado serializado se reancla el reloj civil. No hay recuperación
automática en esta fase. Se omiten avisos de audio atrasados.

Web Audio se activa desde Iniciar, Reanudar o Probar sonido. Se puede silenciar.
El modo silencio de iOS puede impedir escuchar avisos. El bloqueo de pantalla
se solicita durante ejecución visible y se vuelve a solicitar al recuperar
visibilidad. El sistema puede rechazarlo. No se garantiza audio en segundo plano.

La salida de la página intenta confirmar el descarte mediante enlaces y
navegación cancelable del navegador. Cierre y recarga usan beforeunload
cuando el navegador lo permite. App Router carece de beforePopState.
Sin navegación cancelable, Atrás puede abandonar la página sin confirmación.
Los cambios internos de sección conservan la sesión.

### Estaciones del temporizador

El editor local permite iniciar una estación con plantillas de bici, tiempo fijo,
repeticiones, lados e intervalos. Produce grupos del árbol común y no guarda
configuraciones ni sesiones. Bloque y ejercicio se identifican por separado.
RIR indica repeticiones en reserva y se expresa como rango de enteros no negativos.
La intensidad prescrita se muestra como suave, moderada o intensa.

Al confirmar repeticiones, el resto se clasifica como sobrante de ventana hasta
el límite original. En el primer lado se conserva el cambio programado. Se ignoran
confirmaciones durante pausa, preparación o pasos sin repetición. El registro en
memoria conserva el instante de confirmación, el tiempo consumido y el restante.
El tiempo efectivo de fuerza queda desconocido sin confirmación. El sobrante de
ventana pertenece a la estación y se distingue del descanso programado,
los cambios incluidos, las transiciones adicionales y las pausas manuales.

La voz y la vibración son opcionales. La voz prefiere es-AR y luego español
disponible. Se interrumpe antes de la cuenta final de tres segundos. En pasos
cortos se usa solo la señal de cambio. Los avisos atrasados se descartan.
Safari de iOS puede carecer de vibración y limitar la reproducción de audio.
Las comprobaciones físicas siguen en [el registro de dispositivos](training-timer-device-checks.md).

### Rutinas en memoria

Las plantillas Jueves, Fuerza A, bici sola y sesión corta producen árboles
del modelo común. El editor permite modificar estaciones por vuelta, desde
una vuelta o en todas. Los parches se aplican por identificador de estación.
El descanso final se omite exclusivamente mediante `finalRestId`.
Seleccionar menos vueltas crea una copia de ejecución y conserva la plantilla.

La vista previa se calcula desde la línea compilada. Distingue bici por
intensidad, equipo, descansos y transiciones. Las alternativas se eligen
manualmente y muestran diferencias de duración y lado. La pantalla de ejecución
muestra circuito, vuelta, estación y tiempo total restante.

El editor conserva el borrador en la página. No guarda, recupera ni registra
sesiones. Los tiempos internos de cambios sin duración especificada en la
referencia permanecen dentro de la ventana. Las verificaciones físicas y la
decisión sobre RIR siguen pendientes en el [registro](training-timer-device-checks.md).

## Entrenar · sesiones guiadas

La sección Entrenar ofrece sesiones familiares y una biblioteca de ejercicios.
La navegación anterior de Temporizador y Cronómetro queda retirada de esta
presentación. El reloj se utiliza dentro de una sesión iniciada explícitamente.
La biblioteca v2 y su API conservan los contratos de almacenamiento existentes.
La sección requiere las capacidades de biblioteca y entrenamiento por intervalos
habilitadas en el servidor. Guardar requiere el Diario habilitado.

La acción Incorporar catálogo inicial agrega fichas sin sobrescribir ediciones
existentes. Los códigos de categoría identifican las variantes del catálogo.
Los ejercicios y sesiones son familiares. Las ejecuciones, notas y registros
del Diario pertenecen al integrante.

El editor admite bloques, vueltas y fases. Importar acepta el formato de
estaciones con tiempos y el formato abreviado con bloques y códigos. Exportar
produce el formato v2 reutilizable. El reloj guarda un punto de recuperación
local vinculado al perfil y ofrece recuperarlo en pausa. El registro al
finalizar requiere confirmación y utiliza una identidad de sesión para evitar
duplicados. La duración registrada corresponde al avance del reloj.
