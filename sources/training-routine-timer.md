# Temporizador de rutinas con varios circuitos

## Acuerdo y estado

Plan aprobado el 14/12/2026. Entregas secuenciales A–D. Este documento no acredita
Preview, entrenamiento real, publicación ni activación. Producción y migraciones
productivas requieren autorización explícita posterior. No usar datos productivos
como fixtures ni modificar el estado de otras entregas.

La biblioteca nueva pertenece a Temporizador. No recuperar el gestor antiguo de
Plantillas retirado por el PR #139 ni reutilizar `training_routines` como biblioteca
familiar. Conservar los registros y vínculos históricos y el temporizador v1.

## Modelo y contrato v2

`RoutineTimerConfig` tiene `schemaVersion: 2`, identidad, nombre, `warmup`,
`circuits[]` ordenados y `cooldown`. Calentamiento/cierre son opcionales y tienen
una vuelta. Cada circuito tiene bloques ordenados y vueltas con identidades
estables. Cada vuelta asigna a cada bloque de trabajo un ejercicio con nombre,
descripción y copia editable de etapas. El descanso no necesita ejercicio.

El modelo y el motor admiten varios circuitos desde A, sin anidamiento. Límites:
50 bloques entre todas las partes antes de expandir, 1–100 vueltas por circuito,
1–3600 segundos por bloque y cuatro horas por rutina. El total incluye descansos,
no pausas del reloj. No se agrega tiempo entre bloques en la plantilla inicial.

Las alternativas pertenecen al ejercicio, no al bloque. Ofrecer solo vínculos
directos de la selección actual. Precargar enlaces recíprocos entre flexiones con
rodillas/apoyo elevado y press en media rodilla/sentado. Al reemplazar conservar
la duración del bloque y usar instrucciones/etapas de la alternativa; no arrastrar
avisos del ejercicio anterior. Un ejercicio bilateral no hereda derecha/izquierda.
Si no tiene etapas, ejecutar todo el bloque sin avisos internos. No ajustar
proporcionalmente etapas incompatibles: mostrar circuito, vuelta, bloque y ejercicio
y exigir corrección antes de iniciar o guardar una rutina válida.

Editar etapas en la selección, sin modificar catálogo. «Aplicar a todas las
vueltas con este ejercicio» solo afecta al circuito actual; validar cada combinación.
Agregar vueltas copia selecciones de la última; reducirlas confirma pérdida de
asignaciones. Los borradores incompletos se conservan pero no se inician.

Rutinas y ejercicios familiares son administrables por todos los integrantes,
con versiones para conflictos. Edición en borrador personal y guardado explícito
del original o de una copia. Actualizaciones del catálogo se incorporan explícitamente.
Borrado lógico y Restaurar; conservar copias existentes. La carga inicial usa
identidades estables y no sobrescribe ediciones ni restaura eliminaciones.

Desde B, notas de carga/adaptación privadas por integrante y selección
(rutina/circuito/bloque/vuelta/ejercicio). Se conservan entre entrenamientos y al
reordenar; no pasan entre ejercicios. Copiar una rutina familiar o crear vueltas
no copia notas. Guardar la rutina no las incluye. Copiarlas a la sesión congelada
y mostrarlas durante ejecución. Solo su propietario puede leerlas, también frente
a administradores. No precargar cargas, bandas, alturas o adaptaciones desconocidas.

## Plantilla de fuerza

Calentamiento único: movilidad 120 s + marchas 180 s. No temporizar variantes
individuales de marcha. Circuito de seis vueltas con estos bloques:

| Bloque | Segundos |
| --- | ---: |
| Bici | 120 |
| Core | 60 |
| Cadera/gemelos | 75 |
| Cuádriceps/isquios | 90 |
| Bici | 120 |
| Pecho/espalda/hombros | 90 |
| Bíceps/tríceps/muñecas | 60 |
| Agilidad/coordinación/propiocepción | 60 |
| Descanso | 45 |

| Vuelta | Core | Cadera/gemelos | Piernas | Tren superior | Brazos/muñecas | Coordinación/propiocepción |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bird dog | Extensión | Sentadilla TRX | Flexiones rodillas | Curl TheraBand | Adentro–adentro–afuera–afuera |
| 2 | Sapo Pepe | Abducción | Peso muerto rumano | Remo serrucho | Tríceps banda reja | Entrada/salida lateral |
| 3 | Oblicuos | Gemelos | Cajón | Press media rodilla | Extensión muñecas | Pases cintura sobre tabla |
| 4 | Encogimiento inverso | Extensión | Sentadilla TRX | Flexiones rodillas | Curl martillo | Adentro–adentro–afuera–afuera |
| 5 | Halo core bag | Abducción | Peso muerto rumano | Remo serrucho | Tríceps banda reja | Entrada/salida lateral |
| 6 | Giro ruso | Gemelos | Cajón | Press media rodilla | Flexión muñecas | Pases cintura sobre tabla |

