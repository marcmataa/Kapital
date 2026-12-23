import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  titulo: ReactNode;
  children: ReactNode;
  /** Pie fijo (botones de acción). */
  pie?: ReactNode;
  /** centro: modal centrado desde `sm`; derecha: panel lateral a toda altura desde `sm`. */
  lado?: 'centro' | 'derecha';
  className?: string;
  /** false: el clic fuera no cierra (formularios largos; se cierra con X, Escape o al terminar). */
  cerrarFuera?: boolean;
  /** Selector del elemento que recibe el foco al abrir (por defecto, el primero enfocable). */
  focoInicial?: string;
}

const SELECTOR_FOCO =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/*
 * Bloqueo del scroll de la página mientras haya alguna hoja abierta. `overflow: hidden` en el body
 * no basta en iOS Safari: se fija el body en su posición actual y, al cerrar la última hoja, se
 * restaura y se vuelve al mismo scroll. Contador por si se abren hojas encadenadas.
 */
let bloqueos = 0;
let guardado: { y: number; estilo: string } | null = null;

export function bloquearScroll(): () => void {
  if (bloqueos === 0) {
    const y = window.scrollY;
    guardado = { y, estilo: document.body.getAttribute('style') ?? '' };
    Object.assign(document.body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
  }
  bloqueos += 1;
  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    bloqueos -= 1;
    if (bloqueos > 0 || guardado === null) return;
    const { y, estilo } = guardado;
    guardado = null;
    if (estilo === '') document.body.removeAttribute('style');
    else document.body.setAttribute('style', estilo);
    if (y !== 0) window.scrollTo(0, y);
  };
}

/*
 * Teclado del móvil: en iOS el teclado no encoge la página, solo la zona visible
 * (`visualViewport`). Mientras lo tapa, la hoja se coloca sobre esa zona y se limita a su alto:
 * el campo enfocado y los botones del pie siguen a la vista.
 */
function suscribirZona(aviso: () => void): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => undefined;
  vv.addEventListener('resize', aviso);
  vv.addEventListener('scroll', aviso);
  return () => {
    vv.removeEventListener('resize', aviso);
    vv.removeEventListener('scroll', aviso);
  };
}
/** 'arriba|alto' de la zona visible si es menor que la ventana (teclado abierto); si no, ''. */
function zonaVisible(): string {
  const vv = window.visualViewport;
  if (!vv || window.innerHeight - vv.height < 1) return '';
  return `${Math.round(vv.offsetTop)}|${Math.round(vv.height)}`;
}

/**
 * Hoja inferior en móvil y modal centrado desde `sm` (solo CSS, sin media queries en JS).
 * Escape y clic fuera cierran; el foco queda atrapado dentro y vuelve al disparador al cerrar.
 */
export function Sheet({ abierto, onCerrar, titulo, children, pie, lado = 'centro', className, cerrarFuera = true, focoInicial }: Props) {
  const t = useT('common');
  const idTitulo = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  const zona = useSyncExternalStore(suscribirZona, zonaVisible, () => '');
  const [arriba, alto] = zona === '' ? [null, null] : zona.split('|').map(Number);

  // Al abrirse o cerrarse el teclado, el campo enfocado vuelve a quedar a la vista.
  useEffect(() => {
    if (zona === '') return;
    const activo = document.activeElement;
    if (activo instanceof HTMLElement && panel.current?.contains(activo)) activo.scrollIntoView({ block: 'nearest' });
  }, [zona]);

  useEffect(() => {
    cerrarRef.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    if (!abierto) return;
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const liberarScroll = bloquearScroll();

    // Con foco pedido, el contenido (un formulario que aún carga) puede tardar: se reintenta un momento.
    let espera: number | undefined;
    const enfocar = (intentos: number) => {
      const pedido = focoInicial === undefined ? null : panel.current?.querySelector<HTMLElement>(focoInicial);
      if (pedido) {
        pedido.focus();
        return;
      }
      if (focoInicial !== undefined && intentos > 0) {
        espera = window.setTimeout(() => enfocar(intentos - 1), 50);
        return;
      }
      const primero = panel.current?.querySelector<HTMLElement>(SELECTOR_FOCO);
      (primero ?? panel.current)?.focus();
    };
    if (focoInicial !== undefined) panel.current?.focus();
    enfocar(focoInicial === undefined ? 0 : 20);

    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrarRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const focos = Array.from(panel.current.querySelectorAll<HTMLElement>(SELECTOR_FOCO));
      const inicio = focos[0];
      const fin = focos[focos.length - 1];
      if (!inicio || !fin) return;
      if (e.shiftKey && document.activeElement === inicio) {
        e.preventDefault();
        fin.focus();
      } else if (!e.shiftKey && document.activeElement === fin) {
        e.preventDefault();
        inicio.focus();
      }
    };
    document.addEventListener('keydown', alPulsar);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      liberarScroll();
      window.clearTimeout(espera);
      anterior?.focus();
    };
  }, [abierto, focoInicial]);

  if (!abierto) return null;

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-(--z-sheet) flex items-end justify-center',
        lado === 'derecha' ? 'sm:items-stretch sm:justify-end' : 'sm:items-center sm:p-6',
      )}
      style={arriba === null || alto === null ? undefined : { top: arriba, height: alto, bottom: 'auto' }}
    >
      <div className="absolute inset-0 bg-overlay backdrop-blur-sm" aria-hidden="true" onClick={cerrarFuera ? onCerrar : undefined} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        style={alto === null ? undefined : { maxHeight: alto - 8 }}
        className={cx(
          'relative flex max-h-[92dvh] w-full flex-col border border-borde bg-superficie shadow-tarjeta',
          'rounded-t-3xl pb-[env(safe-area-inset-bottom)] sm:pb-0',
          lado === 'derecha'
            ? 'sm:max-h-none sm:max-w-sm sm:rounded-none sm:border-y-0 sm:border-r-0'
            : 'sm:max-w-lg sm:rounded-2xl',
          className,
        )}
      >
        <header className="flex items-center justify-between gap-3 border-b border-borde px-5 py-4">
          <h2 id={idTitulo} className="text-lg font-semibold text-texto">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label={t('accion.cerrar')}
            className="rounded-lg p-1.5 text-apagado transition-colors hover:bg-superficie-2 hover:text-texto"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>
        {/* Las variables ajustan el pie fijo de los formularios (PieFormulario) al fondo y margen de la hoja. */}
        <div className="flex-1 overflow-y-auto px-5 py-4 has-[[data-pie-formulario]]:pb-0 [--pie-fondo:var(--color-superficie)] [--pie-margen:1.25rem]">
          {children}
        </div>
        {pie !== undefined && <footer className="border-t border-borde px-5 py-4">{pie}</footer>}
      </div>
    </div>,
    document.body,
  );
}
