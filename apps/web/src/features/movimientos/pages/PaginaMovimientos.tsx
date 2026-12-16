import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronDown, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { useIdioma, useT } from '@/shared/i18n';
import { CabeceraPagina } from '@/shared/layout';
import { EVENTO_NUEVO_MOVIMIENTO } from '@/shared/layout/useAtajosTeclado';
import { cx } from '@/shared/lib/cx';
import { formatearEuros } from '@/shared/lib/dinero';
import { inicioDeDatos } from '@/shared/lib/periodos';
import { Button, EmptyState, Sheet, Spinner, clasesBoton } from '@/shared/ui';
import { useMovimientosListarInfiniteQuery, useMovimientosObtenerQuery } from '../api/movimientosApi';
import { useMovimientosSubtotalesDiaQuery } from '../api/sqlApi';
import { AvisoRevision } from '../components/AvisoRevision';
import { ConciliacionGastosNetos } from '../components/ConciliacionGastosNetos';
import { DetalleMovimiento } from '../components/DetalleMovimiento';
import { FiltrosActivos } from '../components/FiltrosActivos';
import { FilaMovimiento } from '../components/FilaMovimiento';
import { NuevoMovimiento } from '../components/NuevoMovimiento';
import { PanelFiltros, cambiosLimpios, type CambiosPanel } from '../components/PanelFiltros';
import { ResumenFiltro } from '../components/ResumenFiltro';
import { ResumenPeriodo } from '../components/ResumenPeriodo';
import { SelectorPeriodo } from '../components/SelectorPeriodo';
import { useAlto } from '../hooks/useAlto';
import { useCatalogos } from '../hooks/useCatalogos';
import {
  FILTROS_VACIOS,
  contarFiltrosPanel,
  filtrosAParams,
  filtrosDesdeParams,
  hayOtrosFiltros,
  normalizarFiltros,
  tipoUnico,
  type Filtros,
} from '../lib/filtros';
import { rangoAnterior, tramoResumen, type Periodo } from '../lib/periodo';
import { agruparPorDia, tituloDia } from '../lib/presentacion';
import { recordarLista } from '../lib/rutaLista';
import { esUuid } from '../lib/tipos';

const ESPERA_BUSQUEDA_MS = 300;
const SIN_PARAMS = new URLSearchParams();

