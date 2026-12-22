import { z } from 'zod';
import { api, aErrorApi, ejecutar } from '@/app/api';
import { aNumeric } from '@/shared/api/catalogos';
import { finDeMes } from '@/shared/lib/fechas';
import { supabase } from '@/shared/lib/supabase';
import { codigoErrorFuncion } from '../lib/errores';
import {
  esquemaContenido,
  esquemaDatos,
  esquemaFila,
  type ContenidoAnalisis,
  type DatosAnalisis,
  type FilaAnalisis,
} from '../schemas/esquemas';

/** Columnas de la lista: nunca `datos` ni `contenido` (pesan y no hacen falta). */
export const COLUMNAS_LISTA = 'id, mes, estado, mes_incompleto, regeneraciones, intentos, generado_at, updated_at';

export interface AnalisisDetalle extends FilaAnalisis {
  /** Datos y contenido validados; null si faltan o no cumplen el contrato. */
  datos: DatosAnalisis | null;
  contenido: ContenidoAnalisis | null;
  /** true si la fila está «listo» pero sus datos o su contenido no son válidos. */
  invalido: boolean;
}

/** Un gasto de una categoría de «Qué cambió» (importe bruto, antes de devoluciones). */
export interface GastoCategoriaMes {
  categoria_id: string | null;
  concepto: string;
  comercio: string | null;
  importe: string;
  fecha: string;
}

/** Uno de los mayores movimientos del mes (gasto o ingreso), con su importe bruto. */
export interface MovimientoDestacado {
  id: string;
  fecha: string;
  concepto: string;
  tipo: 'gasto' | 'ingreso' | 'devolucion' | 'traspaso' | 'ajuste';
  importe: string;
  sentido: 'suma' | 'resta' | null;
  categoria: { nombre: string; clave: string | null; color: string } | null;
}

/** Como mucho, los 10 mayores: la tarjeta pinta los que caben (mínimo 3; en móvil, 5). */
export const MAX_MAYORES_MOVIMIENTOS = 10;

/** Aceptar un objetivo del plan: actualiza el activo del mismo tipo (y categoría) o crea uno. */
export interface AceptarObjetivo {
  /** Objetivo activo que se actualiza; null para crearlo. */
  existenteId: string | null;
  tipo: 'limite_categoria' | 'ahorro_mensual';
  categoria_id: string | null;
  importe: string;
  /** Mes (día 1) para el que se acepta. */
  mes_plan: string;
}

