# Correctorcillo

<img src="icons/icono-128.png" width="64" alt="">

Corrector ortográfico y gramatical en español rioplatense (con voseo) para Brave y Chromium, con inglés (EE. UU.) y portugués (Brasil) como opción.
Todo corre en el navegador: sin red, sin enviar lo que escribís.

![versión 0.9.0](https://img.shields.io/badge/versión-0.9.0-2563eb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-F9A03F?logo=pnpm&logoColor=white)
![esbuild](https://img.shields.io/badge/esbuild-FFCF00?logo=esbuild&logoColor=black)
![licencia MIT](https://img.shields.io/badge/licencia-MIT-22c55e)

## Qué hace

- **Ortografía** con diccionario `es_AR` y voseo (`tenés`, `mirá`). Las sugerencias se quedan con las palabras que se usan en el Río de la Plata, ordenadas por frecuencia en el corpus argentino («ahi» → «ahí», «ah»; nada de «phi»).
- **Idioma** a elección en las opciones: Español (Rioplatense), el completo; Inglés (Estados Unidos) o Portugués (Brasil), con ortografía por Hunspell en WebAssembly más espacios, puntuación, palabra repetida y mayúscula.
- **Sinónimos**: doble clic sobre una palabra y aparecen agrupados por sentido; un clic la reemplaza. Encuentra plurales y femeninos y los adapta («lindas» → «bonitas»). Local, con el tesauro de LibreOffice (`model/sinonimos.tsv.gz`).
- **Reescribir con IA**: al seleccionar una frase aparece «✎ Reescribir» con tres tonos (más formal, más natural, más claro), «Otra versión» y «Reemplazar». La IA no puede inventar palabras: cada versión pasa por el corrector y, si trae palabras que no existen, se vuelve a pedir prohibiéndolas (hasta 3 veces; si no, no se muestra). Usa la IA integrada del navegador (Gemini Nano, Prompt API o Rewriter API): corre en la compu y el texto no sale. Funciona en Google Chrome 138 o más nuevo; Brave no la trae y la extensión lo avisa. El modelo se descarga una vez desde las opciones.
- **Dos idiomas a la vez**: «Español (Rioplatense) + Inglés (Estados Unidos)» y «Portugués (Brasil) + Inglés (Estados Unidos)». Corrige en el idioma principal y no marca las palabras que existen en inglés («el meeting del deadline»).
- **Gramática y estilo** al estilo LanguageTool (`src/reglas.ts`): más de 50 reglas con explicación, por ejemplo «haber si» → «a ver si», «e echo» → «he hecho», «habían muchas» → «había», dequeísmo y queísmo, tildes diacríticas («¿que?», «para mi.», «no se si»), contracciones («de el» → «del»), espacios y puntuación, mayúscula tras punto y redundancias («subir arriba»).
- **Diccionario personal**: acepta flexiones (plurales y géneros) y las sugiere si escribís parecido.
- **Contexto** por pares de palabras (`contexto.bin.gz`): «que pazo con» → «pasó».
- **Aperturas ¿ y ¡** (`aperturas.tsv.gz`): si una pregunta o exclamación cierra sin abrir.
- **Comas** (`comas.tsv.gz`): marca solo las que el modelo da casi por seguras («Es caro pero vale» → «Es caro, pero vale»; «El, perro» → «El perro»).
- **Aprendizaje local** mientras escribís: prioriza los typos que corregís seguido, suma tus pares de palabras al contexto y recuerda «No marcar acá».
- **Opciones**: tu diccionario con buscador, de a 10 palabras por página, para agregar, editar y borrar (también varias a la vez, seleccionándolas); además ver, exportar e importar lo aprendido (palabras, correcciones, typos y bigramas).

En la página, mientras escribís:

- Subrayado rojo (ortografía), punteado ámbar (gramática, contexto, coma o signo) y punteado azul (estilo).
- **Clic sobre lo subrayado**: tarjeta con la categoría, la explicación y las correcciones a un clic. También con clic derecho.
- **Contador** en la esquina del campo con la cantidad de problemas; al hacer clic, panel con todos y su corrección.
- En las reglas: «Ignorar acá» o «Desactivar esta regla» (se reactivan desde las opciones).
- Anda también en campos donde el sitio apaga el corrector del navegador (`spellcheck="false"`), dentro de Shadow DOM y en iframes de editores; no corrige editores de código.

Clic en el ícono para elegir el idioma, tu diccionario y las reglas desactivadas.

## Cómo revisa un texto

```mermaid
flowchart LR
  A[Página] -->|check / suggest| B[background]
  B -->|tus palabras y lo aprendido| C[offscreen]
  C --> D[Motor]
  D --> E[Ortografía]
  D --> F[Contexto]
  D --> G["¿ / ¡"]
  D --> H[Comas]
  D --> R[Reglas de gramática]
  H --> A
  R --> A
```

El diccionario y los tres modelos se cargan una vez en `offscreen`. El `background` les suma tu diccionario personal y lo aprendido en tu navegador.

## Cómo aprende (en tu navegador)

```mermaid
flowchart TB
  A[Elegís una corrección de typo] --> B[Esa opción pasa al frente]
  C[Escribís frases válidas] --> D[Tus pares se suman al modelo de contexto]
  E[«No marcar acá» o una corrección de contexto] --> F[Se guarda ese par]
  B --> G[Exportar / importar incluye todo]
  D --> G
  F --> G
```

Los modelos base (`contexto`, `aperturas`, `comas`) vienen fijos con la extensión. Lo que cambia solo es lo que se guarda en tu Brave.

## Instalación

```sh
pnpm install
pnpm build
```

1. Abrí `brave://extensions` (o `chrome://extensions`).
2. Activá el modo desarrollador.
3. Cargá la carpeta `dist/` como extensión sin empaquetar.

## Desarrollo

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

### Reentrenar modelos (opcional)

Los modelos de aperturas y comas se regeneran offline con los `*-sentences.txt` de Leipzig (`https://downloads.wortschatz-leipzig.de/corpora/<nombre>.tar.gz`):

```sh
pnpm model:aperturas model/aperturas.tsv.gz <corpus>-sentences.txt...
pnpm model:comas model/comas.tsv.gz spa_news_2024_1M-sentences.txt
```

Las comas se entrenan solo con `spa_news_2024_1M` (los corpus web puntúan más laxo). `contexto.bin.gz` ya viene empaquetado.

## Licencia

Código bajo licencia [MIT](LICENSE).

- `dict/`:
  - `es_AR`: diccionario del proyecto COES, GPL-2 (ver `dict/LICENSE`).
  - `en_US`: SCOWL / wordlist.aspell.net, vía `dictionary-en` (ver `dict/LICENSE-en_US`).
  - `pt_BR`: proyecto VERO de LibreOffice, LGPL-3 o MPL-2 (ver `dict/LICENSE-pt_BR`).
- Motor de inglés y portugués: [hunspell-asm](https://github.com/kwonoj/hunspell-asm) (MIT) sobre Hunspell (MPL/LGPL/GPL).
- `icons/`: ícono propio (globo de diálogo con tilde), `icono.svg` es la fuente.
- `model/`: armados con corpus de Leipzig (CC BY).
  - `contexto.bin.gz`: bigramas de contexto.
  - `aperturas.tsv.gz`: dónde abre el ¿ o ¡, y abreviaturas (desde `spa-ar_web_2016_1M`, `spa-uy_web_2016_1M` y `spa_news_2024_1M`).
  - `comas.tsv.gz`: dónde falta o sobra una coma (desde `spa_news_2024_1M`).
  - `sinonimos.tsv.gz`: tesauro OpenThesaurus en español de LibreOffice, LGPL 2.1 (ver `model/LICENSE-sinonimos.txt`); se regenera con `pnpm model:sinonimos model/sinonimos.tsv.gz th_es_v2.dat`.
