import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import {
  CATALOGO_ICONOS,
  GRUPOS_ICONO,
  ICONOS_POR_GRUPO,
  claveIconoDe,
  estiloCategoria,
  type ClaveIcono,
} from '@/shared/lib/iconosCategoria';
import { Button, IconoCategoria, Input } from '@/shared/ui';
import {
  useConfigActualizarCategoriaMutation,
  useConfigCrearCategoriaMutation,
  type CambiosCategoria,
} from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { COLORES_CATEGORIA, NOMBRE_MAXIMO, esquemaCategoria } from '../schemas/categoria';
import { AlertaError } from './AlertaError';
import { esProtegida } from './categorias';
import { CLASE_BOTON, CLASE_BOTONES, CLASE_PIE_FIJO } from './hoja';

interface Props {
  tipo: Categoria['tipo'];
  /** Categoría a editar; sin ella, se crea una nueva. */
  categoria?: Categoria;
  /** `orden` para una categoría nueva (al final). */
  ordenNueva: number;
  onHecho: () => void;
  onCancelar: () => void;
  /** Avisa al diálogo cuando se abre o cierra la lista de iconos (para ocultar su «Volver a la lista»). */
  onEligiendoIcono?: (eligiendo: boolean) => void;
  /** Contenido tras los campos y antes de los botones (en el móvil, «Archivar»). */
  extra?: ReactNode;
  /** Móvil: botones apilados (Guardar arriba) y fijos abajo, siempre visibles al desplazar. */
  pieFijo?: boolean;
}

type Errores = Partial<Record<'nombre', string>>;

/**
 * Lista de iconos agrupada, dentro del mismo diálogo. Botones de 44 px con nombre accesible y el
 * elegido marcado (aria-pressed) y visible al abrir. Teclado: flechas y Inicio/Fin mueven el foco
 * (sin elegir ni cerrar); Enter o Espacio eligen y vuelven al formulario.
 */
