# Diario del temporizador

El resumen se proyecta desde la sesión congelada y sus eventos. Cuenta vueltas
completas por identidad, conserva la vuelta parcial y muestra sustituciones y
omisiones. Repetir un paso agrega tiempo activo sin duplicar vueltas. El
temporizador simple utiliza su grupo de vueltas original.

## Tiempos

La duración propuesta al Diario suma estaciones y descanso programado. El
sobrante de una ventana y los cambios incluidos se cuentan una sola vez dentro
de la estación. Calentamiento y cierre cuentan como actividad. La cuenta previa
independiente, los cambios adicionales, el descanso ampliado y las pausas
manuales quedan fuera de la duración propuesta. El tiempo de reloj se muestra
por separado. Los intervalos no explicados por el registro se muestran como
tiempo sin clasificar. La duración propuesta se puede revisar antes de registrar.

Los minutos de bici previstos y moderados provienen de la plantilla. La bici
confirmada se ingresa explícitamente y puede quedar desconocida. El tiempo
transcurrido no acredita por sí solo ejercicio efectivo.

## Registro y comparación

El integrante revisa fecha, duración y esfuerzo global, completa datos opcionales
y decide registrar o descartar. Finalizar o descartar no crea descansos.
La operación vincula una sola anotación a cada sesión y se ejecuta en una
transacción con el control de revisión del Diario. Un reintento con los mismos
datos recupera el vínculo existente. Un descanso existente requiere resolver el
conflicto desde el Diario.

Las observaciones posteriores se editan desde el detalle privado de la anotación
o desde el resumen. Tienen control de versión independiente. La comparación usa
la última sesión registrada de la misma identidad y versión de rutina.
Las sesiones sin identidad guardada no se comparan automáticamente.

## Activación

Requiere la transición del Diario, las banderas de entrenamiento, HIIT,
almacenamiento del temporizador y Diario, además de
`TRAINING_TIMER_DIARY_ENABLED=true`. Esta última está desactivada por defecto.
La migración aditiva 0083 se verifica primero en PostgreSQL local descartable.
Activar o migrar producción requiere autorización independiente.

Las verificaciones físicas y el pendiente de producto sobre RIR permanecen
abiertos en sus registros existentes.