Cierre único: bici suave 180 s con ficha independiente, sin las etapas de la bici
del circuito. Descanso de la última vuelta incluido. Total: 4800 s (80 minutos).
El contenido completo y las descripciones están en `routine-template.ts`.

Etapas iniciales: bici 45 s medios + 45 s aumento gradual sin sprint + 30 s suaves;
cadera unilateral 30 s derecha + 30 s izquierda + 15 s pausa/cambios; remo, press
y cajón 45 s derecha + 45 s izquierda; muñecas 20 s derecha + 20 s izquierda +
20 s pausa/cambios. Press sentado también unilateral. Bird dog y oblicuos alternan
en texto. Core hasta 45–50 s efectivos y coordinación hasta 40–45 s, manteniendo
el minuto. Una serie controlada y descanso sobrante, sin llegar al fallo.

Los tiempos por lado incluyen colocación, transición y descanso. No obligan a
ejercicio continuo ni agregan segundos. No hay cuenta regresiva sonora previa a
cambios que presione a terminar repeticiones o sostener posiciones. En press:
dejar la pesa estable antes de cambiar rodilla/brazo y acomodarse sin apuro.
No inventar cargas, altura del cajón ni tolerancia; no incluir historia clínica
en la biblioteca familiar. Mantener la distinción TRX/banda de tríceps en reja.

## Ejecución y recuperación local — A

Reutilizar reloj monotónico, audio, Wake Lock y presentación actuales. Cada fase
tiene sección/circuito/vuelta/bloque/ejercicio y tiempo del bloque original:
un cambio de lado o ritmo no reinicia el reloj del bloque. Mostrar descripción,
etapa/lado, siguiente actividad y desde B la nota personal. Sonido desactivable.
La ausencia de audio y de Wake Lock se informa por separado. Pantalla encendida
solo mientras corre y es visible; ocultamiento o interrupción >2 s pausa el reloj.

Excepción acotada al contrato anterior sin localStorage: exclusivamente la nueva
sesión v2 guarda `family-training-routine:v2:session` cada segundo y al cambiar
estado. Incluye versión, scope autenticado, UUID de sesión, configuración congelada,
posición, primera actividad, pausas acumuladas y estado ejecución/resumen. No
serializar anclas monotónicas: reconstruirlas al reanudar. No almacenar notas en A.

Verificar identidad en servidor antes de recuperar/iniciar/reanudar y al volver
a la app. Al recargar ofrecer recuperar/descartar; recuperar siempre en pausa,
sin contar tiempo ausente ni repetir sonidos antiguos. Validar formato y posición;
rechazar datos corruptos o de otro perfil. Borrar al cerrar sesión/cambiar perfil.
Informar errores de almacenamiento; no prometer recuperación si el navegador
borra datos. Hasta el último checkpoint confirmado puede perderse <1 s tras cierre
abrupto. No reemplazar el borrador ni escribir recientes/diario de v1 desde A.

Usar Web Locks por scope para que otra pestaña no ejecute/recupere simultáneamente;
retener el bloqueo también al pausar y revisar resumen. Al cerrar/salir del componente
se libera. Si el navegador no ofrece Web Locks o no se adquiere, informar y no
iniciar una segunda ejecución insegura. Validar esta capacidad en el iPhone real.

## Entregas y controles

- **A:** modelo/motor multicircuito, plantilla fija en código y ejecución recuperable;
  sin endpoint nuevo, migraciones o tablas nuevas. Integrar entrada desde el editor
  anterior. No registra en Diario. La Preview fue descartada por el usuario el
  14/12/2026; la prueba real en teléfono/iPhone queda posterior a publicación.
- **B:** `/api/training/timer/v2`, persistencia familiar, notas personales, sesiones,
  recientes/borradores privados, borrado/restauración y Diario actual. Migraciones
  aditivas, aislamiento por familia y propietario, versiones y recuperación ensayada.
  No usar `/api/training/sessions` ni el `sourceRoutineId` histórico para las nuevas
  rutinas familiares. Añadir vínculo propio. Guardar UUID y contenido exacto de
  envío pendiente; confirmar/reintentar la misma operación tras recargar, sin duplicar.
- **C:** editor de un circuito con alternativas y etapas; las rutinas multicircuito
  siguen siendo ejecutables, sin permitir recortarlas al guardar.
- **D:** editor para agregar, duplicar, eliminar y ordenar varios circuitos y sus vueltas.

Pruebas automáticas A: reloj completo 4800 s, doce bicis, seis descansos, calentamiento
y cierre únicos; varios circuitos con vueltas independientes; avisos internos y
repartos; alternativas directas y limpieza de lados; validación contextual; recarga,
resumen parcial, perfil distinto, doble pestaña, errores de capacidades y almacenamiento.
Verificar teclado, foco, texto 200%, controles visibles, Axe, Chromium y WebKit.
No anunciar cada segundo. Conservar cobertura del temporizador v1 y del Diario.

