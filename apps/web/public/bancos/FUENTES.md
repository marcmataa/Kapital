# Logos de bancos: fuentes

Todos los ficheros vienen de Wikimedia Commons. Se descargaron el 2026-10-19 en una carpeta aparte, porque se trataban como contenido no confiable.

## Cómo se sanearon

Se reconstruyeron con una lista blanca de elementos y atributos:

- **Elementos permitidos:** `svg`, `g`, `path`, `rect`, `circle`, `defs`, gradientes, `clipPath`, `mask`, `use` y `style`.
- **Eliminado:**
  - `<script>`, `<foreignObject>`, `<metadata>` y `<title>`;
  - los atributos de Inkscape y Sodipodi;
  - los atributos `on*`;
  - `javascript:` y `data:`;
  - los `href` que no son `#fragmento`;
  - `url()` externas, `@import`, DOCTYPE, entidades y comentarios.
- **Se conserva el `viewBox`.** En algunos logos se recortó al símbolo para que se lea en la baldosa de 40 px. En esos casos también se quitaron los trazos del texto.

Los logos son **marcas registradas** de sus titulares. Commons los publica como dominio público por ser logotipos simples (umbral de originalidad), pero eso no afecta a los derechos de marca. Aquí se usan solo para identificar el banco de cada cuenta.

