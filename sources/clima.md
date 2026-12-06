# Clima: pronóstico para organizar el día

Contrato de las tres entregas. Código preparado no equivale a publicación.
Estado y evidencia fechada en [Entregas](clima-entregas.md).

## Acceso, presentación y navegación

`/clima` y `/api/weather` requieren integrante activo y `WEATHER_ENABLED=true`.
La bandera se comprueba en servidor, apagada por defecto. Inicio, catálogo,
ambas presentaciones y recientes incorporan Clima solo cuando está habilitada.
Consulta privada, sin escritura de datos familiares en esta entrega.

Neuquén está sembrado idempotentemente por migración: catálogo Open-Meteo
3843123, Ciudad de Neuquén, AR, -38.95078/-68.0592. La zona devuelta por el
catálogo y el pronóstico es `America/Argentina/Salta`; no se sustituye por el
reloj del servidor ni por la zona familiar. Unidades °C, mm y km/h.

Siete días, selección `fecha=AAAA-MM-DD`, navegación con historial y día actual
móvil; fechas fuera de cobertura se normalizan a Hoy. La consulta visible se
revisa cada minuto y al recuperar visibilidad; el proveedor solo se renueva si
venció la caché. Cada resumen usa exclusivamente horas restantes (incluye la
hora en curso hasta su fin). Otros días utilizan el día completo.

## Precipitación

Siempre se dice precipitación; no se distingue nieve o lluvia. Probabilidad
horaria <30 % baja; [30,60) posibilidad; ≥60 % probable. Una hora candidata
cumple ≥30 % o ≥0,1 mm. Un hueco seco de una hora se une y se describe como
intermitente; dos horas secas separan episodios. Inicio/fin aproximados, fin al
terminar la última hora candidata. Un episodio puede continuar al día siguiente;
el porcentaje máximo y los mm del resumen corresponden solo al día seleccionado.

Si solo los mm abren el episodio y la probabilidad es baja, se explicita la
contradicción del modelo. Sin probabilidad se omiten porcentajes y se informa
su ausencia. Sin ambas variables: sin datos suficientes. Sin mm previstos y
sin probabilidad: sin precipitación prevista por el modelo. Nunca certeza de
que no lloverá. Faltantes marcan cobertura incompleta y sumas parciales.

## Viento

Molesto: sostenido ≥25 o ráfagas ≥40, salvo fuerte. Fuerte: sostenido ≥40 o
ráfagas ≥60; prevalece. Mostrar peor nivel, máximos y franjas, incluidas ráfagas
fuertes aisladas. Ausencia de valores no significa ausencia de viento.

La muestra real de Previous Runs del 21/11 al 04/12/2026 cubre 14 días completos
con variables `_previous_day1` (~24 h antes de cada hora, no una sola emisión).
En 06–23, dos horas consecutivas sobre 25/40 aparecen en 6/14 días (42,9 %).
No supera 60 %: se conservan valores iniciales. Escalera prevista 30/45 y 35/50;
fuerte permanece 40/60. Sin archivo completo se difiere calibración sin bloquear.
La muestra es de primavera: pendiente revisión en otra estación. Frecuencia de
avisos no demuestra precisión. Evidencia pública en fixtures meteorológicos.

## Ropa

Mediana horaria fija por franja; con cantidad par, promedio de los centrales.
Rangos: ≥23 manga corta; [18,23) capa liviana; [10,18) abrigo; <10 abrigo pesado.
Mostrar mínimo/máximo; si el mínimo requiere más abrigo, sumar una capa en horas
frescas. La tarde real del 28/10 tiene mínima aparente 20,1 °C y mediana ≥23:
la mínima ocultaba una tarde mayormente cálida y justifica la mediana.

Franjas locales [0,6) Esta madrugada, [6,12) Mañana, [12,20) Tarde, [20,24) Noche.
Madrugada solo aparece cuando quedan horas de esa franja; desaparece a las 06.
Una franja sin datos no recomienda. Cambio de nivel entre franjas produce texto
concreto de ropa y vuelta nocturna. Máxima aparente ≥32 agrega hidratación y
sombra; en franjas diurnas, protección solar. Añadir protección por viento y
precipitación. Consejos generales deterministas, sin IA ni preferencias personales.

