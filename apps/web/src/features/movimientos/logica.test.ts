import { describe, expect, it } from 'vitest';
import { traducir, type Variables } from '@/shared/i18n';
import type { ClaveDe } from '@/shared/i18n';
import { clasificarErrorMovimiento, claveErrorMovimiento } from './api/errores';
import { filtroCursor } from './api/movimientosApi';
import { filtroBusqueda, limpiarBusqueda } from './lib/busqueda';
import {
  FILTROS_VACIOS,
  contarFiltrosPanel,
  filtrosAParams,
  filtrosDesdeParams,
  normalizarFiltros,
  tipoUnico,
  type Filtros,
} from './lib/filtros';
import { claveErrorAjuste, estadoPasivo, leerImportePasivo, leerSaldoReal } from './lib/ajuste';
import { agruparPorDia, eurosRedondos, importeConSigno, signoTotalTipo, tituloDia, tonoImporte } from './lib/presentacion';
import { repartirDevolucion, repartoValido } from './lib/reparto';
import {
  aPayload,
  crearEsquemaMovimiento,
  cuentaPorDefecto,
  metodoAutomatico,
  metodosElegibles,
  type ValoresMovimiento,
} from './schemas/movimiento';
import { CATEGORIAS, CUENTAS, ID, movimiento } from './test/datos';

const t = (clave: ClaveDe<'movimientos'>, variables?: Variables) => traducir('es', 'movimientos', clave, variables);
const HOY = '2026-10-20';

const esquema = (extra: Partial<Parameters<typeof crearEsquemaMovimiento>[0]> = {}) =>
  crearEsquemaMovimiento({ t, locale: 'es-ES', hoy: HOY, cuentas: CUENTAS, categorias: CATEGORIAS, ...extra });

const base: ValoresMovimiento = {
  tipo: 'gasto',
  importe: '38,50',
  categoria_id: ID.restaurantes,
  cuenta_id: ID.caixa,
  cuenta_destino_id: '',
  metodo: 'tarjeta',
  devolucion_de: '',
  sentido: 'suma',
  fecha: '2026-10-17',
  concepto: 'Cena',
  notas: '',
};

function errores(valores: Partial<ValoresMovimiento>, extra?: Parameters<typeof esquema>[0]) {
  const r = esquema(extra).safeParse({ ...base, ...valores });
  if (r.success) return {};
  // Intl separa el «€» con un espacio duro: se normaliza para comparar.
  return Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message.replace(/\s/g, ' ')]));
}

function valido(valores: Partial<ValoresMovimiento>, extra?: Parameters<typeof esquema>[0]) {
  const r = esquema(extra).safeParse({ ...base, ...valores });
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
}

