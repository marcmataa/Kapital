import type { ReactNode } from 'react';
import { CATALOGO_ICONOS, claveIconoDe, estiloCategoria } from '@/shared/lib/iconosCategoria';
import { cx } from '@/shared/lib/cx';

interface Props {
  /** Categoría (o lo que haga falta de ella). Sin categoría: etiqueta genérica en gris. */
  categoria: { icono?: string | null; clave?: string | null; color?: string | null } | undefined;
  tamano?: 'sm' | 'md';
  className?: string;
  /** Superposiciones (p. ej. la insignia de devolución). */
  children?: ReactNode;
}

const TAMANOS = {
  sm: { caja: 'size-8 rounded-lg', icono: 'size-4' },
  md: { caja: 'size-10 rounded-xl', icono: 'size-[18px]' },
} as const;

/**
 * Icono de categoría: recuadro redondeado con el color de la categoría en tinte suave y el icono
 * de línea encima, en ese color ajustado a ≥ 3:1 en cada tema (`.k-icono-categoria`, index.css).
 * Decorativo (aria-hidden): siempre va junto al nombre de la categoría.
 */
export function IconoCategoria({ categoria, tamano = 'md', className, children }: Props) {
  const clave = claveIconoDe(categoria);
  const Icono = CATALOGO_ICONOS[clave].icono;
  const estilo = estiloCategoria(categoria?.color ?? '');
  const t = TAMANOS[tamano];
  return (
    <span
      aria-hidden="true"
      data-icono={clave}
      className={cx(
        'relative flex shrink-0 items-center justify-center',
        t.caja,
        estilo ? 'k-icono-categoria' : 'bg-superficie-3 text-apagado',
        className,
      )}
      style={estilo}
    >
      <Icono className={t.icono} strokeWidth={2} />
      {children}
    </span>
  );
}
