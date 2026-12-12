import type { CpuDifficulty } from './cifras';

export type WordCategory =
  | 'base'
  | 'plural'
  | 'flexion'
  | 'verbo'
  | 'derivada'
  | 'invalida';

export interface DictionaryStats {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  sourceName: string;
  baseWordsCount: number;
  verbStemsCount: number;
  affixesCount: number;
}

export interface WordValidationResult {
  valid: boolean;
  detail: string;
  category: WordCategory;
}

export interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: WordCategory;
}

const ALPHABET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const VOWELS = ['A', 'E', 'I', 'O', 'U'];
const WEIGHTED_VOWELS = 'AAAAAAAAAAAAEEEEEEEEEEEEIIIIIIOOOOOOOOUUUU';
const WEIGHTED_CONSONANTS =
  'BBBBCCCCCDDDDDDFFGGGHHHJJLLLLLLMMMMMNNNNNNNNÑPPPPPPQRRRRRRRSSSSSSSSTTTTTTVVXYZZ';

const NON_VERB_NOUNS = new Set([
  'ALTAR',
  'AZAR',
  'BAR',
  'PAR',
  'MAR',
  'HOGAR',
  'LUGAR',
  'COLLAR',
  'PAJAR',
  'MANJAR',
  'BAZAR',
  'ALCAZAR',
  'CALAMAR',
  'AMBAR',
  'AZUCAR',
  'CAVIAR',
  'HANGAR',
  'JAGUAR',
  'MINIBAR',
  'NECTAR',
  'RADAR',
  'TELAR',
  'MUJER',
  'TALLER',
  'CHOFER',
  'CRATER',
  'ESCANER',
  'SUETER',
  'WATER',
  'CANCER',
  'LIDER',
  'CARACTER',
  'GANGSTER',
  'HAMSTER',
  'LASER',
  'MASTER',
  'POSTER',
  'REVOLVER',
  'ZAFIR',
  'MARTIR',
  'EMIR',
  'ELIXIR',
  'MENHIR',
  'FAQUIR',
  'TAPIR',
  'VISIR',
  'KEFIR',
]);

