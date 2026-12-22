import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import toast from 'react-hot-toast';
import { Plus, Tag } from 'lucide-react';
import { useEliminarObjetivoMutation, useListarObjetivosQuery } from '@/shared/api/catalogos';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { inicioDeMes, sumarMeses } from '@/shared/lib/fechas';
import { aceptadosDelMes } from '@/features/analisis/lib/analisisMes';
import { mesEnFrase } from '@/features/analisis/lib/formato';
import { rutaDeMes } from '@/features/analisis/lib/meses';
import { useLocale } from '@/features/analisis/hooks/useLocale';
import { Button, Card, Sheet } from '@/shared/ui';
import { useInicioProgresoObjetivosQuery, type ProgresoObjetivo } from '../api/inicioApi';
import { useTextosObjetivo } from '../hooks/useTextosObjetivo';
import { restauracionScroll } from '../hooks/useVueltaAObjetivos';
import { iconoObjetivo } from '../lib/iconosObjetivo';
import { precargarPaginaObjetivos } from '../precarga';
import { estadoObjetivo, objetivosDeInicio } from '../lib/objetivos';
import { BarraObjetivo, enRojo, PastillaEstado, TextoEstado } from './BarraObjetivo';
import { ErrorCarga, Esqueleto } from './Estados';
import { FormObjetivo } from './FormObjetivo';

interface Props {
  hoy: string;
  /**
   * En Inicio: cuántos se ven (3), elegidos por `objetivosDeInicio` (ahorro, excedidos, próximos),
   * con «Ver todos los objetivos» al pie. Sin límite (página /objetivos): todos, en su orden.
   */
  limite?: number;
}

/**
 * Inicio: el plan del mes (los objetivos aceptados desde el análisis del mes anterior) primero y,
 * hasta `limite`, los demás objetivos en el orden de `objetivosDeInicio`. Nunca repetidos.
 */
export function objetivosDelPlan<T extends { objetivo_id: string }>(plan: readonly T[], resto: readonly T[], limite: number): T[] {
  const unicos = plan.filter((o, i) => plan.findIndex((x) => x.objetivo_id === o.objetivo_id) === i);
  const ids = new Set(unicos.map((o) => o.objetivo_id));
  return [...unicos, ...resto.filter((o) => !ids.has(o.objetivo_id))].slice(0, Math.max(limite, unicos.length));
}

/** Ruta del listado completo de objetivos, con su gestión (añadir, editar y eliminar). */
export const RUTA_OBJETIVOS = '/objetivos';

/** id de la sección de Objetivos de Inicio: la vuelta desde /objetivos (`#objetivos`) se desplaza ahí. */
export const ID_OBJETIVOS = 'objetivos';

/** Estado con el que se llega a /objetivos desde Inicio: adónde volver (mes incluido). */
export interface EstadoVueltaObjetivos {
  volverA: string;
}

/** Primer control del formulario (el tipo de objetivo). */
const SELECTOR_CONTROL = 'button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Formulario de alta o edición dentro del diálogo (la `Sheet` de shared/ui, la misma de Borrar):
 * al abrirse, el foco va al primer control del formulario. La `Sheet` enfoca antes su ✕ (su efecto
 * corre después del de los hijos), por eso se espera un turno. FormObjetivo no cambia para
 * Configuración: aquí se le pide el selector de categoría con buscador.
 */
function FormularioDialogo(props: { objetivo?: Parameters<typeof FormObjetivo>[0]['objetivo']; onHecho: () => void; onCancelar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => caja.current?.querySelector<HTMLElement>(SELECTOR_CONTROL)?.focus(), 0);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div ref={caja}>
      <FormObjetivo plano selectorCategoria="buscable" {...props} />
    </div>
  );
}

/**
 * En móvil el diálogo del alta y de la edición va ARRIBA (no como hoja inferior, como Borrar): así
 * el selector de categoría abre su hoja abajo y el formulario sigue viéndose encima, atenuado (como
 * en la referencia), y el teclado no lo tapa. Desde sm, el modal centrado de siempre.
 */
const CLASE_DIALOGO_FORMULARIO = 'max-sm:self-start max-sm:rounded-t-none max-sm:rounded-b-3xl max-sm:pt-[env(safe-area-inset-top)]';

/** Título del diálogo: icono de etiqueta en acento y «Nuevo objetivo» / «Editar objetivo». */
function TituloDialogo({ texto }: { texto: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <Tag aria-hidden="true" strokeWidth={1.75} className="size-6 shrink-0 text-acento" />
      {texto}
    </span>
  );
}