### Validación manual en teléfono (pendiente posterior a publicación)

El usuario pidió publicar A directamente, sin Preview. Registrar SHA, URL,
teléfono, versión iOS/navegador y modo Safari/PWA. Realizar la rutina completa
sin acelerar el reloj, sin usar datos productivos como fixtures automatizados:

1. Iniciar mediante toque y confirmar pitidos y pantalla encendida; si la capacidad
   es rechazada, verificar el aviso y que se puede pausar.
2. Comprobar bloque/ejercicio, ritmo 45/45/30, lados y descanso dentro del intervalo.
3. Revisar instrucciones de press y transición sin apuro; no medir éxito por repeticiones.
4. Cambiar de app, bloquear el teléfono y volver: pausa y reanudación manual; sin tiempo
   ausente ni ráfaga de avisos atrasados. Volver a solicitar pantalla encendida.
5. Recargar durante ejecución y pausa: recuperar mismo tiempo/UUID en pausa.
6. Abrir otra pestaña: impedir ejecución simultánea. Cambiar perfil/cerrar sesión:
   no debe quedar recuperación visible del anterior.
7. Completar el descanso final y cierre de 3 minutos, sin intervalos de bici heredados.
   Confirmar que A no ofrece registro ni escribe en el Diario.

La emulación y WebKit automatizado no acreditan este entrenamiento real.

## Publicación y finalización

La tarea completa termina en D, desplegada y verificada en producción, con Git
limpio y trabajo ajeno preservado. A o una Preview no equivalen a funcionalidad
completa. Antes de integrar, incorporar main vigente y verificar convivencia con
la retirada de Plantillas/analítica. No mezclar los PRs pendientes de otras tareas.

Antes de pedir autorización productiva: suite completa sobre el SHA candidato con
main vigente, destino/migraciones/activación/recuperación preparados. Publicar,
migrar y activar requiere autorización explícita; si merge publica, pedirla antes.
Smoke con datos ficticios y limpieza solo de sus registros, sin revertir tablas.

### Evidencia de implementación A

Comprobaciones locales aprobadas el 14/12/2026:

- 94 pruebas unitarias de entrenamiento, sin omisiones, incluida ejecución completa
  de 4800 s, multicircuito y recuperación estricta.
- 16 recorridos nuevos en Chromium móvil/escritorio: recarga en pausa, lados,
  cierre independiente, doble pestaña también al descartar, cambio de perfil,
  respuesta tardía tras logout, cuotas de almacenamiento y avisos de capacidades.
- 66 regresiones Chromium móvil/escritorio del temporizador v1, intervalos, historial
  de Fuerza, modo consulta y foco. Capturas en 390×844, 360×640, 667×375 y 1440×900;
  texto al 200%, controles visibles y Axe sin infracciones en la rutina.
- Build de producción (incluidos tipos), lint, catálogo de verificación, inventario
  de 69 migraciones y `git diff --check` aprobados. No se modificó ninguna migración.

WebKit local no inicia por `libxml2.so.2` ausente: un lanzamiento falló antes de
los casos y seis no se ejecutaron. No se presenta como cobertura aprobada; debe
verificarse en CI Ubuntu 24.04. El primer intento Chromium detectó falta de acceso
por teclado a instrucciones desplazables; se corrigió y Axe aprobó el caso final.

La Preview fue descartada por instrucción del usuario el 14/12/2026, que autorizó
publicar A directamente y luego pausó hasta integrar los otros cambios. No se creó
entorno Neon ni se cambiaron variables. La validación física en teléfono/iPhone
sigue pendiente posterior a publicación. B–D no están implementadas.

Reanudación del 15/12/2026: se incorpora main
`de50de4042299ed41ee828176df32db4161eab4d`, con analítica actualizada y retirada de
Plantillas. La integración automática no produjo conflictos de texto; el contrato
del Diario conserva ambas extensiones. Se mantienen las tablas/vínculos heredados,
la biblioteca dentro de Temporizador y el acceso actual al Diario. Se añade un
recorrido que conserva la recuperación al visitar Resumen y enlaces antiguos de
Plantillas antes de volver al temporizador.

Reverificación local de la integración: 109 pruebas unitarias de entrenamiento y
navegación y 50 recorridos Chromium móvil/escritorio aprobados, sin omisiones.
Incluyen los 18 casos de la rutina, Diario heredado y actual, Resumen y temporizador
v1. Build/tipos, lint, catálogo, enlaces y revisión del diff aprobados. No hay
cambios de esquema ni dependencias.

