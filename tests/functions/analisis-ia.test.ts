/**
 * analisis-mensual: insights calculados en SQL y nombres traducidos en el prompt, y
 * validación de la salida de la IA contra los datos reales (frases de «Qué cambió» y plan del
 * mes siguiente). Datos inventados.
 */
import { describe, expect, it, vi } from 'vitest';
import { datosAnalisisSchema, respuestaIASchema, type RespuestaIA } from '../../supabase/functions/_shared/analisis/esquemas.ts';
import { generarAnalisis } from '../../supabase/functions/_shared/analisis/generar.ts';
import { construirMensajes, estadoObjetivo } from '../../supabase/functions/_shared/analisis/prompt.ts';
import { esGastoFijo, normalizarImporte, rangoLimite, validarContenido } from '../../supabase/functions/_shared/analisis/validar.ts';

function datosBase(): Record<string, unknown> {
  const resumen = {
    ingresos: '2000.00',
    gastos: '1250.50',
    devoluciones: '50.50',
    gastos_netos: '1200.00',
    balance: '800.00',
    ahorro_pct: '40.0000000000',
    ajustes: '0.00',
  };
  return {
    mes: '2026-09-01',
    mes_incompleto: false,
    idioma: 'es',
    resumen,
    resumen_mes_anterior: { ...resumen, balance: '700.00' },
    categorias: [
      { nombre: 'Ocio', clave: 'ocio', etiqueta: 'Ocio', color: '#ff0000', gasto: '40.00' },
      { nombre: 'Viajes', clave: null, etiqueta: 'Viajes', color: null, gasto: '300.00' },
    ],
    categorias_mes_anterior: [{ nombre: 'Ocio', clave: 'ocio', etiqueta: 'Ocio', color: '#ff0000', gasto: '60.00' }],
    metodos: [{ metodo: 'tarjeta', gasto: '1000.00' }],
    variacion: {
      patrimonio_inicial: '10000.00',
      patrimonio_final: '10850.00',
      balance: '800.00',
      revalorizacion: '50.00',
      ajustes: '0.00',
      saldos_iniciales: '0.00',
      variacion: '850.00',
      base: 'partida',
    },
    objetivos: [
      { tipo: 'ahorro_mensual', categoria: null, clave: null, etiqueta: null, importe: '500.00', actual: '800.00' },
      { tipo: 'limite_categoria', categoria: 'Ocio', clave: 'ocio', etiqueta: 'Ocio', importe: '50.00', actual: '40.00' },
    ],
    comparativa_categorias: [
      { nombre: 'Viajes', clave: null, etiqueta: 'Viajes', gasto: '300.00', gasto_anterior: '0.00', diferencia: '300.00', variacion_pct: null },
      { nombre: 'Ocio', clave: 'ocio', etiqueta: 'Ocio', gasto: '40.00', gasto_anterior: '60.00', diferencia: '-20.00', variacion_pct: '-33.3333333333' },
    ],
    mayor_gasto: { importe: '300.00', fecha: '2026-09-12', dia_semana: '6', categoria: 'Viajes', clave: null, etiqueta: 'Viajes', pct_gastos: '23.99' },
    fin_de_semana: {
      gasto_neto: '340.00',
      pct: '28.3333333333',
      dias: '8',
      dias_mes: '30',
      categorias: [{ nombre: 'Viajes', clave: null, etiqueta: 'Viajes', gasto_fin_de_semana: '300.00', gasto: '300.00', pct: '100.0000' }],
    },
    cascada: [],
  };
}

function datosDelPrompt(entrada: unknown): Record<string, unknown> {
  // Intl separa con espacios duros y puede usar «−»: se normalizan para comparar.
  const contenido = (construirMensajes(entrada)[1]?.content ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\u2212/g, '-');
  return JSON.parse(contenido.slice(contenido.indexOf('\n') + 1)) as Record<string, unknown>;
}

