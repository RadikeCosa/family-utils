# Benchmarking de Geografía — 13/12/2026

Consulta de páginas oficiales, fichas de tiendas y capturas públicas. No se instalaron
apps ni se probaron partidas dentro de ellas; las observaciones visuales corresponden
a material promocional, no a una evaluación de usabilidad con participantes.

| Referencia | Observación | Aplicación en Family Utils |
| --- | --- | --- |
| [Seterra](https://play.google.com/store/apps/details?id=com.seterra) | Capturas con regiones en listas y mapas de límites claros; su ficha describe modo de aprendizaje y reintentos. | Una región identificable, índice de países y mapa sencillo. Progreso familiar se incorpora en C. |
| [StudyGe](https://studyge.com/) y [capturas](https://play.google.com/store/apps/details?id=com.mileoDev.geography) | Mapa protagonista; paneles con bandera y nombre; datos de país en bloques separados. | Portada con mapa y contexto breve; ficha con bandera, capital y mapa visibles juntos. |
| [World Geography](https://play.google.com/store/apps/details?id=com.age.wgg.appspot) | La ficha anuncia enciclopedia y entrenamiento de debilidades después de jugar. | Fichas de consulta en A; repaso de errores en B. Se verificó la descripción, sin inspeccionar el flujo interno. |

## Decisiones de diseño

- Conservar colores cálidos, verde de acción, tipografía y shell actuales.
- Portada regional con una acción principal «Explorar los 12 países».
- Tres datos cortos con fuente; evitar una enciclopedia de indicadores que envejecen.
- Índice con bandera, país y capital, en dos columnas móviles y tres en escritorio.
- Ficha: país y bandera primero, capital destacada, mapa con punto y norte explícito.
- Anterior/siguiente y regreso al índice para recorrer sin depender del mapa táctil.
- No importar publicidad, monedas, rankings, tiempo límite ni imágenes de terceros
  como decoración. No copiar código, marcas ni recursos de estas aplicaciones.
- Para el público de 10 y 14 años, priorizar la acción de practicar y hacer optativa
  la lectura regional. Usar lenguaje directo, mapas protagonistas y sellos por tramos;
  no añadir puntos, rachas ni posiciones familiares.
