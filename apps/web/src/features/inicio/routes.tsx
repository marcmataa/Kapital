import { lazy } from 'react';
import type { RutasFeature } from '@/app/rutas';
import { cargarPaginaObjetivos } from './precarga';

const PaginaInicio = lazy(() => import('./pages/PaginaInicio'));
// Con el mismo cargador que precarga «Ver todos los objetivos» (precarga.ts).
const PaginaObjetivos = lazy(cargarPaginaObjetivos);

/** Rutas de la feature «inicio». Solo esta feature edita este fichero. */
const rutas: RutasFeature = {
  app: [
    { index: true, element: <PaginaInicio /> },
    // «Ver todos los objetivos» de Inicio: el listado completo con su gestión.
    { path: 'objetivos', element: <PaginaObjetivos /> },
  ],
};

export default rutas;
