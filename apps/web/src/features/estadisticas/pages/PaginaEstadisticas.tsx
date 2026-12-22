import { useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useListarCategoriasQuery, useListarCuentasQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { LOCALE_DE, useIdioma, useT } from '@/shared/i18n';
import { useTituloDocumento } from '@/shared/layout';
import { aCentimos, desdeCentimos } from '@/shared/lib/dinero';
import { enlaceMovimientos } from '@/shared/lib/enlaces';
import { diasDelMes, finDeMes, inicioDeMes, partesDe, sumarMeses } from '@/shared/lib/fechas';
import { SegmentedControl } from '@/shared/ui';
import { SelectorMes } from '@/features/inicio/components/SelectorMes';
import { useMesSeleccionado } from '@/features/inicio/hooks/useMesSeleccionado';
import {
  useEstadisticasComparativaQuery,
  useEstadisticasGastoPorCategoriaQuery,
  useEstadisticasGastoPorMetodoQuery,
  useEstadisticasIngresosPorCategoriaQuery,
  useEstadisticasMovimientosPorDiaQuery,
  useEstadisticasMovimientosRangoQuery,
  useEstadisticasResumenMensualQuery,
  useEstadisticasResumenPeriodoQuery,
  useEstadisticasRitmoQuery,
  type GastoCategoria,
} from '../api/estadisticasApi';
import { EstadoConsulta } from '../components/EstadoConsulta';
import { GraficoDiario } from '../components/GraficoDiario';
import { HeroBalance } from '../components/HeroBalance';
import { HeroGastos } from '../components/HeroGastos';
import { HeroIngresos } from '../components/HeroIngresos';
import { Interanual } from '../components/Interanual';
import { ListaIngresos } from '../components/ListaIngresos';
import { MetodosPago } from '../components/MetodosPago';
import { RepartoCategorias, type CategoriaReparto } from '../components/RepartoCategorias';
import { TablaBalance } from '../components/TablaBalance';
import type { FilaIngresoCategoria } from '../lib/agregaciones';
import { serieDiaria } from '../lib/agregaciones';
import { etiquetaMes, mesCorto, mesDesde, nombreMes } from '../lib/formato';
import { hayInteranual, inicioDeDatos, periodosComparacion, rangoInteranual, ultimosMeses } from '../lib/periodos';
import { gastosFijos, nominaPendiente, ritmoSinFijos } from '../lib/prevision';

type Pestana = 'gastos' | 'ingresos' | 'balance';

const MESES_GRAFICO = 6;

/** Consulta que se puede reintentar (RTK Query). */
type Reintentable = { refetch: () => unknown; isUninitialized: boolean };

export default function PaginaEstadisticas() {
  const t = useT('estadisticas');
  const { idioma } = useIdioma();
  const locale = LOCALE_DE[idioma];
  const { hoy } = useHoyUsuario();
  const [pestana, setPestana] = useState<Pestana>('gastos');
  useTituloDocumento(t('titulo'));

  const cuentas = useListarCuentasQuery();
  const inicioDatos = cuentas.data ? inicioDeDatos(cuentas.data) : null;
  // El mismo selector y el mismo mes que Inicio (auditoría F16): ‹ mes ›, en la URL y compartido.
  const seleccion = useMesSeleccionado(hoy, inicioDatos, !cuentas.isLoading);
  const { mes } = seleccion;
  // Mes en curso: 1..D contra 1..d' del mes anterior; mes cerrado: completo contra completo.
  const periodos = periodosComparacion(mes, hoy, inicioDatos);
  const anterior = periodos.anterior;
  const nombreCategoria = useNombreCategoriaCatalogo();
  const mesEnCurso = inicioDeMes(hoy);

  const verGastos = pestana === 'gastos';
  const verIngresos = pestana === 'ingresos';
  const verBalance = pestana === 'balance';
  const si = <T,>(condicion: boolean, arg: T) => (condicion ? arg : skipToken);

  const comparativa = useEstadisticasComparativaQuery({
    actual: periodos.actual,
    anterior,
  });
  // Devoluciones del tramo (ritmo_gasto). Complemento: mientras carga o si falla, no se muestran.
  const ritmo = useEstadisticasRitmoQuery(si(verGastos, { actual: periodos.actual, anterior }));
  const porDia = useEstadisticasMovimientosPorDiaQuery(si(verGastos || verIngresos, periodos.actual));
  const metodos = useEstadisticasGastoPorMetodoQuery(si(verGastos, periodos.actual));
  const categorias = useEstadisticasGastoPorCategoriaQuery(si(verGastos, periodos.actual));
  const categoriasAnt = useEstadisticasGastoPorCategoriaQuery(si(verGastos && anterior !== null, anterior ?? periodos.actual));
  const ingresos = useEstadisticasIngresosPorCategoriaQuery(si(verIngresos, periodos.actual));
  const ingresosAnt = useEstadisticasIngresosPorCategoriaQuery(si(verIngresos && anterior !== null, anterior ?? periodos.actual));
  // Gastos e ingresos de este mes y los 2 anteriores: gastos fijos (previsión) y nómina pendiente.
  const rango = useEstadisticasMovimientosRangoQuery(
    si(verGastos || (verIngresos && periodos.enCurso), {
      desde: sumarMeses(mes, -2),
      hasta: periodos.actual.hasta,
    }),
  );
  const catalogo = useListarCategoriasQuery(verIngresos && periodos.enCurso ? undefined : skipToken);
  // Gasto neto de cada día del mes anterior completo (mismo criterio que las barras: SQL), para la
  // franja de «Gasto por día». Sin mes anterior (antes de los datos), no se pide.
  const mesAnterior = sumarMeses(mes, -1);
  const porDiaAnterior = useEstadisticasMovimientosPorDiaQuery(
    si(verGastos && anterior !== null, { desde: mesAnterior, hasta: finDeMes(mesAnterior) }),
  );
  const diasAnterior =
    anterior === null ? null : porDiaAnterior.data === undefined ? undefined : new Map(porDiaAnterior.data.map((f) => [f.fecha, f.gasto_neto]));

  const mesesGrafico = ultimosMeses(mes, MESES_GRAFICO, inicioDatos);
  const primerMes = mesesGrafico[0];
  const rangoMeses = { desde: primerMes ?? mes, hasta: finDeMes(mes) };
  const resumenMensual = useEstadisticasResumenMensualQuery(si(primerMes !== undefined, rangoMeses));
  // currentData, no data: mientras llega el rango nuevo no se pintan los meses del rango viejo.
  const filasMeses = (resumenMensual.currentData ?? []).filter((m) => mesesGrafico.includes(m.mes));

  const conInteranual = hayInteranual(mes, hoy, inicioDatos);
  const rangoAnio = rangoInteranual(periodos.actual, periodos.enCurso);
  // Balance: tasa de ahorro del tramo (SQL) y total de la tabla de meses (SQL).
  const resumen = useEstadisticasResumenPeriodoQuery(si(verBalance, periodos.actual));
  const resumenAnio = useEstadisticasResumenPeriodoQuery(si(verBalance && conInteranual, rangoAnio));
  const resumenTotal = useEstadisticasResumenPeriodoQuery(si(verBalance && primerMes !== undefined, rangoMeses));

  const reintentar =
    (...qs: Reintentable[]) =>
    () => {
      for (const q of qs) if (!q.isUninitialized) void q.refetch();
    };
  /** Datos de varias consultas a la vez: undefined hasta que estén todas. */
  const todas = <T,>(datos: T, ...qs: { data?: unknown; isUninitialized: boolean }[]) =>
    qs.every((q) => q.isUninitialized || q.data !== undefined) ? datos : undefined;
  const estado = (...qs: (Reintentable & { isFetching: boolean; error?: unknown })[]) => ({
    cargando: qs.some((q) => q.isFetching),
    error: qs.find((q) => q.error !== undefined)?.error,
    reintentar: reintentar(...qs),
  });

  const datosMeses = primerMes === undefined ? [] : resumenMensual.currentData;
  const puntos = (campo: 'gastos_netos' | 'ingresos' | 'balance') => filasMeses.map((m) => ({ mes: m.mes, importe: m[campo] }));
  const corto = anterior === null ? '' : mesCorto(anterior.desde, locale).replace(/\.$/, '');
  const notaComparar =
    anterior === null
      ? ''
      : periodos.enCurso
        ? t('reparto.notaEnCurso', {
            dia: String(partesDe(periodos.actual.hasta).dia),
            mes: nombreMes(anterior.desde, locale),
          })
        : t('reparto.notaCerrado', { mes: nombreMes(anterior.desde, locale) });

  // Previsión y gasto al día sin fijos: fijos del tramo (cliente, céntimos) y gasto neto de SQL.
  const diasTranscurridos = partesDe(periodos.actual.hasta).dia;
  const { anio, mes: numMes } = partesDe(mes);
  const ritmoFijos =
    rango.currentData !== undefined && comparativa.data !== undefined
      ? ritmoSinFijos(comparativa.data.gastos_netos, gastosFijos(rango.currentData, mes), diasTranscurridos, diasDelMes(anio, numMes))
      : null;
  const nomina =
    rango.currentData !== undefined && catalogo.data !== undefined
      ? nominaPendiente(
          rango.currentData,
          new Set(catalogo.data.filter((c) => c.clave === 'nomina').map((c) => c.id)),
          mes,
          periodos.enCurso,
        )
      : null;

  const repartoGastos = (lista: readonly GastoCategoria[]): CategoriaReparto[] =>
    lista.map((g) => ({
      id: g.categoria_id,
      nombre: nombreCategoria({ id: g.categoria_id, nombre: g.nombre }),
      color: g.color,
      importe: g.gasto,
      href: enlaceMovimientos({
        categoria: g.categoria_id,
        ...periodos.actual,
      }),
    }));
  const repartoIngresos = (lista: readonly FilaIngresoCategoria[]): CategoriaReparto[] =>
    lista.map((g) => ({
      id: g.categoria_id,
      nombre: nombreCategoria({ id: g.categoria_id, nombre: g.nombre }),
      color: g.color,
      importe: g.ingreso,
      href: enlaceMovimientos({
        categoria: g.categoria_id,
        ...periodos.actual,
      }),
    }));

  /** Ingresos del mes anterior completo y media de los 5 meses anteriores (los que haya), en céntimos. */
  const previos = filasMeses.filter((m) => m.mes < mes);
  const mesAnteriorCompleto = anterior === null ? null : (previos.find((m) => m.mes === sumarMeses(mes, -1))?.ingresos ?? null);
  const media =
    previos.length === 0
      ? null
      : (() => {
          const suma = previos.reduce((s, m) => s + aCentimos(m.ingresos), 0n);
          const n = BigInt(previos.length);
          const q = suma / n;
          return desdeCentimos((suma % n) * 2n >= n ? q + 1n : q);
        })();

  return (
    <>
      {/* Escritorio: título a la izquierda, pestañas en el centro y mes a la derecha. Móvil: título y mes; pestañas debajo. */}
      <header className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-4 sm:mb-5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <h1 className="text-2xl font-semibold tracking-tight text-texto sm:text-3xl">{t('titulo')}</h1>
        <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:w-[26rem]">
          <SegmentedControl<Pestana>
            etiqueta={t('pestanas.etiqueta')}
            valor={pestana}
            onChange={setPestana}
            anchoCompleto
            opciones={[
              { valor: 'gastos', etiqueta: t('pestanas.gastos') },
              { valor: 'ingresos', etiqueta: t('pestanas.ingresos') },
              { valor: 'balance', etiqueta: t('pestanas.balance') },
            ]}
          />
        </div>
        <div className="justify-self-end lg:col-start-3 lg:row-start-1">
          <SelectorMes fino mes={mes} hoy={hoy} anterior={seleccion.anterior} siguiente={seleccion.siguiente} onElegir={seleccion.elegir} />
        </div>
      </header>

      <div className="flex flex-col gap-4 sm:gap-5">
        {verGastos && (
          <>
            <EstadoConsulta datos={todas(comparativa.data, comparativa, resumenMensual)} {...estado(comparativa, resumenMensual)}>
              {(c) => (
                <HeroGastos
                  periodos={periodos}
                  comparativa={c}
                  devoluciones={ritmo.currentData?.devoluciones}
                  ritmo={ritmoFijos}
                  meses={datosMeses === undefined ? [] : puntos('gastos_netos')}
                  mesEnCurso={mesEnCurso}
                />
              )}
            </EstadoConsulta>
            <EstadoConsulta
              datos={todas(categorias.data, categorias, categoriasAnt, comparativa)}
              {...estado(categorias, categoriasAnt, comparativa)}
            >
              {(cats) => (
                <RepartoCategorias
                  key={`${mes}-gastos`}
                  titulo={t('reparto.tituloGastos')}
                  modo="gastos"
                  actuales={repartoGastos(cats)}
                  anteriores={anterior === null ? null : repartoGastos(categoriasAnt.data ?? [])}
                  total={comparativa.data?.gastos_netos ?? '0.00'}
                  mesAnteriorCorto={corto}
                  notaComparar={notaComparar}
                  selectorEnCabecera
                />
              )}
            </EstadoConsulta>
            {/* Escritorio: gasto por día y métodos de pago lado a lado (1,4 / 1), mismo alto. Móvil: apilados. */}
            <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              {/* El mes anterior es un complemento: mientras carga o si falla, la franja no compara. */}
              <EstadoConsulta datos={porDia.data} {...estado(porDia)}>
                {(filas) => (
                  <GraficoDiario
                    key={`${mes}-gastos`}
                    modo="gastos"
                    nombreMes={etiquetaMes(mes, locale)}
                    dias={serieDiaria(filas, mes, hoy)}
                    anterior={diasAnterior ?? null}
                    className="h-full"
                  />
                )}
              </EstadoConsulta>
              <EstadoConsulta datos={metodos.data} {...estado(metodos)}>
                {(ms) => <MetodosPago metodos={ms} className="h-full" />}
              </EstadoConsulta>
            </div>
          </>
        )}

        {verIngresos && (
          <>
            <EstadoConsulta datos={todas(comparativa.data, comparativa, resumenMensual)} {...estado(comparativa, resumenMensual)}>
              {(c) => (
                <HeroIngresos
                  periodos={periodos}
                  comparativa={c}
                  mesAnteriorCompleto={mesAnteriorCompleto}
                  media={media}
                  nomina={nomina}
                  meses={datosMeses === undefined ? [] : puntos('ingresos')}
                  mesEnCurso={mesEnCurso}
                />
              )}
            </EstadoConsulta>
            {/* Escritorio: dos columnas de igual ancho y alto; las filas reparten el espacio. */}
            <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
              <EstadoConsulta
                datos={todas(ingresos.data, ingresos, ingresosAnt, comparativa)}
                {...estado(ingresos, ingresosAnt, comparativa)}
              >
                {(filas) => (
                  <RepartoCategorias
                    key={`${mes}-ingresos`}
                    titulo={t('reparto.tituloIngresos')}
                    modo="ingresos"
                    actuales={repartoIngresos(filas)}
                    anteriores={anterior === null ? null : repartoIngresos(ingresosAnt.data ?? [])}
                    total={comparativa.data?.ingresos ?? '0.00'}
                    mesAnteriorCorto={corto}
                    notaComparar={notaComparar}
                    minimoRosco={3}
                    className="h-full"
                  />
                )}
              </EstadoConsulta>
              <EstadoConsulta datos={porDia.data} {...estado(porDia)}>
                {(filas) => <ListaIngresos dias={filas} mes={mesDesde(mes, locale)} className="h-full" />}
              </EstadoConsulta>
            </div>
          </>
        )}

        {verBalance && (
          <>
            <EstadoConsulta
              datos={todas(comparativa.data, comparativa, resumen, resumenMensual)}
              {...estado(comparativa, resumen, resumenMensual)}
            >
              {(c) => (
                <HeroBalance
                  periodos={periodos}
                  comparativa={c}
                  ingresos={resumen.data?.ingresos ?? c.ingresos}
                  ahorroPct={resumen.data?.ahorro_pct ?? null}
                  meses={datosMeses === undefined ? [] : puntos('balance')}
                  mesEnCurso={mesEnCurso}
                  onVerGastos={() => setPestana('gastos')}
                />
              )}
            </EstadoConsulta>
            <EstadoConsulta datos={datosMeses} {...estado(resumenMensual)}>
              {() => <TablaBalance meses={filasMeses} total={resumenTotal.data ?? null} mesEnCurso={mesEnCurso} />}
            </EstadoConsulta>
            {conInteranual && (
              <EstadoConsulta datos={todas(resumenAnio.data, resumen, resumenAnio)} {...estado(resumen, resumenAnio)}>
                {(anio) =>
                  resumen.data ? (
                    <Interanual actual={resumen.data} anterior={anio} rangoActual={periodos.actual} rangoAnterior={rangoAnio} />
                  ) : null
                }
              </EstadoConsulta>
            )}
          </>
        )}
      </div>
    </>
  );
}
