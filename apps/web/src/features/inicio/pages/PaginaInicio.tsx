import { skipToken } from '@reduxjs/toolkit/query';
import { useListarCuentasQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useT } from '@/shared/i18n';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { inicioDeDatos, periodosComparacion } from '@/shared/lib/periodos';
import { useTituloDocumento } from '@/shared/layout';
import { cx } from '@/shared/lib/cx';
import { Card } from '@/shared/ui';
import {
  useInicioProgresoObjetivosQuery,
  useInicioResumenQuery,
  useInicioSeriePatrimonioQuery,
  useInicioValoresCuentasQuery,
} from '../api/inicioApi';
import { AvisoOtrosGastos } from '../components/AvisoOtrosGastos';
import { ErrorCarga, Esqueleto } from '../components/Estados';
import { GraficoCapital, LeyendaCapital } from '../components/GraficoCapital';
import { SelectorMes } from '../components/SelectorMes';
import { ResumenMes } from '../components/ResumenMes';
import { SaludoInicio } from '../components/SaludoInicio';
import { TarjetaCuentas } from '../components/TarjetaCuentas';
import { ID_OBJETIVOS, TarjetaObjetivos } from '../components/TarjetaObjetivos';
import { TarjetaPatrimonio } from '../components/TarjetaPatrimonio';
import { UltimosMovimientos } from '../components/UltimosMovimientos';
import { useMesSeleccionado } from '../hooks/useMesSeleccionado';
import { useResumenEnCabecera } from '../hooks/useResumenEnCabecera';
import { useVueltaAObjetivos } from '../hooks/useVueltaAObjetivos';
import type { CuentaDesglose } from '../lib/desglose';
import { compararPatrimonio } from '../lib/patrimonio';

interface EstadoConsulta {
  isUninitialized: boolean;
  isError: boolean;
  currentData?: unknown;
}

/** Cargando los datos de sus argumentos actuales (al cambiar de mes no se enseñan los del anterior). */
const pendiente = (q: EstadoConsulta) => !q.isUninitialized && !q.isError && q.currentData === undefined;

/**
 * Inicio de un mes (`?mes=YYYY-MM`; sin parámetro, el mes en curso). Reglas: secciones 3, 4 y 7.
 * - Mes en curso: patrimonio a hoy frente a d' y el resumen de 1..hoy.
 * - Mes cerrado: patrimonio al último día frente al último día del mes anterior (sección 7,
 *   «Tarjeta de patrimonio de Inicio») y el resumen del mes completo.
 * Los periodos salen de `periodosComparacion` (la misma función que Estadísticas); las cifras, de
 * las RPC (nada de dinero calculado aquí). Con qué se compara el patrimonio lo explica su (i).
 * Prioridad móvil; el orden del código es el de móvil, en una columna:
 * cabecera («Inicio» a la izquierda y el selector de mes a la derecha), Patrimonio (sección 7), Resumen (Ingresos | Gasto neto | Balance, sección 3),
 * Evolución, Cuentas, Últimos movimientos (4), Objetivos (hasta 3) y el aviso de «Otros gastos».
 * Desde md: Últimos movimientos a la izquierda y, a la derecha, Cuentas y Objetivos (½ y ½; ⅔ y ⅓
 * desde xl). La derecha marca el alto; los movimientos que caben se calculan midiendo.
 * Escritorio (lg), solo con CSS (rejilla; el DOM es el mismo): cabecera con el saludo, el resumen
 * (centro desde xl; entre lg y xl, en su fila bajo la cabecera) y el selector; Patrimonio (con la
 * leyenda del gráfico) y Evolución en una sola tarjeta.
 * Volver de /objetivos: con `#objetivos` en la URL, cuando todo lo de encima ya ha cargado, se
 * desplaza a la sección de Objetivos (sirve para la flecha de volver y para el botón atrás).
 */
