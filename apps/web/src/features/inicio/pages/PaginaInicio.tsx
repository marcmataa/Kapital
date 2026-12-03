import { skipToken } from '@reduxjs/toolkit/query';
import { useListarCuentasQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useNombreUsuario } from '@/shared/hooks/useNombreUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { inicioDeDatos, periodosComparacion } from '@/shared/lib/periodos';
import { CabeceraPagina } from '@/shared/layout';
import { Card, EmptyState } from '@/shared/ui';
import {
  useInicioGastoCategoriasQuery,
  useInicioResumenQuery,
  useInicioSeriePatrimonioQuery,
  useInicioValoresCuentasQuery,
} from '../api/inicioApi';
import { AnalisisDestacado } from '../components/AnalisisDestacado';
import { AvisoOtrosGastos } from '../components/AvisoOtrosGastos';
import { RepartoCategorias } from '../components/RepartoCategorias';
import { ErrorCarga, Esqueleto } from '../components/Estados';
import { GraficoCapital } from '../components/GraficoCapital';
import { SelectorMes } from '../components/SelectorMes';
import { TarjetaObjetivos } from '../components/TarjetaObjetivos';
import { TarjetasKpi } from '../components/TarjetasKpi';
import { UltimosMovimientos } from '../components/UltimosMovimientos';
import { useMesSeleccionado } from '../hooks/useMesSeleccionado';
import { mesLargo } from '../lib/calculos';
import type { CuentaDesglose } from '../lib/desglose';
import { compararPatrimonio } from '../lib/patrimonio';
import { enlaceMovimientosCategoria } from '../lib/enlaces';

interface EstadoConsulta {
  isUninitialized: boolean;
  isError: boolean;
  currentData?: unknown;
}

/** Cargando los datos de sus argumentos actuales (al cambiar de mes no se enseñan los del anterior). */
const pendiente = (q: EstadoConsulta) => !q.isUninitialized && !q.isError && q.currentData === undefined;

/**
 * Inicio de un mes (`?mes=YYYY-MM`; sin parámetro, el mes en curso). Reglas: secciones 3, 4, 7 y 8.
 * - Mes en curso: patrimonio a hoy vs d' y 1..hoy vs 1..d' del mes anterior.
 * - Mes cerrado: patrimonio al último día vs el último día del mes anterior (sección 7, «Tarjeta
 *   de patrimonio de Inicio») y mes completo vs mes anterior completo.
 * Si el tramo anterior empieza antes del primer día con datos, no tiene la misma longitud:
 * «Sin datos del mes anterior» (sección 8). Todos los periodos salen de `periodosComparacion`,
 * la misma función que Estadísticas; las cifras, de las RPC (nada de dinero calculado aquí).
 * Con qué se compara se dice UNA vez, bajo el saludo; cada cifra solo lleva su variación.
 * Orden:
 * 1. Saludo y selector de mes.
 * 2. Patrimonio (con Ingresos · Gastos netos · Balance y su ahorro, sección 3).
 * 3. «Evolución de tu capital» (serie diaria).
 * 4. Objetivos (progreso_objetivos, siempre del mes en curso): editar y eliminar cada uno.
 * 5. Aviso si «Otros gastos» pasa del 20 % (peso_otros_gastos) y gastos por categoría (cada una
 *    abre Movimientos con ese filtro y el mes).
 * 6. Últimos movimientos y 7. el consejo del análisis con IA.
 */
