import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { CabeceraPagina } from '@/shared/layout';
import { cx } from '@/shared/lib/cx';
import { formatearEuros } from '@/shared/lib/dinero';
import { formatearFecha } from '@/shared/lib/fechas';
import { Button, EmptyState, Sheet, Spinner, clasesBoton } from '@/shared/ui';
import { useMovimientosListarInfiniteQuery, useMovimientosObtenerQuery } from '../api/movimientosApi';
import { useMovimientosSubtotalesDiaQuery, useMovimientosTotalesTipoQuery } from '../api/sqlApi';
import { AvisoRevision } from '../components/AvisoRevision';
import { ChipsTipo } from '../components/ChipsTipo';
import { ConciliacionGastosNetos } from '../components/ConciliacionGastosNetos';
import { DetalleMovimiento } from '../components/DetalleMovimiento';
import { FiltrosActivos } from '../components/FiltrosActivos';
import { CONSULTA_ESCRITORIO, FilaMovimiento } from '../components/FilaMovimiento';
import { NuevoMovimiento } from '../components/NuevoMovimiento';
import { PanelFiltros } from '../components/PanelFiltros';
import { ResumenFiltro } from '../components/ResumenFiltro';
import { useCatalogos } from '../hooks/useCatalogos';
import {
  FILTROS_VACIOS,
  contarFiltrosPanel,
  filtrosAParams,
  filtrosDesdeParams,
  normalizarFiltros,
  type Filtros,
} from '../lib/filtros';
import { agruparPorDia, tituloDia } from '../lib/presentacion';
import { recordarLista } from '../lib/rutaLista';
import { esUuid } from '../lib/tipos';

const ESPERA_BUSQUEDA_MS = 300;
const SIN_PARAMS = new URLSearchParams();

function esEscritorio(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_ESCRITORIO).matches;
}

