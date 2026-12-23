import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import toast from 'react-hot-toast';
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Equal, Lock } from 'lucide-react';
import type { Categoria } from '@/shared/api/catalogos';
import { useNombreCategoria } from '@/shared/hooks/useNombreCategoria';
import { useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { IconoCategoria, SegmentedControl, Sheet } from '@/shared/ui';
import { useConfigActualizarCategoriaMutation, useConfigReordenarCategoriasMutation } from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { AlertaError } from './AlertaError';
import { deTipo, esProtegida, moverA } from './categorias';
import { CLASE_GRUPO_FILAS, FilaAccion } from './FilaAccion';
import { FormCategoria } from './FormCategoria';
import { CLASE_TIRADOR } from './hoja';
import { useArrastre } from './useArrastre';

type Tipo = Categoria['tipo'];

interface Props {
  categorias: readonly Categoria[];
  /** «Añadir» vive en la cabecera de la página: el alta la controla ella. */
  creando: boolean;
  onCreando: (abierto: boolean) => void;
}

const CLASE_ICONO =
  'flex size-11 shrink-0 items-center justify-center rounded-lg text-apagado transition-colors hover:bg-superficie-2 hover:text-texto disabled:pointer-events-none disabled:opacity-30';

/**
 * Móvil (3A): categorías en la propia página, con pestañas Gasto e Ingreso (reglas, sección 8:
 * nunca mezcladas). Tocar una fila la edita; archivar va dentro de la edición. Se ordenan
 * arrastrando el asa; con teclado, flechas arriba y abajo sobre el asa; y con lector de
 * pantalla, «Subir/Bajar una posición» dentro de la edición. Cada cambio se anuncia.
 */
export function SeccionCategoriasMovil({ categorias, creando, onCreando }: Props) {
  const t = useT('configuracion');
  const nombreCategoria = useNombreCategoria();
  const [tipo, setTipo] = useState<Tipo>('gasto');
  const [editando, setEditando] = useState<Categoria | null>(null);
  const [eligiendoIcono, setEligiendoIcono] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState('');
  // Orden mostrado mientras la base guarda el nuevo (sin saltos hasta que llega la lista nueva).
  const [ordenLocal, setOrdenLocal] = useState<{ base: readonly Categoria[]; ids: readonly string[] } | null>(null);
  const enfocar = useRef<string | null>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [actualizar, estadoActualizar] = useConfigActualizarCategoriaMutation();
  const [reordenarCategorias] = useConfigReordenarCategoriasMutation();

  const nActivas = (tp: Tipo) => deTipo(categorias, tp, false).length;
  const delServidor = deTipo(categorias, tipo, false);
  const activas =
    ordenLocal !== null && ordenLocal.base === categorias
      ? [...delServidor].sort((a, b) => ordenLocal.ids.indexOf(a.id) - ordenLocal.ids.indexOf(b.id))
      : delServidor;
  const archivadas = deTipo(categorias, tipo, true);
  const ordenNueva = categorias.reduce((max, c) => Math.max(max, c.orden), 0) + 1;
  const nombreTipo = t(tipo === 'gasto' ? 'categorias.gasto' : 'categorias.ingreso');

  // Tras moverla con el teclado, el foco sigue en el asa de la misma categoría.
  useEffect(() => {
    if (enfocar.current === null) return;
    lista.current?.querySelector<HTMLElement>(`[data-asa="${enfocar.current}"]`)?.focus();
    enfocar.current = null;
  }, [activas]);

  /** Guarda el nuevo orden: `cambios` solo trae las que cambian (reutiliza sus huecos de orden). */
  const mover = async (desde: number, hasta: number) => {
    const cambios = moverA(activas, desde, hasta);
    const movida = activas[desde];
    if (cambios.length === 0 || movida === undefined) return;
    const nueva = [...activas];
    nueva.splice(desde, 1);
    nueva.splice(hasta, 0, movida);
    setOrdenLocal({ base: categorias, ids: nueva.map((c) => c.id) });
    setAnuncio(t('categorias.posicion', { nombre: nombreCategoria(movida), n: hasta + 1, total: activas.length }));
    setError(null);
    try {
      await reordenarCategorias(cambios).unwrap();
    } catch (e) {
      setOrdenLocal(null);
      setError(t(claveError(e, {}) === 'error.red' ? 'error.red' : 'categorias.errorOrden'));
    }
  };

  const archivar = async (c: Categoria, archivada: boolean) => {
    if (esProtegida(c)) return;
    setError(null);
    try {
      await actualizar({ id: c.id, cambios: { archivada } }).unwrap();
      if (archivada) {
        setEditando(null);
        toast.success(t('categorias.archivadaHecho', { nombre: nombreCategoria(c) }));
      }
    } catch (e) {
      setError(t(claveError(e)));
    }
  };

  // ---------------------------------------------------------------- Arrastre con el asa
  // La fila no sale de la lista y la página se desplaza sola cerca de la cabecera o la barra.
  const { arrastre, desplazamiento, asa } = useArrastre(lista, (desde, hasta) => void mover(desde, hasta));

  const teclas = (e: KeyboardEvent<HTMLButtonElement>, c: Categoria, i: number) => {
    const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (delta === 0) return;
    e.preventDefault();
    if (i + delta < 0 || i + delta >= activas.length) return;
    enfocar.current = c.id;
    void mover(i, i + delta);
  };

  const indiceEditando = editando === null ? -1 : activas.findIndex((c) => c.id === editando.id);

  return (
    <section aria-labelledby="config-categorias-movil" className="flex flex-col gap-3">
      <h2 id="config-categorias-movil" className="sr-only">
        {t('categorias.titulo')}
      </h2>
      <SegmentedControl
        etiqueta={t('categorias.tipo')}
        anchoCompleto
        opciones={[
          { valor: 'gasto', etiqueta: t('categorias.pestana', { tipo: t('categorias.gasto'), n: nActivas('gasto') }) },
          { valor: 'ingreso', etiqueta: t('categorias.pestana', { tipo: t('categorias.ingreso'), n: nActivas('ingreso') }) },
        ]}
        valor={tipo}
        onChange={(v) => {
          setTipo(v);
          setError(null);
        }}
      />

      <AlertaError mensaje={error} />

      {activas.length === 0 ? (
        <p className="text-sm text-apagado">{t('categorias.vacio')}</p>
      ) : (
        <ul ref={lista} aria-label={nombreTipo} className={CLASE_GRUPO_FILAS}>
          {activas.map((c, i) => {
            const enMovimiento = arrastre?.id === c.id;
            const dy = desplazamiento(i);
            return (
              <li
                key={c.id}
                className={cx(
                  'relative flex items-center bg-superficie',
                  arrastre !== null && !enMovimiento && 'transition-transform duration-150',
                  enMovimiento && 'z-10 shadow-tarjeta',
                )}
                style={dy === 0 ? undefined : { transform: `translateY(${dy}px)` }}
              >
                <button
                  type="button"
                  onClick={() => setEditando(c)}
                  aria-label={t('categorias.editar', { nombre: nombreCategoria(c) })}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left transition-colors hover:bg-superficie-2"
                >
                  <IconoCategoria categoria={c} tamano="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium text-texto">{nombreCategoria(c)}</span>
                  {esProtegida(c) && <Lock aria-hidden="true" className="size-4 text-tenue" />}
                </button>
                <button
                  type="button"
                  data-asa={c.id}
                  aria-label={t('categorias.mover', { nombre: nombreCategoria(c) })}
                  aria-describedby="config-categorias-mover-ayuda"
                  className={cx(CLASE_ICONO, 'mr-1 cursor-grab touch-none active:cursor-grabbing')}
                  {...asa(c.id, i)}
                  onKeyDown={(e) => teclas(e, c, i)}
                >
                  <Equal aria-hidden="true" className="size-5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-1 text-sm text-apagado">{t('categorias.ayudaLista')}</p>
      <p id="config-categorias-mover-ayuda" className="sr-only">
        {t('categorias.moverAyuda')}
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {anuncio}
      </p>

      {archivadas.length > 0 && (
        <details className="pt-1">
          <summary className="flex min-h-11 cursor-pointer items-center px-1 text-sm font-medium text-apagado hover:text-texto">
            {t('categorias.archivadas', { n: archivadas.length })}
          </summary>
          <p className="mt-1 px-1 text-xs text-apagado">{t('categorias.archivadasAyuda')}</p>
          <ul className={cx(CLASE_GRUPO_FILAS, 'mt-2')}>
            {archivadas.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-3 pl-4">
                <IconoCategoria categoria={c} tamano="sm" />
                <span className="min-w-0 flex-1 truncate text-sm text-apagado">{nombreCategoria(c)}</span>
                <button
                  type="button"
                  className={cx(CLASE_ICONO, 'mr-1')}
                  aria-label={t('categorias.desarchivar', { nombre: nombreCategoria(c) })}
                  onClick={() => void archivar(c, false)}
                >
                  <ArchiveRestore aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {(creando || editando !== null) && (
        <Sheet
          abierto
          onCerrar={() => {
            setEditando(null);
            onCreando(false);
          }}
          className={CLASE_TIRADOR}
          titulo={editando === null ? t('categorias.formNueva', { tipo: nombreTipo.toLowerCase() }) : t('categorias.formEditar')}
        >
          <div className="flex flex-col gap-5">
            <FormCategoria
              key={editando?.id ?? 'nueva'}
              tipo={tipo}
              ordenNueva={ordenNueva}
              {...(editando !== null ? { categoria: editando } : {})}
              onHecho={() => {
                toast.success(t('categorias.guardado'));
                setEditando(null);
                onCreando(false);
              }}
              onCancelar={() => {
                setEditando(null);
                onCreando(false);
              }}
              onEligiendoIcono={setEligiendoIcono}
            />
            {editando !== null && !eligiendoIcono && (
              <>
                <section aria-label={t('categorias.orden')} className="flex flex-col gap-2">
                  <h3 className="px-1 text-sm text-apagado">{t('categorias.orden')}</h3>
                  <div className={CLASE_GRUPO_FILAS}>
                    <FilaAccion
                      icono={<ArrowUp className="size-5" />}
                      titulo={t('categorias.subirUna')}
                      deshabilitada={indiceEditando <= 0}
                      onClick={() => void mover(indiceEditando, indiceEditando - 1)}
                    />
                    <FilaAccion
                      icono={<ArrowDown className="size-5" />}
                      titulo={t('categorias.bajarUna')}
                      deshabilitada={indiceEditando < 0 || indiceEditando >= activas.length - 1}
                      onClick={() => void mover(indiceEditando, indiceEditando + 1)}
                    />
                  </div>
                </section>
                {esProtegida(editando) ? (
                  <p className="px-1 text-sm text-apagado">{t('categorias.protegida')}</p>
                ) : (
                  <div className={CLASE_GRUPO_FILAS}>
                    <FilaAccion
                      icono={<Archive className="size-5" />}
                      titulo={t('categorias.archivarAccion')}
                      texto={t('categorias.archivarAyuda')}
                      peligro
                      cargando={estadoActualizar.isLoading}
                      onClick={() => void archivar(editando, true)}
                    />
                  </div>
                )}
                {editando.clave === 'rendimientos' && (
                  <p className="px-1 text-sm text-apagado">{t('categorias.ayudaRendimientos')}</p>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </section>
  );
}
