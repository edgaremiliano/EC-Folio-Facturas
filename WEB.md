# Aplicación web con Cloudflare Workers

Este módulo proporciona la misma interfaz en un Worker con D1 y un bucket privado de R2. Cada despliegue tiene su propio almacén. Las cuentas, los enlaces de invitación y los documentos se mantienen fuera del repositorio.

## Construcción

Instala las dependencias, compila la interfaz y genera el módulo del servidor.

~~~sh
npm ci
npm run typecheck
npm run build
npm test
npm run web
~~~

La salida es dist/server/index.js. Configura el Worker para servir el dominio raíz por HTTPS. Asocia la base D1 al nombre **DB** y el bucket privado al nombre **BUCKET**. Aplica los SQL de la carpeta drizzle a la base en orden antes de servir tráfico. Usa los puntos de separación entre sentencias al aplicar las migraciones. Todo cambio de esquema futuro se genera con **npm run db:generate**.

## Configuración privada

Configura en el entorno del Worker los siguientes valores.

- **FOLIO_ORIGIN** es el origen exacto del portal, con HTTPS y sin barra final.
- **FOLIO_NOMBRE_1** y **FOLIO_NOMBRE_2** son los dos perfiles. Usa nombres distintos, sin espacios, tildes ni caracteres especiales. El primero es el titular.
- **FOLIO_MASTER** y **FOLIO_PEPPER** son dos secretos distintos. Genera cada uno con 32 bytes aleatorios y codificación hexadecimal de 64 caracteres en minúscula. Almacénalos como secretos del servidor. Conserva copias seguras fuera del host.
- **FOLIO_SALT** es un valor aleatorio adicional por instalación de 32 bytes en hexadecimal. Es público para los navegadores y se conserva estable entre versiones.

Evita cambiar estos valores sin migrar las cuentas y los datos. La pérdida de la llave puede impedir la recuperación de los adjuntos. Las contraseñas se procesan con PBKDF2 en el navegador y se verifican con una segunda derivación, sal por usuario y un secreto del servidor. La base contiene hashes de sesión y metadatos. Los adjuntos viajan por HTTPS y se guardan cifrados en R2. Mantén el bucket sin URL pública.

## Activación de una instalación nueva

Desde una computadora administrativa privada, utiliza el asistente de consola. El primer argumento es la dirección completa del portal y el segundo es el primer nombre ya configurado.

~~~sh
node tools/invitacion.mjs https://archivo.example.com titular
~~~

Copia la sentencia SQL que genera el asistente en la consola administrativa de la base D1 de esa instalación. Solo se guarda la huella de la invitación. Abre el enlace mostrado en tu propia consola, elige una contraseña y desde el menú del portal invita al segundo usuario. Los enlaces son de un solo uso. El asistente no sobrescribe contraseñas de cuentas existentes.

Para una recuperación administrativa, primero verifica la identidad de la persona. Haz una copia de D1 y del bucket. Desde la consola de D1 retira únicamente las sesiones, invitaciones y la fila de la cuenta correspondiente mediante una transacción de mantenimiento. Luego crea una nueva invitación para el mismo perfil. Esta tarea requiere acceso administrativo al alojamiento.

Comprueba que una visita sin sesión vea únicamente la pantalla de entrada. Verifica que se rechacen las descargas directas, los accesos de otros orígenes y los enlaces ya usados. Habilita respaldos externos de la base y los objetos, y prueba su restauración. No publiques capturas que contengan enlaces de activación.