export default function PaginaInicio() {
  const t = useT('inicio');
  const { hoy } = useHoyUsuario();
  const tc = useT('common');
  // La pestaña se queda en «Hola · Kapital» (el saludo ya no se ve en la página).
  useTituloDocumento(t('titulo'));

  const cuentas = useListarCuentasQuery();
  const inicioDatos = cuentas.data ? inicioDeDatos(cuentas.data) : null;
  const seleccion = useMesSeleccionado(hoy, inicioDatos, !cuentas.isLoading);
  const { mes, enCurso, resuelto } = seleccion;
  const periodos = periodosComparacion(mes, hoy, inicioDatos);
  const mesAnterior = sumarMeses(mes, -1);

  const resumen = useInicioResumenQuery(resuelto ? periodos.actual : skipToken);
  const serie = useInicioSeriePatrimonioQuery(resuelto ? { desde: mes, hasta: finDeMes(mes), hoy } : skipToken);
  const serieAnterior = useInicioSeriePatrimonioQuery(
    resuelto ? { desde: mesAnterior, hasta: finDeMes(mesAnterior), hoy } : skipToken,
  );

  const datosResumen = resumen.currentData;
  const datosSerie = serie.currentData;
  const datosSerieAnterior = serieAnterior.currentData;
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

  const patrimonioCargando = !resuelto || cuentas.isLoading || pendiente(serie) || pendiente(serieAnterior);
  const patrimonioError = serie.isError || serieAnterior.isError;
  const resumenCargando = !resuelto || pendiente(resumen);
  const resumenError = resumen.isError;

  // Vuelta a Objetivos (#objetivos): cuando ya está todo lo de encima, y reajustando hasta que el
  // layout es estable (ver useVueltaAObjetivos).
  const progresoObjetivos = useInicioProgresoObjetivosQuery(hoy);
  const listo =
    !patrimonioCargando &&
    !resumenCargando &&
    (cuentasDesglose !== undefined || cuentas.isError || valoresCierre.isError) &&
    (progresoObjetivos.currentData !== undefined || progresoObjetivos.isError);
  useVueltaAObjetivos(listo);
  const reintentar = (...qs: { refetch: () => unknown; isUninitialized: boolean }[]) => () => {
    for (const q of qs) if (!q.isUninitialized) void q.refetch();
  };

  const cabecera = useResumenEnCabecera();

  return (
    <div
      ref={cabecera.refRejilla}
      className="flex flex-col gap-4 sm:gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center"
    >
      {/*
        Escritorio: la cabecera mide y se coloca como la de Estadísticas (rejilla 1fr · auto · 1fr):
        saludo a la izquierda, resumen en el centro y mes a la derecha, en la misma fila y con el
        mismo hueco hasta la primera tarjeta. Solo escritorio: el saludo.
      */}
      <SaludoInicio className="hidden lg:col-start-1 lg:row-start-1 lg:block" />

      {/*
        Móvil: «Inicio» a la izquierda (como el título de Movimientos y Estadísticas) y el mes a la
        derecha. Escritorio: el saludo hace de título (el h1 queda solo para lectores de pantalla) y
        el mes va a la derecha de la cabecera.
      */}
      <header className="flex items-center justify-between gap-3 lg:col-start-3 lg:row-start-1 lg:justify-end">
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight text-texto sm:text-3xl lg:sr-only">
          {tc('nav.inicio')}
        </h1>
        {/*
          Alto de la fila = el del selector Gastos/Ingresos/Balance (y el del resumen): mismas clases que
          SegmentedControl, invisible. Así la fila no cambia de alto si el resumen baja a otra fila.
        */}
        <span aria-hidden="true" className="invisible hidden w-0 overflow-hidden rounded-xl border border-borde p-1 lg:block">
          <span className="block py-1.5 text-sm">&nbsp;</span>
        </span>
        <div ref={cabecera.refMes} className="flex">
          <SelectorMes
            fino
            mes={mes}
            hoy={hoy}
            anterior={seleccion.anterior}
            siguiente={seleccion.siguiente}
            onElegir={seleccion.elegir}
          />
        </div>
      </header>

      {/*
        Escritorio (lg): Patrimonio y Evolución forman UNA tarjeta (la de Patrimonio sin borde inferior y
        la del gráfico pegada debajo, -mt-5 = el hueco de la rejilla), con el resumen ya en la cabecera.
      */}
      <div className="lg:col-span-full">
        {patrimonioCargando ? (
          <Esqueleto className="h-32" />
        ) : patrimonioError ? (
          <ErrorCarga onReintentar={reintentar(cuentas, serie, serieAnterior)} />
        ) : (
          <TarjetaPatrimonio
            hoy={hoy}
            mes={mes}
            patrimonioHoy={patrimonio.actual}
            patrimonioAnterior={patrimonio.anterior}
            leyenda={<LeyendaCapital mes={mes} hoy={hoy} />}
            className="lg:rounded-b-none lg:border-b-0 lg:shadow-none"
          />
        )}
      </div>

      {/*
        Resumen del mes. Móvil: justo bajo el patrimonio. Escritorio: en la cabecera, en el centro, si
        cabe; si no, en su propia fila bajo la cabecera, centrado (useResumenEnCabecera).
      */}
      <div
        ref={cabecera.refResumen}
        className={cx('lg:justify-self-center', cabecera.cabe ? 'lg:col-start-2 lg:row-start-1' : 'lg:col-span-full lg:row-start-2')}
      >
        {resumenCargando ? (
          <Esqueleto className="h-28 lg:h-16" />
        ) : resumenError || !datosResumen ? (
          <ErrorCarga onReintentar={reintentar(resumen)} />
        ) : (
          <ResumenMes hoy={hoy} mes={mes} resumenActual={datosResumen} />
        )}
      </div>

      {/* Cómo ha evolucionado el patrimonio. Escritorio: segunda mitad de la tarjeta de Patrimonio. */}
      <Card className="flex min-w-0 flex-col lg:col-span-full lg:-mt-5 lg:rounded-t-none lg:shadow-none">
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
            leyendaFueraEnEscritorio
          />
        )}
      </Card>

      {/*
        Desde md, dos columnas (½–½; ⅔–⅓ desde xl). Derecha: Cuentas y, debajo, Objetivos, con su alto
        natural: marcan el alto H. Izquierda: Últimos movimientos ocupa las dos filas, pero va en
        absoluto dentro de su celda (nunca influye en H) y ajusta cuántas filas caben.
        Móvil: una columna, Cuentas, Últimos movimientos y Objetivos.
      */}
      <div className="flex flex-col gap-4 sm:gap-5 md:grid md:grid-cols-2 md:items-start lg:col-span-full xl:grid-cols-3 [&>*]:min-w-0">
        <div className="md:col-start-2 md:row-start-1 xl:col-start-3">
          <TarjetaCuentas
            cuentas={cuentasDesglose}
            fecha={referencia}
            error={cuentas.isError || (!enCurso && valoresCierre.isError)}
            onReintentar={reintentar(cuentas, valoresCierre)}
          />
        </div>
        <div className="md:relative md:col-start-1 md:row-span-2 md:row-start-1 md:self-stretch xl:col-span-2">
          <UltimosMovimientos ajustarAlto />
        </div>
        {/* id: la vuelta desde /objetivos (#objetivos) se desplaza hasta aquí, por debajo de la cabecera fija. */}
        <div
          id={ID_OBJETIVOS}
          className="scroll-mt-[calc(var(--alto-header-movil)+env(safe-area-inset-top)+0.75rem)] md:col-start-2 md:row-start-2 lg:scroll-mt-3 xl:col-start-3"
        >
          <TarjetaObjetivos hoy={hoy} limite={3} />
        </div>
      </div>

      <AvisoOtrosGastos periodo={resuelto ? periodos.actual : undefined} className="lg:col-span-full" />
    </div>
  );
}
