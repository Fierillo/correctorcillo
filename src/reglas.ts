// Reglas de gramática, puntuación y estilo al estilo LanguageTool: cada hallazgo trae
// la regla que lo marcó, una explicación corta y las correcciones posibles.
// Son patrones conservadores: mejor callar que marcar algo que está bien.
import type { Range } from './check';
import type { Base } from './idioma';
import { mask } from './punct';

export type RuleKind = 'grammar' | 'style';
export type RuleRange = Range & { kind: RuleKind; rule: string; message: string; suggestions: string[] };

type Fix = (span: string) => string[];
type Rule = { id: string; kind: RuleKind; re: RegExp; message: string; fix: Fix; keep?: (text: string, start: number, span: string) => boolean };

// \b de JS no entiende tildes ni eñes: se reemplaza por límites de letra Unicode.
const L = '[\\p{L}\\p{M}\\p{N}_]';
const B = `(?:(?<!${L})(?=${L})|(?<=${L})(?!${L}))`;
const re = (src: string, flags = 'i') => new RegExp(src.replace(/\\b/g, B), `gdu${flags}`);
const to = (...out: string[]): Fix => () => out;
const lowerMap = (map: Record<string, string>): Fix => (s) => {
  const hit = map[s.toLowerCase()];
  return hit ? [hit] : [];
};
// Fin de cláusula: un signo o el final del texto.
const END = '(?=\\s*(?:[.,;:!?)\\]»”"…]|$))';

const ACCENT: Record<string, string> = {
  que: 'qué', como: 'cómo', donde: 'dónde', cuando: 'cuándo', quien: 'quién', quienes: 'quiénes', cual: 'cuál', cuales: 'cuáles',
  cuanto: 'cuánto', cuanta: 'cuánta', cuantos: 'cuántos', cuantas: 'cuántas', adonde: 'adónde', porque: 'por qué', 'por que': 'por qué',
};
const PART = 'sido|habido|tenido|estado|hecho|dicho|visto|ido|comido|leído|escrito|pensado|querido|podido|tratado|llegado|venido|pasado|dado|puesto|vuelto|abierto|roto|terminado|trabajado|hablado|encontrado|perdido|ganado|salido|vivido|conocido|recibido|mandado|enviado|olvidado|pedido';
const QUANT = 'muchos|muchas|varios|varias|algunos|algunas|pocos|pocas|unos|unas|demasiados|demasiadas|tantos|tantas|bastantes|más|menos|\\p{N}+';
const REPEAT_OK = new Set(['had', 'that', 'ha', 'very', 'so', 'bye', 'não', 'sim', 'muito', 'né', 'kk', 'rs', 'tchau', 'no', 'sí', 'si', 'ya', 'ja', 'je', 'ji', 'jo', 'dale', 'chau', 'muy', 'tan', 'bla', 'pum', 'toc', 'tic', 'ta', 'mmm', 'pero', 'nada', 'bueno', 'vamos', 'cada', 'poco']);
const ABBR = new Set(['etc', 'ej', 'pág', 'págs', 'pag', 'nro', 'núm', 'num', 'aprox', 'tel', 'av', 'dr', 'dra', 'sr', 'sra', 'srta', 'ud', 'uds', 'vs', 'art', 'arts', 'inc', 'cap', 'lic', 'ing', 'prof', 'cía', 'cia', 'depto', 'dto', 'gral', 'p', 'pp', 'vol', 'fig', 'aa', 'ee', 'uu', 'e', 'i', 'a', 'm', 'p.ej', 'e.g', 'i.e', 'mr', 'mrs', 'ms', 'jr', 'st', 'no', 'approx', 'vs']);

// Las que valen para cualquier idioma; el resto son solo del español.
const UNIVERSAL = new Set(['PALABRA_REPETIDA', 'ESPACIOS_DOBLES', 'ESPACIO_ANTES_DE_SIGNO', 'FALTA_ESPACIO_COMA', 'FALTA_ESPACIO_PUNTO', 'COMA_DOBLE', 'DOS_PUNTOS', 'MAYUSCULA_INICIO']);

