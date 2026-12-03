# Despliegue en producción — lista de comprobación

Lo que hay que configurar a mano en Supabase y en el hosting de la web. `supabase/config.toml` solo afecta al entorno **local**: en producción todo esto se configura en el panel de Supabase.

> **Secretos.** Ningún valor secreto va en este documento, en el repositorio ni en la conversación con el asistente. Los escribes tú directamente en el panel, en el SQL Editor o en tu terminal.

## 1. Migraciones

Aplica, en orden, las de `supabase/migrations/`:

1. `20261015000000_esquema_inicial.sql`
2. `20261019000000_onboarding_y_analisis.sql`
3. `20261020000000_correcciones.sql`

Cada una tiene su rollback en `supabase/rollback/`. Los rollbacks se ejecutan en orden **inverso**.

> **Aviso.** `20261019000000_onboarding_y_analisis.down.sql` borra el trigger del registro restringido. Si lo ejecutas, cualquiera puede registrarse. Antes, desactiva las altas en Authentication.

## 2. Authentication → Sign In / Providers

**Email:**
- [ ] *Confirm email* activado (`enable_confirmations`).
- [ ] *Secure password change* activado: para cambiar la contraseña hay que haber iniciado sesión hace poco o volver a autenticarse.
- [ ] *Minimum password length*: **12**.
- [ ] *Password requirements*: **lowercase, uppercase letters and digits** (`lower_upper_letters_digits`).
- [ ] *Leaked password protection* activado (comprueba HaveIBeenPwned). Está en Authentication → Attack Protection; según el plan, puede requerir Pro.

**Google:**
- [ ] Crea un cliente OAuth en Google Cloud Console (tipo «Aplicación web»).
  - *Authorized redirect URI*: `https://<ref-del-proyecto>.supabase.co/auth/v1/callback`.
- [ ] Copia el *Client ID* y el *Client secret* en Supabase → Providers → Google.
  - El secret lo pegas tú en el panel. Nunca va al repositorio.
- [ ] **Ojo:** un *Client secret* nuevo de Google puede tardar unos minutos en funcionar. Si al volver de Google el login falla y los logs de Auth (Dashboard → Logs → Auth) muestran `invalid_client "The provided client secret is invalid."`:
  - comprueba que el secret pegado es el correcto: empieza por `GOCSPX-` y solo se puede copiar al crearlo (si ya no lo tienes, crea otro);
  - espera unos minutos antes de volver a probar.

**Altas:**
- [ ] *Allow new users to sign up* puede quedar activado: el registro está restringido en la base por `registro_permitidos` (ver el punto 4).
- [ ] *Anonymous sign-ins* desactivado.

## 3. Authentication → URL Configuration

- [ ] *Site URL*: la URL de la web en producción: `https://kapital-pd1.pages.dev`.
- [ ] *Redirect URLs*: solo las de la web, exactas:
  - `https://kapital-pd1.pages.dev/**` (o las rutas concretas de vuelta de login y de recuperación de contraseña);
  - si hace falta en desarrollo, `http://localhost:5173/**`.
  - Nunca `*` a secas.

## 4. Authentication → Sessions (plan Pro)

La sesión de la PWA vive en el almacenamiento del navegador, así que debe caducar:
- [ ] *Time-box user sessions*: por ejemplo **7 días**. Pasado ese tiempo, hay que volver a iniciar sesión.
- [ ] *Inactivity timeout*: por ejemplo **24 h**.
- [ ] *JWT expiry* (Settings → JWT): 3600 s (valor por defecto).
- [ ] *Refresh token rotation* activado (valor por defecto).

Si el proyecto está en el plan Free, estas opciones no existen. Se quedan pendientes hasta pasar a Pro.

## 5. Registro restringido: el email del propietario

Hasta el lanzamiento público solo se registran los emails de `registro_permitidos`. En el **SQL Editor** (rol `postgres`), escribe tu email directamente:

