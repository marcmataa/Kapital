import { api, aErrorApi, type ErrorApi } from '@/app/api';
import { supabase } from '@/shared/lib/supabase';
import type { Filtros } from '../lib/filtros';
import { esUuid, type MetodoPago, type SentidoAjuste, type TipoMovimiento } from '../lib/tipos';
import { clasificarErrorMovimiento } from './errores';

/*
 * Cálculos de la lista y del formulario hechos en SQL (migración 20261024000001_movimientos_ux).
 * Los importes se piden con `::text` sobre el resultado de la función: PostgREST devuelve
 * `numeric` como número JSON y aquí nunca se opera con ellos.
 */

type Resultado<T> = { data: T } | { error: ErrorApi };

async function capturar<T>(fn: () => Promise<Resultado<T>>): Promise<Resultado<T>> {
  try {
    return await fn();
  } catch (e) {
    return { error: aErrorApi(e) };
  }
}

type RespuestaRpc = PromiseLike<{ data: unknown; error: unknown }>;

async function filas<T>(consulta: RespuestaRpc): Promise<Resultado<T[]>> {
  const { data, error } = await consulta;
  if (error) return { error: aErrorApi(error) };
  return { data: (data ?? []) as T[] };
}

/** Argumentos comunes de los filtros de la lista (mismos nombres que en SQL). */
export function argsFiltros(f: Filtros) {
  return {
    p_q: f.q === '' ? null : f.q,
    p_desde: f.desde,
    p_hasta: f.hasta,
    p_categoria: f.categoria !== null && esUuid(f.categoria) ? f.categoria : null,
    p_metodo: f.metodo,
    p_cuenta: f.cuenta !== null && esUuid(f.cuenta) ? f.cuenta : null,
  };
}

export interface TotalTipo {
  tipo: TipoMovimiento;
  n: number;
  /** Positivo, salvo en ajustes (neto: suma − resta). 'd.dd'. */
  total: string;
}

export interface SubtotalDia {
  fecha: string;
  n: number;
  /** Balance del día (ingresos + devoluciones − gastos); null si solo hay traspasos o ajustes. */
  balance: string | null;
}

export interface ResumenFiltro {
  n: number;
  ingresos: string | null;
  gastos_netos: string | null;
  balance: string | null;
  ajustes: string | null;
  dias: number | null;
  gasto_medio_diario: string | null;
  categoria_id: string | null;
  categoria_gasto: string | null;
}

/**
 * Totales de la lista como movimientos de dinero por fecha real (reglas, sección 8;
 * entradas_salidas_filtro, migración 20261201000001). Entradas = ingresos + devoluciones.
 * Con n = 0, el resto es null.
 */
export interface EntradasSalidas {
  n: number;
  entradas: string | null;
  ingresos: string | null;
  devoluciones: string | null;
  salidas: string | null;
  neto: string | null;
}

/**
 * Gastos netos de un periodo por fecha de compra (Inicio, Estadísticas) y por fecha de abono (la
 * lista), con sus piezas (conciliacion_gastos_netos). diferencia = compra − abono.
 */
export interface ConciliacionGastosNetos {
  gastos: string;
  devoluciones_compra: string;
  gastos_netos_compra: string;
  devoluciones_abono: string;
  gastos_netos_abono: string;
  diferencia: string;
}

/** Devolución vinculada cuya compra y cuyo abono caen a distinto lado del periodo (sección 5). */
export interface DevolucionDesplazada {
  id: string;
  fecha: string;
  importe: string;
  concepto: string;
  cuenta_id: string;
  gasto_id: string;
  gasto_fecha: string;
  gasto_concepto: string;
  gasto_importe: string;
  /** abonada_en_periodo: suma a la diferencia; comprada_en_periodo: resta. */
  efecto: 'abonada_en_periodo' | 'comprada_en_periodo';
}

/** Por qué se propone un gasto (código de buscar_gastos_devolvibles; la UI lo traduce). */
export const MOTIVOS_CANDIDATO = [
  'importe_exacto',
  'concepto_parecido',
  'palabras_en_comun',
  'importe_parecido',
  'fecha_cercana',
  'reciente',
] as const;
export type MotivoCandidato = (typeof MOTIVOS_CANDIDATO)[number];

export interface GastoDevolvible {
  id: string;
  fecha: string;
  concepto: string;
  comercio: string | null;
  /** Importe original del gasto, 'd.dd'. */
  importe: string;
  /** Lo que queda por devolver (importe − devoluciones ya vinculadas, sin la que se edita), 'd.dd'. */
  pendiente: string;
  categoria_id: string;
  cuenta_id: string;
  /** 0..100: parecido del concepto, cercanía del importe y de la fecha. */
  puntuacion: number;
  motivo: MotivoCandidato;
}