| Fichero | Original en Commons | Licencia en Commons | Variante usada |
|---|---|---|---|
| `caixabank.svg` | [File:Logo CaixaBank.svg](https://commons.wikimedia.org/wiki/File:Logo_CaixaBank.svg) | Dominio público | Símbolo (estrella), sin el texto |
| `santander.svg` | [File:Banco Santander Logotipo.svg](https://commons.wikimedia.org/wiki/File:Banco_Santander_Logotipo.svg) | Dominio público | Símbolo (llama), recortando el `viewBox` |
| `bbva.svg` | [File:BBVA logo 2025.svg](https://commons.wikimedia.org/wiki/File:BBVA_logo_2025.svg) | Dominio público | Baldosa cuadrada: el logotipo completo en blanco sobre su azul (#001391), al 80 % del ancho y centrado (2026-10-27: en la baldosa blanca el logotipo, tan ancho, se veía diminuto) |
| `sabadell.svg` | [File:Logotipo del Banco Sabadell.svg](https://commons.wikimedia.org/wiki/File:Logotipo_del_Banco_Sabadell.svg) | Dominio público | Símbolo cuadrado «BS» (se corrigió el `viewBox`, que en el original no encuadraba el dibujo) |
| `bankinter.svg` | [File:Bankinter.svg](https://commons.wikimedia.org/wiki/File:Bankinter.svg) | Dominio público | Logotipo completo (se añadió el `viewBox` 0 0 400 70) |
| `ing.svg` | [File:ING Group (wordmark).svg](https://commons.wikimedia.org/wiki/File:ING_Group_(wordmark).svg) | Dominio público | Logotipo «ING», sin león: no hay versión del león en Commons |
| `unicaja.svg` | [File:Unicaja logo.svg](https://commons.wikimedia.org/wiki/File:Unicaja_logo.svg) | Dominio público | Símbolo (abanico verde), sin el texto |
| `revolut.svg` | [File:Revolut logo.svg](https://commons.wikimedia.org/wiki/File:Revolut_logo.svg) | Dominio público | Logotipo completo |
| `trade_republic.svg` | [File:Trade Republic logo 2021.svg](https://commons.wikimedia.org/wiki/File:Trade_Republic_logo_2021.svg) | Dominio público | Logotipo apilado completo |

**Sin logo:** `openbank`. En Commons no hay ningún SVG oficial de Openbank (solo un GIF y fotos), así que la app muestra sus iniciales (respaldo de `BankLogo`).

## Ampliación del catálogo (2026-12-23)

Estos logos vienen de la **web oficial** de cada banco, no de Commons. Se descargaron el 2026-12-23 en una carpeta aparte y se sanearon con la misma lista blanca de arriba. Además se quitaron `<metadata>` (XMP) y las instrucciones `<?…?>`. No se redibujó ni se recoloreó nada.

| Fichero | Origen (web oficial) | Variante |
|---|---|---|
| `abanca.svg` | abanca.com · `/img/internas/logo-primary-….svg` | Logotipo de la cabecera |
| `b100.svg` | b100.es · `/Logo-B100.svg` | Logotipo |
| `banca_march.svg` | bancamarch.es · SVG en línea de la cabecera | Logotipo |
| `caixa_enginyers.svg` | caixaenginyers.com · `/o/webpublica-theme/images/favicons/safari-pinned-tab.svg` | Símbolo cuadrado |
| `cajamar.svg` | cajamar.es · `/frontend/img/cajamar/logo.svg` | Logotipo |
| `ibercaja.svg` | ibercaja.es · `/public/IBE/img/ibercaja-symbol.svg` | Símbolo, sin el texto |
| `imagin.svg` | imagin.com · `/content/dam/caixabank-imagin/branding-logos/logo-imagin-color-w.svg` | Símbolo cuadrado |
| `mediolanum.svg` | bancomediolanum.es · `/documents/20117/0/logo.svg/…` | Logotipo |
| `myinvestor.svg` | cdn.myinvestor.es · `/public/assets/Logos/myinvestor_imagotipo.svg` | Imagotipo |
| `triodos.svg` | triodos.es · `/webfiles/…/static/img/svg/logo-triodos-bank.svg` | Logotipo |

### Iconos oficiales en PNG (2026-12-23)

Si no había SVG usable, se probó **un solo intento por banco**: el `apple-touch-icon` que enlaza su web o, si no enlaza ninguno, la ruta estándar `/apple-touch-icon.png`. No se eludió ningún bloqueo. Solo se aceptan si son PNG reales de 128 px o más. Se copiaron conservando únicamente los chunks de imagen (`IHDR`, `PLTE`, `tRNS`, `IDAT`, `IEND`): se quitaron los metadatos (texto, gamma, etc.) y los píxeles no se tocaron.

| Fichero | Origen (web oficial) | Tamaño | Cómo se muestra |
|---|---|---|---|
| `n26.png` | n26.com · `/_build/logo-256x256.png` | 256 px | Baldosa propia (blanco sobre su verde) |
| `kutxabank.png` | kutxabank.es · `/apple-touch-icon.png` | 152 px | Sobre la baldosa blanca (la «k» negra con fondo transparente) |
| `pibank.png` | pibank.es · `/wp-content/themes/pibank/_/img/icons/apple-touch-icon.png` | 180 px | Baldosa propia (amarillo) |
| `renta4.png` | r4.com · `/content/dam/rentabanco/r4/logos/favicon_banco_192_new.png` | 192 px | Baldosa propia (blanco sobre gris oscuro) |
| `wise.png` | wise.com · `/public-resources/assets/icons/wise-personal/apple_touch_icon.png` | 180 px | Baldosa propia (verde) |

### Logos aportados por el usuario (2026-12-23)

Los 8 que faltaban. PNG cuadrados de 512 px, ya con su fondo (se muestran como baldosa propia, a sangre). Logos y marcas de sus titulares; solo para identificar cada banco. No se descargaron de las webs oficiales. Se copiaron con el mismo filtro de chunks que los anteriores (no había metadatos que quitar).

| Archivo | Origen | Cambios |
|---|---|---|
| `andbank.png`, `arquia.png` | github.com/davidpru/bancos-logos (b0f9930) | centrado sobre blanco |
| `deutsche_bank.png` | mismo repositorio | centrado sobre blanco |
| `eurocaja_rural.png` | mismo repositorio | fondo verde ampliado a cuadrado |
| `laboral_kutxa.png` | mismo repositorio | solo el símbolo, sin el nombre |
| `caja_rural.png` | mismo repositorio, archivo ruralvia-grupo-caja-rural | centrado; versión en negro |
| `bunq.png` | npm simple-icons 16.41.0 | versión en negro |
| `paypal.png` | npm simple-icons 16.41.0 | color de marca #002991 |

El repositorio de origen no incluye archivo de licencia.
