import type { BonusCategory, BonusTiming, Player, PlayerBonus } from './model';

export function getTriggeredDisorientation(player: Player, values: number[]) {
  return player.activeBonuses?.find((bonus) => bonus.effectId === 'disorientation'
    && bonus.triggerValues?.some((value) => values.includes(value)));
}

export function canStealBonus(player: Player, bonus: PlayerBonus) {
  return bonus.ownerPlayerId === undefined &&
    bonus.targetPlayerId === undefined &&
    !player.activeBonuses?.some((item) => item.title === bonus.title);
}

export type GameBonus = {
  id: string;
  category: BonusCategory;
  number: number;
  title: string;
  description: string;
  timing: BonusTiming;
};

export const finalCellBacktrack: GameBonus = {
  id: 'final-cell-backtrack',
  category: 'neutral',
  number: 0,
  title: 'Ход назад броском кубика',
  description: 'Брось один кубик и сделай ход назад. На клетке остановки просмотр не назначается.',
  timing: 'instant',
};

export const finalCellBacktrackChance = 30;
export const togetherTrapId = 'made-for-each-other';

export type BonusRouletteRequest = {
  playerId: number;
  sectors?: GameBonus[];
  negativeOnly?: boolean;
};

function themeTrapRestriction(first: string, second: string) {
  return `Нельзя применить на клетку-переход, на занятую клетку или на клетку, где уже стоит эта ловушка, «${first}» или «${second}». Скрытые клетки можно выбрать только в зоне установки перед лидером.`;
}

