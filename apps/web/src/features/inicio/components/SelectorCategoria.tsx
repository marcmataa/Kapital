import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, Tag, X } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { useZonaVisible } from '@/shared/hooks/useZonaVisible';
import { cx } from '@/shared/lib/cx';
import { iconoCategoria, normalizarTexto } from '../lib/iconosObjetivo';

export interface OpcionCategoria {
  id: string;
  /** Nombre visible (ya traducido si es una categoría por defecto). */
  nombre: string;
  clave?: string | null;
  icono?: string | null;
}

interface Props {
  /** Etiqueta visible del campo («Categoría»). */
  etiqueta: string;
  opciones: readonly OpcionCategoria[];
  /** id elegido ('' = ninguna). */
  valor: string;
  onChange: (id: string) => void;
  onBlur?: () => void;
  error?: string | undefined;
  /** Para tests: fuerza la presentación (por defecto, según el ancho al abrir: lg = popover). */
  modo?: 'popover' | 'hoja';
}

/** Desde lg (el mismo corte que el sidebar): popover. Por debajo: hoja inferior. */
const CONSULTA_ESCRITORIO = '(min-width: 64rem)';

function esEscritorio(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_ESCRITORIO).matches;
}

/** Filtra sin mayúsculas ni acentos («farm», «FARMACIA», «salud» → «Salud y farmacia»). */
export function filtrarCategorias<T extends { nombre: string }>(opciones: readonly T[], busqueda: string): T[] {
  const q = normalizarTexto(busqueda);
  if (q === '') return [...opciones];
  return opciones.filter((o) => normalizarTexto(o.nombre).includes(q));
}

/**
 * Selector de categoría del alta y la edición de objetivos (Inicio y /objetivos; Configuración
 * sigue con su <select>). Un disparador a todo el ancho (icono, nombre o «Elige una categoría»,
 * chevron; borde en acento al abrirse) que abre:
 * - Escritorio (lg): un popover bajo el campo, de la mitad del ancho, con buscador y lista.
 * - Móvil: una hoja inferior propia (encima del diálogo del alta) con asa, «Elegir categoría», ✕,
 *   buscador y la lista a todo el ancho.
 * Combobox + listbox: el buscador lleva aria-controls y aria-activedescendant; flechas, Home/End,
 * Enter elige, Escape cierra SOLO el selector (no el diálogo de detrás). El foco vuelve al
 * disparador al cerrar. En el popover, un clic fuera cierra; en la hoja, el foco queda atrapado.
 */
