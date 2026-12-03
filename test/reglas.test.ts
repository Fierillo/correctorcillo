import { describe, expect, it } from 'vitest';
import { findRules } from '../src/reglas';

const hits = (t: string) => findRules(t).map((r) => [r.rule, r.word, r.suggestions[0]]);
const first = (t: string) => findRules(t)[0];

describe('reglas de gramática', () => {
  it.each([
    ['Voy haber si viene', 'HABER_SI', 'haber', 'a ver'],
    ['Puede a ver problemas', 'DEBE_A_VER', 'a ver', 'haber'],
    ['Nunca e sido feliz', 'E_PARTICIPIO', 'e', 'he'],
    ['Ya lo he echo', 'E_ECHO', 'he echo', 'he hecho'],
    ['Lo e echo ayer', 'E_ECHO', 'e echo', 'he hecho'],
    ['Ya lo has echo', 'ECHO_HECHO', 'echo', 'hecho'],
    ['Ojalá que no haiga lío', 'HAIGA', 'haiga', 'haya'],
    ['Habían muchas personas', 'HABER_IMPERSONAL', 'Habían', 'había'],
    ['Pienso de que está bien', 'DEQUEISMO', 'de que', 'que'],
    ['Me di cuenta que no', 'QUEISMO', 'que', 'de que'],
    ['¿Que hacés?', 'INTERROGATIVO_SIN_TILDE', 'Que', 'qué'],
    ['¿Por que no viniste?', 'INTERROGATIVO_SIN_TILDE', 'Por que', 'por qué'],
    ['¡Que lindo día!', 'EXCLAMATIVO_SIN_TILDE', 'Que', 'qué'],
    ['Es para mi.', 'MI_PRONOMBRE', 'mi', 'mí'],
    ['Se lo di a el.', 'EL_PRONOMBRE', 'el', 'él'],
    ['La casa de el vecino', 'DE_EL', 'de el', 'del'],
    ['No se si voy', 'SE_SABER', 'se', 'sé'],
    ['Aveces pasa', 'JUNTAS_SEPARADAS', 'Aveces', 'a veces'],
    ['Tal ves mañana', 'VEZ', 'ves', 'vez'],
    ['Por hay anda', 'POR_HAY', 'hay', 'ahí'],
    ['Quiero mas café', 'MAS_CANTIDAD', 'mas', 'más'],
    ['Es muy mejor así', 'MUY_MEJOR', 'muy mejor', 'mucho mejor'],
    ['Lo dije y y me fui', 'PALABRA_REPETIDA', 'y y', 'y'],
    ['Hola , qué tal', 'ESPACIO_ANTES_DE_SIGNO', ' ,', ','],
    ['Hola,qué tal', 'FALTA_ESPACIO_COMA', ',', ', '],
    ['Llegué. después me fui', 'MAYUSCULA_INICIO', 'después', 'Después'],
    ['Hola  amigo', 'ESPACIOS_DOBLES', '  ', ' '],
    ['Vamos a subir arriba', 'REDUNDANCIA', 'subir arriba', 'subir'],
    ['Yo iva a ir', 'IVA_IBA', 'iva', 'iba'],
  ])('%s → %s', (text, rule, word, fix) => {
    const r = first(text);
    expect(r, text).toBeDefined();
    expect([r!.rule, r!.word, r!.suggestions[0]]).toEqual([rule, word, fix]);
    expect(r!.message.length).toBeGreaterThan(5);
  });

  it.each([
    'Voy a ver si viene',
    'Puede haber problemas',
    'Ya lo he hecho',
    'Había muchas personas',
    'Pienso que está bien',
    'Me di cuenta de que no',
    '¿Qué hacés?',
    'Es para mí.',
    'Se lo di a él.',
    'La casa del vecino',
    'Viajamos a El Salvador',
    'No sé si voy',
    'No se puede',
    'A veces pasa',
    '¿La ves?',
    'No hay nada',
    'Mi casa es linda',
    'Es caro, mas no imposible',
    'No no, está bien',
    'Hola, qué tal',
    'Pagué 3,50 pesos',
    'Visitá www.ejemplo.com.ar hoy',
    'Lo vi en la pág. siguiente',
    'Te lo digo porque sé',
    'No lo hizo él sino ella',
    'Pagamos el IVA a fin de mes',
    'Y bueno... vamos',
  ])('no marca: %s', (text) => {
    expect(hits(text)).toEqual([]);
  });
});
