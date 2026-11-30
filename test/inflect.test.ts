import { describe, expect, it } from 'vitest';
import { expandWords, fold, inflections } from '../src/inflect';

const forms = (w: string) => [...inflections(w)].sort();
const accepts = (w: string, ...ok: string[]) => expect(inflections(w)).toEqual(expect.arrayContaining(ok));
const rejects = (w: string, ...bad: string[]) => for_(bad, (b) => expect(inflections(w)).not.toContain(b));
const for_ = <T>(xs: T[], f: (x: T) => void) => xs.forEach(f);

describe('inflections: plural y género del diccionario propio', () => {
  it('pelotudo trae plural y femenino, y no se repite a sí misma', () => {
    expect(forms('pelotudo')).toEqual(['pelotuda', 'pelotudas', 'pelotudos']);
  });

  it('desde el plural también acepta el singular y el otro género', () => {
    expect(forms('pelotudos')).toEqual(['pelotuda', 'pelotudas', 'pelotudo']);
    accepts('pelotudas', 'pelotudo', 'pelotuda', 'pelotudos');
  });

  it('vocal + s, también con vocal tónica escrita', () => {
    accepts('casa', 'casas');
    accepts('mamá', 'mamás');
    accepts('café', 'cafés');
  });

  it('consonante + es', () => {
    accepts('papel', 'papeles');
    accepts('mujer', 'mujeres');
    accepts('reloj', 'relojes');
    accepts('rey', 'reyes');
    accepts('mes', 'meses');
  });

  it('z → ces, con o sin tilde', () => {
    accepts('lápiz', 'lápices');
    accepts('lapiz', 'lapices');
    accepts('lápices', 'lápiz');
  });

  it('agudas en -ón/-án/-én/-ín/-ún/-és pierden la tilde en plural, y la recuperan en singular', () => {
    accepts('camión', 'camiones');
    accepts('alemán', 'alemanes');
    accepts('jardín', 'jardines');
    accepts('común', 'comunes');
    accepts('inglés', 'ingleses');
    accepts('camiones', 'camión');
    accepts('ingleses', 'inglés');
  });

  it('llanas en -en ganan tilde en plural (esdrújula) y la pierden en singular', () => {
    accepts('examen', 'exámenes');
    accepts('joven', 'jóvenes');
    accepts('imagen', 'imágenes');
    accepts('exámenes', 'examen');
    accepts('jóvenes', 'joven');
    expect(inflections('tren')).toContain('trenes');
  });

  it('préstamos terminados en otra consonante: + s', () => {
    accepts('bit', 'bits');
    accepts('club', 'clubs');
    accepts('chat', 'chats');
  });

  it('préstamos en -n/-l/-r/-d/-j aceptan -s además de -es (bitcoins, tokens)', () => {
    accepts('bitcoin', 'bitcoins', 'bitcoines');
    accepts('token', 'tokens');
    accepts('nostr', 'nostrs');
    rejects('rey', 'reys');
  });

  it('no inventa raíces imposibles: -ora solo en agentivos, nada termina en dos consonantes ni en «lz»', () => {
    rejects('hora', 'hor', 'hores');
    rejects('ahora', 'ahor', 'ahores');
    rejects('ingles', 'ingl');
    rejects('dulces', 'dulz');
    accepts('señora', 'señor', 'señores');
    accepts('doctora', 'doctor', 'doctores');
  });

  it('-or ↔ -ora, con plurales', () => {
    accepts('programador', 'programadora', 'programadoras', 'programadores');
    accepts('programadora', 'programador', 'programadores');
  });

  it('palabras en -s o -x llanas no cambian en plural', () => {
    rejects('lunes', 'luneses', 'lunesas');
    rejects('tórax', 'tóraxes', 'tóraxs');
  });

  it('no acepta cualquier cosa: solo plural y género, nada de diminutivos, derivados ni letras de más', () => {
    rejects('pelotudo', 'pelotudez', 'pelotud', 'pelotudito', 'pelotudoss', 'pelotudes', 'pelotudoes', 'apelotudado');
    expect(forms('sats')).toEqual([]);
    rejects('árbol', 'arbol', 'árbola');
    rejects('camión', 'camions', 'camiona');
  });

  it('siglas en mayúsculas no se flexionan', () => {
    expect(forms('ONG')).toEqual([]);
  });
});

describe('expandWords', () => {
  it('conserva las palabras guardadas y suma sus formas, respetando la mayúscula de la base', () => {
    const set = expandWords(['pelotudo', 'Codiguillo']);
    for (const w of ['pelotudo', 'pelotudos', 'pelotuda', 'pelotudas', 'Codiguillo', 'Codiguillos']) expect(set.has(w)).toBe(true);
    expect(set.has('codiguillos')).toBe(false);
  });
});

describe('fold', () => {
  it('unifica NFD y NFC, pasa a minúsculas y no confunde ñ con n', () => {
    expect(fold('Fierille\u0301')).toBe(fold('Fierillé'));
    expect(fold('Fierillé')).toBe('fierille');
    expect(fold('Ñandú')).toBe('ñandu');
    expect(fold('ÑOÑO')).not.toBe(fold('NONO'));
  });
});
