# Sistema visual de Family Utils

Los estilos de distribución permanecen en CSS Modules. El contrato compartido
se carga desde `public/design/tokens.css`, también disponible para Lectura sin
conexión. Los tokens con sufijo hexadecimal conservan referencias de la
migración de estilos existentes. Para componentes nuevos se prefieren nombres
semánticos como `--fu-bg-surface`, `--fu-text-primary` y
`--fu-border-default`.

Los temas sobrescriben el contrato mediante `html[data-theme]`. El registro
de opciones y la preferencia por navegador están en `public/design/theme.js`.
Sistema resuelve a claro u oscuro según el dispositivo. Lectura offline usa
los mismos recursos y una versión de caché propia.

Para incorporar un tema, añadir su definición al registro, completar sus
tokens en la hoja compartida y actualizar el selector y las pruebas de
contraste. Revisar controles, estados, gráficos y ambas presentaciones con
navegación de teclado. Los colores de etapas de entrenamiento y contenido
deportivo conservan su significado propio.

Las nuevas versiones de recursos offline requieren actualizar la caché del
service worker sin modificar las bases IndexedDB de Lectura.

## River Plate y selector

River Plate usa superficies blancas, texto negro y acciones rojas. La banda
diagonal aparece en la portada y en la muestra del selector. Los colores
funcionales de error, éxito y advertencia conservan su significado.

El selector está disponible en el encabezado compartido y en los encabezados
públicos. En móvil presenta las opciones en una hoja inferior. La preferencia
sigue guardándose por navegador y Lectura offline comparte el registro.
