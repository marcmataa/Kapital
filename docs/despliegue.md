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

## 10. Ajuste de pasivos (S3-01) y trazabilidad de devoluciones: migraciones `20261201000000` y `20261201000001`

Este despliegue lleva **dos migraciones** y una web nueva que necesita las dos:

| Versión | Fichero | Qué cambia | Depende de |
|---|---|---|---|
| `20261201000000` | `20261201000000_ajuste_pasivos.sql` | `DROP` + `CREATE` de `calcular_ajuste` y `crear_ajuste` con el parámetro nuevo `p_tipo_saldo` (`'deuda'` / `'a_favor'`, por defecto `NULL`, que en un pasivo equivale a deuda). Firmas nuevas: `calcular_ajuste(uuid,text,date,text)` y `crear_ajuste(uuid,text,text,text,date,text)`. | `valor_cuenta`, `leer_saldo`, `hoy_usuario`, el tipo `sentido_ajuste` y las tablas `cuentas` y `movimientos` (migraciones anteriores) |
| `20261201000001` | `20261201000001_trazabilidad_devoluciones.sql` | Crea tres funciones de lectura: `entradas_salidas_filtro(text,tipo_movimiento,date,date,uuid,metodo_pago,uuid)`, `conciliacion_gastos_netos(date,date)` y `devoluciones_desplazadas_periodo(date,date)`. | `movimientos_filtrados` y los tipos `tipo_movimiento` y `metodo_pago` (migraciones anteriores) |

En las cinco: `security invoker`, `execute` solo para `authenticated` (`anon = false`).

- Las dos son **independientes**: se probaron en los dos órdenes.
- **Las dos van antes que la web nueva.** Sin la 000000, la hoja de ajuste falla en pasivos. Sin la 000001, Movimientos no calcula el resumen (§10.3).
- Cada fichero va en **su propia transacción**: el `DROP`, el `CREATE` y la fila del historial se confirman juntos, y si algo falla a mitad, el fichero se deshace entero.

Todo lo que sigue se ensayó el 03/12/2026 con `supabase@2.121.0 db push --db-url` contra un stack Supabase local completo y descartable (db, kong, PostgREST y auth), con la web anterior (`46ec576`) y la nueva. Es el mismo código de `db push` que `--linked`. **La paridad con producción está pendiente** (§10.0, al final).

### 10.0 Reglas y señales de parada

**Una sola vía para aplicar las migraciones:**

```sh
npx -y supabase@2.121.0 db push --linked
```

- Versión fija **2.121.0**: la de los scripts del repo y la del ensayo. Con otra versión, repite el ensayo antes.
- Se lanza desde la raíz del repo, con el proyecto ya enlazado (`supabase link`, lo haces tú) y la contraseña de la base escrita por ti en tu terminal. Nunca en este documento.
- `config.toml` no tiene `[db.vault]`, así que el push no toca secretos del Vault.

**Prohibido aplicar estas migraciones a mano** (SQL Editor, `psql`, `psql -1`) y **prohibido mezclar** la vía manual con `db push`. Las dos mezclas se ensayaron:
- **Aplicada a mano sin registrar.** `db push` intenta aplicarla otra vez y falla con `ERROR: function "calcular_ajuste" already exists with same argument types (SQLSTATE 42723)`. Además se para ahí, así que **la 000001 tampoco se aplica**. El `--dry-run` no lo avisa: lista las dos como pendientes.
- **Registrada en el historial sin las funciones** (por ejemplo, un `.down.sql` manual sin reparar el historial). `db push --dry-run` lista solo la 000001: **la 000000 se salta sin avisar** y la base se queda con las funciones antiguas.

**Señales de parada.** Si sale cualquiera de estas, **no sigas, no apliques nada a mano y escala**. La reparación del historial está en §10.4–10.6.
1. La comprobación previa (§10.1) termina con `ERROR: PARAR: …`.
2. El `--dry-run` lista algo distinto de exactamente esos dos ficheros.
3. `db push` termina con un error, cualquiera.
4. Después del push y del `NOTIFY`, `comprobar-rpc.ts` sigue sin `LISTO`, o da `FALLO`.

