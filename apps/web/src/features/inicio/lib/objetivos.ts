import { aCentimos } from '@/shared/lib/dinero';
import { diasDelMes, partesDe } from '@/shared/lib/fechas';
import type { ProgresoObjetivo } from '../api/inicioApi';

/**
 * Estado de un objetivo, distinto según el tipo (auditoría F03): con un límite, pasarse es malo
 * («Límite excedido»); con el ahorro, llegar es bueno («Conseguido»). Nunca «Superado», que
 * significaba una cosa u otra según el objetivo.
 */
export type EstadoObjetivo =
  | 'dentro'
  | 'cerca'
  | 'excedido'
  | 'conseguido'
  | 'enCamino'
  | 'negativo'
  | 'sinEmpezar'
  | 'detras';

type ProgresoMinimo = Pick<ProgresoObjetivo, 'tipo' | 'importe' | 'actual' | 'exceso' | 'restante'>;

/**
 * Estado visual de un objetivo. Las cifras (exceso, restante) vienen de SQL; aquí solo se compara.
 * Ahorro, por prioridad: conseguido; balance < 0 «negativo»; 0 «sinEmpezar»; progreso menor que
 * la parte del mes transcurrida (con `hoy`, día/días del mes) «detras»; si no, «enCamino».
 */
export function estadoObjetivo(o: ProgresoMinimo, hoy?: string): EstadoObjetivo {
  if (o.tipo === 'ahorro_mensual') {
    if (o.restante === null) return 'conseguido';
    const actual = aCentimos(o.actual);
    // Balance del mes en negativo: no es que vaya lento, es que va en sentido contrario.
    if (actual < 0n) return 'negativo';
    if (actual === 0n) return 'sinEmpezar';
    if (hoy !== undefined) {
      const { anio, mes, dia } = partesDe(hoy);
      // actual/importe < dia/días  ⇔  actual·días < importe·dia (bigint, sin pasar por number).
      if (actual * BigInt(diasDelMes(anio, mes)) < aCentimos(o.importe) * BigInt(dia)) return 'detras';
    }
    return 'enCamino';
  }
  if (o.exceso !== null) return 'excedido';
  return aCentimos(o.actual) * 10n >= aCentimos(o.importe) * 8n ? 'cerca' : 'dentro';
}

/**
 * Compara el avance actual/importe de dos objetivos sin pasar por `number`: productos cruzados
 * en céntimos (bigint). Negativo si `a` va más avanzado que `b`. Un importe ≤ 0 cuenta como
 * avance nulo (la base no los admite, pero no se divide por él).
 */
function compararAvance(a: ProgresoMinimo, b: ProgresoMinimo): number {
  const ia = aCentimos(a.importe);
  const ib = aCentimos(b.importe);
  const aa = ia > 0n ? aCentimos(a.actual) : 0n;
  const ab = ib > 0n ? aCentimos(b.actual) : 0n;
  const pa = ia > 0n ? ia : 1n;
  const pb = ib > 0n ? ib : 1n;
  // aa/pa > ab/pb  ⇔  aa·pb > ab·pa (pa, pb > 0).
  const izq = aa * pb;
  const der = ab * pa;
  return izq === der ? 0 : izq > der ? -1 : 1;
}

/**
 * Objetivos que se ven en Inicio (como mucho `max`, 3 por defecto), en este orden:
 * 1. La meta de ahorro mensual, si existe (la primera, si por error hubiera varias).
 * 2. Los límites excedidos, del más pasado (actual/límite mayor) al menos.
 * 3. El resto, del más próximo a alcanzarse (actual/importe mayor) al menos.
 * Empates: el orden en que llegan (el de `progreso_objetivos`). No muta la entrada.
 */
export function objetivosDeInicio<T extends ProgresoMinimo>(objetivos: readonly T[], max = 3): T[] {
  const ahorro = objetivos.find((o) => o.tipo === 'ahorro_mensual');
  const resto = objetivos.filter((o) => o !== ahorro);
  // Array.prototype.sort es estable: los empates conservan el orden de llegada.
  const excedidos = resto.filter((o) => o.exceso !== null).sort(compararAvance);
  const demas = resto.filter((o) => o.exceso === null).sort(compararAvance);
  return [...(ahorro === undefined ? [] : [ahorro]), ...excedidos, ...demas].slice(0, Math.max(0, max));
}
