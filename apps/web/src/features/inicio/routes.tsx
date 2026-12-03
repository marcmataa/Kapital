import { lazy } from 'react';
import type { RutasFeature } from '@/app/rutas';

const PaginaInicio = lazy(() => import('./pages/PaginaInicio'));
const PaginaObjetivos = lazy(() => import('./pages/PaginaObjetivos'));

/** Rutas de la feature «inicio». Solo esta feature edita este fichero. */
const rutas: RutasFeature = {
  app: [
    { index: true, element: <PaginaInicio /> },
    // «Ver todos los objetivos» de Inicio: el listado completo con su gestión.
    { path: 'objetivos', element: <PaginaObjetivos /> },
  ],
};

export default rutas;
