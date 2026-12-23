import { useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import {
  ChevronRight,
  Plus,
  Languages,
  Landmark,
  LogOut,
  Palette,
  Smartphone,
  Tags,
  Target,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  useListarCategoriasQuery,
  useListarCuentasQuery,
  useListarObjetivosQuery,
} from '@/shared/api/catalogos';
import { useAuth } from '@/app/auth';
import { useCerrarSesion } from '@/shared/hooks/useCerrarSesion';
import { useNombreUsuario } from '@/shared/hooks/useNombreUsuario';
import { cx } from '@/shared/lib/cx';
import { useIdioma, useT, type ClaveDe } from '@/shared/i18n';
import { formatearEuros } from '@/shared/lib/dinero';
import { CabeceraPagina, useTema } from '@/shared/layout';
import { Button, Card, Spinner } from '@/shared/ui';
import type { EstadoVueltaObjetivos } from '@/features/inicio/components/TarjetaObjetivos';
import { SeccionApariencia, SeccionCuenta, SeccionCuentaMovil, SheetApariencia } from '../components/SeccionAparienciaCuenta';
import { SeccionAtajo, SeccionAtajoMovil } from '../components/SeccionAtajo';
import { SeccionCategoriasMovil } from '../components/SeccionCategoriasMovil';
import { SheetAjuste } from '../components/SheetAjuste';
import { BotonAnadirBanco, SeccionBancos, bancosAbiertos } from '../components/SeccionBancos';
import { MAX_BANCOS } from '@/shared/lib/bancos';
import { SeccionIdioma, SheetIdioma } from '../components/SeccionIdioma';
import { SeccionResumen, TarjetaCategorias, TarjetaEfectivo, TarjetaObjetivos } from '../components/SeccionResumen';
import { useEsEscritorio } from '../hooks/useEsEscritorio';

/** Secciones de Configuración, en el orden de la lista del móvil. */
const SECCIONES = ['idioma', 'bancos', 'efectivo', 'categorias', 'objetivos', 'atajo', 'apariencia', 'cuenta'] as const;
type SeccionConfig = (typeof SECCIONES)[number];

const ITEMS: Record<SeccionConfig, { titulo: ClaveDe<'configuracion'>; icono: LucideIcon }> = {
  idioma: { titulo: 'idioma.titulo', icono: Languages },
  bancos: { titulo: 'bancos.titulo', icono: Landmark },
  efectivo: { titulo: 'efectivo.titulo', icono: Wallet },
  categorias: { titulo: 'categorias.titulo', icono: Tags },
  objetivos: { titulo: 'objetivos.titulo', icono: Target },
  atajo: { titulo: 'atajo.titulo', icono: Smartphone },
  apariencia: { titulo: 'apariencia.titulo', icono: Palette },
  cuenta: { titulo: 'cuenta.titulo', icono: UserRound },
};

function esSeccion(valor: string | undefined): valor is SeccionConfig {
  return (SECCIONES as readonly string[]).includes(valor ?? '');
}

/**
 * Catálogos que usan las secciones; un solo sitio para el spinner y el error de carga.
 * Los objetivos van aparte: si fallan, solo se resiente lo que los usa (no bancos, efectivo,
 * categorías ni cuenta).
 */
function useCatalogos() {
  const cuentas = useListarCuentasQuery();
  const categorias = useListarCategoriasQuery();
  const objetivos = useListarObjetivosQuery();
  return {
    cuentas: cuentas.data ?? [],
    categorias: categorias.data ?? [],
    objetivos: objetivos.data ?? [],
    cargando: cuentas.isLoading || categorias.isLoading,
    error: cuentas.isError || categorias.isError,
    reintentar: () => {
      if (cuentas.isError) void cuentas.refetch();
      if (categorias.isError) void categorias.refetch();
    },
    objetivosCargando: objetivos.isLoading,
    objetivosError: objetivos.isError,
    reintentarObjetivos: () => void objetivos.refetch(),
  };
}

function ConCatalogos({
  catalogos,
  conObjetivos = false,
  children,
}: {
  catalogos: ReturnType<typeof useCatalogos>;
  conObjetivos?: boolean;
  children: ReactNode;
}) {
  const t = useT('configuracion');
  const tc = useT('common');
  const cargando = catalogos.cargando || (conObjetivos && catalogos.objetivosCargando);
  const error = catalogos.error || (conObjetivos && catalogos.objetivosError);
  const reintentar = () => {
    catalogos.reintentar();
    if (conObjetivos && catalogos.objetivosError) catalogos.reintentarObjetivos();
  };
  if (cargando) {
    return (
      <Card className="flex justify-center">
        <Spinner />
      </Card>
    );
  }
  if (error) {
    return (
      <Card role="alert" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-negativo">{t('error.carga')}</p>
        <Button variante="secundario" tamano="sm" onClick={reintentar}>
          {tc('accion.reintentar')}
        </Button>
      </Card>
    );
  }
  return <>{children}</>;
}

/** Móvil: lista tipo Ajustes de iOS; cada fila abre su sección en su propia pantalla. */
const GRUPOS: readonly { titulo: ClaveDe<'configuracion'>; secciones: readonly SeccionConfig[] }[] = [
  { titulo: 'grupo.dinero', secciones: ['bancos', 'efectivo', 'categorias', 'objetivos'] },
  { titulo: 'grupo.aplicacion', secciones: ['apariencia', 'idioma', 'atajo'] },
];

const CLASE_TARJETA = 'overflow-hidden rounded-2xl border border-borde bg-superficie';
const CLASE_FILA_MENU = 'flex min-h-12 items-center gap-3 px-4 py-3 text-texto active:bg-superficie-2';

function MenuMovil({ catalogos }: { catalogos: ReturnType<typeof useCatalogos> }) {
  const t = useT('configuracion');
  const { salir, saliendo } = useCerrarSesion();
  const { usuario } = useAuth();
  const { completo } = useNombreUsuario();
  const email = usuario?.email ?? '';
  const inicial = (completo ?? email).trim().charAt(0).toLocaleUpperCase();
  const tc = useT('common');
  const { idioma, locale } = useIdioma();
  const { tema } = useTema();
  const { cuentas, categorias, objetivos, cargando } = catalogos;
  const [panel, setPanel] = useState<'efectivo' | 'apariencia' | 'idioma' | null>(null);
  const efectivo = cuentas.find((c) => c.tipo === 'efectivo' && c.fecha_cierre === null) ?? null;
  const NOMBRE_TEMA = { claro: 'tema.claro', oscuro: 'tema.oscuro', sistema: 'tema.sistema' } as const;
  const NOMBRE_IDIOMA = { es: 'idioma.es', en: 'idioma.en', ca: 'idioma.ca' } as const;
  /** Valor a la derecha de cada fila (vacío mientras cargan los catálogos). */
  const valores: Partial<Record<SeccionConfig, string>> = {
    bancos: cargando ? '' : String(cuentas.filter((c) => c.tipo === 'banco' && c.fecha_cierre === null).length),
    efectivo: efectivo?.valor == null ? '' : formatearEuros(efectivo.valor, locale),
    categorias: cargando ? '' : String(categorias.filter((c) => !c.archivada).length),
    objetivos: cargando || catalogos.objetivosCargando || catalogos.objetivosError ? '' : String(objetivos.length),
    apariencia: tc(NOMBRE_TEMA[tema]),
    idioma: tc(NOMBRE_IDIOMA[idioma]),
  };
  return (
    <div className="flex flex-col gap-4">
      <CabeceraPagina titulo={t('titulo')} compacta />
      <nav aria-label={t('titulo')} className="flex flex-col gap-4">
        <Link
          to="/configuracion/cuenta"
          aria-label={t('cuenta.titulo')}
          className={cx(CLASE_TARJETA, 'flex items-center gap-3 px-4 py-4 text-texto active:bg-superficie-2')}
        >
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-acento-suave text-lg font-semibold text-acento"
          >
            {inicial}
          </span>
          <span className="min-w-0 flex-1">
            {completo !== null && <span className="block truncate font-semibold">{completo}</span>}
            {email !== '' && <span className="block truncate text-sm text-apagado">{email}</span>}
          </span>
          <ChevronRight aria-hidden="true" className="size-4 text-apagado" />
        </Link>
        {GRUPOS.map((g) => (
          <section key={g.titulo} aria-label={t(g.titulo)} className="flex flex-col gap-2">
            <h2 className="px-1 text-sm text-apagado">{t(g.titulo)}</h2>
            <ul className={cx(CLASE_TARJETA, 'divide-y divide-borde')}>
              {g.secciones.map((s) => {
                const { titulo, icono: Icono } = ITEMS[s];
                const contenido = (
                  <>
                    <Icono aria-hidden="true" className="size-5" />
                    <span className="flex-1 font-medium">{t(titulo)}</span>
                    {valores[s] !== undefined && valores[s] !== '' && (
                      <span className="text-sm text-apagado tabular-nums">{valores[s]}</span>
                    )}
                    <ChevronRight aria-hidden="true" className="size-4 text-apagado" />
                  </>
                );
                // Efectivo, Apariencia e Idioma abren su panel sobre el menú (2B, 3C).
                const abre = s === 'efectivo' ? (efectivo !== null ? 'efectivo' : null) : s === 'apariencia' || s === 'idioma' ? s : null;
                return (
                  <li key={s}>
                    {abre !== null ? (
                      <button type="button" onClick={() => setPanel(abre)} className={cx(CLASE_FILA_MENU, 'w-full text-left')}>
                        {contenido}
                      </button>
                    ) : s === 'objetivos' ? (
                      // 3B: la pantalla de /objetivos; «Volver» regresa aquí (navigate(-1) con este estado).
                      <Link to="/objetivos" state={{ volverA: '/configuracion' } satisfies EstadoVueltaObjetivos} className={CLASE_FILA_MENU}>
                        {contenido}
                      </Link>
                    ) : (
                      <Link to={`/configuracion/${s}`} className={CLASE_FILA_MENU}>
                        {contenido}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
      <Button
        variante="secundario"
        anchoCompleto
        className="text-negativo"
        cargando={saliendo}
        icono={<LogOut aria-hidden="true" className="size-4" />}
        onClick={() => void salir()}
      >
        {t('cuenta.cerrarSesion')}
      </Button>
      {panel === 'efectivo' && efectivo !== null && (
        <SheetAjuste cuenta={efectivo} cuentas={cuentas} efectivo onCerrar={() => setPanel(null)} />
      )}
      {panel === 'apariencia' && <SheetApariencia onCerrar={() => setPanel(null)} />}
      {panel === 'idioma' && <SheetIdioma onCerrar={() => setPanel(null)} />}
    </div>
  );
}

function Seccion({ seccion, catalogos }: { seccion: SeccionConfig; catalogos: ReturnType<typeof useCatalogos> }) {
  const { cuentas, categorias } = catalogos;
  switch (seccion) {
    case 'idioma':
      return <SeccionIdioma />;
    case 'atajo':
      return <SeccionAtajoMovil />;
    case 'apariencia':
      return <SeccionApariencia />;
    case 'bancos':
      // El móvil usa SubpaginaBancos; esto solo cubre llamadas fuera de ese caso.
      return (
        <ConCatalogos catalogos={catalogos}>
          <SeccionBancos cuentas={cuentas} />
        </ConCatalogos>
      );
    case 'efectivo':
      return (
        <ConCatalogos catalogos={catalogos}>
          <TarjetaEfectivo cuentas={cuentas} />
        </ConCatalogos>
      );
    case 'categorias':
      // El móvil usa SubpaginaCategorias (con «Añadir» en la cabecera).
      return (
        <ConCatalogos catalogos={catalogos}>
          <TarjetaCategorias categorias={categorias} />
        </ConCatalogos>
      );
    case 'objetivos':
      // 3B: la gestión vive en /objetivos (crear, editar y eliminar comprobados allí).
      return <Navigate to="/objetivos" replace />;
    case 'cuenta':
      return (
        <ConCatalogos catalogos={catalogos}>
          <SeccionCuentaMovil cuentas={cuentas} categorias={categorias} />
        </ConCatalogos>
      );
  }
}

/** Móvil · Categorías (3A): lista en la página, con «Añadir» en la fila del título. */
function SubpaginaCategorias({ catalogos }: { catalogos: ReturnType<typeof useCatalogos> }) {
  const t = useT('configuracion');
  const [creando, setCreando] = useState(false);
  const listo = !catalogos.cargando && !catalogos.error;
  return (
    <div className="flex flex-col gap-3">
      <CabeceraPagina
        titulo={t(ITEMS.categorias.titulo)}
        volverA="/configuracion"
        compacta
        acciones={
          listo ? (
            <Button tamano="sm" className="min-h-11" icono={<Plus aria-hidden="true" className="size-4" />} onClick={() => setCreando(true)}>
              {t('categorias.anadir')}
            </Button>
          ) : undefined
        }
      />
      <ConCatalogos catalogos={catalogos}>
        <SeccionCategoriasMovil categorias={catalogos.categorias} creando={creando} onCreando={setCreando} />
      </ConCatalogos>
    </div>
  );
}

/** Móvil · Mis bancos: «Añadir» en la fila del título y menos hueco bajo la cabecera. */
function SubpaginaBancos({ catalogos }: { catalogos: ReturnType<typeof useCatalogos> }) {
  const t = useT('configuracion');
  const [anadiendo, setAnadiendo] = useState(false);
  const listo = !catalogos.cargando && !catalogos.error;
  const enLimite = bancosAbiertos(catalogos.cuentas).length >= MAX_BANCOS;
  return (
    <div className="flex flex-col gap-3">
      <CabeceraPagina
        titulo={t(ITEMS.bancos.titulo)}
        volverA="/configuracion"
        compacta
        acciones={listo ? <BotonAnadirBanco enLimite={enLimite} onClick={() => setAnadiendo(true)} /> : undefined}
      />
      <ConCatalogos catalogos={catalogos}>
        <SeccionBancos cuentas={catalogos.cuentas} subpagina={{ anadiendo, onAnadiendo: setAnadiendo }} />
      </ConCatalogos>
    </div>
  );
}

export default function PaginaConfiguracion() {
  const t = useT('configuracion');
  const { seccion } = useParams();
  const escritorio = useEsEscritorio();
  const catalogos = useCatalogos();

  // 3B: /configuracion/objetivos lleva a /objetivos (sin estado: «Volver» irá a Inicio).
  if (seccion === 'objetivos') return <Navigate to="/objetivos" replace />;

  if (!escritorio) {
    if (seccion === undefined) return <MenuMovil catalogos={catalogos} />;
    if (!esSeccion(seccion)) return <Navigate to="/configuracion" replace />;
    if (seccion === 'bancos') return <SubpaginaBancos catalogos={catalogos} />;
    if (seccion === 'categorias') return <SubpaginaCategorias catalogos={catalogos} />;
    return (
      // Reglas comunes: menos hueco bajo la cabecera de las subpáginas.
      <div className="flex flex-col gap-3">
        <CabeceraPagina titulo={t(ITEMS[seccion].titulo)} volverA="/configuracion" compacta />
        <Seccion seccion={seccion} catalogos={catalogos} />
      </div>
    );
  }

  // Escritorio: todo en una página (una subruta /configuracion/<sección> muestra lo mismo).
  return (
    <div className="flex w-full flex-col gap-4">
      <CabeceraPagina titulo={t('titulo')} />
      <SeccionIdioma />
      <ConCatalogos catalogos={catalogos}>
        <SeccionBancos cuentas={catalogos.cuentas} />
        <SeccionResumen
          cuentas={catalogos.cuentas}
          categorias={catalogos.categorias}
          tarjetaObjetivos={
            <ConCatalogos catalogos={catalogos} conObjetivos>
              <TarjetaObjetivos categorias={catalogos.categorias} objetivos={catalogos.objetivos} />
            </ConCatalogos>
          }
        />
      </ConCatalogos>
      <SeccionAtajo />
      {/* items-start: Apariencia mide lo suyo, sin estirarse hasta la altura de Cuenta (F19). */}
      <div className="grid items-start gap-4 md:grid-cols-2">
        <SeccionApariencia />
        <ConCatalogos catalogos={catalogos}>
          <SeccionCuenta cuentas={catalogos.cuentas} categorias={catalogos.categorias} />
        </ConCatalogos>
      </div>
    </div>
  );
}
