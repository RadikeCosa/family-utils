# Respuestas reales de Open-Meteo

Descargadas el 05/12/2026 para Ciudad de Neuquén, catálogo 3843123,
latitud -38.95078, longitud -68.0592, `timezone=auto`.
JSON íntegros sin editar valores; no contienen datos familiares ni GPS privado.

- `neuquen-geocoding.json`: `https://geocoding-api.open-meteo.com/v1/search?name=Neuquen&count=10&language=es&format=json`.
- `neuquen-live-unix.json`: `/v1/forecast` de `api.open-meteo.com`, `forecast_days=7&timeformat=unixtime`.
- `neuquen-history-unix.json`: `/v1/forecast` de `historical-forecast-api.open-meteo.com`, `start_date=2026-10-01&end_date=2026-11-30&timeformat=unixtime`.
- Ambos anteriores solicitan `hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m`.
- `neuquen-previous-runs.json`: `/v1/forecast` de `previous-runs-api.open-meteo.com`, `past_days=14&forecast_days=1&hourly=wind_speed_10m_previous_day1,wind_gusts_10m_previous_day1`.
- Selección de modelo predeterminada Best Match; no se afirma una única emisión histórica.

La respuesta actual incluye 168/168 probabilidades válidas y cantidades en mm.
El archivo horario incluye el 02/10 con dos episodios y ráfagas ≥60 km/h,
y el 28/10 con tarde de mínima aparente 20,1 °C pero mediana ≥23 °C.
Se adopta mediana fija para todas las franjas, preservando rango y aviso de capa.

Calibración de 14 días completos: 21/11–04/12/2026, horas locales 06–23,
ambas variables completas. Días con dos horas consecutivas sobre umbrales:
25/40: 6 de 14; 30/45: 5 de 14; 35/50: 4 de 14.
Se conserva 25/40 (42,9 %). Fuerte sigue en 40/60.
Es una muestra de primavera; revisar en otra estación. No mide precisión.

Los tests de rutas/navegador alinean el reloj de estos valores públicos con la
hora del ensayo: esa alineación es sintética, no una respuesta real nueva.

Datos: [Open-Meteo](https://open-meteo.com/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Lugares iniciales, 06/12/2026

Respuestas íntegras del catálogo, `countryCode=AR&count=100&language=es`:

- `canals-geocoding.json`: búsqueda `name=Canals`, id 3862883, Canals,
  Provincia de Córdoba, -33.56224/-62.88509, `America/Argentina/Cordoba`.
- `cordoba-geocoding.json`: búsqueda `name=C%C3%B3rdoba`, id 3860259,
  Córdoba, Departamento de Capital, -31.40648/-64.18853,
  `America/Argentina/Cordoba`. En pantalla se rotula «Córdoba capital».

Endpoint: `https://geocoding-api.open-meteo.com/v1/search`. No se editaron datos
ni se utilizaron coordenadas privadas. Los tres lugares cuentan dentro del máximo
de 20; Neuquén sigue siendo la selección inicial y el retorno predeterminado.

## Catálogo argentino para ubicación actual (entrega 3)

`argentina-catalog.json`: diez respuestas reales del buscador, fecha y URL completas
en cada caso. Incluye las diez localidades acordadas y filtro `countryCode=AR`.
No hay respuestas reales archivadas de BigDataCloud para esos diez casos ni clave
para su endpoint de servidor: no se simuló GPS contra el endpoint gratuito real.
Los tests cotejan etiquetas sintéticas con candidatos reales; no acreditan la
frecuencia empírica de discrepancias provinciales. Por eso se mantiene cotejo
estricto (nombre/provincia/país) y confirmación manual ante dudas; no se habilita
la alternativa por nombre y país. La comparación real queda registrada pendiente.