/** Argumentos de buscar_gastos_devolvibles (null = sin ese dato). */
export interface ConsultaGastosDevolvibles {
  concepto: string | null;
  /** Importe tal como lo escribe el usuario; la base lo lee con leer_importe. */
  importe: string | null;
  /** Fecha de la devolución: no se ofrecen gastos posteriores. */
  fecha: string | null;
  /** Texto del buscador: concepto o comercio, importe o fecha. */
  busqueda: string | null;
  /** Devolución que se edita (no cuenta contra su propio gasto). */
  excluir: string | null;
  limite: number;
}

/** Por qué hay que revisar una devolución (código de devoluciones_pendientes_revision). */
export const MOTIVOS_REVISION = ['sin_vincular', 'fecha_anterior', 'otra_categoria'] as const;
export type MotivoRevision = (typeof MOTIVOS_REVISION)[number];

export interface DevolucionPendiente {
  id: string;
  fecha: string;
  concepto: string;
  /** 'd.dd' */
  importe: string;
  categoria_id: string;
  cuenta_id: string;
  motivo: MotivoRevision;
  /** Gasto vinculado (null si está sin vincular). */
  gasto_id: string | null;
  gasto_fecha: string | null;
  gasto_concepto: string | null;
}

function aGastoDevolvible(fila: GastoDevolvible): GastoDevolvible {
  return {
    ...fila,
    motivo: (MOTIVOS_CANDIDATO as readonly string[]).includes(fila.motivo) ? fila.motivo : 'reciente',
  };
}

export interface CalculoAjuste {
  saldo_app: string;
  saldo_real: string;
  /** Siempre ≥ 0. '0.00' = el saldo cuadra y no hace falta ajuste. */
  diferencia: string;
  sentido: SentidoAjuste | null;
}

export interface NuevoAjuste {
  cuenta: string;
  /** Saldo real tal como lo escribe el usuario, ya normalizado ('-20.00', '1258.50'). */
  saldoReal: string;
  nota: string;
  /** Concepto en el idioma de la interfaz (lo genera la app). */
  concepto: string;
  /** Solo en un pasivo: si el importe es lo que debes o un saldo a favor (S3-01). */
  tipoSaldo?: 'deuda' | 'a_favor';
}

/** Resultado de crear_ajuste. En un pasivo trae además el valor de la cuenta antes y después. */
export interface AjusteCreado {
  id: string | null;
  diferencia: string;
  sentido?: SentidoAjuste | null;
  saldo_anterior?: string;
  saldo_final?: string;
}

/**
 * Devolución nueva que puede cubrir varios gastos (registrar_devoluciones, migración
 * 20261103000001): una devolución por gasto y, si sobra, un ingreso. Importes 'd.dd' (texto).
 */
export interface NuevasDevoluciones {
  fecha: string;
  cuenta: string;
  concepto: string;
  metodo: MetodoPago | null;
  notas: string | null;
  /** En el orden elegido. */
  repartos: { gasto: string; importe: string }[];
  /** Lo que se guarda como ingreso (null si no sobra nada). */
  sobrante: string | null;
  /** Categoría de ingreso del sobrante (null = Otros ingresos, la elige la base). */
  categoriaSobrante: string | null;
}

