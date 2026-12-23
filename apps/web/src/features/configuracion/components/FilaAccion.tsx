import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cx } from '@/shared/lib/cx';

interface Props {
  icono: ReactNode;
  titulo: string;
  texto?: string;
  /** Acción destructiva: icono y título en rojo. */
  peligro?: boolean;
  deshabilitada?: boolean;
  /** id del texto, para enlazarlo con aria-describedby desde fuera. */
  describedBy?: string;
  cargando?: boolean;
  onClick: () => void;
}

/** Fila de acción de Configuración (icono, título y ayuda, con chevron): detalle del banco, Cuenta. */
export function FilaAccion({ icono, titulo, texto, peligro = false, deshabilitada = false, describedBy, cargando = false, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitada || cargando}
      aria-describedby={describedBy}
      aria-busy={cargando || undefined}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-superficie-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
    >
      <span aria-hidden="true" className={cx('size-5 shrink-0', peligro ? 'text-negativo' : 'text-texto')}>
        {icono}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cx('font-semibold', peligro ? 'text-negativo' : 'text-texto')}>{titulo}</span>
        {texto !== undefined && (
          <span id={describedBy} className="text-sm text-apagado">
            {texto}
          </span>
        )}
      </span>
      {!deshabilitada && <ChevronRight aria-hidden="true" className="size-4 text-apagado" />}
    </button>
  );
}

/** Tarjeta que agrupa filas de acción con separadores. */
export const CLASE_GRUPO_FILAS = 'divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-superficie';