export function SelectorCategoria({ etiqueta, opciones, valor, onChange, onBlur, error, modo }: Props) {
  const t = useT('inicio');
  const tc = useT('common');
  const id = useId();
  const idEtiqueta = `${id}-etiqueta`;
  const idLista = `${id}-lista`;
  const idError = `${id}-error`;
  const disparador = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState<false | 'popover' | 'hoja'>(false);
  const [busqueda, setBusqueda] = useState('');
  const [activa, setActiva] = useState(0);
  const elegida = opciones.find((o) => o.id === valor);
  const filtradas = useMemo(() => filtrarCategorias(opciones, busqueda), [opciones, busqueda]);

  const abrir = () => {
    setBusqueda('');
    const i = opciones.findIndex((o) => o.id === valor);
    setActiva(i < 0 ? 0 : i);
    setAbierto(modo ?? (esEscritorio() ? 'popover' : 'hoja'));
  };
  const cerrar = () => {
    setAbierto(false);
    disparador.current?.focus();
    onBlur?.();
  };
  const elegir = (o: OpcionCategoria) => {
    onChange(o.id);
    cerrar();
  };

  const alPulsar = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiva((a) => Math.min(a + 1, filtradas.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiva((a) => Math.max(a - 1, 0));
        break;
      case 'Home':
        e.preventDefault();
        setActiva(0);
        break;
      case 'End':
        e.preventDefault();
        setActiva(Math.max(filtradas.length - 1, 0));
        break;
      case 'Enter': {
        e.preventDefault();
        const o = filtradas[activa];
        if (o) elegir(o);
        break;
      }
      case 'Tab':
        // Combobox: Tab cierra la lista y el foco vuelve al disparador.
        if (abierto === 'popover') {
          e.preventDefault();
          cerrar();
        }
        break;
      case 'Escape':
        // Solo el selector: ni el diálogo del alta ni la hoja de detrás se enteran.
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        cerrar();
        break;
    }
  };

  const IconoElegida = elegida ? iconoCategoria(elegida).icono : Tag;
  const idActiva = filtradas[activa] ? `${id}-op-${filtradas[activa].id}` : undefined;

  const panel = (
    <PanelLista
      idLista={idLista}
      idOpcion={(o) => `${id}-op-${o.id}`}
      opciones={filtradas}
      valor={valor}
      activa={activa}
      onActiva={setActiva}
      onElegir={elegir}
      busqueda={busqueda}
      onBusqueda={(b) => {
        setBusqueda(b);
        setActiva(0);
      }}
      onTecla={alPulsar}
      idActiva={idActiva}
      separadores={abierto === 'hoja'}
      // En la hoja del móvil el buscador no coge el foco solo: no se abre el teclado al entrar.
      enfocarBusqueda={abierto === 'popover'}
      etiquetaBusqueda={t('selectorCategoria.buscar')}
      sinResultados={t('selectorCategoria.sinResultados')}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <span id={idEtiqueta} className="text-sm font-medium text-texto">
        {etiqueta}
      </span>
      <div className="relative">
        <button
          ref={disparador}
          type="button"
          data-testid="disparador-categoria"
          aria-haspopup="listbox"
          aria-expanded={abierto !== false}
          aria-controls={abierto !== false ? idLista : undefined}
          aria-labelledby={`${idEtiqueta} ${id}-valor`}
          aria-describedby={error !== undefined ? idError : undefined}
          onClick={() => (abierto ? cerrar() : abrir())}
          className={cx(
            'flex min-h-11 w-full items-center gap-3 rounded-xl border bg-superficie-2 px-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-acento',
            abierto ? 'border-acento' : error !== undefined ? 'border-negativo' : 'border-borde-input',
          )}
        >
          <IconoElegida aria-hidden="true" strokeWidth={1.75} className={cx('size-5 shrink-0', elegida ? 'text-texto' : 'text-apagado')} />
          <span id={`${id}-valor`} className={cx('min-w-0 flex-1', elegida ? 'text-texto' : 'text-apagado')}>
            {elegida ? elegida.nombre : t('form.categoriaElegir')}
          </span>
          <ChevronDown aria-hidden="true" className={cx('size-4 shrink-0 text-apagado transition-transform', abierto && 'rotate-180')} />
        </button>
        {abierto === 'popover' && (
          <Popover ancla={disparador} onCerrar={cerrar}>
            {panel}
          </Popover>
        )}
      </div>
      {error !== undefined && (
        <p id={idError} className="text-sm text-negativo">
          {error}
        </p>
      )}
      {abierto === 'hoja' && (
        <HojaCategorias titulo={t('selectorCategoria.titulo')} cerrar={tc('accion.cerrar')} onCerrar={cerrar}>
          {panel}
        </HojaCategorias>
      )}
    </div>
  );
}

interface PanelProps {
  idLista: string;
  idOpcion: (o: OpcionCategoria) => string;
  opciones: readonly OpcionCategoria[];
  valor: string;
  activa: number;
  onActiva: (i: number) => void;
  onElegir: (o: OpcionCategoria) => void;
  busqueda: string;
  onBusqueda: (b: string) => void;
  onTecla: (e: KeyboardEvent) => void;
  idActiva: string | undefined;
  separadores: boolean;
  /** Enfocar el buscador al abrir (escritorio). En el móvil no, para no abrir el teclado. */
  enfocarBusqueda: boolean;
  etiquetaBusqueda: string;
  sinResultados: string;
}

