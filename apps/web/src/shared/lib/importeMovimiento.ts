import { formatearEuros } from './dinero';

/** Importe con el signo y el color de su tipo, como en Movimientos (reglas, sección 2). */
export function importeMovimiento(
  m: { tipo: 'gasto' | 'ingreso' | 'devolucion' | 'ajuste' | 'traspaso'; importe: string; sentido: 'suma' | 'resta' | null },
  locale: string,
): { texto: string; clase: string } {
  switch (m.tipo) {
    case 'gasto':
      // Color normal del texto: el rojo queda para balance negativo, límites superados y errores.
      return { texto: formatearEuros(m.importe, locale, { signo: 'negativo' }), clase: 'text-texto' };
    case 'ingreso':
    case 'devolucion':
      return { texto: formatearEuros(m.importe, locale, { signo: 'siempre' }), clase: 'text-positivo' };
    case 'ajuste':
      return {
        texto: formatearEuros(m.sentido === 'resta' ? `-${m.importe}` : m.importe, locale, { signo: 'siempre' }),
        clase: 'text-apagado',
      };
    case 'traspaso':
      return { texto: formatearEuros(m.importe, locale), clase: 'text-apagado' };
  }
}
