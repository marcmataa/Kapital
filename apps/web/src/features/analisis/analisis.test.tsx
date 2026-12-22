import { Route, Routes } from 'react-router';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderConApp, sesionFalsa } from '@/test/render';
import PaginaAnalisis from './pages/PaginaAnalisis';
import PaginaAnalisisMes from './pages/PaginaAnalisisMes';
import { estado, PERFIL, reiniciar, type Llamada, type Respuesta } from '@/test/supabaseFalso';

vi.mock('@/shared/lib/supabase', async () => (await import('@/test/supabaseFalso')).moduloFalso);

const RESUMEN = {
  ingresos: '1508.00',
  gastos: '1228.28',
  devoluciones: '60.00',
  gastos_netos: '1168.28',
  balance: '339.72',
  ahorro_pct: '22.5278514588859416',
  ajustes: '0.00',
};

const DATOS = {
  mes: '2026-09-01',
  mes_incompleto: false,
  idioma: 'es',
  resumen: RESUMEN,
  resumen_mes_anterior: { ...RESUMEN, ingresos: '1420.00', gastos_netos: '1190.40', balance: '229.60' },
  categorias: [
    { nombre: 'Restaurantes', color: '#ff8a3d', gasto: '1158.28' },
    { nombre: 'Ocio', color: '#9b6bff', gasto: '40.00' },
    { nombre: 'Otros gastos', color: null, gasto: '-30.00' },
  ],
  cascada: [
    { tipo: 'ingresos', nombre: null, clave: null, color: null, importe: '1508.00', inicio: '0.00', fin: '1508.00' },
    { tipo: 'categoria', nombre: 'Restaurantes', clave: 'restaurantes', color: '#ff8a3d', importe: '-1158.28', inicio: '1508.00', fin: '349.72' },
    { tipo: 'categoria', nombre: 'Ocio', clave: 'ocio', color: '#9b6bff', importe: '-40.00', inicio: '349.72', fin: '309.72' },
    { tipo: 'categoria', nombre: 'Otros gastos', clave: 'otros_gastos', color: null, importe: '30.00', inicio: '309.72', fin: '339.72' },
    { tipo: 'balance', nombre: null, clave: null, color: null, importe: '339.72', inicio: '0.00', fin: '339.72' },
  ],
  categorias_mes_anterior: [],
  metodos: [],
  variacion: {
    patrimonio_inicial: '2000.00',
    patrimonio_final: '2367.16',
    balance: '339.72',
    revalorizacion: '27.44',
    ajustes: '0.00',
    saldos_iniciales: '0.00',
    variacion: '367.16',
  },
  objetivos: [
    { tipo: 'limite_categoria', categoria: 'Ocio', clave: 'ocio', importe: '30.00', actual: '40.00' },
    { tipo: 'ahorro_mensual', categoria: null, clave: null, importe: '300.00', actual: '339.72' },
  ],
  comparativa_categorias: [
    { nombre: 'Restaurantes', clave: 'restaurantes', gasto: '1158.28', gasto_anterior: '1058.28', diferencia: '100.00', variacion_pct: '9.4' },
    { nombre: 'Ocio', clave: 'ocio', gasto: '40.00', gasto_anterior: '60.00', diferencia: '-20.00', variacion_pct: '-33.3' },
  ],
};

const CONTENIDO = {
  version: 4,
  idiomas: {
    es: { cambios: [{ categoria: 'Restaurantes', texto: 'Más cenas fuera, como Casa Pepe. <script>alert(1)</script>' }] },
    en: { cambios: [{ categoria: 'Restaurantes', texto: 'More dinners out.' }] },
    ca: { cambios: [] },
  },
  plan: [
    { tipo: 'limite_categoria', categoria: 'Restaurantes', clave: 'restaurantes', importe: '300.00' },
    { tipo: 'ahorro_mensual', categoria: null, clave: null, importe: '350.00' },
  ],
};

/** Contenido guardado antes de 20261024000002 (versión 1). */
const CONTENIDO_V1 = {
  resumen: 'Agosto fue tranquilo.',
  destacados: ['Restaurantes es tu primera categoría.'],
  recomendaciones: ['Revisa tus suscripciones.'],
};

