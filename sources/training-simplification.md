# Entrenamiento simplificado — 16/12/2026

## Alcance y estado

Implementación local del acuerdo: Diario de actividad realizada, biblioteca única
de temporizadores y Resumen con tres indicadores. Este documento no acredita
publicación, migración productiva, activación ni validación en teléfono físico.
Conserva Next.js, React, CSS Modules, Drizzle, pg y autenticación existentes.

## Diario

El inicio muestra recientes agrupados por fecha con la semana arriba. Elegir un
día filtra; Hoy elige hoy; Ver recientes retira fecha y rango. El listado trae
extracto y duración; tocar una tarjeta abre el detalle. Buscar y archivo viven en
un desplegable; la búsqueda sigue privada en el fragmento y el cuerpo POST.

Registrar actividad y Anotar descanso crean resultados hasta hoy familiar. Se
retiran del recorrido la creación de planes, el selector plan/resultado y la copia
planificada. Los planes anteriores conservan consulta, edición, reprogramación,
resultado, omisión y archivo. Los contratos API anteriores siguen disponibles.
Copiar actividad abre un formulario nuevo, sin intervalo horario heredado, y
requiere guardar explícitamente. Las opciones administrativas están plegadas.
Intensidad, título alternativo y bloques se ubican en Más detalles.

GET `/api/training/entries?view=history` agrega historial descendente por fecha/id,
con límite/cursor existentes y fechas hasta hoy. `from`/`to` opcionales filtran un
rango inclusivo. No se combina historial con `date`. El cursor se liga también a
vista y rango, integrante/familia, filtros, revisión y día familiar. La consulta
por fecha conserva su contrato. Las proyecciones incluyen duración sin bloques.
`desde` y `hasta` son parámetros de navegación desde el gráfico; el regreso al
Resumen conserva período y página de serie.

## Resumen

Se muestran días activos y tiempo registrado del período, y constancia como racha
actual histórica de semanas con actividad. Conserva la definición vigente de racha
(última actividad esta semana o la anterior), sin inventar una meta. El tiempo
indica cobertura solo si falta duración y no convierte ausencias en cero.

El gráfico principal representa días activos semanales o mensuales; cada barra
es un botón con valor/rango accesible que abre el Diario filtrado. Conserva páginas,
escala común y períodos parciales. Se retiran de la vista sesiones, promedio,
récords, calendario duplicado, esfuerzo y comparaciones; la API de analítica
conserva todos esos campos para compatibilidad. Cuatro semanas es el valor inicial.

## Temporizadores comunes

`TRAINING_TIMER_UNIFIED_ENABLED=false` deja la biblioteca nueva desactivada. La
ruta v3 requiere Entrenamiento, temporizador y esta bandera; no depende de las
banderas de biblioteca/editor v2. Las escrituras siguen exigiendo Diario habilitado.
El cliente anterior permanece disponible con la bandera nueva apagada.

La biblioteca abre con Temporizadores y accesos a Bloques y Ejercicios. Filtra por
nombre y visibilidad, con recientes, borradores anteriores y eliminados plegados.
No carga la plantilla de fuerza automáticamente. El botón explícito conserva la
carga inicial idempotente de rutina y catálogo.

Jerarquía de interfaz: temporizador → bloques (grupos con vueltas) → pasos de
ejercicio/descanso. Conserva el formato interno `RoutineTimerConfig` v2; la API
v3 añade por grupo `changeSeconds` y `omitFinalRest`. Las etapas de un ejercicio
mantienen lados, instrucciones, alternativas y selecciones por vuelta. El uso
simple genera una selección local con nombre e indicación inicial iguales; no
requiere crear una ficha en el catálogo. No se infiere una prescripción física.

Los límites siguen siendo 50 pasos en total, 1–100 vueltas por bloque, 1–3600 s
por paso y cuatro horas expandidas, incluyendo descansos y transiciones. El total
omite solo el descanso final del grupo que tenga esa opción. Las transiciones se
insertan entre pasos y vueltas de ese grupo; no añaden una transición entre grupos.
No son tiempo registrado en el Diario. Calentamiento/cierre tienen una vuelta.

