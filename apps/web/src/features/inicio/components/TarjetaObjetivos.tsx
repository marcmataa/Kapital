import { useState } from 'react';
import toast from 'react-hot-toast';
import { Pencil, Trash2 } from 'lucide-react';
import { useEliminarObjetivoMutation } from '@/shared/api/catalogos';
import { useIdioma, useT } from '@/shared/i18n';
import { cx } from '@/shared/lib/cx';
import { Button, Card, Sheet } from '@/shared/ui';
import { useInicioProgresoObjetivosQuery, type ProgresoObjetivo } from '../api/inicioApi';
import { useTextosObjetivo } from '../hooks/useTextosObjetivo';
import { mesLargo } from '../lib/calculos';
import { estadoObjetivo } from '../lib/objetivos';
import { BarraObjetivo, enRojo, PastillaEstado } from './BarraObjetivo';
import { ErrorCarga, Esqueleto } from './Estados';
import { FormObjetivo } from './FormObjetivo';

interface Props {
  hoy: string;
}

/** Botón de icono de cada objetivo: área táctil de 44 px en móvil (area-tactil) y foco visible. */
const CLASE_ICONO =
  'area-tactil inline-flex size-8 items-center justify-center rounded-lg text-apagado transition-colors hover:bg-superficie-2 hover:text-texto focus-visible:outline-2 focus-visible:outline-acento';

function esErrorRed(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { codigo?: unknown }).codigo === 'red';
}

/**
 * Objetivos del mes en curso (`progreso_objetivos`, SQL):
 * - Ahorro mensual: balance del mes (hasta hoy) frente al importe, en una barra con el 0 marcado
 *   (un balance negativo se dibuja hacia la izquierda) y la marca del objetivo; si falta, cuánto,
 *   cuántos días quedan y cuánto hay que ahorrar al día.
 * - Límite de categoría: gasto neto de la categoría frente al límite; pasarse es «Te has pasado X».
 * Cada objetivo lleva su estado con icono, texto y color (nunca solo el color), y dos botones:
 * editar (todos los campos, en una hoja con el mismo formulario del alta) y eliminar (pide
 * confirmación nombrando el objetivo). Eliminar lo borra de la base, igual que en Configuración: deja de
 * contar en Inicio y en el análisis. Al guardar, la etiqueta 'Objetivos' refresca la lista sola.
 */
export function TarjetaObjetivos({ hoy }: Props) {
  const t = useT('inicio');
  const tc = useT('common');
  const { locale } = useIdioma();
  const progreso = useInicioProgresoObjetivosQuery(hoy);
  const [formAbierto, setFormAbierto] = useState(false);
  const [editando, setEditando] = useState<ProgresoObjetivo | null>(null);
  const [eliminando, setEliminando] = useState<ProgresoObjetivo | null>(null);
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);
  const [eliminarObjetivo, estadoEliminar] = useEliminarObjetivoMutation();

  const { nombre, progreso: textoProgreso, detalle } = useTextosObjetivo();

  const datos = progreso.currentData;

  const pedirEliminar = (o: ProgresoObjetivo) => {
    setErrorEliminar(null);
    setEliminando(o);
  };

  const eliminar = async (o: ProgresoObjetivo) => {
    setErrorEliminar(null);
    try {
      await eliminarObjetivo(o.objetivo_id).unwrap();
      toast.success(t('objetivos.eliminado'));
      setEliminando(null);
    } catch (e) {
      setErrorEliminar(esErrorRed(e) ? tc('error.red') : t('objetivos.errorEliminar'));
    }
  };

  return (
    <Card
      titulo={t('objetivos.titulo', { mes: mesLargo(hoy, locale) })}
      accion={
        !formAbierto && (
          <Button variante="secundario" tamano="sm" onClick={() => setFormAbierto(true)}>
            {t('objetivos.anadir')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {progreso.isError ? (
          <ErrorCarga onReintentar={() => void progreso.refetch()} />
        ) : datos === undefined ? (
          <>
            <Esqueleto className="h-10" />
            <Esqueleto className="h-10" />
          </>
        ) : datos.length === 0 ? (
          !formAbierto && <p className="text-sm text-apagado">{t('objetivos.vacio')}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {datos.map((o) => {
              const estado = estadoObjetivo(o);
              const titulo = nombre(o);
              const linea = detalle(o);
              const texto = textoProgreso(o);
              const textoEstado = t(`objetivos.estado.${estado}`);
              return (
                <li key={o.objetivo_id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="text-texto">{titulo}</span>
                      <span className="flex shrink-0 items-center">
                        <button
                          type="button"
                          className={CLASE_ICONO}
                          aria-label={t('objetivos.editar', { objetivo: titulo })}
                          onClick={() => setEditando(o)}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </button>
                        <button
                          type="button"
                          className={CLASE_ICONO}
                          aria-label={t('objetivos.eliminar', { objetivo: titulo })}
                          onClick={() => pedirEliminar(o)}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <PastillaEstado estado={estado} />
                      <span className={cx('cifras', enRojo(estado) ? 'text-negativo' : 'text-apagado')}>
                        {texto}
                      </span>
                    </span>
                  </div>
                  <BarraObjetivo
                    objetivo={o}
                    estado={estado}
                    etiqueta={titulo}
                    texto={[texto, textoEstado, ...(linea === null ? [] : [linea])].join(' · ')}
                  />
                  {linea !== null && (
                    <p
                      data-testid="detalle-objetivo"
                      className={cx('cifras text-xs', enRojo(estado) ? 'text-negativo' : 'text-apagado')}
                    >
                      {linea}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {formAbierto && <FormObjetivo onHecho={() => setFormAbierto(false)} onCancelar={() => setFormAbierto(false)} />}
      </div>

      <Sheet abierto={editando !== null} onCerrar={() => setEditando(null)} titulo={t('form.tituloEditar')}>
        {editando !== null && (
          <FormObjetivo
            plano
            objetivo={{
              id: editando.objetivo_id,
              tipo: editando.tipo,
              categoria_id: editando.categoria_id,
              importe: editando.importe,
            }}
            onHecho={() => {
              toast.success(t('objetivos.guardado'));
              setEditando(null);
            }}
            onCancelar={() => setEditando(null)}
          />
        )}
      </Sheet>

      <Sheet abierto={eliminando !== null} onCerrar={() => setEliminando(null)} titulo={t('objetivos.eliminarTitulo')}>
        {eliminando !== null && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-texto">{t('objetivos.eliminarConfirmar', { objetivo: nombre(eliminando) })}</p>
            {errorEliminar !== null && (
              <p role="alert" className="text-sm font-medium text-negativo">
                {errorEliminar}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variante="secundario" anchoCompleto className="sm:w-auto" onClick={() => setEliminando(null)}>
                {tc('accion.cancelar')}
              </Button>
              <Button
                variante="peligro"
                anchoCompleto
                className="sm:w-auto"
                cargando={estadoEliminar.isLoading}
                onClick={() => void eliminar(eliminando)}
              >
                {t('objetivos.eliminarSi')}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </Card>
  );
}