export default function PaginaMovimientos() {
  const t = useT('movimientos');
  const tc = useT('common');
  const { locale } = useIdioma();
  const { hoy } = useHoyUsuario();
  const [cabecera, altoCabecera] = useAlto<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const filtros = useMemo(() => filtrosDesdeParams(params), [params]);
  // El periodo («Este mes»…) se resuelve en fechas contra hoy.
  const consulta = useMemo(() => normalizarFiltros(filtros, hoy), [filtros, hoy]);
  const sel = params.get('sel');
  const seleccionado = esUuid(sel) ? sel : null;
  const catalogos = useCatalogos();
  // El detalle y los formularios vuelven a esta lista con sus filtros.
  useEffect(() => recordarLista(params), [params]);

  const lista = useMovimientosListarInfiniteQuery(consulta);
  const movimientos = useMemo(() => lista.data?.pages.flatMap((p) => p.filas) ?? [], [lista.data]);
  const grupos = useMemo(() => agruparPorDia(movimientos), [movimientos]);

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

  // Destino del KPI «Gastos netos» de Inicio (fechas a mano, sin más filtros): los dos criterios
  // conciliados (S4-02). Con un periodo rápido no sale: el panel ya da los gastos netos.
  const periodoConciliable =
    filtros.periodo === null &&
    consulta.desde !== null &&
    consulta.hasta !== null &&
    consulta.tipos.length === 0 &&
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

  // Filtros: panel lateral a la derecha en escritorio, hoja inferior en móvil.
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const abrirFiltros = () => setHojaAbierta(true);
  const idFormFiltros = useId();
  const nFiltros = contarFiltrosPanel(filtros);
  const otrosFiltros = hayOtrosFiltros(consulta);
  const hayFiltros = nFiltros > 0 || otrosFiltros;
  const unico = tipoUnico(filtros);
  const soloTipoAjuste = unico === 'ajuste' && contarFiltrosPanel({ ...filtros, tipos: [] }) === 0 && consulta.q === '';
  // Resumen del periodo (gastos o ingresos) si no hay más filtro que el periodo y, como mucho,
  // «solo gastos» o «solo ingresos»; con cualquier otro, el resumen de lo filtrado.
  const modoResumen =
    hayOtrosFiltros({ ...consulta, tipos: [] }) || (filtros.tipos.length > 0 && unico !== 'gasto' && unico !== 'ingreso')
      ? null
      : unico === 'ingreso'
        ? ('ingresos' as const)
        : ('gastos' as const);
  const clavePanel = `${filtrosAParams(filtros).toString()}|${hoy}`;

  const aplicarPanel = (cambios: CambiosPanel) => {
    actualizar(cambios);
    setHojaAbierta(false);
  };

  const cambiarPeriodo = (periodo: Periodo) => actualizar({ periodo, desde: null, hasta: null });

  // Resumen del panel: tramo del periodo y, en los periodos rápidos, el mismo tramo del anterior.
  const inicioDatos = catalogos.cuentas.length > 0 ? inicioDeDatos(catalogos.cuentas) : null;
  const tramo = tramoResumen(consulta, hoy, inicioDatos);
  const comparable = filtros.periodo !== null && filtros.periodo !== 'todo';
  const anterior = filtros.periodo === null ? null : rangoAnterior(filtros.periodo, hoy, inicioDatos);

  // Nuevo movimiento en escritorio: ventana sobre la lista (no se pierden ni la lista ni los filtros).
  // La abren su botón y el atajo N (useAtajosTeclado); en móvil está el «+» de la barra inferior.
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  useEffect(() => {
    const abrir = () => setNuevoAbierto(true);
    window.addEventListener(EVENTO_NUEVO_MOVIMIENTO, abrir);
    return () => window.removeEventListener(EVENTO_NUEVO_MOVIMIENTO, abrir);
  }, []);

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
            // Se quitan los filtros; el periodo se queda (está a la vista en su selector).
            <Button
              variante="secundario"
              onClick={() =>
                setParams(
                  filtrosAParams(
                    { ...FILTROS_VACIOS, periodo: filtros.periodo, desde: filtros.desde, hasta: filtros.hasta, q: '' },
                    params,
                  ),
                )
              }
            >
              {t('lista.quitarFiltros')}
            </Button>
          }
        />
      );
    } else if (filtros.periodo !== 'todo') {
      // Solo el periodo: no es que no haya movimientos, es que no hay en estas fechas.
      contenido = (
        <EmptyState
          titulo={t('lista.sinPeriodoTitulo')}
          descripcion={t('lista.sinPeriodoTexto')}
          accion={
            <Button variante="secundario" onClick={() => cambiarPeriodo('todo')}>
              {t('lista.verTodo')}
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
            // Una tarjeta por día, con la fecha en una pastilla encima y las filas separadas por una línea.
            <section key={g.fecha} aria-labelledby={`dia-${g.fecha}`} className="flex flex-col gap-2">
              <h2
                id={`dia-${g.fecha}`}
                className="flex items-center justify-between gap-3 px-1 text-[13px] font-semibold text-apagado"
              >
                <span className="rounded-lg bg-superficie-2 px-2.5 py-1 text-texto">{tituloDia(g.fecha, hoy, locale)}</span>
                {balance !== null && (
                  <span className={cx('pr-2 tabular-nums', tono)}>
                    <span className="sr-only">{t(incompleto ? 'lista.subtotalCompleto' : 'lista.subtotalDia')} </span>
                    {formatearEuros(balance, locale, { signo: 'siempre' })}
                  </span>
                )}
              </h2>
              <ul className="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie">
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
                  className="mx-3 self-start text-[13px] font-semibold text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento disabled:opacity-60"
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
    // Se desliza la página entera, como en el resto de la app. En escritorio, la cabecera con la
    // búsqueda y los filtros se queda arriba (sticky) y el resumen, a la altura de la lista, se pega
    // justo debajo de ella: al bajar no se pierde ninguno de los dos. Móvil: una columna, sin nada pegado.
    <div className="flex flex-col gap-4" style={{ ['--alto-cabecera-mov' as string]: `${altoCabecera}px` }}>
      <div ref={cabecera} className="flex flex-col gap-4 lg:sticky lg:top-0 lg:z-(--z-nav) lg:-mt-8 lg:bg-fondo lg:pt-8 lg:pb-2">
        <CabeceraPagina
          titulo={t('titulo')}
          compacta
          acciones={
            <Button
              onClick={() => setNuevoAbierto(true)}
              aria-haspopup="dialog"
              icono={<Plus aria-hidden="true" className="size-4" />}
              className="max-lg:hidden"
            >
              {t('lista.nuevo')}
            </Button>
          }
        />

        {/* Búsqueda, periodo y filtros en una fila (en móvil, la búsqueda ocupa la primera línea). */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex h-11 min-w-0 flex-[1_1_100%] items-center gap-2.5 rounded-xl border border-borde bg-superficie px-3.5 text-tenue focus-within:ring-2 focus-within:ring-acento sm:flex-[1_1_14rem]">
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
          <SelectorPeriodo valor={filtros.periodo} onCambiar={cambiarPeriodo} className="flex-1 sm:flex-none" />
          <Button
            variante="secundario"
            onClick={abrirFiltros}
            aria-expanded={hojaAbierta}
            aria-haspopup="dialog"
            icono={<SlidersHorizontal aria-hidden="true" className="size-4" />}
            // El texto no cambia; el número va en un círculo en la esquina (no altera el ancho).
            aria-label={nFiltros > 0 ? t('filtros.botonActivos', { n: nFiltros }) : t('filtros.boton')}
            className="relative h-11 flex-1 sm:flex-none"
          >
            {t('filtros.boton')}
            <ChevronDown aria-hidden="true" className="size-4 text-apagado" />
            {nFiltros > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-acento text-[11px] font-bold text-sobre-acento ring-2 ring-fondo tabular-nums"
              >
                {nFiltros}
              </span>
            )}
          </Button>
        </div>

        <AvisoRevision />

        <FiltrosActivos filtros={filtros} catalogos={catalogos} onQuitar={(cambios) => actualizar(cambios)} />
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-[999_1_28rem] flex-col gap-4">
          {/* Destino del KPI de Inicio (S4-02): en móvil y en escritorio. */}
          {periodoConciliable && <ConciliacionGastosNetos desde={periodoConciliable.desde} hasta={periodoConciliable.hasta} />}
          <section
            aria-label={t('lista.etiqueta')}
            className={cx(
              'flex min-w-0 flex-col gap-4',
              // Cargando, error o vacío: en una tarjeta; la lista ya trae una tarjeta por día.
              movimientos.length === 0 && 'rounded-2xl border border-borde bg-superficie p-2 pb-3',
            )}
          >
            {contenido}
          </section>
        </div>
        <aside
          aria-label={detalle !== null ? t('detalle.titulo') : t('resumen.titulo')}
          className="hidden min-w-0 flex-[1_1_20rem] self-start rounded-2xl border border-borde bg-superficie p-5 lg:sticky lg:top-[calc(var(--alto-cabecera-mov)+1rem)] lg:block lg:max-h-[calc(100dvh-var(--alto-cabecera-mov)-2.5rem)] lg:overflow-y-auto"
        >
          {detalle !== null ? (
            <DetalleMovimiento
              key={detalle.id}
              movimiento={detalle}
              catalogos={catalogos}
              onBorrado={() => seleccionar(null)}
            />
          ) : modoResumen === null ? (
            // Con búsqueda, categoría, método, cuenta o tipos que no son «solo gastos/ingresos»: los
            // totales de lo filtrado (los del periodo no saben de esos filtros).
            <ResumenFiltro filtros={consulta} hayFiltros={hayFiltros} catalogos={catalogos} />
          ) : catalogos.cargando ? (
            // Sin las cuentas no se sabe desde cuándo hay datos (tramo anterior, «Todo»): se espera.
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : (
            <ResumenPeriodo
              modo={modoResumen}
              filtros={consulta}
              tramo={tramo}
              anterior={anterior}
              comparable={comparable}
              ultimoIngreso={modoResumen === 'ingresos' ? (movimientos[0] ?? null) : null}
              hoy={hoy}
            />
          )}
        </aside>
      </div>

      <Sheet
        abierto={hojaAbierta}
        onCerrar={() => setHojaAbierta(false)}
        titulo={t('filtros.titulo')}
        lado="derecha"
        pie={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => aplicarPanel(cambiosLimpios())}
              className="text-sm font-medium text-enlace underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-acento"
            >
              {t('filtros.limpiar')}
            </button>
            <Button type="submit" form={idFormFiltros}>
              {t('filtros.aplicarFiltros')}
            </Button>
          </div>
        }
      >
        <PanelFiltros
          key={clavePanel}
          id={idFormFiltros}
          filtros={filtros}
          cuentas={catalogos.cuentas}
          categorias={catalogos.categorias}
          onAplicar={aplicarPanel}
        />
      </Sheet>

      <Sheet
        abierto={nuevoAbierto}
        onCerrar={() => setNuevoAbierto(false)}
        titulo={t('nuevo.titulo')}
        cerrarFuera={false}
        focoInicial='input[name="importe"]'
        // Hueco de la barra siempre reservado: el contenido no se mueve de lado al cambiar de tipo.
        className="sm:h-[min(52rem,92dvh)] sm:max-w-2xl! [&>div:nth-child(2)]:[scrollbar-gutter:stable] [&>div:nth-child(2)]:[scrollbar-color:var(--color-borde-fuerte)_transparent] [&>div:nth-child(2)]:[scrollbar-width:thin] [&>div:nth-child(2)::-webkit-scrollbar]:w-1.5 [&>div:nth-child(2)::-webkit-scrollbar-thumb]:rounded-full [&>div:nth-child(2)::-webkit-scrollbar-thumb]:bg-borde-fuerte [&>div:nth-child(2)::-webkit-scrollbar-track]:bg-transparent"
      >
        {nuevoAbierto && <NuevoMovimiento params={SIN_PARAMS} onTerminar={() => setNuevoAbierto(false)} />}
      </Sheet>
    </div>
  );
}
