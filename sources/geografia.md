# Geografía familiar — contrato v1

Estado: entrega A en [PR #127](https://github.com/RadikeCosa/family-utils/pull/127); B en [PR #128](https://github.com/RadikeCosa/family-utils/pull/128) y C en [PR #129](https://github.com/RadikeCosa/family-utils/pull/129). Este documento no acredita publicación ni activación.

## Alcance y experiencia

Utilidad privada `/geografia`, para integrantes activos. `GEOGRAPHY_ENABLED=true`
habilita catálogo y páginas; apagado o ausente responde 404 antes de consultar sesión.
No sustituye autorización: habilitada requiere contexto familiar válido, también en
cada futura API. No configurar true en producción hasta entrega C autorizada.

Primera región: los 12 países soberanos de Sudamérica, una etapa. Introducción con
mapa y tres datos con fuente, índice y fichas `/geografia/[country]`. El parámetro usa
ISO de dos letras, independiente de la identidad del recurso de bandera. País
inexistente responde 404 para integrantes autenticados. Las fichas permiten seguir
anterior/siguiente y volver al índice. Diseño según [benchmark](geografia-benchmark.md).

A entrega solo estudio. B agrega práctica, prueba y persistencia; C, tablero familiar
y preparación de activación. Las tres entregas deben estar terminadas y verificadas
antes de habilitar Geografía en producción. No se simulan progreso ni botones de juego que todavía no funcionan.

## Preguntas y evaluación acordadas para B

- Bandera: «¿A qué país pertenece esta bandera?», imagen y cuatro países.
  Ejemplo Brasil: Argentina / Brasil / Colombia / Uruguay.
- Capital: «¿Cuál es la capital de Uruguay?», mapa con punto sin nombre y opciones
  Montevideo / Asunción / Lima / Quito. Sin etiquetas de ciudades en el mapa.
- Bolivia: «¿Cuál es la capital de Bolivia según su Constitución?», opciones
  Sucre / Lima / Quito / Asunción. No usar La Paz como distractor. Explicar su función
  de sede del Gobierno en la ficha. Otros casos requieren función explícita y revisión.
- Práctica con corrección inmediata; prueba sin soluciones hasta finalizar.
- 24 preguntas: una bandera y una capital por país. Sin reloj, 24/24 para aprobar,
  reintentos ilimitados. Aprobación lograda no se pierde al volver a intentar.
- Servidor genera, persiste y corrige intentos; nunca envía claves antes del cierre.
  Creación, respuestas y cierre idempotentes; control de versión entre dispositivos.
  Una práctica y una prueba activas por integrante, guardadas por separado;
  pausa/reanudación de ambas persistida en servidor, según confirmación del usuario.
- Las descripciones de las 12 banderas deben ser distintas y describir lo visible,
  sin nombrar país ni transcribir lemas identificatorios. Colombia: amarillo doble,
  sin símbolos; Ecuador: amarillo doble y escudo con cóndor; Venezuela: franjas
  iguales y ocho estrellas. Bolivia usa la variante con escudo; Perú y Venezuela,
  las variantes civiles sin escudo; Paraguay muestra el anverso.
- URL, nombre de archivo e identificadores internos de banderas son opacos. En B,
  no añadir códigos ISO, nombres de país ni atributos reveladores al elemento imagen.
  Las fichas de estudio sí muestran país/capital. Los archivos estáticos no constituyen
  un mecanismo antitrampa contra quien consulte las fichas o busque imágenes.

## Recursos y reproducción

`src/lib/geography/content.json` versiona nombres, capitales, coordenadas y descripciones.
Coordenadas y polígonos de Natural Earth, revisión fijada en
`geografia/resources.json`, con hashes de archivos fuente. El subconjunto cartográfico
revisado se conserva en `geografia/cartography.json`. Capitales cotejadas con las fichas
UNdata enlazadas por país y, para Bolivia, su Constitución.

- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/): dominio público.
  Datos de `geojson/ne_110m_admin_0_countries.geojson` y
  `geojson/ne_110m_populated_places.geojson` de
  [natural-earth-vector](https://github.com/nvkelso/natural-earth-vector).
- [flag-icons](https://github.com/lipis/flag-icons): MIT. Revisión en manifiesto;
  12 originales en `geografia/vendor/flags/`; aviso completo en
  `geografia/flag-icons-LICENSE.txt`. No hay dependencia npm ni consultas al proveedor
  durante el uso. Los SVG generados no conservan nombres/IDs ISO del proveedor.

Regenerar sin red ni dependencias nuevas: `python3 scripts/generate-geography-assets.py`.
Genera 12 banderas, 12 mapas y un mapa regional en `public/geografia/`. Proyección
esquemática equirectangular con compensación longitudinal por latitud central.
Los recortes incluyen entorno, punto de capital y norte; no nombres de ciudades.
Verificar visualmente tras cada regeneración. No reemplazar límites ni coordenadas
con una actualización automática sin revisión educativa.

Decisión del usuario: omitir Malvinas del mapa; Esequibo no es entidad, etiqueta,
capa ni pregunta. Mantener el terreno continental del mapa base; Guayana Francesa
aparece solo como contexto y no es país evaluado. Los límites son esquemáticos,
no una representación legal. No ampliar el catálogo con territorios.

## Persistencia, tablero y entrega posteriores

B agrega migración aditiva: próxima local prevista 0078, reconfirmar contra main.
C muestra integrantes activos: sin comenzar, en curso y aprobado; sin ranking ni
respuestas de otros. No construir desbloqueo en v1. Para segunda región: se abre la
siguiente cuando todos los activos aprueban; no cerrar etapas abiertas; archivados
no bloquean, nuevos integrantes participan del requisito de la etapa vigente.

Solo conexión en v1: sin service worker, almacenamiento local de partidas, descargas
ni sincronización pendiente. Offline queda como mejora futura por diseñar.

Cada entrega tiene PR y verificaciones. No migrar producción, publicar, hacer merge
que publique ni activar sin autorización explícita para ese paso. Preparar evidencia
completa del SHA candidato, respaldo/recuperación y guía de publicación. Mantener la
puerta apagada hasta C. Recuperar apagándola o volviendo a un despliegue compatible,
sin borrar resultados ni migraciones aplicadas.

La tarea global termina desplegada y verificada en producción, con PRs integrados,
ramas eliminadas y Git limpio. Usar un perfil de prueba designado y archivarlo al
terminar la verificación productiva: no queda en tablero ni bloqueos futuros.

## Verificación de A

Pruebas de integridad de catálogo, descripciones, IDs/URLs de banderas, referencias
SVG y capacidad. Navegador: autenticación, 12 fichas, Bolivia, navegación, 360/390/768/
1024/1440 px, teclado, axe y Chromium/WebKit. Apagado: 404 e invisibilidad en portada.
Registrar suites en catálogo. Ejecutar controles del proyecto en PostgreSQL 18 local
con datos ficticios; distinguir evidencia local, CI y producción.

## Contrato de B: práctica y prueba

- `/geografia/jugar`: estado personal, retomar cada modalidad y últimos resultados.
- `/geografia/intentos/[attempt]`: pregunta, confirmación, navegación y resultado.
- `GET /api/geografia`: práctica y prueba activas, último resultado de cada modo y
  aprobación permanente del integrante. No consulta ni revela resultados ajenos.
- `POST /api/geografia/intentos`: `{mode, operationId, reviewAttemptId?}`. Crea o
  retoma la modalidad activa. `reviewAttemptId` permite practicar errores de un
  intento cerrado propio; si ya hay práctica activa, pide terminarla primero.
- `GET /api/geografia/intentos/[attempt]`: estado propio reanudable.
- `POST .../respuestas`: `{operationId, version, questionId, optionId}`.
- `POST .../finalizar`: `{operationId, version}`. Requiere todas las respuestas;
  evalúa las opciones persistidas, sin aceptar puntajes ni claves del cliente.

Cuatro opciones por pregunta. Las claves y el país de una pregunta de bandera solo
se guardan en el servidor. En práctica se revela la corrección de cada pregunta
confirmada, sin permitir reescribirla después de verla; los errores se repasan en
otra práctica. En prueba se puede revisar y cambiar elecciones antes de finalizar,
con corrección únicamente al cierre. No hay consultas externas para generar o corregir.

Confirmar guarda la respuesta. La UI conserva una elección ante fallo de red y
permite reintentar el mismo envío; no afirma que se guardó hasta recibir respuesta.
Pausar requiere confirmar o deshacer una elección pendiente. No se guarda nada de
la partida en almacenamiento del navegador. Si otro dispositivo cambió el intento,
409 exige actualizar antes de continuar; no hay sobrescrituras silenciosas.

Migración aditiva `0078_geography_attempts`: snapshots de preguntas y respuestas,
versiones, resultados e identificadores de operación por familia e integrante.
Índices únicos para una modalidad activa y para cada reenvío; FKs compuestas impiden
cruzar familias. Las claves de corrección no salen por un serializador genérico de
filas: se construye una respuesta pública explícita. Intentos terminados inmutables.

Ensayo local: migrar desde el estado previo con integrantes sintéticos, verificar
conservación, restricciones y compatibilidad de consultas anteriores. SQL y hashes
aplicados anteriores permanecen intactos. No aplicar 0078 en producción sin permiso.

## Condición previa a habilitación

A, B y C deben estar implementadas y verificadas antes de autorizar la habilitación.
Esto no concede autorización para ninguno de los merges que publiquen ni para la
migración de producción. El tablero debe incluir a todos los integrantes activos y
la práctica y prueba deben funcionar entre dispositivos antes del pedido de activación.

## Tablero y publicación de C

Contrato, aceptación, autorizaciones, recuperación y cierre en
[Geografía: publicación](geografia-publicacion.md). La implementación del tablero no
activa la utilidad. Todos los activos se cuentan; el perfil usado para el smoke de
producción se archiva al terminar y se comprueba su ausencia del tablero.

## Comportamiento de la experiencia

- En práctica, cada tramo incluye hasta seis preguntas y se considera completo
  cuando todas tienen respuesta guardada. Se puede avanzar aunque queden preguntas
  sin responder; la navegación anterior/siguiente permite volver a ellas. Al
  retomar, se abre la primera pregunta pendiente.
- «Dejar para después» vuelve a modalidades sin finalizar el intento. Una elección
  todavía no confirmada requiere confirmar que se descarta; las respuestas ya
  guardadas permanecen en servidor. «Ver resultado» solo se muestra cuando todo el
  intento tiene respuestas guardadas y usa el cierre existente.
- En el desafío, la revisión identifica preguntas respondidas y pendientes. No se
  puede terminar con pendientes. Desde la revisión se puede editar una respuesta;
  al guardarla se vuelve a la revisión. Navegar con una elección sin guardar pide
  confirmar que se descarte.
- Un conflicto de versión explica que cambió la partida y que la elección local no
  se guardó. Al actualizar, se muestra el estado del servidor y se conserva una
  elección local rechazada para que la persona pueda volver explícitamente a esa
  pregunta y elegirla otra vez.
- Resultado no aprobado: «Conseguiste 20 de 24. Repasá estas 4 preguntas; en el
  próximo desafío necesitás acertar las 24». Para un único error: «Conseguiste 23
  de 24. Repasá esta pregunta; en el próximo desafío necesitás acertar las 24».
- Las fichas del modo práctica se abren en un diálogo con foco inicial, cierre con
  Escape, foco atrapado dentro mientras está abierto y devolución del foco al botón
  que lo abrió. Los enlaces de ficha siguen navegando normalmente.
- Estos cambios son de interfaz y wording: conservan endpoints, contrato de
  persistencia, reglas de versión y migraciones actuales.
