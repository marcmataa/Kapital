import { useState, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, CreditCard, Landmark, ListFilter, Shapes } from 'lucide-react';
import type { Categoria, Cuenta } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useNombreCuenta } from '@/shared/hooks/useNombreCuenta';
import { useT } from '@/shared/i18n';
import { Desplegable, Input } from '@/shared/ui';
import { FILTROS_VACIOS, normalizarTipos, type Filtros } from '../lib/filtros';
import type { Periodo } from '../lib/periodo';
import { METODOS, TIPOS, esMetodo, esUuid, type TipoMovimiento } from '../lib/tipos';
import { SelectorPeriodo } from './SelectorPeriodo';

export type CambiosPanel = Pick<Filtros, 'periodo' | 'desde' | 'hasta' | 'tipos' | 'categoria' | 'metodo' | 'cuenta'>;

interface Props {
  /** Id del formulario: los botones del pie de la hoja lo envían con `form`. */
  id: string;
  /** Filtros de la URL (periodo sin resolver). */
  filtros: Filtros;
  /** Fechas del periodo ya resueltas: rellenan «Personalizado» al elegirlo. */
  rango: { desde: string | null; hasta: string | null };
  cuentas: readonly Cuenta[];
  categorias: readonly Categoria[];
  onAplicar: (cambios: CambiosPanel) => void;
}

const TODAS = '';

