# EC | Archivo Fiscal

Archivo privado de facturas para dos personas. Cada una usa su propia contraseña y las dos consultan los mismos documentos. La interfaz está en español y se adapta al celular y a la computadora.

[Publicar EC en Cloudflare](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fedgaremiliano%2FEC-Folio-Facturas) · [Guía del titular](DEPLOY.md)

Para entrar a una instalación existente, abre la invitación privada o la dirección que te compartió el titular. GitHub Pages solo sirve la página informativa.

## Lo que permite hacer

- Buscar por fecha o descripción, con filtros por día y por intervalo.
- Guardar PDF y XML juntos o añadir el formato faltante más adelante.
- Abrir un documento en el navegador, descargar un formato o guardar ambos en un ZIP.
- Marcar favoritas, recuperar facturas de la papelera y exportar los documentos activos.
- Activar las cuentas mediante enlaces de un solo uso y cambiar la contraseña desde el perfil.

## Elegir una instalación

| Entorno | Inicio | Dónde quedan los datos |
| --- | --- | --- |
| Windows | Iniciar-Folio.cmd | Carpeta de datos del usuario de Windows |
| Servidor Linux | [Guía del servidor](SERVIDOR.md) | Volumen persistente de Docker |
| Cloudflare Workers | [Publicación independiente](DEPLOY.md) | D1 de tu cuenta |
| Worker con almacenamiento separado | [Guía web](WEB.md) | D1 y R2 de la instalación |
| Computadora con acceso remoto | [Guía de acceso](ACCESO.md) | Equipo que ejecuta el portal |

Para trabajar en equipo, ambos deben usar la misma dirección. Estas instalaciones funcionan por separado. No hay sincronización entre ellas.

## Inicio local

Instala Node.js 24.12 o posterior. En Windows extrae la carpeta completa y abre **Iniciar-Folio.cmd**. La primera ejecución instala dependencias y compila el proyecto. Usa el enlace personal de la consola para activar la primera cuenta. Para otros sistemas, desde una copia del código ejecuta lo siguiente.

~~~sh
npm ci
npm run typecheck
npm run build
npm test
npm start
~~~

El sitio local se abre en http://127.0.0.1:3737. Por defecto los usuarios se llaman **titular** y **socio**. Para elegir otros, configura FOLIO_NOMBRE_1 y FOLIO_NOMBRE_2 antes de crear la base. Cada nombre debe tener entre 2 y 32 caracteres, empezar con una letra y escribirse sin espacios. Se conservan en la base al reiniciar. El segundo usuario recibe su enlace mediante el menú de la cuenta titular. El enlace de una instalación local funciona únicamente en ese equipo.

## Privacidad y mantenimiento

Este repositorio incluye el programa y datos de prueba ficticios. Cada instancia genera su almacén por separado. Los adjuntos se cifran y las consultas pasan por la aplicación. Protege los respaldos completos y el acceso administrativo al equipo.

Nunca agregues facturas, llaves, credenciales, bases de datos, datos de clientes o invitaciones a Git, a incidencias o a capturas. Los ZIP de exportación del navegador contienen originales sin contraseña. Los límites son 12 MB por PDF y 2 MB por XML.

## Estructura

- **app** contiene la interfaz de React.
- **lib** contiene la búsqueda, el lector y las descargas.
- **server** implementa el servicio de Node.js, el almacenamiento local y las copias.
- **cloud** contiene la versión para Workers. Sus migraciones se guardan en **drizzle**.
- **tests** cubre los flujos de acceso, la gestión de facturas y la recuperación.
- **LICENCIAS.txt** recoge avisos de dependencias.
