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

### 10.4 Antes de cualquier vuelta atrás: identifica el estado

Todo lo de §10.4–10.7 se ensayó el 03/12/2026 en un stack Supabase local completo y descartable (db, kong, rest y auth), con `npx -y supabase@2.121.0`, un usuario descartable (banco 1.000,00 €, tarjeta con 52,51 € de deuda y efectivo), la web anterior (46ec576) y la web nueva. **Nada de esto se ha ensayado contra producción ni con `--linked`**: en remoto, cada comando lleva `--linked` donde aquí se usó `--db-url` local.

Regla de todo el procedimiento: **los datos registrados no se tocan.** Ningún paso borra ni modifica movimientos ni ajustes. Si un paso exige hacerlo, es una señal de parada.

En el SQL Editor (rol `postgres`), antes de empezar y después de cada paso:

```sql
-- F) Firmas. Migrado: calcular_ajuste(uuid,text,date,text), crear_ajuste(uuid,text,text,text,date,text)
--    y las tres de 000001. Sin migrar o revertido: calcular_ajuste(uuid,text,date),
--    crear_ajuste(uuid,text,text,text,date) y ninguna de las tres.
select p.oid::regprocedure,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
from pg_proc p
where proname in ('calcular_ajuste','crear_ajuste','devoluciones_desplazadas_periodo',
                  'conciliacion_gastos_netos','entradas_salidas_filtro')
order by 1::text;

-- H) Historial de migraciones (las filas que mira db push)
select version from supabase_migrations.schema_migrations
where version in ('20261201000000','20261201000001') order by version;

-- C) Condición de bloqueo: pasivos con saldo a favor a hoy, en la zona horaria de cada usuario.
--    Solo devuelve recuentos: ningún dato personal.
select count(*) as pasivos_a_favor, count(distinct c.user_id) as usuarios
from cuentas c
left join perfiles p on p.user_id = c.user_id
where c.tipo = 'pasivo'
  and valor_cuenta(c.id, fecha_local(now(), coalesce(p.zona_horaria, 'Europe/Madrid'))) > 0;

-- D) Huella de los datos: apúntala antes y compárala después de cada paso. Debe ser idéntica.
select count(*) as movimientos,
       count(*) filter (where tipo = 'ajuste') as ajustes,
       sum(importe) as suma_importes
from movimientos;
```

| Estado | Firmas (F) | Historial (H) | Web activa | Condición (C) | Vuelta atrás |
|---|---|---|---|---|---|
| 1. Migraciones sin aplicar | antiguas | 0 filas | anterior | — | Nada que deshacer |
| 2. Aplicadas, web anterior | nuevas | 2 filas | anterior | 0 | Ya es la vuelta atrás de §10.5 |
| 3. Aplicadas, web nueva, sin saldos a favor | nuevas | 2 filas | nueva | 0 | §10.5: volver a la web anterior |
| 4. Aplicadas, web nueva, algún saldo a favor | nuevas | 2 filas | nueva | > 0 | **Parada.** §10.5, caso C > 0 |
| 5. Esquema revertido, historial sin reparar | antiguas | 2 filas | anterior | cualquiera | §10.7 |
| 6. Historial reparado, esquema sin revertir | nuevas | 0 filas | cualquiera | cualquiera | §10.7. **No hagas `db push`** |

**Señal de parada:** cualquier combinación que no esté en la tabla. Por ejemplo, solo una de las dos versiones en el historial, o las firmas de 000000 sin las tres funciones de 000001. No se ensayó: compara cada migración por separado con F y H antes de hacer nada.

Para la comprobación previa del despliegue, la vía normal y la señal de «listo», ver §10.0–10.3.

### 10.5 Volver a la web anterior (con la base migrada)

Es la vuelta atrás preferida, **pero solo si la condición C da 0.** Revierte solo la web y deja las migraciones puestas.

**Paso 1.** Ejecuta C y apunta D.
- Si C da 0, sigue.
- Si C da más de 0, **para**: ve al caso C > 0, más abajo.

**Paso 2.** Publica la web anterior.

**Paso 3.** Ejecuta C otra vez justo después de publicar. Tiene que seguir en 0, y D tiene que ser igual.

