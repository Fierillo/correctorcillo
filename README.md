# Correctorcillo

Corrector ortográfico en español (con voseo) para Brave y Chromium.
Todo corre en el navegador: sin red, sin enviar lo que escribís.

![versión 0.8.0](https://img.shields.io/badge/versión-0.8.0-2563eb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-F9A03F?logo=pnpm&logoColor=white)
![esbuild](https://img.shields.io/badge/esbuild-FFCF00?logo=esbuild&logoColor=black)
![licencia MIT](https://img.shields.io/badge/licencia-MIT-22c55e)

## Qué hace

- **Ortografía** con diccionario `es_AR` y voseo (`tenés`, `mirá`).
- **Diccionario personal**: acepta flexiones (plurales y géneros) y las sugiere si escribís parecido.
- **Contexto** por pares de palabras (`contexto.bin.gz`): «que pazo con» → «pasó».
- **Aperturas ¿ y ¡** (`aperturas.tsv.gz`): si una pregunta o exclamación cierra sin abrir.
- **Comas** (`comas.tsv.gz`): marca solo las que el modelo da casi por seguras («Es caro pero vale» → «Es caro, pero vale»; «El, perro» → «El perro»).
- **Aprendizaje local** mientras escribís: prioriza los typos que corregís seguido, suma tus pares de palabras al contexto y recuerda «No marcar acá».
- **Opciones**: ver, borrar, exportar e importar (incluye palabras, correcciones, typos y bigramas).

En la página: subrayado rojo (ortografía) y punteado ámbar (contexto, coma o signo). Clic derecho para sugerencias; clic en el ícono para tu diccionario.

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
  H --> A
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

- `dict/`: diccionario es_AR del proyecto COES, GPL-2 (ver `dict/LICENSE`).
- `model/`: armados con corpus de Leipzig (CC BY).
  - `contexto.bin.gz`: bigramas de contexto.
  - `aperturas.tsv.gz`: dónde abre el ¿ o ¡, y abreviaturas (desde `spa-ar_web_2016_1M`, `spa-uy_web_2016_1M` y `spa_news_2024_1M`).
  - `comas.tsv.gz`: dónde falta o sobra una coma (desde `spa_news_2024_1M`).