const IRREGULAR_VERBS: Record<string, string> = {
  SOY: 'SER',
  ERES: 'SER',
  ES: 'SER',
  SOMOS: 'SER',
  SOIS: 'SER',
  SON: 'SER',
  ERA: 'SER',
  ERAS: 'SER',
  ERAMOS: 'SER',
  ERAIS: 'SER',
  ERAN: 'SER',
  FUI: 'SER / IR',
  FUISTE: 'SER / IR',
  FUE: 'SER / IR',
  FUIMOS: 'SER / IR',
  FUISTEIS: 'SER / IR',
  FUERON: 'SER / IR',
  SEA: 'SER',
  SEAS: 'SER',
  SEAMOS: 'SER',
  SEAIS: 'SER',
  SEAN: 'SER',
  VOY: 'IR',
  VAS: 'IR',
  VA: 'IR',
  VAMOS: 'IR',
  VAIS: 'IR',
  VAN: 'IR',
  IBA: 'IR',
  IBAS: 'IR',
  IBAMOS: 'IR',
  IBAIS: 'IR',
  IBAN: 'IR',
  VAYA: 'IR',
  VAYAS: 'IR',
  VAYAMOS: 'IR',
  VAYAIS: 'IR',
  VAYAN: 'IR',
  HE: 'HABER',
  HAS: 'HABER',
  HA: 'HABER',
  HEMOS: 'HABER',
  HABEIS: 'HABER',
  HAN: 'HABER',
  HABIA: 'HABER',
  HABIAS: 'HABER',
  HABIAMOS: 'HABER',
  HABIAN: 'HABER',
  HUBE: 'HABER',
  HUBO: 'HABER',
  HUBIERON: 'HABER',
  HAYA: 'HABER',
  HAYAS: 'HABER',
  HAYAMOS: 'HABER',
  HAYAN: 'HABER',
  ESTOY: 'ESTAR',
  ESTAS: 'ESTAR',
  ESTA: 'ESTAR',
  ESTAMOS: 'ESTAR',
  ESTAN: 'ESTAR',
  ESTUVE: 'ESTAR',
  ESTUVO: 'ESTAR',
  ESTUVIERON: 'ESTAR',
  TENGO: 'TENER',
  TIENES: 'TENER',
  TIENE: 'TENER',
  TIENEN: 'TENER',
  TUVE: 'TENER',
  TUVISTE: 'TENER',
  TUVO: 'TENER',
  TUVIMOS: 'TENER',
  TUVIERON: 'TENER',
  TENDRE: 'TENER',
  TENDRA: 'TENER',
  TENDRAN: 'TENER',
  TENGA: 'TENER',
  TENGAS: 'TENER',
  TENGAN: 'TENER',
  HAGO: 'HACER',
  HACES: 'HACER',
  HACE: 'HACER',
  HACEMOS: 'HACER',
  HACEN: 'HACER',
  HICE: 'HACER',
  HICISTE: 'HACER',
  HIZO: 'HACER',
  HICIMOS: 'HACER',
  HICIERON: 'HACER',
  HECHO: 'HACER',
  HECHA: 'HACER',
  HARE: 'HACER',
  HARA: 'HACER',
  HARAN: 'HACER',
  HAGA: 'HACER',
  HAGAN: 'HACER',
  PUEDO: 'PODER',
  PUEDES: 'PODER',
  PUEDE: 'PODER',
  PUEDEN: 'PODER',
  PUDE: 'PODER',
  PUDO: 'PODER',
  PUDIERON: 'PODER',
  PODRE: 'PODER',
  PODRA: 'PODER',
  PUEDA: 'PODER',
  PUEDAN: 'PODER',
  DIGO: 'DECIR',
  DICES: 'DECIR',
  DICE: 'DECIR',
  DICEN: 'DECIR',
  DIJE: 'DECIR',
  DIJO: 'DECIR',
  DIJIMOS: 'DECIR',
  DIJERON: 'DECIR',
  DICHO: 'DECIR',
  DICHA: 'DECIR',
  DIRE: 'DECIR',
  DIRA: 'DECIR',
  DIGA: 'DECIR',
  DIGAN: 'DECIR',
  VENGO: 'VENIR',
  VIENES: 'VENIR',
  VIENE: 'VENIR',
  VIENEN: 'VENIR',
  VINE: 'VENIR',
  VINO: 'VENIR',
  VINIERON: 'VENIR',
  VENDRE: 'VENIR',
  VENDRA: 'VENIR',
  VENGA: 'VENIR',
  PONGO: 'PONER',
  PONES: 'PONER',
  PONE: 'PONER',
  PONEN: 'PONER',
  PUSE: 'PONER',
  PUSO: 'PONER',
  PUSIERON: 'PONER',
  PUESTO: 'PONER',
  PUESTA: 'PONER',
  PONDRE: 'PONER',
  PONGA: 'PONER',
  SALGO: 'SALIR',
  SALES: 'SALIR',
  SALE: 'SALIR',
  SALEN: 'SALIR',
  SALDRE: 'SALIR',
  SALGA: 'SALIR',
  QUIERO: 'QUERER',
  QUIERES: 'QUERER',
  QUIERE: 'QUERER',
  QUIEREN: 'QUERER',
  QUISE: 'QUERER',
  QUISO: 'QUERER',
  QUISIERON: 'QUERER',
  QUERRE: 'QUERER',
  QUIERA: 'QUERER',
  SE: 'SABER',
  SABES: 'SABER',
  SABE: 'SABER',
  SABEN: 'SABER',
  SUPE: 'SABER',
  SUPO: 'SABER',
  SUPIERON: 'SABER',
  SABRE: 'SABER',
  SEPA: 'SABER',
  SEPAN: 'SABER',
  VEO: 'VER',
  VES: 'VER',
  VE: 'VER',
  VEN: 'VER',
  VI: 'VER',
  VIO: 'VER',
  VISTO: 'VER',
  VISTA: 'VER',
  DOY: 'DAR',
  DAS: 'DAR',
  DA: 'DAR',
  DAN: 'DAR',
  DI: 'DAR',
  DIO: 'DAR',
  DIMOS: 'DAR',
  DIERON: 'DAR',
  TRAIGO: 'TRAER',
  TRAJE: 'TRAER',
  TRAJO: 'TRAER',
  TRAJERON: 'TRAER',
  CAIGO: 'CAER',
  CAYO: 'CAER',
  CAYERON: 'CAER',
  OIGO: 'OIR',
  OYES: 'OIR',
  OYE: 'OIR',
  OYEN: 'OIR',
  OYO: 'OIR',
  OYERON: 'OIR',
  DUERMO: 'DORMIR',
  DUERMES: 'DORMIR',
  DUERME: 'DORMIR',
  DUERMEN: 'DORMIR',
  DURMIO: 'DORMIR',
  MUERO: 'MORIR',
  MUERES: 'MORIR',
  MUERE: 'MORIR',
  MUEREN: 'MORIR',
  MURIO: 'MORIR',
  MUERTO: 'MORIR',
  MUERTA: 'MORIR',
  PIDO: 'PEDIR',
  PIDES: 'PEDIR',
  PIDE: 'PEDIR',
  PIDEN: 'PEDIR',
  PIDIO: 'PEDIR',
  SIENTO: 'SENTIR',
  SIENTES: 'SENTIR',
  SIENTE: 'SENTIR',
  SIENTEN: 'SENTIR',
  SINTIO: 'SENTIR',
  SIGO: 'SEGUIR',
  SIGUES: 'SEGUIR',
  SIGUE: 'SEGUIR',
  SIGUEN: 'SEGUIR',
  SIGUIO: 'SEGUIR',
  ANDUVE: 'ANDAR',
  ANDUVO: 'ANDAR',
};

const BASE_PREFIXES = [
  'A',
  'AN',
  'ANTE',
  'ANTI',
  'ARCHI',
  'AUTO',
  'BI',
  'BIS',
  'BIZ',
  'CO',
  'CON',
  'COM',
  'CONTRA',
  'CUASI',
  'DE',
  'DES',
  'DI',
  'DIS',
  'EN',
  'EM',
  'ENTRE',
  'EPI',
  'EX',
  'EXTRA',
  'GEO',
  'HEMI',
  'HIPER',
  'HIPO',
  'I',
  'IM',
  'IN',
  'INFRA',
  'INTER',
  'INTRA',
  'MACRO',
  'MAXI',
  'MEGA',
  'META',
  'MICRO',
  'MINI',
  'MONO',
  'MULTI',
  'NEO',
  'OMNI',
  'PARA',
  'PERI',
  'PLURI',
  'POLI',
  'POS',
  'POST',
  'PRE',
  'PRO',
  'PROTO',
  'PSEUDO',
  'RE',
  'RETRO',
  'SEMI',
  'SEUDO',
  'SOBRE',
  'SUB',
  'SUPER',
  'SUPRA',
  'TELE',
  'TRANS',
  'TRAS',
  'TRI',
  'ULTRA',
  'UNI',
  'VICE',
  'VIZ',
];

