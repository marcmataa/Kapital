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
  aplicarPb,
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

export type CuentaClave =
  | 'bbva'
  | 'ing'
  | 'sabadell'
  | 'tr'
  | 'revolut'
  | 'efectivo'
  | 'tarjeta'
  | 'msci'
  | 'sp500'
  | 'acciones'
  | 'myinvestor'
  | 'dani';

export type CategoriaClave =
  | 'restaurantes'
  | 'ocio'
  | 'transporte'
  | 'suscripciones'
  | 'supermercado'
  | 'deporte'
  | 'ropa'
  | 'otros_gastos'
  | 'vivienda'
  | 'viajes'
  | 'salud'
  | 'tecnologia'
  | 'formacion'
  | 'regalos'
  | 'seguros'
  | 'comisiones'
  | 'cuidado'
  | 'imprevistos'
  | 'trabajo'
  | 'mascotas'
  | 'ingles'
  | 'nomina'
  | 'otros_ingresos'
  | 'rendimientos'
  | 'cashback'
  | 'segunda_mano';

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
  // Las 11 por defecto del onboarding (mismos nombres, claves, colores e iconos)
  // y las que añadiría un usuario desde Configuración → Categorías.
  const def: [CategoriaClave, string, string | null, 'gasto' | 'ingreso', string, string, boolean?][] = [
    ['restaurantes', 'Restaurantes', 'restaurantes', 'gasto', '#ff8a3d', '🍽️'],
    ['ocio', 'Ocio', 'ocio', 'gasto', '#9b6bff', '🎉'],
    ['transporte', 'Transporte', 'transporte', 'gasto', '#3b82ff', '🚗'],
    ['suscripciones', 'Suscripciones', 'suscripciones', 'gasto', '#ff5fa8', '🔁'],
    ['supermercado', 'Supermercado', 'supermercado', 'gasto', '#84cc16', '🛒'],
    ['deporte', 'Deporte', 'deporte', 'gasto', '#06b6d4', '🏃'],
    ['ropa', 'Ropa', 'ropa', 'gasto', '#c2885a', '👕'],
    ['otros_gastos', 'Otros gastos', 'otros_gastos', 'gasto', '#8f9bbd', '🛍️'],
    ['nomina', 'Nómina', 'nomina', 'ingreso', '#2fd27f', '💼'],
    ['otros_ingresos', 'Otros ingresos', 'otros_ingresos', 'ingreso', '#2fd27f', '💰'],
    ['rendimientos', 'Rendimientos', 'rendimientos', 'ingreso', '#14b8a6', '📊'],
    ['vivienda', 'Vivienda', null, 'gasto', '#a16207', '🏠'],
    ['viajes', 'Viajes', null, 'gasto', '#0ea5e9', '✈️'],
    ['salud', 'Salud y farmacia', null, 'gasto', '#ef4444', '💊'],
    ['tecnologia', 'Tecnología', null, 'gasto', '#6366f1', '💻'],
    ['formacion', 'Formación', null, 'gasto', '#eab308', '📚'],
    ['regalos', 'Regalos y familia', null, 'gasto', '#f43f5e', '🎁'],
    ['seguros', 'Seguros', null, 'gasto', '#64748b', '🛡️'],
    ['comisiones', 'Comisiones bancarias', null, 'gasto', '#78716c', '🏦'],
    // Nombre largo a propósito (39 caracteres; el máximo de la base es 40).
    ['cuidado', 'Cuidado personal, peluquería y estética', null, 'gasto', '#d946ef', '💈'],
    ['imprevistos', 'Imprevistos', null, 'gasto', '#f97316', '⚠️'],
    ['trabajo', 'Gastos de trabajo (reembolsables)', null, 'gasto', '#0f766e', '🧾'],
    // Categoría sin ningún gasto (estado vacío) y otra archivada con historia.
    ['mascotas', 'Mascotas', null, 'gasto', '#a3e635', '🐾'],
    ['ingles', 'Clases de inglés', null, 'gasto', '#94a3b8', '🇬🇧', true],
    ['cashback', 'Cashback y promociones', null, 'ingreso', '#22c55e', '🎟️'],
    ['segunda_mano', 'Ventas de segunda mano', null, 'ingreso', '#10b981', '🏷️'],
  ];
  return def.map(([clave, nombre, claveSistema, tipo, color, icono, archivada], i) => ({
    clave,
    nombre,
    claveSistema,
    tipo,
    color,
    icono,
    orden: i + 1,
    archivada: archivada ?? false,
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
    cat: 'salud',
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
    cat: 'cuidado',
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
    cat: 'regalos',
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
    cat: 'formacion',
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
  const mesDe = (p: Personalidad) => meses.find((m) => m.personalidad === p) ?? null;

  // -------------------------------------------------------------- Cuentas
  const defCuentas: Omit<Cuenta, 'id' | 'fechaInicial' | 'fechaCierre'>[] = [
    { clave: 'bbva', nombre: 'BBVA', tipo: 'banco', claveSistema: null, entidad: 'bbva', emoji: null, color: null, saldoInicial: 184237, principal: true, orden: 1 },
    { clave: 'ing', nombre: 'ING · Cuenta Naranja', tipo: 'banco', claveSistema: null, entidad: 'ing', emoji: null, color: null, saldoInicial: 320000, principal: false, orden: 2 },
    { clave: 'sabadell', nombre: 'Sabadell · Reserva familiar', tipo: 'banco', claveSistema: null, entidad: 'sabadell', emoji: null, color: null, saldoInicial: 150000, principal: false, orden: 3 },
    { clave: 'tr', nombre: 'Trade Republic', tipo: 'banco', claveSistema: null, entidad: 'trade_republic', emoji: null, color: null, saldoInicial: 85000, principal: false, orden: 4 },
    { clave: 'revolut', nombre: 'Revolut', tipo: 'banco', claveSistema: null, entidad: 'revolut', emoji: null, color: null, saldoInicial: 12050, principal: false, orden: 5 },
    { clave: 'efectivo', nombre: 'Efectivo', tipo: 'efectivo', claveSistema: 'efectivo', entidad: null, emoji: null, color: null, saldoInicial: 6500, principal: false, orden: 6 },
    { clave: 'tarjeta', nombre: 'Tarjeta de crédito BBVA', tipo: 'pasivo', claveSistema: null, entidad: null, emoji: '💳', color: null, saldoInicial: 31240, principal: false, orden: 7 },
    { clave: 'msci', nombre: 'ETF MSCI World', tipo: 'inversion', claveSistema: null, entidad: null, emoji: '🌍', color: null, saldoInicial: 412000, principal: false, orden: 8 },
    { clave: 'sp500', nombre: 'ETF S&P 500', tipo: 'inversion', claveSistema: null, entidad: null, emoji: '🇺🇸', color: null, saldoInicial: 230000, principal: false, orden: 9 },
    { clave: 'acciones', nombre: 'Acciones (Inditex, ASML, Tesla)', tipo: 'inversion', claveSistema: null, entidad: null, emoji: '📈', color: null, saldoInicial: 185000, principal: false, orden: 10 },
    { clave: 'myinvestor', nombre: 'MyInvestor · Fondo indexado', tipo: 'inversion', claveSistema: null, entidad: null, emoji: '🗄️', color: null, saldoInicial: 100000, principal: false, orden: 11 },
    { clave: 'dani', nombre: 'Préstamo a Dani', tipo: 'por_cobrar', claveSistema: null, entidad: null, emoji: '🤝', color: null, saldoInicial: 0, principal: false, orden: 12 },
  ];
  const cuentas: Cuenta[] = defCuentas.map((c) => ({ ...c, id: r.uuid(), fechaInicial: desde, fechaCierre: null }));
  const mapaCuentas = new Map(cuentas.map((c) => [c.clave, c]));
  const cuenta = (k: CuentaClave) => {
    const c = mapaCuentas.get(k);
    if (!c) throw new Error(k);
    return c;
  };

  // -------------------------------------------------------------- Categorías
  const categorias: Categoria[] = categoriasBase().map((c) => ({ ...c, id: r.uuid() }));

  const libro = new Libro(r, hoy, mapaCuentas);
  const refs: {
    comisionBBVA?: Movimiento | null;
    padel: (Movimiento | null)[];
    trabajo: (Movimiento | null)[];
    taxiTrabajo?: Movimiento | null;
    prestamoDani?: Movimiento | null;
  } = { padel: [], trabajo: [] };

  // -------------------------------------------------------------- Movimientos fijos de cada mes
  for (const mes of meses) {
    const d = (dia: number) => diaDelMes(mes.inicio, dia);
    const p = mes.personalidad;
    const nombreMes = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(
      new Date(`${mes.inicio}T00:00:00Z`),
    );

    // Vivienda
    libro.gasto({ fecha: d(1), concepto: 'Alquiler habitación', comercio: 'Gestión Inmobiliaria Lavapiés', cat: 'vivienda', importe: 42500, metodo: 'transferencia', hora: h(9, 2), origen: 'app' });
    libro.gasto({ fecha: d(r.entero(8, 12)), concepto: `Luz e internet · mi parte de ${nombreMes}`, comercio: null, cat: 'vivienda', importe: r.entero(3410, 5290), metodo: 'bizum' });

    // Transporte: abono joven
    libro.gasto({ fecha: d(1), concepto: 'Abono transporte joven', comercio: 'Consorcio de Transportes de Madrid', cat: 'transporte', importe: 2000, metodo: 'tarjeta', hora: h(8, 14) });

    // Recibos domiciliados
    libro.gasto({ fecha: d(3), concepto: 'Cuota gimnasio', comercio: 'Basic-Fit', cat: 'deporte', importe: 2999, metodo: 'domiciliacion', hora: null, origen: 'app' });
    libro.gasto({ fecha: d(7), concepto: 'Seguro del coche', comercio: 'Mapfre', cat: 'seguros', importe: 3864, metodo: 'domiciliacion', hora: null, origen: 'app' });
    libro.gasto({ fecha: d(9), concepto: 'Tarifa móvil', comercio: 'Digi', cat: 'suscripciones', importe: 1000, metodo: 'domiciliacion', hora: null, origen: 'app' });

    // Suscripciones con la tarjeta de crédito
    libro.gasto({ fecha: d(12), concepto: 'Netflix', comercio: 'Netflix', cat: 'suscripciones', importe: 1399, cuenta: 'tarjeta', hora: null });
    libro.gasto({ fecha: d(15), concepto: 'Spotify Premium', comercio: 'Spotify', cat: 'suscripciones', importe: 1199, cuenta: 'tarjeta', hora: null });
    const usd = r.entero(1828, 1874);
    libro.gasto({
      fecha: d(18), concepto: 'ChatGPT Plus', comercio: 'OpenAI', cat: 'suscripciones', importe: usd, cuenta: 'tarjeta', hora: null,
      notas: `Cobro en dólares: 20,00 USD (cambio aplicado por el banco: ${(usd / 20 / 100).toFixed(4).replace('.', ',')} € por USD)`,
    });
    libro.gasto({ fecha: d(20), concepto: 'iCloud+ 50 GB', comercio: 'Apple', cat: 'suscripciones', importe: 299, cuenta: 'tarjeta', hora: null });
    libro.gasto({ fecha: d(22), concepto: 'Amazon Prime', comercio: 'Amazon', cat: 'suscripciones', importe: 499, cuenta: 'tarjeta', hora: null });

    // Ahorro e inversión automáticos
    const ahorro = { moderado: 25000, fiesta: 10000, viaje: 5000, ahorro: 80000, tecnologia: 10000, actual: 20000 }[p];
    libro.traspaso({ fecha: d(2), concepto: 'Ahorro mensual automático', de: 'bbva', a: 'ing', importe: ahorro, hora: h(6, 30) });
    if (mes.indice % 2 === 0) {
      libro.traspaso({ fecha: d(4), concepto: 'Reserva familiar', de: 'bbva', a: 'sabadell', importe: 10000, hora: h(10, 15) });
    }
    libro.traspaso({ fecha: d(5), concepto: 'Aportación mensual a Trade Republic', de: 'bbva', a: 'tr', importe: p === 'ahorro' ? 50000 : 15000, hora: h(7, 0) });
    libro.traspaso({ fecha: d(6), concepto: 'Plan de inversión · MSCI World', de: 'tr', a: 'msci', importe: p === 'ahorro' ? 35000 : 10000, hora: h(9, 0), notas: p === 'ahorro' ? 'Aportación extra con parte del bonus' : null });
    libro.traspaso({ fecha: d(6), concepto: 'Plan de inversión · S&P 500', de: 'tr', a: 'sp500', importe: 5000, hora: h(9, 1) });

    // Cajero (más retiradas las añade el equilibrado si la cartera se queda corta)
    libro.traspaso({ fecha: d(r.entero(2, 9)), concepto: 'Retirada en cajero', de: 'bbva', a: 'efectivo', importe: r.elegir([5000, 6000, 8000]), metodo: null });

    // Rendimientos
    libro.ingreso({ fecha: finMes(mes.inicio), concepto: 'Intereses Cuenta Naranja', comercio: 'ING', cat: 'rendimientos', importe: r.entero(612, 947), cuenta: 'ing', hora: null });
    libro.ingreso({ fecha: d(1), concepto: 'Intereses del efectivo (2 % TAE)', comercio: 'Trade Republic', cat: 'rendimientos', importe: r.entero(118, 196), cuenta: 'tr', hora: null });
    if (mes.indice % 3 === 1) {
      libro.ingreso({ fecha: d(28), concepto: 'Intereses cuenta Sabadell', comercio: 'Banco Sabadell', cat: 'rendimientos', importe: r.entero(31, 49), cuenta: 'sabadell', hora: null });
    }
    libro.ingreso({ fecha: d(r.entero(20, 26)), concepto: 'Saveback 1 % invertido', comercio: 'Trade Republic', cat: 'cashback', importe: r.entero(290, 712), cuenta: 'msci', hora: null, notas: 'Cashback de la tarjeta que Trade Republic invierte directamente en el plan del MSCI World' });

    // Deporte en grupo
    const partidos = r.entero(2, 4);
    for (let i = 0; i < partidos; i++) {
      libro.gasto({ fecha: d(r.entero(1, 28)), concepto: 'Fútbol 7 · cuota del partido', comercio: 'Liga Amateur Madrid', cat: 'deporte', importe: 600, cuenta: 'efectivo', hora: h(21) });
    }

    // Nómina (último día laborable). Paga extra en junio y diciembre.
    const nominas: Record<Personalidad, number> = { moderado: 161245, fiesta: 159812, viaje: 148820, ahorro: 161245, tecnologia: 163307, actual: 158933 };
    const diaNomina = ultimoLaborable(mes.inicio);
    libro.ingreso({ fecha: diaNomina, concepto: `Nómina de ${nombreMes}`, comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: nominas[p], hora: h(8, 5), notas: p === 'viaje' ? 'Regularización de IRPF: este mes cobro algo menos' : null });
    const numMes = Number(mes.inicio.slice(5, 7));
    if (numMes === 6 || numMes === 12) {
      libro.ingreso({ fecha: diaNomina, concepto: numMes === 6 ? 'Paga extra de verano' : 'Paga extra de Navidad', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 145000, hora: h(8, 6) });
    }

    // Eventos de la personalidad del mes
    switch (p) {
      case 'moderado': {
        libro.ingreso({ fecha: d(10), concepto: 'Promoción bienvenida Cuenta Naranja', comercio: 'ING', cat: 'cashback', importe: 5000, cuenta: 'ing', notas: 'Promoción por domiciliar la nómina… aunque al final no la domicilié aquí 🙃' });
        refs.comisionBBVA = libro.gasto({ fecha: d(1), concepto: 'Comisión de mantenimiento', comercio: 'BBVA', cat: 'comisiones', importe: 300, metodo: 'domiciliacion', hora: null, origen: 'app' });
        // Tres clases de pádel que paga Alex; un amigo las devuelve juntas (grupo de devolución)
        refs.padel = [9, 16, 23].map((dia) =>
          libro.gasto({ fecha: d(dia), concepto: 'Clase de pádel (pagada por los dos)', comercio: 'Pádel Indoor Chamartín', cat: 'deporte', importe: 2000, metodo: 'tarjeta', hora: h(19) }),
        );
        const grupo = libro.nuevoGrupo();
        const [p1, p2, p3] = refs.padel;
        const fechaBizum = d(26);
        libro.devolucion({ fecha: fechaBizum, concepto: 'Bizum de Sergio · clases de pádel', de: p1 ?? null, importe: 2000, grupo, hora: h(20, 41) });
        libro.devolucion({ fecha: fechaBizum, concepto: 'Bizum de Sergio · clases de pádel', de: p2 ?? null, importe: 2000, grupo, hora: h(20, 41) });
        libro.devolucion({ fecha: fechaBizum, concepto: 'Bizum de Sergio · clases de pádel', de: p3 ?? null, importe: 1600, grupo, hora: h(20, 41), notas: 'Me pasó 56 € por las tres clases; los 4 € que faltan los dejamos estar' });
        libro.gasto({ fecha: d(14), concepto: 'Mensualidad academia de inglés', comercio: 'Academia Speak Up', cat: 'ingles', importe: 7900, metodo: 'domiciliacion', hora: null });
        libro.gasto({ fecha: d(19), concepto: 'Revisión anual', comercio: 'Clínica Dental Sonrisas', cat: 'salud', importe: 4000 });
        break;
      }
      case 'fiesta': {
        // Sábado con muchos movimientos
        let sabado = d(10);
        while (diaSemana(sabado) !== 6) sabado = sumarDias(sabado, 1);
        const cena = libro.gasto({ fecha: sabado, concepto: 'Cena de cumpleaños de Laura 🎂', comercio: 'Sala de Despiece', cat: 'restaurantes', importe: 18640, hora: h(22, 47), notas: 'Pagué yo la cena de los cinco; cada uno me hace Bizum de su parte (37,28 €)' });
        for (const [i, quien] of ['Laura', 'Marcos', 'Irene', 'Pablo'].entries()) {
          libro.devolucion({ fecha: sumarDias(sabado, i < 2 ? 0 : 1), concepto: `Bizum de ${quien} · cena`, de: cena, importe: 3728, hora: h(23, 10 + i * 7) });
        }
        libro.gasto({ fecha: sabado, concepto: 'Vermut', comercio: 'Bodega de la Ardosa', cat: 'restaurantes', importe: 1240, hora: h(13, 20), cuenta: 'efectivo' });
        libro.gasto({ fecha: sabado, concepto: 'Regalo para Laura', comercio: 'Fnac Callao', cat: 'regalos', importe: 3499, hora: h(17, 5) });
        libro.gasto({ fecha: sabado, concepto: 'Cabify al restaurante', comercio: 'Cabify', cat: 'transporte', importe: 1135, hora: h(21, 40) });
        libro.gasto({ fecha: sabado, concepto: 'Copas después de cenar', comercio: 'Bar Malasaña 1985', cat: 'ocio', importe: 2400, hora: h(23, 55) });
        libro.gasto({ fecha: sabado, concepto: 'Entrada discoteca', comercio: 'Teatro Barceló', cat: 'ocio', importe: 1800, hora: h(23, 58), cuenta: 'efectivo' });
        libro.gasto({ fecha: sabado, concepto: 'Agua y chicles', comercio: 'Quiosco', cat: 'otros_gastos', importe: 95, hora: h(12, 2), cuenta: 'efectivo' });
        libro.gasto({ fecha: d(4), concepto: 'Abono de un día · festival', comercio: 'Festival Río Babel', cat: 'ocio', importe: 8900, cuenta: 'tarjeta', notas: 'Con Irene y Pablo. ¡Por fin!' });
        libro.gasto({ fecha: d(17), concepto: 'Multa de aparcamiento', comercio: 'Ayuntamiento de Madrid', cat: 'imprevistos', importe: 9000, metodo: 'transferencia', notas: 'Pagada en plazo con el 50 % de descuento (la multa era de 180 €)' });
        libro.ingreso({ fecha: diaNomina, concepto: 'Horas extra del cierre de trimestre', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 18640, hora: h(8, 6) });
        libro.devolucion({ fecha: d(8), concepto: 'Devolución comisión de mantenimiento', comercio: 'BBVA', de: refs.comisionBBVA ?? null, importe: 300, metodo: 'transferencia', notas: 'Reclamé en la app y me la devolvieron' });
        refs.prestamoDani = libro.traspaso({ fecha: d(15), concepto: 'Le dejo dinero a Dani para la fianza del piso', de: 'bbva', a: 'dani', importe: 30000, metodo: 'bizum', notas: 'Me lo devuelve en dos veces' });
        libro.ingreso({ fecha: d(24), concepto: 'Bizum de la abuela 🎂', cat: 'otros_ingresos', importe: 5000, metodo: 'bizum' });
        break;
      }
      case 'viaje': {
        // Viaje a Londres: pagos en GBP con Revolut y comisiones de cambio
        const ida = d(12);
        libro.gasto({ fecha: d(2), concepto: 'Vuelo Madrid–Londres Gatwick (ida y vuelta)', comercio: 'Vueling', cat: 'viajes', importe: 21436, cuenta: 'tarjeta' });
        libro.traspaso({ fecha: d(3), concepto: 'Recarga de Revolut para Londres', de: 'bbva', a: 'revolut', importe: 70000, hora: h(10, 0) });
        libro.gasto({ fecha: d(3), concepto: 'Hotel 4 noches · Shoreditch', comercio: 'Booking.com', cat: 'viajes', importe: 41260, cuenta: 'revolut', metodo: 'tarjeta', notas: 'Pagado en libras: 352,40 GBP (1 GBP = 1,1708 €)' });
        libro.traspaso({ fecha: d(9), concepto: 'Rescate del colchón para el viaje', de: 'ing', a: 'bbva', importe: 60000, hora: h(12, 30) });
        libro.gasto({ fecha: ida, concepto: 'Taxi al aeropuerto', comercio: 'Cabify', cat: 'transporte', importe: 3140, hora: h(5, 40) });
        const gbp: [number, string, string, CategoriaClave, number, number][] = [
          [0, 'Gatwick Express al centro', 'Gatwick Express', 'viajes', 2190, 2571],
          [0, 'Recarga Oyster', 'Transport for London', 'viajes', 2000, 2347],
          [0, 'Cena india', 'Dishoom Shoreditch', 'restaurantes', 3860, 4531],
          [1, 'Desayuno', 'Pret A Manger', 'restaurantes', 845, 992],
          [1, 'Donación', 'British Museum', 'viajes', 500, 587],
          [1, 'Pintas', 'The Churchill Arms', 'ocio', 1420, 1667],
          [2, 'Comida en el mercado', 'Borough Market', 'restaurantes', 1650, 1937],
          [2, 'Sudadera', 'Primark Oxford Street', 'ropa', 2600, 3052],
          [2, 'Vinilo de segunda mano', 'Camden Market', 'ocio', 1800, 2113],
          [3, 'Agua y snacks', 'Tesco Express', 'supermercado', 435, 511],
          [3, 'Recarga Oyster', 'Transport for London', 'viajes', 1500, 1761],
          [3, 'Fish & chips', 'Poppies Spitalfields', 'restaurantes', 1795, 2107],
          [4, 'Café', 'Monmouth Coffee', 'restaurantes', 390, 458],
          [4, 'Gatwick Express al aeropuerto', 'Gatwick Express', 'viajes', 2190, 2571],
        ];
        for (const [dia, concepto, comercio, cat, libras, euros] of gbp) {
          const l = `${Math.floor(libras / 100)},${String(libras % 100).padStart(2, '0')}`;
          libro.gasto({ fecha: sumarDias(ida, dia), concepto, comercio, cat, importe: euros, cuenta: 'revolut', metodo: r.probabilidad(0.6) ? 'apple_pay' : 'tarjeta', notas: `${l} GBP` });
        }
        libro.gasto({ fecha: sumarDias(ida, 2), concepto: 'Comisión por cambio de divisa en fin de semana', comercio: 'Revolut', cat: 'comisiones', importe: 173, cuenta: 'revolut', metodo: 'tarjeta', hora: null, notas: 'Revolut cobra un 1 % extra al cambiar libras en fin de semana' });
        libro.gasto({ fecha: sumarDias(ida, 4), concepto: 'Taxi del aeropuerto a casa', comercio: 'Taxi Madrid', cat: 'transporte', importe: 3300, hora: h(23, 15) });
        libro.ajuste({ fecha: sumarDias(ida, 6), concepto: 'Ajuste: redondeos del cambio de divisa', cuenta: 'revolut', sentido: 'suma', importe: 37, notas: 'La app de Revolut marcaba 0,37 € más que Kapital tras el viaje' });
        // Cierre de la cuenta de MyInvestor: lo prepara el paso de cierre (más abajo)
        break;
      }
      case 'ahorro': {
        libro.ingreso({ fecha: d(15), concepto: 'Bonus anual por objetivos', comercio: 'Lumen Analytics S.L.', cat: 'nomina', importe: 125000, hora: h(8, 0), notas: 'Bonus del 8 % del salario bruto anual (cumplí los objetivos del año)' });
        libro.ingreso({ fecha: d(9), concepto: 'Venta PS4 + 2 mandos', comercio: 'Wallapop', cat: 'segunda_mano', importe: 14000, metodo: 'transferencia' });
        if (refs.prestamoDani) {
          libro.traspaso({ fecha: d(20), concepto: 'Dani me devuelve la mitad', de: 'dani', a: 'bbva', importe: 15000, metodo: 'bizum' });
        }
        libro.ingreso({ fecha: d(18), concepto: 'Dividendo Inditex', comercio: 'Trade Republic', cat: 'rendimientos', importe: 984, cuenta: 'tr', hora: null });
        libro.gasto({ fecha: d(11), concepto: 'Cocinar en casa toda la semana: compra grande', comercio: 'Mercadona', cat: 'supermercado', importe: 8712, notas: 'Mes de ahorro: tuppers y nada de comer fuera' });
        break;
      }
      case 'tecnologia': {
        libro.gasto({ fecha: d(6), concepto: 'MacBook Air M4 13"', comercio: 'Apple Store Puerta del Sol', cat: 'tecnologia', importe: 129900, cuenta: 'tarjeta', hora: h(18, 22), notas: 'Por fin cambio el portátil de 2017. Lo pago con la de crédito y lo liquido el mes que viene' });
        libro.gasto({ fecha: d(6), concepto: 'Funda y adaptador USB-C', comercio: 'MediaMarkt', cat: 'tecnologia', importe: 4598, hora: h(18, 51) });
        libro.traspaso({ fecha: d(7), concepto: 'Venta de 3 acciones de Tesla', de: 'acciones', a: 'tr', importe: 41230, notas: 'Vendo en pérdidas para no tirar más del colchón' });
        libro.traspaso({ fecha: d(8), concepto: 'Traigo la venta de Tesla a la cuenta principal', de: 'tr', a: 'bbva', importe: 41230 });
        const sony = libro.gasto({ fecha: d(9), concepto: 'Auriculares Sony WH-1000XM5', comercio: 'Amazon', cat: 'tecnologia', importe: 27900 });
        libro.devolucion({ fecha: d(17), concepto: 'Devolución auriculares Sony (no me convencieron)', comercio: 'Amazon', de: sony, importe: 27900, metodo: 'tarjeta' });
        const pedido = libro.gasto({ fecha: d(13), concepto: 'Pedido Amazon: cargador, alfombrilla y soporte', comercio: 'Amazon', cat: 'tecnologia', importe: 8746 });
        libro.devolucion({ fecha: d(21), concepto: 'Devolución del soporte (llegó roto)', comercio: 'Amazon', de: pedido, importe: 2399, metodo: 'tarjeta' });
        // Viaje de trabajo a Valencia: se reembolsa con la nómina del mes siguiente
        refs.trabajo = [
          libro.gasto({ fecha: d(23), concepto: 'AVE Madrid–Valencia · visita a cliente', comercio: 'Renfe', cat: 'trabajo', importe: 5480, hora: h(7, 10) }),
          libro.gasto({ fecha: d(23), concepto: 'Hotel 1 noche · visita a cliente', comercio: 'NH Valencia Las Artes', cat: 'trabajo', importe: 12800, hora: h(21, 30) }),
          libro.gasto({ fecha: d(24), concepto: 'Comida con el cliente', comercio: 'Casa Carmela', cat: 'trabajo', importe: 4630, hora: h(14, 45), notas: 'La política de dietas cubre hasta 35 € por comida' }),
        ];
        libro.gasto({ fecha: d(16), concepto: 'Cambio de batería del coche', comercio: 'Norauto', cat: 'imprevistos', importe: 14290, notas: 'No arrancaba un lunes a las 8:00. Clásico.' });
        libro.gasto({ fecha: d(27), concepto: 'Empaste urgente', comercio: 'Clínica Dental Sonrisas', cat: 'salud', importe: 8500 });
        libro.ingreso({ fecha: d(11), concepto: 'Dividendo ASML', comercio: 'Trade Republic', cat: 'rendimientos', importe: 312, cuenta: 'tr', hora: null });
        break;
      }
      case 'actual': {
        const [ave, hotel, comida] = refs.trabajo;
        const reembolso = diaNomina;
        libro.devolucion({ fecha: reembolso, concepto: 'Reembolso gastos viaje a Valencia (con la nómina)', comercio: 'Lumen Analytics S.L.', de: ave ?? null, importe: 5480, metodo: 'transferencia', hora: h(8, 5) });
        libro.devolucion({ fecha: reembolso, concepto: 'Reembolso gastos viaje a Valencia (con la nómina)', comercio: 'Lumen Analytics S.L.', de: hotel ?? null, importe: 12800, metodo: 'transferencia', hora: h(8, 5) });
        libro.devolucion({ fecha: reembolso, concepto: 'Reembolso gastos viaje a Valencia (con la nómina)', comercio: 'Lumen Analytics S.L.', de: comida ?? null, importe: 3500, metodo: 'transferencia', hora: h(8, 5), notas: 'Reembolso parcial: la empresa cubre 35 € de los 46,30 €' });
        refs.taxiTrabajo = libro.gasto({ fecha: d(Math.min(18, diasDelMes(mes.inicio))), concepto: 'Taxi a la oficina del cliente', comercio: 'Free Now', cat: 'trabajo', importe: 2350, notas: 'Pendiente de reembolso: lo paso en la nota de gastos de este mes' });
        libro.gasto({ fecha: d(3), concepto: 'Camiseta básica', comercio: 'Pull&Bear', cat: 'ropa', importe: 1599 });
        const cenaAmigos = libro.gasto({ fecha: d(7), concepto: 'Cena en casa de Marcos: compra para todos', comercio: 'Carrefour Express', cat: 'restaurantes', importe: 5000 });
        const grupo = libro.nuevoGrupo();
        libro.devolucion({ fecha: d(8), concepto: 'Bizum de Marcos · cena y la entrada del concierto', de: cenaAmigos, importe: 5000, grupo });
        libro.ingreso({ fecha: d(8), concepto: 'Bizum de Marcos · cena y la entrada del concierto', cat: 'otros_ingresos', importe: 1000, metodo: 'bizum', grupo, notas: 'Me pasó 60 €: 50 € de la cena y 10 € que le adelanté hace meses' });
        libro.ingreso({ fecha: d(12), concepto: 'Chaqueta vendida', comercio: 'Vinted', cat: 'segunda_mano', importe: 1800, metodo: 'transferencia' });
        libro.ingreso({ fecha: d(14), concepto: 'Cashback RevPoints', comercio: 'Revolut', cat: 'cashback', importe: 412, cuenta: 'revolut', hora: null });
        libro.ingreso({ fecha: d(19), concepto: 'Dividendo ASML', comercio: 'Trade Republic', cat: 'rendimientos', importe: 327, cuenta: 'tr', hora: null });
        libro.gasto({ fecha: d(10), concepto: 'Décimo de Lotería de Navidad 🎄', comercio: 'Administración de Lotería Doña Manolita', cat: 'ocio', importe: 2000, cuenta: 'efectivo', notas: 'Compartido con los de la oficina. Este año sí.' });
        libro.gasto({
          fecha: d(15),
          concepto: 'Regalo de cumpleaños de mamá: pañuelo de seda, tarjeta escrita a mano y desayuno sorpresa en la cafetería de siempre con la tía Carmen y los primos',
          comercio: 'El Corte Inglés',
          cat: 'regalos',
          importe: 6890,
          notas: 'Descripción larga a propósito para comprobar cómo se ven los textos extensos en las listas, el detalle del movimiento y la edición. ¿Se corta bien? ¿Se lee entera en el móvil? ¿Rompe la maqueta en escritorio?',
        });
        libro.ajuste({ fecha: d(Math.min(20, diasDelMes(mes.inicio))), concepto: 'Ajuste: descuadre de la cartera', cuenta: 'efectivo', sentido: 'resta', importe: 340, notas: 'Conté la cartera y había 3,40 € menos que en Kapital' });
        break;
      }
    }
  }

  // -------------------------------------------------------------- Gasto variable del día a día
  // Escala: que la suma de cuotas de los meses pedidos dé ≈ los movimientos pedidos.
  const escala = config.movimientos / meses.reduce((s, m) => s + CUOTA_BASE[m.personalidad], 0);
  for (const mes of meses) {
    const diasMes = diasDelMes(mes.inicio);
    const diasConDatos = diferenciaDias(mes.inicio, mes.fin) + 1;
    const cuota = Math.round(CUOTA_BASE[mes.personalidad] * escala * (diasConDatos / diasMes));
    const yaHay = libro.movimientos.filter((m) => m.fecha >= mes.inicio && m.fecha <= mes.fin).length;
    const variables = Math.max(6, cuota - yaHay);
    const pesos = { ...PESOS_BASE, ...AJUSTE_PESOS[mes.personalidad] };
    // Un viaje de 5 días: durante el viaje no hay gasto variable en Madrid
    const viaje = mes.personalidad === 'viaje' ? [diaDelMes(mes.inicio, 12), diaDelMes(mes.inicio, 16)] : null;
    const opciones = Object.entries(pesos) as [ClavePlantilla, number][];

    for (let i = 0; i < variables; i++) {
      const clave = r.elegirPonderado(opciones);
      const pl: Plantilla = PLANTILLAS[clave];
      let fecha = diaDelMes(mes.inicio, r.entero(1, diasConDatos));
      if (pl.finde && r.probabilidad(0.55)) {
        // Fines de semana: viernes o sábado más cercano
        for (let k = 0; k < 6 && diaSemana(fecha) !== 5 && diaSemana(fecha) !== 6; k++) fecha = sumarDias(fecha, 1);
        if (fecha > mes.fin) fecha = mes.fin;
      }
      if (viaje && viaje[0] && viaje[1] && fecha >= viaje[0] && fecha <= viaje[1]) fecha = sumarDias(viaje[1], r.entero(1, 3));
      if (fecha > mes.fin) fecha = mes.fin;
      const [concepto, comercio] = r.elegir(pl.textos);
      let importe = r.entero(pl.min, pl.max);
      if (r.probabilidad(0.15)) importe = redondearAbajo(importe, 100) || importe; // algunos redondos
      let cuentaUso: CuentaClave = 'bbva';
      let metodo: Metodo | undefined;
      if (pl.efectivo && r.probabilidad(pl.efectivo)) cuentaUso = 'efectivo';
      else if (pl.credito && r.probabilidad(pl.credito)) cuentaUso = 'tarjeta';
      else if (pl.bizum && r.probabilidad(pl.bizum)) metodo = 'bizum';
      const notas = r.probabilidad(0.06)
        ? r.elegir(['Con Irene', 'Invitaba yo', 'Tocaba darse un capricho', 'Repetir: muy bueno', 'Ticket guardado en la carpeta de gastos', 'Mitad y mitad con Sergio (no me lo devuelve, era su cumple)'])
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

  // -------------------------------------------------------------- Pago de la tarjeta de crédito
  // El día 3 se liquida lo que se debía al cierre del mes anterior.
  const tarjeta = cuenta('tarjeta');
  for (const mes of meses) {
    const pagoDia = diaDelMes(mes.inicio, 3);
    if (pagoDia > hoy) continue;
    const deuda = -saldoContable(tarjeta, libro.movimientos, sumarDias(mes.inicio, -1) < tarjeta.fechaInicial ? tarjeta.fechaInicial : sumarDias(mes.inicio, -1));
    const aPagar = mes.indice === 0 ? tarjeta.saldoInicial : deuda;
    libro.traspaso({ fecha: pagoDia, concepto: 'Pago de la tarjeta de crédito', de: 'bbva', a: 'tarjeta', importe: aPagar, hora: null, notas: mes.indice === 0 ? null : 'Liquidación total del mes anterior' });
  }

  // -------------------------------------------------------------- Rentabilidades (puntos básicos por quincena)
  const RENTABILIDAD: Record<'msci' | 'sp500' | 'acciones' | 'myinvestor', readonly number[]> = {
    msci: [120, 80, -150, 210, 95, -60, 140, 30, -90, 170, 60, 40],
    sp500: [160, -40, 210, -120, 180, 90, -30, 220, 70, -110, 150, 80],
    acciones: [-210, 90, -340, 60, -180, -120, 40, -90, 30, -260, 110, -70],
    myinvestor: [90, 60, -40, 110, 30, 50],
  };

  function fechasValoracion(c: Cuenta): string[] {
    const out: string[] = [];
    for (const mes of meses) {
      for (const f of [diaDelMes(mes.inicio, 15), finMes(mes.inicio)]) {
        if (f <= hoy && f >= c.fechaInicial && (c.fechaCierre === null || f <= c.fechaCierre)) out.push(f);
      }
    }
    if (c.fechaCierre === null && !out.includes(hoy)) out.push(hoy);
    return out;
  }

  const valoraciones: Valoracion[] = [];
  function valorar(c: Cuenta, fechas: readonly string[]): number {
    const serie = RENTABILIDAD[c.clave as keyof typeof RENTABILIDAD];
    let valor = c.saldoInicial;
    let anterior = sumarDias(c.fechaInicial, -1);
    fechas.forEach((f, i) => {
      const flujos = libro.movimientos
        .filter((m) => m.fecha > anterior && m.fecha <= f)
        .reduce((s, m) => s + efecto(m, c.clave), 0);
      valor = Math.max(0, aplicarPb(valor, serie[i % serie.length] ?? 0) + flujos);
      valoraciones.push({
        id: r.uuid(),
        cuenta: c.clave,
        fecha: f,
        valor,
        nota: i === 0 ? 'Valor de la cartera según la app' : f === hoy ? 'Valor de hoy (actualizado a mano)' : null,
      });
      anterior = f;
    });
    return valor;
  }

  // -------------------------------------------------------------- Cierre de MyInvestor (cuenta archivada)
  // Se traspasa todo a Trade Republic y se cierra con valor 0.
  const myinvestor = cuenta('myinvestor');
  const mesCierre = mesDe('viaje') ?? meses[0];
  if (mesCierre) {
    const cierre = diaDelMes(mesCierre.inicio, 10);
    if (cierre <= hoy) {
      const antes = sumarDias(cierre, -1);
      const fechas = fechasValoracion(myinvestor).filter((f) => f < antes);
      fechas.push(antes);
      const valor = valorar(myinvestor, fechas);
      libro.traspaso({ fecha: cierre, concepto: 'Traspaso del fondo a Trade Republic (cierro MyInvestor)', de: 'myinvestor', a: 'tr', importe: valor, notas: 'Unifico todas las inversiones en Trade Republic' });
      myinvestor.fechaCierre = cierre;
    }
  }

  // -------------------------------------------------------------- Equilibrado: ninguna cuenta líquida en negativo
  // Si un día una cuenta se queda en negativo, se añade el traspaso que haría una
  // persona real: cajero (efectivo), recarga (Revolut) o rescate del ahorro (BBVA).
  const fuente: Partial<Record<CuentaClave, [CuentaClave, string, Metodo | null]>> = {
    bbva: ['ing', 'Paso dinero del ahorro a la cuenta principal', 'transferencia'],
    efectivo: ['bbva', 'Retirada en cajero', null],
    revolut: ['bbva', 'Recarga de Revolut', 'transferencia'],
    tr: ['bbva', 'Aportación extra a Trade Republic', 'transferencia'],
  };
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    let arreglado = false;
    const fechas = [...new Set(libro.movimientos.map((m) => m.fecha))].sort();
    for (const k of ['efectivo', 'revolut', 'tr', 'bbva'] as const) {
      const c = cuenta(k);
      const primera = fechas.find((f) => saldoContable(c, libro.movimientos, f) < 0);
      if (!primera) continue;
      const [de, concepto, metodo] = fuente[k] ?? ['bbva', 'Traspaso', 'transferencia'];
      const falta = -saldoContable(c, libro.movimientos, primera);
      const paso = k === 'efectivo' ? 2000 : 10000;
      libro.traspaso({ fecha: primera, concepto, de, a: k, importe: redondearArriba(falta + paso, paso), metodo, hora: h(9, 0) });
      arreglado = true;
      break;
    }
    if (!arreglado) break;
  }

  // -------------------------------------------------------------- Revolut termina a cero (cuenta con saldo 0)
  const revolut = cuenta('revolut');
  const ultimoRevolut = libro.movimientos.filter((m) => m.cuenta === 'revolut' || m.destino === 'revolut').map((m) => m.fecha).sort().at(-1);
  const restoRevolut = saldoContable(revolut, libro.movimientos, hoy);
  if (restoRevolut > 0 && ultimoRevolut) {
    const f = ultimoRevolut > sumarDias(hoy, -2) ? ultimoRevolut : sumarDias(hoy, -2);
    libro.traspaso({ fecha: f, concepto: 'Vacío Revolut: lo que sobró del viaje vuelve a BBVA', de: 'revolut', a: 'bbva', importe: restoRevolut });
  }

  // -------------------------------------------------------------- Valoraciones de las cuentas de inversión abiertas
  for (const k of ['msci', 'sp500', 'acciones'] as const) {
    const c = cuenta(k);
    valorar(c, fechasValoracion(c));
  }

  // Comprobación: ninguna cuenta líquida en negativo
  const fechasFinales = [...new Set(libro.movimientos.map((m) => m.fecha))].sort();
  for (const k of ['bbva', 'ing', 'sabadell', 'tr', 'revolut', 'efectivo', 'dani'] as const) {
    const c = cuenta(k);
    const negativa = fechasFinales.find((f) => saldoContable(c, libro.movimientos, f) < 0);
    if (negativa) throw new Error(`La cuenta ${c.nombre} queda en negativo el ${negativa}: cambia la semilla o los parámetros`);
  }

  // -------------------------------------------------------------- Objetivos: presupuestos del mes en curso en distintos estados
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
  limite('viajes', 30000, 'sin utilizar (0 %)');
  limite('mascotas', 4000, 'sin movimientos en la categoría');
  limite('ropa', Math.max(15000, redondearArriba(netoMesActual('ropa') * 6, 1000)), 'consumo bajo');
  limite('suscripciones', redondearArriba(netoMesActual('suscripciones') * 2, 500), 'al 50 % aproximadamente');
  limite('restaurantes', redondearArriba(Math.ceil(netoMesActual('restaurantes') / 0.93), 500), 'cerca del límite (≈ 93 %)');
  limite('ocio', netoMesActual('ocio'), 'agotado exactamente (100 %)');
  limite('deporte', redondearAbajo(Math.floor(netoMesActual('deporte') * 0.78), 500), 'superado');
  limite('supermercado', 22000, 'límite antiguo desactivado', false);

  // -------------------------------------------------------------- Tokens del atajo (uno activo y uno revocado)
  const tokens: Token[] = [
    { id: r.uuid(), nombre: 'iPhone de Alex', revocado: false },
    { id: r.uuid(), nombre: 'iPad antiguo', revocado: true },
  ];

  // -------------------------------------------------------------- Saldos esperados al cierre de hoy
  const saldosEsperados = {} as Record<CuentaClave, number>;
  for (const c of cuentas) {
    if (c.fechaCierre !== null && hoy > c.fechaCierre) saldosEsperados[c.clave] = 0;
    else if (c.tipo === 'inversion') {
      const ultima = valoraciones.filter((v) => v.cuenta === c.clave && v.fecha <= hoy).at(-1);
      saldosEsperados[c.clave] = ultima
        ? ultima.valor + libro.movimientos.filter((m) => m.fecha > ultima.fecha && m.fecha <= hoy).reduce((s, m) => s + efecto(m, c.clave), 0)
        : saldoContable(c, libro.movimientos, hoy);
    } else saldosEsperados[c.clave] = saldoContable(c, libro.movimientos, hoy);
  }

  const movimientos = [...libro.movimientos].sort((a, b) => (a.fecha === b.fecha ? (a.hora ?? '99').localeCompare(b.hora ?? '99') : a.fecha.localeCompare(b.fecha)));
  return { config, desde, meses, cuentas, categorias, movimientos, valoraciones, objetivos, tokens, saldosEsperados };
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