const CATEGORIAS = [
  { id: 'k1', nombre: 'Restaurantes', clave: 'restaurantes', tipo: 'gasto', archivada: false, color: null, icono: null, orden: 1 },
  { id: 'k2', nombre: 'Ocio', clave: 'ocio', tipo: 'gasto', archivada: false, color: null, icono: null, orden: 2 },
];

const FILA = {
  id: 'a1',
  mes: '2026-09-01',
  estado: 'listo',
  mes_incompleto: false,
  regeneraciones: 0,
  intentos: 0,
  generado_at: '2026-10-01T05:00:00Z',
  updated_at: '2026-10-01T05:00:00Z',
};

const http = (status: number, codigo: string) => ({
  data: null,
  error: {
    name: 'FunctionsHttpError',
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify({ error: codigo }), { status }),
  },
});

function servir({
  filas = [FILA],
  detalle = { ...FILA, datos: DATOS, contenido: CONTENIDO } as unknown,
  objetivos = [] as unknown[],
  categorias = CATEGORIAS as unknown[],
  gastoHoy = null as string | null,
  // Gastos de las categorías de «Qué cambió» (inventados): Restaurantes sube por Casa Pepe (80 € de
  // 100 € de subida); Ocio baja por Cines Verdi de agosto (15 € de 20 €), que no se repite.
  movimientos = [
    { categoria_id: 'k1', concepto: 'Cena', comercio: 'Casa Pepe', importe: '80.00', fecha: '2026-09-10' },
    { categoria_id: 'k1', concepto: 'Cena', comercio: 'Bar Luis', importe: '30.00', fecha: '2026-08-10' },
    { categoria_id: 'k2', concepto: 'Cine', comercio: 'Cines Verdi', importe: '15.00', fecha: '2026-08-20' },
    { categoria_id: 'k2', concepto: 'Bolera', comercio: null, importe: '5.00', fecha: '2026-09-03' },
  ] as unknown[],
  gastoPlan = [] as unknown[],
} = {}) {
  estado.responder = (ll: Llamada): Respuesta => {
    if (ll.nombre === 'perfiles') return { data: PERFIL, error: null };
    if (ll.nombre === 'cuentas') {
      return { data: [{ id: 'c1', nombre: 'BBVA', fecha_inicial: '2026-08-01', saldo_inicial: '1000.00' }], error: null };
    }
    if (ll.nombre === 'v_saldos') return { data: [], error: null };
    if (ll.nombre === 'categorias') return { data: categorias, error: null };
    if (ll.nombre === 'objetivos') {
      return { data: ll.cadena.some(([m]) => m === 'insert' || m === 'update') ? null : objetivos, error: null };
    }
    if (ll.nombre === 'resumen_periodo' && gastoHoy !== null) {
      return { data: [{ ingresos: '1508.00', gastos_netos: gastoHoy, balance: '0.00', ahorro_pct: null }], error: null };
    }
    if (ll.nombre === 'movimientos' && ll.cadena.some(([m, a]) => m === 'in' && a[0] === 'categoria_id')) return { data: movimientos, error: null };
    if (ll.nombre === 'gasto_por_categoria') return { data: gastoPlan, error: null };
    if (ll.nombre === 'analisis_mensuales') {
      const esDetalle = ll.cadena.some(([m]) => m === 'maybeSingle');
      return { data: esDetalle ? detalle : filas, error: null };
    }
    return { data: [], error: null };
  };
}

function montarDetalle(mes = '2026-09') {
  return renderConApp(
    <Routes>
      <Route path="/analisis/:mes" element={<PaginaAnalisisMes />} />
    </Routes>,
    { sesion: sesionFalsa(), ruta: `/analisis/${mes}` },
  );
}

