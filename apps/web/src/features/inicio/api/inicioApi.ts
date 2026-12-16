import { api, aErrorApi, ejecutar, type ErrorApi } from '@/app/api';
import { aNumeric } from '@/shared/api/catalogos';
import { supabase } from '@/shared/lib/supabase';
import type { Database } from '@db/database.types';

/*
 * Datos de Inicio. PostgREST devuelve `numeric` como número JSON (coma flotante): por eso
 * TODOS los importes se piden con cast a texto, también en las RPC que devuelven tabla
 * (`supabase.rpc(...).select('ingresos::text, ...')`). Nunca se usa `patrimonio()` escalar.
 */

type Enums = Database['public']['Enums'];

export interface Periodo {
  desde: string;
  hasta: string;
}

export interface ResumenPeriodo {
  ingresos: string;
  gastos_netos: string;
  balance: string;
  /** Balance / ingresos × 100 (SQL); null si los ingresos son 0 (se muestra «—»). */
  ahorro_pct: string | null;
}

export interface PuntoPatrimonio {
  fecha: string;
  patrimonio: string;
  provisional: boolean;
}

export interface ValorCuenta {
  cuenta_id: string;
  valor: string;
}

export interface IngresoCategoria {
  categoria_id: string;
  nombre: string;
  color: string;
  ingreso: string;
}

/** Objetivo con todos los campos que se eligen al crearlo (importe como string). */
export interface ObjetivoEditado {
  id: string;
  tipo: Enums['tipo_objetivo'];
  categoria_id: string | null;
  importe: string;
}

/** Fila de `progreso_objetivos`: lo que lleva cada objetivo en el mes en curso (SQL). */
export interface ProgresoObjetivo {
  objetivo_id: string;
  tipo: Enums['tipo_objetivo'];
  categoria_id: string | null;
  importe: string;
  actual: string;
  /** Límite: cuánto se ha pasado (null si no se ha pasado). */
  exceso: string | null;
  /** Ahorro: cuánto falta (null si ya se ha conseguido). */
  restante: string | null;
  /** Días que quedan del mes, hoy incluido. */
  dias_restantes: number;
  /** Ahorro: restante / días que quedan (null si ya se ha conseguido). */
  ahorro_diario_necesario: string | null;
}

/** Fila de `peso_otros_gastos` (0 o 1 filas). */
export interface PesoOtrosGastos {
  categoria_id: string;
  gasto: string;
  porcentaje: string;
  supera_umbral: boolean;
}

export interface MovimientoReciente {
  id: string;
  fecha: string;
  concepto: string;
  tipo: Enums['tipo_movimiento'];
  importe: string;
  sentido: Enums['sentido_ajuste'] | null;
  categoria: { nombre: string; clave: string | null; color: string } | null;
  cuenta: { nombre: string; clave: string | null } | null;
  destino: { nombre: string; clave: string | null } | null;
}

export const SELECT_RESUMEN = 'ingresos::text, gastos_netos::text, balance::text, ahorro_pct::text';
export const SELECT_INGRESOS_CATEGORIAS = 'categoria_id, nombre, color, ingreso::text';
export const SELECT_PROGRESO_OBJETIVOS =
  'objetivo_id, tipo, categoria_id, importe::text, actual::text, exceso::text, restante::text, dias_restantes, ahorro_diario_necesario::text';
export const SELECT_PESO_OTROS = 'categoria_id, gasto::text, porcentaje::text, supera_umbral';
export const SELECT_SERIE = 'fecha, patrimonio::text, provisional';
export const SELECT_VALORES_CUENTAS = 'cuenta_id, valor::text';
export const SELECT_MOVIMIENTOS =
  'id, fecha, concepto, tipo, importe::text, sentido, categoria:categorias!movimientos_categoria_id_user_id_fkey(nombre, clave, color), cuenta:cuentas!movimientos_cuenta_id_user_id_fkey(nombre, clave), destino:cuentas!movimientos_cuenta_destino_id_user_id_fkey(nombre, clave)';

const SIN_DATOS: ErrorApi = { codigo: 'sin_datos' };

