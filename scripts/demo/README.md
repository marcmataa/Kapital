# Cuenta demo de Kapital («Alex Demo»)

Seed reutilizable que crea una cuenta de demostración con **seis meses de datos ficticios** para auditorías de UX/UI. Todo es inventado: la persona, los importes y los movimientos. Los comercios son marcas conocidas solo para dar realismo.

- Email: `alex.demo@kapital.test`. Es un dominio reservado (`.test`), así que no puede ser de nadie.
- Nombre: Alex Demo. Idioma `es`, zona `Europe/Madrid`, moneda EUR.
- Sin permisos especiales: es un usuario `authenticated` más, aislado por RLS.

## Cómo funciona

| Fichero | Qué hace |
|---|---|
| `util.ts` | Aleatorio reproducible (mulberry32), fechas y dinero en **céntimos enteros** (sin coma flotante) |
| `generador.ts` | Genera el dataset (función pura: misma semilla y misma fecha dan los mismos datos) y lo valida con las mismas reglas que la base |
| `sql.ts` | Convierte el dataset en **un único script transaccional** |
| `seed-demo.ts` | CLI: resumen (dry-run), SQL, aplicar, verificar y eliminar en local |
| `tests/db/demo-seed.test.ts` | Aplica el SQL sobre todas las migraciones (PGlite) y lo comprueba con las funciones de Kapital |

Garantías del script SQL:

1. Como `postgres`, solo localiza al usuario demo por su email y prepara su perfil. Si el usuario no existe, falla sin tocar nada.
2. Después hace `set local role authenticated` con el JWT del demo. Así, **cada borrado y cada inserción pasan por RLS** (`user_id = auth.uid()`): no puede ver ni tocar filas de otro usuario.
3. Regenerar es idempotente: borra solo los datos del demo y los vuelve a crear. Nunca hay duplicados.
4. Antes del `COMMIT` comprueba los resultados con las funciones de Kapital (`valor_cuenta` y `patrimonio`). Si algo no cuadra al céntimo, se deshace todo.
5. No contiene secretos. Los tokens del atajo son hashes de valores aleatorios que se generan dentro de Postgres, así que el token en claro no existe en ningún sitio.
6. Sin `TRUNCATE`, sin borrados globales y sin desactivar políticas ni triggers.

## Comandos

```bash
npm run demo -- resumen                          # dry-run en memoria: recuentos y saldos esperados
npm run demo -- sql --salida supabase/.temp/demo-seed.sql          # SQL de regeneración (COMMIT)
npm run demo -- sql --dry-run --salida supabase/.temp/demo-prueba.sql   # el mismo SQL, acabado en ROLLBACK
npm run demo -- sql-eliminar --salida supabase/.temp/demo-eliminar.sql  # borra solo los datos demo

# Supabase LOCAL (Docker): npx supabase start
npm run demo -- local --dry-run     # ejecuta y comprueba contra la base local, y deshace
npm run demo -- local               # crea el usuario si falta y aplica el seed
npm run demo -- local-verificar     # inicia sesión como el demo (clave anon) y recorre las RPC de cada pantalla
npm run demo -- local-eliminar      # borra los datos y el usuario demo
```

Opciones: `--meses N` (3–24), `--movimientos N` (100–3000, aproximado), `--semilla TEXTO` (letras, dígitos, `.`, `_` y `-`), `--hoy AAAA-MM-DD` (por defecto, hoy en Madrid) y `--email` (solo dominios reservados).

### Credenciales (local)

`local` genera una contraseña aleatoria la primera vez y la guarda en **`.env.demo`**, en la raíz del repo. Ese fichero está ignorado por git (`.env.*`) y la CLI nunca imprime su contenido. Para verla, ábrelo tú en tu editor.

### Ver la demo en la web (local)

