/**
 * Generador del dataset demo de Kapital («Alex Demo»). Función pura:
 * misma configuración (semilla, meses, movimientos, hoy) → mismos datos.
 *
 * Respeta docs/reglas-financieras.md:
 *   · importes positivos en céntimos; el tipo decide el signo;
 *   · las devoluciones van vinculadas a su gasto (nunca son ingresos);
 *   · mover dinero entre cuentas propias es un traspaso (una fila con origen y destino);
 *   · las valoraciones de inversión no son movimientos;
 *   · los ajustes no cuentan en el balance.
 * Todo es ficticio: nombres, importes y comercios inventados o genéricos.
 */
import {
  Prng,
  diaDelMes,
  diaSemana,
  diasDelMes,
  diferenciaDias,
  finMes,
  redondearAbajo,
  redondearArriba,
  sumarDias,
  sumarMeses,
  ultimoLaborable,
} from './util.ts';

// ---------------------------------------------------------------- Tipos

export type TipoMovimiento = 'gasto' | 'ingreso' | 'devolucion' | 'traspaso' | 'ajuste';
export type Metodo = 'tarjeta' | 'apple_pay' | 'efectivo' | 'transferencia' | 'bizum' | 'domiciliacion';
export type TipoCuenta = 'banco' | 'efectivo' | 'inversion' | 'pasivo' | 'por_cobrar';
export type Origen = 'app' | 'atajo' | 'apple_pay';

export type CuentaClave = 'bbva' | 'ing' | 'tr' | 'efectivo';

/** Las 11 categorías por defecto de Kapital (las del onboarding). */
export type CategoriaClave =
  | 'restaurantes'
  | 'ocio'
  | 'transporte'
  | 'suscripciones'
  | 'supermercado'
  | 'deporte'
  | 'ropa'
  | 'otros_gastos'
  | 'nomina'
  | 'otros_ingresos'
  | 'rendimientos';

export interface Cuenta {
  id: string;
  clave: CuentaClave;
  nombre: string;
  tipo: TipoCuenta;
  /** Clave de sistema de `cuentas.clave` ('efectivo' para la cartera; null en el resto). */
  claveSistema: 'efectivo' | null;
  entidad: string | null;
  emoji: string | null;
  color: string | null;
  saldoInicial: number;
  fechaInicial: string;
  fechaCierre: string | null;
  principal: boolean;
  orden: number;
}

export interface Categoria {
  id: string;
  clave: CategoriaClave;
  nombre: string;
  /** Clave de sistema de `categorias.clave` (solo las categorías por defecto). */
  claveSistema: string | null;
  tipo: 'gasto' | 'ingreso';
  color: string;
  icono: string;
  orden: number;
  archivada: boolean;
}

export interface Movimiento {
  id: string;
  fecha: string;
  hora: string | null;
  concepto: string;
  comercio: string | null;
  tipo: TipoMovimiento;
  importe: number;
  sentido: 'suma' | 'resta' | null;
  categoria: CategoriaClave | null;
  metodo: Metodo | null;
  cuenta: CuentaClave;
  destino: CuentaClave | null;
  devolucionDe: string | null;
  grupo: string | null;
  notas: string | null;
  origen: Origen;
}

export interface Valoracion {
  id: string;
  cuenta: CuentaClave;
  fecha: string;
  valor: number;
  nota: string | null;
}

export interface Objetivo {
  id: string;
  tipo: 'ahorro_mensual' | 'limite_categoria';
  categoria: CategoriaClave | null;
  importe: number;
  activo: boolean;
  /** Estado buscado en el mes en curso (documentación y tests). */
  estado: string;
}

export interface Token {
  id: string;
  nombre: string;
  /** El hash se genera en Postgres con valores aleatorios: el token en claro no existe en ningún sitio. */
  revocado: boolean;
}

export type Personalidad = 'moderado' | 'fiesta' | 'viaje' | 'ahorro' | 'tecnologia' | 'actual';

export interface Mes {
  indice: number;
  inicio: string;
  /** Último día con datos: fin de mes o `hoy` en el mes en curso. */
  fin: string;
  personalidad: Personalidad;
}

export interface Configuracion {
  email: string;
  semilla: string;
  meses: number;
  movimientos: number;
  hoy: string;
}

export interface Dataset {
  config: Configuracion;
  desde: string;
  meses: Mes[];
  cuentas: Cuenta[];
  categorias: Categoria[];
  movimientos: Movimiento[];
  valoraciones: Valoracion[];
  objetivos: Objetivo[];
  tokens: Token[];
  /** Valor esperado de cada cuenta al cierre de `hoy` (pasivos en negativo), en céntimos. */
  saldosEsperados: Record<CuentaClave, number>;
}

export const CONFIG_POR_DEFECTO = {
  email: 'alex.demo@kapital.test',
  semilla: 'kapital-demo',
  meses: 6,
  movimientos: 500,
} as const;

// ---------------------------------------------------------------- Catálogos

const ORDEN_PERSONALIDADES: Personalidad[] = ['moderado', 'fiesta', 'viaje', 'ahorro', 'tecnologia'];

/** Movimientos por mes completo de cada personalidad, con la escala por defecto (≈ 500 en 6 meses). */
const CUOTA_BASE: Record<Personalidad, number> = {
  moderado: 74,
  fiesta: 90,
  viaje: 90,
  ahorro: 60,
  tecnologia: 82,
  actual: 80,
};

function categoriasBase(): Omit<Categoria, 'id'>[] {
  // Mismos nombres, claves, colores e iconos que el onboarding (completar_onboarding).
  const def: [CategoriaClave, string, 'gasto' | 'ingreso', string, string][] = [
    ['restaurantes', 'Restaurantes', 'gasto', '#ff8a3d', '🍽️'],
    ['ocio', 'Ocio', 'gasto', '#9b6bff', '🎉'],
    ['transporte', 'Transporte', 'gasto', '#3b82ff', '🚗'],
    ['suscripciones', 'Suscripciones', 'gasto', '#ff5fa8', '🔁'],
    ['supermercado', 'Supermercado', 'gasto', '#84cc16', '🛒'],
    ['deporte', 'Deporte', 'gasto', '#06b6d4', '🏃'],
    ['ropa', 'Ropa', 'gasto', '#c2885a', '👕'],
    ['otros_gastos', 'Otros gastos', 'gasto', '#8f9bbd', '🛍️'],
    ['nomina', 'Nómina', 'ingreso', '#2fd27f', '💼'],
    ['otros_ingresos', 'Otros ingresos', 'ingreso', '#2fd27f', '💰'],
    ['rendimientos', 'Rendimientos', 'ingreso', '#14b8a6', '📊'],
  ];
  return def.map(([clave, nombre, tipo, color, icono], n) => ({
    clave,
    nombre,
    claveSistema: clave,
    tipo,
    color,
    icono,
    orden: n + 1,
    archivada: false,
  }));
}

