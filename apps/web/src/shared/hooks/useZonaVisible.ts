import { useSyncExternalStore } from 'react';

/*
 * Zona visible de la pantalla. En iOS el teclado no encoge la página, solo la zona visible
 * (`visualViewport`): las hojas se colocan y se miden sobre ella para que el teclado no tape
 * nada. Sin `visualViewport` (o en los tests), la ventana entera.
 */
function suscribir(aviso: () => void): () => void {
  const vv = window.visualViewport;
  vv?.addEventListener('resize', aviso);
  vv?.addEventListener('scroll', aviso);
  window.addEventListener('resize', aviso);
  return () => {
    vv?.removeEventListener('resize', aviso);
    vv?.removeEventListener('scroll', aviso);
    window.removeEventListener('resize', aviso);
  };
}

/** 'arriba|alto|altoVentana' (texto: una instantánea estable para useSyncExternalStore). */
function instantanea(): string {
  const vv = window.visualViewport;
  const alto = vv?.height ?? window.innerHeight;
  return `${Math.round(vv?.offsetTop ?? 0)}|${Math.round(alto)}|${Math.round(window.innerHeight)}`;
}

export interface ZonaVisible {
  /** Distancia desde arriba de la ventana hasta la zona visible (px). */
  arriba: number;
  /** Alto visible (px). */
  alto: number;
  /** true si la zona visible es menor que la ventana: el teclado está abierto. */
  teclado: boolean;
}

export function useZonaVisible(): ZonaVisible {
  const [arriba = 0, alto = 0, ventana = 0] = useSyncExternalStore(suscribir, instantanea, () => '0|0|0')
    .split('|')
    .map(Number);
  return { arriba, alto, teclado: ventana - alto >= 1 };
}