Las verificaciones anteriores del candidato `5180ec6` terminaron aprobadas:
[CI del PR](https://github.com/RadikeCosa/family-utils/actions/runs/49404588879) y
[suite completa manual](https://github.com/RadikeCosa/family-utils/actions/runs/49405180511).
Incluyen WebKit en Ubuntu 24.04; la limitación local no es una omisión remota.
Esta evidencia es histórica: incorporar main exige una nueva suite completa sobre
el SHA actualizado antes de publicar. El estado de publicación se registra en el PR #138.

Reproducción local (PostgreSQL 18 y build disponible):

```sh
node --experimental-strip-types --test --test-isolation=none src/lib/training/*.test.ts
npm run lint
npm run build
FAMILY_UTILS_TEST_DATABASE_URL=postgres://family:family@127.0.0.1:55432/champions_test \
  ./node_modules/.bin/playwright test --config playwright.training-diary.config.ts \
  --project=diary-mobile --project=diary-desktop tests/e2e/training-routine-timer.spec.ts
```

Estas comprobaciones por dominio no equivalen a suite completa ni autorización
productiva. El PR ejecutará CI y debe conservar su alcance y SHA como evidencia.

### Entrega B — biblioteca y sesiones personales

Registro de B: publicada y activada el 15/12/2026 por el [PR #140](https://github.com/RadikeCosa/family-utils/pull/140),
tras la entrega A integrada por el PR #138. B conserva el reloj y los intervalos acordados;
el editor de bloques, vueltas, alternativas y etapas sigue en C/D.

`TRAINING_ROUTINE_LIBRARY_ENABLED` habilita el contrato nuevo solo después de
aplicar `0079_training_routine_library.sql`. Con la bandera desactivada, A y v1
siguen funcionando sin consultar las tablas nuevas. No activar solo en interfaz:
el endpoint también exige Entrenamiento, temporizador y esta bandera. Las
mutaciones además exigen Diario escribible y acceso familiar vigente.

`GET /api/training/timer/v2` devuelve la biblioteca de la familia y exclusivamente
las notas, borrador y diez sesiones recientes del integrante autenticado. Requiere
`X-Timer-Scope`; no acepta filtros ni identificadores de propietario. `POST` usa
el mismo scope, comprobación de origen, límite de 512 KiB y transacción. Acciones:

- `initialize`: carga explícita con identidades estables y `ON CONFLICT DO NOTHING`;
  no sobrescribe fichas, rutinas ni eliminaciones.
- `saveRoutine`, `saveExercise`: creación con versión 0 o edición con versión actual;
  conflicto 409 conserva la copia del cliente. El contrato familiar rechaza campos
  de notas incluso dentro de las selecciones. Las fichas conservan sus alternativas
  directas; editar catálogo no actualiza las copias ya guardadas.
- `copyRoutine`: identidad nueva, copia solo configuración familiar. No duplica notas.
- `delete`, `restore`: borrado lógico con control de versión, sin afectar sesiones.
- `notes`: notas opcionales por integrante/rutina y dirección exacta de selección
  (circuito, vuelta, bloque y ejercicio); versión propia para conflictos. Una nota
  no puede apuntar a un ejercicio diferente. No se precargan valores desconocidos.
- `draft`: borrador privado versionado, permite estructura incompleta no ejecutable;
  el editor que lo consume corresponde a C. No admite notas dentro de configuración.
- `start`: UUID idempotente; congela configuración y copia solamente notas actuales
  del propietario que coincidan con las selecciones. Los recientes se derivan de
  estas sesiones; no hay retención que elimine el recibo de registro.
- `session`: consulta de una sesión por UUID, solo por su propietario, también en
  modo consulta. Incluye sus notas congeladas y vínculo propio al Diario.
- `register`: UUID de sesión + fecha civil + tiempo ejecutado en ms + esfuerzo
  opcional. Inserta Diario y vincula la sesión en una transacción. Repetir exactamente
  el envío confirma la misma anotación, incluso archivada; cambiar el contenido
  devuelve 409. No usa `sourceRoutineId` histórico ni `/api/training/sessions`.

El registro informa rutina completa/parcial y tiempo ejecutado sin pausas del
reloj. No inventa un intervalo continuo de horarios. La configuración completa y
notas se conservan en la sesión privada. Antes del envío, el cliente guarda el
UUID y contenido exacto en su recuperación local; un fallo de red mantiene un
estado pendiente y ofrece reintentar después de recargar, sin editar el contenido
incierto ni repetir la rutina mientras el envío siga pendiente.

La recuperación v2 acepta un sobre personal explícito, ligado al mismo scope
verificado. El cierre de sesión/cambio de perfil lo elimina. Los campos personales
no forman parte de `RoutineTimerConfig` ni se envían al guardar/copy familiar.
Las sesiones A previas siguen recuperándose sin notas y sin registro nuevo.

La pantalla de B permite cargar la biblioteca inicial, elegir y copiar rutinas,
consultar recientes, crear/editar nombre e instrucciones de fichas, eliminar y
restaurar, y guardar notas propias por selección. Las notas sin guardar bloquean
el inicio. El inicio toma una instantánea de las notas guardadas, consultable en
las instrucciones durante ejecución. Crear etapas, seleccionar reemplazos y
editar tiempos/circuitos se mantiene para C/D.

Verificación de B: pruebas de parser estricto y recuperación; integración con
familias ficticias, administrador sin acceso a notas ajenas, conflictos concurrentes,
sembrado que no restaura, sesiones congeladas, borrador privado y registro duplicado
simultáneo/tras archivado. Navegador móvil/escritorio: notas, ejecución, recarga,
respuesta perdida después de COMMIT, reintento único, CRUD de fichas, restauración,
copia familiar, contraste y Axe. Reejecutar las regresiones de A/v1 y Diario.

Publicación B autorizada explícitamente: suite completa del candidato con main
vigente, respaldo comprobado, migración aditiva 0079 por conexión directa,
publicación del código y activación de `TRAINING_ROUTINE_LIBRARY_ENABLED=true`.
La evidencia de despliegue y smoke está en el PR #140; no acredita C/D ni la
prueba física en teléfono.
Recuperación: desactivar esa bandera y volver al despliegue anterior conservando
las tablas y datos nuevos; no ejecutar DROP ni revertir migraciones aplicadas.

Comprobaciones locales de B (15/12/2026): 98 pruebas unitarias de Entrenamiento,
8 de integración específicas y 38 regresiones de API (Diario, actividad, analítica
v1) aprobadas sin omisiones. Se aprobaron 24 recorridos Chromium móvil/escritorio
para A/B, incluyendo pérdida de respuesta, recuperación con notas y ejecución
local en modo consulta. Axe detectó contraste heredado de la tarjeta clara y un
estilo que alcanzaba la pantalla de ejecución; ambos se corrigieron y las
regresiones de foco y catálogo aprobaron. WebKit queda a cargo de CI por la
limitación local de `libxml2.so.2` ya documentada.

Ensayo adicional: `pg_dump`/`pg_restore` 18 sobre dos bases locales sintéticas,
comparando configuración congelada, nota personal y 70 hashes de migraciones.
El build previo de A leyó Diario y leyó/escribió preferencias del temporizador v1
contra el esquema expandido, sin alterar las filas de biblioteca v2. En modo de
consulta B permite ejecutar con las notas propias guardadas en una sesión local,
que no intenta persistir ni registrar en Diario.

Revisión final B: 38 recorridos de convivencia (biblioteca, v1, Diario y Resumen)
aprobados. Se añadió el caso de cuota agotada antes del envío: no llama al registro
ni bloquea la fecha/descarte como operación incierta; aprobó en móvil y escritorio.
El primer intento de esa prueba tenía un selector ambiguo con el anunciador de
Next.js, que se acotó al temporizador. Los ocho casos de B aprobaron en Chromium.

### Entrega C — editor de un circuito

Implementación en preparación, sin publicación ni activación acreditadas. Mantiene
los ejercicios, instrucciones y tiempos de la plantilla inicial. El editor nuevo
se muestra solo con `TRAINING_ROUTINE_EDITOR_ENABLED=true`; la biblioteca B y el
motor siguen funcionando con esa bandera desactivada. La API conserva los controles
servidor de identidad, familia, propietario y modo consulta de B.

Permite crear una rutina, editar su nombre y el nombre del circuito, agregar,
eliminar y ordenar bloques, editar tipo/duración y asignar ejercicios a cada vuelta.
Las vueltas nuevas copian las selecciones de la última, con identidades nuevas;
reducir vueltas o quitar asignaciones exige confirmación. Entrada en calor y cierre
son opcionales, editables y de una sola vuelta. No ofrece agregar ni ordenar
circuitos en C. Las rutinas multicircuito se pueden ejecutar y copiar completas,
pero no abrir en este editor: nunca se recortan al guardar o recuperar.

En selecciones existentes ofrece exclusivamente alternativas directas del ejercicio
de esa vuelta. Las fichas nuevas se eligen del catálogo al asignar un bloque vacío.
Las alternativas se administran en la ficha del catálogo; incorporarlas a una
selección existente requiere «Actualizar esta ficha desde el catálogo». Esa acción
confirma el reemplazo de instrucciones y etapas copiadas; conserva duración.
Un reemplazo bilateral descarta las etapas/lados previos. No redistribuye segundos.
El editor permite editar las etapas de la selección y aplicarlas a todas las
vueltas con ese ejercicio dentro de la parte actual, sin modificar el catálogo.
El cierre sigue usando su ficha independiente, sin etapas de bici de dos minutos.

La validación muestra circuito, vuelta, bloque y ejercicio de cada error. Solo
permite guardar rutinas válidas; el borrador puede conservar campos vacíos o etapas
sin tiempo/indicación. El inicio sigue usando exclusivamente la rutina guardada y
validada, sin leer un borrador incompleto. Las notas quedan fuera del editor y del
payload familiar. Reordenar conserva identidades y notas existentes; copiar rutinas,
crear vueltas o elegir otro ejercicio no transfiere notas personales.

El autoguardado privado se serializa y conserva la última edición mientras hay
una petición pendiente. La pérdida de una respuesta se confirma leyendo el borrador
remoto y comparando contenido normalizado, independientemente del orden de JSONB.
Un conflicto de borrador conserva la copia local y exige elegir explícitamente
entre remoto y local. Al volver a biblioteca se confirma el borrador; un fallo
ofrece reintentar o salir conservando solo la última copia confirmada.

La migración aditiva `0080_training_routine_editor.sql` agrega `source_version` y
`cleared_at` al borrador. La versión del original se conserva entre dispositivos y
recargas, sin tomar silenciosamente una versión más nueva. Los borradores antiguos
con versión desconocida solo pueden guardarse como nueva rutina. Guardar el original
usa su versión base; si cambió, conserva el borrador y permite crear una copia.
El guardado familiar con `draftVersion` limpia el borrador confirmado en la misma
transacción. El descarte es lógico y los contadores no vuelven a uno: un dispositivo
con un borrador viejo no puede sobrescribir otro recreado después de descartarlo.
Las respuestas perdidas de un guardado familiar se confirman por identidad y
contenido; no eliminan un borrador más nuevo creado mientras tanto.

Extensiones compatibles del contrato B: `draft` admite `sourceVersion` nullable,
`clearDraft` exige versión y `saveRoutine` puede llevar `draftVersion`. No cambian
el contrato de sesiones/registro ni los vínculos históricos. El código B anterior
ignora las columnas nuevas. Aplicar 0080 antes de desplegar C; para recuperar,
desactivar la bandera del editor y volver al despliegue B, conservando datos.
La carga inicial no edita ni restaura fichas eliminadas.

Verificación específica del Diario solicitada por el usuario: crear y guardar una
rutina desde el editor, ejecutar vueltas y partes únicas, terminar y registrar la
fecha civil, esfuerzo opcional y tiempo realmente ejecutado. Comprobar la anotación
en la pantalla actual del Diario, la configuración congelada en la sesión y su
vínculo a esa entrada. Perder la respuesta después de COMMIT, recargar y reintentar
el mismo UUID/contenido debe producir exactamente una entrada. No registrar pausas
del reloj como ejercicio ni inventar horarios continuos. Probar además sesión
parcial y conservar las regresiones de registro de los otros temporizadores.

Verificación C: operaciones puras con identidades estables, reparto incompatible,
alternativas por vuelta, bilateral sin lados heredados, aplicación de etapas sin
mutación de catálogo, migración con borradores B existentes, conflicto de original
tras recarga, copia nueva sin notas, respuestas perdidas de borrador/guardado,
versiones monótonas después de descartar y multicircuito sin truncamiento. Navegador
móvil/escritorio y WebKit, teclado, texto al 200%, controles móviles y Axe.
La prueba física completa en teléfono/iPhone sigue siendo un pendiente separado.

Comprobaciones locales de C (15/12/2026): 104 pruebas unitarias de Entrenamiento,
25 pruebas de integración de editor/biblioteca/temporizador anterior y 38 recorridos
Chromium móvil/escritorio de A/B/C aprobados, sin omisiones. La revisión final del
editor incluye Axe también sobre el formulario de alternativas del catálogo.
El recorrido completo del Diario verifica la rutina editada de ocho segundos,
fecha y esfuerzo, contenido congelado y una única entrada tras recarga/reintento.

Se ensayó 0080 con borradores B previos, preservando configuración, propietario,
versión y notas; las columnas nuevas quedan null en los borradores antiguos.
Respaldo/restauración local con PostgreSQL 18: 71 hashes, sesiones, notas y metadatos
de borrador (incluido descarte y contador) conservados. Un build del código B
`6a0d9805cf819719540570726da96daad6570ec6` leyó Diario y biblioteca v2 y leyó/escribió
el temporizador v1 sobre el esquema ampliado, sin alterar la configuración familiar.
La compatibilidad se comprobó con datos ficticios y dependencias locales, sin
consultar ni restaurar producción como fixture. No se modificó el código B ni configuración global.

Estas comprobaciones no sustituyen CI completo del candidato con main vigente.
WebKit local conserva la limitación de libxml2 ya documentada; debe cubrirse en CI.
Publicar C, aplicar 0080 y activar su bandera requiere autorización explícita nueva.

## UX/UI de Fuerza — corte 1 (16/12/2026)

Navegación local dentro de Fuerza: **Mi rutina**, **Rutinas** y **Ejercicios**.
No cambia la navegación ni la ejecución de los demás temporizadores. Conserva
preparación oscura, tipografías y colores de fase. Este cambio no acredita una
publicación ni autoriza activar banderas.

Mi rutina muestra la selección utilizable y un inicio explícito. Sin selección
válida, explica cómo elegir otra y deshabilita inicio; no presenta la plantilla
interna como una selección guardada. Una copia reciente sin vínculo a un guardado
sí es ejecutable y se identifica como copia de sesión. La primera carga de la
biblioteca sigue siendo explícita y no sobrescribe datos. Borrador recuperable y
selección se muestran separados, sin reemplazos automáticos.

Las tarjetas de Rutinas permiten iniciar en una sola activación o usar/preparar
la selección para consultar bloques y notas. El inicio directo pasa configuración
y origen explícitos al flujo existente, conserva audio desde el gesto del usuario,
verificación de perfil, bloqueo entre pestañas, sesión congelada y protección de
doble inicio. Con cambios pendientes de notas o fichas, el inicio se deshabilita.
Copiar, editar, eliminar y restaurar siguen sujetos a permisos/versiones actuales.
El editor de rutinas y el modo foco no se rediseñan en este corte.

Ejercicios separa listado, ficha de consulta y formulario. Buscar opera localmente
sobre nombre e instrucciones, conserva el orden y no guarda ni envía consultas.
Normaliza Unicode NFC, mayúsculas y diacríticos, excepto **ñ**, que se conserva:
`bíceps` coincide con `biceps`; `muñeca` no equivale a `muneca`. Consulta vacía
muestra todos los ejercicios de la vista activa. Eliminados se consultan por
separado; actualizar una ficha no cambia las copias de las rutinas.

Carga fallida no equivale a biblioteca vacía. Reintentar y actualizar conservan
selección, notas y formularios locales pendientes. Catálogo vacío y búsqueda sin
resultados tienen mensajes distintos; las rutinas con copias guardadas siguen
siendo ejecutables. Cambiar entre vistas conserva el formulario de ficha y las
notas; salir o abrir el editor exige confirmar los descartes correspondientes.
No cambian API, esquema, permisos, motor, tiempos, persistencia ni dependencias.

Verificación del corte: búsqueda Unicode, inicialización/errores, cambios sin
guardar entre vistas, inicio directo exactamente una vez, copias recientes,
eliminación/restauración y catálogo vacío. Capturas usan perfiles y datos ficticios
sin notas privadas, con móvil, horizontal, escritorio, texto al 200%, teclado,
controles de 44 px, desbordamientos y Axe. La evidencia del PR distingue cobertura
local, CI y pruebas físicas pendientes.

## UX/UI de Fuerza — corte 2: editor (16/12/2026)

Se apila sobre el corte 1, sin integrarlo ni acreditar publicación. No modifica
la ejecución ni el resumen. Conserva la preparación oscura, fuentes, colores,
editor de un circuito, API, esquema, permisos, persistencia y dependencias.

El editor separa estructura y detalle de bloque. Abrir un bloque lleva el foco
a su encabezado; volver devuelve el foco a su botón en la estructura. Las vueltas
se eligen dentro del bloque y conservan asignaciones independientes. La duración
total sigue proviniendo de `routineTotalSeconds`; no cambia el motor ni el cálculo.
Guardar original, guardar como nueva, borrador, conflictos y reintentos mantienen
el cliente y sus versiones actuales. Las notas privadas siguen fuera del editor.

Asignar un bloque vacío muestra fichas activas del catálogo; reemplazar una selección
muestra **exclusivamente sus alternativas directas** con la regla existente. Buscar
es local sobre nombre e instrucciones: ignora mayúsculas y tildes, conserva ñ como
letra distinta de n y no envía ni persiste consultas. Consultar instrucciones no
selecciona. Elegir/reemplazar es explícito, afecta la vuelta actual y conserva la
duración del bloque. Las copias existentes solo se actualizan desde el catálogo
mediante la acción y confirmación anteriores. Catálogo vacío, falta de alternativas
y búsqueda sin resultados tienen mensajes distintos; los errores de actualización
conservan la última lista y permiten reintentar. No hay filtros de músculo/equipo.

Duraciones de bloque y etapa se presentan en dos campos: minutos y segundos.
Conversión exacta: `durationSeconds = minutos * 60 + segundos`; representación
inversa de un entero: `minutos = floor(durationSeconds / 60)`, `segundos = durationSeconds % 60`.
No se redondea, trunca, ajusta ni redistribuye un valor ingresado. Los campos aceptan
minutos enteros no negativos y segundos enteros de 0 a 59; total de 1 a 3600 s
(0:01 a 60:00) para completar. Se conservan los límites actuales: borrador admite
0 incompleto; hasta 100 etapas por selección, 50 bloques en total, 1–100 vueltas
y cuatro horas por rutina válida. Vacío se convierte en cero; entrada fuera de
rango o decimal conserva el texto local con error y envía cero incompleto al
borrador, nunca un tiempo redondeado. Recargar recupera ese cero, no el texto
inválido; completar los campos restablece un entero válido con el flujo existente.

El indicador «faltan/sobran» compara exclusivamente la suma de etapas de la selección
con **la duración del bloque seleccionado**, no con la vuelta o la rutina. Es solo
presentación: no altera segundos, validadores ni etapas. Sin etapas se usa el bloque
completo, como antes. No agrega pausas ni cambia instrucciones de ejecución.

Medición de activaciones, desde un bloque ya abierto y sin contar escritura ni
scroll: asignar una ficha visible pasa de abrir selector + elegir (2) a Elegir (1);
reemplazar una alternativa visible pasa de abrir selector + elegir (2) a Reemplazar
(1). Buscar un nombre conocido requiere enfocar búsqueda y elegir resultado (2);
antes no había búsqueda local por nombre/instrucciones en el editor. Consultar una
ficha agrega una activación opcional y no reemplaza por sí solo. Iniciar desde
Mi rutina sigue en 1 y desde una tarjeta de Rutinas sigue en 1 (corte 1). Para abrir
otro bloque se vuelve explícitamente a la estructura; no se transfiere selección.

Referencias de patrones, enlaces comprobados el 16/12/2026:
[Hevy](https://www.hevyapp.com/features/) y [Strong](https://www.strong.app/).
Solo búsqueda, separación consulta/selección y controles accesibles; sin copiar
marca, textos ni diseño ni incorporar sus datos o filtros.

## UX/UI de Fuerza — corte 3: ejecución y resumen (16/12/2026)

Se apila sobre el corte 2 aprobado, sin integrar ni publicar los cortes anteriores.
Se conserva el motor, API, esquema, permisos, persistencia, tiempos, dependencias,
banderas, tipografías y colores de fase. Los demás temporizadores mantienen su
presentación: la variante se habilita únicamente al renderizar la rutina de Fuerza.

Durante Fuerza, el nombre, lado y reloj preceden las indicaciones de la etapa. El
reloj dice **Tiempo restante del bloque** y sigue leyendo `blockRemainingMs`, como
antes. Instrucciones extensas y notas guardadas se consultan con **Instrucciones**;
el panel pertenece al área desplazable y no tapa los controles de pausa/reanudación.
Muestra la ficha y etapa congeladas de la sesión, y la nota privada correspondiente
a ejercicio, bloque y vuelta. No consulta fichas actualizadas ni modifica copias.
Las indicaciones de etapa siguen visibles y los anuncios semánticos se conservan.

Abrir/cerrar el panel no llama a pausa, reanudación, guardado, selección, registro
ni cambio de sonido. El reloj continúa si estaba ejecutándose y permanece en pausa
si ya lo estaba. El encabezado recibe foco al abrir; cerrar o Escape devuelve el
foco al botón. Cambiar de etapa actualiza las instrucciones a la etapa actual sin
pausar. Se conserva el menú de otras acciones y sus confirmaciones y bloqueos.

El resumen distingue **Rutina completa/parcial**, nombre congelado y tiempo ejecutado
(`workMs + restMs`). Presenta ejercicio (`workMs`), descanso (`restMs`), pausas
(`pausedMs`) y duración prevista (`totalMs`) de la instantánea existente. No suma
pausas al registro ni calcula un resultado nuevo. Los relojes usan `focusClock`
existente; la conversión/redondeo de registro del servidor también permanece igual.
Fecha, esfuerzo, enviar, respuesta incierta, reintento, registrado, modo local,
repetir y descartar conservan funciones, restricciones y carga útil anteriores.
El estado incierto mantiene fecha/esfuerzo y repetir/descarte bloqueados para
reintentar el mismo identificador. No se añaden estadísticas ni métricas guardadas.

Controles de Fuerza ≥44 px, contraste, teclado, foco, zonas seguras, texto realmente
ampliado al 200% y desbordamientos se comprueban con Chromium móvil/escritorio y
WebKit, en 360×640, 667×375 y 1440×1000. Los controles de ejecución permanecen fuera
del desplazamiento del contenido. Las capturas usan familias/perfiles ficticios y
ninguna nota privada. Las pruebas cubren lectura sin alterar la sesión, estados de
resumen y registro único después de respuesta perdida, además de regresiones de
biblioteca, editor y temporizadores compartidos. La evidencia final del PR distingue
verificación local, CI y prueba física de audio/Wake Lock todavía no acreditada.

Activaciones para iniciar, encontrar/elegir y reemplazar se conservan respecto del
corte 2. Abrir instrucciones tiene un acceso directo; cerrarlas, un botón o Escape.
Referencias de patrones de jerarquía y controles: [Hevy](https://www.hevyapp.com/features/)
y [Strong](https://www.strong.app/), enlaces recomprobados el 16/12/2026, sin copiar
textos, diseño ni marca.

## Ajuste visual — 17/12/2026

La ejecución muestra una sola vez el nombre cuando bloque y ejercicio coinciden,
también en Siguiente. En calentamiento se evita repetir Entrada en calor junto
a Calentamiento. En desktop (desde 1024 px), la descripción del ejercicio ocupa
hasta tres líneas bajo el título. Instrucciones conserva el texto completo y las
notas en todos los tamaños; móvil mantiene la vista compacta. Sin cambios de
motor, duración, persistencia ni permisos. Este registro no acredita publicación.
