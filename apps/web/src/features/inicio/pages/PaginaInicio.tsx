import { skipToken } from '@reduxjs/toolkit/query';
import { useListarCuentasQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useT } from '@/shared/i18n';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { inicioDeDatos, periodosComparacion } from '@/shared/lib/periodos';
import { useTituloDocumento } from '@/shared/layout';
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
 * Prioridad móvil. Orden:
 * 1. Cabecera: «Inicio» a la izquierda y el selector de mes a la derecha.
 * 2. Patrimonio (sección 7).
 * 3. Resumen del mes: Ingresos | Gasto neto | Balance (sección 3), en una tarjeta baja.
 * 4. «Evolución de tu capital» (serie diaria).
 * 5. «Cuentas y efectivo»: hasta 6 posiciones (una para el Efectivo) y «Ver todas las cuentas».
 * 6. Objetivos (progreso_objetivos, siempre del mes en curso): hasta 3, con alta, edición y
 *    borrado, y «Ver todos los objetivos».
 * 7. Aviso si «Otros gastos» pasa del 20 % (peso_otros_gastos).
 * 8. Los 4 últimos movimientos.
 * El DOM sigue el orden de escritorio: en móvil, el contenedor de patrimonio y gráfico es
 * `display: contents` y `order` coloca el resumen entre los dos (max-lg:order-1 / order-2).
 * Escritorio (lg, donde aparece el sidebar), solo con CSS (rejilla; el DOM es el mismo):
 * - Cabecera: «Hola, {nombre}» y «Datos hasta el …» a la izquierda, el resumen del mes en el
 *   centro (desde xl; entre lg y xl no cabe en la fila y va justo debajo, a todo el ancho) y el
 *   selector con «Recargar» a la derecha. El resumen no se repite más abajo.
 * - Una sola tarjeta con el patrimonio (leyenda del gráfico a la derecha) y, tras un separador, el
 *   gráfico. Debajo, el resto como siempre.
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

  return (
    <div className="flex flex-col gap-4 sm:gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {/* Solo escritorio: saludo y hasta qué día son los datos (la fecha de «Patrimonio a …»). */}
      <SaludoInicio fecha={referencia} className="hidden lg:col-start-1 lg:row-start-1 lg:block" />

      {/*
        Móvil: «Inicio» a la izquierda (como el título de Movimientos y Estadísticas) y el mes a la
        derecha. Escritorio: el saludo hace de título (el h1 queda solo para lectores de pantalla) y
        el mes va a la derecha de la cabecera.
      */}
      <header className="flex min-h-11 items-center justify-between gap-3 lg:col-start-2 lg:row-start-1 lg:justify-end xl:col-start-3">
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight text-texto sm:text-3xl lg:sr-only">
          {tc('nav.inicio')}
        </h1>
        <SelectorMes
          fino
          mes={mes}
          hoy={hoy}
          anterior={seleccion.anterior}
          siguiente={seleccion.siguiente}
          onElegir={seleccion.elegir}
        />
      </header>

      {/*
        Escritorio: UNA tarjeta con el patrimonio y, tras un separador, el gráfico. Móvil: dos
        tarjetas sueltas (contents), con el resumen del mes entre ellas (order).
      */}
      <div className="contents lg:col-span-full lg:flex lg:flex-col lg:gap-0 lg:rounded-2xl lg:border lg:border-borde lg:bg-superficie lg:p-5 lg:shadow-tarjeta">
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
            className="lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:pb-5 lg:shadow-none"
          />
        )}

        {/* Justo bajo el patrimonio, cómo ha evolucionado (a todo el ancho). */}
        <Card className="flex min-w-0 flex-col max-lg:order-2 lg:rounded-none lg:border-0 lg:border-t lg:bg-transparent lg:p-0 lg:pt-5 lg:shadow-none">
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
      </div>

      <div className="max-lg:order-2 lg:col-span-full">
        <TarjetaCuentas
          cuentas={cuentasDesglose}
          fecha={referencia}
          error={cuentas.isError || (!enCurso && valoresCierre.isError)}
          onReintentar={reintentar(cuentas, valoresCierre)}
        />
      </div>

      {/*
        Resumen del mes. Móvil: justo bajo el patrimonio, antes del gráfico (order-1). Escritorio: en la cabecera
        (centro desde xl; entre lg y xl, en su propia fila bajo la cabecera, centrado).
      */}
      <div className="max-lg:order-1 lg:col-span-full lg:row-start-2 lg:w-full lg:max-w-md lg:justify-self-center xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:w-[24rem]">
        {resumenCargando ? (
          <Esqueleto className="h-28 lg:h-16" />
        ) : resumenError || !datosResumen ? (
          <ErrorCarga onReintentar={reintentar(resumen)} />
        ) : (
          <ResumenMes hoy={hoy} mes={mes} resumenActual={datosResumen} />
        )}
      </div>

      {/* id: la vuelta desde /objetivos (#objetivos) se desplaza hasta aquí, por debajo de la cabecera fija. */}
      <div
        id={ID_OBJETIVOS}
        className="scroll-mt-[calc(var(--alto-header-movil)+env(safe-area-inset-top)+0.75rem)] max-lg:order-2 lg:col-span-full lg:scroll-mt-3"
      >
        <TarjetaObjetivos hoy={hoy} limite={3} />
      </div>

      <AvisoOtrosGastos periodo={resuelto ? periodos.actual : undefined} className="max-lg:order-2 lg:col-span-full" />

      <div className="max-lg:order-2 lg:col-span-full">
        <UltimosMovimientos />
      </div>
    </div>
  );
}