```sql
insert into registro_permitidos (email) values ('<tu-email>');
-- Comprobar:
select email, created_at from registro_permitidos;
```

Para abrir el registro a todo el mundo (solo cuando se decida):

```sql
update registro_config set abierto = true;
```

Si te diste de alta con `preparar_usuario` antes del onboarding, la migración `20261020000000_correcciones.sql` ya marca tu onboarding como completado.

## 6. Edge Function `analisis-mensual`

Despliegue: ver `supabase/functions/README.md`.

En **Edge Functions → Secrets**, escritos por ti:

| Secreto | Valor |
|---|---|
| `OPENAI_API_KEY` | Clave **nueva y exclusiva** de Kapital, en un proyecto de OpenAI con **límite de gasto** mensual. No reutilices claves de otros proyectos. |
| `CRON_SECRET` | Aleatorio, de 32 caracteres como mínimo (recomendado: 64 hexadecimales). Con menos, el modo cron se rechaza siempre. |
| `APP_ORIGIN` | Orígenes de la web separados por comas: en producción, `https://kapital-pd1.pages.dev`. Nunca `*`. |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase. La clave `service_role` **nunca** sale del panel de Supabase:
- ni en la web;
- ni en el teléfono;
- ni en el repositorio.

## 7. Vault y cron del análisis mensual

1. [ ] Activa las extensiones `pg_cron` y `pg_net` (Database → Extensions).
2. [ ] Guarda en Vault, desde el SQL Editor, los valores que necesita el cron:
   - `kapital_project_url`;
   - `kapital_cron_secret` (el mismo valor que `CRON_SECRET`);
   - `kapital_anon_key`.

   Las instrucciones exactas están en la cabecera de `supabase/setup/cron-analisis-mensual.sql`.
3. [ ] Ejecuta `supabase/setup/cron-analisis-mensual.sql` entero en el SQL Editor.
4. [ ] Comprueba que el trabajo existe:

   ```sql
   select jobname, schedule, active from cron.job where jobname = 'kapital-analisis-mensual';
   ```

## 8. Hosting de la web (cabeceras HTTP)

La web ya lleva una CSP en `index.html`. Además, el hosting debe enviar estas cabeceras en todas las respuestas:

- [ ] `Content-Security-Policy`: la misma que la de `index.html`, más `frame-ancestors 'none'`, que no funciona en `<meta>`. Sin `unsafe-eval` y sin scripts de terceros.
- [ ] `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
- [ ] `X-Content-Type-Options: nosniff`.
- [ ] `Referrer-Policy: strict-origin-when-cross-origin`.
- [ ] `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- [ ] `X-Frame-Options: DENY`, para navegadores antiguos.
- [ ] Solo HTTPS, con redirección de HTTP a HTTPS.
- [ ] `index.html` y `sw.js` con `Cache-Control: no-cache`, para que las actualizaciones de la PWA lleguen.