## Proveedor, caché y recuperación

Open-Meteo gratuito para uso familiar no comercial, atribución CC BY 4.0 visible.
Consulta servidor con timeout de 5 s, tiempos UNIX y `timezone=auto`.
Se guardan ocho días horarios para mantener siete visibles si cambia el día
durante la vigencia de tres horas de la caché. Respuestas sin la hora actual o
sin siete días visibles hasta el fin de esa vigencia se consideran fallidas. Variables
horarias: temperatura, aparente, probabilidad, mm, velocidad y ráfagas. Validar
unidades, intervalos, límites y faltantes; null jamás se convierte en cero.
La respuesta real incluye probabilidad en las 168 horas. Ausente, null o una serie vacía se opera con mm. Cantidades positivas menores
a 0,1 mm por hora se describen como pequeñas, sin afirmar ausencia.

Clave `open-meteo:v1:<id>` compartida entre familias, persistida en PostgreSQL.
Vigencia 3 h. El primer pedido vencido espera actualización. Concesión atómica de
15 s con token propietario, sin transacción durante la consulta; concurrentes
esperan hasta 5 s. Timeout, 429, HTTP no exitoso o JSON inválido son fallos.
Se conserva última respuesta hasta 24 h desde éxito, rotulada desactualizada;
no se generan recomendaciones sin cobertura futura. Reintento mínimo 5 min.
Limpieza al escribir: hasta 50 cachés no usadas durante 30 días; no hay cron.

Reversión: apagar bandera y redesplegar código compatible. No retirar tablas ni
restaurar toda la base por una incidencia visual. Publicar y migrar requieren
autorización explícita y suite completa sobre SHA candidato con main vigente.

La pantalla también limita a 24 h los datos ya cargados si se pierde conexión;
401/403/404 retiran el contenido anterior. El componente se reinicia por integrante
para no retener selección de otra identidad al cambiar de perfil.

## Entrega 2: lugares familiares

### Lugares iniciales y revisión de lectura, 06/12/2026

Por pedido explícito, la entrega 2 incorpora Neuquén, Canals (Córdoba) y Córdoba
capital para familias existentes y nuevas. Catálogo verificado: 3843123, 3862883
y 3860259 respectivamente. Los dos últimos usan `America/Argentina/Cordoba`.
Neuquén continúa seleccionado inicialmente; Canals y Córdoba capital pueden
retirarse como cualquier lugar familiar por un administrador. No se reponen al
abrir la pantalla. La migración 0075 aún no publicada siembra catálogo y vínculos
idempotentes; el trigger incorpora los tres a familias nuevas. No se modifica
la migración 0074 ya aplicada en producción.
El sembrado y la instalación del trigger bloquean brevemente escrituras sobre
familias dentro de la transacción de migración para evitar una familia creada
entre ambos pasos sin sus lugares iniciales.

La revisión UX conserva el sistema visual y las reglas meteorológicas. Añade
un desplegable nativo siempre visible con los lugares familiares, resumen rápido con enlaces a
Lluvia/Viento/Ropa y salto al detalle horario. Explicita mínima/máxima y unidades;
agrupa temperatura/sensación, probabilidad/mm y sostenido/ráfagas en cuatro
columnas para lectura móvil. Los cambios de ropa preceden al detalle por franja.
Explica máxima probabilidad horaria y ráfagas; distingue la consulta anterior
mientras se actualiza. Quitar un lugar requiere confirmación y permite cancelar.

Revisión basada en jerarquía semántica, foco visible, contraste, controles de
44 px y lectura sin depender del color. La búsqueda local de patrones de
divulgación progresiva no dio un resultado específico aplicable; esa decisión
se basa en la revisión de la pantalla, no en un patrón atribuido a esa búsqueda.

Hasta 20 lugares, incluidos los tres iniciales. Todos agregan y eligen; solo administradores
quitan. Selección persistida por integrante y sincronizada al consultar, cada
minuto y al recuperar visibilidad. Cambiarla no modifica la de otra persona.
Quitar vínculo elimina preferencias afectadas y retorna a Neuquén; conserva caché
pública compartida. Familias nuevas reciben Neuquén mediante trigger, no al abrir.

