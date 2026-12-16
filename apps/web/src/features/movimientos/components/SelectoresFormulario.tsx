import { useId, useRef, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  ChevronDown,
  CreditCard,
  Receipt,
  RefreshCw,
  Scale,
  Send,
  Smartphone,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Categoria, Cuenta } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { BankLogo } from '@/shared/ui';
import { IconoCategoria } from '@/shared/ui/IconoCategoria';
import { TIPOS, type MetodoPago, type TipoMovimiento } from '../lib/tipos';

/** Flechas ←/→ (y ↑/↓) mueven la selección en un radiogroup; solo la opción activa es tabulable. */
export function useRoving(total: number, elegir: (i: number) => void) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const mover = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const delta =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (delta === 0 || total === 0) return;
    e.preventDefault();
    const siguiente = (i + delta + total) % total;
    elegir(siguiente);
    refs.current[siguiente]?.focus();
  };
  const registrar = (i: number) => (el: HTMLButtonElement | null) => {
    refs.current[i] = el;
  };
  return { mover, registrar, refs };
}

const ICONO_TIPO: Record<TipoMovimiento, LucideIcon> = {
  gasto: Receipt,
  ingreso: Wallet,
  devolucion: Undo2,
  traspaso: ArrowLeftRight,
  ajuste: Scale,
};

export const ICONO_METODO: Record<MetodoPago, LucideIcon> = {
  tarjeta: CreditCard,
  apple_pay: Smartphone,
  efectivo: Banknote,
  transferencia: ArrowLeftRight,
  bizum: Send,
  domiciliacion: RefreshCw,
};

interface PropsTipo {
  valor: TipoMovimiento;
  onChange: (tipo: TipoMovimiento) => void;
  deshabilitado?: boolean;
}

