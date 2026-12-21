# Temporizador 3C — biblioteca y recuperación

La biblioteca almacena árboles TimerNode familiares con versiones inmutables.
Guardar una edición o renombrar crea otra versión. Duplicar crea otra identidad.
La selección de menos vueltas se aplica solo al inicio y conserva la plantilla.
Al finalizar se conserva una copia privada e inmutable de la sesión, incluso
si se descarta el checkpoint. El checkpoint es privado del integrante y contiene el árbol y el registro de
la sesión congelada, incluso si después cambia la rutina original.

## API y permisos

`/api/training/timer/node/routines` consulta la biblioteca y sus versiones.
Las mutaciones requieren identidad autenticada, familia activa, alcance de
perfil y permiso de escritura. Cada operación tiene un identificador para
reintentos y las revisiones usan la versión esperada.

`/api/training/timer/node/checkpoint` consulta y modifica únicamente el
checkpoint del integrante autenticado. Un control temporal de 30 segundos
impide que dos clientes guarden la misma sesión. Se renueva con checkpoints
cada cinco segundos, al pausar y al ajustar. Un cliente que pierde el control
pausa y ofrece revisar el checkpoint. Tras un cierre abrupto puede ser
necesario esperar hasta que venza el control.

Recuperar siempre deja la sesión en pausa. El tiempo ausente queda sin
acreditar y se solicita revisar el último progreso confirmado. El checkpoint
no se incorpora al Diario. Un error de red puede dejar progreso reciente sin
proteger. No se garantiza recuperación después de perder acceso o borrar el
checkpoint.

## Activación y límites

La funcionalidad requiere TRAINING_ENABLED, TRAINING_HIIT_ENABLED y
TRAINING_TIMER_NODE_STORAGE_ENABLED. Las escrituras requieren además
TRAINING_DIARY_ENABLED. La bandera nueva permanece desactivada por defecto.
Las migraciones aditivas 0081 y 0082 crean tablas independientes de las bibliotecas previas.
Verificarla primero en PostgreSQL 18 local descartable. La activación y cualquier
migración en producción requieren autorización posterior.

Se admiten 100 rutinas familiares, árboles de hasta 512 KiB y checkpoints de
hasta 2 MiB. Las revisiones completas consumen espacio. Si se supera el límite,
el temporizador continúa en memoria y comunica que el progreso no está protegido.
Los checkpoints permanecen hasta su descarte explícito. Desactivar la bandera
detiene el acceso a esta funcionalidad y conserva las tablas y versiones.

## Inicio y edición simplificados

El temporizador ofrece Mis rutinas, Crear rutina y Temporizador rápido, junto
con ejemplos iniciables. Las rutinas guardadas se pueden iniciar desde la lista
o abrir para editar su versión. Crear rutina arma una lista de ejercicios y
descansos con vueltas, calentamiento y cierre opcionales. La lista produce el
mismo árbol TimerNode que usa el editor avanzado. Las plantillas y la edición
de circuitos siguen disponibles desde las opciones avanzadas.