/** Buscador (combobox) + lista (listbox), comunes al popover y a la hoja. */
function PanelLista({
  idLista,
  idOpcion,
  opciones,
  valor,
  activa,
  onActiva,
  onElegir,
  busqueda,
  onBusqueda,
  onTecla,
  idActiva,
  separadores,
  enfocarBusqueda,
  etiquetaBusqueda,
  sinResultados,
}: PanelProps) {
  const lista = useRef<HTMLUListElement>(null);
  // Última posición del puntero: solo un movimiento REAL activa la opción de debajo. Al desplazar la
  // lista con el teclado, el navegador lanza mouseenter/mousemove sobre la opción que queda bajo un
  // puntero quieto (mismas coordenadas) y no debe pisar la activa del teclado.
  const puntero = useRef<{ x: number; y: number } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (enfocarBusqueda) entrada.current?.focus();
  }, [enfocarBusqueda]);
  // La opción activa siempre a la vista al moverse con el teclado.
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>('[data-activa=true]')?.scrollIntoView?.({ block: 'nearest' });
  }, [activa]);

  return (
    <div className={cx("flex min-h-0 flex-col gap-2", separadores && "flex-1")}>
      <label className="relative block">
        <span className="sr-only">{etiquetaBusqueda}</span>
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-apagado" />
        <input
          ref={entrada}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={idActiva}
          placeholder={etiquetaBusqueda}
          value={busqueda}
          onChange={(e) => onBusqueda(e.target.value)}
          onKeyDown={onTecla}
          className="h-11 w-full rounded-xl border border-borde-input bg-superficie pr-3 pl-9 text-sm text-texto placeholder:text-apagado focus-visible:outline-2 focus-visible:outline-acento"
        />
      </label>
      <ul
        ref={lista}
        id={idLista}
        role="listbox"
        className={cx("flex min-h-0 flex-col overflow-y-auto overscroll-contain", separadores ? "flex-1" : "max-h-72")}
      >
        {opciones.length === 0 ? (
          <li role="presentation" className="px-3 py-4 text-center text-sm text-apagado">
            {sinResultados}
          </li>
        ) : (
          opciones.map((o, i) => {
            const { icono: Icono } = iconoCategoria(o);
            const seleccionada = o.id === valor;
            return (
              <li
                key={o.id}
                id={idOpcion(o)}
                role="option"
                aria-selected={seleccionada}
                data-activa={i === activa}
                tabIndex={-1}
                onKeyDown={onTecla}
                onMouseMove={(e) => {
                  const antes = puntero.current;
                  puntero.current = { x: e.clientX, y: e.clientY };
                  if (antes && antes.x === e.clientX && antes.y === e.clientY) return;
                  if (i !== activa) onActiva(i);
                }}
                // mousedown: que el buscador no pierda el foco antes de elegir.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onElegir(o)}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-texto',
                  separadores && 'rounded-none border-b border-borde last:border-b-0',
                  seleccionada ? 'bg-superficie-3' : i === activa && 'bg-superficie-2',
                )}
              >
                <Icono aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0 text-apagado" />
                <span className="min-w-0 flex-1 break-words">{o.nombre}</span>
                {seleccionada && <Check aria-hidden="true" className="size-5 shrink-0 text-acento" />}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

/**
 * Popover de escritorio: en un portal (el diálogo del alta recorta lo que desborda), fijo bajo el
 * disparador, de la mitad de su ancho (mínimo 18 rem). Un clic fuera cierra.
 */
function Popover({ ancla, onCerrar, children }: { ancla: RefObject<HTMLButtonElement | null>; onCerrar: () => void; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  // Posición calculada ya en el primer render: si el popover naciera oculto, el buscador no podría
  // recibir el foco.
  const medir = () => {
    const r = ancla.current?.getBoundingClientRect();
    return r ? { top: r.bottom + 4, left: r.left, width: Math.max(r.width / 2, 288) } : null;
  };
  const [pos, setPos] = useState(medir);
  const cerrarRef = useRef(onCerrar);
  useEffect(() => {
    cerrarRef.current = onCerrar;
  }, [onCerrar]);

  useLayoutEffect(() => {
    const colocar = () => {
      const r = ancla.current?.getBoundingClientRect();
      if (!r) return;
      setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width / 2, 288) });
    };
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', colocar, true);
    return () => {
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', colocar, true);
    };
  }, [ancla]);

  useEffect(() => {
    const fuera = (e: PointerEvent) => {
      const objetivo = e.target as Node;
      if (caja.current?.contains(objetivo) || ancla.current?.contains(objetivo)) return;
      cerrarRef.current();
    };
    document.addEventListener('pointerdown', fuera, true);
    return () => document.removeEventListener('pointerdown', fuera, true);
  }, [ancla]);

  return createPortal(
    <div
      ref={caja}
      data-testid="popover-categoria"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: 'hidden' }}
      className="fixed z-[calc(var(--z-sheet)+1)] rounded-xl border border-borde bg-superficie p-2 shadow-tarjeta"
    >
      {children}
    </div>,
    document.body,
  );
}

