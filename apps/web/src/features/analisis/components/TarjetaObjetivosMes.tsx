import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { Card } from '@/shared/ui';
import { useLocale } from '../hooks/useLocale';
import { estadoObjetivoMes } from '../lib/analisisMes';
import { mesEnFrase } from '../lib/formato';
import type { ObjetivoAnalisis } from '../schemas/esquemas';

const ETIQUETA = { cumplido: 'objetivos.cumplido', superado: 'objetivos.superado', no_alcanzado: 'objetivos.noAlcanzado' } as const;

/**
 * Objetivos que había en el mes analizado y si se cumplieron (snapshot del análisis). Se
 * ven los no cumplidos y el resto tras «Ver todos».
 */
export function TarjetaObjetivosMes({
  mes,
  objetivos,
  completos = false,
  className,
}: {
  mes: string;
  objetivos: ObjetivoAnalisis[];
  /** En columnas (desde 1024 px): todos, sin «Ver todos». */
  completos?: boolean;
  className?: string;
}) {
  const t = useT('analisis');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const [todos, setTodos] = useState(false);
  const filas = objetivos
    .map((o) => ({ o, estado: estadoObjetivoMes(o) }))
    .filter((f): f is { o: ObjetivoAnalisis; estado: NonNullable<typeof f.estado> } => f.estado !== null);
  if (filas.length === 0) return null;
  const cumplidos = filas.filter((f) => f.estado === 'cumplido').length;
  // Si todos se cumplieron, no hay nada que esconder.
  const plegables = !completos && cumplidos < filas.length ? cumplidos : 0;

  return (
    <Card
      data-testid="objetivos-mes"
      className={cx('flex flex-col', className)}
      titulo={t('objetivos.titulo', { mes: mesEnFrase(mes, locale) })}
      accion={
        <span className="cifras text-sm font-semibold text-texto">
          {t('objetivos.cuenta', { cumplidos: String(cumplidos), total: String(filas.length) })}
        </span>
      }
    >
      <ul className="flex flex-col">
        {filas.map(({ o, estado }) => {
          const ok = estado === 'cumplido';
          const Icono = ok ? Check : X;
          return (
            <li
              key={`${o.tipo}-${o.categoria ?? ''}`}
              data-testid="objetivo-mes"
              className={cx('flex items-center gap-3 border-t border-borde py-2.5 first:border-t-0', ok && plegables > 0 && !todos && 'hidden')}
            >
              <span
                aria-hidden="true"
                className={cx('flex size-7 shrink-0 items-center justify-center rounded-lg', ok ? 'bg-positivo-suave text-positivo' : 'bg-negativo-suave text-negativo')}
              >
                <Icono className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-texto">
                {o.tipo === 'limite_categoria' && o.categoria !== null
                  ? t('objetivos.limite', { categoria: nombreCategoria({ nombre: o.categoria }) })
                  : t('objetivos.ahorro')}
              </span>
              <span className={cx('shrink-0 font-semibold', ok ? 'text-positivo' : 'text-negativo')}>{t(ETIQUETA[estado])}</span>
            </li>
          );
        })}
      </ul>
      {plegables > 0 && (
        <button
          type="button"
          onClick={() => setTodos((v) => !v)}
          aria-expanded={todos}
          className="min-h-11 self-start text-sm font-medium text-enlace hover:underline"
        >
          {t(todos ? 'objetivos.verMenos' : 'objetivos.verTodos')}
        </button>
      )}
    </Card>
  );
}
