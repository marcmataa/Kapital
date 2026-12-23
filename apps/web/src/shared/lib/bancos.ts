/** Catálogo cerrado de entidades (`cuentas.entidad`). Logos en /public/bancos/<entidad>.svg. */
export const ENTIDADES = [
  'caixabank',
  'santander',
  'bbva',
  'sabadell',
  'bankinter',
  'ing',
  'unicaja',
  'openbank',
  'revolut',
  'trade_republic',
  'abanca',
  'andbank',
  'arquia',
  'b100',
  'banca_march',
  'mediolanum',
  'bunq',
  'caixa_enginyers',
  'caja_rural',
  'cajamar',
  'deutsche_bank',
  'eurocaja_rural',
  'ibercaja',
  'imagin',
  'kutxabank',
  'laboral_kutxa',
  'myinvestor',
  'n26',
  'paypal',
  'pibank',
  'renta4',
  'triodos',
  'wise',
] as const;

export type Entidad = (typeof ENTIDADES)[number];

export const NOMBRE_ENTIDAD: Record<Entidad, string> = {
  caixabank: 'CaixaBank',
  santander: 'Santander',
  bbva: 'BBVA',
  sabadell: 'Banco Sabadell',
  bankinter: 'Bankinter',
  ing: 'ING',
  unicaja: 'Unicaja',
  openbank: 'Openbank',
  revolut: 'Revolut',
  trade_republic: 'Trade Republic',
  abanca: 'Abanca',
  andbank: 'Andbank',
  arquia: 'Arquia',
  b100: 'B100',
  banca_march: 'Banca March',
  mediolanum: 'Banco Mediolanum',
  bunq: 'bunq',
  caixa_enginyers: "Caixa d'Enginyers",
  caja_rural: 'Caja Rural',
  cajamar: 'Cajamar',
  deutsche_bank: 'Deutsche Bank',
  eurocaja_rural: 'Eurocaja Rural',
  ibercaja: 'Ibercaja',
  imagin: 'imagin',
  kutxabank: 'Kutxabank',
  laboral_kutxa: 'Laboral Kutxa',
  myinvestor: 'MyInvestor',
  n26: 'N26',
  paypal: 'PayPal',
  pibank: 'Pibank',
  renta4: 'Renta 4',
  triodos: 'Triodos',
  wise: 'Wise',
};

/** «Populares» del alta de bancos, en este orden (sin los que tienes o tuviste). */
export const POPULARES: readonly Entidad[] = ['santander', 'bbva', 'caixabank', 'sabadell', 'ing', 'bankinter', 'revolut', 'n26', 'imagin'];

/**
 * Entidades con logo en PNG (icono oficial de su web, ≥128 px) en vez de SVG: /bancos/<entidad>.png.
 * Ver public/bancos/FUENTES.md.
 */
export const LOGO_PNG: ReadonlySet<Entidad> = new Set<Entidad>(['n26', 'kutxabank', 'pibank', 'renta4', 'wise']);

/**
 * Entidades sin logo oficial utilizable (ver public/bancos/FUENTES.md): `BankLogo` muestra directamente
 * sus iniciales sobre gris neutro, sin pedir un fichero que no existe.
 */
export const SIN_LOGO: ReadonlySet<Entidad> = new Set<Entidad>([
  'andbank', 'arquia', 'bunq', 'caja_rural', 'deutsche_bank', 'eurocaja_rural', 'laboral_kutxa', 'paypal',
]);

export const MAX_BANCOS = 5;

export function esEntidad(valor: string | null | undefined): valor is Entidad {
  return typeof valor === 'string' && (ENTIDADES as readonly string[]).includes(valor);
}

/** Iniciales para el logo de respaldo: «Caja Rural» → «CR», «abanca» → «AB». */
export function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/u).filter(Boolean);
  if (palabras.length === 0) return '?';
  if (palabras.length === 1) return Array.from(palabras[0] ?? '').slice(0, 2).join('').toUpperCase();
  return palabras
    .slice(0, 2)
    .map((p) => Array.from(p)[0] ?? '')
    .join('')
    .toUpperCase();
}
