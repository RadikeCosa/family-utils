# Lectura familiar

Cada integrante mantiene un libro actual y un registro por día. «No leí» guarda cero minutos. Los demás registros admiten 15 a 180 minutos en pasos de cinco. El título se conserva con el registro. Todos los integrantes activos consultan la actividad familiar y solo modifican la propia.

La ruta /lectura requiere sesión. GET /api/reading devuelve el estado familiar y POST guarda libro o día con la versión esperada. El servidor valida pertenencia y fecha civil familiar. Una versión desactualizada produce un conflicto.

Después de abrir Lectura con conexión, el navegador guarda una copia y operaciones pendientes en IndexedDB. El service worker ofrece una pantalla de Lectura al abrir Inicio o Lectura sin red. La sincronización se intenta al abrir, recuperar conexión o volver al primer plano. Los conflictos permiten conservar el valor remoto o local. Cerrar sesión retira el acceso offline activo. La conservación depende del almacenamiento del dispositivo.

La migración 0084 es aditiva. Recuperar código compatible conserva tablas y registros.

La biblioteca permite varios libros en curso y marcar libros terminados o retomarlos. Se conserva un registro por fecha. La edición histórica recupera el título original. Hoy se calcula con la zona horaria familiar al abrir y al cambiar de día.

La migración 0085 agrega una colección vacía al perfil. Los títulos existentes se incorporan a la vista sin modificar los registros diarios. Las operaciones pendientes antiguas siguen aceptadas.

La actividad familiar comparte un gráfico con selector de integrante. El año y la posición horizontal se conservan al cambiar de perfil. Solo el perfil propio permite editar días.

El calendario presenta celdas compactas y una leyenda gráfica, con selección de día y navegación por flechas. El año se elige en la tarjeta familiar. El registro destaca hoy y ofrece duraciones rápidas junto al selector de cinco minutos. La biblioteca agrupa libros en curso y terminados. La actualización visual conserva los datos locales y las operaciones pendientes.
