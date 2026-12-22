import { aCentimos, desdeCentimos } from '@/shared/lib/dinero';
import { inicioDeMes, partesDe, sumarMeses } from '@/shared/lib/fechas';

/*
 * Previsión del gasto a fin de mes, gasto «al día» sin los fijos y aviso de nómina pendiente.
 * Se opera en céntimos `bigint` (nunca parseFloat); el gasto neto del tramo llega de SQL.
 */

/** Gasto o ingreso de los movimientos del usuario (tabla `movimientos`, importe como texto). */
export interface MovimientoRango {
  fecha: string;
  tipo: 'gasto' | 'ingreso';
  concepto: string;
  comercio: string | null;
  categoria_id: string | null;
  importe: string;
}

const normalizar = (texto: string | null) => (texto ?? '').trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');

/** ¿Mismo concepto o mismo comercio (sin distinguir mayúsculas ni espacios)? */
function mismoOrigen(a: MovimientoRango, b: MovimientoRango): boolean {
  if (normalizar(a.concepto) !== '' && normalizar(a.concepto) === normalizar(b.concepto)) return true;
  return normalizar(a.comercio) !== '' && normalizar(a.comercio) === normalizar(b.comercio);
}

/** ¿`otro` está a ±10 % de `base`? (10 · |otro − base| ≤ base, en céntimos). */
function dentroDelDiezPorCiento(base: bigint, otro: bigint): boolean {
  const dif = otro > base ? otro - base : base - otro;
  return dif * 10n <= base;
}

/**
 * Gastos fijos del mes `mes`: un gasto es fijo si en CADA uno de los 2 meses anteriores hay un
 * gasto con el mismo concepto o comercio y un importe a ±10 % del suyo. Devuelve los gastos del
 * mes que lo son (cada uno cuenta una vez).
 */
export function gastosFijos(movimientos: readonly MovimientoRango[], mes: string): MovimientoRango[] {
  const m0 = inicioDeMes(mes);
  const m1 = sumarMeses(m0, -1);
  const m2 = sumarMeses(m0, -2);
  const gastos = movimientos.filter((m) => m.tipo === 'gasto');
  const delMes = (inicio: string) => gastos.filter((g) => inicioDeMes(g.fecha) === inicio);
  const actuales = delMes(m0);
  const previos = [delMes(m1), delMes(m2)];
  return actuales.filter((g) => {
    const c = aCentimos(g.importe);
    return previos.every((lista) => lista.some((p) => mismoOrigen(g, p) && dentroDelDiezPorCiento(c, aCentimos(p.importe))));
  });
}

/** Cociente redondeado al céntimo (mitades alejándose de cero). */
function dividir(numerador: bigint, divisor: bigint): bigint {
  const negativo = numerador < 0n;
  const abs = negativo ? -numerador : numerador;
  let q = abs / divisor;
  if ((abs % divisor) * 2n >= divisor) q += 1n;
  return negativo ? -q : q;
}

export interface RitmoSinFijos {
  /** Suma de los gastos fijos del mes. */
  fijos: string;
  /** (gasto neto − fijos) / días transcurridos. */
  alDia: string;
  /** fijos + (gasto neto − fijos) / días transcurridos × días del mes. */
  prevision: string;
}

/**
 * Previsión = fijos + (gasto neto − fijos) / días transcurridos × días del mes.
 * Al día sin gastos fijos = (gasto neto − fijos) / días transcurridos.
 * `diasTranscurridos` cuenta el día de hoy (el valor de un día es al cierre); null si es 0.
 */
export function ritmoSinFijos(
  gastoNeto: string,
  fijos: readonly MovimientoRango[],
  diasTranscurridos: number,
  diasMes: number,
): RitmoSinFijos | null {
  if (diasTranscurridos <= 0 || diasMes <= 0) return null;
  const totalFijos = fijos.reduce((s, f) => s + aCentimos(f.importe), 0n);
  const variable = aCentimos(gastoNeto) - totalFijos;
  const dias = BigInt(diasTranscurridos);
  return {
    fijos: desdeCentimos(totalFijos),
    alDia: desdeCentimos(dividir(variable, dias)),
    prevision: desdeCentimos(totalFijos + dividir(variable * BigInt(diasMes), dias)),
  };
}

/** Importe redondeado al euro, solo para mostrar «unos 1.465 €». */
export function redondearAlEuro(importe: string): string {
  return desdeCentimos(dividir(aCentimos(importe), 100n) * 100n);
}

export interface NominaPendiente {
  /** Importe de la nómina del mes anterior. */
  importe: string;
  /** Fecha en que entró el mes anterior. */
  fecha: string;
}

/**
 * Aviso «Falta la nómina»: solo en el mes en curso, si hubo nómina en los 2 meses anteriores y
 * este mes aún no ha entrado. Devuelve la nómina del mes anterior (la mayor, si hubo varias).
 */
export function nominaPendiente(
  movimientos: readonly MovimientoRango[],
  categoriasNomina: ReadonlySet<string>,
  mes: string,
  enCurso: boolean,
): NominaPendiente | null {
  if (!enCurso || categoriasNomina.size === 0) return null;
  const m0 = inicioDeMes(mes);
  const nominas = movimientos.filter((m) => m.tipo === 'ingreso' && m.categoria_id !== null && categoriasNomina.has(m.categoria_id));
  const delMes = (inicio: string) => nominas.filter((n) => inicioDeMes(n.fecha) === inicio);
  if (delMes(m0).length > 0) return null;
  const anterior = delMes(sumarMeses(m0, -1));
  if (anterior.length === 0 || delMes(sumarMeses(m0, -2)).length === 0) return null;
  const mayor = anterior.reduce((a, b) => (aCentimos(b.importe) > aCentimos(a.importe) ? b : a));
  return { importe: mayor.importe, fecha: mayor.fecha };
}

/** Día del mes de una fecha ('2026-11-28' → 28). */
export const diaDe = (fecha: string) => partesDe(fecha).dia;
