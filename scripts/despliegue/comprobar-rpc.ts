/**
 * Señal de «migraciones listas» por PostgREST (docs/despliegue.md §10.2).
 *
 *   node --env-file=<fichero> scripts/despliegue/comprobar-rpc.ts
 *
 * Lee del entorno VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (las mismas variables que la web;
 * la clave anon es pública por diseño). Nunca imprime la clave.
 *
 * Llama, COMO ANON, a las 5 RPC que necesita la web nueva, con TODOS los parámetros de la firma
 * nueva por nombre. Como `anon` no tiene EXECUTE sobre ninguna, la respuesta esperada es
 * 401 / 42501 («permission denied for function …»): eso prueba que PostgREST ya tiene la firma
 * en su caché y que anon no puede ejecutarla. La función no llega a ejecutarse: no escribe nada.
 *
 *   401/403 + 42501   → OK (la firma existe en la caché y anon no la ejecuta).
 *   404 PGRST202      → FALTA: migración sin aplicar o caché de PostgREST sin recargar.
 *   2xx               → FALLO DE SEGURIDAD: anon puede ejecutarla.
 *   cualquier otra    → FALLO (p. ej. 300 PGRST203, firmas ambiguas).
 *
 * Termina con exit 0 solo si las 5 están OK; si no, exit 1 (y exit 2 si falta configuración
 * o no hay conexión).
 */

interface Rpc {
  migracion: string;
  nombre: string;
  args: Record<string, string | null>;
}

const CERO = '00000000-0000-0000-0000-000000000000';

const RPCS: Rpc[] = [
  {
    migracion: '20261201000000',
    nombre: 'calcular_ajuste',
    args: { p_cuenta: CERO, p_saldo_real: '0', p_fecha: null, p_tipo_saldo: 'deuda' },
  },
  {
    migracion: '20261201000000',
    nombre: 'crear_ajuste',
    args: { p_cuenta: CERO, p_saldo_real: '0', p_nota: 'x', p_concepto: null, p_fecha: null, p_tipo_saldo: 'deuda' },
  },
  {
    migracion: '20261201000001',
    nombre: 'entradas_salidas_filtro',
    args: {
      p_q: null,
      p_tipo: null,
      p_desde: null,
      p_hasta: null,
      p_categoria: null,
      p_metodo: null,
      p_cuenta: null,
    },
  },
  {
    migracion: '20261201000001',
    nombre: 'conciliacion_gastos_netos',
    args: { p_desde: '2026-01-01', p_hasta: '2026-01-31' },
  },
  {
    migracion: '20261201000001',
    nombre: 'devoluciones_desplazadas_periodo',
    args: { p_desde: '2026-01-01', p_hasta: '2026-01-31' },
  },
];

type Veredicto = 'OK' | 'FALTA' | 'FALLO';

function clasificar(status: number, code: string | undefined): Veredicto {
  if ((status === 401 || status === 403) && code === '42501') return 'OK';
  if (status === 404 && code === 'PGRST202') return 'FALTA';
  return 'FALLO';
}

async function main(): Promise<number> {
  const url = process.env.VITE_SUPABASE_URL?.replace(/\/+$/, '');
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    console.error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY (usa node --env-file=<fichero>).');
    return 2;
  }
  console.log(`PostgREST de ${new URL(url).host} (como anon), ${new Date().toISOString()}`);

  let fallos = 0;
  for (const r of RPCS) {
    let status: number;
    let code: string | undefined;
    let mensaje: string;
    try {
      const res = await fetch(`${url}/rest/v1/rpc/${r.nombre}`, {
        method: 'POST',
        headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(r.args),
        signal: AbortSignal.timeout(15_000),
      });
      status = res.status;
      const texto = await res.text();
      try {
        const cuerpo = JSON.parse(texto) as { code?: unknown; message?: unknown };
        code = typeof cuerpo.code === 'string' ? cuerpo.code : undefined;
        mensaje = typeof cuerpo.message === 'string' ? cuerpo.message : '';
      } catch {
        mensaje = texto.slice(0, 120);
      }
    } catch (e) {
      console.error(`Sin conexión con ${new URL(url).host}: ${(e as Error).message}`);
      return 2;
    }
    const v = clasificar(status, code);
    if (v !== 'OK') fallos++;
    const firma = `${r.nombre}(${Object.keys(r.args).join(', ')})`;
    console.log(`${v.padEnd(5)} ${r.migracion}  ${firma}  → ${status} ${code ?? ''} ${mensaje}`.trimEnd());
  }

  if (fallos === 0) {
    console.log('LISTO: PostgREST sirve las 5 firmas nuevas y anon no puede ejecutarlas.');
    return 0;
  }
  console.log(
    `NO LISTO: ${fallos} de ${RPCS.length}. Con FALTA: lanza «notify pgrst, 'reload schema';» y repite; ` +
      'si sigue faltando, la migración no está aplicada. Con FALLO: para y escala. No publiques la web nueva.',
  );
  return 1;
}

process.exitCode = await main();