interface Plantilla {
  cat: CategoriaClave;
  /** [concepto, comercio | null] */
  textos: readonly (readonly [string, string | null])[];
  min: number;
  max: number;
  /** Franja horaria [desde, hasta] en horas. */
  horas: readonly [number, number];
  /** Probabilidad de pagar en efectivo (si hay cartera). */
  efectivo?: number;
  /** Probabilidad de pagar con la tarjeta de crédito. */
  credito?: number;
  bizum?: number;
  finde?: boolean;
}

/** Gasto variable del día a día. Los pesos por personalidad están en PESOS. */
const PLANTILLAS = {
  cafe: {
    cat: 'restaurantes',
    textos: [
      ['Café con leche y tostada', 'Café Federal'],
      ['Flat white para llevar', 'Hola Coffee Lavapiés'],
      ['Café y croissant', 'Starbucks Gran Vía'],
      ['Café', 'Bar La Esquina'],
      ['Cortado y napolitana', 'Pastelería Ñam-Ñam & Cía.'],
      ['Desayuno en la ofi', null],
    ],
    min: 140,
    max: 520,
    horas: [7, 10],
    efectivo: 0.35,
  },
  vending: {
    cat: 'restaurantes',
    textos: [
      ['Agua de la máquina', 'Vending oficina'],
      ['Café de máquina', 'Vending oficina'],
    ],
    min: 60,
    max: 95,
    horas: [10, 17],
    efectivo: 0.5,
  },
  menu: {
    cat: 'restaurantes',
    textos: [
      ['Menú del día', 'Bar Casa Paco'],
      ['Menú del día', 'Restaurante El Rincón de Ana'],
      ['Poke bowl', 'Honest Greens'],
      ['Comida con compañeros', 'La Mucca de Pez'],
      ['Bocadillo de calamares', 'Bar La Campana'],
      [
        'Comida',
        'Restaurante Asador Castellano Hermanos Fernández de la Cruz e Hijos S.L.',
      ],
    ],
    min: 850,
    max: 1450,
    horas: [13, 15],
    efectivo: 0.15,
  },
  cena: {
    cat: 'restaurantes',
    textos: [
      ['Hamburguesa', 'Goiko Malasaña'],
      ['Cena italiana', 'La Tagliatella'],
      ['Sushi', 'Sushi Shop'],
      ['Pizza a domicilio', 'Glovo · Telepizza'],
      ['Tapas', 'Taberna La Concha'],
      ['Ramen', 'Chuka Ramen Bar'],
      ['Cena mexicana', 'Taquería Los Cuates'],
      ['Kebab', null],
    ],
    min: 1190,
    max: 3490,
    horas: [20, 23],
    credito: 0.25,
    finde: true,
  },
  copas: {
    cat: 'ocio',
    textos: [
      ['Copas', 'Bar Malasaña 1985'],
      ['Entrada + copa', 'Sala But'],
      ['Cañas', 'Cervecería La Fábrica'],
      ['Entrada discoteca', 'Teatro Barceló'],
      ['Ronda de chupitos 🥃', null],
    ],
    min: 450,
    max: 2400,
    horas: [22, 23],
    efectivo: 0.3,
    finde: true,
  },
  planes: {
    cat: 'ocio',
    textos: [
      ['Cine', 'Yelmo Cines Ideal'],
      ['Bolera', 'Bowling Chamartín'],
      ['Escape room con amigos', 'Escapology Madrid'],
      ['Entradas exposición', 'Fundación Telefónica'],
      ['Juego de Steam (USD)', 'Steam'],
      ['Monólogos', 'La Chocita del Loro'],
    ],
    min: 590,
    max: 1990,
    horas: [17, 21],
    credito: 0.2,
    finde: true,
  },
  super: {
    cat: 'supermercado',
    textos: [
      ['Compra semanal', 'Mercadona'],
      ['Compra', 'Lidl'],
      ['Cuatro cosas', 'Carrefour Express'],
      ['Compra', 'Dia'],
      ['Fruta y verdura', 'Frutería Hermanos López'],
      ['Compra grande', 'Ahorramás'],
    ],
    min: 520,
    max: 5480,
    horas: [18, 21],
    credito: 0.15,
    efectivo: 0.08,
  },
  transporte: {
    cat: 'transporte',
    textos: [
      ['Recarga metro 10 viajes', 'Metro de Madrid'],
      ['Cabify a casa', 'Cabify'],
      ['Uber', 'Uber'],
      ['Cercanías', 'Renfe'],
      ['Viaje BiciMAD', 'BiciMAD'],
      ['Zona azul (app)', 'ElParking'],
    ],
    min: 50,
    max: 1590,
    horas: [7, 23],
  },
  gasolina: {
    cat: 'transporte',
    textos: [
      ['Gasolina', 'Repsol'],
      ['Gasolina', 'Cepsa'],
      ['Gasolina', 'BP'],
    ],
    min: 3500,
    max: 5600,
    horas: [8, 20],
    credito: 0.4,
  },
  parking: {
    cat: 'transporte',
    textos: [
      ['Parking', 'Empark Plaza Mayor'],
      ['Parking centro', 'Saba Las Ventas'],
      ['Parking', null],
    ],
    min: 120,
    max: 990,
    horas: [10, 21],
  },
  deporte: {
    cat: 'deporte',
    textos: [
      ['Pádel · pista 1h30 (mi parte)', 'Pádel Indoor Chamartín'],
      ['Fútbol 7 · cuota del partido', 'Liga Amateur Madrid'],
      ['Material', 'Decathlon'],
      ['Proteína y barritas', 'Myprotein'],
    ],
    min: 350,
    max: 3490,
    horas: [18, 21],
    bizum: 0.3,
  },
  ropa: {
    cat: 'ropa',
    textos: [
      ['Camiseta', 'Pull&Bear'],
      ['Vaqueros', 'Zara'],
      ['Sudadera', 'Uniqlo'],
      ['Zapatillas', 'Nike Store'],
      ['Chaqueta de segunda mano', 'Vinted'],
    ],
    min: 990,
    max: 5990,
    horas: [11, 20],
    credito: 0.35,
  },
  salud: {
    cat: 'otros_gastos',
    textos: [
      ['Ibuprofeno y tiritas', 'Farmacia Lda. Ruiz'],
      ['Lentillas mensuales', 'Óptica Universitaria'],
      ['Crema solar', 'Farmacia Gran Vía'],
      ['Vitaminas', 'Farmacia Lda. Ruiz'],
    ],
    min: 295,
    max: 2490,
    horas: [10, 20],
  },
  cuidado: {
    cat: 'otros_gastos',
    textos: [
      ['Corte de pelo', 'Barbería Malasaña'],
      ['Gel y desodorante', 'Druni'],
      ['Champú', 'Primor'],
    ],
    min: 350,
    max: 1500,
    horas: [10, 20],
    efectivo: 0.25,
  },
  online: {
    cat: 'otros_gastos',
    textos: [
      ['Pedido Amazon', 'Amazon'],
      ['Funda del móvil', 'AliExpress'],
      ['Envío de un paquete', 'Correos'],
      ['Pilas y bombillas', 'Amazon'],
    ],
    min: 199,
    max: 2490,
    horas: [9, 23],
    credito: 0.3,
  },
  regalos: {
    cat: 'otros_gastos',
    textos: [
      ['Regalo de cumpleaños', 'Fnac'],
      ['Flores para mamá', 'Floristería Las Rosas'],
      ['Detalle para la cena familiar', 'Pastelería Mallorca'],
    ],
    min: 900,
    max: 3500,
    horas: [11, 20],
  },
  formacion: {
    cat: 'otros_gastos',
    textos: [
      ['Curso de SQL avanzado', 'Udemy'],
      ['Libro «Designing Data-Intensive Applications»', 'Casa del Libro'],
      ['Libro de bolsillo', 'La Central'],
    ],
    min: 999,
    max: 3490,
    horas: [12, 22],
  },
  bolsillo: {
    cat: 'otros_gastos',
    textos: [
      ['Chicles en el quiosco', 'Quiosco'],
      ['Propina', null],
      ['Churros con chocolate', 'Chocolatería San Ginés'],
      ['Mercadillo', 'El Rastro'],
    ],
    min: 60,
    max: 650,
    horas: [9, 21],
    efectivo: 0.9,
  },
} as const satisfies Record<string, Plantilla>;