/** La hoja crece con su contenido hasta esta parte del alto visible; a partir de ahí, scroll. */
export const PROPORCION_ALTO_HOJA = 0.85;

const SELECTOR_FOCO =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Hoja inferior propia del selector en móvil, por encima del diálogo del alta (la `Sheet` de
 * shared/ui escucha Escape en document y cerraría también el diálogo). Asa, título centrado, ✕,
 * foco atrapado; Escape y la ✕ la cierran (el foco vuelve al disparador).
 */
function HojaCategorias({
  titulo,
  cerrar,
  onCerrar,
  children,
}: {
  titulo: string;
  cerrar: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  // Alto según la pantalla, no según el panel de detrás: crece con el contenido hasta el 85 % del
  // alto visible (con el teclado abierto, el de la zona que queda a la vista) y solo entonces hace
  // scroll la lista. Con el teclado, la hoja se apoya en el borde de esa zona.
  const visible = useZonaVisible();
  const alto = Math.round(visible.alto * PROPORCION_ALTO_HOJA);
  const idTitulo = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  useEffect(() => {
    cerrarRef.current = onCerrar;
  }, [onCerrar]);
  // El foco entra en la hoja (no en el buscador: no se abre el teclado).
  useEffect(() => {
    panel.current?.focus();
  }, []);
  // Escape y Tab, con un listener nativo en el panel: el evento no llega a document, donde la
  // Sheet del diálogo de detrás también escucha (cerraría el alta o le robaría el foco).
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const atrapar = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cerrarRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      e.stopPropagation();
      const focos = Array.from(el.querySelectorAll<HTMLElement>(SELECTOR_FOCO));
      const inicio = focos[0];
      const fin = focos[focos.length - 1];
      if (!inicio || !fin) return;
      if (e.shiftKey && document.activeElement === inicio) {
        e.preventDefault();
        fin.focus();
      } else if (!e.shiftKey && document.activeElement === fin) {
        e.preventDefault();
        inicio.focus();
      }
    };
    el.addEventListener('keydown', atrapar);
    return () => el.removeEventListener('keydown', atrapar);
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-[calc(var(--z-sheet)+1)] flex items-end justify-center"
      style={visible.teclado ? { top: visible.arriba, height: visible.alto, bottom: 'auto' } : undefined}
    >
      <div className="absolute inset-0 bg-overlay" aria-hidden="true" onClick={onCerrar} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        data-testid="hoja-categoria"
        tabIndex={-1}
        style={alto > 0 ? { maxHeight: alto } : undefined}
        className="relative flex w-full flex-col gap-3 rounded-t-3xl border border-borde bg-superficie px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-tarjeta focus:outline-none"
      >
        <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-borde-fuerte" />
        <header className="relative flex min-h-11 items-center justify-center">
          <h2 id={idTitulo} className="text-base font-semibold text-texto">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label={cerrar}
            className="absolute top-1/2 right-0 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-apagado hover:bg-superficie-2 hover:text-texto focus-visible:outline-2 focus-visible:outline-acento"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
