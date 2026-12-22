import { useLayoutEffect, useState } from 'react';

/**
 * Escritorio de Inicio: ¿cabe el resumen del mes (Ingresos | Gasto neto | Balance) en la fila de la
 * cabecera, entre el saludo y el selector de mes? La fila es una rejilla 1fr · auto · 1fr (como la
 * de Estadísticas): cabe si el resumen más dos columnas del ancho del selector caben en el ancho de
 * la rejilla. Si no (anchos menores o importes largos), el resumen baja a su propia fila: nunca se
 * corta ni se solapa. Sin ResizeObserver (tests), se supone que cabe.
 */
export function useResumenEnCabecera() {
  const [rejilla, setRejilla] = useState<HTMLElement | null>(null);
  const [resumen, setResumen] = useState<HTMLElement | null>(null);
  const [mes, setMes] = useState<HTMLElement | null>(null);
  const [cabe, setCabe] = useState(true);

  useLayoutEffect(() => {
    if (!rejilla || !resumen || !mes || typeof ResizeObserver === 'undefined') return;
    const medir = () => {
      // Hueco entre columnas en píxeles (dibujo, no dinero).
      const hueco = Number(getComputedStyle(rejilla).columnGap.replace('px', '')) || 0;
      setCabe(resumen.offsetWidth + 2 * mes.offsetWidth + 2 * hueco <= rejilla.clientWidth);
    };
    medir();
    const observador = new ResizeObserver(medir);
    for (const el of [rejilla, resumen, mes]) observador.observe(el);
    return () => observador.disconnect();
  }, [rejilla, resumen, mes]);

  return { cabe, refRejilla: setRejilla, refResumen: setResumen, refMes: setMes };
}
