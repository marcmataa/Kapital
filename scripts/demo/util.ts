/**
 * Utilidades del seed demo: aleatorio reproducible, fechas 'YYYY-MM-DD' y
 * dinero en CÉNTIMOS ENTEROS (nunca coma flotante ni parseFloat).
 */

// ---------------------------------------------------------------- Aleatorio reproducible

/** Hash de 32 bits de un texto (FNV-1a): la semilla puede ser cualquier palabra. */
function hash32(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Generador mulberry32: misma semilla → misma secuencia en cualquier máquina. */
export class Prng {
  private estado: number;

  constructor(semilla: string) {
    this.estado = hash32(semilla);
  }

  /** [0, 1). */
  siguiente(): number {
    this.estado = (this.estado + 0x6d2b79f5) >>> 0;
    let t = this.estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Entero en [min, max], ambos incluidos. */
  entero(min: number, max: number): number {
    return min + Math.floor(this.siguiente() * (max - min + 1));
  }

  probabilidad(p: number): boolean {
    return this.siguiente() < p;
  }

  elegir<T>(lista: readonly T[]): T {
    const v = lista[Math.floor(this.siguiente() * lista.length)];
    if (v === undefined) throw new Error('elegir() con una lista vacía');
    return v;
  }

  /** Elige por pesos (los pesos ≤ 0 nunca salen). */
  elegirPonderado<T>(opciones: readonly (readonly [T, number])[]): T {
    const total = opciones.reduce((s, [, p]) => s + Math.max(0, p), 0);
    let x = this.siguiente() * total;
    for (const [v, p] of opciones) {
      if (p <= 0) continue;
      x -= p;
      if (x < 0) return v;
    }
    const ultima = opciones.findLast(([, p]) => p > 0);
    if (!ultima) throw new Error('elegirPonderado() sin pesos positivos');
    return ultima[0];
  }

  /** UUID v4 con formato válido, derivado de esta secuencia (reproducible). */
  uuid(): string {
    const b: number[] = [];
    for (let i = 0; i < 16; i++) b.push(this.entero(0, 255));
    b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
    b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
    const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
}

// ---------------------------------------------------------------- Fechas (días naturales, sin zona)

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aDate(f: string): Date {
  if (!RE_FECHA.test(f)) throw new Error(`Fecha no válida: ${f}`);
  return new Date(`${f}T00:00:00Z`);
}

function deDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function esFecha(f: string): boolean {
  return RE_FECHA.test(f) && deDate(aDate(f)) === f;
}

export function sumarDias(f: string, n: number): string {
  const d = aDate(f);
  d.setUTCDate(d.getUTCDate() + n);
  return deDate(d);
}

export function inicioMes(f: string): string {
  return `${f.slice(0, 7)}-01`;
}

export function sumarMeses(f: string, n: number): string {
  const d = aDate(inicioMes(f));
  d.setUTCMonth(d.getUTCMonth() + n);
  return deDate(d);
}

export function finMes(f: string): string {
  return sumarDias(sumarMeses(f, 1), -1);
}

export function diasDelMes(f: string): number {
  return Number(finMes(f).slice(8, 10));
}

/** Día `dia` del mes de `f`, sin pasarse del último día. */
export function diaDelMes(f: string, dia: number): string {
  const d = Math.min(Math.max(1, dia), diasDelMes(f));
  return `${f.slice(0, 7)}-${String(d).padStart(2, '0')}`;
}

/** 0 = domingo … 6 = sábado. */
export function diaSemana(f: string): number {
  return aDate(f).getUTCDay();
}

/** Último día laborable (lunes a viernes) del mes de `f`: día de cobro de la nómina. */
export function ultimoLaborable(f: string): string {
  let d = finMes(f);
  while (diaSemana(d) === 0 || diaSemana(d) === 6) d = sumarDias(d, -1);
  return d;
}

export function diferenciaDias(desde: string, hasta: string): number {
  return Math.round((aDate(hasta).getTime() - aDate(desde).getTime()) / 86_400_000);
}

/** Hoy en Europe/Madrid ('YYYY-MM-DD'). */
export function hoyMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(ahora);
}

// ---------------------------------------------------------------- Dinero en céntimos

/** Céntimos enteros → '1234.56' (formato numeric de PostgreSQL). */
export function centimosATexto(c: number): string {
  if (!Number.isSafeInteger(c)) throw new Error(`Importe no entero en céntimos: ${c}`);
  const signo = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  return `${signo}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Céntimos → '1.234,56 €' (solo para mensajes de consola). */
export function centimosAEuros(c: number): string {
  const [ent = '0', dec = '00'] = centimosATexto(Math.abs(c)).split('.');
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${c < 0 ? '−' : ''}${miles},${dec} €`;
}

/** Redondea hacia arriba a un múltiplo de `paso` céntimos. */
export function redondearArriba(c: number, paso: number): number {
  return Math.ceil(c / paso) * paso;
}

/** Redondea hacia abajo a un múltiplo de `paso` céntimos. */
export function redondearAbajo(c: number, paso: number): number {
  return Math.floor(c / paso) * paso;
}

/** Aplica una variación en puntos básicos (1 pb = 0,01 %) a un importe en céntimos. */
export function aplicarPb(c: number, pb: number): number {
  return c + Math.round((c * pb) / 10_000);
}