const BASE_DERIVATIONAL_SUFFIXES = [
  'MENTE',
  'CION',
  'CIONES',
  'SION',
  'SIONES',
  'XION',
  'DAD',
  'DADES',
  'TAD',
  'TADES',
  'EDAD',
  'IDAD',
  'EZ',
  'EZA',
  'ANCIA',
  'ENCIA',
  'URA',
  'URAS',
  'DOR',
  'DORA',
  'DORES',
  'DORAS',
  'TOR',
  'TORA',
  'TORES',
  'TORAS',
  'ERO',
  'ERA',
  'EROS',
  'ERAS',
  'ERIA',
  'ERIAS',
  'ISTA',
  'ISTAS',
  'ISMO',
  'ISMOS',
  'BLE',
  'BLES',
  'ABLE',
  'ABLES',
  'IBLE',
  'IBLES',
  'OSO',
  'OSA',
  'OSOS',
  'OSAS',
  'IVO',
  'IVA',
  'IVOS',
  'IVAS',
  'ICO',
  'ICA',
  'ICOS',
  'ICAS',
  'ITO',
  'ITA',
  'ITOS',
  'ITAS',
  'ILLO',
  'ILLA',
  'ILLOS',
  'ILLAS',
  'UELO',
  'UELA',
  'UELOS',
  'UELAS',
  'AZO',
  'AZA',
  'AZOS',
  'AZAS',
  'OTE',
  'OTA',
  'OTES',
  'OTAS',
  'UCHO',
  'UCHA',
  'UCHOS',
  'UCHAS',
  'AJE',
  'AJES',
  'AZGO',
  'AZGOS',
  'DUMBRE',
  'MIENTO',
  'MIENTOS',
  'MENTO',
  'MENTOS',
  'ADURA',
  'EDURA',
  'IDURA',
  'ISIMO',
  'ISIMA',
  'ISIMOS',
  'ISIMAS',
  'ERRIMO',
  'ERRIMA',
  'ENSE',
  'ENSES',
  'EÑO',
  'EÑA',
  'EÑOS',
  'EÑAS',
];

const ENDINGS_AR = [
  'AR',
  'O',
  'AS',
  'A',
  'AMOS',
  'AIS',
  'AN',
  'ABA',
  'ABAS',
  'ABAMOS',
  'ABAIS',
  'ABAN',
  'E',
  'ASTE',
  'ASTEIS',
  'ARON',
  'ARE',
  'ARAS',
  'ARA',
  'AREMOS',
  'AREIS',
  'ARAN',
  'ARIA',
  'ARIAS',
  'ARIAMOS',
  'ARIAIS',
  'ARIAN',
  'ES',
  'EMOS',
  'EIS',
  'EN',
  'ARAMOS',
  'ARAIS',
  'ASE',
  'ASES',
  'ASEMOS',
  'ASEIS',
  'ASEN',
  'ARES',
  'AREN',
  'AD',
  'ANDO',
  'ADO',
  'ADA',
  'ADOS',
  'ADAS',
  'ARME',
  'ARTE',
  'ARSE',
  'ARNOS',
  'ARLO',
  'ARLA',
  'ARLOS',
  'ARLAS',
  'ARLE',
  'ARLES',
];

const ENDINGS_ER = [
  'ER',
  'O',
  'ES',
  'E',
  'EMOS',
  'EIS',
  'EN',
  'IA',
  'IAS',
  'IAMOS',
  'IAIS',
  'IAN',
  'I',
  'ISTE',
  'IO',
  'IMOS',
  'ISTEIS',
  'IERON',
  'ERE',
  'ERAS',
  'ERA',
  'EREMOS',
  'EREIS',
  'ERAN',
  'ERIA',
  'ERIAS',
  'ERIAMOS',
  'ERIAIS',
  'ERIAN',
  'A',
  'AS',
  'AMOS',
  'AIS',
  'AN',
  'IERA',
  'IERAS',
  'IERAMOS',
  'IERAIS',
  'IERAN',
  'IESE',
  'IESES',
  'IESEMOS',
  'IESEIS',
  'IESEN',
  'ED',
  'IENDO',
  'IDO',
  'IDA',
  'IDOS',
  'IDAS',
  'ERME',
  'ERTE',
  'ERSE',
  'ERNOS',
  'ERLO',
  'ERLA',
  'ERLOS',
  'ERLAS',
];

const ENDINGS_IR = [
  'IR',
  'O',
  'ES',
  'E',
  'IMOS',
  'IS',
  'EN',
  'IA',
  'IAS',
  'IAMOS',
  'IAIS',
  'IAN',
  'I',
  'ISTE',
  'IO',
  'ISTEIS',
  'IERON',
  'IRE',
  'IRAS',
  'IRA',
  'IREMOS',
  'IREIS',
  'IRAN',
  'IRIA',
  'IRIAS',
  'IRIAMOS',
  'IRIAIS',
  'IRIAN',
  'A',
  'AS',
  'AMOS',
  'AIS',
  'AN',
  'IERA',
  'IERAS',
  'IERAMOS',
  'IERAIS',
  'IERAN',
  'IESE',
  'IESES',
  'IESEMOS',
  'IESEIS',
  'IESEN',
  'ID',
  'IENDO',
  'IDO',
  'IDA',
  'IDOS',
  'IDAS',
  'IRME',
  'IRTE',
  'IRSE',
  'IRNOS',
  'IRLO',
  'IRLA',
  'IRLOS',
  'IRLAS',
];

export function normalizeWord(str: string): string {
  return str
    .trim()
    .replace(/Ñ/g, '\u0001')
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'Ñ')
    .toUpperCase();
}

function computeLetterMask(word: string): number {
  let mask = 0;
  for (let i = 0; i < word.length; i++) {
    const idx = ALPHABET.indexOf(word[i]);
    if (idx >= 0) mask |= 1 << idx;
  }
  return mask;
}

function deriveFeminineForm(base: string, suffix: string): string | null {
  if (!suffix || !/^[A-ZÑ]+$/.test(suffix)) return null;
  if (suffix === 'A' && base.endsWith('O')) return `${base.slice(0, -1)}A`;
  const firstChar = suffix[0];
  for (
    let i = base.length - 1;
    i >= Math.max(1, base.length - suffix.length - 2);
    i--
  ) {
    if (base[i] === firstChar) return `${base.slice(0, i)}${suffix}`;
  }
  const last = base[base.length - 1];
  if (last && !['A', 'E', 'I', 'O', 'U'].includes(last)) {
    return `${base}${suffix}`;
  }
  return null;
}

