import { AlertTriangle, ArrowRight, Check, Circle, X, type LucideIcon } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import type { ProgresoObjetivo } from '../api/inicioApi';
import { barraAhorro, progresoBarra } from '../lib/calculos';
import type { EstadoObjetivo } from '../lib/objetivos';

export const ESTILO_OBJETIVO: Record<EstadoObjetivo, { icono: LucideIcon; pastilla: string; barra: string }> = {
  dentro: { icono: Check, pastilla: 'bg-positivo-suave text-positivo', barra: 'bg-acento' },
  cerca: { icono: AlertTriangle, pastilla: 'bg-aviso-suave text-aviso', barra: 'bg-aviso' },
  excedido: { icono: X, pastilla: 'bg-negativo-suave text-negativo', barra: 'bg-negativo' },
  conseguido: { icono: Check, pastilla: 'bg-positivo-suave text-positivo', barra: 'bg-positivo' },
  enCamino: { icono: ArrowRight, pastilla: 'bg-superficie-2 text-apagado', barra: 'bg-acento' },
  negativo: { icono: X, pastilla: 'bg-negativo-suave text-negativo', barra: 'bg-negativo' },
  sinEmpezar: { icono: Circle, pastilla: 'bg-superficie-2 text-apagado', barra: 'bg-acento' },
  detras: { icono: AlertTriangle, pastilla: 'bg-aviso-suave text-aviso', barra: 'bg-aviso' },
};

/** ¿Las cifras del objetivo van en rojo? (límite excedido o ahorro con el balance en negativo). */
export const enRojo = (estado: EstadoObjetivo) => estado === 'excedido' || estado === 'negativo';

/** Pastilla de estado con icono, texto y color (nunca solo el color). */
export function PastillaEstado({ estado }: { estado: EstadoObjetivo }) {
  const t = useT('inicio');
  const { icono: Icono, pastilla } = ESTILO_OBJETIVO[estado];
  return (
    <span
      data-testid="estado-objetivo"
      data-estado={estado}
      className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold', pastilla)}
    >
      <Icono aria-hidden="true" className="size-3.5" />
      {t(`objetivos.estado.${estado}`)}
    </span>
  );
}

interface Props {
  objetivo: ProgresoObjetivo;
  estado: EstadoObjetivo;
  /** Nombre accesible de la barra (el nombre completo del objetivo). */
  etiqueta: string;
  /** Lectura completa para lectores de pantalla (cifras · estado · detalle). */
  texto: string;
}

/**
 * Barra de progreso de un objetivo. Límite: actual/límite de 0 a 100 %. Ahorro: barra tipo
 * «bullet» con el 0 marcado (un balance negativo se dibuja hacia la izquierda) y la marca del
 * objetivo (auditoría F21). Solo geometría: las cifras vienen de SQL.
 */
export function BarraObjetivo({ objetivo: o, estado, etiqueta, texto }: Props) {
  const { barra } = ESTILO_OBJETIVO[estado];
  const pct = progresoBarra(o.actual, o.importe);
  const ahorro = o.tipo === 'ahorro_mensual' ? barraAhorro(o.actual, o.importe) : null;
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={texto}
      className="relative h-2.5 rounded-full bg-borde"
    >
      {ahorro === null ? (
        <div data-estado={estado} className={cx('h-full rounded-full', barra)} style={{ width: `${pct}%` }} />
      ) : (
        <>
          {/* Balance negativo: barra vacía (el estado ya lo dice en rojo). */}
          {estado !== 'negativo' && (
            <div
              data-estado={estado}
              className={cx('absolute inset-y-0 rounded-full', barra)}
              style={{ left: `${ahorro.desde}%`, width: `${ahorro.ancho}%` }}
            />
          )}
          {ahorro.cero > 0 && (
            <span
              data-testid="cero-ahorro"
              className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-texto"
              style={{ left: `${ahorro.cero}%` }}
            />
          )}
          <span
            data-testid="marca-objetivo"
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-texto"
            style={{ left: `${ahorro.objetivo}%` }}
          />
        </>
      )}
    </div>
  );
}