export default function PaginaInicio() {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const { hoy } = useHoyUsuario();
  const { dePila } = useNombreUsuario();
  const nombreCategoria = useNombreCategoriaCatalogo();

  const cuentas = useListarCuentasQuery();
  const inicioDatos = cuentas.data ? inicioDeDatos(cuentas.data) : null;
  const seleccion = useMesSeleccionado(hoy, inicioDatos, !cuentas.isLoading);
  const { mes, enCurso, resuelto } = seleccion;
  const periodos = periodosComparacion(mes, hoy, inicioDatos);
  const mesAnterior = sumarMeses(mes, -1);

  const resumen = useInicioResumenQuery(resuelto ? periodos.actual : skipToken);
  const resumenAnterior = useInicioResumenQuery(resuelto && periodos.anterior ? periodos.anterior : skipToken);
  const serie = useInicioSeriePatrimonioQuery(resuelto ? { desde: mes, hasta: finDeMes(mes), hoy } : skipToken);
  const serieAnterior = useInicioSeriePatrimonioQuery(
    resuelto ? { desde: mesAnterior, hasta: finDeMes(mesAnterior), hoy } : skipToken,
  );
  const categorias = useInicioGastoCategoriasQuery(resuelto ? periodos.actual : skipToken);

  const datosResumen = resumen.currentData;
  const datosSerie = serie.currentData;
  const datosSerieAnterior = serieAnterior.currentData;
  const datosCategorias = categorias.currentData;
  const enlaceCategoria = (id: string) => enlaceMovimientosCategoria(id, periodos.actual);
  // Tarjeta de patrimonio (sección 7): hoy frente a d' en curso; cierre frente al cierre del mes
  // anterior en un mes cerrado. La serie anterior es el mes anterior completo: contiene las dos bases.
  const patrimonio = compararPatrimonio(mes, hoy, datosSerie, datosSerieAnterior);
  const referencia = patrimonio.fecha;

  // Desglose por cuenta a la fecha de referencia. En curso: valor de hoy (v_saldos, ya en
  // listarCuentas). Mes cerrado: valores_cuentas(último día), ambos pedidos como texto.
  const valoresCierre = useInicioValoresCuentasQuery(resuelto && !enCurso ? referencia : skipToken);
  let cuentasDesglose: CuentaDesglose[] | undefined;
  if (enCurso) {
    cuentasDesglose = cuentas.data;
  } else if (cuentas.data && valoresCierre.currentData) {
    const valores = new Map(valoresCierre.currentData.map((v) => [v.cuenta_id, v.valor]));
    cuentasDesglose = cuentas.data.map((c) => ({ ...c, valor: valores.get(c.id) ?? null }));
  }

  const kpiCargando =
    !resuelto ||
    cuentas.isLoading ||
    pendiente(resumen) ||
    pendiente(resumenAnterior) ||
    pendiente(serie) ||
    pendiente(serieAnterior);
  const kpiError = resumen.isError || serie.isError || serieAnterior.isError;
  const reintentar = (...qs: { refetch: () => unknown; isUninitialized: boolean }[]) => () => {
    for (const q of qs) if (!q.isUninitialized) void q.refetch();
  };

  return (
    <>
      {/* La pestaña se queda en «Hola · Kapital»: el nombre no sale en el historial ni en el selector de apps. */}
      <CabeceraPagina
        titulo={dePila === null ? t('titulo') : t('tituloConNombre', { nombre: dePila })}
        tituloDocumento={t('titulo')}
        // El periodo con el que se compara se dice UNA vez, aquí; las cifras solo llevan su variación.
        descripcion={
          <span data-testid="nota-comparacion">{t(enCurso ? 'comparacion.enCurso' : 'comparacion.cerrado')}</span>
        }
        acciones={
          <SelectorMes
            mes={mes}
            anterior={seleccion.anterior}
            siguiente={seleccion.siguiente}
            onElegir={seleccion.elegir}
          />
        }
      />

      <div className="flex flex-col gap-4 sm:gap-5">
        {kpiCargando ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
            <Esqueleto className="h-28" />
            <Esqueleto className="hidden h-28 lg:block" />
            <Esqueleto className="hidden h-28 lg:block" />
            <Esqueleto className="hidden h-28 lg:block" />
          </div>
        ) : kpiError || !datosResumen ? (
          <ErrorCarga onReintentar={reintentar(resumen, resumenAnterior, cuentas, serie, serieAnterior)} />
        ) : (
          <TarjetasKpi
            hoy={hoy}
            mes={mes}
            patrimonioHoy={patrimonio.actual}
            patrimonioAnterior={patrimonio.anterior}
            resumenActual={datosResumen}
            // Sin el resumen anterior (o si su tramo es parcial), las tarjetas dicen «Sin datos del mes anterior».
            resumenAnterior={periodos.anterior ? (resumenAnterior.currentData ?? null) : null}
            cuentas={cuentasDesglose}
          />
        )}

        {/* Bajo el patrimonio, cómo ha evolucionado (a todo el ancho). */}
        <Card className="flex min-w-0 flex-col">
          {!resuelto || pendiente(serie) || pendiente(serieAnterior) ? (
            <Esqueleto className="h-80" />
          ) : serie.isError || serieAnterior.isError || !datosSerie || !datosSerieAnterior ? (
            <ErrorCarga onReintentar={reintentar(serie, serieAnterior)} />
          ) : (
            <GraficoCapital
              key={`${mes}:${hoy}`}
              hoy={hoy}
              mes={mes}
              actual={datosSerie}
              anterior={datosSerieAnterior}
              className="flex-1"
            />
          )}
        </Card>

        <TarjetaObjetivos hoy={hoy} />

        {/* El aviso de «Otros gastos» va justo encima del reparto que invita a corregir. */}
        <AvisoOtrosGastos periodo={resuelto ? periodos.actual : undefined} />

        <Card titulo={t('categorias.titulo')} className="flex min-w-0 flex-col gap-4">
          {!resuelto || pendiente(categorias) || pendiente(resumen) ? (
            <Esqueleto className="h-44" />
          ) : categorias.isError || resumen.isError || !datosCategorias || !datosResumen ? (
            <ErrorCarga onReintentar={reintentar(categorias, resumen)} />
          ) : datosCategorias.some((c) => c.gasto !== '0.00') ? (
            <RepartoCategorias
              categorias={datosCategorias.map((c) => ({
                id: c.categoria_id,
                nombre: nombreCategoria({ id: c.categoria_id, nombre: c.nombre }),
                color: c.color,
                gasto: c.gasto,
              }))}
              totalGastoNeto={datosResumen.gastos_netos}
              enlace={enlaceCategoria}
            />
          ) : (
            <EmptyState
              titulo={enCurso ? t('categorias.vacio') : t('categorias.vacioCerrado', { mes: mesLargo(mes, locale) })}
              className="py-6"
            />
          )}
        </Card>

        {/*
          Al final, lo que se consulta de vez en cuando: los últimos movimientos y el consejo del
          análisis (del mes anterior en el mes en curso: no compite con las cifras de este mes, F26).
          items-start: cada tarjeta mide lo que su contenido.
        */}
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-2">
          <UltimosMovimientos />
          {resuelto && <AnalisisDestacado mes={enCurso ? undefined : mes} />}
        </div>
      </div>
    </>
  );
}
