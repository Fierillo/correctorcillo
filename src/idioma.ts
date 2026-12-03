// Idiomas de corrección. El español rioplatense es el completo (contexto, ¿/¡, comas y reglas);
// inglés de EE. UU. y portugués de Brasil revisan ortografía y las reglas que valen para cualquier idioma.
// Las combinaciones («+ Inglés») corrigen en el primero y aceptan además las palabras en inglés.
export type Base = 'es' | 'en' | 'pt';
export type Lang = Base | 'es+en' | 'pt+en';

export const DICTS: Record<Base, string> = { es: 'es_AR', en: 'en_US', pt: 'pt_BR' };

export const LANGS: Record<Lang, { label: string; bases: [Base, ...Base[]] }> = {
  es: { label: 'Español (Rioplatense)', bases: ['es'] },
  en: { label: 'Inglés (Estados Unidos)', bases: ['en'] },
  pt: { label: 'Portugués (Brasil)', bases: ['pt'] },
  'es+en': { label: 'Español (Rioplatense) + Inglés (Estados Unidos)', bases: ['es', 'en'] },
  'pt+en': { label: 'Portugués (Brasil) + Inglés (Estados Unidos)', bases: ['pt', 'en'] },
};

export const DEFAULT_LANG: Lang = 'es';

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);
export const cleanLang = (v: unknown): Lang => (isLang(v) ? v : DEFAULT_LANG);
