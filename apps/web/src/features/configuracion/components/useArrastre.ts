import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/** Fila (en coordenadas del documento: no cambian al desplazar la página). */
interface Franja {
  top: number;
  alto: number;
}

/** Arrastre en curso, para pintar: qué fila, dónde caería y su desplazamiento ya limitado. */
export interface EstadoArrastre {
  id: string;
  desde: number;
  hasta: number;
  dy: number;
  alto: number;
}

/** Margen (px) junto al borde visible en el que la página se desplaza sola. */
export const ZONA_AUTO = 56;
/** Desplazamiento máximo por fotograma (px). */
export const VELOCIDAD_MAX = 14;

/**
 * Desplazamiento permitido de la fila `desde`: su borde superior no sube del de la primera fila
 * y el inferior no baja del de la última. Si el dedo sigue más allá, se queda en el tope.
 */
export function limitarDesplazamiento(filas: readonly Franja[], desde: number, dy: number): number {
  const fila = filas[desde];
  const primera = filas[0];
  const ultima = filas.at(-1);
  if (fila === undefined || primera === undefined || ultima === undefined) return 0;
  const min = primera.top - fila.top;
  const max = ultima.top + ultima.alto - (fila.top + fila.alto);
  return Math.min(max, Math.max(min, dy));
}

/** Posición en la que caería: la fila cuyo centro queda más cerca del de la arrastrada. */
export function destinoArrastre(filas: readonly Franja[], desde: number, dy: number): number {
  const fila = filas[desde];
  if (fila === undefined) return desde;
  const centro = fila.top + fila.alto / 2 + dy;
  let hasta = desde;
  let mejor = Infinity;
  filas.forEach((r, j) => {
    const d = Math.abs(r.top + r.alto / 2 - centro);
    if (d < mejor) {
      mejor = d;
      hasta = j;
    }
  });
  return hasta;
}

/** Velocidad del desplazamiento automático: negativa cerca del borde de arriba, positiva abajo. */
export function velocidadAuto(y: number, arriba: number, abajo: number): number {
  if (y < arriba + ZONA_AUTO) return -Math.ceil((VELOCIDAD_MAX * Math.min(ZONA_AUTO, arriba + ZONA_AUTO - y)) / ZONA_AUTO);
  if (y > abajo - ZONA_AUTO) return Math.ceil((VELOCIDAD_MAX * Math.min(ZONA_AUTO, y - (abajo - ZONA_AUTO))) / ZONA_AUTO);
  return 0;
}

/** Zona visible entre la cabecera fija y la barra inferior (marcadas con `data-barra-fija`). */
function bordesVisibles(): { arriba: number; abajo: number } {
  const cabecera = document.querySelector('[data-barra-fija="arriba"]');
  const barra = document.querySelector('[data-barra-fija="abajo"]');
  return {
    arriba: Math.max(0, cabecera?.getBoundingClientRect().bottom ?? 0),
    abajo: Math.min(window.innerHeight, barra?.getBoundingClientRect().top ?? window.innerHeight),
  };
}

interface Gesto {
  id: string;
  desde: number;
  hasta: number;
  y0: number;
  scroll0: number;
  ultimoY: number;
  filas: Franja[];
  raf: number | null;
}

/**
 * Arrastre vertical de filas de una lista con el asa (Pointer Events, sin dependencias). La fila
 * no sale de la lista; cerca del borde visible la página se desplaza sola hasta el principio o
 * el final de la lista. Al soltar llama a `onSoltar(desde, hasta)`; si se cancela, no guarda.
 */
export function useArrastre(lista: RefObject<HTMLUListElement | null>, onSoltar: (desde: number, hasta: number) => void) {
  const [arrastre, setArrastre] = useState<EstadoArrastre | null>(null);
  const gesto = useRef<Gesto | null>(null);

  const pintar = (g: Gesto) => {
    const dy = limitarDesplazamiento(g.filas, g.desde, g.ultimoY - g.y0 + (window.scrollY - g.scroll0));
    g.hasta = destinoArrastre(g.filas, g.desde, dy);
    setArrastre({ id: g.id, desde: g.desde, hasta: g.hasta, dy, alto: g.filas[g.desde]?.alto ?? 0 });
  };

  const parar = (g: Gesto) => {
    if (g.raf !== null) cancelAnimationFrame(g.raf);
    g.raf = null;
  };

  /** Un fotograma de desplazamiento automático; sigue mientras el dedo esté en la zona y quede lista. */
  const paso = () => {
    const g = gesto.current;
    const ul = lista.current;
    if (g === null || ul === null) return;
    g.raf = null;
    const { arriba, abajo } = bordesVisibles();
    const v = velocidadAuto(g.ultimoY, arriba, abajo);
    const r = ul.getBoundingClientRect();
    // Lo que queda de lista oculto por ese lado: se detiene al llegar a su principio o final.
    const resto = v < 0 ? Math.max(0, arriba - r.top) : v > 0 ? Math.max(0, r.bottom - abajo) : 0;
    if (resto <= 0) return;
    const antes = window.scrollY;
    window.scrollBy(0, Math.sign(v) * Math.min(Math.abs(v), resto));
    if (window.scrollY === antes) return; // Sin más página que desplazar.
    pintar(g);
    g.raf = requestAnimationFrame(paso);
  };

  const empezar = (e: PointerEvent<HTMLElement>, id: string, i: number) => {
    if (e.button !== 0 || lista.current === null) return;
    const s = window.scrollY;
    const filas = Array.from(lista.current.children, (li) => {
      const r = li.getBoundingClientRect();
      return { top: r.top + s, alto: r.height };
    });
    if ('setPointerCapture' in e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
    gesto.current = { id, desde: i, hasta: i, y0: e.clientY, scroll0: s, ultimoY: e.clientY, filas, raf: null };
    setArrastre({ id, desde: i, hasta: i, dy: 0, alto: filas[i]?.alto ?? 0 });
  };

  const mover = (e: PointerEvent<HTMLElement>) => {
    const g = gesto.current;
    if (g === null) return;
    g.ultimoY = e.clientY;
    pintar(g);
    if (g.raf === null) paso();
  };

  const terminar = (guardar: boolean) => {
    const g = gesto.current;
    if (g === null) return;
    parar(g);
    gesto.current = null;
    setArrastre(null);
    if (guardar && g.hasta !== g.desde) onSoltar(g.desde, g.hasta);
  };

  // Si la lista desaparece a mitad de gesto, no queda un fotograma pendiente.
  useEffect(
    () => () => {
      if (gesto.current !== null) parar(gesto.current);
    },
    [],
  );

  /** Desplazamiento de cada fila: la arrastrada, limitada; las de en medio dejan su hueco. */
  const desplazamiento = (i: number): number => {
    if (arrastre === null) return 0;
    const { desde, hasta, dy, alto } = arrastre;
    if (i === desde) return dy;
    if (desde < hasta && i > desde && i <= hasta) return -alto;
    if (desde > hasta && i >= hasta && i < desde) return alto;
    return 0;
  };

  return {
    arrastre,
    desplazamiento,
    asa: (id: string, i: number) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => empezar(e, id, i),
      onPointerMove: mover,
      onPointerUp: () => terminar(true),
      onPointerCancel: () => terminar(false),
    }),
  };
}