describe('esquema por tipo (reglas, sección 10)', () => {
  it('gasto: cuenta origen, categoría de gasto y método; sin destino', () => {
    expect(valido({})).toEqual({
      tipo: 'gasto',
      importe: '38.50',
      fecha: '2026-10-17',
      concepto: 'Cena',
      notas: null,
      categoria_id: ID.restaurantes,
      metodo: 'tarjeta',
      cuenta_id: ID.caixa,
      cuenta_destino_id: null,
      devolucion_de: null,
      sentido: null,
    });
  });

  it('gasto sin método o sin categoría se rechaza', () => {
    expect(errores({ metodo: '', categoria_id: '' })).toEqual({
      metodo: 'Elige cómo lo pagaste.',
      categoria_id: 'Elige una categoría.',
    });
  });

  it('ingreso necesita categoría de ingreso; entra en la cuenta (cuenta_id = destino)', () => {
    expect(errores({ tipo: 'ingreso', categoria_id: ID.ocio })).toEqual({
      categoria_id: 'Esa categoría no sirve para este tipo de movimiento.',
    });
    const p = valido({ tipo: 'ingreso', categoria_id: ID.nomina, metodo: '', cuenta_id: ID.ing, importe: '1.258,00' });
    expect(p).toMatchObject({ tipo: 'ingreso', importe: '1258.00', cuenta_id: ID.ing, cuenta_destino_id: null, metodo: null });
  });

  it('devolución: gasto original obligatorio; la categoría no se elige (la hereda en la base)', () => {
    expect(errores({ tipo: 'devolucion', devolucion_de: '' })).toEqual({
      devolucion_de: 'Elige el gasto original que te devuelven.',
    });
    // Aunque el formulario tenga otra categoría (o ninguna), no se valida ni se envía.
    const p = valido({ tipo: 'devolucion', categoria_id: ID.nomina, metodo: 'bizum', devolucion_de: ID.mov1 });
    expect(p).toMatchObject({
      tipo: 'devolucion',
      cuenta_id: ID.caixa,
      cuenta_destino_id: null,
      devolucion_de: ID.mov1,
      categoria_id: null,
      metodo: 'bizum',
    });
    expect(valido({ tipo: 'devolucion', categoria_id: '', devolucion_de: ID.mov1 }).categoria_id).toBeNull();
  });

  it('devolución: no puede ser anterior a la compra', () => {
    const extra = { fechaGastoOriginal: '2026-10-10' };
    expect(errores({ tipo: 'devolucion', devolucion_de: ID.mov1, fecha: '2026-10-09' }, extra)).toEqual({
      fecha: 'La devolución no puede ser anterior a la compra (10/10/2026).',
    });
    expect(valido({ tipo: 'devolucion', devolucion_de: ID.mov1, fecha: '2026-10-10' }, extra).fecha).toBe('2026-10-10');
  });

  it('traspaso: origen y destino distintos, sin categoría ni método', () => {
    expect(errores({ tipo: 'traspaso', cuenta_destino_id: ID.caixa })).toEqual({
      cuenta_destino_id: 'Elige una cuenta distinta de la de origen.',
    });
    expect(errores({ tipo: 'traspaso', cuenta_destino_id: '' })).toEqual({ cuenta_destino_id: 'Elige una cuenta.' });
    const p = valido({ tipo: 'traspaso', cuenta_destino_id: ID.efectivo });
    expect(p).toMatchObject({
      cuenta_id: ID.caixa,
      cuenta_destino_id: ID.efectivo,
      categoria_id: null,
      metodo: null,
      sentido: null,
    });
  });

  it('ajuste sin nota se rechaza; con nota guarda el sentido', () => {
    expect(errores({ tipo: 'ajuste', notas: '   ' })).toEqual({
      notas: 'Un ajuste necesita una nota que explique el descuadre.',
    });
    const p = valido({ tipo: 'ajuste', sentido: 'resta', notas: ' Descuadre con el extracto ' });
    expect(p).toMatchObject({ tipo: 'ajuste', sentido: 'resta', notas: 'Descuadre con el extracto', categoria_id: null, metodo: null });
  });

  it('importes positivos (sección 11): 0 se rechaza y «-24» se guarda como 24.00', () => {
    expect(errores({ importe: '0' })).toEqual({ importe: 'Introduce un importe mayor que 0.' });
    expect(errores({ importe: '0,00' })).toHaveProperty('importe');
    expect(errores({ importe: 'abc' })).toHaveProperty('importe');
    expect(valido({ tipo: 'devolucion', devolucion_de: ID.mov1, importe: '-24' }).importe).toBe('24.00');
  });

  it('cuentas cerradas no se pueden usar (proteger_cuenta_cerrada)', () => {
    expect(errores({ cuenta_id: ID.cerrada })).toEqual({ cuenta_id: 'Esa cuenta está cerrada.' });
    expect(errores({ tipo: 'traspaso', cuenta_destino_id: ID.cerrada })).toEqual({
      cuenta_destino_id: 'Esa cuenta está cerrada.',
    });
  });

  it('fecha: no futura y no anterior a la fecha de partida de la cuenta (regla 2 del trigger)', () => {
    expect(errores({ fecha: '2026-10-21' })).toEqual({
      fecha: 'La fecha no puede ser futura: apunta el día en que ocurrió.',
    });
    expect(errores({ fecha: '2026-02-30' })).toEqual({ fecha: 'Introduce una fecha válida.' });
    expect(errores({ cuenta_id: ID.ing, fecha: '2026-10-04' })).toEqual({
      fecha: 'La cuenta Banco Dos empieza el 05/10/2026: el movimiento no puede ser anterior.',
    });
    // El destino de un traspaso también cuenta
    expect(errores({ tipo: 'traspaso', cuenta_destino_id: ID.ing, fecha: '2026-10-01' })).toHaveProperty('fecha');
  });

  it('concepto obligatorio', () => {
    expect(errores({ concepto: '  ' })).toEqual({ concepto: 'Escribe un concepto.' });
  });

  it('devolución vinculada: no supera lo que queda por devolver (regla 3)', () => {
    const extra = { pendienteGastoOriginal: '20.00' };
    expect(
      errores({ tipo: 'devolucion', categoria_id: ID.ocio, devolucion_de: ID.mov1, importe: '20,01' }, extra),
    ).toEqual({ importe: 'De ese gasto solo quedan 20,00 € por devolver: el importe no puede ser mayor.' });
    expect(valido({ tipo: 'devolucion', categoria_id: ID.ocio, devolucion_de: ID.mov1, importe: '20' }, extra).importe).toBe(
      '20.00',
    );
  });

  it('gasto con devoluciones: no cambia de tipo ni baja de lo devuelto (regla 4)', () => {
    const extra = { tipoOriginal: 'gasto' as const, devueltoOriginal: '60.00' };
    expect(errores({ importe: '59,99' }, extra)).toEqual({
      importe: 'Este gasto tiene 60,00 € devueltos: no puede bajar de esa cantidad.',
    });
    expect(errores({ tipo: 'traspaso', cuenta_destino_id: ID.ing }, extra)).toHaveProperty('tipo');
    expect(valido({ importe: '60' }, extra).importe).toBe('60.00');
  });
});

