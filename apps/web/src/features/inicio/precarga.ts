import type { ComponentType } from 'react';

/**
 * Carga del chunk de /objetivos, una sola vez (la promesa se guarda). La usan la ruta (lazy) y
 * «Ver todos los objetivos», que la lanza en cuanto el enlace se ve o recibe hover, foco o un
 * toque: al hacer clic el chunk ya está y /objetivos se pinta sin pasar por la pantalla de carga.
 */
type ModuloObjetivos = { default: ComponentType };

let paginaObjetivos: Promise<ModuloObjetivos> | null = null;

export function cargarPaginaObjetivos(): Promise<ModuloObjetivos> {
  paginaObjetivos ??= import('./pages/PaginaObjetivos');
  return paginaObjetivos;
}

/** Precarga sin esperar ni romper nada si falla (al navegar se reintentará con el lazy de la ruta). */
export function precargarPaginaObjetivos(): void {
  cargarPaginaObjetivos().catch(() => {
    paginaObjetivos = null;
  });
}