describe('prompt: nombres traducidos e insights calculados en SQL', () => {
  it('usa el nombre traducido de las categorías por defecto, nunca el de la base, en inglés y catalán', () => {
    const conEtiqueta = (idioma: string, etiqueta: string) => ({
      ...datosBase(),
      idioma,
      categorias: [{ nombre: 'Ocio', clave: 'ocio', etiqueta, color: null, gasto: '40.00' }],
      categorias_mes_anterior: [],
      comparativa_categorias: [],
      objetivos: [],
      mayor_gasto: null,
      fin_de_semana: null,
    });
    const en = datosDelPrompt(conEtiqueta('en', 'Leisure'));
    expect(en['categorias']).toEqual([{ nombre: 'Leisure', gasto: '€40.00' }]);
    expect(JSON.stringify(en)).not.toContain('Ocio');
    expect(datosDelPrompt(conEtiqueta('ca', 'Oci'))['categorias']).toEqual([{ nombre: 'Oci', gasto: '40,00 €' }]);
  });

  it('pasa la comparativa por categoría, el mayor gasto, el fin de semana y los métodos formateados', () => {
    const p = datosDelPrompt(datosBase());
    expect(p['comparativa_categorias']).toEqual([
      { nombre: 'Viajes', gasto: '300,00 €', gasto_anterior: '0,00 €', diferencia: '+300,00 €', variacion_pct: null },
      { nombre: 'Ocio', gasto: '40,00 €', gasto_anterior: '60,00 €', diferencia: '-20,00 €', variacion_pct: '-33,3 %' },
    ]);
    expect(p['mayor_gasto']).toEqual({
      importe: '300,00 €', fecha: '2026-09-12', dia_semana: 'sábado', categoria: 'Viajes', pct_gastos: '24,0 %',
    });
    expect(p['fin_de_semana']).toMatchObject({ gasto_neto: '340,00 €', pct: '28,3 %', dias: 8, dias_mes: 30 });
    expect(p['metodos']).toEqual([{ metodo: 'Tarjeta', gasto: '1.000,00 €' }]);
    expect(datosDelPrompt({ ...datosBase(), idioma: 'en' })['mayor_gasto']).toMatchObject({ dia_semana: 'Saturday' });
  });

  it('pasa los límites reales: categorías con límite y sin límite', () => {
    const p = datosDelPrompt(datosBase());
    expect(p['categorias_con_limite']).toEqual(['Ocio']);
    expect(p['categorias_sin_limite']).toEqual(['Viajes']);
  });

  it('pasa las categorías de «Qué cambió»: las 4 de mayor variación absoluta', () => {
    const d = datosBase();
    const fila = (nombre: string, diferencia: string) => ({
      nombre, clave: null, etiqueta: nombre, gasto: '0.00', gasto_anterior: '0.00', diferencia, variacion_pct: null,
    });
    d['comparativa_categorias'] = [fila('A', '90.00'), fila('B', '-80.00'), fila('C', '70.00'), fila('D', '-60.00'), fila('E', '5.00')];
    expect(datosDelPrompt(d)['cambios_a_comentar']).toEqual(['A', 'B', 'C', 'D']);
  });

  it('las instrucciones piden causas concretas y límites de un 10 % a un 25 % menos, en los tres idiomas', () => {
    const textos = {
      es: ['cambios_a_comentar', 'causas_cambios', 'limites_posibles', 'un 10 % a un 25 % menos', 'alquiler', 'patrimonio de partida'],
      en: ['cambios_a_comentar', 'causas_cambios', 'limites_posibles', '10 % to 25 % less', 'rent', 'starting net worth'],
      ca: ['cambios_a_comentar', 'causas_cambios', 'limites_posibles', "d'un 10 % a un 25 % menys", 'lloguer', 'patrimoni de partida'],
    } as const;
    for (const idioma of ['es', 'en', 'ca'] as const) {
      const system = construirMensajes({ ...datosBase(), idioma })[0]?.content ?? '';
      for (const t of textos[idioma]) expect(system, `${idioma}: ${t}`).toContain(t);
      expect(system).not.toContain('recomendaciones');
    }
  });

  it('acepta snapshots anteriores sin los campos nuevos', () => {
    const d = datosBase();
    for (const k of ['comparativa_categorias', 'mayor_gasto', 'fin_de_semana', 'cascada']) delete d[k];
    d['categorias'] = [{ nombre: 'Ocio', color: null, gasto: '1.00' }];
    const r = datosAnalisisSchema.parse(d);
    expect(r.comparativa_categorias).toEqual([]);
    expect(r.mayor_gasto).toBeNull();
    expect(r.categorias[0]).toMatchObject({ clave: null, etiqueta: null });
  });
});

