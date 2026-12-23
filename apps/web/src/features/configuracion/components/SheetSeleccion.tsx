import type { ReactNode } from 'react';
import { cx } from '@/shared/lib/cx';
import { Sheet } from '@/shared/ui';
import { CLASE_TIRADOR } from './hoja';

export interface OpcionSeleccion<T extends string> {
  valor: T;
  etiqueta: string;
  ayuda?: string;
  icono?: ReactNode;
}

interface Props<T extends string> {
  titulo: string;
  /** Aviso bajo el título («Solo en este dispositivo», «en todos tus dispositivos»). */
  subtitulo: string;
  opciones: readonly OpcionSeleccion<T>[];
  valor: T;
  onElegir: (valor: T) => void;
  onCerrar: () => void;
}

/**
 * Panel de selección sobre el menú (Apariencia, Idioma · 3C): una opción por fila, como radios.
 * Elegir aplica al momento; el panel se cierra con la X, Escape o tocando fuera.
 */
export function SheetSeleccion<T extends string>({ titulo, subtitulo, opciones, valor, onElegir, onCerrar }: Props<T>) {
  return (
    <Sheet
      abierto
      onCerrar={onCerrar}
      className={CLASE_TIRADOR}
      titulo={
        <>
          {titulo}
          <span className="mt-0.5 block text-sm font-normal text-apagado">{subtitulo}</span>
        </>
      }
    >
      <div role="radiogroup" aria-label={titulo} className="flex flex-col gap-3 pb-2">
        {opciones.map((o) => {
          const activa = o.valor === valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={activa}
              onClick={() => onElegir(o.valor)}
              className={cx(
                'flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                activa ? 'border-acento bg-acento-suave' : 'border-borde hover:border-borde-fuerte',
              )}
            >
              {o.icono !== undefined && (
                <span aria-hidden="true" className={cx('size-5 shrink-0', activa ? 'text-acento' : 'text-texto')}>
                  {o.icono}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold text-texto">{o.etiqueta}</span>
                {o.ayuda !== undefined && <span className="text-sm text-apagado">{o.ayuda}</span>}
              </span>
              <span
                aria-hidden="true"
                className={cx(
                  'size-5 shrink-0 rounded-full border-2',
                  activa ? 'border-acento bg-acento shadow-[inset_0_0_0_3px_var(--color-superficie)]' : 'border-borde-fuerte',
                )}
              />
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