Variables de la web: solo `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la clave anon es pública). Se definen en el panel del hosting, nunca en el repositorio.

## 9. Comprobación final

- [ ] Registro con un email que no está en `registro_permitidos` → rechazado.
- [ ] Registro con el tuyo → llega el email de confirmación y el onboarding funciona.
- [ ] Una contraseña de menos de 12 caracteres, o sin mayúsculas, minúsculas y dígitos → rechazada.
- [ ] El atajo del iPhone registra un movimiento con su token.
- [ ] Una llamada manual al cron sin `x-cron-secret` → 401.

## 10. Ajuste de tarjetas y préstamos (S3-01): `20261201000000_ajuste_pasivos.sql`

La migración cambia `calcular_ajuste` y `crear_ajuste`: añade el parámetro `p_tipo_saldo` (`'deuda'` / `'a_favor'`) al final, con valor por defecto `NULL`. En un pasivo, `NULL` equivale a deuda. Las cuentas que no son pasivos no cambian.

Este procedimiento se ensayó en local (03/12/2026) con un usuario descartable y una tarjeta que debía 52,51 €. Lo que sigue es lo que se comprobó en ese ensayo. La migración `20261201000001` no forma parte de este ensayo.

### 10.1 Orden: primero la base, después la web

1. Aplica la migración y comprueba que está lista (10.2).
2. Después, publica la web nueva y haz la comprobación del punto 10.3.

¿Por qué en este orden?
- **La web anterior funciona con la base migrada.** Se probó: ajuste real en un banco, ajuste real en la tarjeta y reintento. En la tarjeta, la web anterior manda el saldo sin `p_tipo_saldo`, así que la base lo lee como deuda. Con la tarjeta en −52,51, tanto «52,51» como «-52,51» dan «El saldo cuadra: no hace falta ningún ajuste.».
- **La web nueva NO funciona con la base sin migrar.** En una tarjeta, la vista previa muestra «No se ha podido guardar. Inténtalo de nuevo.» y PostgREST responde 404 `PGRST202`. En un banco sí funciona.

### 10.2 Señal de «migración lista»

Ejecuta el fichero entero de una vez. Si lo haces con `psql`, usa `-1 -v ON_ERROR_STOP=1`: el fichero no lleva `BEGIN`/`COMMIT` y, sin `-1`, hay un instante entre el `DROP` y el `CREATE` en que las funciones no existen. Esa ventana no se midió en el ensayo.

En el SQL Editor (rol `postgres`):

```sql
-- 1) Firmas nuevas (deben salir exactamente estas dos)
select p.oid::regprocedure from pg_proc p where proname in ('calcular_ajuste','crear_ajuste');
--    calcular_ajuste(uuid,text,date,text)
--    crear_ajuste(uuid,text,text,text,date,text)

-- 2) Permisos: anon = false y authenticated = true en las dos
select p.oid::regprocedure,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
from pg_proc p where proname in ('calcular_ajuste','crear_ajuste');