beforeEach(() => {
  reiniciar();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Entrada a Análisis', () => {
  it('«Análisis» abre directamente el último mes cerrado', async () => {
    servir();
    renderConApp(
      <Routes>
        <Route path="/analisis" element={<PaginaAnalisis />} />
        <Route path="/analisis/:mes" element={<PaginaAnalisisMes />} />
      </Routes>,
      { sesion: sesionFalsa(), ruta: '/analisis' },
    );
    expect(await screen.findByTestId('tarjeta-resultado')).toBeInTheDocument();
    expect(screen.getByTestId('mes-seleccionado')).toHaveTextContent('Septiembre de 2026');
  });

  it('el selector de mes no avanza a meses sin análisis disponible (el mes en curso)', async () => {
    servir();
    montarDetalle();
    await screen.findByTestId('tarjeta-resultado');
    expect(screen.getByRole('heading', { level: 1, name: 'Análisis' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeDisabled();
  });
});

describe('Detalle del análisis', () => {
  it('qué cambió: la causa decidida en código (frase de la IA solo si la nombra), color de hoy y «Ver todas»', async () => {
    servir({ categorias: [{ ...CATEGORIAS[0], color: '#c2885a' }, CATEGORIAS[1]] });
    montarDetalle();
    const bloque = await screen.findByTestId('que-cambio');
    expect(within(bloque).getByRole('heading', { name: 'Qué cambió frente a agosto' })).toBeInTheDocument();
    const filas = within(bloque).getAllByTestId('cambio-categoria');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('Restaurantes+100,00 €');
    expect(filas[1]).toHaveTextContent('Ocio-20,00 €');
    // Texto de la IA (nombra la causa), sin interpretar HTML; sin frase, la app redacta la causa.
    expect(await within(filas[0] as HTMLElement).findByText(/Más cenas fuera, como Casa Pepe. <script>/)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(within(filas[1] as HTMLElement).getByText('En agosto hubo un gasto de 15,00 € en Cines Verdi.')).toBeInTheDocument();
    await waitFor(() => expect(filas[0]?.querySelector('[aria-hidden="true"]')).toHaveStyle({ backgroundColor: '#c2885a' }));
    expect(within(bloque).getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/estadisticas?mes=2026-09');
  });

  it('resultado, objetivos del mes y patrimonio con las cifras del análisis', async () => {
    servir();
    montarDetalle();
    const resultado = await screen.findByTestId('tarjeta-resultado');
    expect(within(resultado).getByText('Te quedaron en septiembre')).toBeInTheDocument();
    expect(screen.getByTestId('balance-mes')).toHaveTextContent('+339,72 €');
    // 339,72 − 229,60 = 110,12 € más que el mes anterior.
    expect(screen.getByTestId('frase-resultado')).toHaveTextContent(
      'Ahorraste el 22,5 % de tus ingresos. Tu balance mejoró 110,12 € frente a agosto.',
    );
    expect(within(resultado).getByText('1.168,28 €')).toBeInTheDocument();
    expect(within(resultado).getByText('1.508,00 €')).toBeInTheDocument();

    const objetivos = screen.getByTestId('objetivos-mes');
    expect(within(objetivos).getByText('1 de 2')).toBeInTheDocument();
    expect(within(objetivos).getByText('Superado')).toBeInTheDocument();
    expect(within(objetivos).getByText('Cumplido')).toBeInTheDocument();

    expect(within(screen.getByTestId('linea-patrimonio')).getAllByText('+367,16 €').length).toBeGreaterThan(0);
    expect(screen.getByText(/^Generado el 1 oct./)).toBeInTheDocument();
    expect(screen.queryByTestId('aviso-cambios')).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('mes sin ingresos: sin porcentaje y el balance en rojo', async () => {
    const datos = { ...DATOS, resumen: { ...RESUMEN, ingresos: '0.00', balance: '-1168.28', ahorro_pct: null } };
    servir({ detalle: { ...FILA, datos, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByTestId('frase-resultado')).toHaveTextContent('Este mes no tuviste ingresos.');
    expect(screen.getByTestId('balance-mes')).toHaveClass('text-negativo');
    expect(screen.getByTestId('frase-resultado')).not.toHaveTextContent('%');
  });

  it('aviso solo si el gasto neto de hoy difiere del guardado, con los dos importes', async () => {
    servir({ gastoHoy: '1100.00' });
    montarDetalle();
    const aviso = await screen.findByTestId('aviso-cambios');
    expect(aviso).toHaveTextContent('Tus movimientos de septiembre han cambiado. El gasto era de 1.168,28 € y ahora es de 1.100,00 €.');
    expect(within(aviso).getByRole('button', { name: 'Regenerar (1 disponible)' })).toBeInTheDocument();
  });

  it('aviso de mes incompleto', async () => {
    servir({ detalle: { ...FILA, mes_incompleto: true, datos: { ...DATOS, mes_incompleto: true }, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByRole('note')).toHaveTextContent('Mes incompleto');
  });

  it('contenido inválido → error genérico, sin romper', async () => {
    servir({ detalle: { ...FILA, datos: DATOS, contenido: { resumen: 42, destacados: 'x' } } });
    montarDetalle();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido mostrar este análisis.');
    expect(screen.queryByText('Lo más destacado')).not.toBeInTheDocument();
  });

  it('datos con importes como números → error genérico', async () => {
    servir({ detalle: { ...FILA, datos: { ...DATOS, resumen: { ...RESUMEN, balance: 339.72 } }, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido mostrar este análisis.');
  });

  it('Regenerar: llama a la Edge Function con el mes y traduce el 429', async () => {
    servir();
    estado.invoke.mockResolvedValue({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'limite_regeneracion' }), { status: 429 }),
      },
    });
    montarDetalle();
    const boton = await screen.findByRole('button', { name: 'Regenerar (1 disponible)' });
    expect(boton).toBeEnabled();
    await userEvent.click(boton);
    expect(estado.invoke).toHaveBeenCalledWith('analisis-mensual', { body: { mes: '2026-09-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya regeneraste este análisis. Solo se puede una vez.');
    expect(screen.queryByText(/non-2xx/)).not.toBeInTheDocument();
  });

  it('error de red al regenerar → mensaje amable', async () => {
    servir();
    estado.invoke.mockRejectedValue(new TypeError('Failed to fetch'));
    montarDetalle();
    await userEvent.click(await screen.findByRole('button', { name: 'Regenerar (1 disponible)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.');
  });

  it('ya regenerado: solo el texto «Ya regeneraste este análisis», sin botón desactivado', async () => {
    servir({ detalle: { ...FILA, regeneraciones: 1, datos: DATOS, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByTestId('regeneracion-agotada')).toHaveTextContent('Ya regeneraste este análisis.');
    expect(screen.queryByRole('button', { name: /Regenerar/ })).not.toBeInTheDocument();
  });

  it('estado error con intentos < 3 → «Reintentar» (no consume) y no «Regenerar»', async () => {
    servir({ detalle: { ...FILA, estado: 'error', intentos: 1, datos: null, contenido: null } });
    estado.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    montarDetalle();
    expect(await screen.findByText('No se pudo generar este análisis.')).toBeInTheDocument();
    expect(screen.getByText('No gasta tu regeneración.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Regenerar/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(estado.invoke).toHaveBeenCalledWith('analisis-mensual', { body: { mes: '2026-09-01' } });
  });

  it('estado error sin reintentos (3 intentos): sin botón', async () => {
    servir({ detalle: { ...FILA, estado: 'error', intentos: 3, datos: null, contenido: null } });
    montarDetalle();
    expect(await screen.findByText(/tras varios intentos/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reintentar|Regenerar/ })).not.toBeInTheDocument();
  });

  it('429 limite_reintentos → mensaje amable', async () => {
    servir({ detalle: { ...FILA, estado: 'error', intentos: 2, datos: null, contenido: null } });
    estado.invoke.mockResolvedValue(http(429, 'limite_reintentos'));
    montarDetalle();
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no quedan reintentos para este análisis.');
    expect(screen.queryByText(/non-2xx/)).not.toBeInTheDocument();
  });

  it('generando atascado (> 15 min sin cambios) → «Reintentar»; 409 en_curso → mensaje amable', async () => {
    servir({ detalle: { ...FILA, estado: 'generando', updated_at: '2026-10-19T09:40:00Z', datos: null, contenido: null } });
    estado.invoke.mockResolvedValue(http(409, 'en_curso'));
    montarDetalle();
    expect(await screen.findByText('La generación se ha quedado parada. Puedes volver a intentarlo.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu análisis ya se está generando.');
  });

  it('generando reciente (< 15 min) → espera, sin botón', async () => {
    servir({ detalle: { ...FILA, estado: 'pendiente', updated_at: '2026-10-19T09:50:00Z', datos: null, contenido: null } });
    montarDetalle();
    expect(await screen.findByText('Generando tu análisis… Puede tardar un minuto.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('análisis antiguos (versión 1) se abren sin frases ni plan', async () => {
    servir({ detalle: { ...FILA, datos: DATOS, contenido: CONTENIDO_V1 } });
    montarDetalle();
    expect(await screen.findByTestId('tarjeta-resultado')).toBeInTheDocument();
    expect(screen.queryByText('Agosto fue tranquilo.')).not.toBeInTheDocument();
    // Sin propuestas de la IA: el plan del mes en curso solo admite objetivos propios.
    const plan = screen.getByTestId('plan-mes');
    expect(within(plan).queryAllByTestId('objetivo-plan')).toHaveLength(0);
    expect(within(plan).getByRole('button', { name: 'Añadir objetivo propio' })).toBeInTheDocument();
    // Sin regenerar, también la causa en código: Casa Pepe explica la subida de Restaurantes.
    expect(await within(screen.getByTestId('que-cambio')).findByText('Este mes hubo un gasto de 80,00 € en Casa Pepe.')).toBeInTheDocument();
  });

  it('qué cambió sin causa: «De X a Y, con N compras frente a M»; la frase de la IA no vale si no la nombra', async () => {
    const movimientos = [
      { categoria_id: 'k1', concepto: 'Cena', comercio: 'Casa Pepe', importe: '40.00', fecha: '2026-09-10' },
      { categoria_id: 'k1', concepto: 'Cena', comercio: 'Bar Luis', importe: '40.00', fecha: '2026-09-12' },
      { categoria_id: 'k1', concepto: 'Cena', comercio: 'Bar Luis', importe: '30.00', fecha: '2026-08-12' },
      // Ocio: el mayor de agosto se repite en septiembre, así que no es la causa.
      { categoria_id: 'k2', concepto: 'Cine', comercio: 'Cines Verdi', importe: '15.00', fecha: '2026-08-20' },
      { categoria_id: 'k2', concepto: 'Cine', comercio: 'Cines Verdi', importe: '8.00', fecha: '2026-09-20' },
    ];
    servir({ movimientos });
    montarDetalle();
    const filas = await screen.findAllByTestId('cambio-categoria');
    expect(await within(filas[0] as HTMLElement).findByText('De 1.058,28 € a 1.158,28 €, con 2 compras frente a 1.')).toBeInTheDocument();
    expect(within(filas[1] as HTMLElement).getByText('De 60,00 € a 40,00 €, con 1 compra frente a 1.')).toBeInTheDocument();
    expect(screen.queryByText(/Más cenas fuera/)).not.toBeInTheDocument();
  });

  it('balance negativo: cuánto se gastó de más, sin tasa de ahorro', async () => {
    // Inventado: 100,00 € de ingresos y 350,00 € de gastos netos.
    const resumen = { ...RESUMEN, ingresos: '100.00', gastos: '350.00', devoluciones: '0.00', gastos_netos: '350.00', balance: '-250.00', ahorro_pct: '-250.0000' };
    servir({ detalle: { ...FILA, datos: { ...DATOS, resumen }, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByText('Te faltaron en septiembre')).toBeInTheDocument();
    // El exceso va bajo su tramo, en la barra de gastos; ya no hay frase de «gastaste de más».
    expect(screen.getByTestId('exceso-resultado')).toHaveTextContent('250,00 € de más');
    expect(screen.queryByTestId('sobrante-resultado')).not.toBeInTheDocument();
    expect(screen.getByTestId('frase-resultado')).not.toHaveTextContent(/%|más de lo que ingresaste/);
  });

  it('plan (punto 3): cada límite muestra lo que llevas este mes y «Ya superado» si pasa del límite', async () => {
    servir({ gastoPlan: [{ categoria_id: 'k1', nombre: 'Restaurantes', color: '#ff8a3d', gasto: '320.00' }] });
    montarDetalle();
    const plan = await screen.findByTestId('plan-mes');
    const [restaurantes] = await within(plan).findAllByTestId('objetivo-plan');
    expect(await within(restaurantes as HTMLElement).findByTestId('llevas-plan')).toHaveTextContent('Llevas 320,00 €');
    expect(within(restaurantes as HTMLElement).getByTestId('ya-superado')).toHaveTextContent('Ya superado.');
    // Al subir el límite por encima de lo gastado, deja de estar superado.
    for (let i = 0; i < 5; i++) await userEvent.click(within(restaurantes as HTMLElement).getByRole('button', { name: /^Subir 5 €/ }));
    expect(within(restaurantes as HTMLElement).queryByTestId('ya-superado')).not.toBeInTheDocument();
  });

  it('sin mes anterior: sin comparación ni «Qué cambió»', async () => {
    servir({ detalle: { ...FILA, datos: { ...DATOS, resumen_mes_anterior: null, comparativa_categorias: [] }, contenido: CONTENIDO } });
    montarDetalle();
    expect(await screen.findByTestId('frase-resultado')).toHaveTextContent(/^Ahorraste el 22,5 % de tus ingresos.$/);
    expect(within(screen.getByTestId('que-cambio')).getByText('No hay un mes anterior completo con el que comparar.')).toBeInTheDocument();
  });

  it('patrimonio: saldos iniciales de cuentas nuevas y devoluciones desplazadas solo si no son 0', async () => {
    servir();
    const { unmount } = montarDetalle();
    const linea0 = await screen.findByTestId('linea-patrimonio');
    expect(within(linea0).queryByText('Devoluciones desplazadas')).not.toBeInTheDocument();
    unmount();

    const variacion = { ...DATOS.variacion, saldos_iniciales: '1013.42', devoluciones_desplazadas: '-20.00', variacion: '347.16', base: 'partida' };
    servir({ detalle: { ...FILA, datos: { ...DATOS, variacion }, contenido: CONTENIDO } });
    montarDetalle();
    const linea = await screen.findByTestId('linea-patrimonio');
    expect(within(linea).getByText('Devoluciones desplazadas')).toBeInTheDocument();
    expect(within(linea).getByText(/diste de alta cuentas con 1\.013,42 €/)).toBeInTheDocument();
  });

  it('plan: − / + y «Aceptar» crea el objetivo marcado para el mes siguiente', async () => {
    servir();
    montarDetalle();
    const plan = await screen.findByTestId('plan-mes');
    expect(within(plan).getByRole('heading', { name: 'Tu plan para octubre' })).toBeInTheDocument();
    const [limite] = within(plan).getAllByTestId('objetivo-plan');
    expect(limite).toHaveTextContent('En septiembre gastaste 1.158,28 €.');
    await userEvent.click(await within(limite as HTMLElement).findByRole('button', { name: /^Subir 5 €/ }));
    await userEvent.click(within(limite as HTMLElement).getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(estado.llamadas.some((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'insert'))).toBe(true));
    const insert = estado.llamadas.find((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'insert'));
    expect(insert?.cadena.find(([m]) => m === 'insert')?.[1][0]).toEqual({
      tipo: 'limite_categoria',
      categoria_id: 'k1',
      importe: '305.00',
      mes_plan: '2026-10-01',
    });
  });

  it('plan: si ya hay un límite activo de esa categoría, se actualiza (sin duplicarlo)', async () => {
    servir({ objetivos: [{ id: 'o1', tipo: 'limite_categoria', categoria_id: 'k1', importe: '200.00', mes_plan: null }] });
    montarDetalle();
    const plan = await screen.findByTestId('plan-mes');
    const [limite] = within(plan).getAllByTestId('objetivo-plan');
    await within(limite as HTMLElement).findByRole('button', { name: 'Aceptar' });
    await userEvent.click(within(limite as HTMLElement).getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(estado.llamadas.some((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'update'))).toBe(true));
    expect(estado.llamadas.some((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'insert'))).toBe(false);
  });

  it('plan de un análisis antiguo sin nada aceptado: tarjeta compacta de solo lectura', async () => {
    const datos = { ...DATOS, mes: '2026-08-01' };
    servir({ detalle: { ...FILA, mes: '2026-08-01', datos, contenido: CONTENIDO } });
    montarDetalle('2026-08');
    const plan = await screen.findByTestId('plan-mes');
    expect(within(plan).getByRole('heading', { name: 'Tu plan para septiembre' })).toBeInTheDocument();
    expect(within(plan).getByText('No aceptaste ningún objetivo.')).toBeInTheDocument();
    expect(within(plan).queryAllByTestId('objetivo-plan')).toHaveLength(0);
    expect(within(plan).queryByRole('button')).not.toBeInTheDocument();
    expect(within(plan).getByRole('link', { name: 'Ir al plan actual' })).toHaveAttribute('href', '/analisis/2026-09');
  });

  it('último mes cerrado sin análisis: el plan del mes en curso admite objetivos propios', async () => {
    servir({ detalle: null, objetivos: [{ id: 'o1', tipo: 'limite_categoria', categoria_id: 'k2', importe: '80.00', mes_plan: null }] });
    montarDetalle('2026-09');
    expect(await screen.findByRole('button', { name: 'Generar análisis' })).toBeInTheDocument();
    const plan = await screen.findByTestId('plan-mes');
    expect(within(plan).getByRole('heading', { name: 'Tu plan para octubre' })).toBeInTheDocument();
    await userEvent.click(within(plan).getByRole('button', { name: 'Añadir objetivo propio' }));
    await userEvent.selectOptions(within(plan).getByRole('combobox', { name: 'Categoría' }), 'k2');
    await userEvent.type(within(plan).getByRole('textbox', { name: 'Límite al mes' }), '60');
    await userEvent.click(within(plan).getByRole('button', { name: 'Guardar' }));
    // Ocio ya tenía un límite activo: se actualiza y entra en el plan, sin duplicarlo.
    await waitFor(() => expect(estado.llamadas.some((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'update'))).toBe(true));
    const update = estado.llamadas.find((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'update'));
    expect(update?.cadena.find(([m]) => m === 'update')?.[1][0]).toEqual({ importe: '60.00', mes_plan: '2026-10-01' });
    expect(estado.llamadas.some((l) => l.nombre === 'objetivos' && l.cadena.some(([m]) => m === 'insert'))).toBe(false);
  });

  it('un mes cerrado anterior sin análisis no muestra el plan', async () => {
    servir({ detalle: null });
    montarDetalle('2026-08');
    expect(await screen.findByRole('button', { name: 'Generar análisis' })).toBeInTheDocument();
    expect(screen.queryByTestId('plan-mes')).not.toBeInTheDocument();
  });

  it('pendiente: sondea la fila hasta que está lista', async () => {
    let llamadasDetalle = 0;
    estado.responder = (ll: Llamada): Respuesta => {
      if (ll.nombre === 'perfiles') return { data: PERFIL, error: null };
      if (ll.nombre === 'analisis_mensuales' && ll.cadena.some(([m]) => m === 'maybeSingle')) {
        llamadasDetalle++;
        return {
          data: llamadasDetalle < 2 ? { ...FILA, estado: 'generando', updated_at: '2026-10-19T09:59:00Z' } : { ...FILA, datos: DATOS, contenido: CONTENIDO },
          error: null,
        };
      }
      return { data: [], error: null };
    };
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-19T10:00:00Z'));
    montarDetalle();
    expect(await screen.findByText('Generando tu análisis… Puede tardar un minuto.')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(5_100);
    await waitFor(() => expect(screen.getByTestId('tarjeta-resultado')).toBeInTheDocument());
  });

  it('mes en curso sin fila: se genera el día 1 del mes siguiente', async () => {
    servir({ detalle: null });
    montarDetalle('2026-10');
    expect(await screen.findByText('El análisis de este mes se genera el 1/11.')).toBeInTheDocument();
  });

  it('mes cerrado sin fila: «Generar análisis»', async () => {
    servir({ detalle: null });
    montarDetalle('2026-08');
    expect(await screen.findByRole('button', { name: 'Generar análisis' })).toBeInTheDocument();
  });
});