1. Ejecuta `npx supabase status` y copia la `API URL` y la `anon key` locales.
2. Crea `.env.local` **en la raíz del repo** (Vite lee los `.env` de la raíz: `envDir` en `apps/web/vite.config.ts`) con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la clave *Publishable*, nunca la *Secret*). Tiene prioridad sobre `.env`; bórralo al terminar para volver a producción.
3. Ejecuta `npm run dev` e inicia sesión con el email y la contraseña de `.env.demo`.

## Producción: solo con confirmación explícita

El seed no se conecta a producción y no usa ninguna clave. Si se decide poblar el proyecto real:

1. En el SQL Editor: `insert into registro_permitidos (email) values ('alex.demo@kapital.test') on conflict do nothing;`
2. En Authentication → Users → Add user, crea el usuario con ese email, una contraseña tuya (guárdala en tu gestor de contraseñas) y *Auto Confirm User*.
3. Ejecuta `npm run demo -- sql --dry-run --salida supabase/.temp/demo-prueba.sql`, pégalo en el SQL Editor y comprueba que termina sin errores (acaba en ROLLBACK).
4. Ejecuta `npm run demo -- sql --salida supabase/.temp/demo-seed.sql` y pégalo en el SQL Editor.
5. Para quitarla: pega `sql-eliminar` y borra el usuario en Authentication → Users.

Ten en cuenta que el cron mensual (`analisis-mensual`) también generará el análisis del demo, porque lo hace con todos los usuarios. Solo envía agregados, que en este caso son ficticios. Su coste es el de una llamada más a OpenAI al mes.

Si un auditor añade bancos o cierra alguno en la demo y después se regenera, puede saltar el límite de 5 bancos abiertos al reabrirlos. El script falla sin cambiar nada. En ese caso, usa `local-eliminar` (o el paso 5) y vuelve a crearla.

## Qué contiene (6 meses, unos 500 movimientos y `--hoy` a final de mes)

Las cifras de esta sección son las de `npm run demo -- resumen --hoy 2026-11-30` (semilla por defecto). El último mes llega solo hasta `--hoy`. Con la fecha por defecto (hoy en Madrid) a principios de mes, ese mes está casi vacío. Por ejemplo, con `--hoy 2026-12-03` salen:

- 434 movimientos;
- 5 objetivos, porque no se crea ningún límite cuyo importe sea 0;
- ningún ajuste (va el día 20);
- categorías de gasto sin movimientos en el mes en curso.

Para reproducir lo que se describe aquí, pasa un `--hoy` de los últimos días del mes.

La demo se parece a un usuario que acaba de salir del onboarding: solo bancos y efectivo, y las 11 categorías por defecto. Lo que antes iba en categorías propias (vivienda, salud, regalos, tecnología, comisiones…) va en «Otros gastos» o en la categoría por defecto más cercana.

| Mes | Personalidad | Qué lo caracteriza |
|---|---|---|
| 1 | Moderado | Nómina y paga extra (si es junio), promoción de ING, comisión de BBVA (devuelta el mes 2), clases de pádel devueltas en grupo |
| 2 | Fiesta | Sábado con 9 movimientos, cena compartida con 4 Bizum, festival, horas extra, Bizum de la abuela; ahorro reducido |
| 3 | Viaje a Londres | Vuelos, hotel (libras en notas) y gastos marcados «· Londres» desde BBVA, comisión por pago en divisa, rescate del ahorro; **balance negativo** |
| 4 | Ahorro | Bonus, venta en Wallapop, dividendo, aportación mensual a Trade Republic de 500 € (150 € los demás meses); el mejor balance |
| 5 | Tecnología | MacBook pagado con dinero rescatado de ING, devolución total (auriculares) y parcial (pedido de Amazon), viaje de trabajo a Valencia |
| 6 | Actual (hasta hoy) | Reembolso del viaje de trabajo con la nómina (uno parcial), taxi pendiente de reembolso (Transporte), Bizum con sobrante como ingreso, presupuestos en distintos estados, ajuste de la cartera |

