# Correctorcillo

Corrector ortográfico en español (con voseo) para Brave y navegadores Chromium.
Funciona offline: el diccionario y el modelo de contexto van dentro de la extensión.

- Subrayado rojo: palabra mal escrita.
- Punteado ámbar: palabra que existe pero no encaja en el contexto («que pazo con» → «pasó»).
- Clic derecho: sugerencias, «Agregar al diccionario» o «No marcar acá».
- Clic en el ícono: tu diccionario (ver, borrar, exportar e importar).

## Instalación

```sh
pnpm install
pnpm build
```

En `brave://extensions`, activá el modo desarrollador y cargá la carpeta `dist/` como extensión sin empaquetar.

## Desarrollo

```sh
pnpm test
pnpm typecheck
```

## Licencia

Código bajo licencia [MIT](LICENSE).

- `dict/`: diccionario es_AR del proyecto COES, bajo GPL-2 (ver `dict/LICENSE`).
- `model/`: modelo de contexto armado con los corpus de Leipzig (CC BY).
