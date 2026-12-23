import { useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderConApp } from '@/test/render';
import { filtrarCategorias, SelectorCategoria, type OpcionCategoria } from './SelectorCategoria';

const OPCIONES: OpcionCategoria[] = [
  { id: 't', nombre: 'Transporte', clave: 'transporte' },
  { id: 's', nombre: 'Supermercado', clave: 'supermercado' },
  { id: 'o', nombre: 'Otros gastos', clave: 'otros_gastos' },
  { id: 'v', nombre: 'Vivienda', clave: null },
  { id: 'f', nombre: 'Salud y farmacia', clave: null },
  { id: 'te', nombre: 'Tecnología', clave: null },
  { id: 'c', nombre: 'Cuidado personal, peluquería y estética', clave: null },
];

function Probar({ modo, inicial = '' }: { modo: 'popover' | 'hoja'; inicial?: string }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <SelectorCategoria etiqueta="Categoría" opciones={OPCIONES} valor={valor} onChange={setValor} modo={modo} />
      <button type="button">fuera</button>
    </>
  );
}

const nombres = () => screen.getAllByRole('option').map((o) => o.textContent);

describe('filtrarCategorias', () => {
  it('sin mayúsculas ni acentos: «farm», «FARMACIA» y «salud» encuentran «Salud y farmacia»; «tecnologia» encuentra «Tecnología»', () => {
    for (const q of ['farm', 'FARMACIA', 'salud', 'Salud Y']) expect(filtrarCategorias(OPCIONES, q).map((o) => o.id)).toEqual(['f']);
    expect(filtrarCategorias(OPCIONES, 'tecnologia').map((o) => o.id)).toEqual(['te']);
    expect(filtrarCategorias(OPCIONES, 'ESTÉTICA').map((o) => o.id)).toEqual(['c']);
    expect(filtrarCategorias(OPCIONES, '').map((o) => o.id)).toEqual(OPCIONES.map((o) => o.id));
  });
});

