import toast from 'react-hot-toast';
import { useUsuario } from '@/app/auth';
import { IDIOMAS, useIdioma, useT, type Idioma } from '@/shared/i18n';
import { Card, SegmentedControl } from '@/shared/ui';
import { useConfigActualizarIdiomaMutation } from '../api/configuracionApi';
import { SheetSeleccion } from './SheetSeleccion';

/** Cambia el idioma al momento y lo guarda en `perfiles.idioma`; si falla, vuelve al anterior. */
function useCambiarIdioma() {
  const t = useT('configuracion');
  const usuario = useUsuario();
  const { idioma, setIdioma } = useIdioma();
  const [guardar] = useConfigActualizarIdiomaMutation();

  const cambiar = async (nuevo: Idioma) => {
    if (nuevo === idioma) return;
    const anterior = idioma;
    setIdioma(nuevo);
    try {
      await guardar({ userId: usuario.id, idioma: nuevo }).unwrap();
    } catch {
      setIdioma(anterior);
      toast.error(t('idioma.error'));
    }
  };
  return { idioma, cambiar };
}

/** Idioma de la interfaz (tarjeta del escritorio). */
export function SeccionIdioma() {
  const t = useT('configuracion');
  const tc = useT('common');
  const { idioma, cambiar } = useCambiarIdioma();

  return (
    <Card aria-labelledby="config-idioma" className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 id="config-idioma" className="text-base font-semibold text-texto">
          {t('idioma.titulo')}
        </h2>
        <p className="mt-1 text-sm text-apagado">{t('idioma.descripcion')}</p>
      </div>
      <SegmentedControl
        etiqueta={t('idioma.titulo')}
        opciones={IDIOMAS.map((i) => ({ valor: i, etiqueta: tc(`idioma.${i}`) }))}
        valor={idioma}
        onChange={(i) => void cambiar(i)}
      />
    </Card>
  );
}

/** Móvil (3C): panel de selección del idioma sobre el menú. */
export function SheetIdioma({ onCerrar }: { onCerrar: () => void }) {
  const t = useT('configuracion');
  const tc = useT('common');
  const { idioma, cambiar } = useCambiarIdioma();
  return (
    <SheetSeleccion
      titulo={t('idioma.titulo')}
      subtitulo={t('idioma.descripcion')}
      opciones={IDIOMAS.map((i) => ({ valor: i, etiqueta: tc(`idioma.${i}`) }))}
      valor={idioma}
      onElegir={(i) => void cambiar(i)}
      onCerrar={onCerrar}
    />
  );
}
