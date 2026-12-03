export type Genre =
  | 'Комедия'
  | 'Ужасы'
  | 'Фантастика'
  | 'Драма'
  | 'Аниме'
  | 'Мультфильм'
  | 'Боевик'
  | 'Триллер'
  | 'Романтика'
  | 'Любой жанр';

export const genres: Genre[] = [
  'Комедия',
  'Ужасы',
  'Фантастика',
  'Драма',
  'Аниме',
  'Мультфильм',
  'Боевик',
  'Триллер',
  'Романтика',
  'Любой жанр',
];

export const maxPlayers = 6;

export type Movie = {
  id: number;
  title: string;
  genre: Genre;
};
export type BranchKind = 'long' | 'normal' | 'short';

export type MovementAnimationType =
  | 'spiral'
  | 'wave'
  | 'teleport'
  | 'arc'
  | 'vertical-arc';

export type WatchedMovie = {
  imdbId: string;
  title: string;
  year: number | null;
  imdbRating: number | null;
  kinopoiskRating: number | null;
  duration?: string | null;
  rating?: number | null;
  review?: string;
  skipped?: boolean;
  contentType?: 'movie' | 'series' | 'youtube';
  sourceUrl?: string;
  links?: string[];
  watchedAt: string;
};

export type BonusCategory = 'positive' | 'neutral' | 'negative' | 'trap';
export type BonusTiming = 'instant' | 'automatic' | 'anytime';
export type BonusWheelCounts = Partial<Record<BonusCategory, number>>;

export type PlayerBonus = {
  id: string;
  category: BonusCategory;
  number: number;
  title: string;
  description: string;
  timing: BonusTiming;
  receivedAt: string;
  effectId: string;
  ownerPlayerId?: number;
  targetPlayerId?: number;
  targetCell?: string;
  triggerValues?: [number, number];
  customTitle?: string;
  customImdbUrl?: string;
  armed?: boolean;
};

