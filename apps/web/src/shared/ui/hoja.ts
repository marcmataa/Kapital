/**
 * Clases comunes de las hojas (`Sheet`) de Configuración y Objetivos:
 * - TIRADOR: el asa de la hoja inferior del móvil (desde `sm` es un modal y no se ve).
 * - BOTONES / BOTON: botones apilados a ancho completo en móvil, con el principal arriba (va el
 *   último en el código), y en línea a la derecha desde `sm`.
 * - PIE_FIJO: botones de un formulario largo, pegados abajo y siempre visibles al desplazar.
 *   Lleva `data-pie-formulario` para que la hoja quite su margen inferior.
 */
export const CLASE_TIRADOR =
  'pt-3 sm:pt-0 before:absolute before:top-1.5 before:left-1/2 before:h-1 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-borde-fuerte sm:before:hidden';

export const CLASE_BOTONES = 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end';

export const CLASE_BOTON = 'w-full sm:w-auto';

export const CLASE_PIE_FIJO =
  'sticky bottom-0 z-10 -mx-5 mt-auto border-t border-borde bg-superficie px-5 pt-3 pb-4';
