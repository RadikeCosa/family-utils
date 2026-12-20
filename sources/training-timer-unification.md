# Temporizador único — implementación por fases

> Estado actual del reinicio: después de la transición, Diario muestra únicamente
> el mes calendario en curso, en consulta. Temporizador, Resumen, Registrar
> actividad, Anotar descanso y Planificar entrenamiento muestran «En construcción».
> Las secciones posteriores que describen formularios o ejecución son antecedentes;
> no habilitan esas funciones en esta etapa. No se alteran API, permisos, migraciones
> ni registros históricos. Antes de la transición se conserva la presentación antigua.


## Estado y alcance aprobado

Maquetas aprobadas explícitamente en este chat. Fases 1–4 implementadas localmente;
Fase 5 implementada en código y documentación. El usuario dispensó explícitamente
las pruebas con cinco personas y dispositivos reales y autorizó publicar y activar;
se mantienen los controles automáticos previos a publicación. No acredita publicación ni habilita
activación. Se conserva API, esquema y datos persistidos; cambia la interfaz.

La propuesta usa una secuencia editable sin categorías: un ejercicio sirve de
cuenta regresiva; ejercicio y descanso repetidos sirven de intervalos; varios
pasos forman un circuito. Se retira la creación de Fuerza y la preparación
independiente de HIIT de la pantalla nueva. El historial del diario
se conserva. La aprobación visual habilitó la Fase 2, sin autorizar producción.