describe('aPayload (mapeo por tipo)', () => {
  it('al cambiar de tipo, las columnas de otros tipos van a null', () => {
    const p = aPayload({
      ...base,
      tipo: 'ajuste',
      cuenta_destino_id: ID.ing,
      devolucion_de: ID.mov1,
      metodo: 'bizum',
      notas: 'Nota',
    }, 'es-ES');
    expect(p).toEqual({
      tipo: 'ajuste',
      importe: '38.50',
      fecha: '2026-10-17',
      concepto: 'Cena',
      notas: 'Nota',
      categoria_id: null,
      metodo: null,
      cuenta_id: ID.caixa,
      cuenta_destino_id: null,
      devolucion_de: null,
      sentido: 'suma',
    });
  });

  it('el importe es siempre un string normalizado, nunca un número', () => {
    const p = aPayload({ ...base, importe: '1.234,5' }, 'es-ES');
    expect(p.importe).toBe('1234.50');
    expect(typeof p.importe).toBe('string');
  });

  it('en inglés la coma es de miles: «1,000» son mil euros, no uno', () => {
    expect(aPayload({ ...base, importe: '1,000' }, 'en-GB').importe).toBe('1000.00');
    expect(aPayload({ ...base, importe: '1,234.56' }, 'en-GB').importe).toBe('1234.56');
  });
});

describe('cuentaPorDefecto', () => {
  it('principal; efectivo si el método es efectivo; nunca una cerrada', () => {
    expect(cuentaPorDefecto(CUENTAS, 'tarjeta')).toBe(ID.caixa);
    expect(cuentaPorDefecto(CUENTAS, 'efectivo')).toBe(ID.efectivo);
    expect(cuentaPorDefecto(CUENTAS.filter((c) => c.id === ID.cerrada), '')).toBe('');
  });
});

