import { Link } from 'react-router';
import { PiggyBank } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { Card } from '@/shared/ui';
import { useInicioProgresoObjetivosQuery, type ProgresoObjetivo } from '../api/inicioApi';
import { useTextosObjetivo } from '../hooks/useTextosObjetivo';
import { mesLargo } from '../lib/calculos';
import { estadoObjetivo, objetivosDeInicio } from '../lib/objetivos';
import { BarraObjetivo, enRojo, PastillaEstado } from './BarraObjetivo';
import { ErrorCarga, Esqueleto } from './Estados';

interface Props {
  hoy: string;
}

/** Ruta del listado completo de objetivos, con su gestión (añadir, editar y eliminar). */
export const RUTA_OBJETIVOS = '/objetivos';

const COLOR_HEX = /^#[0-9a-f]{6}$/i;

/** Icono del objetivo (decorativo: el nombre va al lado). Ahorro: hucha. Límite: el icono y color de su categoría o su inicial. */
function IconoObjetivo({ objetivo, categoria }: { objetivo: ProgresoObjetivo; categoria: Categoria | undefined }) {
  const base = 'inline-flex size-7 shrink-0 items-center justify-center rounded-xl';
  if (objetivo.tipo === 'ahorro_mensual') {
    return (
      <span aria-hidden="true" className={cx(base, 'bg-positivo-suave text-positivo')}>
        <PiggyBank className="size-4" />
      </span>
    );
  }
  const color = categoria && COLOR_HEX.test(categoria.color) ? categoria.color : null;
  const inicial = Array.from(categoria?.nombre.trim() ?? '')[0]?.toLocaleUpperCase() ?? '·';
  return (
    <span
      aria-hidden="true"
      className={cx(base, !color && 'bg-superficie-2 text-apagado')}
      style={color ? { backgroundColor: `${color}2e`, color } : undefined}
    >
      {categoria?.icono ? (
        <span className="text-base leading-none">{categoria.icono}</span>
      ) : (
        <span className="text-xs font-semibold">{inicial}</span>
      )}
    </span>
  );
}

/**
 * Objetivos en Inicio: como mucho 3 (`objetivosDeInicio`: la meta de ahorro si existe, luego los
 * límites excedidos y luego los más próximos a alcanzarse). Cada uno con su icono, «Nombre ·
 * actual / meta», su estado, la barra y cuánto falta o sobra (cifras de `progreso_objetivos`,
 * SQL). «Ver todos los objetivos» lleva al listado completo, donde se añaden, editan y eliminan.
 * Siempre del mes en curso, aunque se mire un mes cerrado.
 */
export function ResumenObjetivos({ hoy }: Props) {
  const t = useT('inicio');
  const { locale } = useIdioma();
  const progreso = useInicioProgresoObjetivosQuery(hoy);
  const { nombre, nombreCorto, progreso: textoProgreso, detalle, detalleCorto, categoriaDe } = useTextosObjetivo();
  const datos = progreso.currentData;

  return (
    <Card
      titulo={t('objetivos.titulo', { mes: mesLargo(hoy, locale) })}
    >
      {progreso.isError ? (
        <ErrorCarga onReintentar={() => void progreso.refetch()} />
      ) : datos === undefined ? (
        <div className="flex flex-col gap-4">
          <Esqueleto className="h-10" />
          <Esqueleto className="h-10" />
        </div>
      ) : datos.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-apagado">{t('objetivos.vacio')}</p>
          <Link to={RUTA_OBJETIVOS} className="rounded focus-visible:outline-2 focus-visible:outline-acento text-sm font-semibold text-enlace hover:underline">
            {t('objetivos.anadir')}
          </Link>
        </div>
      ) : (
        <>
        <ul aria-label={t('objetivos.listaInicio')} className="flex flex-col gap-4">
          {objetivosDeInicio(datos).map((o) => {
            const estado = estadoObjetivo(o);
            const cifras = textoProgreso(o);
            const linea = detalleCorto(o);
            const completo = detalle(o);
            const rojo = enRojo(estado);
            return (
              <li key={o.objetivo_id} data-testid="objetivo-inicio" className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <IconoObjetivo objetivo={o} categoria={categoriaDe(o)} />
                    <span className="min-w-0 text-texto">
                      {nombreCorto(o)}
                      <span className="text-apagado"> · </span>
                      <span className={cx('cifras', rojo ? 'text-negativo' : 'text-apagado')}>{cifras}</span>
                    </span>
                  </span>
                  <PastillaEstado estado={estado} />
                </div>
                <BarraObjetivo
                  objetivo={o}
                  estado={estado}
                  etiqueta={nombre(o)}
                  texto={[cifras, t(`objetivos.estado.${estado}`), ...(completo === null ? [] : [completo])].join(' · ')}
                />
                {linea !== null && (
                  <p data-testid="detalle-objetivo" className={cx('cifras text-xs', rojo ? 'text-negativo' : 'text-apagado')}>
                    {linea}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {/* Al final, como «Ver todas las cuentas»: el listado completo y su gestión (añadir, editar, eliminar). */}
        <Link to={RUTA_OBJETIVOS} className="rounded focus-visible:outline-2 focus-visible:outline-acento mt-4 inline-block text-sm font-medium text-enlace hover:underline">
          {t('objetivos.verTodos')}
        </Link>
        </>
      )}
    </Card>
  );
}