- **Cuentas (4):** tres bancos (BBVA principal, ING · Cuenta Naranja y Trade Republic) y el efectivo. Todas abiertas y con saldo positivo. Sin tarjeta de crédito, inversiones, cuentas por cobrar ni cuentas cerradas, así que la demo no tiene saldos negativos ni a cero, ni valoraciones.
- **Categorías (11):** exactamente las que crea el onboarding (mismos nombres, claves, colores, iconos y orden). Ninguna archivada. Con `--hoy 2026-11-30`, las 8 de gasto tienen movimientos en el mes en curso.
- **Objetivos (7):**
  - Ahorro mensual de 400 €.
  - Límites de categoría en el mes en curso: consumo bajo (Ropa), ≈50 % (Suscripciones), ≈93 % (Restaurantes), agotado exactamente (Ocio) y superado (Deporte).
  - Un límite antiguo desactivado (Supermercado).
- **Casos de UX:**
  - Nombres de comercio largos (hasta 72 caracteres), notas largas, emojis, «ñ» y comillas tipográficas.
  - Importes de menos de 1 € y de más de 1.000 €.
  - Movimientos sin hora, sin comercio o sin notas.
  - Días sin movimientos.
  - Un ajuste (se muestra aparte).
  - Más de 500 movimientos para la paginación (50 por página): 506 con `--hoy 2026-11-30`.

Casos que la demo **ya no cubre** al limitarse a lo del onboarding: saldo negativo (pasivo), cuenta a 0,00 €, cuenta cerrada y archivada, valoraciones de inversión, cuenta por cobrar, categoría archivada, categoría sin uso, categoría con nombre de 39 caracteres, límite «sin usar (0 %)», descripción muy larga y pagos en divisa con cuenta propia.

## Lo que Kapital todavía no tiene (no se ha implementado solo para la demo)

| Pedido | Situación | Posible mejora |
|---|---|---|
| Cobee / retribución flexible | No cabe: la base limita a 5 bancos abiertos y no hay un tipo de cuenta «beneficios» | Tipo de cuenta `beneficios` o subir el límite |
| Objetivos con meta (fondo de emergencia de 5.000 €, viaje a Londres de 750 €…) | Solo existen el ahorro mensual y los límites por categoría | Tabla de metas con importe objetivo, fecha y aportaciones |
| Presupuestos de meses pasados («superado en el mes 2») | Los límites solo se evalúan en el mes en curso | Histórico de cumplimiento por mes |
| Suscripciones y recurrentes con próxima fecha de cobro | No hay movimientos programados. Los recibos se repiten como gastos normales | Tabla de recurrentes y una vista de «próximos pagos» |
| Movimientos pendientes y confirmados | No existe ese estado | Estado `pendiente` (no cuenta hasta que se confirma) |
| Etiquetas | No existen. Se usan las notas | Etiquetas N:M |
| Multidivisa (GBP o USD) | Solo EUR. El importe en divisa va en las notas | Importe y divisa originales y tipo de cambio |
| Inversiones por posición (compras, ventas y precio) | Una cuenta de inversión por cartera, con valoraciones. Las ventas son traspasos | Posiciones y operaciones |
| Valoraciones, cuentas por cobrar y de inversión desde la web | La base las admite y la web las muestra, pero no hay pantallas para crearlas | Formularios en Configuración |
| Análisis con IA de la demo | No se inventan análisis: el historial de Análisis empieza vacío hasta que pase el cron | Generarlo bajo demanda en local |

Decisiones tomadas por `docs/reglas-financieras.md`:

- **Devoluciones de compras y reembolsos de gastos de trabajo.** El encargo pedía registrarlos como ingresos. Se registran como **devoluciones vinculadas** a su gasto, que nunca son ingresos.
- **Promociones.** No van ligadas a una compra concreta, así que son ingresos (categoría «Otros ingresos»).
- **Gastos de trabajo reembolsables.** Sin categoría propia, van en su categoría por defecto (el AVE y el taxi en Transporte, la comida en Restaurantes) y el reembolso es una devolución vinculada.
