import { skipToken } from '@reduxjs/toolkit/query';
import { useListarCuentasQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useT } from '@/shared/i18n';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { inicioDeDatos, periodosComparacion } from '@/shared/lib/periodos';
import { useTituloDocumento } from '@/shared/layout';
import { BotonRecargar } from '@/shared/layout/CabeceraPagina';
import { Card } from '@/shared/ui';
import {
  useInicioResumenQuery,
  useInicioSeriePatrimonioQuery,
  useInicioValoresCuentasQuery,
} from '../api/inicioApi';
import { AvisoOtrosGastos } from '../components/AvisoOtrosGastos';
import { ErrorCarga, Esqueleto } from '../components/Estados';
import { GraficoCapital } from '../components/GraficoCapital';
import { SelectorMes } from '../components/SelectorMes';
import { ResumenMes } from '../components/ResumenMes';
import { TarjetaCuentas } from '../components/TarjetaCuentas';
import { TarjetaObjetivos } from '../components/TarjetaObjetivos';
import { TarjetaPatrimonio } from '../components/TarjetaPatrimonio';
import { UltimosMovimientos } from '../components/UltimosMovimientos';
import { useMesSeleccionado } from '../hooks/useMesSeleccionado';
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
 * 1. Selector de mes, centrado en la pantalla («Recargar» a la derecha, fuera del flujo).
 * 2. Patrimonio (sección 7) y, justo debajo, 3. «Evolución de tu capital» (serie diaria).
 * 4. «Cuentas y efectivo»: hasta 6 posiciones (una para el Efectivo) y «Ver todas las cuentas».
 * 5. Resumen del mes: Ingresos | Gasto neto | Balance (sección 3), en una tarjeta baja.
 * 6. Objetivos (progreso_objetivos, siempre del mes en curso): hasta 3, con alta, edición y
 *    borrado, y «Ver todos los objetivos».
 * 7. Aviso si «Otros gastos» pasa del 20 % (peso_otros_gastos).
 * 8. Los 4 últimos movimientos.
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
  const reintentar = (...qs: { refetch: () => unknown; isUninitialized: boolean }[]) => () => {
    for (const q of qs) if (!q.isUninitialized) void q.refetch();
  };

  return (
    <>
      {/*
        El mes, centrado respecto a la pantalla: «Recargar» va en posición absoluta a la derecha y
        no le quita sitio. Las flechas deshabilitadas siguen ocupando su espacio.
      */}
      <header className="relative mb-4 flex min-h-11 items-center justify-center sm:mb-5">
        <h1 className="sr-only">{tc('nav.inicio')}</h1>
        <SelectorMes
          fino
          mes={mes}
          anterior={seleccion.anterior}
          siguiente={seleccion.siguiente}
          onElegir={seleccion.elegir}
        />
        <div className="absolute inset-y-0 right-0 flex items-center">
          <BotonRecargar />
        </div>
      </header>

      <div className="flex flex-col gap-4 sm:gap-5">
        {patrimonioCargando ? (
          <Esqueleto className="h-32" />
        ) : patrimonioError ? (
          <ErrorCarga onReintentar={reintentar(cuentas, serie, serieAnterior)} />
        ) : (
          <TarjetaPatrimonio hoy={hoy} mes={mes} patrimonioHoy={patrimonio.actual} patrimonioAnterior={patrimonio.anterior} />
        )}

        {/* Justo bajo el patrimonio, cómo ha evolucionado (a todo el ancho). */}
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

        <TarjetaCuentas
          cuentas={cuentasDesglose}
          fecha={referencia}
          error={cuentas.isError || (!enCurso && valoresCierre.isError)}
          onReintentar={reintentar(cuentas, valoresCierre)}
        />

        {resumenCargando ? (
          <Esqueleto className="h-28" />
        ) : resumenError || !datosResumen ? (
          <ErrorCarga onReintentar={reintentar(resumen)} />
        ) : (
          <ResumenMes hoy={hoy} mes={mes} resumenActual={datosResumen} />
        )}

        <TarjetaObjetivos hoy={hoy} limite={3} />

        <AvisoOtrosGastos periodo={resuelto ? periodos.actual : undefined} />

        <UltimosMovimientos />
      </div>
    </>
  );
}
