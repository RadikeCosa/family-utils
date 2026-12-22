# Contrato JSON de rutinas de Entrenamiento

Formato recomendado de intercambio y exportación de Family Utils. Es una rutina
`schemaVersion: 2`. El [ejemplo completo](examples/entrenamiento-rutina-v2.json)
se puede importar en el espacio de sesiones. Todos los datos del ejemplo son ficticios.

## Estructura

- Obligatorios en la raíz `schemaVersion` (2), `id`, `name`, `warmup`,
  `circuits` y `cooldown`. Calentamiento y cierre pueden ser `null`.
- `guidance` es texto general opcional de hasta 8000 caracteres.
- Cada circuito tiene `id`, `name`, `blocks` y `rounds`. Cada vuelta tiene
  `id` y `selections`, un objeto cuyas claves son los identificadores de los
  bloques de trabajo. Cada selección contiene `exercise` y `stages`.
- Cada bloque tiene `id`, `name`, `kind` (`work` o `rest`) y
  `durationSeconds` en segundos enteros. Los descansos no requieren selección.
- Cada ejercicio tiene `id`, `name`, `description`, `stages` y
  `alternativeIds` (listas, incluso vacías). Las etapas de la selección son
  las que se ejecutan. Una lista vacía usa la duración completa del bloque.
- Cada fase tiene `durationSeconds` e `instruction` (consigna técnica).
  Opcionalmente admite `side` (`Derecho` o `Izquierdo`), `rest` (booleano)
  y `presentation`. El indicador `rest` conserva su significado temporal
  anterior. Los metadatos de presentación nunca agregan tiempo ni cambian el
  cómputo de trabajo o descanso.

## Presentación opcional por fase

| Campo | Valor |
| --- | --- |
| `type` | `preparation`, `work`, `transition`, `rest`, `side-change`, `recovery` |
| `label` | Nombre textual completo de la fase |
| `action` | Acción concreta dentro del ejercicio |
| `intensity` | Ritmo programado, por ejemplo «Ágil» |
| `effortTarget` | Objeto con `value` de 1 a 10 y `qualifier` igual a `target` o `maximum` |
| `equipment` | Material necesario |
| `load` | Objeto con `value` positivo y `unit` igual a `kg` o `lb` |

Los textos de presentación admiten hasta 160 caracteres. No incluyas valores
que no estén programados. Una recuperación activa puede usar `type: "recovery"`
sin marcar `rest` si sigue siendo trabajo. Para que una pausa cuente como
descanso, usá `rest: true`. La pantalla anticipa la siguiente acción sin
adelantar el reloj. El editor permite modificar estos campos por fase.

## Validación y compatibilidad

Los identificadores admiten letras ASCII, números, guion y guion bajo, con un
máximo de 100 caracteres. Las fases duran entre 1 y 3600 segundos y deben sumar
exactamente la duración del bloque. Hay hasta 150 bloques, 100 vueltas por
circuito y cuatro horas en total. Calentamiento y cierre tienen una sola vuelta.
Los nombres de bloque admiten 80 caracteres y los de ejercicio y rutina 120.
No incluyas campos desconocidos.

También se importan los archivos anteriores con `nombre`, `duracion_s`,
`indicaciones` y `estaciones`. Cada estación puede incluir `etapa`,
`inicio_s`, `duracion_s`, `ejercicio`, `indicacion` y `fases` con
`fase` y `segundos`. Los inicios declarados deben ser consecutivos y la
duración total debe coincidir. Se conserva el nombre completo de fase.
Las rutinas v2 antiguas siguen funcionando sin `presentation`. Si una
indicación antigua contiene un sufijo idéntico a la descripción del ejercicio,
la vista puede separarlo para mostrarlo. El texto original guardado se conserva.