Contrato vigente de persistencia: [Diario](training-diary.md#configuraciones-reutilizables-del-temporizador-por-bloques).
Las utilidades de `src/lib/training/timer-sequence.ts` están conectadas al editor
y al cliente de configuraciones. Se conserva el motor monotónico de circuitos,
la API existente, sus versiones, permisos, aislamiento y comprobantes de operación.

## Modelo, límites y compatibilidad

| Interfaz | Formato actual `BlockTimerConfig` |
| --- | --- |
| Filas ordenadas | `blocks[]` |
| Nombre | `blocks[i].name` |
| Ejercicio / descanso | `blocks[i].kind`: `work` / `rest` |
| Minutos y segundos | `blocks[i].durationSeconds = 60 * minutos + segundos` |
| Repeticiones | `rounds` |
| Tiempo entre pasos | `changeSeconds` |
| Omitir descanso final | `omitFinalRest` |

Sin nuevo formato, migración ni endpoint. Descansos iniciales, finales y
consecutivos son representables y no se fusionan. Se requiere al menos un ejercicio.

- De 1 a 50 filas para iniciar; borrador vacío permitido. De 1 a 100 repeticiones.
- Cada fila: 00:01–60:00 (3600 s). Minutos enteros 0–60 y segundos enteros 0–59;
  con minutos = 60, segundos = 0. 00:00, 60:01 y fracciones son inválidos.
- Nombre obligatorio hasta 80 caracteres; nombres repetidos permitidos.
- Tiempo entre pasos: 0–60 s. Cero elimina la transición.
- Total expandido máximo de cuatro horas inclusive.
- Un valor vacío o inválido de duración se guarda como null en el borrador;
  los campos crudos se conservan localmente mientras se corrigen. No redondear
  ni limitar silenciosamente. Recargar restaura null como campos vacíos.
- Borradores incompletos o por encima de cuatro horas se conservan, pero no se
  inician ni guardan con nombre. No mostrar un total válido para esos borradores.

El tiempo entre pasos se agrega entre todas las filas ejecutadas, incluidos
los descansos, y entre repeticiones. No precede la primera fila ni sigue la última.
Ayuda: «Se agrega entre ejercicios y descansos, también al repetir la secuencia».
Es una transición excluida del diario; un descanso es una fila que sí cuenta.

La omisión aparece solo si la última fila es descanso. Elimina únicamente esa
fila y su transición anterior en la última repetición. No elimina la cadena de
otros descansos ni los de repeticiones anteriores. Si la última fila es ejercicio,
se conserva el valor interno pero se ignora al ejecutar.

### Tipos anteriores

| Tipo | Persistencia actual y tratamiento |
| --- | --- |
| Cuenta regresiva | No existe como tipo independiente. Se expresa con un ejercicio, una repetición y transición cero. |
| Intervalos / HIIT | Solo configuración en memoria, sin borradores/guardados/recientes persistentes. El nuevo editor permite ejercicio + descanso y repeticiones. |
| Por bloques / Circuito | Único tipo con configuración persistente. Restaurar sin modificar nombres, orden, tiempos, opciones, identificadores, versiones o vínculo al guardado. |
| Fuerza guiada | Solo memoria. No hay guardados de Fuerza que mostrar o migrar. Se retira el acceso; los registros del diario permanecen. |

La preferencia histórica `mode` seguirá aceptándose, pero no elegirá la nueva
pantalla. No equivale a una configuración. No convertir sesiones abiertas en
pestañas antiguas: terminar o descartar antes de actualizar.

Se acepta retirar la preparación independiente de HIIT. No reemplazarla por un
descanso inicial: este cuenta para el diario y se repite en cada vuelta; aquella
ocurría una vez y no contaba. Recuperar preparación independiente queda fuera.

## Precedencia y confirmación de reemplazo

1. Dentro de la misma pantalla montada y perfil: conservar la copia local,
   incluidos cambios pendientes; refrescar la biblioteca no reemplaza esa copia.
2. Al cargar: usar el borrador del servidor, aunque esté incompleto o vinculado
   a un guardado más reciente. No reemplazarlo por el contenido del guardado.
3. Sin borrador: nuevo ejercicio de 01:00, una repetición, transición cero y
   omisión desactivada. No se reemplazan borradores anteriores con ese valor.
4. Guardados y recientes se cargan únicamente por acción explícita.

Una recuperación fallida no habilita el editor ni escribe un valor inicial;
permite reintentar. «Última configuración» significa borrador, sin otra fuente.

La base de comparación es la última configuración restaurada, cargada o guardada
explícitamente. Comparar orden, nombres normalizados, tipos, duraciones,
repeticiones, transición y omisión, aun cuando esta última no aplique. Excluir
sonido, paneles y metadatos. El autoguardado no cambia esa base. Recargar establece
como base el borrador recuperado.

«Nuevo» y cargar otro contenido confirman si hay diferencias: explican que se
reemplazará el borrador; cancelar conserva todo. El autoguardado no crea un
historial recuperable de borradores.

## Fórmulas y diario

Para configuración válida: n filas, R repeticiones, S suma de segundos por fila,
c segundos entre pasos, dₙ duración de la última fila, o = 1 solo cuando se omite
la última fila de descanso; de otro modo o = 0. N = R × n − o.

**Total previsto:** T = R × S − o × dₙ + c × max(N − 1, 0).
Incluye descansos y transiciones ejecutables; no pausas. Un resumen parcial conserva
el previsto y muestra el ejecutado por separado.

**Diario:** D = floor((workMs + restMs) / 1000), sumando antes de truncar.
Excluye transiciones y pausas. Solo cuenta lo efectivamente ejecutado, incluida
la parte consumida de una fase interrumpida. Una fila omitida aporta cero.

| Caso comprobado contra el motor | T | D completo |
| --- | --- | --- |
| Ejercicio 10 s + descanso 5 s; R=2, c=2, omisión activa | 29 s | 25 s |
| Ejercicio 10 s + descansos 5 s y 7 s; R=2, c=2, omisión activa | 45 s | 37 s |
| Ejercicio 10 s + descanso 5 s + ejercicio 3 s; R=2, c=2, omisión activa | 46 s | 36 s |
| Bici 300 s + descanso 40 s + cuatro ejercicios de 60 s + descanso 90 s; R=6, c=3, omisión activa | 4050 s (67:30) | 3930 s (65:30) |

En el tercer caso las fases son idénticas con omisión activa/inactiva. En el
segundo solo se elimina el último descanso de 7 s. En el cuarto: S=670, N=41;
T=6×670−90+3×40=4050. Estas comprobaciones ejecutan el reloj hasta completarlo;
no dependen solamente de inspección estática o de la misma fórmula.

«Terminar y revisar» toma una muestra final única y abre resumen; no registra.
Con menos de 1000 ms de ejercicio: «Sesión finalizada» y «No se puede registrar
esta sesión: completá al menos 1 segundo de ejercicio». Mostrar tiempos ejecutados,
«Registrar en mi diario» deshabilitado y asociado al mensaje, «Repetir» y «Volver
al temporizador». Volver descarta ese resumen sin confirmación adicional.
Desde 1000 ms se habilita registro editable; fecha del primer ejercicio en zona
familiar Buenos Aires. Tras guardar, el resumen muestra la duración confirmada
por el diario (o «Sin duración» si se eliminó), incluyendo las correcciones manuales.

Bloqueos inmediatos ante doble inicio, finalización o envío. Clave única por sesión
terminada, conservada al cerrar/reabrir formulario. Respuesta perdida: congelar y
reintentar el mismo contenido/clave. Tras éxito no ofrecer registro nuevo para
esa sesión; mostrar enlace al diario. «Repetir» crea sesión y operación nuevas.

## Interfaz implementada y aprobación visual

Pantalla compacta con «Nuevo», «Mis temporizadores», filas plegadas, agregar ejercicio
o descanso y repeticiones. Solo una fila abierta con nombre, minutos, segundos,
acciones de orden/eliminación y «Listo». «Más ajustes» contiene transición, omisión
y sonido; sus valores activos quedan resumidos al plegar. Duración total y un
único «Iniciar» permanecen accesibles sin tapar contenido.

Biblioteca fuera del camino principal con 100 guardados y 10 recientes. Formularios
propios de nombre, actualizar/guardar copia y acciones secundarias de renombrar o
eliminar. Preservar autoguardado a 800 ms, conflictos y permisos actuales.

Ejecución con actividad y reloj principales, etiqueta «Tiempo restante», repetición
y siguiente paso secundarios. Pausar/Reanudar principal; sonido y Más opciones
secundarios. Cambio con destino y barra sin reloj. Resumen con tiempo para diario,
registro principal y desglose plegado. Mantener pausa por ocultamiento/interrupción,
reanudación manual y pantalla completa.

Maquetas locales de Fase 0: edición, fila abierta, error, circuito largo, biblioteca
vacía/con datos, conflicto, ejercicio, descanso, pausa, cambio y resúmenes parcial,
completo, no registrable y registrado. Son propuestas independientes de la app,
sin solicitudes a la API, persistencia familiar, audio ni reloj real.

## Fases y aceptación

| Fase | Terminado |
| --- | --- |
| 0 | Maquetas aprobadas explícitamente; tamaños móvil, horizontal y escritorio revisados. |
| 1 | Funciones del modelo integradas; pruebas de duración 1–3600 s, inválidos, equivalencias, recuperación, comparación y T/D frente al motor. |
| 2 | Editor y nuevo valor inicial integrados tras aprobación visual; creación, orden, borradores, Nuevo, teclado y capturas aprobados. |
| 3 | Biblioteca integrada y pruebas de CRUD, carga, versiones, conflictos y aislamiento. |
| 4 | Ejecución/resumen integrados; pausas, parciales, 0/999/1000 ms y doble registro/respuesta perdida cubiertos. |
| 5 | Textos, retirada de accesos y contrato actualizados. Pruebas con usuarios/dispositivos dispensadas; WebKit y CI completo requeridos para esta publicación. |

No publicar estados intermedios ni activar sin autorización explícita.

Prueba con cinco personas nuevas en la interfaz, sin ayuda:

| Tarea | Máximo | Éxito mínimo |
| --- | --- | --- |
| Preparar e iniciar 5 minutos de ejercicio | 45 s | 4/5 |
| 40/20, ocho repeticiones, sin descanso final | 120 s | 4/5 |
| Cargar guardado, cambiar ejercicio a 90 s e iniciar | 90 s | 4/5 |
| Identificar actividad/tiempo restante, pausar y reanudar | 20 s | 5/5 |

Registrar errores, tiempo y primera acción equivocada. Si falla cualquier umbral,
corregir el recorrido y repetir con cinco personas nuevas antes de publicar.
Estos criterios eran el acuerdo inicial. El usuario dispensó expresamente esta
prueba y la de dispositivos reales al autorizar la publicación el 09/12/2026.

Riesgos: borradores aún sin confirmar y sesiones en memoria no se recuperan;
pestañas antiguas requieren compatibilidad y conflictos; audio/Wake Lock requieren
dispositivos reales. Verificar destino antes de publicar. Descanso exclusivo y
preparación independiente quedan fuera. Cinco participantes no constituyen una
validación estadística general.

## Evidencia local — Fases 0 y 1, 09/12/2026

- 71 pruebas unitarias de entrenamiento aprobadas, sin omitidas. Incluyen 11
  casos nuevos de Fase 1 y recorrido de los 3600 valores de duración admitidos.
- Tipos, lint, catálogo de verificación y revisión de espacios del diff aprobados.
- Maquetas: 15 estados por cuatro tamaños sin desborde horizontal; recorrido
  local de editar, iniciar, pausar, abrir opciones y terminar; registro deshabilitado
  bajo un segundo. Sin errores de JavaScript en esa revisión.
- Se inspeccionaron capturas de edición compacta, fila abierta, error y ejecución.
  Los tiempos de las maquetas son ilustrativos; el reloj real solo se prueba en
  las suites del modelo. No acreditan pruebas con usuarios, audio ni Wake Lock.
- No se ejecutaron suites con base de datos, build de producción ni CI en esta
  fase: no se modificaron handlers, esquema ni pantallas. La verificación completa
  sigue pendiente antes de publicar.
- El chequeo local de instalación de skills detectó una copia preexistente de
  `neon` distinta del lock; fue preservada. Esta fase no usa Neon ni cambia skills.

Reproducir las comprobaciones del código:

```sh
node --experimental-strip-types --test --test-isolation=none src/lib/training/*.test.ts
npm run typecheck
npm run lint
node scripts/verification-impact.mjs --check
git diff --check
```

La aprobación de maquetas no autoriza publicar, migrar producción ni activar
banderas. La aplicación sigue usando `TRAINING_HIIT_ENABLED` como nombre histórico
de la bandera del temporizador; no se cambian variables del destino.

## Evidencia local — Fases 2–5, 09/12/2026

La aprobación explícita de las maquetas habilitó la integración. Se retiraron
los componentes de las pantallas separadas HIIT/Fuerza; se conservan sus motores
y las pruebas de compatibilidad. No cambian esquema, formato canónico, hashes de
configuraciones, endpoint ni reglas de autorización. El editor único usa el
borrador existente y comparte guardados/recientes para todas las secuencias.

Comprobaciones aprobadas:

- 73 pruebas unitarias de entrenamiento, sin omitidas.
- 42 comprobaciones de integración de entrenamiento: migraciones, restricciones,
  versiones, pertenencia, privacidad, idempotencia, conflictos, límites y consulta.
- 82 recorridos de navegador en Chromium móvil/escritorio: diario, registro de
  actividad, temporizador y matriz visual del foco, incluidas capturas de regresión.
- 6 recorridos de entrenamiento anterior, 15 de interfaz unificada en Chromium y
  3 de accesibilidad general. Incluyen inventario de pantallas en varios tamaños.
- Comprobación adicional del temporizador compilado final: 28 recorridos en
  Chromium móvil/escritorio, todos aprobados. Cubre edición con Enter sin iniciar
  accidentalmente, biblioteca, borrador antiguo con modo Fuerza, confirmación de
  Nuevo, recuperación incompleta, conflicto, pausa/cambio, repetición, respuesta
  perdida, doble envío, consulta y umbrales de 0/999/1000 ms de ejercicio.
- El resumen registrado refleja la duración confirmada por el diario si se corrige
  manualmente; las fracciones de ejercicio inferiores a un segundo se muestran
  como «menos de 1 s». El diario sigue truncando después de sumar.
- Compilación de producción, tipos, lint, inventario de migraciones (67), catálogo
  de verificación y revisión de espacios del diff aprobados.
- Capturas reales de edición, error, biblioteca vacía, conflicto, ejecución y
  resúmenes. El temporizador se revisó a 390×844, 360×640, 667×375 y 1440×900,
  con controles principales visibles; edición con texto al 200% sin desborde
  horizontal. Axe no detectó violaciones en editor, biblioteca, ejecución ni
  formulario de registro. Las capturas usan únicamente perfiles ficticios.

Las suites se ejecutaron secuencialmente. PostgreSQL local es 18.7. Se detectó
una inconsistencia previa en `champions_test`: la tabla `training_timer_drafts`
existe, pero la migración que la declara no figura aplicada. El intento de
migración abortó transaccionalmente; no se borraron tablas, alteraron hashes ni
marcaron migraciones manualmente. Las integraciones y suites compartidas usaron
una base local nueva creada por `diaryDatabase`, migrada desde cero y eliminada
al finalizar. Los recorridos especializados también crearon sus bases aisladas.

Limitaciones y pendientes antes de publicar:

- WebKit no pudo iniciar en este equipo Ubuntu 26.04 por dependencias del sistema
  ausentes (el primer error es `libxml2.so.2`). Los 12 intentos de la primera ronda
  fallaron antes de ejecutar los casos. No se presentan como cobertura aprobada ni
  como fallos de producto. No se instalaron dependencias globales ni se sustituyó
  el navegador por Chromium bajo el nombre WebKit.
- Falta ejecutar WebKit en un entorno compatible, la prueba con cinco personas,
  audio/Wake Lock y lectores de pantalla en dispositivos reales.
- No se ejecutó CI remoto ni la suite completa del catálogo sobre un SHA candidato
  con main vigente. La evidencia local es por dominio y controles compartidos;
  no habilita producción. No hubo publicación, cambios de variables ni activación.

Los archivos de navegador conservan nombres históricos (`training-hiit` y
`training-strength-timer`) para mantener el catálogo: ahora verifican intervalos
en secuencia única y compatibilidad del historial/preferencias, respectivamente.
No conservan accesos a los modos retirados ni omiten esos recorridos.

Recorridos finales del temporizador (con PostgreSQL 18 local disponible):

```sh
FAMILY_UTILS_TEST_DATABASE_URL=postgres://family:family@127.0.0.1:55432/champions_test \
  ./node_modules/.bin/playwright test --config playwright.training-diary.config.ts \
  --project=diary-mobile --project=diary-desktop \
  tests/e2e/training-block-timer.spec.ts tests/e2e/training-hiit.spec.ts \
  tests/e2e/training-strength-timer.spec.ts
```

Ese comando no certifica WebKit. La condición de cinco personas fue dispensada por el usuario. Los controles de
[publicación](deployment.md) se conservan para ejecutar la publicación autorizada.
Recuperación prevista: volver a una versión compatible con 0076, conservando
configuraciones y entradas; no revertir destructivamente el esquema ni los datos.


## Autorización de publicación — 09/12/2026

El usuario dispensó pruebas con cinco personas y dispositivos reales y autorizó
publicar y activar. Se sigue el procedimiento de publicación del proyecto y las
guías de despliegues y variables de Vercel; no se instala ni cambia ningún servicio.

Destino confirmado: proyecto Vercel `family-utils`, equipo `radikecosas-projects`,
dominio `family-utils-umber.vercel.app`. Versión previa: main
`8c2aef9914fa6a4985842b2bfbc961b3b7b98149`, despliegue
`dpl_5BKjVWMEv6ZHfdhXr8sCncGG1qUu`, READY/production. El candidato se prepara en
una rama aislada desde ese main, conservando el árbol de trabajo original.

- Migraciones: ninguna en esta entrega. Se verificaron 67 aplicadas y las tablas
  del temporizador mediante una consulta de metadatos en Neon `family-utils`,
  rama `production`; no se consultaron anotaciones ni datos familiares.
- Publicación: PR y suite completa manual de CI sobre el SHA candidato con main
  vigente incluido. WebKit se verifica en el entorno compatible de CI; la falta
  de bibliotecas del equipo local no se convierte en una omisión aprobada.
- Activación: `TRAINING_ENABLED`, `TRAINING_DIARY_ENABLED`,
  `TRAINING_ACTIVITY_FORM_ENABLED` y `TRAINING_HIIT_ENABLED` ya están en true en
  producción. El código nuevo queda activo al desplegar; no cambiar estas variables
  ni ejecutar transición del diario.
- Recuperación: volver al despliegue previo identificado arriba o revertir el
  cambio de código. El formato y el esquema son compatibles; conservar borradores,
  guardados, recientes e historial. No borrar datos ni revertir migraciones.

La dispensa humana no sustituye CI completo ni las comprobaciones del destino.
El resultado final de publicación se acredita con PR, SHA, ejecución y despliegue,
no con la existencia de este documento preparatorio.

### Corrección posterior de foco

La primera suite completa del candidato aprobó, pero la de main encontró un fallo
intermitente en WebKit al editar repeticiones después de cerrar una fila. Se
restauró el despliegue previo. La reproducción aislada confirmó que el retorno de
foco pendiente en `requestAnimationFrame` podía interrumpir la siguiente edición.
El foco se restaura ahora en el mismo ciclo de actualización de la interfaz, antes
de aceptar otra interacción. Una regresión que demora los fotogramas falla con la
versión anterior y comprueba que Repeticiones conserva el foco y el valor escrito.