describe('validarContenido: frases y plan contra los datos reales', () => {
  const datos = () => datosAnalisisSchema.parse(datosBase());
  const respuesta = (plan: RespuestaIA['plan'], cambios: RespuestaIA['cambios'] = []): RespuestaIA => ({ cambios, plan });
  const limite = (categoria: string, importe: string) => ({ tipo: 'limite_categoria' as const, categoria, importe });
  const ahorro = (importe: string) => ({ tipo: 'ahorro_mensual' as const, categoria: null, importe });

  it('normaliza el plan: nombre de la base, clave e importe con dos decimales', () => {
    const c = validarContenido(respuesta([limite('viajes', '249,5'), ahorro('600')]), datos());
    expect(c).toEqual({
      version: 4,
      cambios: [],
      plan: [
        { tipo: 'limite_categoria', categoria: 'Viajes', clave: null, importe: '250.00' },
        { tipo: 'ahorro_mensual', categoria: null, clave: null, importe: '600.00' },
      ],
    });
  });

  it('rangoLimite: de un 10 % a un 25 % menos que lo gastado, en múltiplos de 5 €', () => {
    expect(rangoLimite('512.04')).toEqual({ min: '385.00', max: '460.00' });
    expect(rangoLimite('300.00')).toEqual({ min: '225.00', max: '270.00' });
    expect(rangoLimite('20.00')).toEqual({ min: '15.00', max: '15.00' });
    expect(rangoLimite('10.00')).toBeNull();
    expect(rangoLimite('0.00')).toBeNull();
  });

  it('un límite de la IA se lleva al rango y al múltiplo de 5 € más cercano; nunca en gastos fijos', () => {
    const d = datosBase();
    d['categorias'] = [
      { nombre: 'Ocio', clave: 'ocio', etiqueta: 'Ocio', color: null, gasto: '40.00' },
      { nombre: 'Viajes', clave: null, etiqueta: 'Viajes', color: null, gasto: '300.00' },
      { nombre: 'Restaurantes', clave: 'restaurantes', etiqueta: 'Restaurantes', color: null, gasto: '257.18' },
      { nombre: 'Alquiler', clave: null, etiqueta: 'Alquiler', color: null, gasto: '800.00' },
      { nombre: 'Suscripciones', clave: 'suscripciones', etiqueta: 'Suscripciones', color: null, gasto: '60.00' },
    ];
    const descartes = { importe: 0, categoria: 0, repetida: 0, no_menor: 0, fijo: 0 };
    const c = validarContenido(
      respuesta([limite('Viajes', '300'), limite('Ocio', '10'), limite('Restaurantes', '212'), limite('Alquiler', '700'), limite('Suscripciones', '50')]),
      datosAnalisisSchema.parse(d),
      descartes,
    );
    expect(c?.plan.map((p) => [p.categoria, p.importe])).toEqual([
      ['Viajes', '270.00'],
      ['Ocio', '30.00'],
      ['Restaurantes', '210.00'],
    ]);
    expect(descartes.fijo).toBe(2);
    expect(esGastoFijo({ nombre: 'Hipoteca', clave: null, etiqueta: null })).toBe(true);
    expect(esGastoFijo({ nombre: 'Ocio', clave: 'ocio', etiqueta: 'Leisure' })).toBe(false);
  });

  it('usa el nombre traducido que vio la IA y guarda el de la base', () => {
    const d = datosBase();
    d['idioma'] = 'en';
    d['categorias'] = [{ nombre: 'Restaurantes', clave: 'restaurantes', etiqueta: 'Restaurants', color: null, gasto: '90.00' }];
    const c = validarContenido(respuesta([limite('Restaurants', '75')]), datosAnalisisSchema.parse(d));
    expect(c?.plan).toEqual([{ tipo: 'limite_categoria', categoria: 'Restaurantes', clave: 'restaurantes', importe: '75.00' }]);
  });

  it('descarta categorías desconocidas, repetidas, un segundo ahorro e importes no válidos', () => {
    const c = validarContenido(
      respuesta([limite('Coches', '10'), limite('Viajes', '0'), limite('Viajes', '-20'), ahorro('100'), ahorro('200')]),
      datos(),
    );
    expect(c?.plan).toEqual([{ tipo: 'ahorro_mensual', categoria: null, clave: null, importe: '100.00' }]);
  });

  it('frases solo de las categorías a comentar, una vez, con causa concreta y sin palabras vacías', () => {
    const d = datosBase();
    d['causas_cambios'] = [{ categoria: 'Viajes', sentido: 'sube', descripcion: 'Vueling', importe: '300.00' }];
    const c = validarContenido(
      respuesta(
        [ahorro('100')],
        [
          { categoria: 'viajes', texto: 'El vuelo de Vueling (300 €).' },
          { categoria: 'Viajes', texto: 'Repetida con Vueling.' },
          { categoria: 'Coches', texto: 'No está en la comparativa.' },
          // Ocio no tiene causa decidida en código: la IA no puede inventarle una.
          { categoria: 'Ocio', texto: 'Por las entradas de Cines Verdi.' },
        ],
      ),
      datosAnalisisSchema.parse(d),
    );
    expect(c?.cambios).toEqual([{ categoria: 'Viajes', texto: 'El vuelo de Vueling (300 €).' }]);
    const otraCausa = validarContenido(respuesta([ahorro('100')], [{ categoria: 'Viajes', texto: 'Por un hotel en Roma.' }]), datosAnalisisSchema.parse(d));
    expect(otraCausa?.cambios).toEqual([]);
    // Una bajada nunca se redacta con la frase de la IA (la app pone «En {mes} hubo un gasto de…»).
    const db = datosBase();
    db['causas_cambios'] = [{ categoria: 'Viajes', sentido: 'baja', descripcion: 'Vueling', importe: '300.00' }];
    expect(validarContenido(respuesta([ahorro('100')], [{ categoria: 'Viajes', texto: 'Ha bajado por Vueling.' }]), datosAnalisisSchema.parse(db))?.cambios).toEqual([]);
    const vacia = validarContenido(respuesta([ahorro('100')], [{ categoria: 'Viajes', texto: 'Un aumento notable por Vueling.' }]), datosAnalisisSchema.parse(d));
    expect(vacia?.cambios).toEqual([]);
  });

  it('punto 3: un límite nunca queda por debajo de lo ya gastado en el mes del plan', () => {
    expect(rangoLimite('300.00', '242.10')).toEqual({ min: '245.00', max: '270.00' });
    expect(rangoLimite('300.00', '100.00')).toEqual({ min: '225.00', max: '270.00' });
    expect(rangoLimite('300.00', '271.00')).toBeNull();
    const d = datosBase();
    d['gasto_en_curso'] = [{ nombre: 'Viajes', gasto: '260.00' }];
    const c = validarContenido(respuesta([limite('Viajes', '230'), ahorro('100')]), datosAnalisisSchema.parse(d));
    expect(c?.plan[0]).toMatchObject({ categoria: 'Viajes', importe: '260.00' });
  });

  it('sin ningún objetivo válido → null', () => {
    expect(validarContenido(respuesta([limite('Coches', '500')]), datos())).toBeNull();
  });

  it('generarAnalisis: si ningún objetivo es válido → respuesta_invalida', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'stop',
                message: { content: JSON.stringify({ cambios: [], plan: [limite('Coches', '400'), limite('Motos', '41')] }) },
              },
            ],
          }),
          { status: 200 },
        ),
    );
    await expect(generarAnalisis(datosBase(), { fetch: fetchMock, apiKey: 'sk-test-falsa' })).rejects.toMatchObject({
      codigo: 'respuesta_invalida',
    });
  });

  it('el JSON de la IA con claves de más o un tipo desconocido no pasa el esquema', () => {
    expect(respuestaIASchema.safeParse({ cambios: [], plan: [ahorro('1')], resumen: 'x' }).success).toBe(false);
    expect(respuestaIASchema.safeParse({ cambios: [], plan: [{ tipo: 'otro', categoria: null, importe: '1' }] }).success).toBe(false);
    expect(respuestaIASchema.safeParse({ cambios: [], plan: [] }).success).toBe(false);
  });

  it('normalizarImporte', () => {
    expect(normalizarImporte('250')).toBe('250.00');
    expect(normalizarImporte('0250,5')).toBe('250.50');
    expect(normalizarImporte('1.258,00')).toBe('1258.00');
    expect(normalizarImporte('150,00 €')).toBe('150.00');
    expect(normalizarImporte('1,234.5')).toBe('1234.50');
    expect(normalizarImporte('1.250')).toBe('1250.00');
    expect(normalizarImporte('2.50')).toBe('2.50');
    expect(normalizarImporte('12.34.5')).toBeNull();
    expect(normalizarImporte('1,2,3')).toBeNull();
    expect(normalizarImporte('250.')).toBeNull();
    expect(normalizarImporte('12345678901')).toBeNull();
    expect(normalizarImporte('0.00')).toBeNull();
    expect(normalizarImporte('abc')).toBeNull();
  });
});

