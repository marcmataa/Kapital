// Edge Function analisis-mensual (Deno). Pegamento fino: crea los clientes de
// Supabase y delega toda la lógica en _shared/analisis/handler.ts.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { generarAnalisis } from '../_shared/analisis/generar.ts';
import { generarEnIdiomas } from '../_shared/analisis/idiomas.ts';
import {
  crearHandler,
  MAX_INTENTOS,
  type ClienteUsuario,
  type FilaAnalisis,
  type RepositorioServicio,
} from '../_shared/analisis/handler.ts';
import { parsearOrigenes } from '../_shared/analisis/http.ts';
import { esMesValido } from '../_shared/analisis/mes.ts';
import { LIMITES_CONTENIDO } from '../_shared/analisis/esquemas.ts';
import { causasCambios, rangoMeses } from '../_shared/analisis/movimientos.ts';

const env = (nombre: string): string | undefined => Deno.env.get(nombre) || undefined;

function requerida(nombre: string): string {
  const valor = env(nombre);
  if (!valor) throw new Error(`falta_variable_${nombre}`);
  return valor;
}

const SUPABASE_URL = requerida('SUPABASE_URL');
const SERVICE_ROLE_KEY = requerida('SUPABASE_SERVICE_ROLE_KEY');
const ANON_KEY = requerida('SUPABASE_ANON_KEY');
const OPENAI_API_KEY = requerida('OPENAI_API_KEY');

const opcionesAuth = { auth: { persistSession: false, autoRefreshToken: false } } as const;

const COLUMNAS_FILA = 'id, user_id, mes, estado, intentos, updated_at';

const filaSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  mes: z.string(),
  estado: z.enum(['pendiente', 'generando', 'listo', 'error']),
  intentos: z.number().int(),
  updated_at: z.string(),
});

function comprobar<T>(r: { data: T; error: unknown }, codigo: string): T {
  if (r.error) throw new Error(codigo);
  return r.data;
}

const comparativaSchema = z.object({
  comparativa_categorias: z.array(z.object({ nombre: z.string(), diferencia: z.string() })).default([]),
});

/** Causas de «Qué cambió» (en código): todos los gastos de esas categorías en los dos meses. */
async function causas(db: SupabaseClient, userId: string, mes: string, datos: unknown) {
  const comparativa = comparativaSchema.parse(datos).comparativa_categorias.slice(0, LIMITES_CONTENIDO.cambios);
  if (comparativa.length === 0) return [];
  const categorias = z.array(z.object({ id: z.string(), nombre: z.string() })).parse(
    comprobar(
      await db
        .from('categorias')
        .select('id, nombre')
        .eq('user_id', userId)
        .eq('tipo', 'gasto')
        .in('nombre', comparativa.map((c) => c.nombre)),
      'categorias',
    ),
  );
  if (categorias.length === 0) return [];
  const { desde, hasta } = rangoMeses(mes);
  const filas = z
    .array(
      z.object({
        categoria_id: z.string().nullable(),
        concepto: z.string(),
        comercio: z.string().nullable(),
        importe: z.string(),
        fecha: z.string(),
      }),
    )
    .parse(
      comprobar(
        await db
          .from('movimientos')
          .select('categoria_id, concepto, comercio, importe:importe::text, fecha')
          .eq('user_id', userId)
          .eq('tipo', 'gasto')
          .in('categoria_id', categorias.map((c) => c.id))
          .gte('fecha', desde)
          .lt('fecha', hasta)
          .limit(2000),
        'movimientos',
      ),
    );
  const conDiferencia = categorias.flatMap((c) => {
    const d = comparativa.find((x) => x.nombre === c.nombre);
    return d ? [{ id: c.id, nombre: c.nombre, diferencia: d.diferencia }] : [];
  });
  return causasCambios(filas, conDiferencia, mes);
}

/** Gasto neto por categoría del mes en curso (el del plan), con la misma función SQL. */
async function gastoEnCurso(db: SupabaseClient, userId: string, mes: string) {
  const datos: unknown = comprobar(
    await db.rpc('datos_analisis_usuario', { p_user: userId, p_mes: rangoMeses(mes).hasta }),
    'datos_en_curso',
  );
  return z
    .object({ categorias: z.array(z.object({ nombre: z.string(), gasto: z.string() })).default([]) })
    .parse(datos).categorias;
}

