# EC | Archivo Fiscal en tu cuenta de Cloudflare

El portal funciona de forma independiente en un Worker. Usa su dirección HTTPS para iniciar sesión y compartir la invitación. GitHub contiene el código. La portada de GitHub Pages solo explica el acceso y carece de formulario de contraseña.

## Primera publicación

1. Abre [Publicar EC en Cloudflare](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fedgaremiliano%2FEC-Folio-Facturas) desde tu cuenta de administrador. El asistente te pedirá elegir la cuenta y conectar GitHub para crear una copia del proyecto. Verifica el destino y elige una copia privada si te ofrece esa opción.
2. Usa **ec-archivo-fiscal** como nombre del Worker. Conserva el enlace a D1 con el identificador **DB** y deja que Cloudflare cree una base nueva. Mantén los comandos de compilación `npm run build` y publicación `npm run deploy`.
3. En **EC_CLAVE**, pega únicamente los 64 caracteres de tu clave privada. Debe quedar como secreto del Worker. Si el asistente no muestra ese campo, añade el secreto en la configuración del Worker, dentro de **Variables and Secrets**, y vuelve a publicar. Guarda una copia en tu gestor de contraseñas. Esa clave se necesita para los documentos futuros.
4. Al terminar, abre la URL HTTPS que aparece en Cloudflare. En **Configura tu archivo** selecciona tu paquete de inicio con extensión .ec y pulsa **Continuar**. Crea tu contraseña personal. Solo la primera instalación acepta el paquete. Si interrumpes este paso antes de activar la cuenta, vuelve a abrir la página y selecciona el mismo archivo.
5. Verifica que los documentos se abran. En el menú de tu cuenta elige **Invitar** y envía únicamente el enlace de un solo uso a la otra persona. Expira en 24 horas. En adelante, ambos usarán la URL del Worker, cada uno con su cuenta.

El paquete y la clave son privados. Evita compartirlos o adjuntarlos a GitHub. El enlace del asistente es exclusivo de quien hace la instalación. El resto de usuarios recibe su invitación desde el portal.

## Mantenimiento

- Conserva la base D1, la clave original y las copias de seguridad en ubicaciones seguras. El paquete de inicio contiene una copia del momento en que se generó. Las adiciones posteriores pertenecen a esa instalación.
- Descarga un respaldo desde el menú de la cuenta y guárdalo en un lugar seguro. Los ZIP de descarga incluyen documentos originales sin cifrar. La copia del portal debe incluir la base y la clave, resguardadas por separado.
- Usa la misma base y el mismo secreto en cada actualización. No repitas el asistente para actualizar una instalación. Trabaja desde la copia vinculada al Worker. Prueba las actualizaciones sin acceso a datos de producción.
- La tabla `state` contiene la configuración de los perfiles y los adjuntos cifrados por bloques de almacenamiento. Se comprueba la integridad de cada documento al descargarlo. Los metadatos se conservan en la base privada. Vigila el espacio y las cuotas desde el panel. Para mayor capacidad hay una [variante con R2](WEB.md) que usa su propio almacén.
- Prueba con una ventana privada que se pida contraseña. Verifica la primera descarga desde cada cuenta antes de dejar de usar una instalación anterior. Las instalaciones no se sincronizan.
- Para una recuperación administrativa, verifica la identidad del usuario, crea una copia íntegra y sigue el apartado final de [la guía web](WEB.md). Tras la activación de los dos perfiles, las altas permanecen cerradas.

## Crear un paquete propio

Para otra instalación, con Node.js 24.12 o superior, crea fuera del repositorio un manifiesto privado JSON. El ejemplo permite comenzar sin facturas.

~~~json
{"profiles":["Titular","Socio"],"invoices":[]}
~~~

Cada factura opcional contiene `issued` (AAAA-MM-DD), `description` y una lista `files` con objetos `path` y `filename`. El paquete inicial admite hasta 1,500,000 bytes cifrados. Puedes añadir más facturas desde la cuenta después.

~~~sh
npm ci
node tools/paquete-ec.mjs /ruta/privada/inicio.json /ruta/privada/salida
~~~

Se crean dos archivos privados para una **nueva instalación**. El comando no sobrescribe archivos existentes.

[Documentación del asistente](https://developers.cloudflare.com/workers/platform/deploy-buttons/) · [Límites de D1](https://developers.cloudflare.com/d1/platform/limits/)