export function canFormWord(word: string, letters: string[]): boolean {
  if (!word || word.length > letters.length) return false;
  const counts = new Int8Array(27);
  for (let i = 0; i < letters.length; i++) {
    const idx = ALPHABET.indexOf(letters[i]);
    if (idx >= 0) counts[idx]++;
  }
  for (let i = 0; i < word.length; i++) {
    const idx = ALPHABET.indexOf(word[i]);
    if (idx < 0 || --counts[idx] < 0) return false;
  }
  return true;
}

const BUILTIN_SPANISH_SEEDS: string[] = [
  // 4 letras (escalera léxica y raíces)
  'CASA', 'PASA', 'MASA', 'TASA', 'COSA', 'ROSA', 'LOSA', 'MESA', 'PESA',
  'BESA', 'PATO', 'GATO', 'RATO', 'MATO', 'DATO', 'LATA', 'PATA', 'RATA',
  'MATA', 'NATA', 'LUNA', 'CUNA', 'TUNA', 'DUNA', 'MANO', 'MALO', 'PALO',
  'SALO', 'SOLO', 'POLO', 'BOLO', 'ROBO', 'LOBO', 'BOBO', 'CODO', 'MODO',
  'TODO', 'LODO', 'TORO', 'CORO', 'MORO', 'FORO', 'ORO', 'VIDA', 'MIDA',
  'CIMA', 'LIMA', 'RIMA', 'SIMA', 'VINO', 'FINO', 'PINO', 'SINO', 'TINO',
  // 4-6 letras raíces de familia léxica
  'CANTAR', 'SALTAR', 'BAILAR', 'MIRAR', 'HABLAR', 'COMER', 'BEBER', 'CORRER',
  'VIVIR', 'SUBIR', 'ABRIR', 'ESCRIBIR', 'VERDE', 'ROJO', 'AZUL', 'BLANCO',
  'LIBRO', 'CAMPO', 'MONTE', 'BARCO', 'TREN', 'CIELO', 'TIERRA', 'FUEGO',
  'AGUA', 'VIENTO', 'NOCHE', 'TARDE', 'NUEVO', 'VIEJO', 'BUENO', 'FUERTE',
  'DULCE', 'CLARO', 'GRANDE', 'FLOR', 'SOL', 'MAR', 'PAN', 'LUZ', 'VOZ',
  // 6-10 letras para generar atriles y palabra oculta
  'ESTACIONAR', 'CONCURSO', 'PRIMAVERA', 'ESCRITORIO', 'BIBLIOTECA',
  'CARRETERA', 'MARIPOSA', 'CHOCOLATE', 'VENTANAS', 'ORDENADOR',
  'ESPERANZA', 'HORIZONTE', 'LABERINTO', 'MONTAÑERO', 'TELESCOPIO',
  'DICCIONARIO', 'PANTALLAS', 'PROGRAMAR', 'AVENTURA', 'CATEDRAL',
  'DESTELLOS', 'ELECTRICO', 'FANTASIA', 'GUITARRA', 'HISTORIA',
  'INVIERNO', 'JARDINES', 'KILOMETRO', 'LIBERTAD', 'MAÑANERO',
  'NATURALEZA', 'ORQUESTA', 'PLANETARIO', 'QUINIENTOS', 'RELAMPAGO',
  'SINFONIA', 'TORMENTAS', 'UNIVERSO', 'VALENTIA', 'XILOFONO',
  'ZAPATERIA', 'ALFABETO', 'BRILLANTE', 'CAMINANTE', 'DESPERTAR',
  'ENCONTRAR', 'FORTALEZA', 'GENEROSO', 'HERMOSURA', 'ILUSIONAR',
];

export class SpanishDictionaryEngine {
  private baseWordsSet = new Set<string>();
  private baseWordsList: string[] = [];
  private baseWordMasks = new Uint32Array(0);
  private verbStemsAr = new Set<string>();
  private verbStemsEr = new Set<string>();
  private verbStemsIr = new Set<string>();
  private prefixSet = new Set<string>(BASE_PREFIXES);
  private suffixSet = new Set<string>(BASE_DERIVATIONAL_SUFFIXES);
  private stats: DictionaryStats = {
    loaded: false,
    loading: false,
    error: null,
    sourceName: 'API Gemini (/api/verify-word)',
    baseWordsCount: 0,
    verbStemsCount: 0,
    affixesCount: 0,
  };
  private listeners = new Set<(stats: DictionaryStats) => void>();

  constructor() {
    this.parseRawDictionaryText(
      BUILTIN_SPANISH_SEEDS.join('\n'),
      'API Gemini (/api/verify-word)',
    );
  }