export type Player = {
  id: number;
  name: string;
  color: string;
  icon?: string;
  position: number;
  branchId?: number;
  branchKind?: BranchKind;
  routePosition?: string;
  penaltyRouteId?: number;
  completedPenaltyRoutes?: number[];
  watchedMovies?: WatchedMovie[];
  nextRollDiceCount?: number;
  nextRollModifier?: number;
  nextRollModifiers?: number[];
  nextRollModifierLabels?: string[];
  activeBonuses?: PlayerBonus[];
  appliedBonuses?: PlayerBonus[];
  bonusWheelCounts?: BonusWheelCounts;
};
export type Cell = {
  number: number;
  genre: Genre;
};
export type BoardCell = {
  id: number;
  name?: string;
  left: number;
  top: number;
  special?: string;
  theme?: string;
  contentType?: import('./cellRules').CellContentType;
  description?: string;
  auction?: string;
  transition?: number;
  transitionType?: 1 | 2 | 3 | 4;
  trap?: string[];
};
export type RouteCell = {
  id: string;
  left: number;
  top: number;
  route: 'long' | 'short' | 'penalty';
  exitRule?: string;
  auction?: string;
  theme?: string;
  contentType?: import('./cellRules').CellContentType;
  trap?: string;
  youtube?: boolean;
};
export const colors = [
  '#ff5d5d', '#ff9f43', '#feca57', '#1dd1a1',
  '#48dbfb', '#54a0ff', '#5f27cd', '#ff6bcb',
  '#8395a7', '#10ac84', '#ee5253', '#2e86de',
  '#f368e0', '#01a3a4', '#576574', '#c8d6e5',
  '#ff9f43', '#6ab04c', '#be2edd', '#30336b',
];
export const boardCells: BoardCell[] = [
  { id: 0, name: 'Старт', left: 6.0735, top: 33.8214 },
  { id: 1, left: 8.3676, top: 30.6071 },
  { id: 2, left: 10.6618, top: 27.3929 },
  { id: 3, left: 12.7794, top: 24.1071 },
  { id: 4, left: 14.9559, top: 20.9643 },
  { id: 5, left: 17.2206, top: 20.6786, theme: 'Фильмы по годам: 1985, 1995, 2005, 2015, 2025' },
  { id: 6, left: 17.6618, top: 25.9643 },
  { id: 7, left: 19.3971, top: 29.6071, transition: 1, transitionType: 1 },
  { id: 8, left: 21.1324, top: 32.0357, theme: 'Аниме 2011 года и новее' },
  { id: 9, left: 23.1618, top: 34.6071 },
  { id: 10, left: 25.1618, top: 37.4643 },
  { id: 11, left: 27.2794117647, top: 40.1785714286 },
  { id: 12, left: 30.0441176471, top: 38.8928571429, special: 'Штрафной путь', theme: 'Мультфильмы и мультсериалы' },
  { id: 13, left: 30.1617647059, top: 27.6785714286, theme: 'Ужасы' },
  { id: 14, left: 30.1617647059, top: 14.8214285714 },
  { id: 15, left: 34.8088235294, top: 13.6785714286, theme: 'Видео на YouTube длительностью 1–2 часа' },
  { id: 16, left: 35.5441176471, top: 25.1071428571 },
  { id: 17, left: 35.5441176471, top: 32.75 },
  { id: 18, left: 35.5441176471, top: 40.3928571429 },
  { id: 19, left: 30.7205882353, top: 44.8928571429, transition: 11, trap: ['Липкая жижа', 'Рекомендации от Дины'] },
  { id: 20, left: 25.6323529412, top: 50.5357142857, special: 'Развилка: выбор маршрута' },
  { id: 21, left: 22.6617647059, top: 57.4642857143 },
  { id: 22, left: 19.5147058824, top: 78.9642857143 },
  { id: 23, left: 19.75, top: 71.6785714286, theme: 'Названия с цветом радуги' },
  { id: 24, left: 18.9558823529, top: 61.9642857143 },
  { id: 25, left: 15.5735294118, top: 62.1785714286 },
  { id: 26, left: 13.0147058824, top: 68.1071428571 },
  { id: 27, left: 12.6617647059, top: 83.75, theme: 'Фэнтези' },
  { id: 28, left: 17.0735294118, top: 84.9642857143, transition: 22 },
  { id: 29, left: 22.5147058824, top: 77.6785714286 },
  { id: 30, left: 26.7205882353, top: 75.5357142857 },
  { id: 31, left: 29.1323529412, top: 79.0357142857 },
  { id: 32, left: 31.6911764706, top: 82.1071428571 },
  { id: 33, left: 34.3970588235, top: 79.1071428571 },
  { id: 34, left: 35.25, top: 71.3928571429, theme: 'В названии есть цифра или число' },
  { id: 35, left: 32.9558823529, top: 68.1785714286 },
  { id: 36, left: 34.2205882353, top: 62.3214285714, transition: 31, transitionType: 2, trap: ['Стариковская кинолента'] },
  { id: 37, left: 36.7205882353, top: 58.3214285714, special: 'Штрафной путь', theme: 'Аниме' },
  { id: 38, left: 39.9264705882, top: 53.6785714286, theme: 'Ток-шоу, реалити и телешоу' },
  { id: 39, left: 43.2794117647, top: 58.3214285714 },
  { id: 40, left: 45.8970588235, top: 55.5357142857, theme: 'Аниме до 2010 года' },
  { id: 41, left: 50.5147058824, top: 62.25 },
  { id: 42, left: 55.4264705882, top: 72.4642857143 },
  { id: 43, left: 55.0735294118, top: 64.3928571429 },
  { id: 44, left: 50.6029411765, top: 58.5357142857, transition: 40, trap: ['Рекомендации от Дины'] },
  { id: 45, left: 48.4558823529, top: 52.3214285714, special: 'Развилка' },
  { id: 46, left: 50.7205882353, top: 45.4642857143, theme: 'Однословные названия' },
  { id: 47, left: 52.3676470588, top: 40.3928571429 },
  { id: 48, left: 54.8382352941, top: 36.3928571429 },
  { id: 49, left: 56.2794117647, top: 29.5357142857 },
  { id: 50, left: 57.6323529412, top: 20.6071428571, theme: 'Полнометражные мультфильмы, не аниме' },
  { id: 51, left: 59.9852941176, top: 23.4642857143 },
  { id: 52, left: 61.6323529412, top: 28.3928571429 },
  { id: 53, left: 64.0147058824, top: 26.8214285714, transition: 48, transitionType: 3 },
  { id: 54, left: 66.2205882353, top: 23.25 },
  { id: 55, left: 68.9264705882, top: 21.6785714286 },
  { id: 56, left: 72.2205882353, top: 21.3928571429, auction: 'Свиной аук' },
  { id: 57, left: 74.8088235294, top: 24.5357142857, theme: 'Комедия', auction: 'Свиной аук' },
  { id: 58, left: 77.1323529412, top: 29.25 },
  { id: 59, left: 75.6911764706, top: 35.6071428571 },
  { id: 60, left: 72.9558823529, top: 39.5357142857, transition: 56, transitionType: 2, trap: ['Стариковская кинолента', 'Липкая жижа'] },
  { id: 61, left: 70.6617647059, top: 43.0357142857, special: 'Штрафной путь', theme: 'Видео на YouTube длительностью 1–2 часа' },
  { id: 62, left: 69.3676470588, top: 49.25, theme: 'Аниме 2011 года и новее' },
  { id: 63, left: 67.6323529412, top: 55.3214285714 },
  { id: 64, left: 65.3382352941, top: 58.8214285714, theme: 'Интерактивное кино' },
  { id: 65, left: 62.5441176471, top: 63.1071428571 },
  { id: 66, left: 59.9852941176, top: 66.9642857143 },
  { id: 67, left: 58.4852941176, top: 75.25, special: 'Первый лот выигрывает в рулетке на выбывание' },
  { id: 68, left: 52.9558823529, top: 84.1785714286 },
  { id: 69, left: 54.6029411765, top: 89.8214285714 },
  { id: 70, left: 57.5735294118, top: 93.6071428571, special: 'Развилка' },
  { id: 71, left: 56.8382352941, top: 85.6785714286 },
  { id: 72, left: 58.9852941176, top: 82.1071428571, theme: 'Аниме менее 14 серий' },
  { id: 73, left: 61.6323529412, top: 78.5357142857 },
  { id: 74, left: 64.2794117647, top: 74.75, transition: 71 },
  { id: 75, left: 66.8088235294, top: 71.3214285714 },
  { id: 76, left: 69.4558823529, top: 67.8214285714, theme: 'Фильмы и сериалы азиатских стран' },
  { id: 77, left: 71.5441176471, top: 64.6785714286 },
  { id: 78, left: 73.7205882353, top: 61.5357142857 },
  { id: 79, left: 75.9852941176, top: 58.3214285714 },
  { id: 80, left: 81.5441176471, top: 54.9642857143 },
  { id: 81, left: 79.1911764706, top: 49.0357142857, auction: 'Свиной аук, аук с удачей' },
  { id: 82, left: 78.0735294118, top: 42.3928571429, auction: 'Свиной аук, аук с удачей' },
  { id: 83, left: 80.3970588235, top: 36.75, theme: 'Сериалы с 5+ сезонами', trap: ['Стариковская кинолента'] },
  { id: 84, left: 83.1911764706, top: 31.8214285714 },
  { id: 85, left: 83.1911764706, top: 26.8214285714 },
  { id: 86, left: 83.5735294118, top: 20.9642857143 },
  { id: 87, left: 84.3970588235, top: 14.8214285714 },
  { id: 88, left: 85.0147058824, top: 9.6785714286, theme: 'В названии есть имя' },
  { id: 89, left: 85.9558823529, top: 5.3214285714, special: 'Штрафной путь', theme: 'Фильмы длительностью от 2 до 3 часов' },
  { id: 90, left: 92.4558823529, top: 15.75, theme: 'Аниме более 100 серий' },
  { id: 91, left: 92.3970588235, top: 23.75, trap: ['Стариковская кинолента', 'Рекомендации от Дины'] },
  { id: 92, left: 92.3970588235, top: 29.75 },
  { id: 93, left: 92.3970588235, top: 36.1071428571, transition: 86 },
  { id: 94, left: 92.4264705882, top: 42.4642857143 },
  { id: 95, left: 92.4264705882, top: 48.8214285714 },
  { id: 96, left: 92.4264705882, top: 55.1785714286 },
  { id: 97, left: 92.4264705882, top: 61.5357142857, trap: ['Липкая жижа'] },
  { id: 98, left: 92.4264705882, top: 67.8928571429, theme: 'Фильмы и сериалы европейских стран', trap: ['Липкая жижа'] },
  { id: 99, left: 94.6911764706, top: 69.3214285714, transition: 92, transitionType: 4 },
  { id: 100, left: 89.9852941176, top: 78.1785714286 },
  { id: 101, name: 'Чемпион', left: 82.9852941176, top: 79.1785714286 },
];
export const routeCells: RouteCell[] = [
  { id: 'route-1', left: 19.3676470588, top: 50.25, route: 'long' },
  { id: 'route-2', left: 20.9558823529, top: 45.75, route: 'long' },
  { id: 'route-3', left: 18.5441176471, top: 42.1785714286, route: 'long' },
  { id: 'route-4', left: 16.0147058824, top: 38.4642857143, route: 'long' },
  { id: 'route-5', left: 13.5147058824, top: 35.1071428571, route: 'long', theme: 'Фильмы на заданную букву' },
  { id: 'route-6', left: 10.9852941176, top: 37.6785714286, route: 'long' },
  { id: 'route-7', left: 8.7205882353, top: 40.75, route: 'long' },
  { id: 'route-8', left: 6.5147058824, top: 43.6071428571, route: 'long' },
  { id: 'route-9', left: 6.5441176471, top: 49.1785714286, route: 'long' },
  { id: 'route-10', left: 8.8088235294, top: 53.0357142857, route: 'long', theme: 'Спорт, гонки и автоспорт' },
  { id: 'route-11', left: 12.6029411765, top: 52.3928571429, route: 'long' },
  { id: 'route-12', left: 15.2794117647, top: 55.3214285714, route: 'long' },
  { id: 'route-13', left: 18.9558823529, top: 56.3214285714, route: 'long', theme: 'Ремейки фильмов, сериалов, аниме и мультфильмов' },
  { id: 'route-14', left: 21.6911764706, top: 58.25, route: 'long' },
  { id: 'route-15', left: 23.6617647059, top: 70.6785714286, route: 'long' },
  { id: 'route-16', left: 25.9852941176, top: 59.6785714286, route: 'short', exitRule: 'Для выхода нужен результат кубика 5' },
  { id: 'route-17', left: 29.4558823529, top: 58.8214285714, route: 'short', exitRule: 'Для выхода нужен результат кубика 4' },
  { id: 'route-18', left: 30.7794117647, top: 60.3214285714, route: 'short', exitRule: 'Для выхода нужен результат кубика 3' },
  { id: 'route-19', left: 29.8382352941, top: 62.6071428571, route: 'short', exitRule: 'Для выхода нужен результат кубика 2' },
  { id: 'route-20', left: 27.3676470588, top: 62.8214285714, route: 'short', exitRule: 'Любой результат кубика выводит с маршрута' },
  { id: 'route-21', left: 48.7205882353, top: 42.8214285714, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-22', left: 50.1029411765, top: 37.9642857143, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-23', left: 52.1323529412, top: 34.9642857143, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-24', left: 53.9558823529, top: 30.8928571429, route: 'long', auction: 'Аук с удачей', theme: 'Советские и российские сериалы' },
  { id: 'route-25', left: 55.2205882353, top: 25.25, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-26', left: 55.6911764706, top: 20.5357142857, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-27', left: 55.8088235294, top: 15.1785714286, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-28', left: 55.0735294118, top: 11.1785714286, route: 'long', auction: 'Аук с удачей', theme: 'Ютуб-ролики длительностью от 1 до 2 часов' },
  { id: 'route-29', left: 53.7205882353, top: 15.75, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-30', left: 53.2205882353, top: 21.4642857143, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-31', left: 53.8088235294, top: 26.3928571429, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-32', left: 58.8676470588, top: 28.6785714286, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-33', left: 61.25, top: 25.0357142857, route: 'long', auction: 'Аук с удачей', theme: 'Фильмы режиссёров: Альфред Хичкок, Стивен Спилберг, Мартин Скорсезе, Квентин Тарантино, Джеймс Ганн, Жора Крыжовников' },
  { id: 'route-34', left: 62.7794117647, top: 22.5357142857, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-35', left: 64.5441176471, top: 20.1785714286, route: 'long', auction: 'Аук с удачей' },
  { id: 'route-36', left: 52.7205882353, top: 47.6071428571, route: 'short', auction: 'Аук с удачей', exitRule: 'Для выхода нужен результат кубика 5' },
  { id: 'route-37', left: 57.0147058824, top: 38.8214285714, route: 'short', auction: 'Аук с удачей', exitRule: 'Для выхода нужен результат кубика 4' },
  { id: 'route-38', left: 59.25, top: 31.8214285714, route: 'short', auction: 'Аук с удачей', exitRule: 'Для выхода нужен результат кубика 3' },
  { id: 'route-39', left: 64.1911764706, top: 31.25, route: 'short', auction: 'Аук с удачей', exitRule: 'Для выхода нужен результат кубика 2' },
  { id: 'route-40', left: 67.8382352941, top: 26.6071428571, route: 'short', auction: 'Аук с удачей', exitRule: 'Любой результат кубика выводит с маршрута' },
  { id: 'route-41', left: 65.3088235294, top: 94.5357142857, route: 'long', auction: 'Свиной аук', trap: 'Липкая жижа' },
  { id: 'route-42', left: 66.7794117647, top: 92.0357142857, route: 'long', auction: 'Свиной аук', trap: 'Липкая жижа' },
  { id: 'route-43', left: 68.25, top: 89.9642857143, route: 'long', auction: 'Свиной аук', theme: 'Любые сериалы' },
  { id: 'route-44', left: 69.7205882353, top: 87.8214285714, route: 'long', auction: 'Свиной аук' },
  { id: 'route-45', left: 70.8676470588, top: 84.3928571429, route: 'long', auction: 'Свиной аук' },
  { id: 'route-46', left: 72.0441176471, top: 82.6071428571, route: 'long', auction: 'Свиной аук' },
  { id: 'route-47', left: 73.2205882353, top: 80.75, route: 'long', auction: 'Свиной аук' },
  { id: 'route-48', left: 74.3970588235, top: 78.9642857143, route: 'long', auction: 'Свиной аук', theme: 'Чёрно-белое кино и сериалы' },
  { id: 'route-49', left: 75.8382352941, top: 76.75, route: 'long', auction: 'Свиной аук' },
  { id: 'route-50', left: 77.1617647059, top: 74.6071428571, route: 'long', auction: 'Свиной аук' },
  { id: 'route-51', left: 78.3382352941, top: 72.6071428571, route: 'long', auction: 'Свиной аук' },
  { id: 'route-52', left: 79.5735294118, top: 70.4642857143, route: 'long', auction: 'Свиной аук', theme: 'Мультсериалы (не аниме)' },
  { id: 'route-53', left: 81.5441176471, top: 69.6071428571, route: 'long', auction: 'Свиной аук' },
  { id: 'route-54', left: 83.0147058824, top: 67.4642857143, route: 'long', auction: 'Свиной аук' },
  { id: 'route-55', left: 84.1911764706, top: 64.6071428571, route: 'long', auction: 'Свиной аук' },
  { id: 'route-56', left: 62.3970588235, top: 91.0357142857, route: 'short', auction: 'Свиной аук', exitRule: 'Для выхода нужен результат кубика 5' },
  { id: 'route-57', left: 67.8676470588, top: 83.4642857143, route: 'short', auction: 'Свиной аук', exitRule: 'Для выхода нужен результат кубика 4' },
  { id: 'route-58', left: 71.6617647059, top: 77.3928571429, route: 'short', auction: 'Свиной аук', exitRule: 'Для выхода нужен результат кубика 3' },
  { id: 'route-59', left: 76.7205882353, top: 69.6071428571, route: 'short', auction: 'Свиной аук', exitRule: 'Для выхода нужен результат кубика 2' },
  { id: 'route-60', left: 80.7794117647, top: 63.3928571429, route: 'short', auction: 'Свиной аук', exitRule: 'Любой результат кубика выводит с маршрута' },
  { id: 'penalty-1', left: 28.5735294118, top: 33.25, route: 'penalty', theme: 'Мультфильмы и мультсериалы (не аниме)' },
  { id: 'penalty-2', left: 28.5735294118, top: 26.6071428571, route: 'penalty', theme: 'Мультфильмы и мультсериалы (не аниме)' },
  { id: 'penalty-3', left: 28.5735294118, top: 19.3214285714, route: 'penalty', theme: 'Мультфильмы и мультсериалы (не аниме)' },
  { id: 'penalty-4', left: 39.1911764706, top: 62.0357142857, route: 'penalty', auction: 'Аук с удачей', theme: 'Аниме: полнометражные и многосерийные' },
  { id: 'penalty-5', left: 42.6617647059, top: 65.5357142857, route: 'penalty', auction: 'Аук с удачей', theme: 'Аниме: полнометражные и многосерийные' },
  { id: 'penalty-6', left: 45.2794117647, top: 65.5357142857, route: 'penalty', auction: 'Аук с удачей', theme: 'Аниме: полнометражные и многосерийные' },
  { id: 'penalty-7', left: 67.75, top: 44.8214285714, route: 'penalty', auction: 'Свиной аук', theme: 'Ютуб-ролики длительностью от 1 до 2 часов', youtube: true },
  { id: 'penalty-8', left: 65.9852941176, top: 47.4642857143, route: 'penalty', auction: 'Свиной аук', theme: 'Ютуб-ролики длительностью от 1 до 2 часов', youtube: true },
  { id: 'penalty-9', left: 64.0147058824, top: 50.0357142857, route: 'penalty', auction: 'Свиной аук', theme: 'Ютуб-ролики длительностью от 1 до 2 часов', youtube: true },
  { id: 'penalty-10', left: 62.7794117647, top: 53.8928571429, route: 'penalty', auction: 'Свиной аук', theme: 'Ютуб-ролики длительностью от 1 до 2 часов', youtube: true },
  { id: 'penalty-11', left: 87.1029411765, top: 12.1071428571, route: 'penalty', auction: 'Свиной аук, Аук с удачей', theme: 'Фильмы длительностью от 2 до 3 часов' },
  { id: 'penalty-12', left: 87.6911764706, top: 18.8214285714, route: 'penalty', auction: 'Свиной аук, Аук с удачей', theme: 'Фильмы длительностью от 2 до 3 часов' },
  { id: 'penalty-13', left: 89.25, top: 21.1071428571, route: 'penalty', auction: 'Свиной аук, Аук с удачей', theme: 'Фильмы длительностью от 2 до 3 часов' },
  { id: 'penalty-14', left: 90.75, top: 23.1071428571, route: 'penalty', auction: 'Свиной аук, Аук с удачей', theme: 'Фильмы длительностью от 2 до 3 часов' },
];
export const branchConfigs = [
  {
    entry: 20,
    checkpoint: 30,
    long: Array.from({ length: 15 }, (_, i) => `route-${i + 1}`),
    short: Array.from({ length: 5 }, (_, i) => `route-${i + 16}`),
    normal: Array.from({ length: 9 }, (_, i) => i + 21),
  },
  {
    entry: 45,
    checkpoint: 55,
    long: Array.from({ length: 15 }, (_, i) => `route-${i + 21}`),
    short: Array.from({ length: 5 }, (_, i) => `route-${i + 36}`),
    normal: Array.from({ length: 9 }, (_, i) => i + 46),
  },
  {
    entry: 70,
    checkpoint: 80,
    long: Array.from({ length: 15 }, (_, i) => `route-${i + 41}`),
    short: Array.from({ length: 5 }, (_, i) => `route-${i + 56}`),
    normal: Array.from({ length: 9 }, (_, i) => i + 71),
  },
];
export const penaltyConfigs = [
  { id: 1, entry: 12, exit: 14, route: ['penalty-1', 'penalty-2', 'penalty-3'] },
  { id: 2, entry: 37, exit: 39, route: ['penalty-4', 'penalty-5', 'penalty-6'] },
  { id: 3, entry: 61, exit: 63, route: ['penalty-7', 'penalty-8', 'penalty-9', 'penalty-10'] },
  { id: 4, entry: 89, exit: 91, route: ['penalty-11', 'penalty-12', 'penalty-13', 'penalty-14'] },
];

export function getRouteCellLabel(routeId: string) {
  const penaltyIndex = penaltyConfigs.findIndex((config) =>
    config.route.includes(routeId),
  );
  if (penaltyIndex >= 0) {
    const routeIndex = penaltyConfigs[penaltyIndex].route.indexOf(routeId);
    const previousPenaltyCells = penaltyConfigs
      .slice(0, penaltyIndex)
      .reduce((count, config) => count + config.route.length, 0);
    return `Штрафной-${previousPenaltyCells + routeIndex + 1}`;
  }

  const branchIndex = branchConfigs.findIndex((branch) =>
    branch.long.includes(routeId),
  );
  if (branchIndex >= 0) {
    const routeIndex = branchConfigs[branchIndex].long.indexOf(routeId);
    return `Лёгкий-${branchIndex * 15 + routeIndex + 1}`;
  }

  const shortBranchIndex = branchConfigs.findIndex((branch) =>
    branch.short.includes(routeId),
  );
  if (shortBranchIndex >= 0) {
    const routeIndex = branchConfigs[shortBranchIndex].short.indexOf(routeId);
    return `Сложный-${shortBranchIndex * 5 + routeIndex + 1}`;
  }

  return routeId;
}

export const seedMovies: Movie[] = [
  { id: 1, title: 'Начало', genre: 'Фантастика' },
  { id: 2, title: 'Паразиты', genre: 'Триллер' },
  { id: 3, title: 'Унесённые призраками', genre: 'Аниме' },
  { id: 4, title: 'Шрек', genre: 'Мультфильм' },
  { id: 5, title: '1+1', genre: 'Комедия' },
  { id: 6, title: 'Интерстеллар', genre: 'Фантастика' },
  { id: 7, title: 'Остров проклятых', genre: 'Триллер' },
  { id: 8, title: 'Твоё имя', genre: 'Аниме' },
  { id: 9, title: 'Джентльмены', genre: 'Боевик' },
  { id: 10, title: 'Зелёная миля', genre: 'Драма' },
];
export const initialPlayers: Player[] = Array.from({ length: maxPlayers }, (_, i) => ({
  id: i + 1,
  name: `Игрок ${i + 1}`,
  color: colors[i % colors.length],
  position: 0,
}));
export const initialCells: Cell[] = Array.from({ length: 100 }, (_, i) => ({
  number: i + 1,
  genre: ['Комедия', 'Ужасы', 'Фантастика', 'Драма', 'Аниме'][i % 5] as Genre,
}));
