import { useLayoutEffect, useState, type RefObject } from 'react';

export interface AjusteFilas {
  /** Filas que se pintan. */
  n: number;
  /** Alto de cada fila (px) para que la última acabe justo abajo; null = alto natural (no llena). */
  alto: number | null;
  /** Alto mínimo de la celda para que quepan `minimo` filas (px). */
  altoMinimo: number;
}

interface Opciones {
  /** Sin medir (móvil, tests): devuelve null. */
  activo: boolean;
  /** Filas disponibles en total. */
  total: number;
  minimo?: number;
  maximo?: number;
  /** Envoltorio de la tarjeta, en absoluto dentro de su celda: la celda marca el alto H. */
  raiz: RefObject<HTMLElement | null>;
  /** Lista visible (se mide dónde empieza, no su alto). */
  lista: RefObject<HTMLElement | null>;
  /** Fila de muestra, invisible y fuera del flujo: da el alto natural de una fila. */
  muestra: RefObject<HTMLElement | null>;
}

/**
 * Cuántas filas caben en una tarjeta que se ajusta al alto de su celda (Últimos movimientos de
 * Inicio, Mayores movimientos de Análisis). disponible = H − inicio de la lista − margen inferior;
 * n = ⌊disponible / alto natural⌋ entre `minimo` y `maximo`, y cada fila mide disponible / n. Con
 * menos de n filas en total, la tarjeta termina en la última. La tarjeta no influye en H (va en
 * absoluto) y el alto mínimo solo depende de la fila de muestra: medir nunca entra en bucle. Se
 * mide en un layout effect, antes de pintar: sin saltos visibles.
 */
export function useFilasQueCaben({ activo, total, minimo = 1, maximo = Infinity, raiz, lista, muestra }: Opciones): AjusteFilas | null {
  const [ajuste, setAjuste] = useState<AjusteFilas | null>(null);

  useLayoutEffect(() => {
    const el = raiz.current;
    const celda = el?.parentElement;
    if (!activo || !el || !celda) return;
    const medir = () => {
      const fila = muestra.current;
      const ul = lista.current;
      const tarjeta = el.firstElementChild;
      if (!fila || !ul || !(tarjeta instanceof HTMLElement)) return;
      const inicioLista = ul.getBoundingClientRect().top - tarjeta.getBoundingClientRect().top;
      const estilo = getComputedStyle(tarjeta);
      // Píxeles de CSS ('20px'), no importes.
      const px = (v: string) => Number(v.replace('px', '')) || 0;
      const margenInferior = px(estilo.paddingBottom) + px(estilo.borderBottomWidth);
      const natural = fila.getBoundingClientRect().height;
      if (natural <= 0) return;
      const altoMinimo = Math.ceil(inicioLista + Math.min(minimo, total) * natural + margenInferior);
      const disponible = Math.max(celda.getBoundingClientRect().height, altoMinimo) - inicioLista - margenInferior;
      const n = Math.min(maximo, Math.max(minimo, Math.floor(disponible / natural)));
      // Con n filas, se estiran hasta abajo (también al llegar al máximo: la tarjeta absorbe el
      // sobrante). Con menos movimientos que n, la tarjeta termina en la última, con su alto natural.
      const siguiente: AjusteFilas = total >= n ? { n, alto: disponible / n, altoMinimo } : { n: total, alto: null, altoMinimo };
      setAjuste((a) =>
        a && a.n === siguiente.n && a.altoMinimo === siguiente.altoMinimo && Math.abs((a.alto ?? 0) - (siguiente.alto ?? 0)) < 0.5 ? a : siguiente,
      );
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(medir);
    observador.observe(celda);
    if (muestra.current) observador.observe(muestra.current);
    return () => observador.disconnect();
  }, [activo, total, minimo, maximo, raiz, lista, muestra]);

  // Sin medir, null: el último ajuste no vale (otro ancho, otra disposición).
  return activo ? ajuste : null;
}
