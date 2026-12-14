import { useEffect, useRef, useState } from 'react';

/**
 * Alto en píxeles de un elemento, actualizado cuando cambia (p. ej. al aparecer los chips de
 * filtros activos). Sirve para colocar algo «sticky» justo debajo de otra pieza «sticky».
 * Sin ResizeObserver (entornos antiguos o de test) se queda en 0.
 */
export function useAlto<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [alto, setAlto] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = () => setAlto(el.getBoundingClientRect().height);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  return [ref, alto] as const;
}
