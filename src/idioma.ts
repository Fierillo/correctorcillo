// Idiomas de corrección. El español rioplatense es el completo (contexto, ¿/¡, comas y reglas);
// inglés de EE. UU. y portugués de Brasil revisan ortografía y las reglas que valen para cualquier idioma.
export type Lang = 'es' | 'en' | 'pt';

export const LANGS: Record<Lang, { label: string; dict: string }> = {
  es: { label: 'Español (rioplatense)', dict: 'es_AR' },
  en: { label: 'English (United States)', dict: 'en_US' },
  pt: { label: 'Português (Brasil)', dict: 'pt_BR' },
};

export const DEFAULT_LANG: Lang = 'es';

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);
export const cleanLang = (v: unknown): Lang => (isLang(v) ? v : DEFAULT_LANG);
