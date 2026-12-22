import { describe, expect, it } from 'vitest';
import { esquemaContenido, type FilaAnalisis } from '../schemas/esquemas';
import { accionAnalisis, estaAtascado } from './acciones';
import { claveErrorAnalisis, codigoErrorFuncion } from './errores';
import { esGenerable, mesDeRuta, rutaDeMes, ultimoMesCerrado } from './meses';

const fila = (mes: string, estado: FilaAnalisis['estado'] = 'listo'): FilaAnalisis => ({
  id: `id-${mes}`,
  mes,
  estado,
  mes_incompleto: false,
  regeneraciones: 0,
  intentos: 0,
  generado_at: null,
  updated_at: '2026-10-01T05:00:00Z',
});

describe('esquemaContenido (JSON guardado de la IA)', () => {
  const v4 = {
    version: 4,
    idiomas: {
      es: { cambios: [{ categoria: 'Ocio', texto: 'Menos salidas.' }] },
      en: { cambios: [{ categoria: 'Ocio', texto: 'Fewer outings.' }] },
      ca: { cambios: [] },
    },
    plan: [{ tipo: 'limite_categoria', categoria: 'Ocio', clave: 'ocio', importe: '150.00' }],
  };

  it('versión 4: frases por idioma y un solo plan', () => {
    const r = esquemaContenido.parse(v4);
    expect(r.cambios.en).toEqual([{ categoria: 'Ocio', texto: 'Fewer outings.' }]);
    expect(r.plan).toEqual([{ tipo: 'limite_categoria', categoria: 'Ocio', clave: 'ocio', importe: '150.00' }]);
  });

  it('rechaza un plan con importe no exacto o un tipo desconocido', () => {
    expect(esquemaContenido.safeParse({ ...v4, plan: [{ ...v4.plan[0], importe: '150' }] }).success).toBe(false);
    expect(esquemaContenido.safeParse({ ...v4, plan: [{ ...v4.plan[0], tipo: 'otro' }] }).success).toBe(false);
  });

  it('los análisis antiguos (versiones 1 a 3) se siguen abriendo, sin frases ni plan', () => {
    const vacio = { cambios: { es: [], en: [], ca: [] }, plan: [] };
    const v2 = { version: 2, resumen: 'R', observaciones: [], recomendaciones: [{ texto: 'x', accion: null }] };
    expect(esquemaContenido.parse({ version: 3, idiomas: { es: v2, en: v2, ca: v2 } })).toEqual(vacio);
    expect(esquemaContenido.parse(v2)).toEqual(vacio);
    expect(esquemaContenido.parse({ resumen: 'R', destacados: ['d'], recomendaciones: ['r'] })).toEqual(vacio);
    expect(esquemaContenido.safeParse({ version: 9 }).success).toBe(false);
  });
});

describe('meses', () => {
  it('esGenerable', () => {
    expect(esGenerable('2026-09-01', '2026-10-19', '2026-09-12')).toBe(true);
    expect(esGenerable('2026-10-01', '2026-10-19', '2026-01-01')).toBe(false);
    expect(esGenerable('2025-09-01', '2026-10-19', '2020-01-01')).toBe(false);
    expect(esGenerable('2026-08-01', '2026-10-19', '2026-09-12')).toBe(false);
  });

  it('rutas /analisis/YYYY-MM', () => {
    expect(mesDeRuta('2026-09')).toBe('2026-09-01');
    expect(mesDeRuta('2026-13')).toBeNull();
    expect(mesDeRuta('septiembre')).toBeNull();
    expect(rutaDeMes('2026-09-01')).toBe('/analisis/2026-09');
  });
});

const http = (status: number, cuerpo: unknown) => ({
  name: 'FunctionsHttpError',
  message: 'Edge Function returned a non-2xx status code',
  context: new Response(JSON.stringify(cuerpo), { status }),
});