describe('SelectorCategoria · popover (escritorio)', () => {
  it('disparador: «Elige una categoría», combobox/listbox con aria-expanded y aria-controls; mismo orden de categorías', async () => {
    renderConApp(<Probar modo="popover" />);
    const disparador = screen.getByTestId('disparador-categoria');
    expect(disparador).toHaveTextContent('Elige una categoría');
    expect(disparador).toHaveAttribute('aria-haspopup', 'listbox');
    expect(disparador).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(disparador);
    expect(disparador).toHaveAttribute('aria-expanded', 'true');
    expect(disparador).toHaveClass('border-acento');
    const lista = screen.getByRole('listbox');
    expect(disparador).toHaveAttribute('aria-controls', lista.id);
    expect(nombres()).toEqual(OPCIONES.map((o) => o.nombre));
    const buscar = screen.getByRole('combobox');
    expect(buscar).toHaveFocus();
    expect(buscar).toHaveAttribute('aria-controls', lista.id);
    expect(buscar).toHaveAttribute('placeholder', 'Buscar categoría…');
  });

  it('teclado: flechas, Home/End y Enter eligen (aria-activedescendant); el foco vuelve al disparador', async () => {
    renderConApp(<Probar modo="popover" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    const buscar = screen.getByRole('combobox');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-o$/);
    await userEvent.keyboard('{End}');
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-c$/);
    await userEvent.keyboard('{Home}{ArrowDown}{ArrowUp}{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    const disparador = screen.getByTestId('disparador-categoria');
    expect(disparador).toHaveTextContent('Supermercado');
    expect(disparador).toHaveFocus();
  });

  it('un puntero quieto no pisa la navegación con teclado (mouseenter / mousemove sin movimiento)', async () => {
    renderConApp(<Probar modo="popover" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    const buscar = screen.getByRole('combobox');
    const op = (nombre: string) => screen.getByRole('option', { name: nombre });
    // El ratón llega de verdad a «Supermercado»: se activa.
    fireEvent.mouseMove(op('Supermercado'), { clientX: 40, clientY: 120 });
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-s$/);
    // Fin con el teclado: la lista se desplaza bajo el puntero quieto y el navegador lanza
    // mouseenter/mousemove con las MISMAS coordenadas sobre otra opción: la activa no cambia.
    await userEvent.keyboard('{End}');
    fireEvent.mouseEnter(op('Vivienda'));
    fireEvent.mouseMove(op('Vivienda'), { clientX: 40, clientY: 120 });
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-c$/);
    await userEvent.keyboard('{Home}');
    fireEvent.mouseMove(op('Otros gastos'), { clientX: 40, clientY: 120 });
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-t$/);
    // Un movimiento real del ratón vuelve a mandar.
    fireEvent.mouseMove(op('Otros gastos'), { clientX: 44, clientY: 126 });
    expect(buscar.getAttribute('aria-activedescendant')).toMatch(/-op-o$/);
  });

  it('la elegida sale marcada (aria-selected y ✓ en acento)', async () => {
    renderConApp(<Probar modo="popover" inicial="f" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    const elegida = screen.getByRole('option', { name: 'Salud y farmacia' });
    expect(elegida).toHaveAttribute('aria-selected', 'true');
    expect(elegida.querySelector('svg.text-acento')).not.toBeNull();
    expect(screen.getByRole('option', { name: 'Vivienda' })).toHaveAttribute('aria-selected', 'false');
  });

  it('búsqueda sin resultados: «Sin resultados»', async () => {
    renderConApp(<Probar modo="popover" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    await userEvent.type(screen.getByRole('combobox'), 'zzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Sin resultados')).toBeInTheDocument();
  });

  it('Escape cierra solo el selector (no llega a document) y un clic fuera también cierra', async () => {
    let llegoADocument = false;
    const espia = (e: KeyboardEvent) => {
      if (e.key === 'Escape') llegoADocument = true;
    };
    document.addEventListener('keydown', espia);
    renderConApp(<Probar modo="popover" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(llegoADocument).toBe(false);
    expect(screen.getByTestId('disparador-categoria')).toHaveFocus();
    document.removeEventListener('keydown', espia);

    await userEvent.click(screen.getByTestId('disparador-categoria'));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'fuera' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('SelectorCategoria · hoja (móvil)', () => {
  it('hoja con «Elegir categoría» y ✕; el foco entra en la hoja, NO en el buscador (sin teclado); la ✕ cierra y devuelve el foco', async () => {
    renderConApp(<Probar modo="hoja" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    const hoja = screen.getByRole('dialog', { name: 'Elegir categoría' });
    expect(hoja).toHaveAttribute('aria-modal', 'true');
    expect(hoja).toHaveFocus();
    expect(within(hoja).getByRole('combobox')).not.toHaveFocus();
    // Los nombres largos se parten (sin truncar).
    expect(within(hoja).getByRole('option', { name: 'Cuidado personal, peluquería y estética' }).querySelector('span')).not.toHaveClass('truncate');
    await userEvent.click(within(hoja).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('disparador-categoria')).toHaveFocus();
  });

  it('el foco queda atrapado en la hoja (Tab desde el último vuelve al primero) y Escape la cierra sin llegar a document', async () => {
    let llegoADocument = false;
    const espia = (e: KeyboardEvent) => {
      if (e.key === 'Escape') llegoADocument = true;
    };
    document.addEventListener('keydown', espia);
    renderConApp(<Probar modo="hoja" />);
    await userEvent.click(screen.getByTestId('disparador-categoria'));
    const hoja = screen.getByRole('dialog', { name: 'Elegir categoría' });
    const cerrar = within(hoja).getByRole('button', { name: 'Cerrar' });
    const buscar = within(hoja).getByRole('combobox');
    buscar.focus();
    await userEvent.tab();
    expect(hoja).toContainElement(document.activeElement as HTMLElement);
    cerrar.focus();
    await userEvent.tab({ shift: true });
    expect(hoja).toContainElement(document.activeElement as HTMLElement);
    buscar.focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(llegoADocument).toBe(false);
    document.removeEventListener('keydown', espia);
  });
});

describe('SelectorCategoria · alto de la hoja (móvil)', () => {
  const alto = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  const vv = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const pantalla = (h: number, visible?: { height: number; offsetTop: number }) => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: visible === undefined ? undefined : { ...visible, addEventListener: () => undefined, removeEventListener: () => undefined },
    });
  };
  const restaurar = () => {
    if (alto) Object.defineProperty(window, 'innerHeight', alto);
    if (vv) Object.defineProperty(window, 'visualViewport', vv);
    else Reflect.deleteProperty(window, 'visualViewport');
  };

  it('390x740: hasta el 85 % del alto visible, aunque el disparador esté abajo (no hereda el panel de detrás)', async () => {
    pantalla(740);
    try {
      renderConApp(<Probar modo="hoja" />);
      const disparador = screen.getByTestId('disparador-categoria');
      // El disparador, muy abajo (como en «Nuevo objetivo» abierto desde abajo).
      disparador.getBoundingClientRect = () => ({ top: 660, bottom: 704, left: 0, right: 390, width: 390, height: 44, x: 0, y: 660 }) as DOMRect;
      await userEvent.click(disparador);
      const hoja = screen.getByRole('dialog', { name: 'Elegir categoría' });
      expect(hoja.style.maxHeight).toBe(`${Math.round(740 * 0.85)}px`);
      // Es un máximo: crece con el contenido (sin alto fijo) y la lista solo hace scroll al llegar.
      expect(hoja.style.height).toBe('');
      expect(within(hoja).getAllByRole('option')).toHaveLength(OPCIONES.length);
    } finally {
      restaurar();
    }
  });

  it('con el teclado abierto se mide y se coloca sobre la zona visible', async () => {
    pantalla(740, { height: 400, offsetTop: 0 });
    try {
      renderConApp(<Probar modo="hoja" />);
      await userEvent.click(screen.getByTestId('disparador-categoria'));
      const hoja = screen.getByRole('dialog', { name: 'Elegir categoría' });
      expect(hoja.style.maxHeight).toBe(`${Math.round(400 * 0.85)}px`);
      expect((hoja.parentElement as HTMLElement).style.height).toBe('400px');
    } finally {
      restaurar();
    }
  });
});