**Pendiente de ensayar en remoto.** No hay ningún proyecto remoto descartable, así que con `--linked` no se ha probado nada. Cuando exista uno, hay que repetir en él, con la base en el estado de producción (sin las dos migraciones):
- **La atomicidad por fichero a través de la conexión de `--linked`.** Es el experimento `rev-despliegue`: sondeo de `pg_proc` durante el push, con `pg_sleep` entre `DROP` y `CREATE`. Debe dar 0 muestras sin las dos funciones.
- **Si existen `pgrst_ddl_watch` y `pgrst_drop_watch`.** Se mira con `select evtname, evtenabled from pg_event_trigger where evtname like 'pgrst%';`.
- **Los tiempos de la ventana del caché**, con y sin `NOTIFY` (§10.2).
- **La secuencia entera de §10.1–10.2** con los dos scripts: `historial-vs-esquema.sql` debe dar «pendiente» y luego «aplicada», y `comprobar-rpc.ts` debe dar exit 1 antes y exit 0 después.
- **Si el OpenAPI de PostgREST (`/rest/v1/`) responde a la clave anon** y qué lista.

### 10.1 Comprobación previa (antes del push)

1. **El historial frente al esquema.** En el SQL Editor (rol `postgres`), pega y ejecuta `scripts/despliegue/historial-vs-esquema.sql` entero. Solo lee.
   - Esperado en producción hoy, las dos «pendiente»:

     ```
          version     | en_historial | firmas_nuevas_presentes | firmas_antiguas_presentes
     ----------------+--------------+-------------------------+---------------------------
      20261201000000 | f            |                       0 |                         2
      20261201000001 | f            |                       0 |
     ```
   - Si da `ERROR: PARAR: el historial de migraciones no coincide con el esquema. …`, **para** (§10.0). Ejemplo ensayado de una 000000 aplicada a mano: `20261201000000: DISCREPANCIA (historial=f, firmas nuevas=2/2, antiguas=0/2)`.
   - Con `psql` sirve igual: `psql "<conexión>" -X -v ON_ERROR_STOP=1 -f scripts/despliegue/historial-vs-esquema.sql`. Devuelve exit 0 si todo cuadra y exit 3 si hay que parar.
2. **Lo que se va a aplicar:**

   ```sh
   npx -y supabase@2.121.0 db push --linked --dry-run
   ```

   Debe listar exactamente estos dos ficheros y nada más:

   ```
   DRY RUN: migrations will *not* be pushed to the database.
   Would push these migrations:
    • 20261201000000_ajuste_pasivos.sql
    • 20261201000001_trazabilidad_devoluciones.sql
   ```

   El `--dry-run` no compara el historial con el esquema. Por eso el paso 1 es obligatorio.