function Seccion({ titulo, icono, children }: { titulo: string; icono: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5">
      <legend className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-texto">
        <span aria-hidden="true" className="text-apagado">
          {icono}
        </span>
        {titulo}
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * Panel lateral de filtros: periodo (con «Personalizado» desde/hasta), tipos de movimiento (varios a
 * la vez), categoría, cuenta y método de pago. Se edita un borrador y se aplica con «Aplicar filtros».
 */
export function PanelFiltros({ id, filtros, rango, cuentas, categorias, onAplicar }: Props) {
  const t = useT('movimientos');
  const nombreCuenta = useNombreCuenta();
  const nombreCategoria = useNombreCategoria();
  const [periodo, setPeriodo] = useState<Periodo | null>(filtros.periodo);
  const [desde, setDesde] = useState(filtros.desde ?? '');
  const [hasta, setHasta] = useState(filtros.hasta ?? '');
  const [tipos, setTipos] = useState<TipoMovimiento[]>(filtros.tipos);
  const [categoria, setCategoria] = useState(filtros.categoria ?? TODAS);
  const [metodo, setMetodo] = useState<string>(filtros.metodo ?? TODAS);
  const [cuenta, setCuenta] = useState(filtros.cuenta ?? TODAS);
  const rangoInvalido = periodo === null && desde !== '' && hasta !== '' && desde > hasta;

  const personalizar = () => {
    if (periodo !== null) {
      setDesde(rango.desde ?? '');
      setHasta(rango.hasta ?? '');
    }
    setPeriodo(null);
  };

  const marcarTipo = (tipo: TipoMovimiento, marcado: boolean) => {
    setTipos((actuales) => normalizarTipos(marcado ? [...actuales, tipo] : actuales.filter((x) => x !== tipo)));
  };

  const aplicar = (e: FormEvent) => {
    e.preventDefault();
    if (rangoInvalido) return;
    const fechas = periodo === null ? { desde: desde === '' ? null : desde, hasta: hasta === '' ? null : hasta } : { desde: null, hasta: null };
    onAplicar({
      periodo: periodo === null && fechas.desde === null && fechas.hasta === null ? 'todo' : periodo,
      ...fechas,
      tipos,
      categoria: esUuid(categoria) ? categoria : null,
      metodo: esMetodo(metodo) ? metodo : null,
      cuenta: esUuid(cuenta) ? cuenta : null,
    });
  };

  const opcionesCategoria = [
    { valor: TODAS, texto: t('filtros.todasCategorias') },
    ...categorias
      .filter((c) => c.tipo === 'gasto')
      .map((c) => ({ valor: c.id, texto: nombreCategoria(c), grupo: t('filtros.categoriasGasto') })),
    ...categorias
      .filter((c) => c.tipo === 'ingreso')
      .map((c) => ({ valor: c.id, texto: nombreCategoria(c), grupo: t('filtros.categoriasIngreso') })),
  ];
  // Las cuentas cerradas no salen (salvo la que ya está filtrada, para no perderla al abrir el panel).
  const opcionesCuenta = [
    { valor: TODAS, texto: t('filtros.todasCuentas') },
    ...cuentas
      .filter((c) => c.fecha_cierre === null || c.id === filtros.cuenta)
      .map((c) => ({ valor: c.id, texto: nombreCuenta(c) })),
  ];
  const opcionesMetodo = [
    { valor: TODAS, texto: t('filtros.todosMetodos') },
    ...METODOS.map((m) => ({ valor: m as string, texto: t(`metodo.${m}`) })),
  ];

  return (
    <form id={id} onSubmit={aplicar} aria-label={t('filtros.titulo')} className="flex flex-col gap-6">
      <Seccion titulo={t('periodo.etiqueta')} icono={<CalendarDays className="size-4" />}>
        <SelectorPeriodo valor={periodo} onCambiar={setPeriodo} onPersonalizar={personalizar} variante="campo" />
        {periodo === null && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('filtros.desde')}
              type="date"
              value={desde}
              max={hasta || undefined}
              onChange={(e) => setDesde(e.target.value)}
              error={rangoInvalido ? t('filtros.rangoInvalido') : undefined}
            />
            <Input label={t('filtros.hasta')} type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
          </div>
        )}
      </Seccion>

      <Seccion titulo={t('tipos.titulo')} icono={<ListFilter className="size-4" />}>
        <div className="flex flex-col gap-1">
          {[{ id: 'todos' as const, marcado: tipos.length === 0 }, ...TIPOS.map((tipo) => ({ id: tipo, marcado: tipos.includes(tipo) }))].map(
            (o) => (
              <label key={o.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1 text-[15px] text-texto hover:bg-superficie-2">
                <input
                  type="checkbox"
                  checked={o.marcado}
                  onChange={(e) => (o.id === 'todos' ? setTipos([]) : marcarTipo(o.id, e.target.checked))}
                  className="size-5 shrink-0 cursor-pointer rounded accent-(--color-acento)"
                />
                {o.id === 'todos' ? t('tipos.todos') : t(`chips.${o.id}`)}
              </label>
            ),
          )}
        </div>
      </Seccion>

      <Seccion titulo={t('filtros.categoria')} icono={<Shapes className="size-4" />}>
        <Desplegable etiqueta={t('filtros.categoria')} valor={categoria} opciones={opcionesCategoria} onCambiar={setCategoria} variante="campo" />
      </Seccion>

      <Seccion titulo={t('filtros.cuenta')} icono={<Landmark className="size-4" />}>
        <Desplegable etiqueta={t('filtros.cuenta')} valor={cuenta} opciones={opcionesCuenta} onCambiar={setCuenta} variante="campo" />
        <p className="text-xs text-apagado">{t('filtros.cuentaAyuda')}</p>
      </Seccion>

      <Seccion titulo={t('filtros.metodo')} icono={<CreditCard className="size-4" />}>
        <Desplegable etiqueta={t('filtros.metodo')} valor={metodo} opciones={opcionesMetodo} onCambiar={setMetodo} variante="campo" />
      </Seccion>
    </form>
  );
}

/** Filtros al pulsar «Limpiar filtros»: periodo por defecto y nada más (la búsqueda se conserva). */
export function cambiosLimpios(): CambiosPanel {
  const { periodo, desde, hasta, tipos, categoria, metodo, cuenta } = FILTROS_VACIOS;
  return { periodo, desde, hasta, tipos, categoria, metodo, cuenta };
}
