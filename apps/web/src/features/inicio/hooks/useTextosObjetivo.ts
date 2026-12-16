import { useListarCategoriasQuery, type Categoria } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { nombreCategoria as nombreVisible } from '@/shared/lib/categorias';
import { formatearEuros } from '@/shared/lib/dinero';
import type { ProgresoObjetivo } from '../api/inicioApi';
import { restarImportes } from '../lib/calculos';

/**
 * Textos de un objetivo, comunes a la tarjeta completa (`TarjetaObjetivos`, en Inicio y en /objetivos). Las cifras vienen de SQL (`progreso_objetivos`); aquí solo se
 * formatean (y el margen de un límite es una resta exacta en céntimos).
 */
export function useTextosObjetivo(compacto = false) {
  const t = useT('inicio');
  const tc = useT('common');
  const { locale } = useIdioma();
  const categorias = useListarCategoriasQuery();
  // Compacto (Inicio): sin «,00» en los importes redondos.
  const euros = (v: string) => formatearEuros(v, locale, { sinCentimosSiRedondo: compacto });

  const categoriaDe = (o: Pick<ProgresoObjetivo, 'categoria_id'>): Categoria | undefined =>
    (categorias.data ?? []).find((c) => c.id === o.categoria_id);

  const nombreCategoria = (o: Pick<ProgresoObjetivo, 'categoria_id'>) => {
    const categoria = categoriaDe(o);
    return categoria ? nombreVisible(categoria, tc) : t('objetivos.categoriaDesconocida');
  };

  /** «Ahorrar 400,00 € al mes» / «Restaurantes por debajo de 175,00 €». */
  const nombre = (o: ProgresoObjetivo) =>
    o.tipo === 'ahorro_mensual'
      ? t('objetivos.ahorro', { importe: euros(o.importe) })
      : t('objetivos.limite', { categoria: nombreCategoria(o), importe: euros(o.importe) });

  /** «100,00 € / 500,00 €». */
  const progreso = (o: ProgresoObjetivo) => t('objetivos.progreso', { actual: euros(o.actual), objetivo: euros(o.importe) });

  /**
   * Línea bajo la barra: cuánto se ha pasado un límite, cuánto margen le queda o cuánto falta
   * por ahorrar, en cuántos días y a cuánto al día.
   */
  const detalle = (o: ProgresoObjetivo): string | null => {
    if (o.exceso !== null) return t('objetivos.excedidoEn', { importe: euros(o.exceso) });
    if (o.tipo === 'limite_categoria') {
      return t('objetivos.margen', { importe: euros(restarImportes(o.importe, o.actual)) });
    }
    if (o.tipo === 'ahorro_mensual' && o.restante !== null && o.ahorro_diario_necesario !== null) {
      return t(o.dias_restantes === 1 ? 'objetivos.faltanUltimoDia' : 'objetivos.faltan', {
        importe: euros(o.restante),
        dias: o.dias_restantes,
        diario: euros(o.ahorro_diario_necesario),
      });
    }
    return null;
  };

  return { nombre, progreso, detalle, categoriaDe, euros };
}