describe('objetivos: el estado llega decidido a la IA (auditoría F03)', () => {
  const lim = (actual: string | null) => ({ tipo: 'limite_categoria', importe: '200.00', actual });
  const ahorro = (actual: string) => ({ tipo: 'ahorro_mensual', importe: '200.00', actual });

  it('límite: pasarse es «limite_excedido», nunca un logro; «cerca» desde el 80 %', () => {
    expect(estadoObjetivo(lim('405.60'))).toBe('limite_excedido');
    expect(estadoObjetivo(lim('200.01'))).toBe('limite_excedido');
    expect(estadoObjetivo(lim('200.00'))).toBe('cerca_del_limite');
    expect(estadoObjetivo(lim('160.00'))).toBe('cerca_del_limite');
    expect(estadoObjetivo(lim('159.99'))).toBe('dentro_del_limite');
    expect(estadoObjetivo(lim(null))).toBeNull();
  });

  it('ahorro: llegar al importe es «conseguido»; un balance negativo se distingue', () => {
    expect(estadoObjetivo(ahorro('200.00'))).toBe('conseguido');
    expect(estadoObjetivo(ahorro('339.72'))).toBe('conseguido');
    expect(estadoObjetivo(ahorro('150.00'))).toBe('no_conseguido');
    expect(estadoObjetivo(ahorro('-204.13'))).toBe('balance_negativo');
  });

  it('el JSON del prompt lleva el estado y las instrucciones prohíben «superar» con límites', () => {
    const [sistema, usuario] = construirMensajes(datosBase());
    expect(sistema?.content).toContain('nunca uses «superar» ni «superado»');
    const enviado = JSON.parse((usuario?.content ?? '').slice((usuario?.content ?? '').indexOf('{'))) as {
      objetivos: { tipo: string; estado: string }[];
    };
    expect(enviado.objetivos.map((o) => [o.tipo, o.estado])).toEqual([
      ['ahorro_mensual', 'conseguido'],
      ['limite_categoria', 'cerca_del_limite'],
    ]);
  });
});
