import { boardCells, routeCells } from './model.ts';

export type CellContentType = 'movie' | 'series' | 'mixed' | 'youtube';

export function boardThemeOptions() {
  const themes = new Map<string, CellContentType>();
  for (const cell of [...boardCells, ...routeCells]) {
    if (cell.theme) themes.set(cell.theme, 'movie');
  }
  for (const { theme, contentType } of Object.values(cellRules)) themes.set(theme, contentType);
  return themes;
}

export const cellRules: Record<string, { theme: string; contentType: CellContentType }> = {
  "penalty-1": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-2": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-3": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-4": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-5": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-6": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-7": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-8": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-9": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-10": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-11": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-12": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-13": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-14": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "1": {
    "theme": "Комедии 80-90х",
    "contentType": "movie"
  },
  "2": {
    "theme": "Комедии 00х",
    "contentType": "movie"
  },
  "3": {
    "theme": "Комедии 10х",
    "contentType": "movie"
  },
  "4": {
    "theme": "Комедии 20х",
    "contentType": "movie"
  },
  "5": {
    "theme": "Фильмы, аниме, мультсериалы и мультфильмы 1985, 1995, 2005, 2015 и 2025 годов",
    "contentType": "mixed"
  },
  "6": {
    "theme": "Ужасы 80-90х",
    "contentType": "movie"
  },
  "8": {
    "theme": "Любое аниме 2011+ года",
    "contentType": "series"
  },
  "9": {
    "theme": "Ужасы 00х",
    "contentType": "movie"
  },
  "10": {
    "theme": "Ужасы 10х",
    "contentType": "movie"
  },
  "11": {
    "theme": "Ужасы 20х",
    "contentType": "movie"
  },
  "12": {
    "theme": "Драмы/мелодрамы 80-90х",
    "contentType": "movie"
  },
  "13": {
    "theme": "Ужасы, где злодей в маске",
    "contentType": "movie"
  },
  "14": {
    "theme": "Драмы/мелодрамы 00х",
    "contentType": "movie"
  },
  "15": {
    "theme": "Ютуб-ролики длительностью от 1 до 2 часов",
    "contentType": "youtube"
  },
  "16": {
    "theme": "Драмы/мелодрамы 10х",
    "contentType": "movie"
  },
  "17": {
    "theme": "Драмы/мелодрамы 20х",
    "contentType": "movie"
  },
  "18": {
    "theme": "Боевики 80-90х",
    "contentType": "movie"
  },
  "20": {
    "theme": "Боевики 00х",
    "contentType": "movie"
  },
  "21": {
    "theme": "Боевики 10х",
    "contentType": "movie"
  },
  "22": {
    "theme": "Боевики 20х",
    "contentType": "movie"
  },
  "23": {
    "theme": "В названии есть цвет радуги: фильмы, мультфильмы, сериалы, мультсериалы, аниме",
    "contentType": "mixed"
  },
  "24": {
    "theme": "Детективы/Триллеры 80-90х",
    "contentType": "movie"
  },
  "25": {
    "theme": "Детективы/Триллеры 00х",
    "contentType": "movie"
  },
  "26": {
    "theme": "Детективы/Триллеры 10х",
    "contentType": "movie"
  },
  "27": {
    "theme": "Фантастика 2ч и более",
    "contentType": "movie"
  },
  "29": {
    "theme": "Детективы/Триллеры 20х",
    "contentType": "movie"
  },
  "30": {
    "theme": "Путешествие во времени",
    "contentType": "movie"
  },
  "31": {
    "theme": "Фильмы Marvel/DC",
    "contentType": "movie"
  },
  "32": {
    "theme": "Фильмы о ВОВ",
    "contentType": "movie"
  },
  "33": {
    "theme": "Судебные дела, адвокаты, тюрьма",
    "contentType": "movie"
  },
  "34": {
    "theme": "В названии есть цифра, число или числительное (не порядковый номер): фильмы, мультфильмы, сериалы, мультсериалы, аниме",
    "contentType": "mixed"
  },
  "35": {
    "theme": "Ограбления и аферы",
    "contentType": "movie"
  },
  "37": {
    "theme": "Действие происходит на острове",
    "contentType": "movie"
  },
  "38": {
    "theme": "Жанр «Ток-шоу» или «Реальное ТВ»",
    "contentType": "youtube"
  },
  "39": {
    "theme": "Фильмы-катастрофы, стихийные бедствия, конец света",
    "contentType": "movie"
  },
  "40": {
    "theme": "Любое аниме до 2010 года",
    "contentType": "series"
  },
  "41": {
    "theme": "Морские приключения, пираты",
    "contentType": "movie"
  },
  "42": {
    "theme": "Средневековье",
    "contentType": "movie"
  },
  "43": {
    "theme": "Документальный фильм BBC",
    "contentType": "mixed"
  },
  "45": {
    "theme": "Университет/школа",
    "contentType": "movie"
  },
  "46": {
    "theme": "Название из одного слова (в оригинале, в переводе — без разницы): фильмы, мультфильмы, сериалы, мультсериалы, аниме",
    "contentType": "mixed"
  },
  "47": {
    "theme": "Любовный треугольник",
    "contentType": "movie"
  },
  "48": {
    "theme": "Новогодние фильмы",
    "contentType": "movie"
  },
  "49": {
    "theme": "Советские фильмы",
    "contentType": "movie"
  },
  "50": {
    "theme": "Полнометражные мультфильмы (не аниме) названные в честь главного героя",
    "contentType": "movie"
  },
  "51": {
    "theme": "Экранизация",
    "contentType": "movie"
  },
  "52": {
    "theme": "Фильмы и сериалы про врачей",
    "contentType": "mixed"
  },
  "54": {
    "theme": "Про королевскую/императорскую/царскую семью",
    "contentType": "movie"
  },
  "55": {
    "theme": "Союзмультфильм",
    "contentType": "mixed"
  },
  "56": {
    "theme": "Мультфильмы 00х",
    "contentType": "movie"
  },
  "57": {
    "theme": "Комедия 1999 года",
    "contentType": "mixed"
  },
  "58": {
    "theme": "Мультфильмы 10х",
    "contentType": "movie"
  },
  "59": {
    "theme": "Мультфильмы 20х",
    "contentType": "movie"
  },
  "61": {
    "theme": "Фильмы, победившие в Оскар",
    "contentType": "movie"
  },
  "62": {
    "theme": "Аниме 2011-2013  года",
    "contentType": "series"
  },
  "63": {
    "theme": "Мультфильмы, победившие в Оскар",
    "contentType": "movie"
  },
  "64": {
    "theme": "Аниме на букву «Н»",
    "contentType": "series"
  },
  "65": {
    "theme": "Мультсериалы с ТНТ и СТС",
    "contentType": "series"
  },
  "66": {
    "theme": "Мультсериалы для детского сада",
    "contentType": "series"
  },
  "67": {
    "theme": "Первый просмотренный тайтл игрока на первом месте (если ты первый, то второго места)",
    "contentType": "mixed"
  },
  "68": {
    "theme": "Натальная карта",
    "contentType": "youtube"
  },
  "69": {
    "theme": "Мама в 16",
    "contentType": "youtube"
  },
  "70": {
    "theme": "Аниме Кодомо",
    "contentType": "series"
  },
  "71": {
    "theme": "Аниме Сёнэн",
    "contentType": "series"
  },
  "72": {
    "theme": "Аниме, в которых меньше 14 серий",
    "contentType": "series"
  },
  "73": {
    "theme": "Кулинарное шоу",
    "contentType": "youtube"
  },
  "75": {
    "theme": "Аниме Сэйнэн",
    "contentType": "series"
  },
  "76": {
    "theme": "Фильмы и сериалы только из стран Азии",
    "contentType": "mixed"
  },
  "77": {
    "theme": "Фильм про мафию",
    "contentType": "movie"
  },
  "78": {
    "theme": "Аниме Исекай",
    "contentType": "series"
  },
  "79": {
    "theme": "Фильм в жанре киберпанк",
    "contentType": "movie"
  },
  "80": {
    "theme": "Фильмы с Джонни Деппом",
    "contentType": "movie"
  },
  "81": {
    "theme": "Фильмы с Анджелиной Джоли",
    "contentType": "movie"
  },
  "82": {
    "theme": "Фильм с рейтингом 5.1 на кинопоиске",
    "contentType": "movie"
  },
  "83": {
    "theme": "Сериалы с 5+ сезонами",
    "contentType": "series"
  },
  "84": {
    "theme": "В названии есть фамилия: фильмы, мультфильмы, сериалы, мультсериалы, аниме",
    "contentType": "mixed"
  },
  "85": {
    "theme": "Фильм с рейтингом 6.5 на кинопоиске",
    "contentType": "movie"
  },
  "86": {
    "theme": "Фильм с рейтингом 8 на кинопоиске",
    "contentType": "movie"
  },
  "87": {
    "theme": "Сериал/мультсериал общей продолжительностью до 4-5ч",
    "contentType": "series"
  },
  "88": {
    "theme": "В названии есть имя: фильмы, мультфильмы, сериалы, мультсериалы, аниме",
    "contentType": "mixed"
  },
  "89": {
    "theme": "В названии есть слово любовь или его производные",
    "contentType": "mixed"
  },
  "90": {
    "theme": "Аниме, которые длятся больше 100 серий",
    "contentType": "series"
  },
  "91": {
    "theme": "Мультсериалы производства России",
    "contentType": "series"
  },
  "92": {
    "theme": "Аниме Хаяо Миядзаки",
    "contentType": "movie"
  },
  "94": {
    "theme": "Мультфильм 18+",
    "contentType": "movie"
  },
  "95": {
    "theme": "Фильмы с волками",
    "contentType": "movie"
  },
  "96": {
    "theme": "Фильмы, в которых нет диалогов",
    "contentType": "movie"
  },
  "97": {
    "theme": "Фильмы, у которых больше трёх частей",
    "contentType": "movie"
  },
  "98": {
    "theme": "Фильмы и сериалы из стран Европы (хотя бы одна страна производства — европейская)",
    "contentType": "mixed"
  },
  "100": {
    "theme": "Сериалы, основанные на реальных преступлениях",
    "contentType": "series"
  },
  "route-1": {
    "theme": "Фэнтези/Фантастика 80-90х",
    "contentType": "movie"
  },
  "route-2": {
    "theme": "Фэнтези/Фантастика 00х",
    "contentType": "movie"
  },
  "route-3": {
    "theme": "Фэнтези/Фантастика 10х",
    "contentType": "movie"
  },
  "route-4": {
    "theme": "Фэнтези/Фантастика 20х",
    "contentType": "movie"
  },
  "route-5": {
    "theme": "На одну букву: фильмы, сериалы, мультфильмы и мультсериалы (не аниме), начинающиеся на букву, которую выберет игрок",
    "contentType": "mixed"
  },
  "route-6": {
    "theme": "Приключения",
    "contentType": "movie"
  },
  "route-7": {
    "theme": "Вестерны",
    "contentType": "movie"
  },
  "route-8": {
    "theme": "Исторические",
    "contentType": "movie"
  },
  "route-9": {
    "theme": "Мюзикл",
    "contentType": "movie"
  },
  "route-10": {
    "theme": "Жанр «Спорт» + фильмы про гонки и машины",
    "contentType": "movie"
  },
  "route-11": {
    "theme": "Про роботов, ИИ",
    "contentType": "movie"
  },
  "route-12": {
    "theme": "Постапокалипсис",
    "contentType": "movie"
  },
  "route-13": {
    "theme": "Ремейки: фильмы, сериалы, аниме, мультфильмы",
    "contentType": "mixed"
  },
  "route-14": {
    "theme": "Про вампиров/оборотней/ведьм/драконов",
    "contentType": "movie"
  },
  "route-15": {
    "theme": "Приведения и дома с привидениями",
    "contentType": "movie"
  },
  "route-16": {
    "theme": "Мультфильм DreamWorks",
    "contentType": "movie"
  },
  "route-17": {
    "theme": "Фильм французского производства",
    "contentType": "movie"
  },
  "route-18": {
    "theme": "Фильм с актёрами, которые сыграли супергероев",
    "contentType": "movie"
  },
  "route-19": {
    "theme": "Азиатский ужастик",
    "contentType": "movie"
  },
  "route-21": {
    "theme": "Аниме Сёдзё",
    "contentType": "series"
  },
  "route-22": {
    "theme": "Музыкальное шоу",
    "contentType": "youtube"
  },
  "route-23": {
    "theme": "Танцевальное шоу",
    "contentType": "youtube"
  },
  "route-24": {
    "theme": "Советские и российские сериалы",
    "contentType": "series"
  },
  "route-25": {
    "theme": "Тревел шоу",
    "contentType": "youtube"
  },
  "route-26": {
    "theme": "Шоу о выживании",
    "contentType": "youtube"
  },
  "route-27": {
    "theme": "Космос, пришельцы",
    "contentType": "movie"
  },
  "route-28": {
    "theme": "Ютуб-ролики длительностью от 1 до 2 часов",
    "contentType": "youtube"
  },
  "route-29": {
    "theme": "Болливуд",
    "contentType": "movie"
  },
  "route-30": {
    "theme": "Китайские “летающие” фильмы",
    "contentType": "movie"
  },
  "route-31": {
    "theme": "Сериалы 90х",
    "contentType": "series"
  },
  "route-32": {
    "theme": "Сериалы 00х",
    "contentType": "series"
  },
  "route-33": {
    "theme": "Сериалы 10х",
    "contentType": "series"
  },
  "route-34": {
    "theme": "Фильмы только этих режиссёров: Альфред Хичкок, Стивен Спилберг, Мартин Скорсезе, Квентин Тарантино, Джеймс Ганн, Жора Крыжовников",
    "contentType": "movie"
  },
  "route-35": {
    "theme": "Сериалы 20х",
    "contentType": "series"
  },
  "route-36": {
    "theme": "Фильмы только этих режиссёров: Кристофер Нолан, Федерико Феллини, Гильермо дель Торо, Ридли Скотт, Питер Джексон, Алексей Балабанов",
    "contentType": "movie"
  },
  "route-37": {
    "theme": "Турецкие сериалы",
    "contentType": "series"
  },
  "route-38": {
    "theme": "Мини-сериал",
    "contentType": "series"
  },
  "route-39": {
    "theme": "Мультфильмы студии Pixar",
    "contentType": "movie"
  },
  "route-40": {
    "theme": "Мультфильмы Disney",
    "contentType": "movie"
  },
  "route-41": {
    "theme": "Дорамы",
    "contentType": "series"
  },
  "route-42": {
    "theme": "Любые сериалы",
    "contentType": "series"
  },
  "route-43": {
    "theme": "Фильмы про зомби",
    "contentType": "movie"
  },
  "route-44": {
    "theme": "Фильмы про животных",
    "contentType": "movie"
  },
  "route-45": {
    "theme": "Фильм про ученого или открытие",
    "contentType": "movie"
  },
  "route-46": {
    "theme": "Фильмы студии А24",
    "contentType": "movie"
  },
  "route-47": {
    "theme": "Чёрно-белое кино и сериалы",
    "contentType": "mixed"
  },
  "route-48": {
    "theme": "Фильм Netflix",
    "contentType": "movie"
  },
  "route-49": {
    "theme": "Аниме Дзёсэй",
    "contentType": "series"
  },
  "route-50": {
    "theme": "Фильм по мотивам компьютерной игры",
    "contentType": "movie"
  },
  "route-51": {
    "theme": "Мультсериалы (не аниме) с рейтингом 7.1",
    "contentType": "series"
  },
  "route-52": {
    "theme": "Фильм на свое усмотрение",
    "contentType": "movie"
  },
  "route-53": {
    "theme": "Сериал на свое усмотрение",
    "contentType": "series"
  },
  "route-54": {
    "theme": "Мультсериал на свое усмотрение",
    "contentType": "series"
  },
  "route-55": {
    "theme": "Мультфильм на свое усмотрение",
    "contentType": "movie"
  },
  "route-56": {
    "theme": "Легенды и мифы",
    "contentType": "movie"
  },
  "route-57": {
    "theme": "Биографии",
    "contentType": "movie"
  },
  "route-58": {
    "theme": "Артхаус и авторское кино",
    "contentType": "movie"
  },
  "route-59": {
    "theme": "Фильмы о будущем",
    "contentType": "movie"
  },
  "route-60": {
    "theme": "Нолливуд (Нигерия)",
    "contentType": "movie"
  },
  "route-20": {
    "theme": "Фильм с Джимом Керри",
    "contentType": "movie"
  }
};
