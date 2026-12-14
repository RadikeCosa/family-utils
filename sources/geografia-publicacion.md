# Geografía — entrega C y preparación de publicación

Este documento prepara la entrega; no autoriza merges que publiquen, migraciones
productivas ni activación. El usuario exige las tres entregas terminadas y verificadas
antes de habilitar Geografía. Mantener `GEOGRAPHY_ENABLED=false` o ausente hasta entonces.

## Entrega C

- `/geografia/familia`, accesible desde Jugar y la navegación compartida.
- `GET /api/geografia/familia`, con capacidad y membresía verificadas en servidor,
  respuestas `private, no-store` y solo `{members:[{id,name,state}],allApproved}`.
- Integrantes activos de la familia actual, en orden alfabético por nombre; sin ranking,
  puntajes, respuestas, número de intentos ni estados de otras familias.
- `not-started`: nunca empezó una práctica ni prueba. `in-progress`: existe algún
  intento, incluso terminado sin aprobar. `approved`: existe una prueba cerrada 24/24,
  aunque después haya otra con errores. Archivados no aparecen ni se cuentan.
- Actualización inicial, manual, al recuperar conexión, foco o visibilidad, y cada
  30 segundos con la página visible. Sin consultas superpuestas; cancelar al salir.
  Error de red conserva la última vista y avisa que puede estar desactualizada;
  pérdida de acceso retira los datos del tablero.
- Mostrar la celebración cuando todos los perfiles activos aprobaron. No hay botones,
  tablas, permisos ni lógica de desbloqueo de regiones en v1.
- C no añade otra migración. Usa las tablas aditivas de 0078, incorporadas en B.

## Criterios de aceptación previos a pedir autorización

1. A, B y C implementadas, revisadas y con sus PR separados. A: contenido, recursos,
   fichas y capacidad. B: práctica/prueba, persistencia, 0078 y pruebas de aislamiento,
   reenvíos, concurrencia, pausa entre dispositivos, 23/24 y 24/24. C: tablero completo.
2. Catálogo válido; tipos, lint y build; suites requeridas sin omisiones. Suite completa
   de CI aprobada sobre el SHA candidato que contiene el main vigente, con enlace y
   alcance conservados. Cualquier cambio de candidato o main invalida esa evidencia.
3. Chromium y WebKit: estudiar, practicar, rendir, pausar/retomar entre dispositivos,
   errores de red y conflictos, resultado, tablero, archivo de perfil y capacidad
   apagada/encendida. Teclado, axe y capturas revisadas en móvil y escritorio.
4. Migración 0078 ensayada desde el esquema anterior con fixtures ficticios, invariantes
   conservados, consultas del código anterior compatibles y recuperación documentada.
5. Confirmar por evidencia actual proyecto, despliegue, SHA y base de destino. No inferir
   producción desde este archivo, el código local ni una Preview.

## Secuencia de publicación con autorizaciones independientes

- Los PR son inicialmente borradores y están apilados A → B → C para revisión.
  No hacer merge mientras falte su autorización. Si un merge despliega automáticamente,
  el permiso para ese merge debe describir explícitamente esa publicación oculta.
- Preparar evidencia de A con main vigente y capacidad productiva apagada. Pedir
  autorización para integrar/publicar A; verificar el despliegue y 404 de Geografía.
- Retargetear B a main e incorporar el main vigente sin modificar SQL previo. Repetir
  la suite completa del candidato exacto. Preparar respaldo recuperable, ensayo de
  restauración y preflight `schema` según [deployment.md](deployment.md).
- Pedir autorización específica para aplicar **0078** en la base productiva confirmada,
  mediante conexión directa. Verificar historial y hashes, conservación y compatibilidad;
  no modificar `.env.local` ni cambiar de proyecto Neon. Confirmar que el rol de
  respaldo existente puede leer ambas tablas nuevas por sus permisos predeterminados.
  No inferirlo de registros históricos: si falta SELECT, detenerse y preparar una
  migración posterior de permisos para revisión y autorización, sin editar 0078
  aplicada ni otorgar permisos incidentalmente. Detenerse ante discrepancias.
- Con esquema verificado y capacidad todavía apagada, pedir autorización para el merge
  y publicación de B. Verificar SHA y disponibilidad normal de las utilidades existentes.
- Retargetear C a main e incorporar main vigente. Verificar completamente su candidato;
  pedir autorización para integrar/publicar C todavía oculta. Verificar destino y SHA.
- Cuando A+B+C estén integradas, publicadas ocultas y verificadas, identificar el perfil
  ficticio productivo y preparar prueba y recuperación. Pedir autorización explícita
  para **activar `GEOGRAPHY_ENABLED=true`** y para el smoke con ese perfil designado.
  Si cambiar la configuración exige otro despliegue, describirlo en esa solicitud.

Las autorizaciones se solicitan al llegar a cada paso con evidencia concreta;
la aprobación del plan, la implementación o un PR anterior no las sustituye.
No prometer ni ejecutar un comando de migración sin confirmar antes su destino real.

## Verificación productiva y cierre

Con el perfil de prueba autorizado, sin usar perfiles familiares reales como fixtures:

1. Confirmar versión/destino y acceso; abrir introducción, banderas y mapas.
2. Empezar práctica y prueba, confirmar respuestas y retomar desde otro dispositivo.
3. Completar una prueba 24/24 y verificar corrección diferida, reenvío sin duplicados y
   estado aprobado en tablero. Comprobar que un acceso sin membresía no ve el juego.
4. **Archivar el perfil de prueba al terminar**, comprobar bloqueo de sus dispositivos
   y su ausencia del tablero y del total de integrantes. No borrar su historial ni
   degradar/archivar al último administrador. Usar el mecanismo familiar existente.
5. Conservar evidencia privada sin secretos ni datos reales en capturas públicas.
6. Confirmar PRs integrados, ramas de trabajo eliminadas local y remotamente, main
   actualizado y árbol limpio. Solo entonces cerrar la tarea como entregada en producción.

Si el smoke falla, detener activación/observación y recuperar: apagar la capacidad
con autorización apropiada y volver al despliegue compatible preparado. Conservar
0078 y los resultados; no borrar tablas ni revertir migraciones aplicadas. Restaurar
un respaldo solo si fuera necesario y con destino y autorización específicos.

## Segunda región, fuera de esta entrega

La siguiente etapa se abrirá cuando todos los integrantes activos aprueben la actual.
No volver a cerrar etapas abiertas; archivados dejan de bloquear y nuevos integrantes
participan de la etapa vigente. Implementar y probar esta regla con la segunda región,
no anticipar estructuras de desbloqueo ni activar regiones adicionales ahora.