function SelectorIcono({
  valor,
  color,
  onElegir,
  onVolver,
}: {
  valor: ClaveIcono;
  color: string;
  onElegir: (clave: ClaveIcono) => void;
  onVolver: () => void;
}) {
  const t = useT('configuracion');
  const { idioma } = useIdioma();
  const idTitulo = useId();
  const lista = useRef<HTMLDivElement>(null);
  const [enfocada, setEnfocada] = useState<ClaveIcono>(valor);
  const estiloTono = estiloCategoria(color);

  const botones = () => Array.from(lista.current?.querySelectorAll<HTMLButtonElement>('[data-icono-opcion]') ?? []);

  // Al abrir: foco en el elegido y su grupo entero (título incluido) a la vista dentro de la lista.
  const inicial = useRef(valor);
  useEffect(() => {
    const caja = lista.current;
    const elegido = caja?.querySelector<HTMLButtonElement>(`[data-icono-opcion="${inicial.current}"]`);
    elegido?.focus({ preventScroll: true });
    const seccion = elegido?.closest('section');
    if (!caja || !seccion) return;
    const c = caja.getBoundingClientRect();
    const s = seccion.getBoundingClientRect();
    if (s.top < c.top || s.bottom > c.bottom) caja.scrollTop += s.top - c.top - 4;
  }, []);

  const mover = (e: KeyboardEvent<HTMLButtonElement>) => {
    const todos = botones();
    const actual = todos.indexOf(document.activeElement as HTMLButtonElement);
    if (actual < 0) return;
    let destino: HTMLButtonElement | undefined;
    if (e.key === 'ArrowRight') destino = todos[actual + 1];
    else if (e.key === 'ArrowLeft') destino = todos[actual - 1];
    else if (e.key === 'Home') destino = todos[0];
    else if (e.key === 'End') destino = todos[todos.length - 1];
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // El de la fila de abajo (o arriba) más cercano en horizontal.
      const origen = todos[actual]!.getBoundingClientRect();
      const abajo = e.key === 'ArrowDown';
      const candidatos = todos.filter((b) => {
        const r = b.getBoundingClientRect();
        return abajo ? r.top > origen.top + 1 : r.top < origen.top - 1;
      });
      if (candidatos.length === 0) {
        destino = abajo ? todos[actual + 1] : todos[actual - 1];
      } else {
        const fila = abajo
          ? Math.min(...candidatos.map((b) => b.getBoundingClientRect().top))
          : Math.max(...candidatos.map((b) => b.getBoundingClientRect().top));
        destino = candidatos
          .filter((b) => b.getBoundingClientRect().top === fila)
          .sort((a, b) => Math.abs(a.getBoundingClientRect().left - origen.left) - Math.abs(b.getBoundingClientRect().left - origen.left))[0];
      }
    } else return;
    e.preventDefault();
    destino?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <Button
        variante="fantasma"
        tamano="sm"
        className="self-start"
        icono={<ArrowLeft aria-hidden="true" className="size-4" />}
        onClick={onVolver}
      >
        {t('categorias.iconoVolver')}
      </Button>
      <h3 id={idTitulo} className="text-sm font-medium text-texto">
        {t('categorias.iconoElegir')}
      </h3>
      <div
        ref={lista}
        role="group"
        aria-labelledby={idTitulo}
        className={cx(
          'flex max-h-[60vh] flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-1',
          // Barra fina con los colores del tema (los tokens cambian solos entre claro y oscuro).
          '[scrollbar-color:var(--color-borde-fuerte)_transparent] [scrollbar-width:thin]',
          '[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-borde-fuerte [&::-webkit-scrollbar-track]:bg-transparent',
        )}
      >
        {ICONOS_POR_GRUPO.map(({ grupo, claves }) => (
          <section key={grupo} aria-labelledby={`${idTitulo}-${grupo}`} className="flex flex-col gap-1.5">
            <h4 id={`${idTitulo}-${grupo}`} className="text-xs font-medium text-apagado">
              {GRUPOS_ICONO[grupo][idioma]}
            </h4>
            <div className="grid grid-cols-6 gap-1.5">
              {claves.map((clave) => {
                const { icono: Icono, nombre } = CATALOGO_ICONOS[clave];
                const activo = clave === valor;
                return (
                  <button
                    key={clave}
                    type="button"
                    data-icono-opcion={clave}
                    aria-label={nombre[idioma]}
                    aria-pressed={activo}
                    tabIndex={clave === enfocada ? 0 : -1}
                    onFocus={() => setEnfocada(clave)}
                    onKeyDown={mover}
                    onClick={() => onElegir(clave)}
                    className={cx(
                      'flex h-12 w-full min-w-11 items-center justify-center rounded-xl border-2 transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento',
                      activo ? 'k-icono-categoria border-current' : 'border-transparent text-apagado hover:bg-superficie-2 hover:text-texto',
                    )}
                    style={activo ? estiloTono : undefined}
                  >
                    <Icono aria-hidden="true" className="size-5" />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Alta o edición de una categoría: nombre, color (muestras accesibles) e icono del catálogo. */
export function FormCategoria({ tipo, categoria, ordenNueva, onHecho, onCancelar, onEligiendoIcono, extra, pieFijo = false }: Props) {
  const t = useT('configuracion');
  const nombreCategoria = useNombreCategoria();
  const idColor = useId();
  // Las categorías por defecto se editan con el nombre que el usuario ve (traducido).
  const [nombreInicial] = useState(() => (categoria === undefined ? '' : nombreCategoria(categoria)));
  const [nombre, setNombre] = useState(nombreInicial);
  const [color, setColor] = useState<string>(categoria?.color ?? COLORES_CATEGORIA[0]);
  const { idioma } = useIdioma();
  // Emojis antiguos → su icono; sin icono, la etiqueta. Solo se guarda si el usuario lo cambia
  // (así una categoría antigua conserva su emoji original en la base si solo se edita el color).
  const [iconoInicial] = useState<ClaveIcono>(() => claveIconoDe(categoria));
  const [icono, setIcono] = useState<ClaveIcono>(iconoInicial);
  // La lista de iconos se ve en lugar del formulario (mismo diálogo); el estado del formulario
  // (nombre, color) vive aquí y no se pierde. Al volver, el foco queda en «Cambiar».
  const idIcono = useId();
  const [eligiendo, setEligiendo] = useState(false);
  const botonCambiar = useRef<HTMLButtonElement>(null);
  const enfocarCambiar = useRef(false);
  const cambiarEligiendo = (valor: boolean) => {
    enfocarCambiar.current = !valor;
    setEligiendo(valor);
    onEligiendoIcono?.(valor);
  };
  useEffect(() => {
    if (!eligiendo && enfocarCambiar.current) {
      enfocarCambiar.current = false;
      botonCambiar.current?.focus();
    }
  }, [eligiendo]);
  const [errores, setErrores] = useState<Errores>({});
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [crear, estadoCrear] = useConfigCrearCategoriaMutation();
  const [actualizar, estadoActualizar] = useConfigActualizarCategoriaMutation();

  const protegida = categoria !== undefined && esProtegida(categoria);
  const colores: readonly string[] = (COLORES_CATEGORIA as readonly string[]).includes(color.toLowerCase())
    ? COLORES_CATEGORIA
    : [color, ...COLORES_CATEGORIA];

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErrorEnvio(null);
    const r = esquemaCategoria({
      nombreObligatorio: t('categorias.nombreObligatorio'),
      nombreLargo: t('categorias.nombreLargo'),
    }).safeParse({ nombre, color, icono });
    if (!r.success) {
      const nuevos: Errores = {};
      for (const issue of r.error.issues) {
        const campo = issue.path[0];
        if (campo === 'nombre' && nuevos[campo] === undefined) nuevos[campo] = issue.message;
      }
      setErrores(nuevos);
      return;
    }
    setErrores({});
    const cambioIcono = categoria === undefined || r.data.icono !== iconoInicial ? { icono: r.data.icono } : {};
    const datos = { nombre: r.data.nombre, color: r.data.color, ...cambioIcono };
    try {
      if (categoria === undefined) {
        await crear({ ...datos, icono: r.data.icono, tipo, orden: ordenNueva }).unwrap();
      } else {
        // La protegida (Rendimientos) conserva su nombre: el atajo la busca así.
        // Si el nombre que ve no cambia, se conserva (y con él la traducción); si lo cambia,
        // pasa a ser una categoría propia: se guarda tal cual y sin clave.
        const mismoNombre = datos.nombre === nombreInicial.trim();
        const cambios: CambiosCategoria =
          protegida || mismoNombre
            ? { color: datos.color, ...cambioIcono }
            : { ...datos, ...(categoria.clave === null ? {} : { clave: null }) };
        await actualizar({ id: categoria.id, cambios }).unwrap();
      }
      onHecho();
    } catch (error) {
      setErrorEnvio(t(claveError(error, { '23505': 'categorias.errorDuplicado' })));
    }
  };

  if (eligiendo) {
    return (
      <SelectorIcono
        valor={icono}
        color={color}
        onElegir={(clave) => {
          setIcono(clave);
          cambiarEligiendo(false);
        }}
        onVolver={() => cambiarEligiendo(false)}
      />
    );
  }

  return (
    <form onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-5">
      <Input
        label={t('categorias.nombre')}
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        error={errores.nombre}
        maxLength={NOMBRE_MAXIMO}
        disabled={protegida}
        ayuda={
          protegida
            ? t('categorias.protegida')
            : categoria !== undefined
              ? t('categorias.renombrarAviso')
              : undefined
        }
        autoComplete="off"
      />

      <fieldset className="flex flex-col gap-2">
        <legend id={idColor} className="mb-2 text-sm font-medium text-texto">
          {t('categorias.color')}
        </legend>
        <div className="flex flex-wrap gap-2">
          {colores.map((c, i) => {
            const activo = c.toLowerCase() === color.toLowerCase();
            return (
              <label key={c} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`${idColor}-color`}
                  value={c}
                  checked={activo}
                  onChange={() => setColor(c)}
                  className="peer sr-only"
                  aria-label={t('categorias.colorNombre', { n: i + 1 })}
                />
                <span
                  aria-hidden="true"
                  className={cx(
                    'flex size-9 items-center justify-center rounded-full border-2 transition-shadow',
                    'peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-superficie',
                    activo ? 'border-texto' : 'border-transparent',
                  )}
                  style={{ backgroundColor: c }}
                >
                  {activo && <Check className="size-4 text-white drop-shadow" />}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span id={idIcono} className="text-sm font-medium text-texto">
          {t('categorias.icono')}
        </span>
        <div className="flex items-center gap-3">
          <IconoCategoria categoria={{ icono, color }} />
          <span data-testid="icono-elegido" className="min-w-0 flex-1 truncate text-sm text-texto">
            {CATALOGO_ICONOS[icono].nombre[idioma]}
          </span>
          <Button
            ref={botonCambiar}
            variante="secundario"
            tamano="sm"
            aria-describedby={idIcono}
            onClick={() => cambiarEligiendo(true)}
          >
            {t('categorias.iconoCambiar')}
          </Button>
        </div>
      </div>

      <AlertaError mensaje={errorEnvio} />

      {extra}

      <div
        {...(pieFijo ? { 'data-pie-formulario': '' } : {})}
        className={pieFijo ? cx(CLASE_PIE_FIJO, CLASE_BOTONES) : 'flex justify-end gap-2'}
      >
        <Button variante="secundario" className={pieFijo ? CLASE_BOTON : undefined} onClick={onCancelar}>
          {t('accion.cancelar')}
        </Button>
        <Button
          type="submit"
          className={pieFijo ? CLASE_BOTON : undefined}
          cargando={estadoCrear.isLoading || estadoActualizar.isLoading}
        >
          {t('accion.guardar')}
        </Button>
      </div>
    </form>
  );
}