describe('búsqueda segura (filtro or de PostgREST)', () => {
  it('construye el filtro sobre concepto y comercio', () => {
    expect(filtroBusqueda('  cena  ')).toBe('concepto.ilike."*cena*",comercio.ilike."*cena*"');
    expect(filtroBusqueda('')).toBeNull();
    expect(filtroBusqueda(',,()*')).toBeNull();
  });

  it('quita los caracteres reservados: no se pueden inyectar condiciones', () => {
    const ataques = [
      'x),id.neq.0,(concepto.ilike.*',
      'a,user_id.eq.otro',
      'b"),or(id.gt.0',
      'c\\",tipo.eq.gasto',
      "d'*:%_",
      'e\n,f\t(g)',
    ];
    for (const ataque of ataques) {
      const limpio = limpiarBusqueda(ataque);
      expect(limpio).not.toMatch(/[,()*:.\\"'%_\n\t]/);
      const filtro = filtroBusqueda(ataque);
      // Solo dos condiciones: exactamente una coma separadora, y nada fuera de las comillas.
      expect(filtro?.split(',').length).toBe(2);
      expect(filtro).toMatch(/^concepto\.ilike\."\*[^"]*\*",comercio\.ilike\."\*[^"]*\*"$/);
    }
  });

  it('mantiene acentos y espacios y limita la longitud', () => {
    expect(limpiarBusqueda('Café  la   Plaça')).toBe('Café la Plaça');
    expect(limpiarBusqueda('a'.repeat(500))).toHaveLength(80);
  });
});

describe('cursor de paginación', () => {
  it('pide lo estrictamente anterior por (fecha, created_at, id)', () => {
    expect(filtroCursor({ fecha: '2026-10-14', created_at: '2026-10-14T18:00:00+00:00', id: ID.mov1 })).toBe(
      'fecha.lt."2026-10-14",and(fecha.eq."2026-10-14",created_at.lt."2026-10-14T18:00:00+00:00"),' +
        `and(fecha.eq."2026-10-14",created_at.eq."2026-10-14T18:00:00+00:00",id.lt."${ID.mov1}")`,
    );
  });
});

describe('filtros en la URL', () => {
  it('ida y vuelta sin perder nada', () => {
    const f: Filtros = {
      periodo: null,
      q: 'cena',
      tipos: ['gasto', 'devolucion'],
      desde: '2026-10-01',
      hasta: '2026-10-31',
      categoria: ID.ocio,
      metodo: 'bizum',
      cuenta: ID.caixa,
    };
    const params = filtrosAParams(f);
    expect(filtrosDesdeParams(new URLSearchParams(params.toString()))).toEqual(f);
  });

  it('los vacíos no aparecen y se conservan otros parámetros', () => {
    const params = filtrosAParams({ ...FILTROS_VACIOS, periodo: 'todo', tipos: ['ajuste'] }, new URLSearchParams('sel=x&q=antes'));
    expect(params.toString()).toBe('sel=x&tipo=ajuste');
  });

  it('valores no válidos se ignoran (no llegan a la consulta)', () => {
    const f = filtrosDesdeParams(
      new URLSearchParams('tipo=robo&metodo=x&desde=2026-13-01&hasta=ayer&categoria=1,id.gt.0&cuenta=abc'),
    );
    expect(f).toEqual(FILTROS_VACIOS);
  });

  it('varios tipos: separados por comas, sin repetir, en un orden fijo y sin los no válidos', () => {
    expect(filtrosDesdeParams(new URLSearchParams('tipo=devolucion,robo,gasto,gasto')).tipos).toEqual(['gasto', 'devolucion']);
    expect(filtrosAParams({ ...FILTROS_VACIOS, periodo: 'todo', tipos: ['traspaso', 'ingreso'] }).toString()).toBe(
      'tipo=ingreso%2Ctraspaso',
    );
    // El enlace de otras pantallas con un solo tipo sigue valiendo.
    expect(filtrosDesdeParams(new URLSearchParams('tipo=ingreso')).tipos).toEqual(['ingreso']);
    expect(tipoUnico({ tipos: ['ingreso'] })).toBe('ingreso');
    expect(tipoUnico({ tipos: [] })).toBeNull();
    expect(tipoUnico({ tipos: ['gasto', 'ingreso'] })).toBeNull();
  });

  it('periodo: sin nada en la URL son los últimos 30 días; con otros filtros y sin fechas, «Todo» (enlaces de otras pantallas)', () => {
    expect(filtrosDesdeParams(new URLSearchParams('')).periodo).toBe('30d');
    expect(filtrosDesdeParams(new URLSearchParams(`cuenta=${ID.caixa}`)).periodo).toBe('todo');
    expect(filtrosDesdeParams(new URLSearchParams('desde=2026-10-01&hasta=2026-10-31')).periodo).toBeNull();
    // Un periodo válido manda sobre las fechas; uno inválido (p. ej. de la versión anterior) se ignora.
    expect(filtrosDesdeParams(new URLSearchParams('periodo=3m&desde=2026-10-01'))).toMatchObject({ periodo: '3m', desde: null });
    expect(filtrosDesdeParams(new URLSearchParams('periodo=mes')).periodo).toBe('30d');
  });

  it('periodo: solo se escribe si no es el implícito, y nunca junto a fechas', () => {
    expect(filtrosAParams(FILTROS_VACIOS).toString()).toBe('');
    expect(filtrosAParams({ ...FILTROS_VACIOS, periodo: 'todo' }).toString()).toBe('periodo=todo');
    expect(filtrosAParams({ ...FILTROS_VACIOS, metodo: 'bizum' }).toString()).toBe('metodo=bizum&periodo=30d');
    expect(filtrosAParams({ ...FILTROS_VACIOS, periodo: '7d', desde: '2026-01-01' }).toString()).toBe('periodo=7d');
    // Fechas a mano vacías = todo el historial.
    expect(filtrosAParams({ ...FILTROS_VACIOS, periodo: null }).toString()).toBe('periodo=todo');
    for (const texto of ['', 'periodo=todo', 'metodo=bizum&periodo=30d', 'q=cena&periodo=anio', 'desde=2026-10-01', 'tipo=gasto%2Cajuste']) {
      expect(filtrosAParams(filtrosDesdeParams(new URLSearchParams(texto))).toString()).toBe(texto);
    }
  });

  it('periodo: se resuelve en fechas contra hoy al consultar; las fechas a mano se respetan', () => {
    expect(normalizarFiltros(FILTROS_VACIOS, '2026-12-12')).toMatchObject({ desde: '2026-11-13', hasta: '2026-12-12' });
    expect(normalizarFiltros({ ...FILTROS_VACIOS, periodo: 'todo' }, '2026-12-12')).toMatchObject({ desde: null, hasta: null });
    const aMano = { ...FILTROS_VACIOS, periodo: null, desde: '2026-09-01', hasta: null, q: '  cena ' };
    expect(normalizarFiltros(aMano, '2026-12-12')).toMatchObject({ desde: '2026-09-01', hasta: null, q: 'cena' });
  });

  it('contarFiltrosPanel: los tipos cuentan como uno; las fechas de un periodo rápido no cuentan; las de a mano, sí', () => {
    expect(contarFiltrosPanel({ ...FILTROS_VACIOS, periodo: '3m', categoria: ID.ocio })).toBe(1);
    expect(contarFiltrosPanel({ ...FILTROS_VACIOS, tipos: ['gasto', 'ingreso'] })).toBe(1);
    expect(contarFiltrosPanel({ ...FILTROS_VACIOS, periodo: null, desde: '2026-10-01', hasta: '2026-10-31' })).toBe(2);
  });
});

describe('presentación de la lista', () => {
  it('signo y color según el tipo; el importe nunca es negativo en la base', () => {
    const casos = [
      [movimiento({ id: ID.mov1, tipo: 'gasto', importe: '38.50' }), '-38,50 €', 'negativo'],
      [movimiento({ id: ID.mov2, tipo: 'ingreso', importe: '1258.00' }), '+1.258,00 €', 'positivo'],
      [movimiento({ id: ID.mov3, tipo: 'devolucion', importe: '24.00' }), '+24,00 €', 'positivo'],
      [movimiento({ id: ID.mov4, tipo: 'traspaso', importe: '100.00' }), '100,00 €', 'neutro'],
      [movimiento({ id: ID.mov5, tipo: 'ajuste', importe: '3.12', sentido: 'resta' }), '-3,12 €', 'neutro'],
    ] as const;
    for (const [m, texto, tono] of casos) {
      expect(importeConSigno(m, 'es-ES').replace(/\s/g, ' ')).toBe(texto);
      expect(tonoImporte(m)).toBe(tono);
    }
  });

  it('agrupa por día respetando el orden; la cabecera lleva el año solo si no es el actual', () => {
    const grupos = agruparPorDia([
      movimiento({ id: ID.mov1, fecha: '2026-10-14' }),
      movimiento({ id: ID.mov2, fecha: '2026-10-14' }),
      movimiento({ id: ID.mov3, fecha: '2026-10-12' }),
      movimiento({ id: ID.mov4, fecha: '2025-10-02' }),
    ]);
    expect(grupos.map((g) => [g.fecha, g.movimientos.length])).toEqual([
      ['2026-10-14', 2],
      ['2026-10-12', 1],
      ['2025-10-02', 1],
    ]);
    expect(tituloDia('2026-10-14', HOY, 'es-ES')).toBe('14 oct');
    expect(tituloDia('2025-10-02', HOY, 'es-ES')).toBe('2 oct 2025');
    expect(tituloDia('2026-10-14', HOY, 'en-GB')).toBe('14 Oct');
  });

  it('chips: total redondeado a euros, sin float, con el signo del tipo', () => {
    const e = (importe: string, tipo: Parameters<typeof signoTotalTipo>[0]) =>
      eurosRedondos(importe, 'es-ES', signoTotalTipo(tipo)).replace(/\s/g, ' ');
    expect(e('863.40', 'gasto')).toBe('-863 €');
    expect(e('1258.50', 'ingreso')).toBe('+1.259 €');
    expect(e('24.00', 'devolucion')).toBe('+24 €');
    expect(e('100.00', 'traspaso')).toBe('100 €');
    expect(e('-5.00', 'ajuste')).toBe('-5 €');
    expect(e('0.40', 'gasto')).toBe('0 €');
    // 0,1 + 0,2 llega ya sumado de SQL como string exacto
    expect(e('0.30', 'ingreso')).toBe('0 €');
    expect(() => eurosRedondos('1,5', 'es-ES')).toThrow();
  });
});

describe('ajuste por saldo real', () => {
  it('lee el saldo con su signo y según el idioma; la diferencia no se calcula aquí', () => {
    expect(leerSaldoReal('1.258,50', 'es-ES')).toBe('1258.50');
    expect(leerSaldoReal('-20', 'es-ES')).toBe('-20.00');
    expect(leerSaldoReal('−20,5', 'ca-ES')).toBe('-20.50');
    expect(leerSaldoReal('1,258.50', 'en-GB')).toBe('1258.50');
    expect(leerSaldoReal('-0', 'es-ES')).toBe('0.00');
    expect(leerSaldoReal('', 'es-ES')).toBeNull();
    expect(leerSaldoReal('12-3', 'es-ES')).toBeNull();
    expect(leerSaldoReal('abc', 'es-ES')).toBeNull();
    expect(leerSaldoReal('99999999999', 'es-ES')).toBeNull();
  });

  it('traduce los códigos de calcular_ajuste / crear_ajuste', () => {
    expect(claveErrorAjuste({ codigo: '22023', mensaje: 'saldo_no_valido' })).toBe('ajuste.error.saldo');
    expect(claveErrorAjuste({ codigo: '22023', mensaje: 'cuenta_inversion' })).toBe('ajuste.error.inversion');
    expect(claveErrorAjuste({ codigo: 'red' })).toBe('error.red');
    expect(claveErrorAjuste({ codigo: '42501' })).toBe('error.generico');
    expect(claveErrorAjuste({ codigo: '22023', mensaje: 'tipo_saldo_no_valido' })).toBe('ajuste.error.tipoSaldo');
  });

  it('pasivo (S3-01): el importe se declara sin signo y el valor se dice como deuda o saldo a favor', () => {
    expect(leerImportePasivo('52,51', 'es-ES')).toBe('52.51');
    expect(leerImportePasivo('-52,51', 'es-ES')).toBe('52.51');
    expect(leerImportePasivo('1.258,50', 'es-ES')).toBe('1258.50');
    expect(leerImportePasivo('abc', 'es-ES')).toBeNull();
    expect(estadoPasivo('-52.51')).toEqual({ estado: 'debes', importe: '52.51' });
    expect(estadoPasivo('52.51')).toEqual({ estado: 'aFavor', importe: '52.51' });
    expect(estadoPasivo('0.00')).toEqual({ estado: 'cero', importe: '0.00' });
  });
});

describe('método de pago según la cuenta (24/11/2026)', () => {
  const banco = { tipo: 'banco' as const };
  const efectivo = { tipo: 'efectivo' as const };

  it('con la cuenta de efectivo siempre es efectivo y no se pregunta', () => {
    for (const tipo of ['gasto', 'ingreso', 'devolucion'] as const) {
      expect(metodoAutomatico({ tipo, cuenta: efectivo, claveCategoria: null })).toBe('efectivo');
      expect(metodosElegibles({ tipo, cuenta: efectivo, claveCategoria: null })).toEqual([]);
    }
  });

  it('gasto con banco: tarjeta por defecto; se puede cambiar, pero no a efectivo', () => {
    expect(metodoAutomatico({ tipo: 'gasto', cuenta: banco, claveCategoria: null })).toBe('tarjeta');
    expect(metodosElegibles({ tipo: 'gasto', cuenta: banco, claveCategoria: null })).toEqual([
      'tarjeta',
      'apple_pay',
      'bizum',
      'domiciliacion',
      'transferencia',
    ]);
  });

  it('la nómina no pregunta el método: es una transferencia', () => {
    expect(metodoAutomatico({ tipo: 'ingreso', cuenta: banco, claveCategoria: 'nomina' })).toBe('transferencia');
    expect(metodosElegibles({ tipo: 'ingreso', cuenta: banco, claveCategoria: 'nomina' })).toEqual([]);
  });

  it('otros ingresos, rendimientos y devoluciones: transferencia, Bizum o domiciliación', () => {
    for (const [tipo, claveCategoria] of [
      ['ingreso', 'otros_ingresos'],
      ['ingreso', 'rendimientos'],
      ['devolucion', null],
    ] as const) {
      expect(metodoAutomatico({ tipo, cuenta: banco, claveCategoria })).toBe('transferencia');
      expect(metodosElegibles({ tipo, cuenta: banco, claveCategoria })).toEqual(['transferencia', 'bizum', 'domiciliacion']);
    }
  });

  it('traspasos y ajustes no tienen método', () => {
    expect(metodoAutomatico({ tipo: 'traspaso', cuenta: banco, claveCategoria: null })).toBe('');
    expect(metodosElegibles({ tipo: 'ajuste', cuenta: banco, claveCategoria: null })).toEqual([]);
  });
});

describe('errores de la base → texto amable', () => {
  const clave = (error: unknown) => claveErrorMovimiento(clasificarErrorMovimiento(error));

  it('clasifica los mensajes del trigger sin enseñarlos', () => {
    expect(clave({ code: '23514', message: 'La cuenta Banco Viejo está cerrada: reábrela para cambiar sus datos' })).toBe(
      'error.cuentaCerrada',
    );
    expect(clave({ code: '23514', message: 'La cuenta Banco Dos empieza el 2026-10-05; el movimiento es del 2026-10-01' })).toBe(
      'error.fechaAntesDeCuenta',
    );
    expect(clave({ code: '23514', message: 'Las devoluciones (70.00 €) superan el gasto original (60.00 €)' })).toBe(
      'error.devolucionSupera',
    );
    expect(clave({ code: '23514', message: 'Este gasto tiene 60.00 € devueltos; no puede bajar de esa cantidad ni cambiar de tipo' })).toBe(
      'error.gastoConDevoluciones',
    );
    expect(clave({ code: '23514', message: 'Un ingreso necesita una categoría de ingreso' })).toBe('error.categoriaTipo');
    expect(clave({ code: '23514', message: 'Solo se puede devolver un gasto' })).toBe('error.soloGasto');
    expect(
      clave({ code: '23514', message: 'new row for relation "movimientos" violates check constraint "traspaso_con_destino"' }),
    ).toBe('error.traspasoCuentas');
    expect(clave({ code: '23503', message: 'insert or update violates foreign key constraint' })).toBe('error.referencia');
    expect(clave({ code: '42501', message: 'permission denied' })).toBe('error.generico');
    expect(clave(new TypeError('Failed to fetch'))).toBe('error.red');
  });

  it('clasifica los mensajes de las devoluciones vinculadas (20261102000001)', () => {
    const casos: [string, string][] = [
      ['Una devolución necesita el gasto original que devuelve', 'error.devolucionSinVinculo'],
      ['Vincula esta devolución a su gasto original antes de guardarla', 'error.devolucionSinVinculo'],
      ['La devolución (2026-10-09) no puede ser anterior a su gasto (2026-10-10)', 'error.devolucionAntesDelGasto'],
      ['Este gasto ya está devuelto del todo (80.00 €)', 'error.gastoDevuelto'],
      ['Las devoluciones (80.01 €) superan el gasto original (80.00 €): quedan 20.00 € por devolver', 'error.devolucionSupera'],
      ['Este gasto tiene devoluciones desde el 2026-10-12: su fecha no puede ser posterior', 'error.gastoFechaDevoluciones'],
      ['Este gasto tiene 4 devoluciones vinculadas que suman 60.00 €: no se puede borrar', 'error.gastoNoSeBorra'],
      ['Solo se puede devolver un gasto tuyo que exista', 'error.soloGasto'],
      // registrar_devoluciones (20261103000001_devoluciones_varios_gastos)
      ['Elige al menos un gasto que te devuelven', 'error.devolucionSinVinculo'],
      ['El mismo gasto está repetido en el reparto', 'error.repartoRepetido'],
      ['El reparto no cuadra: solo puede sobrar dinero si cada gasto se devuelve entero', 'error.repartoNoCuadra'],
      ['El sobrante necesita una categoría de ingreso tuya', 'error.categoriaSobrante'],
      ['No tienes la categoría Otros ingresos: elige la categoría del sobrante', 'error.categoriaSobrante'],
      ['El importe de cada gasto del reparto debe ser mayor que 0', 'error.importe'],
    ];
    for (const [message, esperada] of casos) expect(clave({ code: '23514', message }), message).toBe(esperada);
  });
});

describe('reparto de una devolución entre varios gastos (sección 3, cambio del 02/11/2026)', () => {
  const clases = [
    { id: 'a', pendiente: '20.00' },
    { id: 'b', pendiente: '20.00' },
    { id: 'c', pendiente: '20.00' },
  ];

  it('56,00 € entre tres clases de 20,00 €: llena lo pendiente en el orden elegido', () => {
    expect(repartirDevolucion('56.00', clases)).toEqual({
      lineas: [
        { id: 'a', importe: '20.00', pendiente: '20.00', manual: false, error: null },
        { id: 'b', importe: '20.00', pendiente: '20.00', manual: false, error: null },
        { id: 'c', importe: '16.00', pendiente: '20.00', manual: false, error: null },
      ],
      repartido: '56.00',
      sobrante: null,
      error: null,
    });
  });

  it('60,00 € sobre una cena de 50,00 €: 50,00 € de devolución y 10,00 € de sobrante', () => {
    const r = repartirDevolucion('60.00', [{ id: 'cena', pendiente: '50.00' }]);
    expect(r).toMatchObject({ repartido: '50.00', sobrante: '10.00', error: null });
    expect(repartoValido(r)).toBe(true);
  });

  it('un importe a mano se respeta y el resto llena los demás; los céntimos son exactos', () => {
    const r = repartirDevolucion('56.00', clases, { b: '10.10' });
    expect(r?.lineas.map((l) => l.importe)).toEqual(['20.00', '10.10', '20.00']);
    expect(r).toMatchObject({ repartido: '50.10', sobrante: null, error: 'no_cuadra' });
    const cuadra = repartirDevolucion('50.10', clases, { b: '10.10' });
    expect(cuadra?.lineas.map((l) => l.importe)).toEqual(['20.00', '10.10', '20.00']);
    expect(repartoValido(cuadra)).toBe(true);
  });

  it('marca las líneas que no valen: a mano por encima de lo pendiente, mal escritas o sin nada que repartir', () => {
    const r = repartirDevolucion('30.00', clases, { a: '25.00', b: null });
    // 30,00 − 25,00 a mano = 5,00 para la tercera; la segunda está mal escrita.
    expect(r?.lineas.map((l) => [l.importe, l.error])).toEqual([['25.00', 'supera'], [null, 'importe'], ['5.00', null]]);
    expect(repartoValido(r)).toBe(false);
    expect(repartirDevolucion('20.00', clases)?.lineas.map((l) => l.error)).toEqual([null, 'vacia', 'vacia']);
  });

  it('sin total válido o sin gastos no hay reparto', () => {
    expect(repartirDevolucion(null, clases)).toBeNull();
    expect(repartirDevolucion('10.00', [])).toBeNull();
  });
});
