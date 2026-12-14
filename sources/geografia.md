# Geografía: retirada de Family Utils

La función se traslada a `RadikeCosa/juegos-familiares`, con contenido y mejoras
UX de los PRs #132 y #133, comenzando sin progreso anterior. El destino posee
su propio contrato en `sources/games/geografia/product-brief.md`.

Family Utils elimina páginas, APIs, recursos y navegación de Geografía. Sus
migraciones aplicadas y las tablas `geography_attempts` y `geography_operations`
se conservan junto con sus datos. No se importan identidades ni resultados.

Ocultar producción requiere `GEOGRAPHY_ENABLED=false` en la versión anterior.
El despliegue de retirada hace innecesaria esa variable. La recuperación usa la
versión anterior con la capacidad apagada; no precisa revertir la base.

La integración y publicación del traslado requieren la autorización conjunta
acordada. Este documento no acredita que hayan ocurrido.
