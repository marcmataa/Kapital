import { useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronDown, Copy, Pencil, Plus, RotateCcw, Smartphone, Sparkles } from 'lucide-react';
import { useIdioma, useT } from '@/shared/i18n';
import { configApp } from '@/shared/lib/env';
import { formatearFechaHora } from '@/shared/lib/fechas';
import { cx } from '@/shared/lib/cx';
import { Badge, Button, Card, Sheet, Spinner } from '@/shared/ui';
import { useConfigListarTokensQuery, useConfigRevocarTokenMutation, type TokenApi } from '../api/configuracionApi';
import { claveError } from '../api/errores';
import { useHoyUsuario } from '@/shared/hooks/useHoyUsuario';
import { AlertaError } from './AlertaError';
import { DialogoCrearToken } from './DialogoCrearToken';
import { CLASE_GRUPO_FILAS, FilaAccion } from './FilaAccion';
import { CLASE_BOTON, CLASE_BOTONES, CLASE_TIRADOR } from './hoja';

/** Campos del cuerpo de `registrar_movimiento` (nombres de la API, no se traducen). */
const CAMPOS = [
  ['token', 'atajo.campoToken'],
  ['tipo', 'atajo.campoTipo'],
  ['importe', 'atajo.campoImporte'],
  ['concepto', 'atajo.campoConcepto'],
  ['categoria', 'atajo.campoCategoria'],
  ['metodo', 'atajo.campoMetodo'],
  ['fecha', 'atajo.campoFecha'],
  ['comercio', 'atajo.campoComercio'],
  ['desde', 'atajo.campoDesde'],
  ['hacia', 'atajo.campoHacia'],
  ['clave', 'atajo.campoClave'],
] as const;

/** URL pública del RPC del atajo (la URL del proyecto no es secreta; la clave no se muestra). */
export function urlAtajo(): string {
  const base = configApp.ok ? configApp.config.url.replace(/\/+$/, '') : '<VITE_SUPABASE_URL>';
  return `${base}/rest/v1/rpc/registrar_movimiento`;
}