export const analisisApi = api.injectEndpoints({
  endpoints: (b) => ({
    /** Análisis del usuario (RLS), del más reciente al más antiguo. */
    analisisListar: b.query<FilaAnalisis[], void>({
      queryFn: async () => {
        try {
          const { data, error } = await supabase
            .from('analisis_mensuales')
            .select(COLUMNAS_LISTA)
            .order('mes', { ascending: false });
          if (error) return { error: aErrorApi(error) };
          const filas = z.array(esquemaFila).safeParse(data);
          return filas.success ? { data: filas.data } : { error: { codigo: 'respuesta_invalida' } };
        } catch (e) {
          return { error: aErrorApi(e) };
        }
      },
      providesTags: ['Analisis'],
    }),

    /** Análisis de un mes ('YYYY-MM-01'); null si aún no existe. */
    analisisObtener: b.query<AnalisisDetalle | null, string>({
      queryFn: async (mes) => {
        try {
          const { data, error } = await supabase
            .from('analisis_mensuales')
            .select(`${COLUMNAS_LISTA}, datos, contenido`)
            .eq('mes', mes)
            .maybeSingle();
          if (error) return { error: aErrorApi(error) };
          if (data === null) return { data: null };
          const fila = esquemaFila.safeParse(data);
          if (!fila.success) return { error: { codigo: 'respuesta_invalida' } };
          const datos = esquemaDatos.safeParse(data.datos);
          const contenido = esquemaContenido.safeParse(data.contenido);
          return {
            data: {
              ...fila.data,
              datos: datos.success ? datos.data : null,
              contenido: contenido.success ? contenido.data : null,
              invalido: fila.data.estado === 'listo' && (!datos.success || !contenido.success),
            },
          };
        } catch (e) {
          return { error: aErrorApi(e) };
        }
      },
      providesTags: (_r, _e, mes) => [{ type: 'Analisis', id: mes }, 'Analisis'],
    }),

    /**
     * Mayores movimientos del mes: gastos e ingresos (sin traspasos, ajustes ni devoluciones) por
     * importe (siempre positivo: el tipo da el signo), hasta 10.
     */
    analisisMayoresMovimientos: b.query<MovimientoDestacado[], string>({
      queryFn: (mes) =>
        ejecutar(
          supabase
            .from('movimientos')
            .select('id, fecha, concepto, tipo, importe::text, sentido, categoria:categorias!movimientos_categoria_id_user_id_fkey(nombre, clave, color)')
            .in('tipo', ['gasto', 'ingreso'])
            .gte('fecha', mes)
            .lte('fecha', finDeMes(mes))
            .order('importe', { ascending: false })
            .order('fecha', { ascending: false })
            .limit(MAX_MAYORES_MOVIMIENTOS),
        ),
      providesTags: ['Movimientos', 'Categorias'],
    }),

    /**
     * Gastos de unas categorías en un rango (mes anterior y analizado): de ellos salen, en código,
     * la causa de cada cambio de «Qué cambió» y cuántas compras hubo (lib/causas.ts).
     */
    analisisGastosCategorias: b.query<GastoCategoriaMes[], { desde: string; hasta: string; categorias: string[] }>({
      queryFn: ({ desde, hasta, categorias }) =>
        categorias.length === 0
          ? { data: [] }
          : ejecutar(
              supabase
                .from('movimientos')
                .select('categoria_id, concepto, comercio, importe::text, fecha')
                .eq('tipo', 'gasto')
                .in('categoria_id', categorias)
                .gte('fecha', desde)
                .lte('fecha', hasta)
                .limit(2000),
            ),
      providesTags: ['Movimientos'],
    }),

    /**
     * Acepta un objetivo del plan sin duplicarlo: si ya hay uno activo del mismo tipo (y categoría)
     * se actualiza su importe; si no, se crea. En los dos casos queda marcado con el mes del plan.
     */
    analisisAceptarObjetivo: b.mutation<null, AceptarObjetivo>({
      queryFn: ({ existenteId, tipo, categoria_id, importe, mes_plan }) =>
        ejecutar(
          existenteId === null
            ? supabase.from('objetivos').insert({ tipo, categoria_id, importe: aNumeric(importe), mes_plan })
            : supabase.from('objetivos').update({ importe: aNumeric(importe), mes_plan }).eq('id', existenteId),
        ),
      invalidatesTags: ['Objetivos'],
    }),

    /**
     * Genera (primera vez), reintenta (estado error o atascado; no consume) o regenera (estado
     * listo; máx. 1) el análisis de un mes cerrado con la Edge Function. La función decide qué
     * hacer según el estado de la fila. Errores con código genérico: limite_regeneracion (429),
     * limite_reintentos (429), en_curso (409), generacion_fallida (502)…
     */
    analisisGenerar: b.mutation<null, string>({
      queryFn: async (mes) => {
        try {
          const { error } = await supabase.functions.invoke('analisis-mensual', { body: { mes } });
          if (error) return { error: { codigo: await codigoErrorFuncion(error) } };
          return { data: null };
        } catch (e) {
          return { error: { codigo: await codigoErrorFuncion(e) } };
        }
      },
      // También en error: la fila puede haber pasado a «error» o «generando».
      invalidatesTags: ['Analisis'],
    }),
  }),
});

export const {
  useAnalisisListarQuery,
  useAnalisisObtenerQuery,
  useAnalisisGenerarMutation,
  useAnalisisMayoresMovimientosQuery,
  useAnalisisAceptarObjetivoMutation,
  useAnalisisGastosCategoriasQuery,
} = analisisApi;