type ClavePlantilla = keyof typeof PLANTILLAS;

const PESOS_BASE: Record<ClavePlantilla, number> = {
  cafe: 16,
  vending: 4,
  menu: 7,
  cena: 5,
  copas: 3,
  planes: 2,
  super: 11,
  transporte: 10,
  gasolina: 2,
  parking: 2,
  deporte: 4,
  ropa: 1.5,
  salud: 2,
  cuidado: 2,
  online: 3,
  regalos: 1,
  formacion: 0.7,
  bolsillo: 5,
};

const AJUSTE_PESOS: Record<Personalidad, Partial<Record<ClavePlantilla, number>>> = {
  moderado: {},
  fiesta: { cena: 9, copas: 10, planes: 3, menu: 7, super: 8 },
  viaje: { copas: 3, planes: 2 },
  ahorro: { cena: 2, copas: 1, planes: 1, menu: 3, super: 14, cafe: 10, ropa: 0 },
  tecnologia: { online: 5 },
  actual: { cena: 6, copas: 4 },
};

// ---------------------------------------------------------------- Libro de movimientos

interface OpcionesBase {
  fecha: string;
  concepto: string;
  comercio?: string | null;
  hora?: string | null;
  notas?: string | null;
  metodo?: Metodo | null;
  origen?: Origen;
}

class Libro {
  readonly movimientos: Movimiento[] = [];

  private readonly r: Prng;
  private readonly hoy: string;
  private readonly cuentas: Map<CuentaClave, Cuenta>;

  constructor(r: Prng, hoy: string, cuentas: Map<CuentaClave, Cuenta>) {
    this.r = r;
    this.hoy = hoy;
    this.cuentas = cuentas;
  }

  private cuenta(clave: CuentaClave): Cuenta {
    const c = this.cuentas.get(clave);
    if (!c) throw new Error(`Cuenta desconocida: ${clave}`);
    return c;
  }

  /** ¿La fecha cabe en la vida de las cuentas y no es futura? */
  private valida(fecha: string, ...claves: CuentaClave[]): boolean {
    if (fecha > this.hoy) return false;
    return claves.every((k) => {
      const c = this.cuenta(k);
      return fecha >= c.fechaInicial && (c.fechaCierre === null || fecha <= c.fechaCierre);
    });
  }