Lista/alta/baja: GET/POST/DELETE `/api/weather/places`; selección: PUT
`/api/weather/selection`, cuerpo `{placeId:number}`. Identidad siempre del actor,
no de parámetros. Transacción con bloqueo familiar para altas, bajas y selección;
se revalida integrante activo y rol. FK compuestas impiden cruce familiar.
No se aceptan nombres o coordenadas aportados por cliente para guardar lugares:
solo IDs obtenidos del catálogo por servidor.

Buscador: GET `/api/weather/search?q=...`, 3–80 caracteres, 400 ms de espera y
cancelación/respuestas antiguas ignoradas. Lista con provincia/país. 20 consultas
externas por minuto e integrante, límite persistente atómico; resultados en caché
24 h no cuentan. Respuestas con hasta 100 candidatos; si se alcanza ese límite no
se presume unicidad. Catálogo y caché de búsqueda son públicos compartidos, nunca
contienen pertenencias o preferencias. Lugares basados en GeoNames, atribuido.

## Entrega 3: ubicación actual opcional

`WEATHER_GEOLOCATION_ENABLED=true` requiere también WEATHER_ENABLED. Apagada por
defecto en interfaz y POST `/api/weather/resolve`. Sin migración. Puede omitirse o
revertirse sin afectar las dos entregas anteriores.

Antes del permiso: «Para identificar tu localidad, compartiremos tu posición e IP
con BigDataCloud». Solo Continuar solicita getCurrentPosition (máxima antigüedad 0,
timeout 8 s), sin watch ni rastreo. Cancelar evita la consulta posterior.
El navegador llama `https://api.bigdatacloud.net/data/reverse-geocode-client`
con coordenadas actuales, idioma es, sin cookies ni referrer y timeout 5 s.
Sin permiso o error conserva selección y ofrece búsqueda manual; no usa IP como
fallback automático. El proveedor ve posición e IP pública, no identidad familiar.

Extraer únicamente city (o locality si falta), principalSubdivision y countryCode.
Al servidor solo viajan name, province y countryCode; no GPS ni payload completo.
Resolver mediante catálogo Open-Meteo filtrado por país. Único candidato con nombre,
provincia y país iguales tras quitar acentos, normalizar espacios/mayúsculas:
automático. Sin provincia, varios candidatos o respuesta truncada: elección manual.
El resultado usa la misma alta/selección familiar con permisos y máximo de 20.
Solo se persisten coordenadas representativas del catálogo.

Se descargaron los diez catálogos argentinos reales previstos. Sin archivo legítimo
de BigDataCloud para esos casos ni credencial de servidor, no se acreditó la tasa
de diferencias provinciales. Se conserva cotejo estricto, como permite el plan;
no habilitar nombre+país sin completar la muestra y registrar ≥2/10 diferencias.
Los fixtures sintéticos de BigDataCloud se interceptan en navegador, nunca se
envían coordenadas ficticias al servicio real.

### Proveedor y CSP, revisión 05/12/2026

Fuentes: [uso gratuito](https://www.bigdatacloud.com/docs/article/fair-use-policy-for-free-client-side-reverse-geocoding-api),
[endpoint cliente](https://www.bigdatacloud.com/docs/free-api/free-reverse-geocode-to-city-api),
[términos](https://www.bigdatacloud.com/terms-and-conditions),
[privacidad](https://www.bigdatacloud.com/privacy-and-cookie-policy) y
[uso de posición/IP](https://www.bigdatacloud.com/docs/article/why-is-reverse-geocoding-api-free).
El flujo cumple modalidad gratuita cliente, ubicación actual consentida y sin
registro ni plan pago. No se identificó obligación adicional de atribución en
esas páginas; se incluye enlace visible BigDataCloud y privacidad igualmente.
No se almacenan ni redistribuyen sus respuestas completas.

El repo no tenía CSP global. `/clima` declara únicamente connect-src 'self' y el
origen exacto https://api.bigdatacloud.net; sin comodines ni alteraciones de otras
páginas. Referrer-Policy no-referrer y Cache-Control privado. Verificado en respuesta
local y navegador con proveedor interceptado. Antes de publicación, contrastar la
CSP efectiva del despliegue (incluido cualquier encabezado añadido por hosting) y
actualizar revisión de términos. Esa comprobación remota no se presume realizada.
