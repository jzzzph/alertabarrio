# AlertaBarrio

Landing page funcional y responsive de **AlertaBarrio**, plataforma colaborativa para consultar, reportar y confirmar incidentes de seguridad y peligros físicos en los espacios públicos de Lima.

Proyecto del curso **HCI for UX Design (1ASI0784)**, UPC, ciclo 2026-20. Trabajo Final (TB2).

## Contenido

- `index.html`: estructura de la landing page y de la sección del mapa de reportes.
- `css/styles.css`: estilos basados en la guía de estilos del informe (colores, tipografía, componentes y accesibilidad) y adaptación responsive.
- `js/data.js`: datos de la zona piloto (calles, lugares, categorías y reportes de ejemplo).
- `js/app.js`: interacciones (mapa, filtros, detalle, validación comunitaria, creación de reportes, cuenta, recorridos y formularios).
- `assets/`: logotipo y fuentes Inter y Poppins (licencia SIL Open Font License). Los íconos provienen de Lucide (licencia ISC).
- `tests/acceptance.py`: pruebas de aceptación automatizadas de las 30 HU core (Playwright).

## Cómo probarla

- Versión publicada: `https://<usuario>.github.io/alertabarrio/`
- Cuenta de prueba: `demo@alertabarrio.pe` / `Barrio2026` (también se puede crear una cuenta nueva).
- Para volver a los datos iniciales, agregar `?reset=1` a la dirección.

En local basta con abrir `index.html` con un servidor estático, por ejemplo `python -m http.server`.

## Consideraciones

- El mapa es **ilustrativo** de la zona piloto de Jesús María y no está a escala. Los reportes son datos de ejemplo.
- Esta versión no tiene servidor: las cuentas, los reportes y las confirmaciones se guardan en el navegador (`localStorage`). La recuperación de contraseña y el formulario de contacto simulan el envío.
- Si el navegador da una ubicación fuera de la zona piloto, se usa un punto de referencia en Jesús María.

## Historias de Usuario implementadas (30 HU core)

| Épica | HU |
| --- | --- |
| EP01 Landing page | HU-01, HU-04 |
| EP02 Cuenta y perfil | HU-07, HU-08, HU-10, HU-11 |
| EP03 Consulta de reportes | HU-13, HU-14, HU-15, HU-16, HU-18 |
| EP04 Creación de reportes | HU-20, HU-21, HU-22, HU-23, HU-25, HU-26 |
| EP05 Vigencia y validación comunitaria | HU-27, HU-28, HU-29, HU-30, HU-31, HU-32 |
| EP06 Filtros de consulta | HU-34, HU-35, HU-36, HU-37 |
| EP07 Alertas y notificaciones | HU-43 |
| EP08 Tramo peatonal | HU-44, HU-48 |

También se incluyen, como complementarias, HU-02, HU-03, HU-05, HU-06, HU-09, HU-12, HU-17, HU-33, HU-38, HU-39 (aviso dentro de la página), HU-45 y HU-47.

## Equipo

Carranza Cacha, Joseph David · Santamaría Poma, Paul Leonardo · Miranda Cruz, Daniel Jose · Figueroa Huanay, Esteban Alonso · Talledo Copello, Julio Cesar · Rojas Villanueva, Gonzalo Matias
