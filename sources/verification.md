# Verificación local

## Entorno aislado PostgreSQL 18

Requiere Node según `.nvmrc`, npm compatible con el lockfile, Docker Compose,
Git y dependencias instaladas con `npm ci`. Los navegadores de prueba requieren
Chromium y WebKit:

CI usa Ubuntu 24.04 explícitamente para conservar un entorno reproducible para
los navegadores, sin depender de los cambios de versión de `ubuntu-latest`.

```sh
npx playwright install --with-deps chromium webkit
docker compose --profile verification up -d --wait postgres-test
export FAMILY_UTILS_TEST_DATABASE_URL=postgres://family:family@127.0.0.1:55432/champions_test
bash scripts/verificar-todo.sh
```

Las credenciales del ejemplo son exclusivamente locales. El puerto se puede
elegir con `FAMILY_UTILS_TEST_PORT` al iniciar Compose; ajustar también la URL.
El servicio se publica solo en loopback. La URL explícita acepta `postgres:` o
`postgresql:`, host `localhost` o `127.0.0.1` y base `champions_test`, sin query
ni fragmento. Se rechazan destinos inválidos antes de conectar o ejecutar suites.
El script comprueba además que el servidor sea PostgreSQL 18.

`postgres-test` usa el volumen nuevo `family_utils_postgres18_test`, montado en
`/var/lib/postgresql` según la [imagen PostgreSQL 18](https://docs.docker.com/guides/postgresql/).
El servicio `postgres` y el volumen anterior `family_utils_postgres` permanecen
como estaban para conservar datos de PostgreSQL 17. Iniciar solo `postgres-test`;
no es necesario arrancar ni recrear el servicio anterior. No usar `down -v`.
Este cambio no migra datos antiguos ni cambia la conexión habitual de la app.

El verificador aplica las migraciones únicamente a la base de pruebas validada.
Para una comprobación individual que necesite Drizzle, preparar antes:

```sh
export DATABASE_URL="$FAMILY_UTILS_TEST_DATABASE_URL"
export DATABASE_URL_UNPOOLED="$FAMILY_UTILS_TEST_DATABASE_URL"
npm run db:migrate
```

La base y el volumen de pruebas persisten para poder inspeccionarlos. Para
detener solo este servicio, conservando todos los volúmenes:

```sh
docker compose --profile verification stop postgres-test
```

## Selección por impacto

### Vía rápida acotada a Entrenamiento

El mecanismo se entrega primero en un PR sin cambios funcionales, con los controles
completos vigentes y un paquete preparatorio de **hasta 80 s**. Solo después de su
aprobación se inicia el PR funcional. La medición preparatoria no acredita el tiempo
del PR funcional: este debe aprobar su paquete definitivo en **menos de 120 s**.
Los 80 s corresponden al paquete preparatorio medido dentro del job `check`, que
también ejecuta la suite completa. Se informa aparte la duración total de ese job.

`scripts/training-fast-policy.json` enumera rutas y operaciones exactas. La política
de la etapa del Cronómetro reemplaza la lista del reinicio ya publicado: permite
solo la modificación de `DiaryApp.tsx`, el catálogo y el contrato del Diario, y las
altas/modificaciones de los componentes, estilos, lógica y pruebas allí enumerados
para Cronómetro. No autoriza otros archivos ni borrados o renombrados en esta etapa.
El selector mantiene su cobertura de esas operaciones para políticas que las
autoricen explícitamente. No habilita directorios completos.
La política se lee desde la base de comparación; el candidato no puede ampliarla.
Se inspeccionan borrados y ambos lados de renombrados sobre el rango completo.
Los cambios al propio mecanismo fuerzan completa.

El catálogo se compara como JSON completo contra una copia de la base a la que
solo se aplican altas/bajas autorizadas de pruebas que también constan en el diff.
Cambiar reglas globales, otros dominios, dependencias, runners o pruebas de backend
no cumple la excepción. Ruta desconocida, diff/base ilegible, catálogo inválido o
alcance incierto selecciona completa. Fallo/timeout del paquete rápido solo bloquea;
no dispara otra batería ni admite casos omitidos o reintentos.

En PR se compara desde el ancestro común. En `main` se compara todo
`github.event.before..github.sha`, únicamente si el SHA anterior tiene la ejecución
más reciente aplicable de CI de tipo push a main y su job `check` aprobados.
Evidencia pendiente, fallida, cancelada, ausente, ambigua o inaccesible fuerza
completa; también una base nula/no ancestral. Así un push pequeño posterior no
publica por vía rápida cambios de un push anterior que nunca aprobó. La lectura
de evidencia usa la implementación de la base, no la del candidato.

El presupuesto incluye tipos de toda la aplicación (`tsc --noEmit`), lint afectado,
pruebas del mecanismo y específicas, datos ficticios, autenticación real, arranque
del servidor, navegador y cierre. Se mide con reloj monotónico y un plazo global.
Quedan fuera checkout, instalación, preparación/migración de PostgreSQL y build;
sus tiempos figuran por separado en los pasos de CI y la preparación en el JSON.
No se promete un despliegue total de dos minutos. El preparatorio exige 80 s,
reservando 40 s para los casos del PR funcional.

El paquete funcional conserva las pruebas de reglas del mes, lectura del mes y
recorrido de consulta existentes. El Cronómetro añade pruebas de lógica pura y
almacenamiento con reloj inyectable y un recorrido de navegador en Chromium móvil,
Chromium escritorio y WebKit. Los tres proyectos del Cronómetro cuentan dentro de
los 120 s. El proyecto WebKit rápido selecciona únicamente `training-stopwatch.spec.ts`;
el paquete preparatorio sigue ejecutando su recorrido real del Diario en los dos
proyectos Chromium. Las nuevas pruebas funcionales se crearán en el segundo PR
y no forman parte de la medición preparatoria. El inventario completo las ejecutará
mediante `playwright.training-diary.config.ts` a partir de su alta en el catálogo.
WebKit automatizado no sustituye la validación manual en un iPhone físico.

El fixture reutiliza `tests/training-diary-fixture.mjs` sin modificarlo.
PostgreSQL es local, aislado y ficticio; servidor y autenticación son reales.
El esquema se prepara fuera del cronómetro; perfiles, sesiones y datos se crean
dentro. No se reutiliza un servidor previamente arrancado.

El job obligatorio sigue siendo `check`; siempre valida selección y evidencia de
ejecución. Pasos omitidos, reportes vacíos, ejecuciones parciales o SHA distinto
no permiten aprobar. La ejecución manual conserva completa y se respeta la
suspensión global `forceFull`.

```sh
# Después de preparar PostgreSQL 18 local y el build del candidato:
FAMILY_UTILS_TEST_DATABASE_URL=postgres://family:family@127.0.0.1:55432/champions_test node scripts/run-training-fast.mjs --baseline
```

El reporte privado queda en `verification-results/training-fast/report.json`, con
resultado, límite, duración por etapa, preparación y cierre. Los fallos conservan
su salida para diagnóstico. El preparatorio no sustituye la suite completa del
PR del mecanismo. Si supera 80 s, detener el trabajo y consultar antes de ajustar
alcance o presupuesto.

**Aceptación adicional del PR funcional:** `tests/e2e/training-diary.spec.ts` debe
aprobar separadamente sobre el SHA candidato actualizado antes de pedir publicación.
Con build listo y conexión local explícita:

```sh
time npx playwright test --config playwright.training-diary.config.ts tests/e2e/training-diary.spec.ts
```

Ejecutar todos los proyectos de esa configuración sin filtros ni omisiones.
Registrar SHA, duración y resultado como evidencia focalizada adicional, fuera de
los 120 s. No iniciar el PR funcional hasta la aprobación explícita del resultado
del PR preparatorio. Para Cronómetro se conserva esta aceptación adicional del
Diario sobre el SHA candidato y su tiempo separado. Cada publicación/merge que
despliegue exige autorización.

El catálogo único está en `scripts/verification-catalog.json`. Cada dominio
enumera rutas, suites de reglas e integración, handlers y recorridos de navegador.
Las dependencias declaradas amplían la selección a consumidores transitivos.
`scripts/verification-impact.mjs --check` compara imports, reexports e imports
dinámicos literales internos con esas relaciones y compara todos los archivos de
prueba descubiertos con el catálogo. Import no literal en `src/` fuerza selección
completa; dependencia cruzada sin registrar o prueba sin grupo falla CI.

Las rutas compartidas incluyen autenticación, navegación, calendario, componentes,
base de datos, migraciones, dependencias y configuración. Una ruta desconocida
también fuerza suite completa y se muestra como alerta. El modo documental se
limita a `README.md`. Las guías operativas y de agentes requieren cobertura completa;
mezclar README con código conserva el alcance de ese código. Los cambios de pantalla
siguen agregando accesibilidad e interfaz unificada.

Los cambios de entradas de dominio en el catálogo seleccionan consumidores de las
versiones anterior y nueva y unen sus archivos de prueba. Cambiar reglas globales
o retirar dominios fuerza cobertura completa. El runner consume ese inventario, pasa los archivos exactos a cada suite de navegador
y rechaza tipos sin ejecutor. El temporizador por bloques tiene ejecución explícita
con la configuración de entrenamiento, sin repetirlo dentro del grupo diario.
`scripts/verification-policy.json` en la referencia de main permite suspender la
selección con `forceFull: true`, un motivo `reason` y un incidente `incident`.
Si la política no puede interpretarse, se elige cobertura completa.

CI siempre inicia en PR y `main`; no usa filtros de rutas a nivel del workflow.
Los PR seleccionan por impacto usando el ancestro común y checkout de historial
completo. Si no se puede resolver, se alerta y se elige todo. `main` ejecuta completa
salvo la excepción de Entrenamiento anterior; `workflow_dispatch` con referencia
explícita ejecuta la suite completa. Solo PR cancela una ejecución
anterior del mismo número; eventos de `main` y manuales no se cancelan.

En local:

```sh
bash scripts/verificar-todo.sh
bash scripts/verificar-todo.sh --full
```

El modo predeterminado compara el árbol de trabajo y archivos nuevos contra
`origin/main`. Sin esa base, con catálogo inválido o sin cambios detectados, la
selección completa se elige con una alerta. `--full` ejecuta todo explícitamente.
El verificador valida la URL de PostgreSQL antes de cualquier preparación, luego
ejecuta dependencias, migraciones, tipos, lint y build, y finalmente las suites
seleccionadas. La suite unificada usa una base `_test` auxiliar única, migrada y
retirada por la misma ejecución; ante interrupción se identifica por su nombre
antes de considerar retirarla. Ejecutar verificadores secuencialmente: comparten
base, puertos, build y artefactos.

El runner y CI consumen el mismo catálogo. Node TAP sin resumen coherente o sin
casos, Playwright vacío, omisiones, fallos y errores globales producen estado no
aprobado. Un grupo fuera del alcance es una selección documentada; una prueba
omitida dentro de un grupo seleccionado es un fallo de verificación. El resumen
JSON registra base, candidato, archivos, razones, grupos, resultados y duración.
En local se detiene después del primer grupo fallido y registra los grupos no
ejecutados en `notRun`; CI continúa con los demás. Los errores globales de Playwright
y los casos que pasan solo al reintentar se cuentan como fallos. Una ejecución
interrumpida por fallos no acredita cobertura completa.
La carpeta local `verification-results/` está excluida de Git.

## Reglas para preparar producción

La suite completa debe aprobar sobre el SHA candidato antes de pedir autorización,
salvo la excepción de Entrenamiento anterior (paquete rápido y ejecución focalizada
del Diario adicionales a build y candidato actualizado).
El candidato incorpora `main` vigente; cualquier movimiento de `main` o del
candidato invalida la evidencia. Si el merge publica automáticamente, la
autorización se pide antes del merge. La suite completa posterior de `main` es
adicional, nunca reemplaza la aprobación previa. Ver el procedimiento, la plantilla
de evidencia, los modos del preflight y la recuperación en [Preparar y autorizar
una publicación](deployment.md).

Un fallo reproducible de `main`, atribuible a un PR e incluido en una suite que el
selector omitió, suspende la selección por impacto inmediatamente. Durante los
primeros 20 PR integrados se registra cada pareja PR/SHA de selección y de suite
completa en `sources/verification-impact-window.md`. La selección vuelve cuando
el catálogo/selector está corregido y el caso tiene regresión.

No apuntar pruebas a producción. Las bases de integración y los fixtures del diario
deben ser locales y sintéticos. Los reportes con salida de herramientas se revisan
antes de publicarse para evitar contenido sensible.

## Instrucciones nuevas y límites de la evidencia

Abrir un chat nuevo en la raíz y pedir que enumere la guía cargada, los límites
de autonomía y los documentos pertinentes para un dominio concreto. Debe
identificar `AGENTS.md`, permitir implementación/verificación acordada y exigir
autorización para producción. Comprobar también las rutas de skills seleccionadas.
Una revisión estática no demuestra por sí sola esa carga en un chat nuevo.

CI usa PostgreSQL 18 temporal. La restricción de base exacta `champions_test`
pertenece al verificador local, no altera los contratos de integración de CI.