function repositorioServicio(db: SupabaseClient): RepositorioServicio {
  const tabla = () => db.from('analisis_mensuales');
  return {
    async usuariosConOnboarding() {
      const filas = comprobar(
        await db.from('perfiles').select('user_id').eq('onboarding_completado', true),
        'perfiles',
      );
      return z.array(z.object({ user_id: z.string() })).parse(filas).map((f) => f.user_id);
    },
    async onboardingCompletado(userId) {
      const fila = comprobar(
        await db
          .from('perfiles')
          .select('onboarding_completado')
          .eq('user_id', userId)
          .maybeSingle(),
        'perfiles',
      );
      return z.object({ onboarding_completado: z.boolean() }).nullable().parse(fila)
        ?.onboarding_completado === true;
    },
    async mesInicial(userId) {
      const fila = comprobar(
        await db
          .from('cuentas')
          .select('fecha_inicial')
          .eq('user_id', userId)
          .order('fecha_inicial', { ascending: true })
          .limit(1)
          .maybeSingle(),
        'cuentas',
      );
      const fecha = z
        .object({ fecha_inicial: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
        .nullable()
        .parse(fila)?.fecha_inicial;
      if (!fecha) return null;
      const mes = `${fecha.slice(0, 8)}01`;
      return esMesValido(mes) ? mes : null;
    },
    async crearPendientes(userIds, mes) {
      comprobar(
        await tabla().upsert(
          userIds.map((user_id) => ({ user_id, mes, estado: 'pendiente' })),
          { onConflict: 'user_id,mes', ignoreDuplicates: true },
        ),
        'crear_pendientes',
      );
    },
    async filasProcesables(limite, generandoAntesDe) {
      const filas = comprobar(
        await tabla()
          .select(COLUMNAS_FILA)
          .or(
            [
              'estado.eq.pendiente',
              `and(estado.eq.error,intentos.lt.${MAX_INTENTOS})`,
              `and(estado.eq.generando,intentos.lt.${MAX_INTENTOS},updated_at.lt."${generandoAntesDe}")`,
            ].join(','),
          )
          .order('created_at', { ascending: true })
          .limit(limite),
        'filas_procesables',
      );
      return z.array(filaSchema).parse(filas);
    },
    async obtenerFila(userId, mes) {
      const fila = comprobar(
        await tabla().select(COLUMNAS_FILA).eq('user_id', userId).eq('mes', mes).maybeSingle(),
        'obtener_fila',
      );
      return filaSchema.nullable().parse(fila);
    },
    async reclamar(fila: FilaAnalisis) {
      if (fila.estado === 'listo' || fila.intentos >= MAX_INTENTOS) return false;
      // Actualización condicionada al estado observado: si otra ejecución la tomó, no casa.
      // intentos < MAX_INTENTOS también en la base: una fila atascada no se reclama sin límite.
      const filas = comprobar(
        await tabla()
          .update({
            estado: 'generando',
            intentos: fila.intentos + 1,
            error_codigo: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', fila.id)
          .eq('estado', fila.estado)
          .eq('intentos', fila.intentos)
          .lt('intentos', MAX_INTENTOS)
          .eq('updated_at', fila.updated_at)
          .select('id'),
        'reclamar',
      );
      return Array.isArray(filas) && filas.length === 1;
    },
    async datosAnalisis(userId, mes) {
      const datos: unknown = comprobar(
        await db.rpc('datos_analisis_usuario', { p_user: userId, p_mes: mes }),
        'datos_analisis_usuario',
      );
      if (typeof datos !== 'object' || datos === null) return datos;
      // Extras calculados aquí: si fallan, el análisis sigue sin ellos.
      const extra: Record<string, unknown> = {};
      try {
        extra['causas_cambios'] = await causas(db, userId, mes, datos);
      } catch {
        // sin causas: la web muestra «De X € a Y €».
      }
      try {
        extra['gasto_en_curso'] = await gastoEnCurso(db, userId, mes);
      } catch {
        // sin gasto en curso: los límites solo se ajustan al rango del mes analizado.
      }
      return { ...datos, ...extra };
    },
    async guardarListo(id, campos) {
      comprobar(
        await tabla()
          .update({
            ...campos,
            estado: 'listo',
            error_codigo: null,
            generado_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id),
        'guardar_listo',
      );
    },
    async guardarError(id, codigo) {
      comprobar(
        await tabla()
          .update({ estado: 'error', error_codigo: codigo, updated_at: new Date().toISOString() })
          .eq('id', id),
        'guardar_error',
      );
    },
  };
}

function clienteUsuario(jwt: string): ClienteUsuario {
  const db = createClient(SUPABASE_URL, ANON_KEY, {
    ...opcionesAuth,
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  return {
    async usuarioId() {
      const { data, error } = await db.auth.getUser(jwt);
      if (error) return null;
      return data.user?.id ?? null;
    },
    async solicitarRegeneracion(mes) {
      const { error } = await db.rpc('solicitar_regeneracion', { p_mes: mes });
      if (!error) return 'ok';
      if (error.message === 'limite_regeneracion') return 'limite_regeneracion';
      throw new Error('solicitar_regeneracion');
    },
    async reintentarAnalisis(mes) {
      const { error } = await db.rpc('reintentar_analisis', { p_mes: mes });
      if (!error) return 'ok';
      if (error.message === 'limite_reintentos') return 'limite_reintentos';
      if (error.message === 'en_curso') return 'en_curso';
      throw new Error('reintentar_analisis');
    },
  };
}

const servicio = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, opcionesAuth);

const handler = crearHandler({
  servicio: repositorioServicio(servicio),
  clienteUsuario,
  // En es, en y ca a la vez: la web enseña el del idioma elegido sin regenerar al cambiarlo.
  generar: (datos) => generarEnIdiomas(datos, (d) => generarAnalisis(d, { fetch, apiKey: OPENAI_API_KEY })),
  cronSecret: env('CRON_SECRET'),
  origenesPermitidos: parsearOrigenes(env('APP_ORIGIN')),
  ahora: () => new Date(),
  log: (evento) => console.log(JSON.stringify(evento)),
});

Deno.serve(handler);
