import { useId, type ReactNode } from 'react';
import { cx } from '@/shared/lib/cx';

export interface PorcionRosco {
  id: string;
  color: string;
  /** Fracción (0–1) del total: solo dibujo, calculada en céntimos `bigint`. */
  fraccion: number;
  /** Relleno rayado (grupo «Resto»). */
  rayado?: boolean;
}

interface Props {
  porciones: readonly PorcionRosco[];
  /** Porción destacada: las demás se apagan. */
  destacada: string | null;
  onElegir: (id: string) => void;
  /** Texto del centro (total o importe de la porción destacada). */
  centro: ReactNode;
  className?: string;
}

const R = 42;
const GROSOR = 13;
const CIRCUNFERENCIA = 2 * Math.PI * R;
/** Hueco entre porciones, en unidades del trazo. */
const HUECO = 1.6;

/**
 * Rosco en SVG (sin librerías): una circunferencia por porción con `stroke-dasharray`, desde las
 * 12 en el sentido de las agujas del reloj. Las porciones son decorativas para el lector de
 * pantalla: la lista de al lado tiene los mismos datos y es la que se maneja con teclado.
 */
export function Rosco({ porciones, destacada, onElegir, centro, className }: Props) {
  const rayado = `rosco-rayado${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const varias = porciones.filter((p) => p.fraccion > 0).length > 1;
  // Dónde empieza cada porción: suma de las anteriores.
  const inicios = porciones.map((_, i) => porciones.slice(0, i).reduce((s, p) => s + p.fraccion * CIRCUNFERENCIA, 0));
  return (
    <div className={cx('relative aspect-square w-full max-w-56', className)}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <defs>
          <pattern id={rayado} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="3" height="3" fill="var(--k-superficie-3)" />
            <rect width="1.2" height="3" fill="var(--k-apagado)" />
          </pattern>
        </defs>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--k-superficie-2)" strokeWidth={GROSOR} />
        {porciones.map((p, i) => {
          const largo = p.fraccion * CIRCUNFERENCIA;
          const inicio = inicios[i] ?? 0;
          if (largo <= 0) return null;
          const visible = Math.max(largo - (varias ? HUECO : 0), 0.4);
          const apagada = destacada !== null && destacada !== p.id;
          return (
            <circle
              key={p.id}
              data-testid="porcion-rosco"
              data-id={p.id}
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={p.rayado ? `url(#${rayado})` : p.color}
              strokeWidth={destacada === p.id ? GROSOR + 3 : GROSOR}
              strokeDasharray={`${visible} ${CIRCUNFERENCIA - visible}`}
              strokeDashoffset={-inicio}
              className={cx('cursor-pointer transition-opacity', apagada && 'opacity-30')}
              onClick={() => onElegir(p.id)}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">{centro}</div>
    </div>
  );
}
