/** Análisis mensual: el usuario solo lee el suyo; las escrituras son de la Edge Function (service_role). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clienteAdmin, clienteAnon, completarOnboarding, crearUsuario, limpiar, sinStack, sql, type Usuario } from './apoyo.js';

afterAll(limpiar);

describe.skipIf(sinStack)('análisis mensual', () => {
  let a: Usuario;
  let b: Usuario;

  beforeAll(async () => {
    [a, b] = await Promise.all([crearUsuario(), crearUsuario()]);
    await completarOnboarding(a);
    // Lo que haría la Edge Function: escribir como un rol que salta RLS.
    await sql()`insert into analisis_mensuales (user_id, mes, estado, contenido)
                values (${a.id}, '2026-09-01', 'listo', ${sql().json({ resumen: 'Prueba' })})`;
  });

  it('cada usuario lee solo su análisis', async () => {
    const propio = await a.cliente.from('analisis_mensuales').select('mes, estado');
    expect(propio.data).toEqual([{ mes: '2026-09-01', estado: 'listo' }]);
    const ajeno = await b.cliente.from('analisis_mensuales').select('id');
    expect(ajeno.data).toEqual([]);
  });

  it('el usuario no puede insertar, editar ni borrar análisis', async () => {
    const insertar = await a.cliente.from('analisis_mensuales').insert({ user_id: a.id, mes: '2026-08-01' });
    expect(insertar.error?.code).toBe('42501');
    const editar = await a.cliente.from('analisis_mensuales').update({ estado: 'pendiente' }).eq('user_id', a.id);
    expect(editar.error?.code).toBe('42501');
    const borrar = await a.cliente.from('analisis_mensuales').delete().eq('user_id', a.id);
    expect(borrar.error?.code).toBe('42501');
  });

  // completar_onboarding abre las cuentas con fecha de partida = hoy_usuario()
  // (20261102000000_eliminar_categorias.sql, completar_onboarding). Antes de esa
  // fecha la cuenta no existe para la app (sección 4), así que el patrimonio
  // depende del mes que se pida respecto a HOY: el test lo calcula, no lo fija.
  it('datos_analisis devuelve los importes como strings (mes en curso: las cuentas del onboarding ya existen)', async () => {
    const [fila] = await sql()<{ hoy: string }[]>`select fecha_local(now(), 'Europe/Madrid')::text as hoy`;
    if (!fila) throw new Error('Sin fecha de hoy');
    const { hoy } = fila;
    const cuentas = await a.cliente.from('cuentas').select('fecha_inicial::text');
    expect(cuentas.data).toEqual([{ fecha_inicial: hoy }, { fecha_inicial: hoy }]);

    const mes = `${hoy.slice(0, 7)}-01`;
    const { data, error } = await a.cliente.rpc('datos_analisis', { p_mes: mes });
    expect(error).toBeNull();
    const datos = data as { resumen: Record<string, string | null>; variacion: Record<string, string | null> };
    expect(datos.resumen).toMatchObject({ ingresos: '0.00', gastos: '0.00', balance: '0.00', ahorro_pct: null });
    // BBVA 1.000,00 + Efectivo 50,00, abiertas dentro del mes: entran como saldo
    // inicial en el patrimonio de partida (sección 5), así que la variación es 0.
    expect(datos.variacion).toMatchObject({
      patrimonio_inicial: '1050.00', patrimonio_final: '1050.00', saldos_iniciales: '1050.00',
      balance: '0.00', devoluciones_desplazadas: '0.00', revalorizacion: '0.00', ajustes: '0.00', variacion: '0.00',
    });
  });

  it('datos_analisis de un mes anterior a la fecha de partida: patrimonio 0,00 (la cuenta aún no existe)', async () => {
    // Octubre de 2026 es anterior a cualquier fecha de partida creada hoy (≥ 03/12/2026).
    const { data, error } = await a.cliente.rpc('datos_analisis', { p_mes: '2026-10-01' });
    expect(error).toBeNull();
    const datos = data as { variacion: Record<string, string | null> };
    expect(datos.variacion).toMatchObject({ patrimonio_inicial: '0.00', patrimonio_final: '0.00', variacion: '0.00' });
  });

  it('datos_analisis_usuario solo lo puede llamar service_role', async () => {
    const args = { p_user: a.id, p_mes: '2026-10-01' };
    expect((await a.cliente.rpc('datos_analisis_usuario', args)).error?.code).toBe('42501');
    expect((await clienteAnon().rpc('datos_analisis_usuario', args)).error?.code).toBe('42501');

    const admin = await clienteAdmin().rpc('datos_analisis_usuario', args);
    expect(admin.error).toBeNull();
    expect((admin.data as { mes: string }).mes).toBe('2026-10-01');
  });
});
