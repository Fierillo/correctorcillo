// Página de opciones: mis palabras y lo aprendido por contexto, con exportar e importar.
import { emptyLearned, parseLearned, type Learned } from './learned';
import {
  cleanWords, describeFix, describePair, exportData, LEARNED_KEY, listWords, mergeImport, parseImport,
  IGNORED_KEY, LANG_KEY, removeAccepted, removeFix, removeWord, RULES_OFF_KEY, WORDS_KEY,
} from './prefs';
import { ruleMessage } from './reglas';
import { cleanLang, LANGS, type Lang } from './idioma';
import { aiStatus, downloadModel } from './ia';
import { openUserDict, VALID } from './userDict';

export type Area = { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };
export type Deps = { confirm(msg: string): boolean; download(name: string, json: string): void };

export async function startOptions(doc: Document, area: Area, deps: Deps = browserDeps(doc)): Promise<void> {
  const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Array<Node | string>) => {
    const el = Object.assign(doc.createElement(tag), props) as HTMLElementTagNameMap[K];
    el.append(...kids);
    return el;
  };

  // Se relee antes de cada cambio: otra pestaña pudo haber aprendido algo mientras tanto.
  const readWords = async () => cleanWords((await area.get(WORDS_KEY))[WORDS_KEY]);
  const readLearned = async () => parseLearned((await area.get(LEARNED_KEY))[LEARNED_KEY]);
  let words = await readWords();
  let learned = await readLearned();
  // Reglas de gramática apagadas y casos ignorados desde la tarjeta.
  const readList = async (key: string) => cleanWords((await area.get(key))[key]);
  let rulesOff = await readList(RULES_OFF_KEY);
  let ignored = await readList(IGNORED_KEY);
  const saveList = async (key: string, value: string) => {
    const next = (await readList(key)).filter((v) => v !== value);
    await area.set({ [key]: next });
    if (key === RULES_OFF_KEY) rulesOff = next;
    else ignored = next;
    render();
  };

  const status = h('p', { className: 'estado' });
  status.setAttribute('role', 'status');
  const say = (msg: string, error = false) => {
    status.textContent = msg;
    status.classList.toggle('error', error);
  };

  const saveWords = async (change: (w: string[]) => string[]) => {
    words = change(await readWords());
    await area.set({ [WORDS_KEY]: words });
    render();
  };
  const saveLearned = async (change: (l: Learned) => Learned) => {
    learned = change(await readLearned());
    await area.set({ [LEARNED_KEY]: learned });
    render();
  };

  const item = (text: string, onDelete: () => void) => {
    const del = h('button', { type: 'button', textContent: 'Borrar', className: 'borrar' });
    del.setAttribute('aria-label', `Borrar «${text}»`);
    del.addEventListener('click', onDelete);
    return h('li', {}, h('span', { className: 'texto', textContent: text }), del);
  };

  // Una palabra de mi diccionario: se puede editar ahí mismo (Enter guarda, Escape cancela) o borrar.
  // Selección para borrar varias de una vez; sigue marcada al cambiar de página o buscar.
  const selected = new Set<string>();
  const wordItem = (w: string) => {
    const li = item(w, () => void saveWords((ws) => removeWord(ws, w)).then(() => say(`Borrada «${w}».`)));
    const edit = h('button', { type: 'button', textContent: 'Editar', className: 'borrar editar' });
    edit.setAttribute('aria-label', `Editar «${w}»`);
    li.lastElementChild!.before(edit);
    edit.addEventListener('click', () => {
      const input = h('input', { type: 'text', value: w, className: 'edicion', autocomplete: 'off' });
      input.setAttribute('aria-label', `Nuevo texto para «${w}»`);
      const ok = h('button', { type: 'button', textContent: 'Guardar', className: 'borrar' });
      const cancel = h('button', { type: 'button', textContent: 'Cancelar', className: 'borrar' });
      const save = () =>
        void (async () => {
          const next = input.value.trim();
          if (next === w) return render();
          if (!VALID.test(next)) return say(`«${next}» no es una palabra (solo letras, sin espacios).`, true);
          const current = await readWords();
          if (current.includes(next)) return say(`«${next}» ya está en tu diccionario.`, true);
          await saveWords((ws) => ws.map((x) => (x === w ? next : x)));
          say(`Cambiada «${w}» por «${next}».`);
        })();
      ok.addEventListener('click', save);
      cancel.addEventListener('click', () => render());
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') render();
      });
      li.replaceChildren(input, h('span', { className: 'acciones' }, ok, cancel));
      input.focus();
      input.select();
    });
    li.append(h('span', { className: 'acciones' }, edit, li.lastElementChild!));
    const box = h('input', { type: 'checkbox', className: 'marca', checked: selected.has(w) });
    box.setAttribute('aria-label', `Seleccionar «${w}»`);
    box.addEventListener('change', () => {
      if (box.checked) selected.add(w);
      else selected.delete(w);
      updateBulk();
    });
    const name = li.firstElementChild!;
    li.prepend(h('label', { className: 'palabra' }, box, name));
    return li;
  };

  // Mis palabras
  const filter = h('input', { type: 'search', id: 'filtro', placeholder: '🔍 Buscar palabra…' });
  filter.setAttribute('aria-label', 'Buscar en mi diccionario');
  // De a 20 por página: con cientos de palabras la lista se vuelve imposible.
  const PER_PAGE = 10;
  let page = 0;
  const prevBtn = h('button', { type: 'button', id: 'anterior', textContent: '← Anterior' });
  const nextBtn = h('button', { type: 'button', id: 'siguiente', textContent: 'Siguiente →' });
  const pageInfo = h('span', { id: 'pagina', className: 'ayuda' });
  const pager = h('div', { className: 'fila paginas' }, prevBtn, pageInfo, nextBtn);

  // Borrar varias: «Seleccionar todas» marca las de la página que se ve.
  const allBox = h('input', { type: 'checkbox', id: 'todas' });
  const bulkDel = h('button', { type: 'button', id: 'borrar-seleccionadas', className: 'peligro' });
  const clearSel = h('button', { type: 'button', id: 'deseleccionar', textContent: 'Deseleccionar' });
  const bulk = h('div', { className: 'fila' }, h('label', { className: 'palabra' }, allBox, 'Seleccionar todas (esta página)'), bulkDel, clearSel);
  let visible: string[] = [];
  function updateBulk() {
    for (const w of selected) if (!words.includes(w)) selected.delete(w);
    bulkDel.textContent = `Borrar seleccionadas (${selected.size})`;
    bulkDel.disabled = selected.size === 0;
    clearSel.hidden = selected.size === 0;
    allBox.checked = visible.length > 0 && visible.every((w) => selected.has(w));
    allBox.indeterminate = !allBox.checked && visible.some((w) => selected.has(w));
  }
  allBox.addEventListener('change', () => {
    for (const w of visible) {
      if (allBox.checked) selected.add(w);
      else selected.delete(w);
    }
    render();
  });
  clearSel.addEventListener('click', () => {
    selected.clear();
    render();
  });
  bulkDel.addEventListener('click', () => {
    const list = [...selected];
    if (!list.length) return;
    const shownNames = list.slice(0, 5).map((w) => `«${w}»`).join(', ') + (list.length > 5 ? ` y ${list.length - 5} más` : '');
    if (!deps.confirm(`¿Borrar ${list.length} ${list.length === 1 ? 'palabra' : 'palabras'} de tu diccionario? ${shownNames}`)) return;
    void saveWords((ws) => ws.filter((w) => !selected.has(w))).then(() => {
      selected.clear();
      render();
      say(`Borradas ${list.length} ${list.length === 1 ? 'palabra' : 'palabras'}.`);
    });
  });
  prevBtn.addEventListener('click', () => {
    page--;
    render();
  });
  nextBtn.addEventListener('click', () => {
    page++;
    render();
  });
  const newWord = h('input', { type: 'text', id: 'nueva', placeholder: 'Palabra nueva', autocomplete: 'off' });
  newWord.setAttribute('aria-label', 'Palabra nueva');
  const addForm = h('form', { className: 'fila' }, newWord, h('button', { type: 'submit', textContent: 'Agregar' }));
  const wordList = h('ul');
  const wordTitle = h('h2');
  filter.addEventListener('input', () => {
    page = 0;
    render();
  });
  addForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void (async () => {
      const raw = newWord.value;
      // Reutiliza el diccionario propio: misma validación y sin duplicados.
      const dict = await openUserDict({ load: readWords, save: (w) => area.set({ [WORDS_KEY]: w }) });
      if (!(await dict.add(raw))) return say(`No se agregó «${raw.trim()}»: ya está o no es una palabra (solo letras, sin espacios).`, true);
      words = [...dict.words()];
      newWord.value = '';
      say(`Agregada «${raw.trim()}».`);
      render();
    })();
  });

  const langSelect = h('select', { id: 'idioma' });
  langSelect.setAttribute('aria-label', 'Idioma de corrección');
  for (const [code, { label }] of Object.entries(LANGS)) langSelect.append(h('option', { value: code, textContent: label }));
  langSelect.value = cleanLang((await area.get(LANG_KEY))[LANG_KEY]);
  langSelect.addEventListener('change', () => {
    const next: Lang = cleanLang(langSelect.value);
    void area.set({ [LANG_KEY]: next }).then(() => say(`Idioma: ${LANGS[next].label}.`));
  });

  // IA para reescribir: estado del modelo integrado del navegador y su descarga (necesita este clic).
  const aiState = h('p', { className: 'ayuda', id: 'ia-estado' });
  const aiBtn = h('button', { type: 'button', id: 'ia-descargar', textContent: 'Descargar modelo' });
  const showAi = async () => {
    const st = await aiStatus();
    aiBtn.hidden = st !== 'downloadable';
    aiState.textContent =
      st === 'available' ? 'Lista: seleccioná una frase en cualquier campo y tocá «✎ Reescribir».'
      : st === 'downloadable' ? 'Tu navegador tiene IA integrada, pero falta descargar el modelo (una sola vez, varios GB).'
      : st === 'downloading' ? 'Descargando el modelo…'
      : 'Este navegador no trae IA integrada. Reescribir funciona en Google Chrome 138 o más nuevo; Brave no la incluye. Lo demás (corrector y sinónimos) anda igual.';
  };
  aiBtn.addEventListener('click', () => {
    aiBtn.disabled = true;
    void downloadModel((pct) => (aiState.textContent = `Descargando el modelo… ${pct}%`))
      .then(showAi)
      .catch((err: unknown) => say(`No se pudo descargar el modelo: ${err instanceof Error ? err.message : String(err)}`, true))
      .finally(() => (aiBtn.disabled = false));
  });
  void showAi().catch(() => undefined);

  const rulesOffList = h('ul');
  const ignoredList = h('ul');

  // Aprendido por contexto
  const fixList = h('ul');
  const acceptedList = h('ul');

  // Aprendido mientras escribís: solo conteos, con borrado por sección.
  const typoCount = h('p', { id: 'typos', className: 'ayuda' });
  const bigramCount = h('p', { id: 'bigramas', className: 'ayuda' });
  const clearSection = (id: string, label: string, change: (l: Learned) => Learned) => {
    const btn = h('button', { type: 'button', id, textContent: label });
    btn.addEventListener('click', () => void saveLearned(change));
    return btn;
  };
  const clearTypos = clearSection('borrar-typos', 'Borrar typos', (l) => ({ ...l, typos: {} }));
  const clearBigrams = clearSection('borrar-bigramas', 'Borrar bigramas', (l) => ({ ...l, bigrams: {} }));

  // Archivo
  const exportBtn = h('button', { type: 'button', id: 'exportar', textContent: 'Exportar JSON' });
  exportBtn.addEventListener('click', () => {
    deps.download('correctorcillo-diccionario.json', JSON.stringify(exportData(words, learned), null, 2));
    say('Exportado.');
  });
  const importInput = h('input', { type: 'file', id: 'importar', accept: 'application/json,.json' });
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void (async () => {
      try {
        let raw: unknown;
        try {
          raw = JSON.parse(await file.text());
        } catch {
          throw new Error('El archivo no es JSON válido.');
        }
        const inc = parseImport(raw);
        const merged = mergeImport({ userWords: await readWords(), learned: await readLearned() }, inc);
        await area.set({ [WORDS_KEY]: merged.userWords, [LEARNED_KEY]: merged.learned });
        ({ userWords: words, learned } = merged);
        render();
        say(
          `Importado: ${inc.userWords.length} palabras, ${Object.keys(inc.learned.fixes).length} correcciones, ` +
            `${inc.learned.accepted.length} pares aceptados, ${Object.keys(inc.learned.typos ?? {}).length} typos frecuentes ` +
            `y ${Object.keys(inc.learned.bigrams ?? {}).length} bigramas locales.`,
        );
      } catch (err) {
        say(`No se pudo importar: ${err instanceof Error ? err.message : String(err)}`, true);
      } finally {
        importInput.value = '';
      }
    })();
  });
  const clearBtn = h('button', { type: 'button', id: 'borrar-todo', className: 'peligro', textContent: 'Borrar todo' });
  clearBtn.addEventListener('click', () => {
    if (!deps.confirm('¿Borrar todas tus palabras y todo lo aprendido? No se puede deshacer (salvo que tengas una exportación).')) return;
    void (async () => {
      words = [];
      learned = emptyLearned();
      await area.set({ [WORDS_KEY]: words, [LEARNED_KEY]: learned });
      render();
      say('Se borró todo.');
    })();
  });

  const section = (id: string, ...kids: Array<Node | string>) => h('section', { id }, ...kids);
  doc.body.replaceChildren(
    h('main', {},
      h('h1', { textContent: 'Correctorcillo' }),
      status,
      section('palabras', wordTitle, addForm, filter, bulk, wordList, pager),
      section('idioma-sec', h('h2', { textContent: 'Idioma' }),
        h('div', { className: 'fila' }, langSelect),
        h('p', { className: 'ayuda', textContent: 'Español (Rioplatense) es el completo: ortografía, contexto, signos, comas y gramática. Inglés y portugués revisan ortografía, espacios y puntuación. Con «+ Inglés (Estados Unidos)» las palabras en inglés no se marcan como error.' }),
      ),
      section('ia', h('h2', { textContent: 'Reescribir con IA' }), aiState, h('div', { className: 'fila' }, aiBtn),
        h('p', { className: 'ayuda', textContent: 'Usa la IA que trae el navegador y corre en tu compu: el texto no se manda a ningún servidor. Sinónimos: doble clic sobre una palabra.' }),
      ),
      h('section', { id: 'aprendido' },
        h('h2', { textContent: 'Aprendido por contexto' }),
        section('correcciones', h('h3', { textContent: 'Correcciones' }), h('p', { className: 'ayuda', textContent: 'Se marcan siempre con tu corrección primero.' }), fixList),
        section('aceptados', h('h3', { textContent: 'No marcar acá' }), h('p', { className: 'ayuda', textContent: 'No se marcan después de esa palabra.' }), acceptedList),
      ),
      h('section', { id: 'reglas' },
        h('h2', { textContent: 'Reglas de gramática y estilo' }),
        section('reglas-apagadas', h('h3', { textContent: 'Reglas desactivadas' }), h('p', { className: 'ayuda', textContent: 'Borrala de la lista para que vuelva a revisar.' }), rulesOffList),
        section('ignorados', h('h3', { textContent: 'Casos ignorados' }), h('p', { className: 'ayuda', textContent: 'Lo que marcaste con «Ignorar acá».' }), ignoredList),
      ),
      section('uso', h('h2', { textContent: 'Aprendido mientras escribís' }),
        h('div', { className: 'fila' }, typoCount, clearTypos),
        h('div', { className: 'fila' }, bigramCount, clearBigrams),
      ),
      section('archivo', h('h2', { textContent: 'Copia de seguridad' }),
        h('div', { className: 'fila' }, exportBtn, h('label', { className: 'boton' }, 'Importar JSON', importInput), clearBtn),
        h('p', { className: 'ayuda', textContent: 'Importar suma lo del archivo a lo que ya tenés; no reemplaza nada.' }),
      ),
    ),
  );

  function render() {
    const shown = listWords(words, filter.value);
    wordTitle.textContent = `Mi diccionario (${words.length} ${words.length === 1 ? 'palabra' : 'palabras'})`;
    const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
    page = Math.min(Math.max(page, 0), pages - 1);
    const from = page * PER_PAGE;
    visible = shown.slice(from, from + PER_PAGE);
    wordList.replaceChildren(...visible.map(wordItem));
    bulk.hidden = !shown.length;
    updateBulk();
    prevBtn.disabled = page === 0;
    nextBtn.disabled = page >= pages - 1;
    pager.hidden = shown.length <= PER_PAGE;
    pageInfo.textContent = shown.length
      ? `${from + 1}–${Math.min(from + PER_PAGE, shown.length)} de ${shown.length}${filter.value.trim() ? ' encontradas' : ''} · página ${page + 1} de ${pages}`
      : '';
    if (!shown.length && filter.value.trim()) wordList.replaceChildren(h('li', {}, h('span', { className: 'ayuda', textContent: `No hay palabras con «${filter.value.trim()}».` })));
    const fixes = Object.entries(learned.fixes).map(([k, c]) => [k, describeFix(k, c)] as const).sort((a, b) => a[1].localeCompare(b[1], 'es'));
    fixList.replaceChildren(...fixes.map(([k, text]) => item(text, () => void saveLearned((l) => removeFix(l, k)))));
    const accepted = [...learned.accepted].sort((a, b) => describePair(a).localeCompare(describePair(b), 'es'));
    typoCount.textContent = `Typos frecuentes: ${Object.keys(learned.typos ?? {}).length}`;
    bigramCount.textContent = `Bigramas locales: ${Object.keys(learned.bigrams ?? {}).length}`;
    rulesOffList.replaceChildren(...[...rulesOff].sort().map((r) => item(`${r}: ${ruleMessage(r) ?? ''}`, () => void saveList(RULES_OFF_KEY, r))));
    ignoredList.replaceChildren(...[...ignored].sort().map((k) => item(k.replace('|', ': «') + '»', () => void saveList(IGNORED_KEY, k))));
    acceptedList.replaceChildren(...accepted.map((k) => item(describePair(k), () => void saveLearned((l) => removeAccepted(l, k)))));
  }
  render();
}

function browserDeps(doc: Document): Deps {
  return {
    confirm: (msg) => doc.defaultView?.confirm(msg) ?? false,
    download(name, json) {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = Object.assign(doc.createElement('a'), { href: url, download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}