describe('codigoErrorFuncion', () => {
  it('lee el código del cuerpo { error }', async () => {
    expect(await codigoErrorFuncion(http(429, { error: 'limite_regeneracion' }))).toBe('limite_regeneracion');
    expect(await codigoErrorFuncion(http(409, { error: 'en_curso' }))).toBe('en_curso');
    expect(await codigoErrorFuncion(http(502, { error: 'generacion_fallida' }))).toBe('generacion_fallida');
    expect(await codigoErrorFuncion(http(400, { error: 'mes_no_disponible' }))).toBe('mes_no_disponible');
  });

  it('cuerpo ilegible o desconocido → por código HTTP; nunca el texto del proveedor', async () => {
    expect(
      await codigoErrorFuncion({ name: 'FunctionsHttpError', context: new Response('<html>Bad gateway', { status: 502 }) }),
    ).toBe('generacion_fallida');
    expect(await codigoErrorFuncion(http(429, { error: 'OpenAI rate limit exceeded' }))).toBe('limite_regeneracion');
    expect(await codigoErrorFuncion(http(418, { error: 'tetera' }))).toBe('desconocido');
  });

  it('errores de red', async () => {
    expect(await codigoErrorFuncion(new TypeError('Failed to fetch'))).toBe('red');
    expect(await codigoErrorFuncion({ name: 'FunctionsFetchError', context: {} })).toBe('red');
    expect(await codigoErrorFuncion('raro')).toBe('desconocido');
  });

  it('claveErrorAnalisis', () => {
    expect(claveErrorAnalisis('limite_regeneracion')).toBe('error.limite');
    expect(claveErrorAnalisis('limite_reintentos')).toBe('error.limiteReintentos');
    expect(claveErrorAnalisis('en_curso')).toBe('error.enCurso');
    expect(claveErrorAnalisis('generacion_fallida')).toBe('error.generacion');
    expect(claveErrorAnalisis('red')).toBe('error.red');
    expect(claveErrorAnalisis('error_interno')).toBe('error.generico');
  });
});

describe('accionAnalisis (reintentar no consume; regenerar solo si está listo)', () => {
  const ahora = Date.parse('2026-10-19T10:00:00Z');
  const con = (cambios: Partial<FilaAnalisis>): FilaAnalisis => ({ ...fila('2026-09-01'), ...cambios });

  it('listo: regenerar una vez; después agotado', () => {
    expect(accionAnalisis(con({ estado: 'listo' }), ahora)).toBe('regenerar');
    expect(accionAnalisis(con({ estado: 'listo', regeneraciones: 1 }), ahora)).toBe('agotado');
  });

  it('error: reintentar mientras intentos < 3, aunque ya se haya regenerado', () => {
    expect(accionAnalisis(con({ estado: 'error', intentos: 0 }), ahora)).toBe('reintentar');
    expect(accionAnalisis(con({ estado: 'error', intentos: 2, regeneraciones: 1 }), ahora)).toBe('reintentar');
    expect(accionAnalisis(con({ estado: 'error', intentos: 3 }), ahora)).toBe('sin_reintentos');
  });

  it('pendiente/generando: esperar hasta 15 min; después, atascado → reintentar', () => {
    expect(accionAnalisis(con({ estado: 'generando', updated_at: '2026-10-19T09:45:00Z' }), ahora)).toBe('esperar');
    expect(accionAnalisis(con({ estado: 'pendiente', updated_at: '2026-10-19T09:44:59Z' }), ahora)).toBe('reintentar');
    expect(estaAtascado(con({ estado: 'listo', updated_at: '2020-01-01T00:00:00Z' }), ahora)).toBe(false);
    expect(estaAtascado(con({ estado: 'generando', updated_at: 'no es fecha' }), ahora)).toBe(false);
  });
});

describe('ultimoMesCerrado', () => {
  it('es el mes anterior al de hoy, también en enero', () => {
    expect(ultimoMesCerrado('2026-10-19')).toBe('2026-09-01');
    expect(ultimoMesCerrado('2026-10-01')).toBe('2026-09-01');
    expect(ultimoMesCerrado('2027-01-31')).toBe('2026-12-01');
  });
});

