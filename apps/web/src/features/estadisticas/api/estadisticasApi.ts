import { z } from 'zod';
import { api, aErrorApi, type ErrorApi } from '@/app/api';
import { supabase } from '@/shared/lib/supabase';
import type { FilaDia, FilaIngresoCategoria } from '../lib/agregaciones';
import type { MovimientoRango } from '../lib/prevision';
import type { Rango } from '../lib/periodos';

/*
 * Datos de Estadísticas. PostgREST devuelve `numeric` como número JSON: todos los importes se
 * piden con `::text`, también en las funciones que devuelven tabla, y se validan con zod
 * (si llegara un número en lugar de un string, la respuesta se rechaza). Todas las sumas,
 * medias y porcentajes salen de SQL.
 */

const importe = z.string().regex(/^-?\d+(\.\d+)?$/);

const esquemaResumen = z.object({
  ingresos: importe,
  gastos: importe,
  devoluciones: importe,
  gastos_netos: importe,
  balance: importe,
  ahorro_pct: importe.nullable(),
  ajustes: importe,
});
export type ResumenPeriodo = z.infer<typeof esquemaResumen>;

const esquemaResumenMes = esquemaResumen.extend({ mes: z.string().regex(/^\d{4}-\d{2}-01$/) });
export type ResumenMes = z.infer<typeof esquemaResumenMes>;

const esquemaCategoria = z.object({
  categoria_id: z.string(),
  nombre: z.string(),
  color: z.string(),
  gasto: importe,
});
export type GastoCategoria = z.infer<typeof esquemaCategoria>;

export const METODOS = ['tarjeta', 'apple_pay', 'efectivo', 'transferencia', 'bizum', 'domiciliacion'] as const;
const esquemaMetodo = z.object({ metodo: z.enum(METODOS).nullable(), gasto: importe });
export type GastoMetodo = z.infer<typeof esquemaMetodo>;

const esquemaMovimientoDia = z.object({
  id: z.string(),
  tipo: z.enum(['gasto', 'devolucion', 'ingreso']),
  concepto: z.string(),
  importe,
});

const esquemaDia = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gastos: importe,
  devoluciones: importe,
  gasto_neto: importe,
  ingresos: importe,
  movimientos: z.array(esquemaMovimientoDia),
}) satisfies z.ZodType<FilaDia>;

const esquemaIngresoCategoria = z.object({
  categoria_id: z.string(),
  nombre: z.string(),
  color: z.string(),
  ingreso: importe,
}) satisfies z.ZodType<FilaIngresoCategoria>;

const esquemaComparativa = z.object({
  gastos_netos: importe,
  gastos_netos_anterior: importe.nullable(),
  variacion_gastos: importe.nullable(),
  ingresos: importe,
  ingresos_anterior: importe.nullable(),
  variacion_ingresos: importe.nullable(),
  balance: importe,
  balance_anterior: importe.nullable(),
  variacion_balance: importe.nullable(),
  dias: z.number().int().positive(),
  gasto_medio_diario: importe,
  mayor_concepto: z.string().nullable(),
  mayor_importe: importe.nullable(),
});
export type Comparativa = z.infer<typeof esquemaComparativa>;

const esquemaRitmo = z.object({
  devoluciones: importe,
  gasto_medio_diario: importe,
  gasto_medio_diario_anterior: importe.nullable(),
  variacion_medio_diario: importe.nullable(),
  dias_mes: z.number().int().positive(),
  proyeccion_fin_mes: importe.nullable(),
});
/** Ritmo de gasto del tramo (ritmo_gasto): devoluciones, gasto medio diario y proyección a fin de mes. */
export type RitmoGasto = z.infer<typeof esquemaRitmo>;

const COLUMNAS_RITMO =
  'devoluciones::text, gasto_medio_diario::text, gasto_medio_diario_anterior::text, variacion_medio_diario::text, ' +
  'dias_mes, proyeccion_fin_mes::text';

const COLUMNAS_RESUMEN =
  'ingresos::text, gastos::text, devoluciones::text, gastos_netos::text, balance::text, ahorro_pct::text, ajustes::text';

