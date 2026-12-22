import { Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { AlertTriangle, Clock } from 'lucide-react';
import { useListarCategoriasQuery, useListarCuentasQuery, useListarObjetivosQuery } from '@/shared/api/catalogos';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { CabeceraPagina } from '@/shared/layout';
import { formatearEuros } from '@/shared/lib/dinero';
import { fechaEnZona, finDeMes, formatearDiaMes, inicioDeMes, sumarMeses } from '@/shared/lib/fechas';
import { Button, Card, EmptyState, Spinner } from '@/shared/ui';
import { SelectorMes } from '@/features/inicio/components/SelectorMes';
import { useInicioResumenQuery } from '@/features/inicio/api/inicioApi';
import { useAnalisisObtenerQuery, type AnalisisDetalle } from '../api/analisisApi';
import { BotonGenerar } from '../components/BotonGenerar';
import { LineaPatrimonio } from '../components/LineaPatrimonio';
import { TarjetaCambios } from '../components/TarjetaCambios';
import { TarjetaMayoresMovimientos } from '../components/TarjetaMayoresMovimientos';
import { TarjetaObjetivosMes } from '../components/TarjetaObjetivosMes';
import { TarjetaPlan } from '../components/TarjetaPlan';
import { TarjetaResultado } from '../components/TarjetaResultado';
import { marca, TextoResaltado } from '../components/TextoResaltado';
import { useAhora } from '../hooks/useAhora';
import { useLocale } from '../hooks/useLocale';
import { useSondeoAnalisis } from '../hooks/useSondeoAnalisis';
import { accionAnalisis } from '../lib/acciones';
import { estadoPlan, gastoCambiado, itemsPlan, mesDelPlanActual, vecinosMes } from '../lib/analisisMes';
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

type Disposicion = 'una' | 'dos' | 'tres';

/** 1024 px y 1700 px (en rem, como los breakpoints de Tailwind). */
const DOS_COLUMNAS = '(min-width: 64rem)';
const TRES_COLUMNAS = '(min-width: 106.25rem)';

function suscribirAnchos(aviso: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const consultas = [window.matchMedia(DOS_COLUMNAS), window.matchMedia(TRES_COLUMNAS)];
  consultas.forEach((m) => m.addEventListener('change', aviso));
  return () => consultas.forEach((m) => m.removeEventListener('change', aviso));
}

function disposicionActual(): Disposicion {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'una';
  if (window.matchMedia(TRES_COLUMNAS).matches) return 'tres';
  return window.matchMedia(DOS_COLUMNAS).matches ? 'dos' : 'una';
}

/** Columnas según el ancho; sin matchMedia (tests), una. */
function useDisposicion(): Disposicion {
  return useSyncExternalStore(suscribirAnchos, disposicionActual, () => 'una');
}

/**
 * Columnas independientes (cada una, flex vertical con separación fija): ninguna fila se comparte
 * entre columnas y todas las tarjetas tienen su alto natural, salvo Mayores movimientos, que es la
 * única que absorbe el sobrante (pinta tantas filas como caben). Cada tarjeta está una sola vez en el
 * DOM y su orden es el visual (teclado incluido).
 * - Menos de 1024 px: resultado, objetivos, qué cambió, plan, movimientos, patrimonio.
 * - 1024–1699 px: qué cambió, objetivos y patrimonio | plan y movimientos.
 * - Desde 1700 px, plan en curso con 3 o más objetivos: qué cambió y patrimonio | movimientos y
 *   objetivos | plan. Si el plan terminó o tiene menos de 3: qué cambió y patrimonio | objetivos y
 *   plan | movimientos.
 */
function columnasDe(
  disposicion: Exclude<Disposicion, 'una'>,
  planLargo: boolean,
  t: { cambios: ReactNode; objetivos: ReactNode; plan: ReactNode | null; movimientos: ReactNode; patrimonio: ReactNode },
): ReactNode[][] {
  if (disposicion === 'dos') {
    return [[t.cambios, t.objetivos, t.patrimonio], t.plan === null ? [t.movimientos] : [t.plan, t.movimientos]];
  }
  if (t.plan !== null && planLargo) return [[t.cambios, t.patrimonio], [t.movimientos, t.objetivos], [t.plan]];
  return [[t.cambios, t.patrimonio], t.plan === null ? [t.objetivos] : [t.objetivos, t.plan], [t.movimientos]];
}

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
  const disposicion = useDisposicion();
  const cambios = <TarjetaCambios datos={datos} frases={contenido.cambios[idioma]} />;
  const objetivosMes = <TarjetaObjetivosMes mes={mes} objetivos={datos.objetivos} completos={disposicion !== 'una'} />;
  const tarjetaPlan = conPlan ? (
    <TarjetaPlan mes={mes} propuestas={contenido.plan} categoriasMes={datos.categorias} balance={datos.resumen.balance} estado={plan} hoy={hoy} />
  ) : null;
  const movimientos = <TarjetaMayoresMovimientos mes={mes} ajustar={disposicion !== 'una'} />;
  const patrimonio = <LineaPatrimonio variacion={datos.variacion} abierta={disposicion !== 'una'} />;
  // Objetivos del plan en curso (propuestas, aceptados y el ahorro activo), como los pinta TarjetaPlan.
  const categorias = useListarCategoriasQuery();
  const objetivosPlan = itemsPlan(
    contenido.plan,
    objetivos.data ?? [],
    mesPlan,
    (nombre) => (categorias.data ?? []).find((c) => c.tipo === 'gasto' && c.nombre === nombre)?.id ?? null,
    (id) => (categorias.data ?? []).find((c) => c.id === id)?.nombre ?? null,
    { conAhorroActivo: plan === 'editable' },
  ).length;
  const columnas =
    disposicion === 'una'
      ? []
      : columnasDe(disposicion, plan === 'editable' && objetivosPlan >= 3, { cambios, objetivos: objetivosMes, plan: tarjetaPlan, movimientos, patrimonio });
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

      <div data-testid="rejilla-analisis" className="flex flex-col gap-4 sm:gap-5">
        <TarjetaResultado datos={datos} meses={meses} />
        {disposicion === 'una' ? (
          <>
            {objetivosMes}
            {cambios}
            {tarjetaPlan}
            {movimientos}
            {patrimonio}
          </>
        ) : (
          <div
            className="grid gap-5"
            style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr))` }}
          >
            {columnas.map((col, n) => (
              <div key={n} data-testid="columna-analisis" className="flex min-w-0 flex-col gap-5">
                {col.map((tarjeta, i) => (
                  <Fragment key={i}>{tarjeta}</Fragment>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {!cambiado && <div className="flex justify-end">{regenerar(true)}</div>}
    </div>
  );
}