function esErrorRed(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { codigo?: unknown }).codigo === 'red';
}

/**
 * Objetivos del mes en curso (`progreso_objetivos`, SQL):
 * - Ahorro mensual: balance del mes (hasta hoy) frente al importe, en una barra con el 0 marcado
 *   (un balance negativo se dibuja hacia la izquierda) y la marca del objetivo; si falta, cuánto,
 *   cuántos días quedan y cuánto hay que ahorrar al día.
 * - Límite de categoría: gasto neto de la categoría frente al límite; pasarse es «Te has pasado X».
 * Cada fila: icono de línea grande (hucha o el de su categoría, `iconoObjetivo`), nombre con
 * Editar y Borrar al extremo derecho (alineados con el final de la barra), estado y cifras, barra
 * y la línea de ayuda. El estado lleva icono, texto y color (nunca solo el color). Los dos botones:
 * editar (todos los campos, en una hoja con el mismo formulario del alta) y eliminar (pide
 * confirmación nombrando el objetivo). Eliminar lo borra de la base, igual que en Configuración: deja de
 * contar en Inicio y en el análisis. Al guardar, la etiqueta 'Objetivos' refresca la lista sola.
 */
export function TarjetaObjetivos({ hoy, limite }: Props) {
  const t = useT('inicio');
  const tc = useT('common');
  const progreso = useInicioProgresoObjetivosQuery(hoy);
  const objetivos = useListarObjetivosQuery();
  const locale = useLocale();
  const mesActual = inicioDeMes(hoy);
  // Alta en un diálogo propio (no dentro de la tarjeta). Al cerrarlo, la Sheet devuelve el foco
  // al elemento que lo abrió: «+ Añadir objetivo».
  const [formAbierto, setFormAbierto] = useState(false);
  const cerrarAlta = () => setFormAbierto(false);
  // «Ver todos los objetivos» a la vista: se precarga /objetivos.
  const enlaceVerTodos = useRef<HTMLAnchorElement>(null);
  // En Inicio, siempre que haya al menos un objetivo (el listado completo tiene su gestión).
  const hayEnlace = limite !== undefined && (progreso.currentData?.length ?? 0) > 0;
  useEffect(() => {
    const el = enlaceVerTodos.current;
    if (!hayEnlace || !el) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        precargarPaginaObjetivos();
        observador.disconnect();
      }
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [hayEnlace]);
  const [editando, setEditando] = useState<ProgresoObjetivo | null>(null);
  const [eliminando, setEliminando] = useState<ProgresoObjetivo | null>(null);
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);
  const [eliminarObjetivo, estadoEliminar] = useEliminarObjetivoMutation();

  // En Inicio (con límite), filas compactas e importes redondos sin «,00». /objetivos, sin cambios.
  const compacto = limite !== undefined;
  const { nombre, progreso: textoProgreso, detalle, categoriaDe, euros } = useTextosObjetivo(compacto);

  const datos = progreso.currentData;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const vuelta: EstadoVueltaObjetivos = { volverA: `${pathname}${search}#${ID_OBJETIVOS}` };
  const visibles =
    datos === undefined || limite === undefined
      ? datos
      : objetivosDelPlan(
          // El plan del mes: el ahorro activo (también entra en el plan del análisis) y lo aceptado.
          [...datos.filter((o) => o.tipo === 'ahorro_mensual'), ...aceptadosDelMes(datos, objetivos.data ?? [], mesActual)],
          objetivosDeInicio(datos, datos.length),
          limite,
        );

  const pedirEliminar = (o: ProgresoObjetivo) => {
    setErrorEliminar(null);
    setEliminando(o);
  };

  const eliminar = async (o: ProgresoObjetivo) => {
    setErrorEliminar(null);
    try {
      await eliminarObjetivo(o.objetivo_id).unwrap();
      toast.success(t('objetivos.eliminado'));
      setEliminando(null);
    } catch (e) {
      setErrorEliminar(esErrorRed(e) ? tc('error.red') : t('objetivos.errorEliminar'));
    }
  };

  return (
    <Card>
      {/*
        Cabecera propia (no la de Card, que deja caer la acción a otra línea): el botón se queda
        siempre a la derecha del título, en la misma fila; si no cabe, el título se parte.
      */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="min-w-0 text-base font-semibold text-texto">
          {compacto ? t('plan.titulo', { mes: mesEnFrase(mesActual, locale) }) : t('objetivos.titulo')}
        </h2>
        {compacto && (
          <Link
            to={rutaDeMes(sumarMeses(mesActual, -1))}
            className="ml-auto inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-enlace hover:underline"
          >
            {t('plan.verAnalisis')}
          </Link>
        )}
        <Button
          variante="secundario"
          tamano="sm"
          aria-haspopup="dialog"
          aria-label={t('objetivos.anadir')}
          icono={<Plus aria-hidden="true" className="size-4" />}
          className="area-tactil w-8 shrink-0 px-0!"
          onClick={() => setFormAbierto(true)}
        />
      </header>
      <div className="flex flex-col gap-4">
        {progreso.isError ? (
          <ErrorCarga onReintentar={() => void progreso.refetch()} />
        ) : datos === undefined ? (
          <>
            <Esqueleto className="h-10" />
            <Esqueleto className="h-10" />
          </>
        ) : datos.length === 0 ? (
          <p className="text-sm text-apagado">{t('objetivos.vacio')}</p>
        ) : (
          <ul className="flex flex-col">
            {(visibles ?? []).map((o) => {
              const estado = estadoObjetivo(o, hoy);
              const titulo = nombre(o);
              const linea = detalle(o);
              const texto = textoProgreso(o);
              const textoEstado = t(`objetivos.estado.${estado}`);
              const { icono: Icono, origen } = iconoObjetivo(o, categoriaDe(o));
              const lectura = [texto, textoEstado, ...(linea === null ? [] : [linea])].join(' · ');
              const colorCifras = enRojo(estado) ? 'text-negativo' : 'text-apagado';
              // Inicio: fila compacta (~64 px) de icono en círculo y tres líneas: título, barra fina y
              // «actual / objetivo» con el estado. El detalle se ve al abrir el objetivo.
              if (compacto) {
                return (
                  <li
                    key={o.objetivo_id}
                    data-testid="objetivo"
                    className="relative flex min-w-0 items-center gap-3 border-t border-borde py-2.5"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-acento-suave">
                      <Icono
                        aria-hidden="true"
                        data-testid="icono-objetivo"
                        data-icono={origen}
                        strokeWidth={1.75}
                        className="size-5 text-acento"
                      />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={t('objetivos.editar', { objetivo: titulo })}
                        onClick={() => setEditando(o)}
                        className="block min-w-0 truncate rounded-lg text-left text-sm leading-5 font-semibold text-texto after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-acento"
                      >
                        {titulo}
                      </button>
                      <BarraObjetivo fina objetivo={o} estado={estado} etiqueta={titulo} texto={lectura} />
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        {/*
                          Si no cabe todo, el estado se queda entero y «/ objetivo» baja a una segunda
                          línea oculta (flex-wrap + alto de una línea): solo queda el importe actual.
                        */}
                        <span data-testid="cifras-objetivo" className={cx('cifras flex h-4 min-w-0 flex-wrap overflow-hidden text-xs leading-4', colorCifras)}>
                          <span className="shrink-0 whitespace-nowrap">{euros(o.actual)}</span>
                          <span className="shrink-0 whitespace-nowrap">&nbsp;/ {euros(o.importe)}</span>
                        </span>
                        <TextoEstado estado={estado} />
                      </div>
                    </div>
                  </li>
                );
              }
              return (
                <li
                  key={o.objetivo_id}
                  data-testid="objetivo"
                  className="relative flex items-center gap-3 border-t border-borde py-3"
                >
                  <Icono
                    aria-hidden="true"
                    data-testid="icono-objetivo"
                    data-icono={origen}
                    strokeWidth={1.5}
                    className="size-9 shrink-0 text-acento"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {/* Toda la fila abre la edición: el botón del nombre se estira (after:inset-0) sobre el <li>. */}
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={t('objetivos.editar', { objetivo: titulo })}
                      onClick={() => setEditando(o)}
                      className="min-w-0 rounded-lg text-left text-sm font-semibold text-texto after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-acento"
                    >
                      {titulo}
                    </button>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                      <PastillaEstado estado={estado} />
                      <span className={cx('cifras', enRojo(estado) ? 'text-negativo' : 'text-apagado')}>{texto}</span>
                    </div>
                    <BarraObjetivo
                      objetivo={o}
                      estado={estado}
                      etiqueta={titulo}
                      texto={lectura}
                    />
                    {linea !== null && (
                      <p data-testid="detalle-objetivo" className={cx('cifras text-xs', colorCifras)}>
                        {linea}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* En Inicio, al pie y centrado: el listado completo con su gestión. */}
        {hayEnlace && (
          <div className="-mt-1 border-t border-borde pt-1">
            <Link
              ref={enlaceVerTodos}
              to={RUTA_OBJETIVOS}
              // Precarga del chunk de /objetivos: con hover, foco o toque (y al verse, más abajo).
              onMouseEnter={precargarPaginaObjetivos}
              onFocus={precargarPaginaObjetivos}
              onTouchStart={precargarPaginaObjetivos}
              state={vuelta satisfies EstadoVueltaObjetivos}
              // Antes de ir, la entrada actual del historial pasa a llevar #objetivos (replace; el Link
              // hace después su push a /objetivos en el mismo clic): así «Volver» (atrás) y el botón
              // atrás del navegador vuelven a esta sección con el mismo ?mes=.
              onClick={() => {
                // La entrada de Inicio, en 'manual': al volver, el navegador no restaura su scroll
                // (lo coloca Inicio en esta sección; ver useVueltaAObjetivos).
                restauracionScroll('manual');
                void navigate(vuelta.volverA, { replace: true });
              }}
              className="flex min-h-10 items-center justify-center rounded-lg text-sm font-medium text-enlace hover:underline focus-visible:outline-2 focus-visible:outline-acento"
            >
              {t('objetivos.verTodos')}
            </Link>
          </div>
        )}


      </div>

      <Sheet
        abierto={formAbierto}
        onCerrar={cerrarAlta}
        titulo={<TituloDialogo texto={t('form.titulo')} />}
        className={CLASE_DIALOGO_FORMULARIO}
      >
        {formAbierto && <FormularioDialogo onHecho={cerrarAlta} onCancelar={cerrarAlta} />}
      </Sheet>

      <Sheet
        abierto={editando !== null}
        onCerrar={() => setEditando(null)}
        titulo={<TituloDialogo texto={t('form.tituloEditar')} />}
        className={CLASE_DIALOGO_FORMULARIO}
      >
        {/* Al abrir el objetivo: su progreso, estado y la frase de detalle (en Inicio no se ven en la fila). */}
        {editando !== null && (
          <div data-testid="resumen-edicion" className="mb-4 flex flex-col gap-1.5 rounded-xl bg-superficie-2 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className={cx('cifras', enRojo(estadoObjetivo(editando, hoy)) ? 'text-negativo' : 'text-apagado')}>
                {textoProgreso(editando)}
              </span>
              <PastillaEstado estado={estadoObjetivo(editando, hoy)} />
            </div>
            {detalle(editando) !== null && <p className="cifras text-xs text-apagado">{detalle(editando)}</p>}
          </div>
        )}
        {editando !== null && (
          <FormularioDialogo
            objetivo={{
              id: editando.objetivo_id,
              tipo: editando.tipo,
              categoria_id: editando.categoria_id,
              importe: editando.importe,
            }}
            onHecho={() => {
              toast.success(t('objetivos.guardado'));
              setEditando(null);
            }}
            onCancelar={() => setEditando(null)}
          />
        )}
        {/* Eliminar, desde la edición: cierra esta hoja y pide confirmación nombrando el objetivo. */}
        {editando !== null && (
          <div className="mt-4 border-t border-borde pt-3">
            <Button
              variante="fantasma"
              anchoCompleto
              className="text-negativo"
              onClick={() => {
                const o = editando;
                setEditando(null);
                pedirEliminar(o);
              }}
            >
              {t('objetivos.eliminarTitulo')}
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet abierto={eliminando !== null} onCerrar={() => setEliminando(null)} titulo={t('objetivos.eliminarTitulo')}>
        {eliminando !== null && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-texto">{t('objetivos.eliminarConfirmar', { objetivo: nombre(eliminando) })}</p>
            {errorEliminar !== null && (
              <p role="alert" className="text-sm font-medium text-negativo">
                {errorEliminar}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variante="secundario" anchoCompleto className="sm:w-auto" onClick={() => setEliminando(null)}>
                {tc('accion.cancelar')}
              </Button>
              <Button
                variante="peligro"
                anchoCompleto
                className="sm:w-auto"
                cargando={estadoEliminar.isLoading}
                onClick={() => void eliminar(eliminando)}
              >
                {t('objetivos.eliminarSi')}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </Card>
  );
}
