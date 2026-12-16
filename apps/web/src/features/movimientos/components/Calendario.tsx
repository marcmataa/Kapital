import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { sumarDias } from '@/shared/lib/fechas';

/** 'YYYY-MM-DD' → Date a medianoche UTC (se formatea en UTC: el día no cambia con la zona). */
function aFecha(f: string): Date {
  const [a, m, d] = f.split('-').map(Number);
  return new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1));
}

function deFecha(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Primer día del mes de `f` ('YYYY-MM-01'). */
function mesDe(f: string): string {
  return `${f.slice(0, 7)}-01`;
}

function sumarMes(mes: string, n: number): string {
  const d = aFecha(mes);
  return deFecha(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

function capitalizar(texto: string, locale: string): string {
  return texto.charAt(0).toLocaleUpperCase(locale) + texto.slice(1);
}

/** «Mié, 16 dic»; con el año si no es el actual («Lun, 15 dic 2025»). */
export function textoFechaCorta(fecha: string, hoy: string, locale: string): string {
  const otroAnio = fecha.slice(0, 4) !== hoy.slice(0, 4);
  const texto = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(otroAnio ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(aFecha(fecha));
  return capitalizar(texto.replace(/\./g, ''), locale);
}

interface PropsCalendario {
  valor: string;
  hoy: string;
  /** Primer día elegible (fecha inicial de la cuenta). */
  min?: string | undefined;
  /** Último día elegible (hoy: no hay días futuros). */
  max: string;
  onElegir: (fecha: string) => void;
  onCerrar: () => void;
}

/**
 * Mes con la semana desde el lunes, nombres con Intl según el idioma y flechas de mes.
 * Teclado: flechas (día ±1, semana ±7), Intro elige, Escape cierra (solo el calendario) y Tab
 * se queda dentro. Cada día lleva su fecha completa como nombre accesible.
 */
export function Calendario({ valor, hoy, min, max, onElegir, onCerrar }: PropsCalendario) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const idTitulo = useId();
  const [foco, setFoco] = useState(valor);
  const [mes, setMes] = useState(mesDe(valor));
  const raiz = useRef<HTMLDivElement>(null);
  // Al abrir, el foco va al día elegido; después solo lo mueven las flechas.
  const tecladoRef = useRef(true);

  const fueraDeRango = (f: string) => f > max || (min !== undefined && f < min);
  const ajustar = (f: string) => (f > max ? max : min !== undefined && f < min ? min : f);

  useEffect(() => {
    if (!tecladoRef.current) return;
    tecladoRef.current = false;
    raiz.current?.querySelector<HTMLElement>(`[data-fecha="${foco}"]`)?.focus();
  }, [foco, mes]);

  const inicio = aFecha(mes);
  const diasMes = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0)).getUTCDate();
  const hueco = (inicio.getUTCDay() + 6) % 7; // lunes = 0
  const dias = Array.from({ length: diasMes }, (_, i) => sumarDias(mes, i));
  const semanas: (string | null)[][] = [];
  const celdas: (string | null)[] = [...Array<null>(hueco).fill(null), ...dias];
  // Siempre 6 semanas (42 casillas): todos los meses miden lo mismo.
  while (celdas.length < 42) celdas.push(null);
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));

  // 2024-01-01 fue lunes: de ahí salen los nombres de la semana en el idioma activo.
  const nombresDia = Array.from({ length: 7 }, (_, i) => {
    const d = aFecha(sumarDias('2024-01-01', i));
    return {
      corto: new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(d),
      largo: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(d),
    };
  });
  const titulo = capitalizar(new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(inicio), locale);
  const nombreCompleto = (f: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(aFecha(f));

  const hayAnterior = min === undefined || sumarMes(mes, -1) >= mesDe(min);
  const haySiguiente = sumarMes(mes, 1) <= mesDe(max);
  // El día tabulable: el enfocado si está en este mes; si no, el primero elegible del mes.
  const tabulable = foco.startsWith(mes.slice(0, 7)) ? foco : (dias.find((f) => !fueraDeRango(f)) ?? mes);

  const mover = (f: string) => {
    const destino = ajustar(f);
    tecladoRef.current = true;
    setFoco(destino);
    setMes(mesDe(destino));
  };

  const tecla = (e: KeyboardEvent) => {
    const pasos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const paso = pasos[e.key];
    if (paso !== undefined && (e.target as HTMLElement).dataset.fecha !== undefined) {
      e.preventDefault();
      mover(sumarDias(tabulable, paso));
    } else if (e.key === 'Escape') {
      // Solo se cierra el calendario: la ventana del formulario no se entera.
      e.preventDefault();
      e.stopPropagation();
      onCerrar();
    } else if (e.key === 'Tab' && raiz.current) {
      const focos = Array.from(raiz.current.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])'));
      const i = focos.indexOf(document.activeElement as HTMLElement);
      const siguiente = focos[(i + (e.shiftKey ? -1 : 1) + focos.length) % focos.length];
      if (siguiente) {
        e.preventDefault();
        siguiente.focus();
      }
    }
  };

  // Escucha nativa en el propio calendario: Escape se detiene aquí y no llega a la ventana (Sheet),
  // que escucha en `document`.
  const teclaRef = useRef(tecla);
  useLayoutEffect(() => {
    teclaRef.current = tecla;
  });
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const alPulsar = (e: KeyboardEvent) => teclaRef.current(e);
    el.addEventListener('keydown', alPulsar);
    return () => el.removeEventListener('keydown', alPulsar);
  }, []);

  const clasesFlecha =
    'rounded-lg p-2 text-texto transition-colors hover:bg-superficie-3 focus-visible:outline-2 focus-visible:outline-acento disabled:text-tenue disabled:hover:bg-transparent';

  return (
    <div
      ref={raiz}
      role="group"
      aria-labelledby={idTitulo}
      // Cuadrado y del mismo tamaño en móvil y en ordenador: 19 rem de lado, con 6 filas en todos los meses.
      className="mx-auto flex aspect-square w-full max-w-[19rem] flex-col justify-between gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={idTitulo} aria-live="polite" className="text-lg font-semibold text-texto">
          {titulo}
        </h2>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label={t('calendario.mesAnterior')}
            disabled={!hayAnterior}
            onClick={() => setMes(sumarMes(mes, -1))}
            className={clasesFlecha}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            aria-label={t('calendario.mesSiguiente')}
            disabled={!haySiguiente}
            onClick={() => setMes(sumarMes(mes, 1))}
            className={clasesFlecha}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
      <table role="grid" aria-labelledby={idTitulo} className="w-full table-fixed border-collapse text-center">
        <thead>
          <tr>
            {nombresDia.map((d) => (
              <th key={d.largo} scope="col" abbr={d.largo} className="pb-1 text-xs font-medium text-apagado">
                {capitalizar(d.corto, locale)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas.map((semana, i) => (
            <tr key={i}>
              {semana.map((f, j) =>
                f === null ? (
                  <td key={`v${j}`} className="h-9.5 p-0" />
                ) : (
                  <td key={f} className="h-9.5 p-0">
                    <button
                      type="button"
                      data-fecha={f}
                      aria-label={nombreCompleto(f)}
                      aria-pressed={f === valor}
                      aria-current={f === hoy ? 'date' : undefined}
                      disabled={fueraDeRango(f)}
                      tabIndex={f === tabulable ? 0 : -1}
                      onClick={() => onElegir(f)}
                      className={cx(
                        'mx-auto flex size-9.5 items-center justify-center rounded-full text-[15px] tabular-nums transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                        f === valor
                          ? 'bg-acento font-bold text-sobre-acento'
                          : f === hoy
                            ? 'border border-acento font-semibold text-acento'
                            : 'text-texto hover:bg-superficie-3',
                        'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent disabled:font-normal disabled:text-tenue/50',
                      )}
                    >
                      {Number(f.slice(8))}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface PropsSelector {
  id?: string;
  valor: string;
  hoy: string;
  min?: string | undefined;
  max: string;
  onCambiar: (fecha: string) => void;
  /** Nombre accesible del botón («Fecha en que ocurrió»). */
  etiqueta: string;
}

const ANCHO_POPOVER = 336;

/**
 * Botón «Mié, 16 dic ▾» que abre el calendario: en móvil, un panel que sube desde abajo; en
 * ordenador, flotando junto a la fecha (fixed, para que no lo corte la ventana del formulario).
 */
export function SelectorFecha({ id, valor, hoy, min, max, onCambiar, etiqueta }: PropsSelector) {
  const { locale } = useIdioma();
  const [abierto, setAbierto] = useState(false);
  const [estilo, setEstilo] = useState<CSSProperties | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const cerrar = () => {
    setAbierto(false);
    boton.current?.focus();
  };

  // Ordenador: encima de la fecha si cabe; si no, debajo. Siempre dentro de la pantalla.
  useLayoutEffect(() => {
    if (!abierto) return;
    const escritorio = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 64rem)').matches;
    if (!escritorio || !boton.current) {
      setEstilo(null);
      return;
    }
    const r = boton.current.getBoundingClientRect();
    const alto = panel.current?.offsetHeight ?? 380;
    const margen = 8;
    const arriba = r.top - alto - margen >= margen;
    const top = arriba ? r.top - alto - margen : Math.min(r.bottom + margen, window.innerHeight - alto - margen);
    const left = Math.max(margen, Math.min(r.left, window.innerWidth - ANCHO_POPOVER - margen));
    setEstilo({ top: Math.max(margen, top), left, width: ANCHO_POPOVER });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (e.target instanceof Node && !panel.current?.contains(e.target) && !boton.current?.contains(e.target)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  return (
    <>
      <button
        ref={boton}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`${etiqueta}: ${textoFechaCorta(valor, hoy, locale)}`}
        onClick={() => setAbierto((a) => !a)}
        className={cx(
          'flex shrink-0 items-center gap-1 rounded-lg py-1 text-[15px] font-medium whitespace-nowrap transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
          abierto ? 'text-acento' : 'text-texto hover:text-acento',
        )}
      >
        {textoFechaCorta(valor, hoy, locale)}
        <ChevronDown
          aria-hidden="true"
          className={cx('size-4 shrink-0 text-apagado transition-transform', abierto && 'rotate-180')}
        />
      </button>
      {abierto &&
        createPortal(
          <div className="fixed inset-0 z-(--z-sheet) lg:pointer-events-none">
            {/* Móvil: fondo oscuro y panel inferior. Ordenador: solo el panel, junto a la fecha. */}
            <div aria-hidden="true" className="absolute inset-0 bg-overlay lg:hidden" />
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label={etiqueta}
              style={estilo ?? undefined}
              className={cx(
                'absolute rounded-t-3xl border border-borde bg-superficie px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-tarjeta',
                'inset-x-0 bottom-0 lg:pointer-events-auto lg:inset-x-auto lg:bottom-auto lg:rounded-2xl lg:p-4',
              )}
            >
              <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-superficie-3 lg:hidden" />
              <Calendario
                valor={valor}
                hoy={hoy}
                min={min}
                max={max}
                onCerrar={cerrar}
                onElegir={(f) => {
                  onCambiar(f);
                  cerrar();
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