-- 3) Recarga del caché de esquema de PostgREST (siempre; no hace daño)
notify pgrst, 'reload schema';
```

**El caché de PostgREST.** Esto es lo que pasó en el ensayo:
- Justo después de aplicar la migración, antes de recargar nada, la llamada con `p_tipo_saldo` devolvió 404 `PGRST202` («Could not find the function public.calcular_ajuste(p_cuenta, p_saldo_real, p_tipo_saldo) in the schema cache»).
- En ese mismo instante, la llamada sin `p_tipo_saldo` (la de la web anterior) devolvió 200, ya con la regla nueva.
- Tres segundos después, la llamada con `p_tipo_saldo` ya devolvía 200 sin hacer `NOTIFY`. En local hay un disparador de eventos (`pgrst_ddl_watch`) que recarga el caché solo.

No des por hecho que en producción pasa lo mismo:
- comprueba si ese disparador existe con `select evtname from pg_event_trigger where evtname like 'pgrst%';`;
- haz el `NOTIFY` de todas formas.

**Señal final, por PostgREST.** La web nueva es la llamada de prueba. En `/configuracion/bancos` → «¿No cuadra? Hacer un ajuste», elige una tarjeta, marca «Debo dinero» y escribe lo que debe. Si la vista previa dice «El saldo cuadra: no hace falta ningún ajuste.» (o «Se creará un ajuste de …»), PostgREST ya conoce la firma nueva. Si dice «No se ha podido guardar. Inténtalo de nuevo.», vuelve a lanzar el `NOTIFY` y prueba otra vez.

### 10.3 Comprobación de la web tras desplegar

No guardes nada: basta con mirar la vista previa y cancelar.

- [ ] `/configuracion/bancos` → «¿No cuadra? Hacer un ajuste» → en «Cuenta a corregir», una **tarjeta**:
  - [ ] Aparecen «Debo dinero» (marcado por defecto) y «Tengo saldo a favor».
  - [ ] La pregunta dice «¿Cuánto debes ahora en {tarjeta}?».
  - [ ] Con «Debo dinero» y la deuda actual escrita sin signo: «El saldo cuadra: no hace falta ningún ajuste.» y Guardar deshabilitado.
  - [ ] Con «Tengo saldo a favor» y el mismo importe, la vista previa anticipa el efecto antes de confirmar. Con 52,51 € de deuda, el ensayo mostró:
    - «Se creará un ajuste de +105,02 €»
    - «Ahora: debes 52,51 € · Después: 52,51 € a favor»
    - «Efecto en tu patrimonio: +105,02 €»
    - «La cuenta pasará de deber dinero a tener saldo a favor. Comprueba que es lo que te muestra el banco.»
- [ ] La misma hoja con un **banco**: no hay selector deuda/a favor, la pregunta es «¿Cuánto tienes ahora en {banco}?» y la vista previa dice «Saldo en la app: … · Saldo real: …».

Si se llega a guardar un ajuste en un pasivo, el aviso es «Ajuste guardado. {tarjeta}: antes debes 52,51 €, ahora 52,51 € a favor. Efecto en tu patrimonio: +105,02 €.». Un reintento con el mismo importe da «El saldo cuadra…» y no crea nada. Si se llama dos veces a `crear_ajuste`, la segunda devuelve `id` NULL.

### 10.4 Volver a la web anterior (con la base migrada)

Es viable y es la vuelta atrás recomendada: **revierte solo la web y deja la migración puesta.** Se probó:
- banco: consultar y guardar funcionan;
- tarjeta en deuda: cuadra con «52,51» y con «-52,51».

Riesgos comprobados:
- **La web anterior no sabe declarar «a favor».** Con la base migrada, cualquier importe que se escriba en un pasivo se lee como deuda.
- **El caso de una tarjeta que ya tiene saldo a favor.** Si la web nueva la dejó en +52,51, la web anterior muestra con «52,51» (y también con «-52,51»):
  - «Se creará un ajuste de -105,02 €»
  - «Saldo en la app: 52,51 € · Saldo real: -52,51 €»
  - con Guardar habilitado.

  Si se guarda, la tarjeta vuelve a deuda (−52,51) y el patrimonio baja 105,02 €. Se comprobó con la llamada exacta de la web anterior, en una transacción que se deshizo.
- **Los textos de la web anterior no encajan con la regla nueva.** Pregunta «¿Cuánto tienes ahora en…?» y su ayuda dice «Si estás en descubierto, empieza por «-»». En una deuda el resultado es correcto, pero el texto confunde.

Mientras esté puesta la web anterior, no hagas ajustes en tarjetas o préstamos con saldo a favor.

### 10.5 Rollback de la base (`supabase/rollback/20261201000000_ajuste_pasivos.down.sql`)

Úsalo solo si la migración misma da problemas. Qué hace:
- **Conserva los ajustes ya creados**, también los de la web nueva. En el ensayo, los 6 movimientos y los valores de las cuentas quedaron idénticos.
- Vuelven las funciones originales, con el mismo cuerpo que `20261024000001_movimientos_ux.sql`, y los permisos `anon = false` y `authenticated = true`.

Lo que hay que tener en cuenta:
- **Vuelve el bug de S3-01.** En un pasivo, «52,51» vuelve a leerse como saldo a favor. Con la tarjeta en −52,51, la web anterior vuelve a proponer +105,02 €.
- Con la tarjeta a +52,51, ahora «52,51» cuadra y «-52,51» propone «-105,02 €». **El mismo texto cambia de significado según la versión de la base.**
- **La web nueva no funciona en pasivos con la base revertida:** «No se ha podido guardar. Inténtalo de nuevo.».
- Justo después del rollback, y antes de recargar, la llamada con `p_tipo_saldo` devolvió 404 (`42883`).

Por eso, en un rollback completo:
1. Primero, vuelve a la web anterior.
2. Después, ejecuta el `.down.sql` y lanza `notify pgrst, 'reload schema';`.
3. Comprueba las firmas originales: `calcular_ajuste(uuid,text,date)` y `crear_ajuste(uuid,text,text,text,date)`.