  subscribe(listener: (stats: DictionaryStats) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.stats });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = { ...this.stats };
    this.listeners.forEach((cb) => cb(snapshot));
  }

  getStats(): DictionaryStats {
    return { ...this.stats };
  }

  private resetStores(): void {
    this.baseWordsSet.clear();
    this.baseWordsList = [];
    this.baseWordMasks = new Uint32Array(0);
    this.verbStemsAr.clear();
    this.verbStemsEr.clear();
    this.verbStemsIr.clear();
    this.prefixSet = new Set(BASE_PREFIXES);
    this.suffixSet = new Set(BASE_DERIVATIONAL_SUFFIXES);
  }

  private registerBaseWord(word: string): void {
    if (!/^[A-ZÑ]{2,10}$/.test(word)) return;
    this.baseWordsSet.add(word);
    if (word.length >= 4 && !NON_VERB_NOUNS.has(word)) {
      const stem = word.slice(0, -2);
      if (word.endsWith('AR')) this.verbStemsAr.add(stem);
      else if (word.endsWith('ER')) this.verbStemsEr.add(stem);
      else if (word.endsWith('IR')) this.verbStemsIr.add(stem);
    }
  }

  private parseAffixEntry(trimmed: string): void {
    const isPrefix =
      trimmed.endsWith('-') || trimmed.endsWith('‒') || trimmed.endsWith('–');
    const isSuffix =
      trimmed.startsWith('-') ||
      trimmed.startsWith('‒') ||
      trimmed.startsWith('–');
    const cleanBody = trimmed
      .replace(/^[-‒–\u0301\s]+|[-‒–\u0301\s]+$/g, '')
      .trim();

    if (cleanBody.includes(',')) {
      const [rawBase, rawFem] = cleanBody.split(',');
      const base = normalizeWord(rawBase);
      const fem = normalizeWord(rawFem);
      if (/^[A-ZÑ]{2,8}$/.test(base)) {
        if (isPrefix) this.prefixSet.add(base);
        if (isSuffix) this.suffixSet.add(base);
        const femForm = deriveFeminineForm(base, fem);
        if (femForm && /^[A-ZÑ]{2,8}$/.test(femForm)) {
          if (isPrefix) this.prefixSet.add(femForm);
          if (isSuffix) this.suffixSet.add(femForm);
        }
      }
    } else {
      const clean = normalizeWord(cleanBody);
      if (/^[A-ZÑ]{2,8}$/.test(clean)) {
        if (isPrefix) this.prefixSet.add(clean);
        if (isSuffix) this.suffixSet.add(clean);
      }
    }
  }

  parseRawDictionaryText(text: string, sourceName: string): void {
    this.resetStores();
    const rawLines = text.split(/\r?\n/);
    for (let i = 0; i < rawLines.length; i++) {
      const trimmed = rawLines[i].trim();
      if (!trimmed) continue;
      if (
        trimmed.startsWith('-') ||
        trimmed.endsWith('-') ||
        trimmed.startsWith('‒') ||
        trimmed.endsWith('‒') ||
        trimmed.startsWith('–') ||
        trimmed.endsWith('–')
      ) {
        this.parseAffixEntry(trimmed);
        continue;
      }
      if (trimmed.includes(',')) {
        const [rawBase, rawFem] = trimmed.split(',');
        const baseWord = normalizeWord(rawBase);
        const femSuffix = normalizeWord(rawFem);
        this.registerBaseWord(baseWord);
        const femWord = deriveFeminineForm(baseWord, femSuffix);
        if (femWord) this.registerBaseWord(femWord);
      } else {
        this.registerBaseWord(normalizeWord(trimmed));
      }
    }

    this.baseWordsList = Array.from(this.baseWordsSet);
    this.baseWordMasks = new Uint32Array(this.baseWordsList.length);
    for (let i = 0; i < this.baseWordsList.length; i++) {
      this.baseWordMasks[i] = computeLetterMask(this.baseWordsList[i]);
    }

    const totalVerbs =
      this.verbStemsAr.size + this.verbStemsEr.size + this.verbStemsIr.size;

    this.stats = {
      loaded: this.baseWordsList.length > 0,
      loading: false,
      error:
        this.baseWordsList.length > 0
          ? null
          : 'El archivo no contiene palabras válidas.',
      sourceName,
      baseWordsCount: this.baseWordsList.length,
      verbStemsCount: totalVerbs,
      affixesCount: this.prefixSet.size + this.suffixSet.size,
    };
    this.emit();
  }

  async ensureLoaded(): Promise<void> {
    if (!this.stats.loaded) {
      this.parseRawDictionaryText(
        BUILTIN_SPANISH_SEEDS.join('\n'),
        'API Gemini (/api/verify-word)',
      );
    }
  }

  async reloadDefault(): Promise<void> {
    this.parseRawDictionaryText(
      BUILTIN_SPANISH_SEEDS.join('\n'),
      'API Gemini (/api/verify-word)',
    );
  }

  private checkCoreOrVerb(
    candidate: string,
  ): { type: WordCategory; label: string; detail: string } | null {
    if (candidate.length < 2) return null;

    if (this.baseWordsSet.has(candidate)) {
      return {
        type: 'base',
        label: candidate,
        detail: 'palabra del diccionario',
      };
    }

    const irreg = IRREGULAR_VERBS[candidate];
    if (irreg) {
      return {
        type: 'verbo',
        label: candidate,
        detail: `forma verbal irregular de ${irreg}`,
      };
    }

    if (candidate.endsWith('S') && candidate.length >= 3) {
      const withoutS = candidate.slice(0, -1);
      const lastChar = withoutS[withoutS.length - 1];
      if (
        ['A', 'E', 'I', 'O', 'U'].includes(lastChar) &&
        this.baseWordsSet.has(withoutS)
      ) {
        return {
          type: 'plural',
          label: withoutS,
          detail: `plural de ${withoutS}`,
        };
      }
      if (withoutS.endsWith('A')) {
        const mascO = `${withoutS.slice(0, -1)}O`;
        if (this.baseWordsSet.has(mascO)) {
          return {
            type: 'flexion',
            label: mascO,
            detail: `femenino plural de ${mascO}`,
          };
        }
      }
    }

    if (candidate.endsWith('ES') && candidate.length >= 4) {
      const stem = candidate.slice(0, -2);
      const lastChar = stem[stem.length - 1];
      if (
        !['A', 'E', 'I', 'O', 'U', 'Z'].includes(lastChar) &&
        this.baseWordsSet.has(stem)
      ) {
        return {
          type: 'plural',
          label: stem,
          detail: `plural de ${stem}`,
        };
      }
      if (candidate.endsWith('CES') && candidate.length >= 4) {
        const zWord = `${candidate.slice(0, -3)}Z`;
        if (this.baseWordsSet.has(zWord)) {
          return {
            type: 'plural',
            label: zWord,
            detail: `plural de ${zWord}`,
          };
        }
      }
    }

    if (candidate.endsWith('A') && candidate.length >= 3) {
      const stem = candidate.slice(0, -1);
      if (this.baseWordsSet.has(`${stem}O`)) {
        return {
          type: 'flexion',
          label: `${stem}O`,
          detail: `femenino de ${stem}O`,
        };
      }
      if (
        (stem.endsWith('OR') ||
          stem.endsWith('ON') ||
          stem.endsWith('AN') ||
          stem.endsWith('ES')) &&
        this.baseWordsSet.has(stem)
      ) {
        return {
          type: 'flexion',
          label: stem,
          detail: `femenino de ${stem}`,
        };
      }
    }

    for (const end of ENDINGS_AR) {
      if (candidate.endsWith(end) && candidate.length > end.length + 1) {
        const stem = candidate.slice(0, candidate.length - end.length);
        if (this.verbStemsAr.has(stem)) {
          return {
            type: 'verbo',
            label: `${stem}AR`,
            detail: `forma verbal de ${stem}AR`,
          };
        }
      }
    }

    for (const end of ENDINGS_ER) {
      if (candidate.endsWith(end) && candidate.length > end.length + 1) {
        const stem = candidate.slice(0, candidate.length - end.length);
        if (this.verbStemsEr.has(stem)) {
          return {
            type: 'verbo',
            label: `${stem}ER`,
            detail: `forma verbal de ${stem}ER`,
          };
        }
      }
    }

    for (const end of ENDINGS_IR) {
      if (candidate.endsWith(end) && candidate.length > end.length + 1) {
        const stem = candidate.slice(0, candidate.length - end.length);
        if (this.verbStemsIr.has(stem)) {
          return {
            type: 'verbo',
            label: `${stem}IR`,
            detail: `forma verbal de ${stem}IR`,
          };
        }
      }
    }

    return null;
  }

  private checkElidedRootWithSuffix(
    core: string,
    suffix: string,
  ): string | null {
    if (!this.suffixSet.has(suffix)) return null;
    if (!['A', 'E', 'I', 'O', 'U'].includes(suffix[0])) return null;
    for (const vowel of ['A', 'O', 'E']) {
      const reconstructed = `${core}${vowel}`;
      if (this.baseWordsSet.has(reconstructed)) return reconstructed;
    }
    return null;
  }

  private isLonelyAffix(rawWord: string): boolean {
    const word = normalizeWord(rawWord);
    if (!word) return false;
    return (
      !this.baseWordsSet.has(word) &&
      (this.prefixSet.has(word) || this.suffixSet.has(word))
    );
  }

  validateWord(rawWord: string): WordValidationResult {
    const word = normalizeWord(rawWord);
    if (!word || word.length < 2 || word.length > 10 || !/^[A-ZÑ]+$/.test(word)) {
      return {
        valid: false,
        detail: 'Debe tener entre 2 y 10 letras válidas.',
        category: 'invalida',
      };
    }

    const direct = this.checkCoreOrVerb(word);
    if (direct) {
      return {
        valid: true,
        detail: direct.detail,
        category: direct.type,
      };
    }

    for (let j = word.length - 2; j >= 2; j--) {
      const core = word.slice(0, j);
      const suf = word.slice(j);
      if (!this.suffixSet.has(suf)) continue;
      const coreMatch = this.checkCoreOrVerb(core);
      if (coreMatch) {
        return {
          valid: true,
          detail: `${coreMatch.label} + sufijo -${suf}`,
          category: 'derivada',
        };
      }
      const elided = this.checkElidedRootWithSuffix(core, suf);
      if (elided) {
        return {
          valid: true,
          detail: `${elided} + sufijo -${suf}`,
          category: 'derivada',
        };
      }
    }

    for (let i = 1; i <= word.length - 2; i++) {
      const pref = word.slice(0, i);
      const core = word.slice(i);
      if (!this.prefixSet.has(pref)) continue;
      const coreMatch = this.checkCoreOrVerb(core);
      if (coreMatch) {
        return {
          valid: true,
          detail: `prefijo ${pref}- + ${coreMatch.label}`,
          category: 'derivada',
        };
      }
    }

    for (let i = 1; i <= word.length - 4; i++) {
      const pref = word.slice(0, i);
      if (!this.prefixSet.has(pref)) continue;
      for (let j = word.length - 2; j >= i + 2; j--) {
        const core = word.slice(i, j);
        const suf = word.slice(j);
        if (!this.suffixSet.has(suf)) continue;
        const coreMatch = this.checkCoreOrVerb(core);
        if (coreMatch) {
          return {
            valid: true,
            detail: `prefijo ${pref}- + ${coreMatch.label} + sufijo -${suf}`,
            category: 'derivada',
          };
        }
        const elided = this.checkElidedRootWithSuffix(core, suf);
        if (elided) {
          return {
            valid: true,
            detail: `prefijo ${pref}- + ${elided} + sufijo -${suf}`,
            category: 'derivada',
          };
        }
      }
    }

    if (this.isLonelyAffix(word)) {
      return {
        valid: false,
        detail: 'Los afijos sueltos no son válidos; deben unirse a una palabra.',
        category: 'invalida',
      };
    }

    return {
      valid: false,
      detail: 'No figura en el diccionario ni como forma verbal o derivada.',
      category: 'invalida',
    };
  }

  findValidWordsForRack(
    letters: string[],
    maxResults = 160,
  ): RackWordMatch[] {
    if (!this.stats.loaded || letters.length === 0) return [];
    const normLetters = letters.map((l) => normalizeWord(l));
    const invRackMask = ~computeLetterMask(normLetters.join(''));
    const foundMap = new Map<string, RackWordMatch>();

    const tryRegister = (
      word: string,
      detail: string,
      category: WordCategory,
    ) => {
      if (
        word.length >= 2 &&
        word.length <= normLetters.length &&
        !foundMap.has(word) &&
        canFormWord(word, normLetters)
      ) {
        foundMap.set(word, {
          word,
          length: word.length,
          detail,
          category,
        });
      }
    };

    for (const [form, inf] of Object.entries(IRREGULAR_VERBS)) {
      if ((computeLetterMask(form) & invRackMask) === 0) {
        tryRegister(form, `forma verbal irregular de ${inf}`, 'verbo');
      }
    }

    const commonSuffixes = ['MENTE', 'ITO', 'ITA'];
    const commonPrefixes = ['RE', 'DES', 'IN', 'ANTI', 'PRE', 'SUB'];
    const commonArEnds = [
      'O',
      'AS',
      'A',
      'AMOS',
      'AN',
      'ABA',
      'ARON',
      'ANDO',
      'ADO',
      'ADA',
    ];
    const commonErIrEnds = [
      'O',
      'ES',
      'E',
      'EMOS',
      'IMOS',
      'EN',
      'IA',
      'IERON',
      'IENDO',
      'IDO',
      'IDA',
    ];

    for (let i = 0; i < this.baseWordsList.length; i++) {
      const word = this.baseWordsList[i];
      if (
        (this.baseWordMasks[i] & invRackMask) === 0 &&
        canFormWord(word, normLetters)
      ) {
        tryRegister(word, 'palabra del diccionario', 'base');
        const last = word[word.length - 1];
        if (['A', 'E', 'I', 'O', 'U'].includes(last)) {
          tryRegister(`${word}S`, `plural de ${word}`, 'plural');
        } else if (last === 'Z') {
          tryRegister(`${word.slice(0, -1)}CES`, `plural de ${word}`, 'plural');
        } else if (['L', 'N', 'R', 'D', 'J', 'Y'].includes(last)) {
          tryRegister(`${word}ES`, `plural de ${word}`, 'plural');
        }
        if (last === 'O') {
          tryRegister(`${word.slice(0, -1)}A`, `femenino de ${word}`, 'flexion');
          tryRegister(
            `${word.slice(0, -1)}AS`,
            `femenino plural de ${word}`,
            'flexion',
          );
        }
        for (const suf of commonSuffixes) {
          if (word.length + suf.length <= normLetters.length) {
            tryRegister(`${word}${suf}`, `${word} + sufijo -${suf}`, 'derivada');
          }
        }
        for (const pref of commonPrefixes) {
          if (word.length + pref.length <= normLetters.length) {
            tryRegister(
              `${pref}${word}`,
              `prefijo ${pref}- + ${word}`,
              'derivada',
            );
          }
        }
      }

      if (
        word.length >= 4 &&
        word.length <= 9 &&
        !NON_VERB_NOUNS.has(word) &&
        (word.endsWith('AR') || word.endsWith('ER') || word.endsWith('IR'))
      ) {
        const stem = word.slice(0, -2);
        const ends = word.endsWith('AR') ? commonArEnds : commonErIrEnds;
        for (const end of ends) {
          const conj = `${stem}${end}`;
          if (
            conj.length <= normLetters.length &&
            (computeLetterMask(conj) & invRackMask) === 0
          ) {
            tryRegister(conj, `forma verbal de ${word}`, 'verbo');
          }
        }
      }
    }

    return Array.from(foundMap.values())
      .sort((a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'))
      .slice(0, maxResults);
  }

  generateLetrasRack(
    numVowels: number,
    rng: () => number = Math.random,
  ): string[] {
    const safeVowels = Math.max(3, Math.min(7, numVowels));
    const numConsonants = 10 - safeVowels;
    const poolWords = this.baseWordsList.filter(
      (w) => w.length >= 6 && w.length <= 10,
    );

    let bestRack: string[] = [];
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate: string[] = [];
      let vCount = 0;
      let cCount = 0;

      if (poolWords.length > 0) {
        const seedWord = poolWords[Math.floor(rng() * poolWords.length)];
        for (const ch of seedWord) {
          if (VOWELS.includes(ch)) {
            if (vCount < safeVowels) {
              candidate.push(ch);
              vCount++;
            }
          } else if (cCount < numConsonants) {
            candidate.push(ch);
            cCount++;
          }
        }
      }

      while (vCount < safeVowels) {
        candidate.push(
          WEIGHTED_VOWELS[Math.floor(rng() * WEIGHTED_VOWELS.length)],
        );
        vCount++;
      }
      while (cCount < numConsonants) {
        candidate.push(
          WEIGHTED_CONSONANTS[Math.floor(rng() * WEIGHTED_CONSONANTS.length)],
        );
        cCount++;
      }

      if (this.stats.loaded) {
        const matches = this.findValidWordsForRack(candidate, 10);
        if (matches.length >= 4 && matches[0].length >= 6) {
          bestRack = candidate;
          break;
        }
        if (matches.length > 0 && bestRack.length === 0) {
          bestRack = candidate;
        }
      } else {
        bestRack = candidate;
        break;
      }
    }

    if (bestRack.length < 10) {
      while (bestRack.length < safeVowels) {
        bestRack.push(
          WEIGHTED_VOWELS[Math.floor(rng() * WEIGHTED_VOWELS.length)],
        );
      }
      while (bestRack.length < 10) {
        bestRack.push(
          WEIGHTED_CONSONANTS[Math.floor(rng() * WEIGHTED_CONSONANTS.length)],
        );
      }
    }

    for (let i = bestRack.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [bestRack[i], bestRack[j]] = [bestRack[j], bestRack[i]];
    }
    return bestRack;
  }

  pickCpuLetrasPlay(
    letters: string[],
    difficulty: CpuDifficulty,
  ): { word: string; points: number; detail: string } {
    const matches = this.findValidWordsForRack(letters, 120);
    if (matches.length === 0) {
      return { word: '-', points: 0, detail: 'Sin palabra válida' };
    }
    if (difficulty === 'maestro') {
      const best = matches[0];
      return { word: best.word, points: best.length, detail: best.detail };
    }
    if (difficulty === 'concursante') {
      const targetLen = Math.max(
        4,
        matches[0].length - (Math.random() < 0.6 ? 1 : 2),
      );
      const pool = matches.filter(
        (m) => m.length >= targetLen - 1 && m.length <= targetLen + 1,
      );
      const pick =
        pool.length > 0
          ? pool[Math.floor(Math.random() * pool.length)]
          : matches[Math.min(matches.length - 1, 3)];
      return { word: pick.word, points: pick.length, detail: pick.detail };
    }
    const mid = matches.filter((m) => m.length >= 3 && m.length <= 6);
    const pick =
      mid.length > 0
        ? mid[Math.floor(Math.random() * mid.length)]
        : matches[matches.length - 1];
    return { word: pick.word, points: pick.length, detail: pick.detail };
  }

  pickRandomBaseWord(
    minLen = 9,
    maxLen = 10,
    rng: () => number = Math.random,
  ): string | null {
    if (!this.stats.loaded) return null;
    const pool = this.baseWordsList.filter(
      (w) => w.length >= minLen && w.length <= maxLen,
    );
    if (pool.length === 0) return null;
    return pool[Math.floor(rng() * pool.length)];
  }

  searchByPattern(
    rawPattern: string,
    options: { minLen?: number; maxLen?: number; limit?: number } = {},
  ): string[] {
    if (!this.stats.loaded) return [];
    const minLen = Math.max(2, options.minLen ?? 2);
    const maxLen = Math.min(10, options.maxLen ?? 10);
    const limit = options.limit ?? 120;
    const cleaned = normalizeWord(rawPattern).replace(/[^A-ZÑ?*]/g, '');
    if (!cleaned) return [];

    const regexBody = cleaned
      .replace(/\?/g, '[A-ZÑ]')
      .replace(/\*/g, '[A-ZÑ]*');
    let regex: RegExp;
    try {
      regex = new RegExp(`^${regexBody}$`);
    } catch {
      return [];
    }

    const out: string[] = [];
    for (let i = 0; i < this.baseWordsList.length; i++) {
      const w = this.baseWordsList[i];
      if (w.length < minLen || w.length > maxLen) continue;
      if (regex.test(w)) {
        out.push(w);
        if (out.length >= limit) break;
      }
    }
    return out.sort((a, b) => b.length - a.length || a.localeCompare(b, 'es'));
  }

  getWordFamily(rawWord: string): RackWordMatch[] {
    if (!this.stats.loaded) return [];
    const base = normalizeWord(rawWord).replace(/[^A-ZÑ]/g, '');
    if (base.length < 2 || base.length > 10) return [];

    const candidates = new Set<string>([base]);
    const last = base[base.length - 1];

    if (['A', 'E', 'I', 'O', 'U'].includes(last)) {
      candidates.add(`${base}S`);
    } else if (last === 'Z') {
      candidates.add(`${base.slice(0, -1)}CES`);
    } else {
      candidates.add(`${base}ES`);
    }

    if (last === 'O') {
      candidates.add(`${base.slice(0, -1)}A`);
      candidates.add(`${base.slice(0, -1)}AS`);
    } else if (
      base.endsWith('OR') ||
      base.endsWith('ON') ||
      base.endsWith('AN') ||
      base.endsWith('ES')
    ) {
      candidates.add(`${base}A`);
      candidates.add(`${base}AS`);
    }

    if (
      base.length >= 4 &&
      !NON_VERB_NOUNS.has(base) &&
      (base.endsWith('AR') || base.endsWith('ER') || base.endsWith('IR'))
    ) {
      const stem = base.slice(0, -2);
      const endings = base.endsWith('AR')
        ? ENDINGS_AR
        : base.endsWith('ER')
          ? ENDINGS_ER
          : ENDINGS_IR;
      for (const end of endings) {
        candidates.add(`${stem}${end}`);
      }
    }

    for (const pref of BASE_PREFIXES) {
      candidates.add(`${pref}${base}`);
    }
    for (const suf of BASE_DERIVATIONAL_SUFFIXES) {
      candidates.add(`${base}${suf}`);
      if (['A', 'E', 'I', 'O'].includes(last)) {
        candidates.add(`${base.slice(0, -1)}${suf}`);
      }
    }

    const validList: RackWordMatch[] = [];
    for (const cand of candidates) {
      if (cand.length < 2 || cand.length > 10) continue;
      const res = this.validateWord(cand);
      if (res.valid) {
        validList.push({
          word: cand,
          length: cand.length,
          detail: res.detail,
          category: res.category,
        });
      }
    }

    return validList.sort(
      (a, b) => a.length - b.length || a.word.localeCompare(b.word, 'es'),
    );
  }

  findLadderNeighbors(rawWord: string, limit = 40): string[] {
    if (!this.stats.loaded) return [];
    const word = normalizeWord(rawWord).replace(/[^A-ZÑ]/g, '');
    if (word.length < 3 || word.length > 6) return [];

    const neighbors: string[] = [];
    for (let pos = 0; pos < word.length; pos++) {
      for (let c = 0; c < ALPHABET.length; c++) {
        const ch = ALPHABET[c];
        if (ch === word[pos]) continue;
        const next = `${word.slice(0, pos)}${ch}${word.slice(pos + 1)}`;
        if (this.baseWordsSet.has(next)) {
          neighbors.push(next);
          if (neighbors.length >= limit) return neighbors;
        }
      }
    }
    return neighbors;
  }
}

export const dictionaryEngine = new SpanishDictionaryEngine();