const COLUMNAS_COMPARATIVA =
  'gastos_netos::text, gastos_netos_anterior::text, variacion_gastos::text, ingresos::text, ingresos_anterior::text, ' +
  'variacion_ingresos::text, balance::text, balance_anterior::text, variacion_balance::text, dias, ' +
  'gasto_medio_diario::text, mayor_concepto, mayor_importe::text';

const esquemaMovimientoRango = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tipo: z.enum(['gasto', 'ingreso']),
  concepto: z.string(),
  comercio: z.string().nullable(),
  categoria_id: z.string().nullable(),
  importe,
}) satisfies z.ZodType<MovimientoRango>;

type Resultado<T> = { data: T } | { error: ErrorApi };

/** Ejecuta la consulta y valida la respuesta con zod. Respuesta inesperada → error genérico. */
async function validar<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>, esquema: z.ZodType<T>): Promise<Resultado<T>> {
  try {
    const { data, error } = await consulta;
    if (error !== null && error !== undefined) return { error: aErrorApi(error) };
    const r = esquema.safeParse(data);
    return r.success ? { data: r.data } : { error: { codigo: 'respuesta_invalida' } };
  } catch (e) {
    return { error: aErrorApi(e) };
  }
}

const p = (r: Rango) => ({ p_desde: r.desde, p_hasta: r.hasta });

/** Tramo actual y el mismo tramo del mes anterior (null = no existe, sección 8). */
export interface TramosComparacion {
  actual: Rango;
  anterior: Rango | null;
}

