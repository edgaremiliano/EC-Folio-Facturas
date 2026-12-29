# Acceso remoto desde Windows

Este modo opcional mantiene los documentos en la PC. Para acceder por Internet se necesita una zona activa en Cloudflare, Cloudflare Access, un túnel administrado y la computadora encendida y conectada. El túnel usa un puerto distinto al del modo local. Mantén cerrados los puertos entrantes del equipo.

1. En Zero Trust agrega una aplicación web propia que cubra todo el subdominio elegido. Permite exclusivamente las dos direcciones de correo individuales con la regla **Emails**. Evita políticas Bypass o de dominio completo. Configura un método de identificación, por ejemplo PIN por correo.
2. Copia el nombre del equipo y el identificador de audiencia de esa aplicación. Usa el nombre que precede a .cloudflareaccess.com y los 64 caracteres hexadecimales del AUD.
3. Crea un túnel administrado desde Cloudflare e instala su conector en Windows. Configura una ruta para el mismo subdominio con destino HTTP en 127.0.0.1 y puerto 3738. Conserva el Host original. Exige HTTPS, excluye este subdominio de caché y comprueba la política de acceso antes de añadir documentos.
4. En la carpeta del programa crea un archivo local llamado .env.acceso con las líneas siguientes. Sustituye los marcadores y conserva el mismo orden entre correos y usuarios. Si ya existe una base local, el primer correo corresponde al titular de esa base.

~~~text
FOLIO_ORIGIN=https://facturas.ejemplo.com
FOLIO_EQUIPO=equipo
FOLIO_AUD=identificador_de_la_aplicacion
FOLIO_CORREO_1=primero@example.com
FOLIO_CORREO_2=segundo@example.com
FOLIO_NOMBRE_1=Titular
FOLIO_NOMBRE_2=Socio
FOLIO_BIND=127.0.0.1
FOLIO_PROXY=cloudflare
PORT=3738
~~~

5. Ejecuta **Abrir-con-Access.cmd**. El servicio valida la firma JWT, emisor, audiencia, vencimiento y correo antes de servir la página. El correo debe corresponder al perfil del archivo. Tras verificar el correo abre el enlace de activación en ese navegador. Puedes volver a pegarlo si se perdió durante la redirección.
6. Verifica el cierre de sesión del archivo y el de Cloudflare Access si utilizas un equipo compartido. Mantén en privado el archivo de configuración, los respaldos y el token del túnel.

## Documentación

- [Túneles](https://developers.cloudflare.com/tunnel/get-started/)
- [Aplicaciones protegidas](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
- [PIN por correo](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)
- [Validación del token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