function ConfirmarRevocar({ token, onCerrar }: { token: TokenApi; onCerrar: () => void }) {
  const t = useT('configuracion');
  const [revocar, { isLoading }] = useConfigRevocarTokenMutation();
  const [error, setError] = useState<string | null>(null);

  const confirmar = async () => {
    setError(null);
    try {
      await revocar(token.id).unwrap();
      toast.success(t('atajo.revocadoHecho'));
      onCerrar();
    } catch (e) {
      setError(t(claveError(e)));
    }
  };

  return (
    <Sheet
      abierto
      onCerrar={onCerrar}
      titulo={t('atajo.revocarTitulo')}
      className={CLASE_TIRADOR}
      pie={
        <div className={CLASE_BOTONES}>
          <Button variante="secundario" className={CLASE_BOTON} onClick={onCerrar}>
            {t('accion.cancelar')}
          </Button>
          <Button variante="peligro" className={CLASE_BOTON} cargando={isLoading} onClick={() => void confirmar()}>
            {t('atajo.revocarSi')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-texto">{t('atajo.revocarConfirmar', { nombre: token.nombre })}</p>
        <AlertaError mensaje={error} />
      </div>
    </Sheet>
  );
}

/** Tokens del atajo del iPhone: lista (sin hash), crear (se ve una vez), revocar e instrucciones. */
export function SeccionAtajo() {
  const t = useT('configuracion');
  const tc = useT('common');
  const { locale } = useIdioma();
  const { zona } = useHoyUsuario();
  const { data: tokens, isLoading, isError, refetch } = useConfigListarTokensQuery();
  const [creando, setCreando] = useState(false);
  const [revocando, setRevocando] = useState<TokenApi | null>(null);

  return (
    <Card aria-labelledby="config-atajo" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="config-atajo" className="text-base font-semibold text-texto">
            {t('atajo.titulo')}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-texto">{t('atajo.descripcion')}</p>
          <p className="mt-1 max-w-prose text-sm text-apagado">{t('atajo.categorias')}</p>
          <p className="mt-1 max-w-prose text-sm text-apagado">{t('atajo.tokens')}</p>
        </div>
        <Button variante="secundario" onClick={() => setCreando(true)}>
          {t('atajo.crear')}
        </Button>
      </div>

      {isLoading ? (
        <Spinner className="self-start" />
      ) : isError ? (
        <div className="flex items-center gap-3 border-t border-borde pt-3">
          <p className="text-sm text-negativo">{t('error.carga')}</p>
          <Button variante="fantasma" tamano="sm" onClick={() => void refetch()}>
            {tc('accion.reintentar')}
          </Button>
        </div>
      ) : tokens === undefined || tokens.length === 0 ? (
        <p className="border-t border-borde pt-3 text-sm text-apagado">{t('atajo.vacio')}</p>
      ) : (
        <ul className="flex flex-col">
          {tokens.map((tk) => (
            <li key={tk.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-borde py-3">
              <div className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 font-semibold text-texto">
                  <span className="truncate">{tk.nombre}</span>
                  {tk.revocado && <Badge tono="negativo">{t('atajo.revocado')}</Badge>}
                </span>
                <span className="text-sm text-apagado">
                  {tk.ultimo_uso === null
                    ? t('atajo.sinUso')
                    : t('atajo.ultimoUso', { fecha: formatearFechaHora(tk.ultimo_uso, locale, zona) })}
                  {' · '}
                  {t('atajo.creado', { fecha: formatearFechaHora(tk.created_at, locale, zona) })}
                </span>
              </div>
              {!tk.revocado && (
                <Button
                  variante="secundario"
                  tamano="sm"
                  aria-label={t('atajo.revocarNombre', { nombre: tk.nombre })}
                  onClick={() => setRevocando(tk)}
                >
                  {t('atajo.revocar')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <details className="border-t border-borde pt-3">
        <summary className="cursor-pointer text-sm font-medium text-enlace">{t('atajo.instrucciones')}</summary>
        <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm text-apagado">
          <li>{t('atajo.paso1')}</li>
          <li>
            {t('atajo.paso2')}
            {/* La URL se copia con el botón o seleccionándola a mano (select-all: un toque la marca entera). */}
            <span className="mt-1.5 flex flex-wrap items-center gap-2">
              <code
                data-testid="url-atajo"
                className="rounded bg-superficie-2 px-1.5 py-0.5 font-mono text-xs break-all text-texto select-all"
              >
                {urlAtajo()}
              </code>
              <Button
                variante="secundario"
                tamano="sm"
                icono={<Copy aria-hidden="true" className="size-4" />}
                onClick={() => {
                  navigator.clipboard.writeText(urlAtajo()).then(
                    () => toast.success(t('atajo.urlCopiada')),
                    () => toast.error(t('atajo.copiarError')),
                  );
                }}
              >
                {t('atajo.copiarUrl')}
              </Button>
            </span>
          </li>
          <li>{t('atajo.paso3')}</li>
          <li>
            {t('atajo.paso4')}
            <ul className="mt-1 flex flex-col gap-1">
              {CAMPOS.map(([campo, clave]) => (
                <li key={campo}>
                  <code className="font-mono text-xs text-texto">{campo}</code>: {t(clave)}
                </li>
              ))}
            </ul>
          </li>
          <li>{t('atajo.paso5')}</li>
        </ol>
      </details>

      {creando && <DialogoCrearToken onCerrar={() => setCreando(false)} />}
      {revocando !== null && <ConfirmarRevocar token={revocando} onCerrar={() => setRevocando(null)} />}
    </Card>
  );
}

/** Copia la URL del atajo al portapapeles, con aviso. */
function BotonCopiarUrl({ variante = 'secundario' }: { variante?: 'primario' | 'secundario' }) {
  const t = useT('configuracion');
  return (
    <Button
      variante={variante}
      tamano="sm"
      className="min-h-11"
      icono={<Copy aria-hidden="true" className="size-4" />}
      onClick={() => {
        navigator.clipboard.writeText(urlAtajo()).then(
          () => toast.success(t('atajo.urlCopiada')),
          () => toast.error(t('atajo.copiarError')),
        );
      }}
    >
      {t('atajo.copiarUrl')}
    </Button>
  );
}

/**
 * Guía del atajo (4B): cinco pasos sencillos y, plegado en «Configuración avanzada», todo lo
 * técnico de siempre (URL, método, cabeceras, cada campo JSON y la respuesta): no se pierde nada.
 */
function SheetGuiaAtajo({ onCerrar }: { onCerrar: () => void }) {
  const t = useT('configuracion');
  const [avanzada, setAvanzada] = useState(false);
  const pasos = [
    { titulo: t('guia.paso1'), texto: t('guia.paso1Texto') },
    { titulo: t('guia.paso2'), texto: t('guia.paso2Texto') },
    { titulo: t('guia.paso3'), extra: <BotonCopiarUrl variante="primario" /> },
    { titulo: t('guia.paso4'), texto: t('guia.paso4Texto') },
    { titulo: t('guia.paso5'), texto: t('guia.paso5Texto') },
  ];
  return (
    <Sheet abierto onCerrar={onCerrar} titulo={t('guia.titulo')} className={CLASE_TIRADOR}>
      <div className="flex flex-col gap-4">
        <ol className={CLASE_GRUPO_FILAS}>
          {pasos.map((p, i) => (
            <li key={p.titulo} className="flex gap-3 px-4 py-3">
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-acento-suave text-sm font-semibold text-acento"
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-semibold text-texto">{p.titulo}</span>
                {p.texto !== undefined && <span className="text-sm text-apagado">{p.texto}</span>}
                {p.extra !== undefined && <span className="mt-1">{p.extra}</span>}
              </div>
            </li>
          ))}
        </ol>

        <div className={CLASE_GRUPO_FILAS}>
          <button
            type="button"
            aria-expanded={avanzada}
            aria-controls="atajo-avanzada"
            onClick={() => setAvanzada((v) => !v)}
            className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-superficie-2"
          >
            <Pencil aria-hidden="true" className="size-5 shrink-0 text-texto" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold text-texto">{t('guia.avanzada')}</span>
              <span className="text-sm text-apagado">{t('guia.avanzadaAyuda')}</span>
            </span>
            <ChevronDown aria-hidden="true" className={cx('size-4 text-apagado transition-transform', avanzada && 'rotate-180')} />
          </button>
          {avanzada && (
            <ol id="atajo-avanzada" className="flex list-decimal flex-col gap-2 py-3 pr-4 pl-9 text-sm text-apagado">
              <li>{t('atajo.paso1')}</li>
              <li>
                {t('atajo.paso2')}
                <span className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code
                    data-testid="url-atajo"
                    className="rounded bg-superficie-2 px-1.5 py-0.5 font-mono text-xs break-all text-texto select-all"
                  >
                    {urlAtajo()}
                  </code>
                  <BotonCopiarUrl />
                </span>
              </li>
              <li>{t('atajo.paso3')}</li>
              <li>
                {t('atajo.paso4')}
                <ul className="mt-1 flex flex-col gap-1">
                  {CAMPOS.map(([campo, clave]) => (
                    <li key={campo}>
                      <code className="font-mono text-xs text-texto">{campo}</code>: {t(clave)}
                    </li>
                  ))}
                </ul>
              </li>
              <li>{t('atajo.paso5')}</li>
              <li className="list-none">{t('atajo.categorias')}</li>
              <li className="list-none">{t('atajo.tokens')}</li>
            </ol>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/**
 * Móvil (4A): «Conectar un iPhone» como acción principal, conectados arriba (con «Revocar» en
 * rojo y confirmación), revocados plegados y la guía paso a paso en «Cómo configurarlo».
 */
export function SeccionAtajoMovil() {
  const t = useT('configuracion');
  const tc = useT('common');
  const { locale } = useIdioma();
  const { zona } = useHoyUsuario();
  const { data: tokens, isLoading, isError, refetch } = useConfigListarTokensQuery();
  const [creando, setCreando] = useState(false);
  const [revocando, setRevocando] = useState<TokenApi | null>(null);
  const [guia, setGuia] = useState(false);
  const conectados = (tokens ?? []).filter((tk) => !tk.revocado);
  const revocados = (tokens ?? []).filter((tk) => tk.revocado);
  const uso = (tk: TokenApi) =>
    tk.ultimo_uso === null ? t('atajo.sinUso') : t('atajo.ultimoUso', { fecha: formatearFechaHora(tk.ultimo_uso, locale, zona) });

  return (
    <section aria-labelledby="config-atajo-movil" className="flex flex-col gap-4">
      <h2 id="config-atajo-movil" className="sr-only">
        {t('atajo.titulo')}
      </h2>
      <Card className="flex flex-col gap-3">
        <p className="text-sm text-apagado">{t('atajo.descripcion')}</p>
        <Button anchoCompleto icono={<Plus aria-hidden="true" className="size-4" />} onClick={() => setCreando(true)}>
          {t('atajo.conectar')}
        </Button>
      </Card>

      <section aria-labelledby="atajo-conectados" className="flex flex-col gap-2">
        <h3 id="atajo-conectados" className="px-1 text-sm text-apagado">
          {t('atajo.conectados')}
        </h3>
        {isLoading ? (
          <Spinner className="self-start" />
        ) : isError ? (
          <div className="flex items-center gap-3">
            <p className="text-sm text-negativo">{t('error.carga')}</p>
            <Button variante="fantasma" tamano="sm" onClick={() => void refetch()}>
              {tc('accion.reintentar')}
            </Button>
          </div>
        ) : conectados.length === 0 ? (
          <p className="px-1 text-sm text-apagado">{t('atajo.vacio')}</p>
        ) : (
          <ul className={CLASE_GRUPO_FILAS}>
            {conectados.map((tk) => (
              <li key={tk.id} className="flex min-h-16 items-center gap-3 py-2 pl-4">
                <Smartphone aria-hidden="true" className="size-5 shrink-0 text-texto" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold text-texto">{tk.nombre}</span>
                  <span className="text-sm text-apagado">{uso(tk)}</span>
                </span>
                <Button
                  variante="fantasma"
                  tamano="sm"
                  className="mr-2 min-h-11 font-semibold text-negativo! hover:bg-negativo-suave"
                  aria-label={t('atajo.revocarNombre', { nombre: tk.nombre })}
                  onClick={() => setRevocando(tk)}
                >
                  {t('atajo.revocar')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {revocados.length > 0 && (
        <details className={cx(CLASE_GRUPO_FILAS, 'group')}>
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-apagado [&::-webkit-details-marker]:hidden">
            <RotateCcw aria-hidden="true" className="size-5 shrink-0" />
            <span className="flex-1">{t('atajo.revocados', { n: revocados.length })}</span>
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="divide-y divide-borde border-t border-borde">
            {revocados.map((tk) => (
              <li key={tk.id} className="flex flex-col px-4 py-3">
                <span className="flex items-center gap-2 text-texto">
                  <span className="truncate">{tk.nombre}</span>
                  <Badge tono="negativo">{t('atajo.revocado')}</Badge>
                </span>
                <span className="text-sm text-apagado">
                  {uso(tk)} · {t('atajo.creado', { fecha: formatearFechaHora(tk.created_at, locale, zona) })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section aria-labelledby="atajo-ayuda" className="flex flex-col gap-2">
        <h3 id="atajo-ayuda" className="px-1 text-sm text-apagado">
          {t('atajo.ayuda')}
        </h3>
        <div className={CLASE_GRUPO_FILAS}>
          <FilaAccion
            icono={<Sparkles className="size-5" />}
            titulo={t('atajo.comoConfigurar')}
            texto={t('atajo.comoConfigurarAyuda')}
            onClick={() => setGuia(true)}
          />
        </div>
      </section>

      {creando && <DialogoCrearToken titulo={t('atajo.conectar')} onCerrar={() => setCreando(false)} />}
      {revocando !== null && <ConfirmarRevocar token={revocando} onCerrar={() => setRevocando(null)} />}
      {guia && <SheetGuiaAtajo onCerrar={() => setGuia(false)} />}
    </section>
  );
}