const bonusDefinitions: Array<Pick<GameBonus, 'id' | 'category' | 'title' | 'description' | 'timing'>> = [
  { id: 'quick-step', category: 'positive', title: 'Быстрый шаг', description: 'Прибавляет 1 к финальному результату следующего броска. Не выпадает на клетках 81+.', timing: 'instant' },
  { id: 'two-for-one', category: 'positive', title: 'Два по цене одного', description: 'На следующем просмотре многосерийного тайтла можно посмотреть на одну серию меньше.', timing: 'anytime' },
  { id: 'cinephile', category: 'positive', title: 'Киноман', description: 'Даёт ещё один бросок кубика и просмотр тайтла в текущем дневном цикле.', timing: 'instant' },
  { id: 'mighty-die', category: 'positive', title: 'Могучий куб', description: 'Следующий бросок использует D8. При броске двух кубиков только первый будет D8.', timing: 'instant' },
  { id: 'repeller', category: 'positive', title: 'Отталкиватель', description: 'Первый игрок, остановившийся на вашей клетке, отлетает на две клетки назад; остановившийся на клетке позади вас — на одну.', timing: 'automatic' },
  { id: 'sputnik-vv', category: 'positive', title: 'SputnikVV', description: 'Уменьшает глобальное значение KinoVid-26 на 1, но не ниже 0.', timing: 'instant' },
  { id: 'sprint', category: 'positive', title: 'Спринт', description: 'Прибавляет 2 к финальному результату следующего броска. Не выпадает на клетках 81+.', timing: 'instant' },
  { id: 'insurance', category: 'positive', title: 'Страховка', description: 'Защищает от следующей попытки сбросить или украсть положительный эффект.', timing: 'automatic' },
  { id: 'stepwalkers', category: 'positive', title: 'Шагоходы', description: 'Один раз отменяет вход в штрафной круг.', timing: 'automatic' },
  { id: 'fast-pass', category: 'positive', title: 'Fast-pass', description: 'Снимает случайный активный негативный эффект или при его отсутствии защищает от следующего негативного эффекта. Ловушки на клетках не отменяет.', timing: 'automatic' },

  { id: 'word-eater', category: 'neutral', title: 'Буквоед', description: 'Перейди в Wordlie, пройди ежедневное испытание и укажи результат.', timing: 'instant' },
  { id: 'accounting-mixup', category: 'neutral', title: 'В бухгалтерии всё перепутали', description: 'На следующем броске меняет знак каждого бонуса и штрафа к результату.', timing: 'instant' },
  { id: 'rags-to-riches', category: 'neutral', title: 'Из грязи в князи', description: 'На следующем колесе тайтлов тайтл с худшим рейтингом по теме получает пятикратный шанс выпадения.', timing: 'automatic' },
  { id: 'kino-encyclopedia', category: 'neutral', title: 'Киноэнциклопедия', description: 'Перейди в Киногессер, пройди ежедневное испытание и укажи результат.', timing: 'instant' },
  { id: 'hold-on', category: 'neutral', title: 'Тааак, падажжи', description: 'На следующий день после выпадения бонуса (начиная с 00:00) участник не может ходить (бросать кубы) раньше 18:00. Время указано по GMT+5.', timing: 'automatic' },
  { id: 'adults-section', category: 'neutral', title: 'Раздел для взрослых', description: 'Перейди в Правило24, пройди испытание дня и укажи результат. Ссылка работает только с VPN.', timing: 'instant' },
  { id: 'voice-randomizer', category: 'neutral', title: 'Ублюдок, мать твою…', description: 'Посчитай доступные русские озвучки тайтла и выбери одну через рандомайзер. В отзыве напиши выпавшую озвучку.', timing: 'automatic' },
  { id: 'doesnt-add-up', category: 'neutral', title: 'Что-то не сходится', description: 'Перейди в «Сходится», пройди ежедневное испытание и укажи результат.', timing: 'instant' },
  { id: 'arbiter', category: 'neutral', title: 'Вершитель судеб', description: 'На следующем колесе тайтлов можно добавить один личный вариант, а на колесе с удачей — два.', timing: 'automatic' },
  { id: 'cant-refuse', category: 'neutral', title: 'Безотказный тип', description: 'Следующий выпавший тайтл нельзя пропустить.', timing: 'automatic' },

  { id: 'leaky-pocket', category: 'negative', title: 'Дырявый карман', description: 'Теряет случайный положительный эффект. Если положительных эффектов нет, ничего не происходит.', timing: 'instant' },
  { id: 'weak-cubes', category: 'negative', title: 'Немощные кубышки', description: 'Следующий бросок использует D4 для каждого кубика.', timing: 'instant' },
  { id: 'slow-stroll', category: 'negative', title: 'Неспешная прогулка', description: 'Отнимает 1 от финального результата следующего броска.', timing: 'instant' },
  { id: 'nakat', category: 'negative', title: 'Накат', description: 'На следующем просмотре многосерийного тайтла нужно посмотреть на одну серию больше.', timing: 'automatic' },
  { id: 'serial-maniac', category: 'negative', title: 'Серийный маньяк', description: 'Следующий сериал обязательно смотреть 240 минут; после просмотра бросается только один кубик.', timing: 'automatic' },
  { id: 'slow-mo', category: 'negative', title: 'Слоу-мо', description: 'Отнимает 2 от финального результата следующего броска.', timing: 'automatic' },
  { id: 'brake', category: 'negative', title: 'Тормоз', description: 'Следующий просмотренный полнометражный тайтл не даст дополнительный кубик, независимо от длительности.', timing: 'automatic' },
  { id: 'kinovid-26', category: 'negative', title: 'KinoVid-26', description: 'Следующий бросок получает модификатор −X. После движения нажми на D8: 1–5 увеличивает X на 1, 6–8 уменьшает X на 1, но не ниже 0.', timing: 'automatic' },
  { id: 'forgot-something', category: 'negative', title: 'Кое-что забыл', description: 'После закрытия колеса приколов перемещает игрока на три клетки назад без просмотра на новой клетке. На любом пути развилки движение заканчивается у её входа, даже если остались шаги.', timing: 'instant' },
  { id: 'maybe-wrong', category: 'negative', title: 'А вдруг он ошибся?', description: 'Заменяет следующее тематическое колесо тайтлом с наименьшей оценкой среди просмотренных всеми игроками.', timing: 'automatic' },

  { id: 'disorientation', category: 'trap', title: 'Дезориентация', description: 'Выбери игрока и два значения D6. При выпадении любого из них на следующем броске игрок остаётся на месте, но смотрит тайтл. Не действует на бросок назад после пропуска.', timing: 'automatic' },
  { id: 'pickpocket', category: 'trap', title: 'Карманник', description: 'Выбранный игрок теряет случайный положительный эффект. Страховка сгорает и отменяет кражу.', timing: 'instant' },
  { id: 'sticky-slime', category: 'trap', title: 'Липкая жижа', description: 'Выбери две соседние клетки. Первый остановившийся на каждой из них получает −1 к следующему броску; лужа на этой клетке исчезает.', timing: 'automatic' },
  { id: 'negativist', category: 'trap', title: 'Негативщик', description: 'Следующее колесо приколов выбранного игрока содержит только отрицательные эффекты. Нельзя назначить, если у игрока уже два таких эффекта.', timing: 'automatic' },
  { id: 'one-way-magnet', category: 'trap', title: 'Односторонний магнит', description: 'Игрок, остановившийся на одну или две клетки после магнита, притягивается к нему и смотрит тайтл по теме клетки магнита.', timing: 'automatic' },
  { id: 'author-recommendation', category: 'trap', title: 'Рекомендации от Автора', description: `Выбери клетку: её тема заменится на «Фильмы с оценкой ниже 5 по IMDb». ${themeTrapRestriction('Манипулятор', 'Стариковская кинолента')}`, timing: 'automatic' },
  { id: 'old-tape', category: 'trap', title: 'Стариковская кинолента', description: `Выбери клетку: её тема заменится на «Фильмы 1985-ого года и ранее». ${themeTrapRestriction('Рекомендации от Автора', 'Манипулятор')}`, timing: 'automatic' },
  { id: 'green-elephant', category: 'trap', title: 'Зелёного слоника заказывали?', description: 'Выбранный игрок вместо следующего тематического просмотра смотрит выбранный тобой тайтл.', timing: 'automatic' },
  { id: 'manipulator', category: 'trap', title: 'Манипулятор', description: `Выбери клетку и замени её тему на любую существующую. ${themeTrapRestriction('Рекомендации от Автора', 'Стариковская кинолента')}`, timing: 'automatic' },
  { id: 'thief-not-steal', category: 'trap', title: 'Жулик, не воруй', description: 'Можешь забрать у игрока бонус, который ещё не использован. Бонус с таким же названием забрать нельзя.', timing: 'automatic' },
  { id: togetherTrapId, category: 'trap', title: 'Мы просто созданы друг для друга', description: 'Притяни к себе игрока в пределах трёх шагов по общему маршруту и начни с ним совместный просмотр. Если он уже смотрит тайтл, он сначала закончит просмотр и прокрутит колесо приколов. Дополнительный просмотр доступен даже при исчерпанном дневном лимите.', timing: 'automatic' },
];

export const gameBonuses: GameBonus[] = bonusDefinitions.map((bonus, index) => {
  const categoryNumber = bonusDefinitions
    .slice(0, index + 1)
    .filter((item) => item.category === bonus.category).length;
  return { ...bonus, number: categoryNumber };
});

export const bonusCategoryColors: Record<BonusCategory, string[]> = {
  positive: ['#15784c', '#218c58', '#2a9c64', '#359a6a', '#19724e'],
  neutral: ['#336f99', '#3982aa', '#427e9e', '#4d91b0', '#326b87'],
  negative: ['#ad3546', '#c94352', '#d4555a', '#b83d4e', '#d14947'],
  trap: ['#63417f', '#754b91', '#8653a0', '#693c79', '#95558f'],
};
