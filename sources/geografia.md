# Geografía familiar — contrato v1

Estado: entrega A en desarrollo. Este documento no acredita publicación ni activación.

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

A entrega solo estudio. B añadirá práctica, prueba y persistencia; C, tablero familiar
y activación. No se simulan progreso ni botones de juego que todavía no funcionan.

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
  Un intento activo por integrante; pausa/reanudación persistida en servidor.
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