**Comprobación en la web anterior** (sin guardar nada en las tarjetas):
- `/configuracion/bancos` → «¿No cuadra? Hacer un ajuste» → una tarjeta → escribe su deuda sin signo.
- Tiene que salir «El saldo cuadra: no hace falta ningún ajuste.» con Guardar deshabilitado.

**Ensayado con C = 0 (estado 3 → 2): APROBADO.** Base migrada; antes, la web nueva había guardado un ajuste de banco de +10,00 € («Ajuste guardado. El saldo ya cuadra.»). Con la web anterior:

| Acción | Resultado |
|---|---|
| Tarjeta en −52,51, «52,51» | «El saldo cuadra: no hace falta ningún ajuste.», Guardar deshabilitado |
| Tarjeta en −52,51, «-52,51» | «El saldo cuadra: no hace falta ningún ajuste.», Guardar deshabilitado |
| Banco, 1.020,00 | «Se creará un ajuste de +10,00 €» · «Saldo en la app: 1.010,00 € · Saldo real: 1.020,00 €» |
| Guardar el banco | «Ajuste guardado. El saldo ya cuadra.» |
| Reintento del banco con 1.020,00 | «El saldo cuadra: no hace falta ningún ajuste.», Guardar deshabilitado |

Datos del usuario de prueba:
- Antes: banco 1.010,00, tarjeta −52,51, patrimonio 957,49, 1 ajuste.
- Después: banco 1.020,00, tarjeta −52,51, patrimonio 967,49, 2 ajustes.
- C = 0 antes y después.

**Caso C > 0 (estado 4): no vuelvas a la web anterior.**

La web anterior no sabe declarar «a favor». Con la base migrada, cualquier importe que se escriba en un pasivo se lee como deuda.

En el ensayo, la web nueva guardó «Tengo saldo a favor» 52,51 en la tarjeta:
- aviso: «Ajuste guardado. Tarjeta B: antes debes 52,51 €, ahora 52,51 € a favor. Efecto en tu patrimonio: +105,02 €.»;
- la tarjeta pasó a +52,51 y el patrimonio, de 967,49 a 1.072,51;
- C pasó de `0|0` a `1|1`.

Después, la web anterior mostró con «52,51», y también con «-52,51»:
- «Se creará un ajuste de -105,02 €»
- «Saldo en la app: 52,51 € · Saldo real: -52,51 €»
- **Guardar habilitado.**

No se pulsó Guardar: los datos quedaron idénticos. Guardar devolvería la tarjeta a deuda y bajaría el patrimonio 105,02 €; está comprobado en el ensayo anterior (c-paso5) con la llamada exacta, en una transacción que se deshizo.

Vías de recuperación que conservan los ajustes:

| Vía | Qué es | Ensayado | Resultado |
|---|---|---|---|
| (a) Arreglar hacia delante (**recomendada**) | Mantén la web nueva y corrige el fallo con una versión nueva de la web, sin volver atrás. | Sí, la web nueva con la tarjeta a +52,51 | Al abrir la hoja, el selector sale en «Debo dinero». Con «Tengo saldo a favor» + 52,51: «El saldo cuadra», Guardar deshabilitado. Con «Debo dinero» + 52,51: «Se creará un ajuste de -105,02 €» · «Ahora: 52,51 € a favor · Después: debes 52,51 €» · «Efecto en tu patrimonio: -105,02 €». Es explícito. Inicio muestra el patrimonio de 1.072,51. |
| (b) Volver a la web anterior solo con C = 0 | Lo de arriba: se decide con C, no a ojo. | Sí (C = 0) | APROBADO |
| (c) Esperar a que C dé 0 por el uso normal | Los movimientos normales (gastos con la tarjeta) devuelven el pasivo a deuda sin tocar ningún ajuste. Cuando C da 0, se aplica (b). | Sí: un gasto nuevo de 60,00 € con la tarjeta | Tarjeta +52,51 → −7,49, C `1\|1` → `0\|0`, los 3 ajustes intactos. La web anterior, con «7,49» y con «-7,49»: «El saldo cuadra», Guardar deshabilitado. |
| Volver a la web anterior con C > 0 y «no hacer ajustes en esas tarjetas» | Depende solo de la disciplina: Guardar sigue habilitado. | Reproducido el riesgo | **No aceptada** |

