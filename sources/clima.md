# Clima: pronóstico para organizar el día

Contrato de las entregas 1 y 2. Código preparado no equivale a publicación.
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

## Presión y revisión de lectura móvil

Preparación de código: no acredita publicación. No se añaden dependencias,
servicios, migraciones ni variación de tres horas. El selector de lugares conserva
sus permisos y preferencias. La base de esta entrega no contiene `/clima/comparar`;
si otra entrega incorpora presión en esa vista, reutiliza la lógica compartida.

El proveedor solicita `pressure_msl` en hPa, ajustada al nivel del mar. Cada hora
normalizada añade `pressureMsl: number | null`. Un valor ausente, no numérico,
no finito o no positivo se convierte en null solo para esa hora. Una serie
malformada, desalineada o con unidad distinta de hPa degrada solo la presión de
todas las horas; conserva las demás variables. Cachés anteriores sin esta
propiedad se renuevan en la primera consulta, aunque todavía sean recientes,
sin cambiar su clave. La concesión atómica evita consultas duplicadas entre
personas/familias. Si la renovación falla, conserva el pronóstico anterior y
espera al menos cinco minutos antes de reintentar. Una respuesta nueva con
presión explícitamente null conserva las tres horas habituales: no dispara
renovaciones continuas.

La lógica central redondea a un decimal y clasifica ese mismo valor: baja <1010;
normal 1010–1020 inclusive; alta >1020 hPa. Se muestra siempre un decimal es-AR.
Hoy usa la hora en curso, sin sustituir una ausente por otra, y el rango de las
horas restantes incluida la actual hasta su fin. Días futuros usan mediana de
valores originales válidos del día completo; después se redondea y clasifica.
Los extremos también se muestran con un decimal. Se respeta el día civil del
lugar, incluidas diferencias de zona horaria y cambios estacionales de hora.

Cobertura completa: todas las horas esperadas del intervalo tienen presión
válida. Parcial: alguna válida y alguna faltante, con disponible/esperada y
aclaración de que rango/mediana usan los datos disponibles. Sin válidas: «Sin
datos de presión», sin badge clasificatorio ni leyenda. Una hora actual ausente
puede convivir con rango restante disponible.

Solo Hoy muestra una descripción corta del rango, con sus límites numéricos:
menos de 1010, entre 1010 y 1020, o más de 1020 hPa. Se retiran las preguntas
ambiguas sobre cómo se siente la persona y las referencias a bienestar. Los días
futuros, accesos rápidos y horas conservan valor y badge sin descripción.
El valor futuro se presenta como «Valor central del día» y se explica que es
la mediana horaria. Si falta presión, se aclara que los demás datos siguen
disponibles; no se promete una renovación exitosa ni se inventan valores.

«Qué significa la presión» explica hPa, la utilidad como contexto meteorológico,
los rangos propios de la app, el ajuste por altura y el valor central del día.
La asociación general entre bajas presiones y tiempo más inestable, y entre
altas y condiciones más estables, está respaldada por la página abierta y revisada
de [Met Office](https://weather.metoffice.gov.uk/learn-about/weather/how-weather-works/high-and-low-pressure).
No convierte los rangos fijos de esta app en predicciones de lluvia o sol.
Para decisiones cotidianas, se indica consultar también lluvia y viento.

Encabezado y selector compactos; siete días desplazables y accesos rápidos a
lluvia/viento/ropa/presión, dos columnas móviles. Presión enlaza a
`#pressure-title`, enfocable y con margen de desplazamiento, sin modificar lugar
ni fecha. Explicaciones generales plegadas; recomendaciones y faltantes visibles.
Hasta 600 px, detalle horario en filas nativas expandibles: hora, temperatura y
probabilidad visibles; las demás variables al abrir. En escritorio, tabla con
presión. La variante oculta usa display:none y no duplica el recorrido accesible.

Aceptación de primera pantalla: 390×844 CSS px, texto predeterminado, datos
vigentes, Hoy cargado, sin avisos, desplegables cerrados y scroll inicial cero.
Ciudad/selector, fecha de consulta, tarjeta Hoy seleccionada, título «Lo que queda
de hoy» y cuatro accesos rápidos completos (presión con valor y badge) deben
quedar en el viewport. Avisos y texto ampliado pueden aumentar la altura; nunca
se ocultan para cumplir esa métrica. Controles ≥44 px. Comparar capturas antes y
después con el mismo reloj, fixtures ficticios y presentación a 360/390 px, además
de 768/1024/1440; verificar teclado, texto ampliado, axe y desbordamiento.
