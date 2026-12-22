export type WheelMovie = {
  imdbId: string;
  title: string;
  originalTitle: string;
  year: number | null;
  imdbRating: number | null;
  kinopoiskRating: number | null;
  duration?: string | null;
  durationLabel?: string;
  adminEditedDuration?: boolean;
  posterUrl?: string;
  contentType?: 'movie' | 'series';
  wheelId?: string;
  isCustom?: boolean;
  customSlot?: number;
  sourceUrl?: string;
  wheelWeight?: number;
};

export function getRussianTitle(...titles: Array<string | null | undefined>) {
  const candidates = titles
    .map((title) => title?.trim() || '')
    .filter(Boolean);
  return candidates.find((title) => /[А-Яа-яЁё]/.test(title)) || candidates[0] || '';
}

export function getCatalogueDisplayNames(title: string, originalTitle?: string | null) {
  const cyrillic = /\p{Script=Cyrillic}/u;
  for (const match of title.matchAll(/\s+\(([^()]*)\)/g)) {
    const index = match.index ?? 0;
    const main = title.slice(0, index).trim();
    const [, parenthetical] = match;
    const noteStart = parenthetical.search(/,\s*(?=\p{Script=Cyrillic})/u);
    const alias = noteStart < 0 ? parenthetical : parenthetical.slice(0, noteStart);
    const note = noteStart < 0 ? '' : parenthetical.slice(noteStart + 1).trim();
    if (!main || !/\p{Script=Latin}/u.test(alias) || cyrillic.test(alias) ||
      (!cyrillic.test(main) && alias.toLowerCase() !== (originalTitle ?? main).toLowerCase())) continue;

    return {
      title: main + (note ? ` (${note})` : '') + title.slice(index + match[0].length),
      originalTitle: originalTitle && originalTitle !== title ? originalTitle : alias,
    };
  }
  return { title, originalTitle: originalTitle || title };
}