No ensayado:
- Que un pasivo pase a saldo a favor por otras vías mientras la web anterior está activa (pagar la tarjeta de más, una devolución o un traspaso). Por eso C se vuelve a ejecutar justo después de publicar (paso 3).
- La ventana del caché de PostgREST durante el cambio de web (ver §10.0–10.3).

### 10.6 Revertir el esquema y reparar el historial (dos pasos distintos)

Úsalo solo si las migraciones mismas dan problemas y arreglar hacia delante no es posible. **Revertir el esquema** (los `.down.sql`) y **reparar el historial** (`migration repair`) son dos operaciones distintas. Cada una deja un estado intermedio con sus propias señales (§10.7).

Antes de revertir, ten en cuenta:
- **Vuelve el bug de S3-01.** Con el esquema revertido, en un pasivo el signo del texto vuelve a decidir: «52,51» se lee como saldo a favor. En el ensayo, con la tarjeta en −7,49, la llamada de la web anterior con «7.49» pasó de `diferencia 0` a `diferencia 14.98, sentido suma`.
- **La web nueva no funciona en pasivos con el esquema revertido.** La llamada con `p_tipo_saldo` devolvió 404 `PGRST202` («Could not find the function public.calcular_ajuste(p_cuenta, p_saldo_real, p_tipo_saldo) in the schema cache»). Por eso la web anterior va primero.
- Con un pasivo a favor y el esquema revertido, «52,51» cuadra y «-52,51» propone «-105,02 €». **El mismo texto cambia de significado según la versión de la base.** Esto se observó en el ensayo anterior (c-paso6), no en este.

**Paso 0.** Publica la web anterior (§10.5). Ejecuta F, H, C y D y apúntalos.

**Paso 1. Revertir el esquema, en orden inverso y cada fichero en una transacción:**

```bash
psql "<cadena de conexión>" -1 -v ON_ERROR_STOP=1 -f supabase/rollback/20261201000001_trazabilidad_devoluciones.down.sql
psql "<cadena de conexión>" -1 -v ON_ERROR_STOP=1 -f supabase/rollback/20261201000000_ajuste_pasivos.down.sql
```

```sql
notify pgrst, 'reload schema';
```

La cadena de conexión la escribes tú; no pasa por ninguna conversación. Ensayado (con `docker exec … psql -1 -v ON_ERROR_STOP=1`):
- 000001: tres `DROP FUNCTION`, exit 0.
- 000000: `DROP`, `DROP`, `CREATE`, `CREATE`, `REVOKE`, `GRANT`, exit 0.

**Comprobación:**
- F solo da `calcular_ajuste(uuid,text,date)` y `crear_ajuste(uuid,text,text,text,date)`, con anon = false y authenticated = true.
- H **sigue dando las 2 filas**: ahora estás en el estado 5.
- D es idéntica. En el ensayo: 4 movimientos, 3 ajustes, Σ 185,02 antes y después; tarjeta −7,49 y patrimonio 1.012,51 sin cambios.

**Señal de parada:** si un `.down.sql` falla, su transacción se deshace entera. No sigas con el siguiente. Vuelve a ejecutar F y H y decide con la tabla de §10.4.

**Paso 2. Reparar el historial** (solo después del paso 1 y con F ya en las firmas antiguas):

```bash
npx -y supabase@2.121.0 migration repair --status reverted 20261201000001 20261201000000 --linked
```

Ensayado con `--db-url` local. En la 2.121.0, `migration repair --help` admite `--db-url`, `--linked` y `--local`. Salida:

```
Repaired migration history: [20261201000001 20261201000000] => reverted
{"versions":["20261201000001","20261201000000"],"status":"reverted","repairAll":false,"message":"Migration history repaired"}
```

**Comprobación:**
- H da 0 filas.
- F y D, sin cambios.
- El estado equivale al 1, «migraciones sin aplicar», con los datos conservados.

**Volver a aplicar más adelante.** Es la vía normal de §10.0–10.3. En el ensayo, tras reparar:

