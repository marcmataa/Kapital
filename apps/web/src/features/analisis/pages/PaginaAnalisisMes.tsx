import type { CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { AlertTriangle, Clock } from 'lucide-react';
import { useListarCuentasQuery, useListarObjetivosQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { CabeceraPagina } from '@/shared/layout';
import { formatearEuros } from '@/shared/lib/dinero';
import { fechaEnZona, finDeMes, formatearDiaMes, inicioDeMes, sumarMeses } from '@/shared/lib/fechas';
import { Button, Card, EmptyState, Spinner } from '@/shared/ui';
import { SelectorMes } from '@/features/inicio/components/SelectorMes';
import { useInicioResumenQuery } from '@/features/inicio/api/inicioApi';
import { cx } from '@/shared/lib/cx';
import { useAnalisisObtenerQuery, type AnalisisDetalle } from '../api/analisisApi';
import { BotonGenerar } from '../components/BotonGenerar';
import { LineaPatrimonio } from '../components/LineaPatrimonio';
import { TarjetaCambios } from '../components/TarjetaCambios';
import { TarjetaMayoresGastos } from '../components/TarjetaMayoresGastos';
import { TarjetaObjetivosMes } from '../components/TarjetaObjetivosMes';
import { TarjetaPlan } from '../components/TarjetaPlan';
import { TarjetaResultado } from '../components/TarjetaResultado';
import { marca, TextoResaltado } from '../components/TextoResaltado';
import { useAhora } from '../hooks/useAhora';
import { useLocale } from '../hooks/useLocale';
import { useSondeoAnalisis } from '../hooks/useSondeoAnalisis';
import { accionAnalisis } from '../lib/acciones';
import { estadoPlan, gastoCambiado, mesDelPlanActual, vecinosMes } from '../lib/analisisMes';
import { diaMes, diaMesLargo, mesEnFrase } from '../lib/formato';
import { esGenerable, inicioDeDatos, mesDeRuta, rutaDeMes } from '../lib/meses';
import type { ContenidoAnalisis, DatosAnalisis } from '../schemas/esquemas';

export default function PaginaAnalisisMes() {
  const t = useT('analisis');
  const { mes: parametro } = useParams();
  const mes = mesDeRuta(parametro);
  if (mes === null) {
    return (
      <>
        <CabeceraPagina titulo={t('titulo')} />
        <Card>
          <EmptyState titulo={t('detalle.mesInvalido')} />
        </Card>
      </>
    );
  }
  return <DetalleMes key={mes} mes={mes} />;
}

function DetalleMes({ mes }: { mes: string }) {
  const t = useT('analisis');
  const tc = useT('common');
  const { idioma } = useIdioma();
  const locale = useLocale();
  const navigate = useNavigate();
  const { hoy, zona } = useHoyUsuario();
  const cuentas = useListarCuentasQuery();
  const inicioDatos = cuentas.data ? inicioDeDatos(cuentas.data) : null;
  const vecinos = vecinosMes(mes, hoy, inicioDatos);
  const ahora = useAhora();

  // Primero sin sondeo; si la fila está pendiente o generando (y no atascada), se sondea cada 5 s (máx. ~2 min).
  const consultaInicial = useAnalisisObtenerQuery(mes);
  const enProceso = consultaInicial.data ? accionAnalisis(consultaInicial.data, ahora) === 'esperar' : false;
  const sondeo = useSondeoAnalisis(enProceso, () => void consultaInicial.refetch());
  const consulta = useAnalisisObtenerQuery(mes, { pollingInterval: sondeo.intervalo, skipPollingIfUnfocused: false });
  const { data: analisis, isLoading, isError, refetch } = consulta;

  // «Generado el 1 dic. El de diciembre estará listo el 1 de enero.»
  const mesActual = inicioDeMes(hoy);
  const generado =
    analisis?.generado_at != null
      ? `${t('cabecera.generado', { fecha: formatearDiaMes(fechaEnZona(new Date(analisis.generado_at), zona), locale) })} `
      : '';
  const descripcion = `${generado}${t('cabecera.proximo', { mes: mesEnFrase(mesActual, locale), fecha: diaMesLargo(sumarMeses(mesActual, 1), locale) })}`;

  let cuerpo;
  let listo = false;
  if (isLoading) {
    cuerpo = (
      <div className="flex justify-center py-10">
        <Spinner tamano="lg" />
      </div>
    );
  } else if (isError && analisis === undefined) {
    cuerpo = (
      <Card>
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{tc('error.generico')}</span>
          <Button variante="secundario" tamano="sm" onClick={() => void refetch()}>
            {tc('accion.reintentar')}
          </Button>
        </div>
      </Card>
    );
  } else if (analisis === null || analisis === undefined) {
    cuerpo = <SinAnalisis mes={mes} hoy={hoy} inicioDatos={inicioDatos} cargandoCuentas={cuentas.isLoading} />;
  } else if (analisis.estado !== 'listo' && accionAnalisis(analisis, ahora) === 'reintentar') {
    // Falló (quedan reintentos) o lleva más de 15 min atascado: «Reintentar» no consume la regeneración.
    cuerpo = (
      <Card>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <p role="status" className="text-texto">
            {analisis.estado === 'error' ? t('detalle.errorEstado') : t('detalle.atascado')}
          </p>
          <BotonGenerar mes={mes} modo="reintentar" />
        </div>
      </Card>
    );
  } else if (analisis.estado === 'pendiente' || analisis.estado === 'generando') {
    cuerpo = (
      <Card>
        <div className="flex flex-col items-center gap-3 py-8 text-center" aria-live="polite">
          {sondeo.agotado ? (
            <>
              <Clock aria-hidden="true" className="size-8 text-apagado" />
              <p className="text-texto">{t('detalle.tardando')}</p>
              <Button variante="secundario" tamano="sm" onClick={() => { sondeo.reiniciar(); void refetch(); }}>
                {t('detalle.comprobar')}
              </Button>
            </>
          ) : (
            <>
              <Spinner tamano="lg" />
              <p className="text-texto">{t('detalle.generando')}</p>
            </>
          )}
        </div>
      </Card>
    );
  } else if (analisis.estado === 'error') {
    cuerpo = (
      <Card>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <p role="status" className="text-texto">{t('detalle.sinReintentos')}</p>
        </div>
      </Card>
    );
  } else if (analisis.invalido || analisis.datos === null || analisis.contenido === null) {
    cuerpo = (
      <Card>
        <p role="alert" className="py-6 text-center text-texto">{t('detalle.invalido')}</p>
      </Card>
    );
  } else {
    listo = true;
    cuerpo = (
      <AnalisisListo
        analisis={analisis}
        datos={analisis.datos}
        contenido={analisis.contenido}
        idioma={idioma}
        hoy={hoy}
        inicioDatos={inicioDatos}
      />
    );
  }

  // El plan del mes en curso se edita aunque su análisis no esté generado: solo objetivos propios.
  const planSinAnalisis = !listo && !isLoading && mes === mesDelPlanActual(hoy);

  return (
    <>
      {/* Título y selector en la misma línea también en móvil: la descripción va debajo. */}
      <CabeceraPagina
        titulo={t('titulo')}
        compacta
        acciones={
          <SelectorMes
            fino
            mes={mes}
            hoy={hoy}
            anterior={vecinos.anterior}
            siguiente={vecinos.siguiente}
            onElegir={(m) => void navigate(rutaDeMes(m), { replace: true })}
          />
        }
      />
      <p className="mt-1 mb-6 text-sm text-apagado">{descripcion}</p>
      {cuerpo}
      {planSinAnalisis && (
        <TarjetaPlan mes={mes} propuestas={[]} categoriasMes={[]} balance={null} estado="editable" hoy={hoy} className="mt-4 sm:mt-5" />
      )}
    </>
  );
}

function SinAnalisis({
  mes,
  hoy,
  inicioDatos,
  cargandoCuentas,
}: {
  mes: string;
  hoy: string;
  inicioDatos: string | null;
  cargandoCuentas: boolean;
}) {
  const t = useT('analisis');
  const locale = useLocale();
  if (cargandoCuentas) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (mes === inicioDeMes(hoy)) {
    return (
      <Card>
        <EmptyState
          titulo={t('detalle.enCurso', { fecha: diaMes(sumarMeses(mes, 1), locale) })}
          icono={<Clock className="size-6" />}
        />
      </Card>
    );
  }
  if (esGenerable(mes, hoy, inicioDatos)) {
    return (
      <Card>
        <EmptyState
          titulo={t('detalle.sinGenerar')}
          descripcion={t('detalle.sinGenerarDescripcion')}
          accion={<BotonGenerar mes={mes} modo="primera" />}
        />
      </Card>
    );
  }
  return (
    <Card>
      <EmptyState titulo={t('detalle.noDisponible')} />
    </Card>
  );
}

/**
 * Rejilla por columnas (cada una es una pila de tarjetas: solo la última se estira, así no quedan
 * huecos dentro de las demás y las columnas acaban igualadas).
 * - Menos de 1024 px: una columna; las pilas desaparecen (display: contents) y `order` da el orden
 *   resultado, objetivos, qué cambió, plan, mayores gastos, patrimonio.
 * - 1024–1699 px: dos columnas: qué cambió y plan | mayores gastos y objetivos.
 * - Desde 1700 px: tres: qué cambió | mayores gastos y objetivos | plan.
 */
function rejilla(conPlan: boolean): CSSProperties {
  const filas = (cols: string[][]) => cols.map((f) => `'${f.join(' ')}'`).join(' ');
  const ancho = (n: number) => `repeat(${n}, minmax(0, 1fr))`;
  const n3 = conPlan ? 3 : 2;
  return {
    '--cols-2': ancho(2),
    '--cols-3': ancho(n3),
    '--areas-2': conPlan
      ? filas([['re', 're'], ['c1', 'c2'], ['c3', 'c2'], ['pa', 'pa']])
      : filas([['re', 're'], ['c1', 'c2'], ['pa', 'pa']]),
    '--filas-2': conPlan ? 'auto auto 1fr auto' : 'auto 1fr auto',
    '--areas-3': filas([
      Array<string>(n3).fill('re'),
      conPlan ? ['c1', 'c2', 'c3'] : ['c1', 'c2'],
      Array<string>(n3).fill('pa'),
    ]),
    '--filas-3': 'auto 1fr auto',
  } as CSSProperties;
}

/** Pila de una columna desde 1024 px; en móvil, sus tarjetas pasan a la columna única. */
const PILA = 'contents lg:flex lg:flex-col lg:gap-5 lg:[&>*:last-child]:flex-1';

function AnalisisListo({
  analisis,
  datos,
  contenido,
  idioma,
  hoy,
  inicioDatos,
}: {
  analisis: AnalisisDetalle;
  datos: DatosAnalisis;
  contenido: ContenidoAnalisis;
  idioma: 'es' | 'en' | 'ca';
  hoy: string;
  inicioDatos: string | null;
}) {
  const t = useT('analisis');
  const locale = useLocale();
  const mes = datos.mes;
  const mesPlan = sumarMeses(mes, 1);
  const objetivos = useListarObjetivosQuery();

  // Gasto neto de hoy del mes analizado: si difiere del guardado, se avisa (y se puede regenerar).
  const vivo = useInicioResumenQuery({ desde: mes, hasta: finDeMes(mes) });
  const cambiado = gastoCambiado(datos.resumen.gastos_netos, vivo.data?.gastos_netos);

  // Balance mes a mes: el mes analizado y el anterior, del snapshot; el de dos meses antes, de hoy.
  const hace2 = sumarMeses(mes, -2);
  const conHace2 = datos.resumen_mes_anterior !== null && inicioDatos !== null && hace2 >= inicioDeMes(inicioDatos);
  const resumenHace2 = useInicioResumenQuery(conHace2 ? { desde: hace2, hasta: finDeMes(hace2) } : skipToken);
  const meses = [
    ...(conHace2 && resumenHace2.data ? [{ mes: hace2, balance: resumenHace2.data.balance }] : []),
    ...(datos.resumen_mes_anterior ? [{ mes: sumarMeses(mes, -1), balance: datos.resumen_mes_anterior.balance }] : []),
    { mes, balance: datos.resumen.balance },
  ];

  const plan = estadoPlan(mes, hoy);
  const conPlan = plan === 'editable' || contenido.plan.length > 0 || (objetivos.data ?? []).some((o) => o.mes_plan === mesPlan);
  const regenerar = (discreto: boolean) => (
    <BotonGenerar mes={mes} modo="regenerar" regeneraciones={analisis.regeneraciones} discreto={discreto} />
  );
  const euros = (v: string) => formatearEuros(v, locale);

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {cambiado && vivo.data && (
        <div
          role="status"
          data-testid="aviso-cambios"
          className="flex flex-col gap-3 rounded-2xl border border-aviso-borde bg-aviso-suave px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-start gap-3 text-sm text-apagado">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-aviso" />
            <span>
              <span className="font-medium text-texto">{t('aviso.titulo', { mes: mesEnFrase(mes, locale) })}</span>{' '}
              <TextoResaltado
                texto={t('aviso.detalle', { antes: marca('antes'), ahora: marca('ahora') })}
                valores={{
                  antes: { texto: euros(datos.resumen.gastos_netos), clase: 'font-normal' },
                  ahora: { texto: euros(vivo.data.gastos_netos), clase: 'font-normal' },
                }}
              />
            </span>
          </p>
          <div className="shrink-0 [&_button]:w-full sm:[&_button]:w-auto">{regenerar(false)}</div>
        </div>
      )}
      {analisis.mes_incompleto && (
        <p role="note" className="flex items-start gap-2 text-sm text-apagado">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-aviso" />
          {t('detalle.mesIncompleto')}
        </p>
      )}

      <div
        data-testid="rejilla-analisis"
        style={rejilla(conPlan)}
        className="flex flex-col gap-4 sm:gap-5 lg:grid lg:[grid-template-areas:var(--areas-2)] lg:[grid-template-columns:var(--cols-2)] lg:[grid-template-rows:var(--filas-2)] min-[106.25rem]:[grid-template-areas:var(--areas-3)] min-[106.25rem]:[grid-template-columns:var(--cols-3)] min-[106.25rem]:[grid-template-rows:var(--filas-3)] [&>*]:min-w-0"
      >
        <TarjetaResultado datos={datos} meses={meses} className="max-lg:order-1 lg:[grid-area:re]" />
        <div className={cx(PILA, 'lg:[grid-area:c1]')}>
          <TarjetaCambios datos={datos} frases={contenido.cambios[idioma]} className="max-lg:order-3" />
        </div>
        <div className={cx(PILA, 'lg:[grid-area:c2]')}>
          <TarjetaMayoresGastos mes={mes} className="max-lg:order-5" />
          <TarjetaObjetivosMes mes={mes} objetivos={datos.objetivos} className="max-lg:order-2" />
        </div>
        {conPlan && (
          <div className={cx(PILA, 'lg:[grid-area:c3]')}>
            <TarjetaPlan
              mes={mes}
              propuestas={contenido.plan}
              categoriasMes={datos.categorias}
              balance={datos.resumen.balance}
              estado={plan}
              hoy={hoy}
              className="max-lg:order-4"
            />
          </div>
        )}
        <LineaPatrimonio variacion={datos.variacion} className="max-lg:order-6 lg:[grid-area:pa]" />
      </div>

      {!cambiado && <div className="flex justify-end">{regenerar(true)}</div>}
    </div>
  );
}