export const inicioApi = api.injectEndpoints({
  endpoints: (b) => ({
    /** Balance de [desde, hasta] (reglas, sección 3). */
    inicioResumen: b.query<ResumenPeriodo, Periodo>({
      queryFn: async ({ desde, hasta }) => {
        try {
          const { data, error } = await supabase
            .rpc('resumen_periodo', { p_desde: desde, p_hasta: hasta })
            .select(SELECT_RESUMEN);
          if (error) return { error: aErrorApi(error) };
          const fila = data[0];
          return fila ? { data: fila } : { error: SIN_DATOS };
        } catch (e) {
          return { error: aErrorApi(e) };
        }
      },
      providesTags: ['Resumen', 'Movimientos'],
    }),

    /** Patrimonio al cierre de cada día (sección 7): sin días futuros ni anteriores a los datos. */
    inicioSeriePatrimonio: b.query<PuntoPatrimonio[], Periodo & { hoy: string }>({
      queryFn: ({ desde, hasta, hoy }) =>
        ejecutar(
          supabase
            .rpc('serie_patrimonio', { p_desde: desde, p_hasta: hasta, p_hoy: hoy })
            .select(SELECT_SERIE)
            .order('fecha'),
        ),
      providesTags: ['Resumen', 'Movimientos', 'Cuentas'],
    }),

    /**
     * Valor de cada cuenta al cierre de un día (secciones 4 y 6), para el desglose del patrimonio
     * de un mes cerrado. Solo cuentas que existían y seguían abiertas ese día.
     */
    inicioValoresCuentas: b.query<ValorCuenta[], string>({
      queryFn: (fecha) => ejecutar(supabase.rpc('valores_cuentas', { p_fecha: fecha }).select(SELECT_VALORES_CUENTAS)),
      providesTags: ['Resumen', 'Movimientos', 'Cuentas'],
    }),

    /** Ingresos por categoría de ingreso (sección 8), de mayor a menor (SQL). */
    inicioIngresosCategorias: b.query<IngresoCategoria[], Periodo>({
      queryFn: ({ desde, hasta }) =>
        ejecutar(
          supabase
            .rpc('ingresos_por_categoria', { p_desde: desde, p_hasta: hasta })
            .select(SELECT_INGRESOS_CATEGORIAS),
        ),
      providesTags: ['Resumen', 'Movimientos', 'Categorias'],
    }),

    /** Objetivos activos con su progreso del mes en curso, exceso y ahorro diario necesario (SQL). */
    inicioProgresoObjetivos: b.query<ProgresoObjetivo[], string>({
      queryFn: (hoy) =>
        ejecutar(supabase.rpc('progreso_objetivos', { p_hoy: hoy }).select(SELECT_PROGRESO_OBJETIVOS)),
      providesTags: ['Objetivos', 'Resumen', 'Movimientos', 'Categorias'],
    }),

    /** Peso de «Otros gastos» sobre el gasto del periodo y si supera el 20 % (SQL). */
    inicioPesoOtrosGastos: b.query<PesoOtrosGastos[], Periodo>({
      queryFn: ({ desde, hasta }) =>
        ejecutar(supabase.rpc('peso_otros_gastos', { p_desde: desde, p_hasta: hasta }).select(SELECT_PESO_OTROS)),
      providesTags: ['Resumen', 'Movimientos', 'Categorias'],
    }),

    /**
     * Últimos 20 movimientos por fecha real (y hora de registro para desempatar): el límite va en la
     * consulta. Inicio enseña 4 en móvil y, desde md, los que caben en el alto de la columna derecha.
     */
    inicioUltimosMovimientos: b.query<MovimientoReciente[], void>({
      queryFn: () =>
        ejecutar(
          supabase
            .from('movimientos')
            .select(SELECT_MOVIMIENTOS)
            .order('fecha', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(20),
        ),
      providesTags: ['Movimientos', 'Cuentas', 'Categorias'],
    }),

    /**
     * Cambia todos los campos de un objetivo (tipo, categoría e importe), los mismos que al crearlo.
     * El importe viaja como string (`aNumeric`). 23505 si choca con otro activo del mismo tipo o
     * de la misma categoría. RLS: solo se tocan los objetivos del usuario.
     */
    actualizarObjetivo: b.mutation<null, ObjetivoEditado>({
      queryFn: ({ id, tipo, categoria_id, importe }) =>
        ejecutar(supabase.from('objetivos').update({ tipo, categoria_id, importe: aNumeric(importe) }).eq('id', id)),
      invalidatesTags: ['Objetivos'],
    }),
  }),
});

export const {
  useInicioResumenQuery,
  useInicioSeriePatrimonioQuery,
  useInicioValoresCuentasQuery,
  useInicioIngresosCategoriasQuery,
  useInicioProgresoObjetivosQuery,
  useInicioPesoOtrosGastosQuery,
  useInicioUltimosMovimientosQuery,
  useActualizarObjetivoMutation,
} = inicioApi;