export default function PaginaMovimientos() {
  const t = useT('movimientos');
  const tc = useT('common');
  const { locale } = useIdioma();
  const { hoy } = useHoyUsuario();
  const [params, setParams] = useSearchParams();
  const filtros = useMemo(() => filtrosDesdeParams(params), [params]);
  const consulta = useMemo(() => normalizarFiltros(filtros), [filtros]);
  const sel = params.get('sel');
  const seleccionado = esUuid(sel) ? sel : null;
  const catalogos = useCatalogos();
  // El detalle y los formularios vuelven a esta lista con sus filtros.
  useEffect(() => recordarLista(params), [params]);

  const lista = useMovimientosListarInfiniteQuery(consulta);
  const movimientos = useMemo(() => lista.data?.pages.flatMap((p) => p.filas) ?? [], [lista.data]);
  const grupos = useMemo(() => agruparPorDia(movimientos), [movimientos]);

  // Chips: número y total de cada tipo (SQL), con todos los filtros salvo el de tipo.
  const consultaSinTipo = useMemo(() => ({ ...consulta, tipo: null }), [consulta]);
  const totales = useMovimientosTotalesTipoQuery(consultaSinTipo);

  // Subtotal de cada día (SQL), solo de los días ya cargados: desde el más antiguo de la lista.
  const masAntigua = movimientos[movimientos.length - 1]?.fecha ?? null;
  const consultaDias = useMemo(
    () => ({ ...consulta, desde: consulta.desde !== null && masAntigua !== null && consulta.desde > masAntigua ? consulta.desde : masAntigua }),
    [consulta, masAntigua],
  );
  const subtotales = useMovimientosSubtotalesDiaQuery(consultaDias, { skip: masAntigua === null });
  const balancePorDia = useMemo(
    () => new Map((subtotales.data ?? []).map((d) => [d.fecha, d.balance])),
    [subtotales.data],
  );
  // Movimientos de cada día según SQL: si la página corta a mitad de un día, su subtotal incluye
  // filas aún no cargadas y se avisa debajo (auditoría F09: «13 oct · +117,13 €» sobre una fila de −10 €).
  const nPorDia = useMemo(() => new Map((subtotales.data ?? []).map((d) => [d.fecha, d.n])), [subtotales.data]);

  // De qué periodo son los totales de los chips.
  const fechaCorta = (v: string) => formatearFecha(v, locale, 'corta');
  const periodoTotales =
    consulta.desde !== null && consulta.hasta !== null
      ? t('chips.periodoRango', { desde: fechaCorta(consulta.desde), hasta: fechaCorta(consulta.hasta) })
      : consulta.desde !== null
        ? t('chips.periodoDesde', { desde: fechaCorta(consulta.desde) })
        : consulta.hasta !== null
          ? t('chips.periodoHasta', { hasta: fechaCorta(consulta.hasta) })
          : t('chips.periodoTodo');
  // Los totales de los chips y de cada día son por fecha real (sección 8): una devolución cuenta
  // el día del abono, no el de su compra (S4-01).
  const periodoChips = `${periodoTotales} · ${t('lista.porFechaReal')}`;

  // Destino del KPI «Gastos netos» de Inicio (solo fechas): los dos criterios conciliados (S4-02).
  const periodoConciliable =
    consulta.desde !== null &&
    consulta.hasta !== null &&
    consulta.tipo === null &&
    consulta.q === '' &&
    consulta.categoria === null &&
    consulta.metodo === null &&
    consulta.cuenta === null
      ? { desde: consulta.desde, hasta: consulta.hasta }
      : null;

  // Detalle del panel lateral: de la lista si ya está cargado; si no (enlace compartido), se pide.
  const enLista = movimientos.find((m) => m.id === seleccionado);
  const suelto = useMovimientosObtenerQuery(seleccionado ?? '', { skip: seleccionado === null || enLista !== undefined });
  const detalle = enLista ?? suelto.data ?? null;

  const actualizar = (cambios: Partial<Filtros>, opciones: { replace?: boolean } = {}) => {
    setParams((prev) => filtrosAParams({ ...filtrosDesdeParams(prev), ...cambios }, prev), opciones);
  };

  const seleccionar = (id: string | null) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (id === null) p.delete('sel');
        else p.set('sel', id);
        return p;
      },
      { replace: true },
    );
  };

  // Búsqueda: se escribe en la URL tras una pausa (sin una entrada de historial por tecla).
  const [busqueda, setBusqueda] = useState(filtros.q);
  const [qUrl, setQUrl] = useState(filtros.q);
  if (qUrl !== filtros.q) {
    // La URL cambió desde fuera (atrás/adelante, «Quitar filtros»): el campo la sigue.
    setQUrl(filtros.q);
    setBusqueda(filtros.q);
  }
  useEffect(() => {
    if (busqueda === filtros.q) return;
    const id = window.setTimeout(() => {
      setParams((prev) => filtrosAParams({ ...filtrosDesdeParams(prev), q: busqueda }, prev), { replace: true });
    }, ESPERA_BUSQUEDA_MS);
    return () => window.clearTimeout(id);
  }, [busqueda, filtros.q, setParams]);

  // Filtros: panel en línea en escritorio, hoja en móvil (se decide al pulsar, no al pintar).
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const abrirFiltros = () => {
    if (esEscritorio()) setPanelAbierto((v) => !v);
    else setHojaAbierta(true);
  };
  const nFiltros = contarFiltrosPanel(filtros);
  const hayFiltros = nFiltros > 0 || filtros.tipo !== null || consulta.q !== '';
  const soloTipoAjuste = filtros.tipo === 'ajuste' && nFiltros === 0 && consulta.q === '';
  const clavePanel = filtrosAParams(filtros).toString();

  const aplicarPanel = (cambios: Pick<Filtros, 'desde' | 'hasta' | 'categoria' | 'metodo' | 'cuenta'>) => {
    actualizar(cambios);
    setHojaAbierta(false);
    setPanelAbierto(false);
  };

  // Nuevo movimiento en escritorio: modal sobre la lista (no se pierde la lista ni los filtros).
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const abrirNuevo = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !esEscritorio()) return;
    e.preventDefault();
    setNuevoAbierto(true);
  };

  const hrefDetalle = (id: string) => `/movimientos/${id}`;

  let contenido;
  if (lista.isLoading || catalogos.cargando) {
    contenido = (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  } else if (lista.isError) {
    contenido = (
      <EmptyState
        titulo={t('lista.error')}
        accion={
          <Button variante="secundario" onClick={() => void lista.refetch()}>
            {tc('accion.reintentar')}
          </Button>
        }
      />
    );
  } else if (movimientos.length === 0) {
    if (soloTipoAjuste) {
      // Sin ajustes y sin más filtros: no es «sin resultados», es que todavía no hay ninguno.
      contenido = <EmptyState titulo={t('lista.vacioAjustesTitulo')} descripcion={t('lista.vacioAjustesTexto')} />;
    } else if (hayFiltros) {
      contenido = (
        <EmptyState
          titulo={t('lista.sinResultadosTitulo')}
          descripcion={t('lista.sinResultadosTexto')}
          accion={
            <Button variante="secundario" onClick={() => setParams(filtrosAParams(FILTROS_VACIOS, params))}>
              {t('lista.quitarFiltros')}
            </Button>
          }
        />
      );
    } else {
      contenido = (
        <EmptyState
          titulo={t('lista.vacioTitulo')}
          descripcion={t('lista.vacioTexto')}
          accion={
            <Link to="/movimientos/nuevo" className={clasesBoton('primario')}>
              {t('lista.nuevo')}
            </Link>
          }
        />
      );
    }
  } else {
    contenido = (
      <>
        {grupos.map((g) => {
          const balance = balancePorDia.get(g.fecha) ?? null;
          const faltan = (nPorDia.get(g.fecha) ?? g.movimientos.length) - g.movimientos.length;
          const incompleto = faltan > 0 && lista.hasNextPage;
          const tono = balance === null || /^-?0\.00$/.test(balance) ? 'text-apagado' : balance.startsWith('-') ? 'text-negativo' : 'text-positivo';
          return (
            <section key={g.fecha} aria-labelledby={`dia-${g.fecha}`}>
              <h2
                id={`dia-${g.fecha}`}
                className="mx-3 mt-3 mb-1 flex items-baseline justify-between gap-3 text-[13px] font-semibold text-apagado"
              >
                <span>{tituloDia(g.fecha, hoy, locale)}</span>
                {balance !== null && (
                  <span className={cx('tabular-nums', tono)}>
                    <span className="sr-only">{t(incompleto ? 'lista.subtotalCompleto' : 'lista.subtotalDia')} </span>
                    {formatearEuros(balance, locale, { signo: 'siempre' })}
                  </span>
                )}
              </h2>
              <ul className="flex flex-col gap-0.5">
                {g.movimientos.map((m) => (
                  <FilaMovimiento
                    key={m.id}
                    movimiento={m}
                    catalogos={catalogos}
                    seleccionado={m.id === seleccionado}
                    href={hrefDetalle(m.id)}
                    onSeleccionar={seleccionar}
                  />
                ))}
              </ul>
              {incompleto && (
                <button
                  type="button"
                  data-testid="mas-del-dia"
                  onClick={() => void lista.fetchNextPage()}
                  disabled={lista.isFetchingNextPage}
                  className="mx-3 mt-1 text-[13px] font-semibold text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento disabled:opacity-60"
                >
                  {faltan === 1 ? t('lista.masDelDiaUno') : t('lista.masDelDia', { n: faltan })}
                </button>
              )}
            </section>
          );
        })}
        {lista.hasNextPage && (
          <div className="flex justify-center pt-3">
            <Button
              variante="secundario"
              cargando={lista.isFetchingNextPage}
              onClick={() => void lista.fetchNextPage()}
            >
              {t('lista.cargarMas')}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <CabeceraPagina
        titulo={t('titulo')}
        acciones={
          // En móvil ya está el «+» central de la barra inferior.
          <Link
            to="/movimientos/nuevo"
            onClick={abrirNuevo}
            className={cx(clasesBoton('primario'), 'hidden lg:inline-flex')}
          >
            <Plus aria-hidden="true" className="size-4" />
            {t('lista.nuevo')}
          </Link>
        }
      />

      {/* Búsqueda, filtros y chips en una sola barra. */}
      <div className="-mt-2 flex flex-wrap items-center gap-2.5 rounded-2xl border border-borde bg-superficie p-2">
        <label className="flex h-11 min-w-0 flex-[1_1_14rem] items-center gap-2.5 rounded-xl bg-superficie-2 px-3.5 text-tenue focus-within:ring-2 focus-within:ring-acento">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <span className="sr-only">{t('lista.buscar')}</span>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={t('lista.buscarPlaceholder')}
            maxLength={200}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base text-texto placeholder:text-tenue focus:outline-none sm:text-[15px]"
          />
        </label>
        <Button
          variante="secundario"
          onClick={abrirFiltros}
          aria-expanded={panelAbierto || hojaAbierta}
          icono={<SlidersHorizontal aria-hidden="true" className="size-4" />}
          className="lg:order-last"
        >
          {nFiltros > 0 ? t('filtros.botonActivos', { n: nFiltros }) : t('filtros.boton')}
        </Button>
        <div className="w-full min-w-0 lg:w-auto lg:flex-[1_1_auto]">
          <ChipsTipo
            valor={filtros.tipo}
            onChange={(tipo) => actualizar({ tipo })}
            totales={totales.data}
            periodo={periodoChips}
          />
        </div>
      </div>

      <AvisoRevision />

      <FiltrosActivos filtros={filtros} catalogos={catalogos} onQuitar={(cambios) => actualizar(cambios)} />

      {/* En móvil y en escritorio: el panel lateral no se ve en móvil (S4-02). */}
      {periodoConciliable && <ConciliacionGastosNetos desde={periodoConciliable.desde} hasta={periodoConciliable.hasta} />}

      {panelAbierto && (
        <PanelFiltros
          key={clavePanel}
          variante="panel"
          className="hidden lg:grid"
          filtros={filtros}
          cuentas={catalogos.cuentas}
          categorias={catalogos.categorias}
          onAplicar={aplicarPanel}
        />
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <section
          aria-label={t('lista.etiqueta')}
          className="min-w-0 flex-[999_1_28rem] rounded-2xl border border-borde bg-superficie p-2 pb-3"
        >
          {contenido}
        </section>
        <aside
          aria-label={detalle !== null ? t('detalle.titulo') : t('resumen.titulo')}
          className="hidden min-w-0 flex-[1_1_20rem] rounded-2xl border border-borde bg-superficie p-5 lg:sticky lg:top-8 lg:block"
        >
          {detalle !== null ? (
            <DetalleMovimiento
              key={detalle.id}
              movimiento={detalle}
              catalogos={catalogos}
              onBorrado={() => seleccionar(null)}
            />
          ) : (
            <ResumenFiltro filtros={consulta} hayFiltros={hayFiltros} catalogos={catalogos} />
          )}
        </aside>
      </div>

      <Sheet abierto={hojaAbierta} onCerrar={() => setHojaAbierta(false)} titulo={t('filtros.titulo')}>
        <PanelFiltros
          key={clavePanel}
          variante="hoja"
          filtros={filtros}
          cuentas={catalogos.cuentas}
          categorias={catalogos.categorias}
          onAplicar={aplicarPanel}
        />
      </Sheet>

      <Sheet abierto={nuevoAbierto} onCerrar={() => setNuevoAbierto(false)} titulo={t('nuevo.titulo')}>
        {nuevoAbierto && <NuevoMovimiento params={SIN_PARAMS} onTerminar={() => setNuevoAbierto(false)} />}
      </Sheet>
    </div>
  );
}