// Рейтинги временного каталога взяты из Cinemeta 10.12.2026.
export const wheelSeries: WheelMovie[] = [
  { imdbId: 'tt0903747', title: 'Во все тяжкие', originalTitle: 'Breaking Bad', year: 2008, imdbRating: 9.5, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0944947', title: 'Игра престолов', originalTitle: 'Game of Thrones', year: 2011, imdbRating: 9.2, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt1475582', title: 'Шерлок', originalTitle: 'Sherlock', year: 2010, imdbRating: 9, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0108778', title: 'Друзья', originalTitle: 'Friends', year: 1994, imdbRating: 8.8, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt2085059', title: 'Чёрное зеркало', originalTitle: 'Black Mirror', year: 2011, imdbRating: 8.7, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt1520211', title: 'Ходячие мертвецы', originalTitle: 'The Walking Dead', year: 2010, imdbRating: 8.1, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt2861424', title: 'Рик и Морти', originalTitle: 'Rick and Morty', year: 2013, imdbRating: 9, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt4574334', title: 'Очень странные дела', originalTitle: 'Stranger Things', year: 2016, imdbRating: 8.6, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt2442560', title: 'Острые козырьки', originalTitle: 'Peaky Blinders', year: 2013, imdbRating: 8.7, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0149460', title: 'Футурама', originalTitle: 'Futurama', year: 1999, imdbRating: 8.5, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0386676', title: 'Офис', originalTitle: 'The Office', year: 2005, imdbRating: 9, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0141842', title: 'Клан Сопрано', originalTitle: 'The Sopranos', year: 1999, imdbRating: 9.2, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0306414', title: 'Прослушка', originalTitle: 'The Wire', year: 2002, imdbRating: 9.3, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0411008', title: 'Остаться в живых', originalTitle: 'Lost', year: 2004, imdbRating: 8.3, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0804503', title: 'Безумцы', originalTitle: 'Mad Men', year: 2007, imdbRating: 8.7, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt3032476', title: 'Лучше звоните Солу', originalTitle: 'Better Call Saul', year: 2015, imdbRating: 9, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt1190634', title: 'Пацаны', originalTitle: 'The Boys', year: 2019, imdbRating: 8.5, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt5753856', title: 'Тьма', originalTitle: 'Dark', year: 2017, imdbRating: 8.7, kinopoiskRating: null, contentType: 'series' },
  { imdbId: 'tt0412142', title: 'Доктор Хаус', originalTitle: 'House', year: 2004, imdbRating: 8.7, kinopoiskRating: null, contentType: 'series' },
];

export function formatMovieDuration(runtime: unknown): string | null {
  if (Array.isArray(runtime)) {
    return formatMovieDuration(runtime[0]);
  }
  if (runtime && typeof runtime === 'object') {
    const value = runtime as Record<string, unknown>;
    if (value.seconds !== undefined) {
      const seconds = Number(value.seconds);
      return Number.isFinite(seconds) ? formatMovieDuration(seconds / 60) : null;
    }
    return formatMovieDuration(value.value ?? value.minutes);
  }
  if (typeof runtime === 'number' && Number.isFinite(runtime)) {
    const hours = Math.floor(runtime / 60);
    const minutes = runtime % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
  }
  if (typeof runtime !== 'string') return null;

  const value = runtime.trim();
  if (!value) return null;

  const isoMatch = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (isoMatch) {
    const totalMinutes = Math.round(
      Number(isoMatch[1] || 0) * 60 +
      Number(isoMatch[2] || 0) +
      Number(isoMatch[3] || 0) / 60,
    );
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
  }

  const clockMatch = value.match(/^(\d{1,2}):(\d{1,2})(?::(\d{2}))?$/);
  if (clockMatch) {
    return `${clockMatch[1].padStart(2, '0')}:${clockMatch[2].padStart(2, '0')}:${clockMatch[3] || '00'}`;
  }

  const unitMatch = value.match(
    /^(?:(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours|ч|час|часа|часов))?\s*(?:(\d+)\s*(?:min|mins|minute|minutes|m|мин|м|минуты|минут))?$/i,
  );
  if (unitMatch && (unitMatch[1] || unitMatch[2])) {
    const totalMinutes = Math.round(
      Number((unitMatch[1] || '0').replace(',', '.')) * 60 + Number(unitMatch[2] || 0),
    );
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
  }

  const numericMinutes = Number(value);
  if (!Number.isFinite(numericMinutes) || numericMinutes <= 0) return null;
  const totalMinutes = Math.round(numericMinutes);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
}

type CinemetaMeta = Record<string, unknown> & {
  runtime?: unknown;
  duration?: unknown;
  videos?: Array<Record<string, unknown>>;
};

function getMetaRuntime(meta: CinemetaMeta) {
  return meta.runtime ??
    meta.duration ??
    meta.videos?.find((video) => video.runtime || video.duration)?.runtime ??
    meta.videos?.find((video) => video.duration)?.duration;
}

export async function fetchWheelMovieMeta(
  imdbId: string,
  contentType: 'movie' | 'series',
  signal: AbortSignal,
) {
  const types: Array<'movie' | 'series'> = [
    contentType,
    contentType === 'movie' ? 'series' : 'movie',
  ];
  let firstMeta: CinemetaMeta | null = null;

  for (const type of types) {
    const response = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${imdbId}.json`, {
      signal,
    });
    if (!response.ok) continue;
    const data = await response.json() as { meta?: CinemetaMeta };
    if (!data.meta) continue;
    const meta = { ...data.meta, runtime: getMetaRuntime(data.meta) };
    firstMeta ||= meta;
    if (formatMovieDuration(meta.runtime)) {
      return { ...firstMeta, ...meta };
    }
  }

  return firstMeta;
}

// Временный пул с тем же снимком рейтингов Cinemeta.
export const wheelMovies: WheelMovie[] = [
  { imdbId: 'tt0111161', title: 'Побег из Шоушенка', originalTitle: 'The Shawshank Redemption', year: 1994, imdbRating: 9.3, kinopoiskRating: null },
  { imdbId: 'tt0068646', title: 'Крёстный отец', originalTitle: 'The Godfather', year: 1972, imdbRating: 9.2, kinopoiskRating: null },
  { imdbId: 'tt0468569', title: 'Тёмный рыцарь', originalTitle: 'The Dark Knight', year: 2008, imdbRating: 9.1, kinopoiskRating: null },
  { imdbId: 'tt0071562', title: 'Крёстный отец 2', originalTitle: 'The Godfather Part II', year: 1974, imdbRating: 9, kinopoiskRating: null },
  { imdbId: 'tt0050083', title: '12 разгневанных мужчин', originalTitle: '12 Angry Men', year: 1957, imdbRating: 9, kinopoiskRating: null },
  { imdbId: 'tt0108052', title: 'Список Шиндлера', originalTitle: "Schindler's List", year: 1993, imdbRating: 9, kinopoiskRating: null },
  { imdbId: 'tt0167260', title: 'Властелин колец: Возвращение короля', originalTitle: 'The Lord of the Rings: The Return of the King', year: 2003, imdbRating: 9, kinopoiskRating: null },
  { imdbId: 'tt0110912', title: 'Криминальное чтиво', originalTitle: 'Pulp Fiction', year: 1994, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt0060196', title: 'Хороший, плохой, злой', originalTitle: 'The Good, the Bad and the Ugly', year: 1966, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt0137523', title: 'Бойцовский клуб', originalTitle: 'Fight Club', year: 1999, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt0120737', title: 'Властелин колец: Братство кольца', originalTitle: 'The Lord of the Rings: The Fellowship of the Ring', year: 2001, imdbRating: 8.9, kinopoiskRating: null },
  { imdbId: 'tt0109830', title: 'Форрест Гамп', originalTitle: 'Forrest Gump', year: 1994, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt1375666', title: 'Начало', originalTitle: 'Inception', year: 2010, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt0167261', title: 'Властелин колец: Две крепости', originalTitle: 'The Lord of the Rings: The Two Towers', year: 2002, imdbRating: 8.8, kinopoiskRating: null },
  { imdbId: 'tt0080684', title: 'Звёздные войны: Империя наносит ответный удар', originalTitle: 'The Empire Strikes Back', year: 1980, imdbRating: 8.7, kinopoiskRating: null },
  { imdbId: 'tt0133093', title: 'Матрица', originalTitle: 'The Matrix', year: 1999, imdbRating: 8.7, kinopoiskRating: null },
  { imdbId: 'tt0099685', title: 'Славные парни', originalTitle: 'Goodfellas', year: 1990, imdbRating: 8.7, kinopoiskRating: null },
  { imdbId: 'tt0073486', title: 'Пролетая над гнездом кукушки', originalTitle: "One Flew Over the Cuckoo's Nest", year: 1975, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0114369', title: 'Семь', originalTitle: 'Se7en', year: 1995, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0317248', title: 'Город Бога', originalTitle: 'City of God', year: 2002, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0102926', title: 'Молчание ягнят', originalTitle: 'The Silence of the Lambs', year: 1991, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0120815', title: 'Спасти рядового Райана', originalTitle: 'Saving Private Ryan', year: 1998, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0120689', title: 'Зелёная миля', originalTitle: 'The Green Mile', year: 1999, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0816692', title: 'Интерстеллар', originalTitle: 'Interstellar', year: 2014, imdbRating: 8.7, kinopoiskRating: null },
  { imdbId: 'tt0110413', title: 'Леон', originalTitle: 'Léon: The Professional', year: 1994, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0110357', title: 'Король Лев', originalTitle: 'The Lion King', year: 1994, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0253474', title: 'Пианист', originalTitle: 'The Pianist', year: 2002, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0120586', title: 'Американская история X', originalTitle: 'American History X', year: 1998, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0103064', title: 'Терминатор 2: Судный день', originalTitle: 'Terminator 2: Judgment Day', year: 1991, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0088763', title: 'Назад в будущее', originalTitle: 'Back to the Future', year: 1985, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0209144', title: 'Помни', originalTitle: 'Memento', year: 2000, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0482571', title: 'Престиж', originalTitle: 'The Prestige', year: 2006, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0407887', title: 'Отступники', originalTitle: 'The Departed', year: 2006, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0364569', title: 'Олдбой', originalTitle: 'Oldboy', year: 2003, imdbRating: 8.3, kinopoiskRating: null },
  { imdbId: 'tt2582802', title: 'Одержимость', originalTitle: 'Whiplash', year: 2014, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0910970', title: 'ВАЛЛ·И', originalTitle: 'WALL·E', year: 2008, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0435761', title: 'История игрушек: Большой побег', originalTitle: 'Toy Story 3', year: 2010, imdbRating: 8.3, kinopoiskRating: null },
  { imdbId: 'tt2096673', title: 'Головоломка', originalTitle: 'Inside Out', year: 2015, imdbRating: 8.1, kinopoiskRating: null },
  { imdbId: 'tt4154796', title: 'Мстители: Финал', originalTitle: 'Avengers: Endgame', year: 2019, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt1345836', title: 'Тёмный рыцарь: Возрождение легенды', originalTitle: 'The Dark Knight Rises', year: 2012, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0361748', title: 'Бесславные ублюдки', originalTitle: 'Inglourious Basterds', year: 2009, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0381681', title: 'Перед закатом', originalTitle: 'Before Sunset', year: 2004, imdbRating: 8.1, kinopoiskRating: null },
  { imdbId: 'tt0112573', title: 'Храброе сердце', originalTitle: 'Braveheart', year: 1995, imdbRating: 8.3, kinopoiskRating: null },
  { imdbId: 'tt0076759', title: 'Звёздные войны: Новая надежда', originalTitle: 'Star Wars', year: 1977, imdbRating: 8.6, kinopoiskRating: null },
  { imdbId: 'tt0081505', title: 'Сияние', originalTitle: 'The Shining', year: 1980, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0119217', title: 'Умница Уилл Хантинг', originalTitle: 'Good Will Hunting', year: 1997, imdbRating: 8.4, kinopoiskRating: null },
  { imdbId: 'tt0172495', title: 'Гладиатор', originalTitle: 'Gladiator', year: 2000, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt1675434', title: '1+1', originalTitle: 'The Intouchables', year: 2011, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0114814', title: 'Подозрительные лица', originalTitle: 'The Usual Suspects', year: 1995, imdbRating: 8.5, kinopoiskRating: null },
  { imdbId: 'tt0118799', title: 'Жизнь прекрасна', originalTitle: 'Life Is Beautiful', year: 1997, imdbRating: 8.6, kinopoiskRating: null },
];

export function getMoviePosterUrl(movie: Pick<WheelMovie, 'imdbId' | 'posterUrl'>) {
  if (import.meta.env?.MODE === 'online' && /^tt\d{7,12}$/.test(movie.imdbId)) {
    return `/api/posters/${movie.imdbId}`;
  }
  if (movie.posterUrl) return movie.posterUrl;
  return movie.imdbId
    ? `https://images.metahub.space/poster/medium/${movie.imdbId}/img`
    : '';
}