export const estadisticasApi = api.injectEndpoints({
  endpoints: (b) => ({
    /** Balance de un tramo (sección 3). */
    estadisticasResumenPeriodo: b.query<ResumenPeriodo, Rango>({
      queryFn: (r) =>
        validar(supabase.rpc('resumen_periodo', p(r)).select(COLUMNAS_RESUMEN).single(), esquemaResumen),
      providesTags: ['Resumen'],
    }),

    /** Un resumen por mes natural (meses sin movimientos salen a 0). */
    estadisticasResumenMensual: b.query<ResumenMes[], Rango>({
      queryFn: (r) =>
        validar(
          supabase.rpc('resumen_mensual', p(r)).select(`mes, ${COLUMNAS_RESUMEN}`).order('mes'),
          z.array(esquemaResumenMes),
        ),
      providesTags: ['Resumen'],
    }),

    /** Gasto neto por categoría (gastos − devoluciones); puede ser negativo. */
    estadisticasGastoPorCategoria: b.query<GastoCategoria[], Rango>({
      queryFn: (r) =>
        validar(
          supabase.rpc('gasto_por_categoria', p(r)).select('categoria_id, nombre, color, gasto::text'),
          z.array(esquemaCategoria),
        ),
      providesTags: ['Resumen', 'Categorias'],
    }),

    /** Gasto por método de pago: solo gastos; las devoluciones no restan aquí. */
    estadisticasGastoPorMetodo: b.query<GastoMetodo[], Rango>({
      queryFn: (r) =>
        validar(supabase.rpc('gasto_por_metodo', p(r)).select('metodo, gasto::text'), z.array(esquemaMetodo)),
      providesTags: ['Resumen'],
    }),

    /** Por día: gastos, devoluciones, gasto neto, ingresos y la lista de esos movimientos (SQL). */
    estadisticasMovimientosPorDia: b.query<FilaDia[], Rango>({
      queryFn: (r) =>
        validar(
          supabase
            .rpc('movimientos_por_dia', p(r))
            .select('fecha, gastos::text, devoluciones::text, gasto_neto::text, ingresos::text, movimientos'),
          z.array(esquemaDia),
        ),
      providesTags: ['Resumen', 'Movimientos'],
    }),

    /** Ingresos por categoría de ingreso, agregados en SQL. */
    estadisticasIngresosPorCategoria: b.query<FilaIngresoCategoria[], Rango>({
      queryFn: (r) =>
        validar(
          supabase.rpc('ingresos_por_categoria', p(r)).select('categoria_id, nombre, color, ingreso::text'),
          z.array(esquemaIngresoCategoria),
        ),
      providesTags: ['Resumen', 'Movimientos', 'Categorias'],
    }),

    /** Tramo contra el mismo tramo del mes anterior: totales, variaciones, gasto medio y mayor gasto. */
    estadisticasComparativa: b.query<Comparativa, TramosComparacion>({
      queryFn: ({ actual, anterior }) =>
        validar(
          supabase
            .rpc('comparativa_estadisticas', {
              ...p(actual),
              ...(anterior !== null && { p_desde_ant: anterior.desde, p_hasta_ant: anterior.hasta }),
            })
            .select(COLUMNAS_COMPARATIVA)
            .single(),
          esquemaComparativa,
        ),
      providesTags: ['Resumen', 'Movimientos'],
    }),

    /**
     * Ritmo de gasto del tramo contra el mismo tramo del mes anterior: devoluciones, gasto medio
     * diario de los dos y proyección lineal del gasto neto a fin de mes (solo en el mes en curso).
     */
    estadisticasRitmo: b.query<RitmoGasto, TramosComparacion>({
      queryFn: ({ actual, anterior }) =>
        validar(
          supabase
            .rpc('ritmo_gasto', {
              ...p(actual),
              ...(anterior !== null && { p_desde_ant: anterior.desde, p_hasta_ant: anterior.hasta }),
            })
            .select(COLUMNAS_RITMO)
            .single(),
          esquemaRitmo,
        ),
      providesTags: ['Resumen', 'Movimientos'],
    }),

    /**
     * Gastos e ingresos de un rango (sin traspasos ni ajustes): gastos fijos de la previsión y
     * nómina pendiente. RLS: solo los del usuario.
     */
    estadisticasMovimientosRango: b.query<MovimientoRango[], Rango>({
      queryFn: (r) =>
        validar(
          supabase
            .from('movimientos')
            .select('fecha, tipo, concepto, comercio, categoria_id, importe::text')
            .in('tipo', ['gasto', 'ingreso'])
            .gte('fecha', r.desde)
            .lte('fecha', r.hasta)
            .order('fecha'),
          z.array(esquemaMovimientoRango),
        ),
      providesTags: ['Movimientos', 'Categorias'],
    }),

    /**
     * Categoría de cada gasto y devolución imputados al mes: punto de color del detalle del día. Una
     * devolución vinculada lleva la de su compra (sección 2), como en `v_movimientos_imputados`.
     * Una sola consulta por mes: los gastos del mes y las devoluciones desde su inicio (las de
     * compras del mes pueden llegar después). RLS: solo los del usuario.
     */
    estadisticasCategoriaPorMovimiento: b.query<Record<string, string | null>, Rango>({
      queryFn: async (r) => {
        const res = await validar(
          supabase
            .from('movimientos')
            .select('id, tipo, categoria_id, devolucion_de')
            .in('tipo', ['gasto', 'devolucion'])
            .gte('fecha', r.desde)
            .or(`tipo.eq.devolucion,fecha.lte.${r.hasta}`),
          z.array(
            z.object({
              id: z.string(),
              tipo: z.enum(['gasto', 'devolucion']),
              categoria_id: z.string().nullable(),
              devolucion_de: z.string().nullable(),
            }),
          ),
        );
        if ('error' in res) return res;
        const propia = new Map(res.data.map((f) => [f.id, f.categoria_id]));
        return {
          data: Object.fromEntries(
            res.data.map((f) => [
              f.id,
              f.tipo === 'devolucion' && f.devolucion_de !== null ? (propia.get(f.devolucion_de) ?? f.categoria_id) : f.categoria_id,
            ]),
          ),
        };
      },
      providesTags: ['Movimientos', 'Categorias'],
    }),
  }),
});

export const {
  useEstadisticasResumenPeriodoQuery,
  useEstadisticasResumenMensualQuery,
  useEstadisticasGastoPorCategoriaQuery,
  useEstadisticasGastoPorMetodoQuery,
  useEstadisticasMovimientosPorDiaQuery,
  useEstadisticasIngresosPorCategoriaQuery,
  useEstadisticasComparativaQuery,
  useEstadisticasRitmoQuery,
  useEstadisticasMovimientosRangoQuery,
  useEstadisticasCategoriaPorMovimientoQuery,
} = estadisticasApi;
