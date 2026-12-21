import { Link } from 'react-router';
import { useListarObjetivosQuery } from '@/shared/api/catalogos';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { inicioDeMes, sumarMeses } from '@/shared/lib/fechas';
import { Card } from '@/shared/ui';
import { aceptadosDelMes } from '@/features/analisis/lib/analisisMes';
import { rutaDeMes } from '@/features/analisis/lib/meses';
import { useInicioProgresoObjetivosQuery } from '../api/inicioApi';
import { useTextosObjetivo } from '../hooks/useTextosObjetivo';
import { estadoObjetivo } from '../lib/objetivos';
import { BarraObjetivo, enRojo, TextoEstado } from './BarraObjetivo';

/**
 * Plan del mes en curso: progreso de los objetivos aceptados desde el análisis del mes anterior,
 * calculado en SQL (progreso_objetivos), sin IA. Oculto si no se aceptó ninguno.
 */
export function PlanDelMes({ hoy, className }: { hoy: string; className?: string }) {
  const t = useT('inicio');
  const progreso = useInicioProgresoObjetivosQuery(hoy);
  const objetivos = useListarObjetivosQuery();
  const { nombre, progreso: textoProgreso, euros } = useTextosObjetivo(true);
  const mesActual = inicioDeMes(hoy);
  const aceptados = aceptadosDelMes(progreso.currentData ?? [], objetivos.data ?? [], mesActual);
  if (aceptados.length === 0) return null;

  return (
    <Card
      data-testid="plan-del-mes"
      className={className}
      titulo={t('plan.titulo')}
      accion={
        <Link to={rutaDeMes(sumarMeses(mesActual, -1))} className="text-sm text-enlace hover:underline">
          {t('plan.verAnalisis')}
        </Link>
      }
    >
      <ul className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
        {aceptados.map((o) => {
          const estado = estadoObjetivo(o, hoy);
          const titulo = nombre(o);
          return (
            <li key={o.objetivo_id} className="flex min-w-0 flex-col gap-1.5 border-t border-borde py-2.5">
              <span className="truncate text-sm font-semibold text-texto">{titulo}</span>
              <BarraObjetivo fina objetivo={o} estado={estado} etiqueta={titulo} texto={textoProgreso(o)} />
              <span className="flex items-center justify-between gap-2">
                <span className={cx('cifras text-xs', enRojo(estado) ? 'text-negativo' : 'text-apagado')}>
                  {euros(o.actual)} / {euros(o.importe)}
                </span>
                <TextoEstado estado={estado} />
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
