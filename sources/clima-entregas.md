# Clima: entregas y registro operativo

Este documento registra preparación y evidencia, no certifica producción sin
comprobación fechada. Contrato en [Clima](clima.md).

| Entrega | Alcance | PR / SHA | Migraciones | Banderas | Verificación y estado |
|---|---|---|---|---|---|
| 1 | Neuquén, proveedor, caché, reglas y pantalla | [PR #116](https://github.com/RadikeCosa/family-utils/pull/116) | 0074_weather_forecast | WEATHER_ENABLED=false | En preparación; no publicado |
| 2 | Lugares familiares y selección personal | [PR #117](https://github.com/RadikeCosa/family-utils/pull/117) | 0075_weather_family_places | WEATHER_ENABLED | Pendiente |
| 3 | Ubicación actual opcional | En preparación | Sin migración | WEATHER_GEOLOCATION_ENABLED=false | Pendiente |

## Preparación: 5 de diciembre de 2026

Trabajo aislado de la rama de temporizadores; no modifica sus archivos pendientes.
Datos de proveedor públicos, ensayos familiares exclusivamente ficticios.
Neuquén confirmado por catálogo 3843123. Probabilidades válidas 168/168.
Calibración real disponible 21/11–04/12: 6/14 días sobre 25/40; se conserva.
Ropa: mediana fija, justificada por tarde cálida del 28/10. JSON y procedencia
en `tests/fixtures/weather/README.md`.

### Pendientes

- Revisión estacional del viento: otra estación, 14 días completos, mismo criterio.
- Producción: antes de pedir autorización, registrar candidato, main vigente,
  suite completa, destino, migraciones, recuperación y evidencia privada sin secretos.
- Tras autorización: aplicar migración aditiva, publicar, humo con bandera autorizada,
  registrar fecha/hora de Argentina, PR/SHA, CI, despliegue y resultado.
- Si se autoriza solo despliegue, registrar «desplegado, bandera apagada» y mantener
  aquí el paso final de activación pendiente de autorización.

## Criterio de cierre por entrega

PR integrado, migración aplicada si corresponde, humo productivo con banderas en
estado autorizado, contrato/variables/proveedores actualizados, ramas propias
locales/remotas eliminadas y árbol limpio sin tocar trabajo ajeno. Sin permiso
productivo: preparado, pendiente de autorización; no terminado. La entrega 3 puede
ser descartada expresamente sin afectar las anteriores. Conservar publicaciones
anteriores como entradas fechadas, no reemplazarlas por afirmaciones actuales.

### Verificación local de entrega 1

PostgreSQL 18 exclusivo en loopback, base `champions_test`; migración aplicada y
65 hashes verificados. Tipos, lint y build aprobados durante preparación.
26 pruebas de reglas/caché/navegación, una integración de rutas y tres recorridos
móviles (Chromium iPhone/Android y WebKit iPhone) aprobados, sin omisiones.
Axe detectó enlaces de atribución sin subrayar: corregido y verificado.
WebKit se ensaya en imagen Playwright instalada porque al host le faltan libs.
La evidencia completa de CI y el SHA se registran en el PR antes de producción.

## Preparación de entrega 2: 5 de diciembre de 2026

Migración aditiva `0075_weather_family_places`: vínculos, preferencias aisladas,
caché de búsqueda y límites persistentes. Neuquén se vincula idempotentemente a
familias existentes; trigger para nuevas familias. No modifica migraciones previas.
El PR se apila sobre la entrega 1; publicar después de ella y autorización propia.
Reversión al código anterior compatible; conservar tablas y caché.

Validación de entrega 2: migraciones y 66 hashes aprobados en PostgreSQL 18
aislado exclusivo; rutas reales comprueban aislamiento, rol, eliminación,
preferencias, límite de 20 bajo concurrencia y 429 del buscador. Seis recorridos
Chromium/WebKit con axe aprobados, incluida cancelación de búsqueda.

## Preparación de entrega 3: 5 de diciembre de 2026

Sin migración. GPS detrás de WEATHER_GEOLOCATION_ENABLED=false, independiente.
Cotejo estricto y elección manual; no se habilita nombre+país porque no se dispone
de diez respuestas legítimas del proveedor inverso. Catálogos reales de Open-Meteo
sí registrados; pendiente comparación empírica según contrato.
Revisión de términos y uso gratuito documentada en contrato. CSP local acotada al
origen oficial; comprobar encabezados efectivos del despliegue antes de publicar.
Reversión: apagar bandera GPS y redesplegar; Clima/lugares permanecen operativos.

Verificación de entrega 3: 20 pruebas de reglas/caché/lugares/GPS aprobadas;
rutas reales y nueve recorridos de navegador aprobados en la presentación
unificada, con axe y capturas en 360, 390, 768, 1024 y 1440 px. Recorridos GPS
también aprobados en presentación anterior. Timeout tardío de WebKit corregido
y verificado: una respuesta posterior a cinco segundos se descarta.