```
$ db push --dry-run
Would push these migrations:
 • 20261201000000_ajuste_pasivos.sql
 • 20261201000001_trazabilidad_devoluciones.sql
$ db push
Applying migration 20261201000000_ajuste_pasivos.sql...
Applying migration 20261201000001_trazabilidad_devoluciones.sql...
{"upToDate":false,...,"message":"Finished supabase db push."}
```

Después, con el NOTIFY:
- F volvió a las firmas nuevas, con anon = false y authenticated = true.
- H volvió a 2 filas, en orden 000000 y 000001.
- D quedó idéntica.
- La llamada con `p_tipo_saldo` volvió a dar 200.

### 10.7 Estados intermedios: señales y recuperación

**Estado 5: esquema revertido con el historial sin reparar.**
- Señales: F en las firmas antiguas y H con 2 filas.
- `db push` no hace nada. En el ensayo: `{"upToDate":true,...,"message":"Local database is up to date."}`. En remoto, el mensaje equivalente es «Remote database is up to date.», según la revisión r6, que no se ensayó aquí con `--linked`.
- **«Up to date» con F en las firmas antiguas es una señal de parada:** la base no tiene las migraciones aunque el historial diga que sí.
- Recuperación ensayada: el paso 2 de §10.6 (`migration repair --status reverted …`) y, si se quiere volver a aplicar, `db push`. Los datos quedaron idénticos.

**Estado 6: historial reparado con el esquema sin revertir.** Por ejemplo, alguien ejecutó `migration repair --status reverted` sin haber ejecutado los `.down.sql`.
- Señales: F en las firmas nuevas y H con 0 filas. `db push --dry-run` lista las dos migraciones.
- **Señal de parada: no hagas `db push`.**
- En el ensayo, `db push` falló con `DbPushApplyError: ERROR: function "calcular_ajuste" already exists with same argument types (SQLSTATE 42723)`, al aplicar 000000.
- No se aplicó nada: tampoco 000001. F, H (0 filas) y D quedaron sin cambios, y la llamada con `p_tipo_saldo` siguió dando 200.
- Si ves `42723` en un `db push`, para. Significa que el historial no coincide con el esquema.
- Recuperación ensayada: devolver el historial a la realidad, sin tocar el esquema ni los datos. **Repara solo las versiones cuyas funciones estén de verdad en la base.**
  1. Ejecuta `scripts/despliegue/historial-vs-esquema.sql`. Cada versión que salga como `DISCREPANCIA (historial=f, firmas nuevas=N/N, …)`, es decir, con **todas** sus firmas nuevas presentes, es una versión aplicada sin registrar.
  2. Pasa a `--status applied` **solo esas versiones**. Ejemplo ensayado, con las dos aplicadas:

     ```bash
     npx -y supabase@2.121.0 migration repair --status applied 20261201000000 20261201000001 --linked
     ```

     Si solo la 000000 tiene sus firmas, repara **solo** `20261201000000`. Marcar también la 000001 haría que `db push` se la saltase sin avisar, porque su historial diría «aplicada» sin las tres funciones (caso ensayado de historial sin esquema, §10.0).
  3. Vuelve a ejecutar `historial-vs-esquema.sql`: no debe dar `PARAR`.
  4. Después, `db push --dry-run` lista solo lo que falte de verdad.

  En el ensayo: `Repaired migration history: [20261201000000 20261201000001] => applied`. Después, `db push` → `{"upToDate":true,...}`, H con 2 filas y D idéntica.

**Mezcla de métodos.** Si una migración se aplicó a mano en el SQL Editor sin `db push`, el historial no la registra y se llega al estado 6 (o a una mezcla: una versión aplicada a mano y la otra pendiente). La recuperación es la misma, por versión y guiada por `historial-vs-esquema.sql` (revisión r7). *(Matiz añadido por el auditor principal el 03/12/2026; el caso de reparar una sola versión no se ensayó.)*

**Pendiente en remoto (no ensayado):**
- `migration repair` y `db push` con `--linked` contra el proyecto real, a través de su pooler.
- Los `.down.sql` contra producción: con `psql -1`, o en el SQL Editor, donde no se ha comprobado que el fichero se ejecute en una sola transacción.
- El mensaje exacto de «up to date» en remoto.
- La consulta C sobre los datos reales. Se probó con 0 y con 1 pasivo a favor, en una base con un solo usuario.
