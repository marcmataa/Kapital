import { useState } from 'react';
import { Link } from 'react-router';
import { useColorCategoriaCatalogo, useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { sumarMeses } from '@/shared/lib/fechas';
import { Card } from '@/shared/ui';
import { useLocale } from '../hooks/useLocale';
import { cambiosPrincipales } from '../lib/analisisMes';
import { mesEnFrase } from '../lib/formato';
import type { DatosAnalisis, FraseCambio } from '../schemas/esquemas';

/** En móvil se ven 2 y «Ver más». */
const EN_MOVIL = 2;

interface Props {
  datos: DatosAnalisis;
  /** Frases de la IA en el idioma de la interfaz (por nombre de categoría en la base). */
  frases: FraseCambio[];
  className?: string;
}

/**
 * Qué cambió: las 4 categorías con mayor variación absoluta de gasto neto frente al mes anterior,
 * con barra divergente (izquierda: gastaste menos; derecha: más) y la frase de la IA. Si no hay
 * frase (análisis antiguos), la app pone «De X a Y». «Ver todas» lleva a Estadísticas en ese mes.
 */
export function TarjetaCambios({ datos, frases, className }: Props) {
  const t = useT('analisis');
  const locale = useLocale();
  const nombreCategoria = useNombreCategoriaCatalogo();
  const color = useColorCategoriaCatalogo();
  const [todas, setTodas] = useState(false);
  const cambios = cambiosPrincipales(datos.comparativa_categorias);
  const conAnterior = datos.resumen_mes_anterior !== null;
  const euros = (v: string) => formatearEuros(v, locale);

  return (
    <Card
      data-testid="que-cambio"
      className={cx('flex flex-col', className)}
      titulo={
        conAnterior
          ? t('cambios.titulo', { mes: mesEnFrase(sumarMeses(datos.mes, -1), locale) })
          : t('cambios.tituloSinAnterior')
      }
      accion={
        <Link to={`/estadisticas?mes=${datos.mes.slice(0, 7)}`} className="-my-3 inline-flex min-h-11 items-center text-sm font-medium text-enlace hover:underline">
          {t('cambios.verTodas')}
        </Link>
      }
    >
      {!conAnterior || cambios.length === 0 ? (
        <p className="text-sm text-apagado">{t(conAnterior ? 'cambios.sinCambios' : 'cambios.sinAnterior')}</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {cambios.map((c, i) => {
              const frase = frases.find((f) => f.categoria === c.nombre)?.texto ?? t('cambios.deA', { antes: euros(c.gasto_anterior), ahora: euros(c.gasto) });
              return (
                <li
                  key={c.nombre}
                  data-testid="cambio-categoria"
                  className={cx('flex flex-col gap-2 border-t border-borde py-3 first:border-t-0 first:pt-0', i >= EN_MOVIL && !todas && 'max-sm:hidden')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-texto">
                      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color(c.nombre, null) ?? 'var(--color-apagado)' }} />
                      <span className="truncate">{nombreCategoria({ nombre: c.nombre })}</span>
                    </span>
                    <span className={cx('cifras shrink-0 font-semibold', c.menos ? 'text-positivo' : 'text-negativo')}>
                      {formatearEuros(c.diferencia, locale, { signo: 'siempre' })}
                    </span>
                  </div>
                  {/* Barra divergente: el centro es «igual que el mes anterior». */}
                  <div aria-hidden="true" className="relative h-2 rounded-full bg-superficie-2">
                    <span className="absolute inset-y-[-3px] left-1/2 w-0.5 -translate-x-1/2 rounded bg-apagado" />
                    <span
                      className={cx('absolute inset-y-0 rounded-full', c.menos ? 'right-1/2 bg-positivo' : 'left-1/2 bg-negativo')}
                      style={{ width: `${c.largo / 2}%` }}
                    />
                  </div>
                  <p className="text-sm text-apagado">{frase}</p>
                </li>
              );
            })}
          </ul>
          {cambios.length > EN_MOVIL && (
            <button
              type="button"
              onClick={() => setTodas((v) => !v)}
              aria-expanded={todas}
              className="min-h-11 self-start text-sm font-medium text-enlace hover:underline sm:hidden"
            >
              {t(todas ? 'cambios.verMenos' : 'cambios.verMas')}
            </button>
          )}
          <div className="mt-auto flex justify-between border-t border-borde pt-3 text-sm text-apagado">
            <span>{t('cambios.menos')}</span>
            <span>{t('cambios.mas')}</span>
          </div>
        </>
      )}
    </Card>
  );
}