  hora(desde: number, hasta: number): string | null {
    if (this.r.probabilidad(0.12)) return null; // sin hora: dato opcional vacío
    const h = this.r.entero(desde, hasta);
    const m = this.r.entero(0, 59);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private metodoPorDefecto(cuenta: CuentaClave): Metodo {
    const tipo = this.cuenta(cuenta).tipo;
    if (tipo === 'efectivo') return 'efectivo';
    if (tipo === 'pasivo') return 'tarjeta';
    return this.r.probabilidad(0.45) ? 'apple_pay' : 'tarjeta';
  }

  private origen(metodo: Metodo | null, forzado?: Origen): Origen {
    if (forzado) return forzado;
    if (metodo === 'apple_pay' && this.r.probabilidad(0.6)) return 'apple_pay';
    return this.r.probabilidad(0.2) ? 'atajo' : 'app';
  }

  private push(m: Omit<Movimiento, 'id'>): Movimiento {
    const mov: Movimiento = { id: this.r.uuid(), ...m };
    this.movimientos.push(mov);
    return mov;
  }

  gasto(o: OpcionesBase & { cat: CategoriaClave; importe: number; cuenta?: CuentaClave }): Movimiento | null {
    const cuenta = o.cuenta ?? 'bbva';
    if (!this.valida(o.fecha, cuenta)) return null;
    const metodo = o.metodo ?? this.metodoPorDefecto(cuenta);
    return this.push({
      fecha: o.fecha,
      hora: o.hora === undefined ? this.hora(9, 21) : o.hora,
      concepto: o.concepto,
      comercio: o.comercio ?? null,
      tipo: 'gasto',
      importe: o.importe,
      sentido: null,
      categoria: o.cat,
      metodo,
      cuenta,
      destino: null,
      devolucionDe: null,
      grupo: null,
      notas: o.notas ?? null,
      origen: this.origen(metodo, o.origen),
    });
  }

  ingreso(
    o: OpcionesBase & { cat: CategoriaClave; importe: number; cuenta?: CuentaClave; grupo?: string | null },
  ): Movimiento | null {
    const cuenta = o.cuenta ?? 'bbva';
    if (!this.valida(o.fecha, cuenta)) return null;
    const metodo = o.metodo === undefined ? 'transferencia' : o.metodo;
    return this.push({
      fecha: o.fecha,
      hora: o.hora === undefined ? this.hora(6, 12) : o.hora,
      concepto: o.concepto,
      comercio: o.comercio ?? null,
      tipo: 'ingreso',
      importe: o.importe,
      sentido: null,
      categoria: o.cat,
      metodo,
      cuenta,
      destino: null,
      devolucionDe: null,
      grupo: o.grupo ?? null,
      notas: o.notas ?? null,
      origen: this.origen(metodo, o.origen ?? 'app'),
    });
  }

  traspaso(o: OpcionesBase & { de: CuentaClave; a: CuentaClave; importe: number }): Movimiento | null {
    if (!this.valida(o.fecha, o.de, o.a) || o.importe <= 0) return null;
    return this.push({
      fecha: o.fecha,
      hora: o.hora === undefined ? this.hora(8, 22) : o.hora,
      concepto: o.concepto,
      comercio: o.comercio ?? null,
      tipo: 'traspaso',
      importe: o.importe,
      sentido: null,
      categoria: null,
      metodo: o.metodo === undefined ? 'transferencia' : o.metodo,
      cuenta: o.de,
      destino: o.a,
      devolucionDe: null,
      grupo: null,
      notas: o.notas ?? null,
      origen: o.origen ?? 'app',
    });
  }

  /** Devolución vinculada a su gasto: hereda la categoría y nunca es anterior a la compra. */
  devolucion(
    o: OpcionesBase & { de: Movimiento | null; importe: number; cuenta?: CuentaClave; grupo?: string | null },
  ): Movimiento | null {
    const gasto = o.de;
    if (!gasto || gasto.tipo !== 'gasto') return null;
    const cuenta = o.cuenta ?? 'bbva';
    if (!this.valida(o.fecha, cuenta) || o.fecha < gasto.fecha) return null;
    const devuelto = this.movimientos
      .filter((m) => m.devolucionDe === gasto.id)
      .reduce((s, m) => s + m.importe, 0);
    if (devuelto + o.importe > gasto.importe) {
      throw new Error(`Devolución de ${o.importe} supera lo pendiente de «${gasto.concepto}»`);
    }
    const metodo = o.metodo === undefined ? 'bizum' : o.metodo;
    return this.push({
      fecha: o.fecha,
      hora: o.hora === undefined ? this.hora(9, 22) : o.hora,
      concepto: o.concepto,
      comercio: o.comercio ?? null,
      tipo: 'devolucion',
      importe: o.importe,
      sentido: null,
      categoria: gasto.categoria,
      metodo,
      cuenta,
      destino: null,
      devolucionDe: gasto.id,
      grupo: o.grupo ?? null,
      notas: o.notas ?? null,
      origen: o.origen ?? 'app',
    });
  }

  ajuste(o: OpcionesBase & { cuenta: CuentaClave; sentido: 'suma' | 'resta'; importe: number }): Movimiento | null {
    if (!this.valida(o.fecha, o.cuenta)) return null;
    return this.push({
      fecha: o.fecha,
      hora: o.hora === undefined ? this.hora(19, 23) : o.hora,
      concepto: o.concepto,
      comercio: null,
      tipo: 'ajuste',
      importe: o.importe,
      sentido: o.sentido,
      categoria: null,
      metodo: null,
      cuenta: o.cuenta,
      destino: null,
      devolucionDe: null,
      grupo: null,
      notas: o.notas ?? null,
      origen: 'app',
    });
  }

  nuevoGrupo(): string {
    return this.r.uuid();
  }
}

// ---------------------------------------------------------------- Saldos

/** Efecto con signo de un movimiento sobre una cuenta (igual que la vista v_efectos). */
export function efecto(m: Movimiento, cuenta: CuentaClave): number {
  let d = 0;
  if (m.cuenta === cuenta) {
    if (m.tipo === 'gasto' || m.tipo === 'traspaso') d -= m.importe;
    else if (m.tipo === 'ajuste') d += m.sentido === 'resta' ? -m.importe : m.importe;
    else d += m.importe;
  }
  if (m.tipo === 'traspaso' && m.destino === cuenta) d += m.importe;
  return d;
}

/** Saldo contable (sin valoraciones) de una cuenta al cierre de `fecha`. Pasivos en negativo. */
export function saldoContable(cuenta: Cuenta, movimientos: readonly Movimiento[], fecha: string): number {
  const base = cuenta.tipo === 'pasivo' ? -cuenta.saldoInicial : cuenta.saldoInicial;
  return movimientos
    .filter((m) => m.fecha <= fecha && m.fecha >= cuenta.fechaInicial)
    .reduce((s, m) => s + efecto(m, cuenta.clave), base);
}

// ---------------------------------------------------------------- Generador

/** Hora fija 'HH:MM'. */
const h = (hh: number, mm = 0) => `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

export function generar(config: Configuracion): Dataset {
  const r = new Prng(`${config.semilla}|${config.email}`);
  const hoy = config.hoy;
  const desde = sumarMeses(hoy, -(config.meses - 1));

  // -------------------------------------------------------------- Meses y personalidades
  const meses: Mes[] = [];
  for (let i = 0; i < config.meses; i++) {
    const inicio = sumarMeses(desde, i);
    const ultimo = i === config.meses - 1;
    // El último mes es el actual; los anteriores toman las personalidades por orden
    // empezando por el final (con 6 meses: moderado, fiesta, viaje, ahorro, tecnología).
    const desdeElFinal = config.meses - 1 - i;
    const personalidad: Personalidad = ultimo
      ? 'actual'
      : (ORDEN_PERSONALIDADES[ORDEN_PERSONALIDADES.length - desdeElFinal] ?? 'moderado');
    meses.push({ indice: i, inicio, fin: ultimo ? hoy : finMes(inicio), personalidad });
  }

  // -------------------------------------------------------------- Cuentas: 3 bancos y efectivo
  const defCuentas: Omit<Cuenta, 'id' | 'fechaInicial' | 'fechaCierre'>[] = [
    { clave: 'bbva', nombre: 'BBVA', tipo: 'banco', claveSistema: null, entidad: 'bbva', emoji: null, color: null, saldoInicial: 184237, principal: true, orden: 1 },
    { clave: 'ing', nombre: 'ING · Cuenta Naranja', tipo: 'banco', claveSistema: null, entidad: 'ing', emoji: null, color: null, saldoInicial: 320000, principal: false, orden: 2 },
    { clave: 'tr', nombre: 'Trade Republic', tipo: 'banco', claveSistema: null, entidad: 'trade_republic', emoji: null, color: null, saldoInicial: 85000, principal: false, orden: 3 },
    { clave: 'efectivo', nombre: 'Efectivo', tipo: 'efectivo', claveSistema: 'efectivo', entidad: null, emoji: null, color: null, saldoInicial: 6500, principal: false, orden: 4 },
  ];
  const cuentas: Cuenta[] = defCuentas.map((c) => ({ ...c, id: r.uuid(), fechaInicial: desde, fechaCierre: null }));
  const mapaCuentas = new Map(cuentas.map((c) => [c.clave, c]));
  const cuenta = (k: CuentaClave) => {
    const c = mapaCuentas.get(k);
    if (!c) throw new Error(k);
    return c;
  };

  // -------------------------------------------------------------- Categorías: las 11 por defecto
  const categorias: Categoria[] = categoriasBase().map((c) => ({ ...c, id: r.uuid() }));

  const libro = new Libro(r, hoy, mapaCuentas);
  const refs: {
    comisionBBVA?: Movimiento | null;
    trabajo: (Movimiento | null)[];
  } = { trabajo: [] };

  // -------------------------------------------------------------- Movimientos fijos de cada mes
  for (const mes of meses) {
    const d = (dia: number) => diaDelMes(mes.inicio, dia);
    const p = mes.personalidad;
    const nombreMes = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(
      new Date(`${mes.inicio}T00:00:00Z`),
    );
    const diaNomina = ultimoLaborable(mes.inicio);

    // Recibos y gastos fijos
    libro.gasto({ fecha: d(1), concepto: 'Alquiler habitación', comercio: 'Gestión Inmobiliaria Lavapiés', cat: 'otros_gastos', importe: 42500, metodo: 'transferencia', hora: h(9, 2), origen: 'app' });
    libro.gasto({ fecha: d(r.entero(8, 12)), concepto: `Luz e internet · mi parte de ${nombreMes}`, comercio: null, cat: 'otros_gastos', importe: r.entero(3410, 5290), metodo: 'bizum' });
    libro.gasto({ fecha: d(1), concepto: 'Abono transporte joven', comercio: 'Consorcio de Transportes de Madrid', cat: 'transporte', importe: 2000, metodo: 'tarjeta', hora: h(8, 14) });
    libro.gasto({ fecha: d(3), concepto: 'Cuota gimnasio', comercio: 'Basic-Fit', cat: 'deporte', importe: 2999, metodo: 'domiciliacion', hora: null, origen: 'app' });
    libro.gasto({ fecha: d(9), concepto: 'Tarifa móvil', comercio: 'Digi', cat: 'suscripciones', importe: 1000, metodo: 'domiciliacion', hora: null, origen: 'app' });
    libro.gasto({ fecha: d(12), concepto: 'Netflix', comercio: 'Netflix', cat: 'suscripciones', importe: 1399, metodo: 'tarjeta', hora: null });
    libro.gasto({ fecha: d(15), concepto: 'Spotify Premium', comercio: 'Spotify', cat: 'suscripciones', importe: 1199, metodo: 'tarjeta', hora: null });
    libro.gasto({ fecha: d(20), concepto: 'iCloud+ 50 GB', comercio: 'Apple', cat: 'suscripciones', importe: 299, metodo: 'tarjeta', hora: null });

    // Traspasos automáticos: ahorro a ING y aportación a Trade Republic
    const ahorro = { moderado: 25000, fiesta: 10000, viaje: 5000, ahorro: 80000, tecnologia: 10000, actual: 20000 }[p];
    libro.traspaso({ fecha: d(2), concepto: 'Ahorro mensual automático', de: 'bbva', a: 'ing', importe: ahorro, hora: h(6, 30) });
    libro.traspaso({ fecha: d(5), concepto: 'Aportación mensual a Trade Republic', de: 'bbva', a: 'tr', importe: p === 'ahorro' ? 50000 : 15000, hora: h(7, 0) });
    libro.traspaso({ fecha: d(r.entero(2, 9)), concepto: 'Retirada en cajero', de: 'bbva', a: 'efectivo', importe: r.elegir([5000, 6000, 8000]), metodo: null });

    // Intereses: suben cada mes porque el saldo remunerado crece
    libro.ingreso({ fecha: finMes(mes.inicio), concepto: 'Intereses Cuenta Naranja', comercio: 'ING', cat: 'rendimientos', importe: 520 + mes.indice * 61 + r.entero(0, 40), cuenta: 'ing', hora: null });
    libro.ingreso({ fecha: d(1), concepto: 'Intereses del efectivo (2 % TAE)', comercio: 'Trade Republic', cat: 'rendimientos', importe: 118 + mes.indice * 37 + r.entero(0, 20), cuenta: 'tr', hora: null });

    // Fútbol en efectivo
    const partidos = r.entero(2, 4);
    for (let i = 0; i < partidos; i++) {
      libro.gasto({ fecha: d(r.entero(1, 28)), concepto: 'Fútbol 7 · cuota del partido', comercio: 'Liga Amateur Madrid', cat: 'deporte', importe: 600, cuenta: 'efectivo', hora: h(21) });
    }

    // Nómina (último día laborable). Paga extra en junio y diciembre.
    const nominas: Record<Personalidad, number> = { moderado: 161245, fiesta: 159812, viaje: 148820, ahorro: 161245, tecnologia: 163307, actual: 158933 };
    libro.ingreso({ fecha: diaNomina, concepto: `Nómina de ${nombreMes}`, comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: nominas[p], hora: h(8, 5), notas: p === 'viaje' ? 'Regularización de IRPF: este mes cobro algo menos' : null });
    const numMes = Number(mes.inicio.slice(5, 7));
    if (numMes === 6 || numMes === 12) {
      libro.ingreso({ fecha: diaNomina, concepto: numMes === 6 ? 'Paga extra de verano' : 'Paga extra de Navidad', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 145000, hora: h(8, 6) });
    }

    switch (p) {
      case 'moderado': {
        libro.ingreso({ fecha: d(10), concepto: 'Promoción bienvenida Cuenta Naranja', comercio: 'ING', cat: 'otros_ingresos', importe: 5000, cuenta: 'ing' });
        refs.comisionBBVA = libro.gasto({ fecha: d(1), concepto: 'Comisión de mantenimiento', comercio: 'BBVA', cat: 'otros_gastos', importe: 300, metodo: 'domiciliacion', hora: null, origen: 'app' });
        // Tres clases de pádel; un amigo las devuelve juntas con un Bizum (grupo de devolución)
        const padel = [9, 16, 23].map((dia) =>
          libro.gasto({ fecha: d(dia), concepto: 'Clase de pádel (pagada por los dos)', comercio: 'Pádel Indoor Chamartín', cat: 'deporte', importe: 2000, metodo: 'tarjeta', hora: h(19) }),
        );
        const grupo = libro.nuevoGrupo();
        const [p1, p2, p3] = padel;
        libro.devolucion({ fecha: d(26), concepto: 'Bizum de Sergio · clases de pádel', de: p1 ?? null, importe: 2000, grupo, hora: h(20, 41) });
        libro.devolucion({ fecha: d(26), concepto: 'Bizum de Sergio · clases de pádel', de: p2 ?? null, importe: 2000, grupo, hora: h(20, 41) });
        libro.devolucion({ fecha: d(26), concepto: 'Bizum de Sergio · clases de pádel', de: p3 ?? null, importe: 1600, grupo, hora: h(20, 41), notas: 'Me pasó 56 € por las tres clases; los 4 € que faltan los dejamos estar' });
        break;
      }
      case 'fiesta': {
        let sabado = d(10);
        while (diaSemana(sabado) !== 6) sabado = sumarDias(sabado, 1);
        const cena = libro.gasto({ fecha: sabado, concepto: 'Cena de cumpleaños de Laura 🎂', comercio: 'Sala de Despiece', cat: 'restaurantes', importe: 18640, hora: h(22, 47), notas: 'Pagué yo la cena de los cinco; cada uno me hace Bizum de su parte (37,28 €)' });
        for (const [i, quien] of ['Laura', 'Marcos', 'Irene', 'Pablo'].entries()) {
          libro.devolucion({ fecha: sumarDias(sabado, i < 2 ? 0 : 1), concepto: `Bizum de ${quien} · cena`, de: cena, importe: 3728, hora: h(23, 10 + i * 7) });
        }
        libro.gasto({ fecha: sabado, concepto: 'Cabify al restaurante', comercio: 'Cabify', cat: 'transporte', importe: 1135, hora: h(21, 40) });
        libro.gasto({ fecha: sabado, concepto: 'Copas después de cenar', comercio: 'Bar Malasaña 1985', cat: 'ocio', importe: 2400, hora: h(23, 55) });
        libro.gasto({ fecha: sabado, concepto: 'Entrada discoteca', comercio: 'Teatro Barceló', cat: 'ocio', importe: 1800, hora: h(23, 58), cuenta: 'efectivo' });
        libro.gasto({ fecha: d(4), concepto: 'Abono de un día · festival', comercio: 'Festival Río Babel', cat: 'ocio', importe: 8900 });
        libro.devolucion({ fecha: d(8), concepto: 'Devolución comisión de mantenimiento', comercio: 'BBVA', de: refs.comisionBBVA ?? null, importe: 300, metodo: 'transferencia', notas: 'Reclamé en la app y me la devolvieron' });
        libro.ingreso({ fecha: diaNomina, concepto: 'Horas extra del cierre de trimestre', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 18640, hora: h(8, 6) });
        libro.ingreso({ fecha: d(24), concepto: 'Bizum de la abuela 🎂', cat: 'otros_ingresos', importe: 5000, metodo: 'bizum' });
        break;
      }
      case 'viaje': {
        const ida = d(12);
        libro.gasto({ fecha: d(2), concepto: 'Vuelo Madrid–Londres (ida y vuelta)', comercio: 'Vueling', cat: 'transporte', importe: 21436 });
        libro.gasto({ fecha: d(3), concepto: 'Hotel 4 noches en Londres', comercio: 'Booking.com', cat: 'ocio', importe: 41260, notas: 'Pagado en libras: 352,40 GBP' });
        libro.traspaso({ fecha: d(9), concepto: 'Rescate del ahorro para el viaje', de: 'ing', a: 'bbva', importe: 60000, hora: h(12, 30) });
        const londres: [number, string, string, CategoriaClave, number][] = [
          [0, 'Tren al centro · Londres', 'Gatwick Express', 'transporte', 2571],
          [0, 'Cena india · Londres', 'Dishoom Shoreditch', 'restaurantes', 4531],
          [1, 'Pintas · Londres', 'The Churchill Arms', 'ocio', 1667],
          [2, 'Comida en el mercado · Londres', 'Borough Market', 'restaurantes', 1937],
          [2, 'Sudadera · Londres', 'Primark Oxford Street', 'ropa', 3052],
          [3, 'Agua y snacks · Londres', 'Tesco Express', 'supermercado', 511],
          [4, 'Tren al aeropuerto · Londres', 'Gatwick Express', 'transporte', 2571],
        ];
        for (const [dia, concepto, comercio, cat, euros] of londres) {
          libro.gasto({ fecha: sumarDias(ida, dia), concepto, comercio, cat, importe: euros, metodo: r.probabilidad(0.6) ? 'apple_pay' : 'tarjeta' });
        }
        libro.gasto({ fecha: sumarDias(ida, 2), concepto: 'Comisión por pago en divisa', comercio: 'BBVA', cat: 'otros_gastos', importe: 173, metodo: 'tarjeta', hora: null });
        break;
      }
      case 'ahorro': {
        libro.ingreso({ fecha: d(15), concepto: 'Bonus anual por objetivos', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 125000, hora: h(8, 0) });
        libro.ingreso({ fecha: d(9), concepto: 'Venta PS4 + 2 mandos', comercio: 'Wallapop', cat: 'otros_ingresos', importe: 14000 });
        libro.ingreso({ fecha: d(18), concepto: 'Dividendo Inditex', comercio: 'Trade Republic', cat: 'rendimientos', importe: 984, cuenta: 'tr', hora: null });
        break;
      }
      case 'tecnologia': {
        libro.gasto({ fecha: d(6), concepto: 'MacBook Air M4 13"', comercio: 'Apple Store Puerta del Sol', cat: 'otros_gastos', importe: 129900, hora: h(18, 22), notas: 'Por fin cambio el portátil de 2017' });
        libro.traspaso({ fecha: d(6), concepto: 'Paso dinero del ahorro para el portátil', de: 'ing', a: 'bbva', importe: 80000, hora: h(17, 50) });
        const sony = libro.gasto({ fecha: d(9), concepto: 'Auriculares Sony WH-1000XM5', comercio: 'Amazon', cat: 'otros_gastos', importe: 27900 });
        libro.devolucion({ fecha: d(17), concepto: 'Devolución auriculares Sony', comercio: 'Amazon', de: sony, importe: 27900, metodo: 'tarjeta' });
        const pedido = libro.gasto({ fecha: d(13), concepto: 'Pedido Amazon: cargador, alfombrilla y soporte', comercio: 'Amazon', cat: 'otros_gastos', importe: 8746 });
        libro.devolucion({ fecha: d(21), concepto: 'Devolución del soporte (llegó roto)', comercio: 'Amazon', de: pedido, importe: 2399, metodo: 'tarjeta' });
        refs.trabajo = [
          libro.gasto({ fecha: d(23), concepto: 'AVE Madrid–Valencia · visita a cliente', comercio: 'Renfe', cat: 'transporte', importe: 5480, hora: h(7, 10) }),
          libro.gasto({ fecha: d(24), concepto: 'Comida con el cliente', comercio: 'Casa Carmela', cat: 'restaurantes', importe: 4630, hora: h(14, 45), notas: 'La empresa cubre hasta 35 € por comida' }),
        ];
        break;
      }
      case 'actual': {
        const [ave, comida] = refs.trabajo;
        libro.devolucion({ fecha: diaNomina, concepto: 'Reembolso viaje a Valencia (con la nómina)', comercio: 'Lumen Analytics S.L.', de: ave ?? null, importe: 5480, metodo: 'transferencia', hora: h(8, 5) });
        libro.devolucion({ fecha: diaNomina, concepto: 'Reembolso viaje a Valencia (con la nómina)', comercio: 'Lumen Analytics S.L.', de: comida ?? null, importe: 3500, metodo: 'transferencia', hora: h(8, 5), notas: 'Reembolso parcial: 35 € de los 46,30 €' });
        libro.gasto({ fecha: d(3), concepto: 'Camiseta básica', comercio: 'Pull&Bear', cat: 'ropa', importe: 1599 });
        const cenaAmigos = libro.gasto({ fecha: d(7), concepto: 'Compra para la cena en casa de Marcos', comercio: 'Carrefour Express', cat: 'restaurantes', importe: 5000 });
        const grupo = libro.nuevoGrupo();
        libro.devolucion({ fecha: d(8), concepto: 'Bizum de Marcos · cena y lo que le adelanté', de: cenaAmigos, importe: 5000, grupo });
        libro.ingreso({ fecha: d(8), concepto: 'Bizum de Marcos · cena y lo que le adelanté', cat: 'otros_ingresos', importe: 1000, metodo: 'bizum', grupo, notas: 'Me pasó 60 €: 50 € de la cena y 10 € que le adelanté hace meses' });
        libro.ingreso({ fecha: d(19), concepto: 'Dividendo ASML', comercio: 'Trade Republic', cat: 'rendimientos', importe: 327, cuenta: 'tr', hora: null });
        libro.ajuste({ fecha: d(Math.min(20, diasDelMes(mes.inicio))), concepto: 'Ajuste: descuadre de la cartera', cuenta: 'efectivo', sentido: 'resta', importe: 340, notas: 'Conté la cartera y había 3,40 € menos que en Kapital' });
        break;
      }
    }
  }

  // -------------------------------------------------------------- Gasto variable del día a día
  const escala = config.movimientos / meses.reduce((s, m) => s + CUOTA_BASE[m.personalidad], 0);
  for (const mes of meses) {
    const diasMes = diasDelMes(mes.inicio);
    const diasConDatos = diferenciaDias(mes.inicio, mes.fin) + 1;
    const cuota = Math.round(CUOTA_BASE[mes.personalidad] * escala * (diasConDatos / diasMes));
    const yaHay = libro.movimientos.filter((m) => m.fecha >= mes.inicio && m.fecha <= mes.fin).length;
    const variables = Math.max(6, cuota - yaHay);
    const pesos = { ...PESOS_BASE, ...AJUSTE_PESOS[mes.personalidad] };
    const viaje = mes.personalidad === 'viaje' ? [diaDelMes(mes.inicio, 12), diaDelMes(mes.inicio, 16)] : null;
    const opciones = Object.entries(pesos) as [ClavePlantilla, number][];

    for (let i = 0; i < variables; i++) {
      const pl: Plantilla = PLANTILLAS[r.elegirPonderado(opciones)];
      let fecha = diaDelMes(mes.inicio, r.entero(1, diasConDatos));
      if (pl.finde && r.probabilidad(0.55)) {
        for (let k = 0; k < 6 && diaSemana(fecha) !== 5 && diaSemana(fecha) !== 6; k++) fecha = sumarDias(fecha, 1);
      }
      if (viaje && viaje[0] && viaje[1] && fecha >= viaje[0] && fecha <= viaje[1]) fecha = sumarDias(viaje[1], r.entero(1, 3));
      if (fecha > mes.fin) fecha = mes.fin;
      const [concepto, comercio] = r.elegir(pl.textos);
      let importe = r.entero(pl.min, pl.max);
      if (r.probabilidad(0.15)) importe = redondearAbajo(importe, 100) || importe;
      let cuentaUso: CuentaClave = 'bbva';
      let metodo: Metodo | undefined;
      if (pl.efectivo && r.probabilidad(pl.efectivo)) cuentaUso = 'efectivo';
      else if (pl.bizum && r.probabilidad(pl.bizum)) metodo = 'bizum';
      const notas = r.probabilidad(0.06)
        ? r.elegir(['Con Irene', 'Invitaba yo', 'Tocaba darse un capricho', 'Repetir: muy bueno', 'Ticket guardado'])
        : null;
      libro.gasto({
        fecha,
        concepto,
        comercio: r.probabilidad(0.08) ? null : comercio,
        cat: pl.cat,
        importe,
        cuenta: cuentaUso,
        ...(metodo ? { metodo } : {}),
        hora: libro.hora(pl.horas[0], pl.horas[1]),
        notas,
      });
    }
  }

  // -------------------------------------------------------------- Gasto de trabajo pendiente de reembolso
  // Sin la categoría «Gastos de trabajo», va en Transporte (como el AVE del viaje a Valencia).
  // Se añade después del gasto variable y sin hora ni método aleatorios para no alterar el resto.
  const mesEnCurso = meses.find((m) => m.personalidad === 'actual');
  if (mesEnCurso) {
    libro.gasto({
      fecha: diaDelMes(mesEnCurso.inicio, 18) < hoy ? diaDelMes(mesEnCurso.inicio, 18) : hoy, concepto: 'Taxi a la oficina del cliente', comercio: 'Free Now', cat: 'transporte', importe: 2350,
      metodo: 'apple_pay', hora: h(9, 40), origen: 'app', notas: 'Pendiente de reembolso: lo paso en la nota de gastos de este mes',
    });
  }

  // -------------------------------------------------------------- Equilibrado: ninguna cuenta en negativo
  // Si un día una cuenta se queda en negativo, se añade el traspaso que haría una
  // persona real: cajero (efectivo) o rescate del ahorro (BBVA).
  const fuente: Record<'bbva' | 'efectivo' | 'tr', [CuentaClave, string, Metodo | null]> = {
    bbva: ['ing', 'Paso dinero del ahorro a la cuenta principal', 'transferencia'],
    efectivo: ['bbva', 'Retirada en cajero', null],
    tr: ['bbva', 'Aportación extra a Trade Republic', 'transferencia'],
  };
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    let arreglado = false;
    const fechas = [...new Set(libro.movimientos.map((m) => m.fecha))].sort();
    for (const k of ['efectivo', 'tr', 'bbva'] as const) {
      const c = cuenta(k);
      const primera = fechas.find((f) => saldoContable(c, libro.movimientos, f) < 0);
      if (!primera) continue;
      const [de, concepto, metodo] = fuente[k];
      const falta = -saldoContable(c, libro.movimientos, primera);
      const paso = k === 'efectivo' ? 2000 : 10000;
      libro.traspaso({ fecha: primera, concepto, de, a: k, importe: redondearArriba(falta + paso, paso), metodo, hora: h(9, 0) });
      arreglado = true;
      break;
    }
    if (!arreglado) break;
  }
  const fechasFinales = [...new Set(libro.movimientos.map((m) => m.fecha))].sort();
  for (const c of cuentas) {
    const negativa = fechasFinales.find((f) => saldoContable(c, libro.movimientos, f) < 0);
    if (negativa) throw new Error(`La cuenta ${c.nombre} queda en negativo el ${negativa}: cambia la semilla o los parámetros`);
  }

  // -------------------------------------------------------------- Objetivos del mes en curso en distintos estados
  const mesActual = meses[meses.length - 1];
  if (!mesActual) throw new Error('Sin meses');
  const netoMesActual = (cat: CategoriaClave): number => {
    const gastos = libro.movimientos.filter((m) => m.tipo === 'gasto' && m.categoria === cat && m.fecha >= mesActual.inicio && m.fecha <= hoy);
    const ids = new Set(gastos.map((g) => g.id));
    const devuelto = libro.movimientos.filter((m) => m.tipo === 'devolucion' && m.devolucionDe !== null && ids.has(m.devolucionDe)).reduce((s, m) => s + m.importe, 0);
    return gastos.reduce((s, m) => s + m.importe, 0) - devuelto;
  };
  const objetivos: Objetivo[] = [];
  const limite = (cat: CategoriaClave, importe: number, estado: string, activo = true) => {
    if (importe > 0) objetivos.push({ id: r.uuid(), tipo: 'limite_categoria', categoria: cat, importe, activo, estado });
  };
  objetivos.push({ id: r.uuid(), tipo: 'ahorro_mensual', categoria: null, importe: 40000, activo: true, estado: 'ahorro mensual de 400 €' });
  limite('ropa', Math.max(15000, redondearArriba(netoMesActual('ropa') * 6, 1000)), 'consumo bajo');
  limite('suscripciones', redondearArriba(netoMesActual('suscripciones') * 2, 500), 'al 50 % aproximadamente');
  limite('restaurantes', redondearArriba(Math.ceil(netoMesActual('restaurantes') / 0.93), 500), 'cerca del límite (≈ 93 %)');
  limite('ocio', netoMesActual('ocio'), 'agotado exactamente (100 %)');
  limite('deporte', redondearAbajo(Math.floor(netoMesActual('deporte') * 0.78), 500), 'superado');
  // Un límite antiguo desactivado (categoría del onboarding): no sale en el progreso del mes.
  limite('supermercado', 22000, 'límite antiguo desactivado', false);

  // -------------------------------------------------------------- Tokens del atajo (uno activo y uno revocado)
  const tokens: Token[] = [
    { id: r.uuid(), nombre: 'iPhone de Alex', revocado: false },
    { id: r.uuid(), nombre: 'iPad antiguo', revocado: true },
  ];

  // -------------------------------------------------------------- Saldos esperados al cierre de hoy
  const saldosEsperados = {} as Record<CuentaClave, number>;
  for (const c of cuentas) saldosEsperados[c.clave] = saldoContable(c, libro.movimientos, hoy);

  const movimientos = [...libro.movimientos].sort((a, b) => (a.fecha === b.fecha ? (a.hora ?? '99').localeCompare(b.hora ?? '99') : a.fecha.localeCompare(b.fecha)));
  return { config, desde, meses, cuentas, categorias, movimientos, valoraciones: [], objetivos, tokens, saldosEsperados };
}

// ---------------------------------------------------------------- Validación del dataset (antes de insertar)

/** Errores de coherencia del dataset. Vacío = válido. Mismas reglas que la base, comprobadas antes de escribir. */
export function validar(ds: Dataset): string[] {
  const errores: string[] = [];
  const cuentas = new Map(ds.cuentas.map((c) => [c.clave, c]));
  const cats = new Map(ds.categorias.map((c) => [c.clave, c]));
  const porId = new Map(ds.movimientos.map((m) => [m.id, m]));
  const ids = new Set<string>();
  const nombres = new Set<string>();

  for (const c of ds.categorias) {
    if ([...c.nombre].length > 40) errores.push(`Categoría con más de 40 caracteres: ${c.nombre}`);
    if (nombres.has(c.nombre)) errores.push(`Categoría repetida: ${c.nombre}`);
    nombres.add(c.nombre);
  }
  const bancosAbiertos = ds.cuentas.filter((c) => c.tipo === 'banco' && c.fechaCierre === null).length;
  if (bancosAbiertos > 5) errores.push(`Hay ${bancosAbiertos} bancos abiertos (máximo 5)`);
  if (ds.cuentas.filter((c) => c.principal).length !== 1) errores.push('Debe haber exactamente una cuenta principal');

  for (const m of ds.movimientos) {
    const que = `${m.fecha} «${m.concepto}»`;
    if (ids.has(m.id)) errores.push(`Id repetido: ${m.id}`);
    ids.add(m.id);
    if (!Number.isSafeInteger(m.importe) || m.importe <= 0) errores.push(`${que}: importe no positivo`);
    if (m.fecha > ds.config.hoy) errores.push(`${que}: fecha futura`);
    for (const k of [m.cuenta, m.destino]) {
      if (k === null) continue;
      const c = cuentas.get(k);
      if (!c) errores.push(`${que}: cuenta desconocida ${k}`);
      else if (m.fecha < c.fechaInicial || (c.fechaCierre !== null && m.fecha > c.fechaCierre)) {
        errores.push(`${que}: fuera de la vida de la cuenta ${c.nombre}`);
      }
    }
    if ((m.tipo === 'traspaso') !== (m.destino !== null)) errores.push(`${que}: destino solo en traspasos`);
    if (m.tipo === 'traspaso' && m.destino === m.cuenta) errores.push(`${que}: traspaso a la misma cuenta`);
    if ((m.tipo === 'ajuste') !== (m.sentido !== null)) errores.push(`${que}: sentido solo en ajustes`);
    const cat = m.categoria ? cats.get(m.categoria) : undefined;
    if (m.tipo === 'gasto' || m.tipo === 'devolucion') {
      if (cat?.tipo !== 'gasto') errores.push(`${que}: necesita una categoría de gasto`);
    } else if (m.tipo === 'ingreso') {
      if (cat?.tipo !== 'ingreso') errores.push(`${que}: necesita una categoría de ingreso`);
    } else if (m.categoria !== null) errores.push(`${que}: traspasos y ajustes van sin categoría`);
    if (m.tipo === 'devolucion') {
      const g = m.devolucionDe ? porId.get(m.devolucionDe) : undefined;
      if (!g || g.tipo !== 'gasto') errores.push(`${que}: devolución sin gasto original`);
      else if (m.fecha < g.fecha) errores.push(`${que}: devolución anterior a su gasto`);
    } else if (m.devolucionDe !== null) errores.push(`${que}: devolucion_de fuera de una devolución`);
    if (m.grupo !== null && m.tipo !== 'devolucion' && m.tipo !== 'ingreso') errores.push(`${que}: grupo solo en devoluciones e ingresos`);
  }
  // Ninguna devolución supera lo pendiente de su gasto
  const devuelto = new Map<string, number>();
  for (const m of ds.movimientos) if (m.devolucionDe) devuelto.set(m.devolucionDe, (devuelto.get(m.devolucionDe) ?? 0) + m.importe);
  for (const [id, total] of devuelto) {
    const g = porId.get(id);
    if (g && total > g.importe) errores.push(`Devoluciones de «${g.concepto}» (${total}) superan el gasto (${g.importe})`);
  }
  // Valoraciones: una por cuenta y día, solo en inversión, dentro de la vida de la cuenta
  const claves = new Set<string>();
  for (const v of ds.valoraciones) {
    const c = cuentas.get(v.cuenta);
    const k = `${v.cuenta}|${v.fecha}`;
    if (claves.has(k)) errores.push(`Valoración repetida ${k}`);
    claves.add(k);
    if (!c || c.tipo !== 'inversion') errores.push(`Valoración en una cuenta que no es de inversión: ${v.cuenta}`);
    else if (v.fecha < c.fechaInicial || (c.fechaCierre !== null && v.fecha > c.fechaCierre)) errores.push(`Valoración fuera de la vida de ${c.nombre}`);
    if (!Number.isSafeInteger(v.valor) || v.valor < 0) errores.push(`Valoración negativa ${k}`);
  }
  // Un solo ahorro activo y un límite activo por categoría
  if (ds.objetivos.filter((o) => o.tipo === 'ahorro_mensual' && o.activo).length > 1) errores.push('Más de un ahorro mensual activo');
  const limites = ds.objetivos.filter((o) => o.tipo === 'limite_categoria' && o.activo).map((o) => o.categoria);
  if (new Set(limites).size !== limites.length) errores.push('Dos límites activos en la misma categoría');
  for (const o of ds.objetivos) {
    if (o.importe <= 0) errores.push(`Objetivo con importe no positivo (${o.estado})`);
    if (o.categoria && cats.get(o.categoria)?.tipo !== 'gasto') errores.push(`Límite en una categoría que no es de gasto: ${o.categoria}`);
  }
  // Cuenta cerrada: vale 0 en su cierre
  for (const c of ds.cuentas) {
    if (c.fechaCierre !== null && ds.saldosEsperados[c.clave] !== 0) errores.push(`La cuenta cerrada ${c.nombre} no vale 0`);
  }
  return errores;
}
