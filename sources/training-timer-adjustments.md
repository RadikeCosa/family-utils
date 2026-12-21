# Ajustes durante el temporizador

La sesión se proyecta desde la línea plana, el registro y el tiempo activo.
Cada ajuste válido añade una revisión serializable en memoria. Un ajuste inválido
no modifica la sesión. La pausa manual detiene el reloj activo incluso al editar.

- Ampliar descanso inserta un tramo manualRestExtension después del actual.
  Se distingue del descanso programado y de la pausa manual. El máximo total
  es cuatro horas. Los accesos rápidos y el panel usan la misma operación.
- Reemplazar cambia solo la estación de la vuelta actual. Conserva el tiempo
  consumido, valida la identidad del paso y su lado y rechaza ventanas confirmadas.
- Omitir avanza sin emitir stepCompleted para el paso abandonado.
- Volver reinicia el paso anterior visitado y luego retoma la posición interrumpida.
  La repetición tiene una identidad nueva.
- Terminar vuelta conserva los pasos pendientes de la vuelta actual y salta
  las vueltas y circuitos siguientes hasta el cierre. Pasar al cierre ahora
  deja la vuelta parcial. Ambas acciones requieren cierre disponible.
- Omitir cierre y finalizar inmediatamente requieren confirmación. Finalizar
  conserva la posición de salida en el registro.

Los eventos de ajuste conservan la revisión, la marca temporal y el contexto.
Los tramos de ventana confirmada conservan windowRemainder como categoría
separable dentro de la estación. Las pausas manuales se registran como eventos.
No se guardan sesiones ni se realizan escrituras. La revisión de privacidad y
las comprobaciones en dispositivos siguen el procedimiento existente.
