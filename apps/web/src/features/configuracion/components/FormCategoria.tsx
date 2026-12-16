import { useId, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { CATALOGO_ICONOS, CLAVES_ICONO, claveIconoDe, estiloCategoria, type ClaveIcono } from '@/shared/lib/iconosCategoria';
import { Button, Input } from '@/shared/ui';
import {
  useConfigActualizarCategoriaMutation,
  useConfigCrearCategoriaMutation,
  type CambiosCategoria,
} from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { COLORES_CATEGORIA, NOMBRE_MAXIMO, esquemaCategoria } from '../schemas/categoria';
import { AlertaError } from './AlertaError';
import { esProtegida } from './categorias';

interface Props {
  tipo: Categoria['tipo'];
  /** Categoría a editar; sin ella, se crea una nueva. */
  categoria?: Categoria;
  /** `orden` para una categoría nueva (al final). */
  ordenNueva: number;
  onHecho: () => void;
  onCancelar: () => void;
}

type Errores = Partial<Record<'nombre', string>>;

/** Alta o edición de una categoría: nombre, color (muestras accesibles) e icono del catálogo. */
export function FormCategoria({ tipo, categoria, ordenNueva, onHecho, onCancelar }: Props) {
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
  const estiloTono = estiloCategoria(color);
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

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-texto">{t('categorias.icono')}</legend>
        <div className="grid max-h-56 grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 overflow-y-auto overscroll-contain p-0.5 sm:max-h-none sm:overflow-visible">
          {CLAVES_ICONO.map((clave) => {
            const { icono: Icono, nombre: nombreIcono } = CATALOGO_ICONOS[clave];
            const activo = clave === icono;
            return (
              <label key={clave} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`${idColor}-icono`}
                  value={clave}
                  checked={activo}
                  onChange={() => setIcono(clave)}
                  className="peer sr-only"
                  aria-label={nombreIcono[idioma]}
                />
                <span
                  aria-hidden="true"
                  className={cx(
                    'flex size-11 items-center justify-center rounded-xl border-2 transition-colors',
                    'peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-superficie',
                    activo ? 'k-icono-categoria border-current' : 'border-transparent text-apagado hover:bg-superficie-2 hover:text-texto',
                  )}
                  style={activo ? estiloTono : undefined}
                >
                  <Icono className="size-5" />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <AlertaError mensaje={errorEnvio} />

      <div className="flex justify-end gap-2">
        <Button variante="secundario" onClick={onCancelar}>
          {t('accion.cancelar')}
        </Button>
        <Button type="submit" cargando={estadoCrear.isLoading || estadoActualizar.isLoading}>
          {t('accion.guardar')}
        </Button>
      </div>
    </form>
  );
}
