# Año / Movimiento

Wrapped anual de entrenamientos, en una página estática y optimizada para móvil.
 
## Uso

1. Para compartir enlaces, sirve la carpeta con `python -m http.server 8765 --directory . --bind 0.0.0.0`; abrir `index.html` directamente no permite generar un enlace web.
2. Importa el ZIP completo de Strava, `activities.csv` o un JSON de actividades.
3. El año inicial se selecciona automáticamente según el año actual. El selector permite revisar otros años incluidos en el export.
4. En la misma Wi-Fi, abre desde ambos móviles la dirección Wi-Fi del ordenador, por ejemplo `http://192.168.1.44:8765/`. Para verlo desde redes distintas, activa GitHub Pages con «Settings → Pages → GitHub Actions»; el workflow publica solo la app al subir cambios a `main`.
5. En «Compartir Wrapped», confirma los datos y envía el enlace generado. La otra persona no necesita importar el export.

## Privacidad y cobertura

El export se procesa en el navegador y no se sube ni se guarda. El enlace compartido contiene totales, comparación por deporte, países, récords agregados y hábitos (actividades por día de la semana, mes y franja de seis horas, racha y días activos); no contiene nombres de actividades, horas exactas ni coordenadas. Cualquiera que reciba ese enlace podrá ver esos agregados.

El acceso por Wi-Fi solo funciona mientras el ordenador que sirve la página está encendido y ambos teléfonos están en esa red. GitHub Pages proporciona una URL HTTPS compartible desde cualquier red; el repositorio no incluye el export ni el resumen.

Los países y puntos del mapa solo aparecen si el archivo contiene esos campos; no se consulta un servicio de geolocalización. Las comparaciones se omiten cuando el export no incluye el año anterior. La música se sintetiza localmente.