export const sqlApi = api.injectEndpoints({
  endpoints: (b) => ({
    /** Chips: número y total de cada tipo con los filtros activos (sin el de tipo). */
    movimientosTotalesTipo: b.query<TotalTipo[], Filtros>({
      queryFn: (f) =>
        capturar(() => filas<TotalTipo>(supabase.rpc('totales_por_tipo', argsFiltros(f)).select('tipo, n, total::text'))),
      providesTags: ['Movimientos'],
    }),

    /** Subtotal de cada día de la lista (cabeceras «21 oct · −51,57 €»). */
    movimientosSubtotalesDia: b.query<SubtotalDia[], Filtros>({
      queryFn: (f) =>
        capturar(() =>
          filas<SubtotalDia>(
            supabase.rpc('subtotales_por_dia', { ...argsFiltros(f), p_tipos: f.tipos.length > 0 ? f.tipos : null }).select('fecha, n, balance::text'),
          ),
        ),
      providesTags: ['Movimientos'],
    }),

    /** Resumen del filtro activo (panel de escritorio sin selección). */
    movimientosResumenFiltro: b.query<ResumenFiltro | null, Filtros>({
      queryFn: (f) =>
        capturar(async () => {
          const r = await filas<ResumenFiltro>(
            supabase
              .rpc('resumen_filtro', { ...argsFiltros(f), p_tipos: f.tipos.length > 0 ? f.tipos : null })
              .select(
                'n, ingresos::text, gastos_netos::text, balance::text, ajustes::text, dias, gasto_medio_diario::text, categoria_id, categoria_gasto::text',
              ),
          );
          return 'error' in r ? r : { data: r.data[0] ?? null };
        }),
      providesTags: ['Movimientos'],
    }),

    /** Entradas, salidas y neto del filtro activo, por fecha real (sección 8). */
    movimientosEntradasSalidas: b.query<EntradasSalidas | null, Filtros>({
      queryFn: (f) =>
        capturar(async () => {
          const r = await filas<EntradasSalidas>(
            supabase
              .rpc('entradas_salidas_filtro', { ...argsFiltros(f), p_tipos: f.tipos.length > 0 ? f.tipos : null })
              .select('n, entradas::text, ingresos::text, devoluciones::text, salidas::text, neto::text'),
          );
          return 'error' in r ? r : { data: r.data[0] ?? null };
        }),
      providesTags: ['Movimientos'],
    }),

    /**
     * Gastos netos de un periodo por los dos criterios y las devoluciones que explican la
     * diferencia (S4-01, S4-02). Todo de SQL; aquí no se suma ni se resta nada.
     */
    movimientosConciliacionGastosNetos: b.query<
      { totales: ConciliacionGastosNetos | null; desplazadas: DevolucionDesplazada[] },
      { desde: string; hasta: string }
    >({
      queryFn: ({ desde, hasta }) =>
        capturar(async () => {
          const args = { p_desde: desde, p_hasta: hasta };
          const [totales, desplazadas] = await Promise.all([
            filas<ConciliacionGastosNetos>(
              supabase
                .rpc('conciliacion_gastos_netos', args)
                .select(
                  'gastos::text, devoluciones_compra::text, gastos_netos_compra::text, devoluciones_abono::text, gastos_netos_abono::text, diferencia::text',
                ),
            ),
            filas<DevolucionDesplazada>(
              supabase
                .rpc('devoluciones_desplazadas_periodo', args)
                .select(
                  'id, fecha, importe::text, concepto, cuenta_id, gasto_id, gasto_fecha, gasto_concepto, gasto_importe::text, efecto',
                ),
            ),
          ]);
          if ('error' in totales) return totales;
          if ('error' in desplazadas) return desplazadas;
          return { data: { totales: totales.data[0] ?? null, desplazadas: desplazadas.data } };
        }),
      providesTags: ['Movimientos'],
    }),

    /** Categoría más usada para un concepto según el historial (null si no hay). */
    movimientosSugerirCategoria: b.query<string | null, { concepto: string; tipo: 'gasto' | 'ingreso' }>({
      queryFn: ({ concepto, tipo }) =>
        capturar(async () => {
          const { data, error } = await supabase.rpc('sugerir_categoria', { p_concepto: concepto, p_tipo: tipo });
          if (error) return { error: aErrorApi(error) };
          return { data: esUuid(data) ? data : null };
        }),
      providesTags: ['Movimientos'],
    }),

    /**
     * Gastos con algo por devolver, para el «Gasto original» de una devolución
     * (buscar_gastos_devolvibles, migración 20261102000001): sugerencias, recientes y buscador.
     * La puntuación y el motivo los calcula la base; aquí no se ordena ni se opera con importes.
     */
    movimientosGastosDevolvibles: b.query<GastoDevolvible[], ConsultaGastosDevolvibles>({
      queryFn: (c) =>
        capturar(async () => {
          const r = await filas<GastoDevolvible>(
            supabase
              .rpc('buscar_gastos_devolvibles', {
                p_concepto: c.concepto,
                p_importe: c.importe,
                p_fecha: c.fecha,
                p_busqueda: c.busqueda,
                p_excluir: c.excluir,
                p_limite: c.limite,
              })
              .select(
                'id, fecha, concepto, comercio, importe::text, pendiente::text, categoria_id, cuenta_id, puntuacion, motivo',
              ),
          );
          return 'error' in r ? r : { data: r.data.map(aGastoDevolvible) };
        }),
      providesTags: ['Movimientos'],
    }),

    /**
     * Devoluciones pendientes de revisión (devoluciones_pendientes_revision, migración
     * 20261102000002; reglas, sección 3). Solo lectura: se corrigen editando cada una.
     */
    movimientosPendientesRevision: b.query<DevolucionPendiente[], void>({
      queryFn: () =>
        capturar(async () => {
          const r = await filas<DevolucionPendiente>(
            supabase
              .rpc('devoluciones_pendientes_revision')
              .select('id, fecha, concepto, importe::text, categoria_id, cuenta_id, motivo, gasto_id, gasto_fecha, gasto_concepto'),
          );
          if ('error' in r) return r;
          return {
            data: r.data.map((f) => ({
              ...f,
              motivo: (MOTIVOS_REVISION as readonly string[]).includes(f.motivo) ? f.motivo : 'sin_vincular',
            })),
          };
        }),
      providesTags: ['Movimientos'],
    }),

    /**
     * Guarda a la vez (todo o nada) las devoluciones de una devolución nueva y el ingreso del
     * sobrante. La base vuelve a validar cada gasto, cada importe y que todo cuadre.
     */
    movimientosRegistrarDevoluciones: b.mutation<string[], NuevasDevoluciones>({
      queryFn: (d) =>
        capturar(async () => {
          const { data, error } = await supabase
            .rpc('registrar_devoluciones', {
              p_fecha: d.fecha,
              p_cuenta: d.cuenta,
              p_concepto: d.concepto,
              p_metodo: d.metodo,
              p_notas: d.notas,
              p_repartos: d.repartos,
              p_sobrante: d.sobrante,
              p_categoria_sobrante: d.categoriaSobrante,
            })
            .select('id');
          if (error) return { error: clasificarErrorMovimiento(error) };
          return { data: ((data ?? []) as { id: string }[]).map((f) => f.id) };
        }),
      invalidatesTags: ['Movimientos', 'Cuentas', 'Resumen', 'Objetivos'],
    }),

    /** Diferencia entre el saldo real y el de la app (la calcula la base). */
    // tipoSaldo solo se manda en un pasivo: las demás cuentas llaman igual que antes.
    movimientosCalcularAjuste: b.query<
      CalculoAjuste | null,
      { cuenta: string; saldoReal: string; tipoSaldo?: 'deuda' | 'a_favor' }
    >({
      queryFn: ({ cuenta, saldoReal, tipoSaldo }) =>
        capturar(async () => {
          const r = await filas<CalculoAjuste>(
            supabase
              .rpc(
                'calcular_ajuste',
                tipoSaldo === undefined
                  ? { p_cuenta: cuenta, p_saldo_real: saldoReal }
                  : { p_cuenta: cuenta, p_saldo_real: saldoReal, p_tipo_saldo: tipoSaldo },
              )
              .select('saldo_app::text, saldo_real::text, diferencia::text, sentido'),
          );
          return 'error' in r ? r : { data: r.data[0] ?? null };
        }),
      providesTags: ['Movimientos', 'Cuentas'],
    }),

    /** Crea el ajuste con la diferencia que calcula la base. id null = no hacía falta. */
    movimientosCrearAjuste: b.mutation<AjusteCreado, NuevoAjuste>({
      queryFn: (a) =>
        capturar(async () => {
          const base = { p_cuenta: a.cuenta, p_saldo_real: a.saldoReal, p_nota: a.nota, p_concepto: a.concepto };
          const r = await filas<AjusteCreado>(
            a.tipoSaldo === undefined
              ? supabase.rpc('crear_ajuste', base).select('id, diferencia::text')
              : supabase
                  .rpc('crear_ajuste', { ...base, p_tipo_saldo: a.tipoSaldo })
                  .select('id, diferencia::text, sentido, saldo_anterior::text, saldo_final::text'),
          );
          if ('error' in r) return r;
          return { data: r.data[0] ?? { id: null, diferencia: '0.00' } };
        }),
      invalidatesTags: ['Movimientos', 'Cuentas', 'Resumen'],
    }),
  }),
});

export const {
  useMovimientosTotalesTipoQuery,
  useMovimientosSubtotalesDiaQuery,
  useMovimientosResumenFiltroQuery,
  useMovimientosEntradasSalidasQuery,
  useMovimientosConciliacionGastosNetosQuery,
  useMovimientosSugerirCategoriaQuery,
  useMovimientosGastosDevolviblesQuery,
  useMovimientosPendientesRevisionQuery,
  useMovimientosRegistrarDevolucionesMutation,
  useMovimientosCalcularAjusteQuery,
  useMovimientosCrearAjusteMutation,
} = sqlApi;