El editor común permite varios bloques, orden, duplicación y extracción de un
bloque guardado. Insertar un bloque copia contenido con identidades nuevas de
grupo/pasos/vueltas: no conserva vínculo vivo ni copia notas privadas. Guardados
nuevos personales por defecto; Familia requiere elección explícita. Los familiares
pueden ser administrados por integrantes autorizados de esa familia. La visibilidad
de un guardado se conserva al editar; una copia nueva puede elegir visibilidad.
Las notas y sesiones siguen privadas incluso frente a administradores.

El borrador del temporizador se autoguarda con versión y recuperación de conflictos;
el guardado con nombre es explícito. Los bloques editados independientemente se
guardan explícitamente y confirman descarte al salir con cambios. Iniciar congela
la configuración, verifica identidad y protege con Web Locks. Ocultar o interrumpir
pausa; recuperar vuelve en pausa sin contar ausencia. El registro en Diario sigue
siendo explícito e idempotente, con tiempo ejecutado sin pausas/transiciones.

## API, migración y compatibilidad

GET/POST `/api/training/timer/v3` mantiene `X-Timer-Scope`, origen y respuestas
`private, no-store`. GET devuelve biblioteca visible, bloques, catálogo familiar,
notas/borrador/recientes propios y copias recuperables de los dos borradores previos.
No acepta identidad ni filtros por query string.

Las acciones v2 se conservan con autorización por visibilidad y parseo v3. Se agregan
`saveBlock`, `deleteBlock`, `restoreBlock`; `saveRoutine`/`saveBlock` aceptan
`visibility: personal|family`. Las mutaciones v3 requieren `operationId` UUID,
con recibo transaccional por propietario y huella del cuerpo: repetir el mismo
intento confirma sin duplicar; cambiar contenido devuelve OPERATION_CONFLICT.
Las versiones previenen sobrescrituras. No se copian notas al duplicar.

Migraciones aditivas `0081_training_unified_timers` y
`0082_training_timer_compatibility` más `0083_training_timer_permissions`, aplicadas en una única transacción por Drizzle:
agregan bloques, borradores, recibos y una biblioteca v3 separada. La tabla v2
conserva exclusivamente rutinas familiares; su restricción rechaza propietarios
personales. Las notas v3 tienen almacenamiento propio y las sesiones conservan
sus UUID con una referencia opcional a la biblioteca nueva. La migración 0083
revoca acceso de roles de navegador y concede SELECT al rol privado de respaldos
cuando existe. Convierte guardados v1 con identidades estables
`timer-v1-…`, privacidad personal y tiempos/opciones exactos; las rutinas actuales
siguen familiares. Conserva SQL/hashes y tablas anteriores. Borradores previos
no se reemplazan ni se elige uno por precedencia; se recuperan como copias.

Los triggers mantienen la representación común de guardados modificados por v1/v2 hasta
que se editan/eliminan por v3. Desde entonces el cliente anterior recibe
CLIENT_UPDATE_REQUIRED al intentar escribir el original. Las notas antiguas se
sincronizan hasta editarse en v3; después rechazan sobrescrituras. Registrar una
sesión v3 desde un binario anterior también se rechaza transaccionalmente,
sin crear una entrada de diario con tiempos incompletos. Los listados v1/v2 omiten
los guardados ampliados por v3 para impedir su ejecución incompleta; sus sesiones
congeladas y vínculos históricos siguen disponibles. No hay sincronización inversa
que recorte varios grupos al formato de una secuencia antigua.

La reversión conserva el esquema y apaga la bandera v3 sobre un despliegue
compatible; los datos nuevos quedan conservados para reactivación. Los guardados
ampliados requieren v3 para editarse. El esquema conserva la compatibilidad con el binario anterior: sus consultas
familiares nunca incluyen temporizadores personales, y los triggers impiden
escrituras con pérdida de información. Ensayar migración y recuperación con datos ficticios
en PostgreSQL 18 aislado antes de pedir autorización productiva. Identificar SHA,
destino, respaldo, migración y activación según deployment.md; no activar aquí.
