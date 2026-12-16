import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cx } from '@/shared/lib/cx';

export interface OpcionDesplegable<T extends string> {
  valor: T;
  texto: string;
  /** Encabezado del grupo al que pertenece (p. ej. «Gastos» / «Ingresos» en categorías). */
  grupo?: string;
}

interface Props<T extends string> {
  /** Nombre accesible del control («Periodo», «Categoría»…). */
  etiqueta: string;
  valor: T | null;
  opciones: readonly OpcionDesplegable<T>[];
  onCambiar: (valor: T) => void;
  /** Icono a la izquierda del texto. */
  icono?: ReactNode | undefined;
  /** Texto del botón si no es el de la opción elegida (p. ej. «Gastos + Devoluciones»). */
  texto?: string | undefined;
  /** campo: ancho completo, como un input; boton: compacto; pastilla: redonda y pequeña. */
  variante?: 'campo' | 'boton' | 'pastilla';
  /** Alineación del menú respecto al botón. */
  alinear?: 'izquierda' | 'derecha';
  className?: string | undefined;
  'data-testid'?: string;
  /** Textos que fijan el ancho del botón (mide lo que el más largo): no cambia al elegir otra opción. */
  medida?: readonly string[] | undefined;
}

/**
 * Desplegable con el aspecto de la app (sustituye al `<select>` gris del navegador).
 * Patrón «listbox» de WAI-ARIA: el botón abre la lista, las flechas mueven la opción activa,
 * Intro o Espacio eligen, Escape o Tab cierran y un clic fuera también. El foco vuelve al botón.
 */
export function Desplegable<T extends string>({
  etiqueta,
  valor,
  opciones,
  onCambiar,
  icono,
  texto,
  variante = 'boton',
  alinear = 'izquierda',
  className,
  'data-testid': testId,
  medida,
}: Props<T>) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const elegida = opciones.find((o) => o.valor === valor);

  const abrir = () => {
    setActiva(Math.max(0, opciones.findIndex((o) => o.valor === valor)));
    setAbierto(true);
  };
  const cerrar = (devolverFoco = true) => {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  };
  const elegir = (i: number) => {
    const o = opciones[i];
    if (!o) return;
    onCambiar(o.valor);
    cerrar();
  };

  useEffect(() => {
    if (!abierto) return;
    lista.current?.focus();
    const fuera = (e: PointerEvent) => {
      if (raiz.current && e.target instanceof Node && !raiz.current.contains(e.target)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    lista.current?.querySelector<HTMLElement>(`[data-indice="${activa}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [abierto, activa]);

  const teclaBoton = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      abrir();
    }
  };

  const teclaLista = (e: KeyboardEvent) => {
    const ultima = opciones.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiva((i) => Math.min(ultima, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiva((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        e.preventDefault();
        setActiva(0);
        break;
      case 'End':
        e.preventDefault();
        setActiva(ultima);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        elegir(activa);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        cerrar();
        break;
      case 'Tab':
        cerrar(false);
        break;
    }
  };

  return (
    <div ref={raiz} className={cx('relative', variante === 'campo' ? 'w-full' : 'inline-flex', className)}>
      <button
        ref={boton}
        type="button"
        data-testid={testId}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={abierto ? `${id}-lista` : undefined}
        aria-label={`${etiqueta}: ${texto ?? elegida?.texto ?? ''}`}
        onClick={() => (abierto ? cerrar() : abrir())}
        onKeyDown={teclaBoton}
        className={cx(
          'flex w-full items-center gap-2.5 text-left text-texto transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
          variante === 'pastilla'
            ? 'h-9 rounded-full border border-borde bg-superficie px-3.5 text-[13px] font-medium hover:bg-superficie-2'
            : 'h-11 rounded-xl border border-borde bg-superficie px-3.5 text-[15px] font-medium hover:bg-superficie-2',
          abierto && 'border-acento-borde bg-superficie-2',
        )}
      >
        {icono !== undefined && (
          <span aria-hidden="true" className="flex shrink-0 text-apagado">
            {icono}
          </span>
        )}
        {medida !== undefined ? (
          // Todos los textos en la misma celda, invisibles salvo el actual: el ancho es el del más largo.
          <span className="grid min-w-0 overflow-hidden">
            {medida.map((m) => (
              <span key={m} aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-nowrap">
                {m}
              </span>
            ))}
            <span className="col-start-1 row-start-1 truncate">{texto ?? elegida?.texto ?? ''}</span>
          </span>
        ) : (
          <span className={cx('min-w-0 truncate', variante === 'campo' && 'flex-1')}>{texto ?? elegida?.texto ?? ''}</span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={cx('size-4 shrink-0 text-apagado transition-transform', abierto && 'rotate-180', variante !== 'campo' && 'ml-auto')}
        />
      </button>
      {abierto && (
        <ul
          ref={lista}
          id={`${id}-lista`}
          role="listbox"
          tabIndex={-1}
          aria-label={etiqueta}
          aria-activedescendant={`${id}-op-${activa}`}
          onKeyDown={teclaLista}
          className={cx(
            'absolute top-full z-(--z-sheet) mt-1.5 max-h-72 min-w-full overflow-y-auto rounded-xl border border-borde bg-superficie p-1.5 shadow-tarjeta focus:outline-none',
            alinear === 'derecha' ? 'right-0' : 'left-0',
            variante !== 'campo' && 'w-max max-w-[min(20rem,calc(100vw-2rem))]',
          )}
        >
          {opciones.map((o, i) => {
            const nuevoGrupo = o.grupo !== undefined && o.grupo !== opciones[i - 1]?.grupo;
            const seleccionada = o.valor === valor;
            return (
              <li key={o.valor} role="presentation">
                {nuevoGrupo && (
                  <div role="presentation" className="px-2.5 pt-2 pb-1 text-xs font-semibold text-apagado">
                    {o.grupo}
                  </div>
                )}
                <div
                  id={`${id}-op-${i}`}
                  role="option"
                  data-indice={i}
                  aria-selected={seleccionada}
                  // El foco se queda en la lista (aria-activedescendant): el clic no se lo quita y,
                  // si una opción llegara a tener el foco, sus teclas hacen lo mismo que en la lista.
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    teclaLista(e);
                  }}
                  onPointerMove={() => setActiva(i)}
                  onClick={() => elegir(i)}
                  className={cx(
                    'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[15px] text-texto',
                    i === activa && 'bg-superficie-2',
                    seleccionada && 'font-semibold',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{o.texto}</span>
                  {seleccionada && <Check aria-hidden="true" className="size-4 shrink-0 text-acento" />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
