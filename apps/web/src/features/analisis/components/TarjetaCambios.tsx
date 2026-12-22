import { useState } from 'react';
import { Link } from 'react-router';
import { useListarCategoriasQuery } from '@/shared/api/catalogos';
import { useColorCategoriaCatalogo, useNombreCategoriaCatalogo } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { aCentimos, formatearEuros } from '@/shared/lib/dinero';
import { cx } from '@/shared/lib/cx';
import { finDeMes, sumarMeses } from '@/shared/lib/fechas';
import { Card } from '@/shared/ui';
import { useAnalisisGastosCategoriasQuery } from '../api/analisisApi';
import { useLocale } from '../hooks/useLocale';
import { causaCategoria, fraseValida, type CausaCategoria } from '../lib/causas';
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
 * con barra divergente (izquierda: gastaste menos; derecha: más) y su causa, decidida en código
 * (lib/causas.ts): la frase de la IA solo se muestra si nombra esa causa (también en análisis ya
 * guardados); si no, la app la redacta, o pone «De X a Y, con N compras frente a M» si no hay causa.
 * «Ver todas» lleva a Estadísticas en ese mes.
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
  const categorias = useListarCategoriasQuery();
  const ids = new Map(
    (categorias.data ?? []).filter((c) => c.tipo === 'gasto' && cambios.some((x) => x.nombre === c.nombre)).map((c) => [c.nombre, c.id]),
  );
  const gastos = useAnalisisGastosCategoriasQuery(
    { desde: sumarMeses(datos.mes, -1), hasta: finDeMes(datos.mes), categorias: [...ids.values()].sort() },
    { skip: !conAnterior || categorias.data === undefined },
  );
  const mesAnterior = mesEnFrase(sumarMeses(datos.mes, -1), locale);
  const compras = (n: number) => t(n === 1 ? 'cambios.compra' : 'cambios.compras', { n: String(n) });
  const fraseDe = (c: (typeof cambios)[number]): string | null => {
    const deA = t('cambios.deA', { antes: euros(c.gasto_anterior), ahora: euros(c.gasto) });
    if (gastos.data === undefined) return gastos.isError ? deA : null;
    const id = ids.get(c.nombre);
    const r: CausaCategoria = causaCategoria(c.diferencia, datos.mes, gastos.data.filter((g) => g.categoria_id === id));
    if (r.causa === null) {
      // Uno de los dos meses a 0 €: sin «De 0,00 € a…».
      if (aCentimos(c.gasto_anterior) === 0n) return t('cambios.soloEste', { compras: compras(r.compras), mes: mesAnterior });
      if (aCentimos(c.gasto) === 0n) return t('cambios.soloAnterior', { mes: mesAnterior, importe: euros(c.gasto_anterior) });
      return t('cambios.deACompras', { antes: euros(c.gasto_anterior), ahora: euros(c.gasto), actual: compras(r.compras), anterior: String(r.comprasAnterior) });
    }
    const ia = frases.find((f) => f.categoria === c.nombre)?.texto;
    if (ia !== undefined && fraseValida(ia, r.causa)) return ia;
    return t(r.causa.sentido === 'sube' ? 'cambios.causaSube' : 'cambios.causaBaja', {
      mes: mesAnterior,
      importe: euros(r.causa.importe),
      descripcion: r.causa.descripcion,
    });
  };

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
          <ul className="flex flex-1 flex-col justify-between">
            {cambios.map((c, i) => {
              const frase = fraseDe(c);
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
                  {frase === null ? (
                    <span aria-hidden="true" className="h-5 w-2/3 animate-pulse rounded bg-superficie-2" />
                  ) : (
                    <p className="text-sm text-apagado">{frase}</p>
                  )}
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