/** Tipo de movimiento: un control de 5 partes iguales, icono encima del texto (nada de abreviaturas). */
export function SelectorTipo({ valor, onChange, deshabilitado = false }: PropsTipo) {
  const t = useT('movimientos');
  const { mover, registrar } = useRoving(TIPOS.length, (i) => {
    const tipo = TIPOS[i];
    if (tipo !== undefined && !deshabilitado) onChange(tipo);
  });
  return (
    <div
      role="radiogroup"
      aria-label={t('tipo.etiqueta')}
      aria-disabled={deshabilitado || undefined}
      className="grid grid-cols-5 gap-0.5 rounded-2xl border border-borde bg-superficie-2 p-1 sm:gap-1"
    >
      {TIPOS.map((tipo, i) => {
        const Icono = ICONO_TIPO[tipo];
        const activo = tipo === valor;
        return (
          <button
            key={tipo}
            ref={registrar(i)}
            type="button"
            role="radio"
            aria-checked={activo}
            tabIndex={activo ? 0 : -1}
            onClick={() => {
              if (!deshabilitado) onChange(tipo);
            }}
            onKeyDown={(e) => mover(e, i)}
            className={cx(
              'flex min-w-0 flex-col items-center gap-1 rounded-xl border px-0 py-2 text-[11px] font-medium tracking-tight transition-colors sm:text-sm sm:tracking-normal',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
              activo
                ? 'border-acento-borde bg-acento-suave text-acento'
                : 'border-transparent text-apagado hover:bg-superficie-3 hover:text-texto',
              deshabilitado && !activo && 'opacity-50',
            )}
          >
            <Icono aria-hidden="true" className="size-5 shrink-0" />
            <span className="whitespace-nowrap">{t(`tipo.${tipo}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

interface PropsCategoria {
  etiqueta: string;
  categorias: readonly Categoria[];
  valor: string;
  onChange: (id: string) => void;
  /** Categoría sugerida por el concepto (se marca con «Sugerida»). */
  sugerida?: string | null;
  error?: string | undefined;
  ayuda?: ReactNode;
}

/**
 * Categorías en cuadrícula, todas a la vista (radiogroup), en el orden de Configuración:
 * 4 columnas en móvil y 6 en ordenador; 3 si hay 3 o menos.
 */
export function SelectorCategoria({ etiqueta, categorias, valor, onChange, sugerida = null, error, ayuda }: PropsCategoria) {
  const t = useT('movimientos');
  const { locale } = useIdioma();
  const nombre = useNombreCategoria();
  const id = useId();
  const idError = `${id}-error`;
  const idAyuda = `${id}-ayuda`;
  const { mover, registrar } = useRoving(categorias.length, (i) => {
    const c = categorias[i];
    if (c) onChange(c.id);
  });
  // Si no hay ninguna elegida, la primera es la que recibe el foco con Tab.
  const tabulable = categorias.some((c) => c.id === valor) ? valor : categorias[0]?.id;
  const describe = [ayuda !== undefined ? idAyuda : null, error ? idError : null].filter(Boolean).join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-etiqueta`} className="text-sm font-medium text-texto">
        {etiqueta}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-etiqueta`}
        aria-describedby={describe || undefined}
        aria-invalid={error ? true : undefined}
        className={cx('grid gap-1 sm:gap-1.5', categorias.length <= 3 ? 'grid-cols-3' : 'grid-cols-4 sm:grid-cols-6')}
      >
        {categorias.map((c, i) => {
          const activa = c.id === valor;
          return (
            <button
              key={c.id}
              ref={registrar(i)}
              type="button"
              role="radio"
              aria-checked={activa}
              tabIndex={c.id === tabulable ? 0 : -1}
              onClick={() => onChange(c.id)}
              onKeyDown={(e) => mover(e, i)}
              className={cx(
                'relative flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-0 pt-2 pb-1.5 text-center text-[11px] leading-tight sm:px-1 sm:text-xs transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                activa
                  ? 'border-acento bg-acento-suave font-semibold text-texto'
                  : 'border-transparent text-apagado hover:bg-superficie-2 hover:text-texto',
              )}
            >
              <IconoCategoria categoria={c} className="size-10 rounded-xl" />
              <span lang={locale} className="max-w-full hyphens-auto">{nombre(c)}</span>
              {c.id === sugerida && (
                <span className="absolute -top-1.5 right-0.5 rounded-full bg-acento px-1.5 text-[10px] font-semibold text-sobre-acento">
                  {t('form.sugerida')}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {/* «Rendimientos» se confunde con la revalorización: se explica al elegirla. */}
      {categorias.find((c) => c.id === valor)?.clave === 'rendimientos' && (
        <p role="note" className="text-xs text-apagado">
          {t('form.ayudaRendimientos')}
        </p>
      )}
      {ayuda !== undefined && !error && (
        <p id={idAyuda} className="text-xs text-apagado">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="text-xs font-medium text-negativo">
          {error}
        </p>
      )}
    </div>
  );
}

/** Tarjeta con filas (icono, nombre, valor) del formulario: cuenta, método, fecha, notas. */
export function TarjetaFilas({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col divide-y divide-borde rounded-2xl border border-borde bg-superficie-2/50', className)}>
      {children}
    </div>
  );
}

interface PropsFila {
  icono: LucideIcon;
  etiqueta: ReactNode;
  /** id del control: la etiqueta lo nombra. Sin él, la etiqueta es solo texto. */
  htmlFor?: string | undefined;
  error?: string | undefined;
  idError?: string | undefined;
  children: ReactNode;
}

/** Fila de la tarjeta: icono, nombre y el control a la derecha; el error debajo. */
export function FilaFormulario({ icono: Icono, etiqueta, htmlFor, error, idError, children }: PropsFila) {
  const clases = 'flex shrink-0 items-center gap-2.5 text-[15px] text-apagado sm:w-32';
  return (
    <div className="flex flex-col px-3.5">
      <div className="flex min-h-14 items-center sm:min-h-12 gap-3">
        {htmlFor !== undefined ? (
          <label htmlFor={htmlFor} className={clases}>
            <Icono aria-hidden="true" className="size-5 shrink-0" />
            <span className="w-16 sm:w-auto">{etiqueta}</span>
          </label>
        ) : (
          <span className={clases}>
            <Icono aria-hidden="true" className="size-5 shrink-0" />
            <span className="w-16 sm:w-auto">{etiqueta}</span>
          </span>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      </div>
      {error && (
        <p id={idError} className="pb-2.5 text-xs font-medium text-negativo">
          {error}
        </p>
      )}
    </div>
  );
}

type PropsSelectFila = Omit<ComponentProps<'select'>, 'className'> & {
  icono: LucideIcon;
  etiqueta: ReactNode;
  /** Logo o icono delante del valor elegido. */
  adorno?: ReactNode;
  error?: string | undefined;
};

/** <select> nativo (mejor en iPhone) dentro de una fila de la tarjeta, con su adorno a la izquierda. */
export function SelectFila({ icono, etiqueta, adorno, error, children, id, ...resto }: PropsSelectFila) {
  const generado = useId();
  const idControl = id ?? generado;
  const idError = `${idControl}-error`;
  return (
    <FilaFormulario icono={icono} etiqueta={etiqueta} htmlFor={idControl} error={error} idError={idError}>
      {adorno}
      <div className="relative min-w-0 flex-1">
        <select
          id={idControl}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? idError : undefined}
          className="h-14 w-full sm:h-12 min-w-0 appearance-none truncate bg-transparent pr-7 text-base font-medium text-texto focus:outline-none focus-visible:underline sm:text-[15px] [&>option]:bg-superficie"
          {...resto}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-0 size-4 -translate-y-1/2 text-apagado"
        />
      </div>
    </FilaFormulario>
  );
}

/** Logo del banco de una cuenta (o un hueco del mismo tamaño si no hay cuenta elegida). */
export function LogoCuenta({ cuenta }: { cuenta: Cuenta | undefined }) {
  const nombreCuenta = useNombreCuenta();
  if (cuenta === undefined) return <span aria-hidden="true" className="size-7 shrink-0 rounded-lg bg-superficie-3" />;
  return <BankLogo entidad={cuenta.entidad} nombre={nombreCuenta(cuenta)} color={cuenta.color} tamano="sm" className="shrink-0" />;
}

interface PropsMetodo {
  etiqueta: string;
  metodos: readonly MetodoPago[];
  valor: MetodoPago | '';
  onChange: (metodo: MetodoPago) => void;
  error?: string | undefined;
}

/** Método de pago: select como el de la cuenta, con el icono del método elegido. */
export function SelectorMetodo({ etiqueta, metodos, valor, onChange, error }: PropsMetodo) {
  const t = useT('movimientos');
  const Icono = valor === '' ? CreditCard : ICONO_METODO[valor];
  return (
    <SelectFila
      icono={Wallet}
      etiqueta={etiqueta}
      error={error}
      adorno={
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-acento-suave text-acento">
          <Icono className="size-4" />
        </span>
      }
      value={valor}
      onChange={(e) => {
        const m = metodos.find((x) => x === e.target.value);
        if (m) onChange(m);
      }}
    >
      {valor === '' && <option value="" disabled />}
      {metodos.map((m) => (
        <option key={m} value={m}>
          {t(`metodo.${m}`)}
        </option>
      ))}
    </SelectFila>
  );
}
