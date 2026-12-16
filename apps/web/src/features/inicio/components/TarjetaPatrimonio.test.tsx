import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { TarjetaPatrimonio } from './TarjetaPatrimonio';

const tarjeta = (titulo: string) => {
  const section = screen.getByRole('heading', { name: titulo }).closest('section');
  if (!section) throw new Error('sin tarjeta');
  return section;
};

describe('TarjetaPatrimonio', () => {
  it('mes en curso: patrimonio a hoy, centrado, con la diferencia en euros y el % (base > 0)', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-10-19" mes="2026-10-19" patrimonioHoy="2458.32" patrimonioAnterior="1975.00" />);
    const patrimonio = tarjeta('Patrimonio a 19/10/2026');
    expect(within(patrimonio).getByTestId('patrimonio-valor')).toHaveTextContent(/^2\.458,32\s€$/);
    expect(patrimonio).toHaveClass('items-center', 'text-center');
    expect(within(patrimonio).getByText(/^\+483,32\s€ \(\+24,5\s%\) frente al 19 de septiembre$/)).toBeInTheDocument();
    // Las fechas comparadas no se ven en una línea: están en el (i). Solo se ve el mes de la base.
    expect(patrimonio.textContent).not.toMatch(/19\/09\/2026 frente a/);
    const ayuda = within(patrimonio).getByRole('tooltip');
    expect(ayuda).toHaveTextContent('Compara tu patrimonio de hoy, 19/10/2026, con el del 19/09/2026');
    expect(ayuda).toHaveTextContent('el mismo día del mes anterior (o su último día, si ese mes es más corto)');
    expect(within(patrimonio).getByRole('button', { name: 'Qué significa esta cifra' })).toBeInTheDocument();
  });

  it('patrimonio que baja: flecha y cifra en rojo', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-10-19" mes="2026-10-19" patrimonioHoy="1000.00" patrimonioAnterior="1200.00" />);
    const diferencia = within(tarjeta('Patrimonio a 19/10/2026')).getByText(/^-200,00\s€ \(-16,7\s%\) frente al 19 de septiembre$/);
    expect(diferencia.parentElement).toHaveClass('text-negativo');
  });

  it('mes cerrado: el (i) dice las dos fechas (cierre frente a cierre) y explica las dos reglas', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-10-19" mes="2026-09-01" patrimonioHoy="2327.44" patrimonioAnterior="2000.00" />);
    const patrimonio = tarjeta('Patrimonio a 30/09/2026');
    expect(within(patrimonio).getByText(/^\+327,44\s€ \(\+16,4\s%\) frente al 31 de agosto$/)).toBeInTheDocument();
    const ayuda = within(patrimonio).getByRole('tooltip');
    // Sección 7: en un mes cerrado la base es el cierre del mes anterior (31/08), no d′ (30/08).
    expect(ayuda).toHaveTextContent('al cierre del 30/09/2026 con el del cierre del mes anterior, el 31/08/2026');
    expect(ayuda).toHaveTextContent('en el mes en curso, el patrimonio de hoy con el del mismo día del mes anterior');
    // El (i) explica por qué esta cifra no es el balance del mes (auditoría F10).
    expect(ayuda).toHaveTextContent('No es el balance del mes');
    expect(patrimonio.textContent?.replace(ayuda.textContent ?? '', '')).not.toMatch(/31\/08\/2026/);
  });

  it('mes cerrado de 31 días: la base es el último día del mes anterior (sección 11)', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-11-05" mes="2026-10-01" patrimonioHoy="1000.00" patrimonioAnterior="1000.00" />);
    expect(within(tarjeta('Patrimonio a 31/10/2026')).getByRole('tooltip')).toHaveTextContent('el 30/09/2026');
  });

  it('sin patrimonio en la fecha base: «Sin datos del mes anterior»', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-10-19" mes="2026-10-19" patrimonioHoy="1000.00" patrimonioAnterior={null} />);
    expect(within(tarjeta('Patrimonio a 19/10/2026')).getByText('Sin datos del mes anterior')).toBeInTheDocument();
  });
});

describe('TarjetaPatrimonio · cuenta demo (sección 7, tarjeta de patrimonio de Inicio)', () => {
  it.each([
    ['septiembre (cerrado)', '2026-09-01', '19510.96', '17581.42', 'Patrimonio a 30/09/2026', /^\+1\.929,54\s€ \(\+11,0\s%\) frente al 31 de agosto$/, ['30/09/2026', '31/08/2026']],
    ['octubre (cerrado)', '2026-10-01', '17924.84', '19510.96', 'Patrimonio a 31/10/2026', /^-1\.586,12\s€ \(-8,1\s%\) frente al 30 de septiembre$/, ['31/10/2026', '30/09/2026']],
    ['noviembre (en curso, hoy 30/11)', '2026-11-01', '18527.18', '17897.40', 'Patrimonio a 30/11/2026', /^\+629,78\s€ \(\+3,5\s%\) frente al 30 de octubre$/, ['30/11/2026', '30/10/2026']],
  ])('%s: diferencia exacta y las dos fechas en el (i)', (_caso, mes, actual, anterior, titulo, diferencia, fechas) => {
    renderConApp(<TarjetaPatrimonio hoy="2026-11-30" mes={mes} patrimonioHoy={actual} patrimonioAnterior={anterior} />);
    const patrimonio = tarjeta(titulo);
    expect(within(patrimonio).getByText(diferencia)).toBeInTheDocument();
    for (const f of fechas) expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent(f);
  });

  it('marzo en curso tras febrero: 31/03 frente a 28/02', () => {
    renderConApp(<TarjetaPatrimonio hoy="2027-03-31" mes="2027-03-31" patrimonioHoy="1250.50" patrimonioAnterior="1000.00" />);
    expect(within(tarjeta('Patrimonio a 31/03/2027')).getByRole('tooltip')).toHaveTextContent('31/03/2027, con el del 28/02/2027');
  });

  it('junio (primer mes, sin patrimonio a 31/05): sin comparación y sin citar una fecha sin datos (B-04)', () => {
    renderConApp(<TarjetaPatrimonio hoy="2026-11-30" mes="2026-06-01" patrimonioHoy="18290.60" patrimonioAnterior={null} />);
    const patrimonio = tarjeta('Patrimonio a 30/06/2026');
    expect(within(patrimonio).getByText('Sin datos del mes anterior')).toBeInTheDocument();
    expect(patrimonio.textContent).not.toContain('/05/2026');
    expect(within(patrimonio).getByRole('tooltip')).toHaveTextContent('Tu patrimonio al cierre del 30/06/2026.');
  });

  it('en inglés y en catalán el (i) también dice las dos fechas', () => {
    const props = { hoy: '2026-11-30', mes: '2026-09-01', patrimonioHoy: '19510.96', patrimonioAnterior: '17581.42' };
    const { unmount } = renderConApp(<TarjetaPatrimonio {...props} />, { idioma: 'en' });
    expect(screen.getByRole('tooltip')).toHaveTextContent('close of 30/09/2026 with the close of the previous month, 31/08/2026');
    unmount();
    renderConApp(<TarjetaPatrimonio {...props} />, { idioma: 'ca' });
    expect(screen.getByRole('tooltip')).toHaveTextContent('tancament del 30/09/2026 amb el del tancament del mes anterior, el 31/08/2026');
  });
});