const RULES: Rule[] = [
  // --- Puntuación y espacios ---
  {
    id: 'PALABRA_REPETIDA', kind: 'grammar', message: 'Palabra repetida: probablemente sobra una.',
    re: re('\\b(?<x>(\\p{L}+)\\s+\\2)\\b'),
    fix: (s) => [s.split(/\s+/)[0]!],
    keep: (_t, _s, span) => !REPEAT_OK.has(span.split(/\s+/)[0]!.toLowerCase()),
  },
  {
    id: 'ESPACIOS_DOBLES', kind: 'style', message: 'Hay más de un espacio seguido.',
    re: re('(?<=[^\\s])(?<x> {2,})(?=[^\\s])'), fix: to(' '),
  },
  {
    id: 'ESPACIO_ANTES_DE_SIGNO', kind: 'grammar', message: 'Antes de un signo de puntuación no va espacio.',
    re: re('(?<=[\\p{L}\\p{N}])(?<x> +(?:[,!?)\\]]|\\.(?!\\.)|[:;](?=\\s|$)))'), fix: (s) => [s.trim()],
  },
  {
    id: 'FALTA_ESPACIO_COMA', kind: 'grammar', message: 'Después de la coma o el punto y coma va un espacio.',
    re: re('(?<=\\p{L})(?<x>[,;])(?=\\p{L})'), fix: (s) => [`${s} `],
  },
  {
    id: 'FALTA_ESPACIO_PUNTO', kind: 'grammar', message: 'Después del punto va un espacio.',
    re: re('(?<=\\p{Ll}{2})(?<x>\\.)(?=\\p{Lu}\\p{Ll})', ''), fix: to('. '),
  },
  {
    id: 'COMA_DOBLE', kind: 'grammar', message: 'Hay dos comas seguidas.',
    re: re('(?<x>,\\s*,+)'), fix: to(','),
  },
  {
    id: 'DOS_PUNTOS', kind: 'grammar', message: 'Dos puntos seguidos: o es un punto o son puntos suspensivos (tres).',
    re: re('(?<![.])(?<x>\\.\\.)(?![.])'), fix: to('.', '...'),
  },
  {
    id: 'MAYUSCULA_INICIO', kind: 'grammar', message: 'La oración empieza con mayúscula.',
    re: re('(?<=(?:^|[^.])[.!?]\\s+)(?<x>\\p{Ll}[\\p{L}]*)', ''),
    fix: (s) => [s.charAt(0).toUpperCase() + s.slice(1)],
    keep: (t, start) => {
      const before = t.slice(0, start).replace(/\s+$/, '');
      const last = /([\p{L}.]+)\.$/u.exec(before)?.[1]?.toLowerCase();
      return !last || !ABBR.has(last.replace(/\.$/, ''));
    },
  },

  // --- Tildes diacríticas ---
  {
    id: 'INTERROGATIVO_SIN_TILDE', kind: 'grammar', message: 'En preguntas y exclamaciones, los interrogativos llevan tilde.',
    re: re('(?<=¿\\s*(?:(?:a|de|en|con|para|por|desde|hasta|hacia|sin|sobre)\\s+)?)(?<x>por que|porque|que|como|donde|cuando|quien|quienes|cual|cuales|cuanto|cuanta|cuantos|cuantas|adonde)\\b'),
    fix: lowerMap(ACCENT),
  },
  {
    id: 'EXCLAMATIVO_SIN_TILDE', kind: 'grammar', message: 'En exclamaciones, «qué», «cómo» y «cuánto» llevan tilde.',
    re: re('(?<=¡\\s*)(?<x>que|como|cuanto|cuanta|cuantos|cuantas)\\b'), fix: lowerMap(ACCENT),
  },
  {
    id: 'POR_QUE_INDIRECTO', kind: 'grammar', message: 'En preguntas indirectas se escribe «por qué» (separado y con tilde).',
    re: re('\\b(?:sé|saber|sabés|sabes|sabe|sabemos|entiendo|entendés|pregunto|preguntó|explicame|explícame|decime|dime|contame|cuéntame|averiguar|ver) (?<x>porque|por que)\\b'),
    fix: to('por qué'),
  },
  {
    id: 'EL_PORQUE', kind: 'grammar', message: 'Como sustantivo («el motivo») se escribe «porqué», junto y con tilde.',
    re: re('\\b(?:el|un|su|sus|los) (?<x>porque|por qué|por que)\\b'), fix: to('porqué'),
  },
  {
    id: 'POR_QUE_SEPARADO', kind: 'grammar', message: '¿Causa o pregunta? «Porque» explica la causa; «por qué» pregunta.',
    re: re('\\b(?<x>por que)\\b'), fix: to('porque', 'por qué'),
  },
  {
    id: 'MI_PRONOMBRE', kind: 'grammar', message: 'Como pronombre (después de preposición), «mí» lleva tilde.',
    re: re(`\\b(?:a|para|de|por|sin|contra|ante|hacia|según|sobre|entre|en) (?<x>mi)${END}`), fix: to('mí'),
  },
  {
    id: 'TU_PRONOMBRE', kind: 'grammar', message: 'Como pronombre personal, «tú» lleva tilde.',
    re: re(`\\b(?:y|que|como|o) (?<x>tu)${END}`), fix: to('tú'),
  },
  {
    id: 'EL_PRONOMBRE', kind: 'grammar', message: 'Como pronombre personal, «él» lleva tilde.',
    re: re(`\\b(?:a|para|de|por|con|sin|según|que|contra|entre|hacia|ante|sobre|como|y) (?<x>el)${END}`, ''), fix: to('él'),
  },
  {
    id: 'SE_SABER', kind: 'grammar', message: 'Del verbo saber, «sé» lleva tilde.',
    re: re('\\b(?:no|yo|ya) (?<x>se)(?=\\s+(?:si|nada|bien|cómo|dónde|cuándo|qué|quién|cuál|por qué|mucho|todavía|aún)\\b|\\s*[.,!?]|\\s*$)'),
    fix: to('sé'),
  },
  {
    id: 'SI_AFIRMACION', kind: 'grammar', message: 'Como afirmación, «sí» lleva tilde.',
    re: re('\\b(?:que|eso|ahora|bueno|pues|esta vez|claro) (?<x>si)(?=\\s*(?:[.!»”"]|$))'), fix: to('sí'),
  },
  // --- Contracciones ---
  {
    id: 'DE_EL', kind: 'grammar', message: '«De» + «el» se contrae en «del».',
    re: re('\\b(?<x>de el)\\b(?=\\s+\\p{Ll})(?!\\s+(?:le|les|lo|la|los|me|te|se|nos|no|también|tampoco|mismo|misma|sí|y|o|pero|quien)\\b)', ''),
    fix: to('del'),
  },
  {
    id: 'A_EL', kind: 'grammar', message: '«A» + «el» se contrae en «al».',
    re: re('\\b(?<x>a el)\\b(?=\\s+\\p{Ll})(?!\\s+(?:le|les|lo|la|los|me|te|se|nos|no|también|tampoco|mismo|misma|sí|y|o|pero|que|quien)\\b)', ''),
    fix: to('al'),
  },

  // --- Verbo haber y confusiones frecuentes ---
  { id: 'HABER_SI', kind: 'grammar', message: '«A ver» (del verbo ver) va separado; «haber» es el verbo auxiliar.', re: re('\\b(?<x>haber) si\\b'), fix: to('a ver') },
  {
    id: 'VOY_HABER', kind: 'grammar', message: 'Falta la «a»: «va a haber» (existir) o «voy a ver» (mirar).',
    re: re('\\b(?:voy|vas|vamos|va|van|vengo|venimos) (?<x>haber)\\b'), fix: to('a ver', 'a haber'),
  },
  {
    id: 'DEBE_A_VER', kind: 'grammar', message: 'Después de «puede», «debe» y similares va el verbo «haber».',
    re: re('\\b(?:debe|deben|debería|deberían|debió|debieron|puede|pueden|podría|podrían|pudo|suele|parece|parecía|podés|puedes|debés|debes) (?<x>a ver)\\b(?!\\s+(?:si|qué|que|cómo|como|cuándo|dónde)\\b)'),
    fix: to('haber'),
  },
  { id: 'E_ECHO', kind: 'grammar', message: '«He hecho»: «he» (verbo haber) y «hecho» (de hacer) llevan hache.', re: re('\\b(?<x>e echo|e hecho|he echo)\\b'), fix: to('he hecho') },
  { id: 'A_SIDO', kind: 'grammar', message: '«Ha» (verbo haber) lleva hache.', re: re('\\b(?<x>a) (?:sido|habido)\\b'), fix: to('ha') },
  { id: 'E_PARTICIPIO', kind: 'grammar', message: '«He» (verbo haber) lleva hache.', re: re(`\\b(?<x>e) (?:${PART})\\b`), fix: to('he') },
  { id: 'HAZ_PARTICIPIO', kind: 'grammar', message: '«Has» (verbo haber) se escribe con ese.', re: re(`\\b(?<x>haz|as) (?:${PART})\\b`), fix: to('has') },
  {
    id: 'HA_INFINITIVO', kind: 'grammar', message: 'Antes de un infinitivo va la preposición «a», sin hache.',
    re: re('\\b(?:voy|vas|va|vamos|van|ir|iba|íbamos|iban|fui|fue|fuimos|fueron|vengo|viene|vienen|empiezo|empieza|empezó|empecé|volví|vuelvo|vuelve|volvió|aprendí|aprendo|enseñé|ayudo) (?<x>ha) \\p{L}+(?:ar|er|ir)\\b'),
    fix: to('a'),
  },
  {
    id: 'ECHO_HECHO', kind: 'grammar', message: '«Hecho» (de hacer) lleva hache; «echo» es de echar.',
    re: re('\\b(?:he|has|ha|hemos|han|había|habías|habíamos|habían|haya|hayas|hayan|hubiera|hubieras|hubieran|habré|habrá|habría|haber|habiendo) (?<x>echo)\\b'),
    fix: to('hecho'),
  },
  { id: 'HECHO_DE_MENOS', kind: 'grammar', message: '«Echar de menos» es del verbo echar, sin hache.', re: re('\\b(?<x>hecho) de menos\\b'), fix: to('echo') },
  {
    id: 'HALLA_HAYA', kind: 'grammar', message: '«Haya» es del verbo haber; «halla», de hallar (encontrar).',
    re: re(`\\b(?<x>halla|hallas|hallan) (?:${PART})\\b`), fix: lowerMap({ halla: 'haya', hallas: 'hayas', hallan: 'hayan' }),
  },
  { id: 'HAIGA', kind: 'grammar', message: '«Haiga» es una forma vulgar: se dice «haya».', re: re('\\b(?<x>haiga|haigas|haigan|háyamos)\\b'), fix: lowerMap({ haiga: 'haya', haigas: 'hayas', haigan: 'hayan', 'háyamos': 'hayamos' }) },
  { id: 'NADIES', kind: 'grammar', message: '«Nadie» no tiene plural.', re: re('\\b(?<x>nadies)\\b'), fix: to('nadie') },
  {
    id: 'HABER_IMPERSONAL', kind: 'grammar', message: 'Con el sentido de «existir», «haber» es impersonal y va en singular.',
    re: re(`\\b(?<x>habían|hubieron|habrán|hayan|habrían|hubieran) (?:${QUANT})\\b`),
    fix: lowerMap({ 'habían': 'había', hubieron: 'hubo', 'habrán': 'habrá', hayan: 'haya', 'habrían': 'habría', hubieran: 'hubiera' }),
  },
  {
    id: 'AY_HAY', kind: 'grammar', message: '«Hay» (verbo haber) lleva hache; «ay» es una exclamación.',
    re: re('\\b(?<x>ay) (?:que|muchos|muchas|mucho|mucha|algo|alguien|nada|nadie|gente|un|una|tiempo|lugar|varios|varias)\\b'), fix: to('hay'),
  },
  {
    id: 'POR_HAY', kind: 'grammar', message: 'Para indicar lugar se escribe «ahí».',
    re: re('\\b(?:por|de|desde|hasta) (?<x>hay)\\b(?!\\s+(?:que|un|una|muchos|muchas|mucho|mucha|algo|alguien|nada|nadie|gente|\\p{N}))'), fix: to('ahí'),
  },
  {
    id: 'HAY_ESTA', kind: 'grammar', message: 'Para indicar lugar se escribe «ahí».',
    re: re('(?<!\\b(?:no|ya|que|si)\\s)\\b(?<x>hay) (?:está|están|estaba|estaban|tenés|tienes|va|van|viene|vienen)\\b'), fix: to('ahí'),
  },
  {
    id: 'SINO_SI_NO', kind: 'grammar', message: 'Si es una condición negativa, va separado: «si no».',
    re: re('\\b(?<x>sino) (?:quiero|querés|quieres|quiere|puedo|podés|puedes|puede|sabés|sabes|sabe|sé|hay|tengo|tenés|tienes|tiene|hacés|haces|hace|venís|vienes|viene|llegás|llegas|llega|vas|va|voy|estás|está|estoy|fuera|querés|te molesta|me equivoco)\\b'),
    fix: to('si no'),
  },
  {
    id: 'VALLA_VAYA', kind: 'grammar', message: '«Vaya» es del verbo ir; «valla» es un cerco.',
    re: re('\\b(?<x>valla|vallas|vallan) (?:a|al|con|bien|mal|tranquilo|tranquila|rápido)\\b'), fix: lowerMap({ valla: 'vaya', vallas: 'vayas', vallan: 'vayan' }),
  },
  { id: 'TUBO_TUVO', kind: 'grammar', message: '«Tuvo» es del verbo tener; «tubo» es un caño.', re: re('\\b(?<x>tubo) que\\b'), fix: to('tuvo') },
  {
    id: 'IVA_IBA', kind: 'grammar', message: '«Iba» (del verbo ir) se escribe con be.',
    re: re('\\b(?<x>iva|ivas|ivan|ivamos|ívamos) a\\b', ''), fix: lowerMap({ iva: 'iba', ivas: 'ibas', ivan: 'iban', ivamos: 'íbamos', 'ívamos': 'íbamos' }),
  },
  {
    id: 'VEZ', kind: 'grammar', message: '«Vez» (ocasión) se escribe con zeta; «ves» es del verbo ver.',
    re: re('\\b(?:tal|a la|otra|una|cada|alguna|esta|primera|última|segunda|en|de) (?<x>ves)\\b'), fix: to('vez'),
  },
  {
    id: 'JUNTAS_SEPARADAS', kind: 'grammar', message: 'Esta expresión se escribe separada.',
    re: re('\\b(?<x>aveces|enserio|apesar|almenos|porsupuesto|talvez|osea|deacuerdo|sinembargo|porfavor|asique|asíque|atravez|atravéz|nose|enfin|derrepente|aparte de que)\\b'),
    fix: lowerMap({
      aveces: 'a veces', enserio: 'en serio', apesar: 'a pesar', almenos: 'al menos', porsupuesto: 'por supuesto', talvez: 'tal vez', osea: 'o sea',
      deacuerdo: 'de acuerdo', sinembargo: 'sin embargo', porfavor: 'por favor', asique: 'así que', 'asíque': 'así que', atravez: 'a través',
      'atravéz': 'a través', nose: 'no sé', enfin: 'en fin', derrepente: 'de repente',
    }),
  },
  { id: 'A_TRAVEZ', kind: 'grammar', message: 'Se escribe «a través», con ese y tilde.', re: re('\\b(?<x>a travez|a travéz|a traves)\\b'), fix: to('a través') },
  { id: 'OSEA_TILDE', kind: 'grammar', message: '«O sea» va separado y sin tilde («ósea» es «de hueso»).', re: re('(?:^|(?<=[.!?¿¡,]\\s*))(?<x>ósea)(?=\\s*(?:,|que\\b))'), fix: to('o sea') },
  {
    id: 'SOBRETODO', kind: 'grammar', message: 'Con el sentido de «especialmente» se escribe separado: «sobre todo».',
    re: re('\\b(?<x>sobretodo)\\b(?=\\s+(?:cuando|si|porque|en|el|la|los|las|que|me|te|lo|con|para|por|a)\\b|\\s*,)'), fix: to('sobre todo'),
  },
  {
    id: 'MUY_MEJOR', kind: 'grammar', message: '«Mejor» y «peor» ya son comparativos: no llevan «muy» ni «más».',
    re: re('\\b(?<x>(?:muy|más|mas) (?:mejor|peor|mejores|peores))\\b'),
    fix: (s) => {
      const [q, w] = s.split(/\s+/);
      return q!.toLowerCase() === 'muy' ? [`mucho ${w}`] : [w!];
    },
  },
  {
    id: 'DEQUEISMO', kind: 'grammar', message: 'Dequeísmo: este verbo no lleva «de» antes de «que».',
    re: re('\\b(?:pienso|piensa|piensan|pensás|piensas|pensé|creo|cree|creen|creés|crees|creemos|creía|opino|opina|considero|supongo|imagino|parece|dijo|dije|dijeron|dicen|resulta|es posible|es probable|espero|esperamos|me contó|me contaron|afirmó|aseguró) (?<x>de que)\\b'),
    fix: to('que'),
  },
  {
    id: 'QUEISMO', kind: 'grammar', message: 'Queísmo: esta expresión lleva «de» antes de «que».',
    re: re('\\b(?:me acuerdo|te acordás|te acuerdas|se acuerda|nos acordamos|me olvidé|te olvidaste|se olvidó|me di cuenta|te diste cuenta|se dio cuenta|nos dimos cuenta|darse cuenta|estoy seguro|estoy segura|estás seguro|estás segura|está seguro|está segura|estamos seguros|a pesar|en caso|con tal|me alegro|me enteré|te enteraste|se enteró|no cabe duda|me olvido|tengo ganas|tenés ganas) (?<x>que)\\b'),
    fix: to('de que'),
  },

  {
    id: 'MAS_CANTIDAD', kind: 'grammar', message: 'Si indica cantidad, «más» lleva tilde. «Mas» sin tilde equivale a «pero».',
    re: re('(?<![,;]\\s*)\\b(?<x>mas)\\b'), fix: to('más'),
  },

  // --- Estilo ---
  { id: 'EN_BASE_A', kind: 'style', message: 'Se recomienda «con base en» o «a partir de».', re: re('\\b(?<x>en base a)\\b'), fix: to('con base en', 'a partir de') },
  { id: 'BAJO_PUNTO_DE_VISTA', kind: 'style', message: 'Se recomienda «desde el punto de vista».', re: re('\\b(?<x>bajo el punto de vista)\\b'), fix: to('desde el punto de vista') },
  { id: 'DE_ACUERDO_A', kind: 'style', message: 'Se recomienda «de acuerdo con».', re: re('\\b(?<x>de acuerdo a)\\b'), fix: to('de acuerdo con') },
  {
    id: 'REDUNDANCIA', kind: 'style', message: 'Redundancia: una de las palabras ya dice lo mismo.',
    re: re('\\b(?<x>(?:subir|subí|subió|sube|suben|subimos|subo) arriba|(?:bajar|bajé|bajó|baja|bajan|bajamos|bajo) abajo|(?:salir|salí|salió|sale|salen|salimos|salgo) afuera|(?:entrar|entré|entró|entra|entran|entramos|entro) adentro|volver a repetir|lapso de tiempo|mas sin embargo|más sin embargo|hace \\p{N}+ (?:años|meses|días|semanas) atrás)\\b'),
    fix: (s) => {
      const t = s.replace(/\s+(arriba|abajo|afuera|adentro|atrás)$/iu, '').replace(/^volver a repetir$/iu, 'repetir').replace(/^lapso de tiempo$/iu, 'lapso').replace(/^m[aá]s sin embargo$/iu, 'sin embargo');
      return t !== s ? [t] : [];
    },
  },
];

export const RULE_IDS = RULES.map((r) => r.id);
export const ruleMessage = (id: string) => RULES.find((r) => r.id === id)?.message;

export function findRules(text: string, lang: Base = 'es'): RuleRange[] {
  const prose = mask(text);
  const out: RuleRange[] = [];
  const taken: Array<[number, number]> = [];
  for (const rule of RULES) {
    if (lang !== 'es' && !UNIVERSAL.has(rule.id)) continue;
    rule.re.lastIndex = 0;
    for (const m of prose.matchAll(rule.re)) {
      const [start, end] = m.indices?.groups?.x ?? [m.index, m.index + m[0].length];
      if (end <= start) continue;
      const span = text.slice(start, end);
      if (span.includes('\u0001') || prose.slice(start, end).includes('\u0001')) continue;
      if (rule.keep && !rule.keep(prose, start, span)) continue;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      const suggestions = rule.fix(span).filter((s) => s !== span);
      if (!suggestions.length) continue;
      taken.push([start, end]);
      out.push({ word: span, start, end, kind: rule.kind, rule: rule.id, message: rule.message, suggestions });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
