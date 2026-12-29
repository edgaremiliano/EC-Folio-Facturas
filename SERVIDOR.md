# Servidor Linux con Docker Compose

Usa un subdominio propio con DNS apuntando al servidor y almacenamiento persistente. Caddy atiende los puertos TCP 80 y 443. El servicio Node queda en la red privada del contenedor. El código compila los recursos desde cero.

## Iniciar

En la carpeta de trabajo ejecuta estos comandos. En el editor sustituye el dominio de ejemplo por el tuyo sin protocolo ni barra final. Los dos nombres se leen al crear una base nueva. El primero corresponde al titular.

~~~sh
cp .env.servidor.example .env
nano .env
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec folio node folio.cjs activar titular
~~~

Sustituye titular por el nombre elegido en minúsculas y sin acentos. La consola muestra el enlace privado de activación. Comprueba el dominio y el certificado antes de elegir tu contraseña. En el menú de cuenta genera una invitación para la segunda persona. Cada enlace sirve una vez y vence a las 24 horas.

Para recuperar una cuenta desde la consola del administrador, reemplaza titular con el usuario que corresponda.

~~~sh
docker compose exec folio node folio.cjs recuperar titular
~~~

## Copias

Crea copias frecuentes y consérvalas cifradas fuera del equipo. El primer comando devuelve la ruta que debes usar en el segundo. Sustituye el ejemplo por la carpeta real.

~~~sh
docker compose exec -T folio node folio.cjs respaldar
docker compose cp folio:/app/datos/copias/EC-Archivo-NOMBRE /ruta/privada/
~~~

El respaldo contiene la base y la llave del almacén. Al reunirlas se pueden recuperar los archivos. Protege ambas. El respaldo descarta sesiones e invitaciones pendientes. Las fechas, descripciones y nombres de adjuntos son metadatos en SQLite. El código cifra cada adjunto con AES-256-GCM y deriva las contraseñas con Argon2id.

Para trasladar una instalación de escritorio usa el respaldo completo recién generado, con folio.sqlite y almacen.key, en un directorio privado fuera del repositorio. La restauración requiere un volumen nuevo. Verifica los permisos de lectura del usuario node de Docker y monta el directorio en modo de solo lectura. Hazlo antes de iniciar una instancia nueva.

~~~sh
docker compose build
docker compose run --rm --no-deps -T -v /srv/traslado:/origen:ro folio node folio.cjs restaurar /origen
docker compose up -d
~~~

Comprueba varias descargas antes de cambiar de instalación. Conserva los volúmenes al actualizar. En una instalación sin Docker puedes ejecutar **node folio.cjs respaldar** y **node folio.cjs restaurar RUTA**. La ubicación predeterminada es la carpeta Folio en LOCALAPPDATA para Windows y ~/.folio para Linux.