3. **El comprobador de PostgREST, en vacío.** Esto confirma que apunta al proyecto correcto. Prepara un fichero de entorno con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` de producción (los escribes tú) y lanza:

   ```sh
   node --env-file=<fichero> scripts/despliegue/comprobar-rpc.ts
   ```

   Antes del push tiene que decir `NO LISTO: 5 de 5` (las 5 con `FALTA … 404 PGRST202`) y salir con exit 1.

### 10.2 Aplicación y señal de «migraciones listas»

1. **Aplica:** `npx -y supabase@2.121.0 db push --linked`. Confirma la lista, que deben ser los mismos dos ficheros. Salida del ensayo:

   ```
   Applying migration 20261201000000_ajuste_pasivos.sql...
   Applying migration 20261201000001_trazabilidad_devoluciones.sql...
   {"upToDate":false,"dryRun":false,"migrations":["20261201000000_ajuste_pasivos.sql","20261201000001_trazabilidad_devoluciones.sql"],…,"message":"Finished supabase db push."}
   ```

   Cualquier error es una señal de parada.
2. **El historial frente al esquema, otra vez.** Vuelve a ejecutar `historial-vs-esquema.sql`. Ahora las dos deben salir con `en_historial = t`: la 000000 con `2 | 0` y la 000001 con `3`.
3. **Recarga el caché de PostgREST, siempre:** `notify pgrst, 'reload schema';` en el SQL Editor.
4. **Señal de «listo», por PostgREST:** `node --env-file=<fichero> scripts/despliegue/comprobar-rpc.ts`.
   - El script llama como `anon` a las 5 RPC, con todos los parámetros de la firma nueva por nombre.
   - `401 42501 permission denied` prueba dos cosas: que PostgREST ya tiene esa firma en su caché y que `anon` no puede ejecutarla. La función no llega a ejecutarse.
   - Listo es esto, con exit 0:

     ```
     OK    20261201000000  calcular_ajuste(p_cuenta, p_saldo_real, p_fecha, p_tipo_saldo)  → 401 42501 permission denied for function calcular_ajuste
     OK    20261201000000  crear_ajuste(p_cuenta, p_saldo_real, p_nota, p_concepto, p_fecha, p_tipo_saldo)  → 401 42501 permission denied for function crear_ajuste
     OK    20261201000001  entradas_salidas_filtro(p_q, p_tipo, p_desde, p_hasta, p_categoria, p_metodo, p_cuenta)  → 401 42501 …
     OK    20261201000001  conciliacion_gastos_netos(p_desde, p_hasta)  → 401 42501 …
     OK    20261201000001  devoluciones_desplazadas_periodo(p_desde, p_hasta)  → 401 42501 …
     LISTO: PostgREST sirve las 5 firmas nuevas y anon no puede ejecutarlas.
     ```
   - `FALTA … 404 PGRST202`: el caché no se ha recargado. Repite el `NOTIFY` y vuelve a lanzar el script. Si sigue faltando, **para**.
   - `FALLO`: **para**. Por ejemplo, un `2xx` significaría que `anon` puede ejecutar la función.
   - La comprobación es por PostgREST y no por `pg_proc`. En la ventana del caché (abajo), `pg_proc` ya tiene las firmas nuevas mientras PostgREST todavía responde 404.
   - El OpenAPI de PostgREST no sirve como señal: con la clave anon solo lista lo que anon puede ejecutar. En local, `/rest/v1/` con anon mostró solo `/rpc/registrar_movimiento`, y con el JWT de un usuario mostró las 5.

**La ventana del caché de PostgREST** (ensayo local):
- **Con la recarga automática** (`pgrst_ddl_watch` activo, como en la imagen local):
  - El push imprimió «Finished supabase db push.» y PostgREST siguió dando `404 PGRST202` a las firmas nuevas unos **0,9 s** más (sondeo cada ~25 ms). Mientras, la llamada sin `p_tipo_saldo` ya daba 200 con la regla nueva.
- **Sin recarga automática** (disparadores desactivados solo en el stack de ensayo):
  - La ventana **no se cierra sola**: más de 80 s después del push, las firmas nuevas seguían en `404 PGRST202`.
  - El `NOTIFY` la cerró: 200 a los **209 ms**.
  - Por eso el `NOTIFY` es obligatorio aunque exista el disparador.
- **Esos disparadores no se pueden desactivar como `postgres`:**
  - el dueño es `supabase_admin` (`ERROR: must be owner of event trigger pgrst_ddl_watch`);
  - en producción no se tocan;
  - solo hay que comprobar si existen (§10.0).
- **La web anterior dentro de la ventana** (COMMIT hecho y caché sin recargar) funciona, y ya con la regla nueva:
  - `calcular_ajuste` sin `p_tipo_saldo`: 200.
  - Tarjeta en −52,51 con «52,51»: «El saldo cuadra: no hace falta ningún ajuste.» y Guardar deshabilitado.
  - Con «60»: «Se creará un ajuste de -7,49 €» → «Ajuste guardado. El saldo ya cuadra.», y la tarjeta queda en −60,00.
  - La llamada exacta de la web anterior a `crear_ajuste`, repetida, devuelve 200 con `id` NULL.
- **La web nueva dentro de la ventana** recibe 404 `PGRST202` en las 5 RPC nuevas. Por eso se publica solo después del «listo».

### 10.3 Activación de la web nueva

**Solo después de `LISTO` (exit 0)** en el paso 4 de §10.2. Después, comprueba en la web sin guardar nada: mira la vista previa y cancela.

- [ ] `/configuracion/bancos` → «¿No cuadra? Hacer un ajuste» → en «Cuenta a corregir», una **tarjeta**:
  - [ ] Aparecen «Debo dinero» (marcado por defecto) y «Tengo saldo a favor».
  - [ ] La pregunta dice «¿Cuánto debes ahora en {tarjeta}?».
  - [ ] Con «Debo dinero» y la deuda actual escrita sin signo: «El saldo cuadra: no hace falta ningún ajuste.» y Guardar deshabilitado.
  - [ ] Con «Tengo saldo a favor» y el mismo importe, la pregunta pasa a «¿Cuánto tienes a favor en {tarjeta}?» y la vista previa anticipa el efecto antes de confirmar. Con 52,51 € de deuda, el ensayo mostró:
    - «Se creará un ajuste de +105,02 €»
    - «Ahora: debes 52,51 € · Después: 52,51 € a favor»
    - «Efecto en tu patrimonio: +105,02 €»
    - «La cuenta pasará de deber dinero a tener saldo a favor. Comprueba que es lo que te muestra el banco.»
- [ ] La misma hoja con un **banco**: no hay selector deuda/a favor, la pregunta es «¿Cuánto tienes ahora en {banco}?» y la vista previa dice «Saldo en la app: … · Saldo real: …» (o «El saldo cuadra…»).
- [ ] `/movimientos` sin filtros: el bloque «Resumen de tus movimientos» muestra cifras (Movimientos, Neto, Entradas, Salidas…). **No** debe aparecer «No se ha podido calcular el resumen.».
- [ ] `/movimientos?desde=2026-11-01&hasta=2026-11-30`, o cualquier rango: aparece «Cómo se llega a tus gastos netos del 01/11/2026 al 30/11/2026». Debajo van las filas Gastos, Devoluciones… y «Diferencia (por compra menos por abono)», o la lista de devoluciones desplazadas. **No** debe aparecer «No se ha podido calcular el desglose de los gastos netos.».

Si se llega a guardar un ajuste en un pasivo, el aviso es «Ajuste guardado. {tarjeta}: antes debes 52,51 €, ahora 52,51 € a favor. Efecto en tu patrimonio: +105,02 €.». Un reintento con el mismo importe da «El saldo cuadra…» y no crea nada. Si se llama dos veces a `crear_ajuste`, la segunda devuelve `id` NULL.

**Por qué no se publica antes.** En el ensayo se publicó la web nueva con la 000000 aplicada y la 000001 **sin aplicar**. `comprobar-rpc.ts` daba `NO LISTO: 3 de 5`. Lo que vio el usuario:
- **La hoja de ajuste** funcionaba: deuda 52,51 → «El saldo cuadra…» y a favor → +105,02 €.
- **Inicio** se veía normal.
- **`/movimientos` sin filtros:** la lista cargaba, pero el resumen decía «No se ha podido calcular el resumen.».
- **`/movimientos` con rango:**
  - «Cómo se llega a tus gastos netos del 01/11/2026 al 30/11/2026» seguido de «No se ha podido calcular el desglose de los gastos netos.»;
  - y además «No se ha podido calcular el resumen.».

Con la 000000 sin aplicar o sin recargar, la hoja de ajuste de una tarjeta muestra (ensayo del 03/12, rama C) «No se ha podido guardar. Inténtalo de nuevo.» (PostgREST 404 `PGRST202`).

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
