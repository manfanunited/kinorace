import { gameBonuses } from '../game/bonuses';

const categoryLabels = {
  positive: 'Позитивный',
  neutral: 'Нейтральный',
  negative: 'Негативный',
  trap: 'Ловушка',
} as const;

const timingLabels = {
  instant: 'Мгновенно',
  automatic: 'Автоматически',
  anytime: 'В любой момент',
} as const;

const targetLabels: Record<string, string> = {
  'two-for-one': 'На следующий сериал',
  'sputnik-vv': 'На глобальное значение KinoVid-26',
  'word-eater': 'На следующий бросок',
  'accounting-mixup': 'На следующий бросок',
  'rags-to-riches': 'На следующее колесо тайтлов',
  'kino-encyclopedia': 'На следующий бросок',
  'adults-section': 'На следующий бросок',
  'voice-randomizer': 'На следующий тайтл',
  'doesnt-add-up': 'На следующий бросок',
  arbiter: 'На следующее колесо тайтлов',
  'cant-refuse': 'На следующий тайтл',
  'weak-cubes': 'На следующий бросок',
  'slow-stroll': 'На следующий бросок',
  nakat: 'На следующий сериал',
  'serial-maniac': 'На следующий сериал',
  'slow-mo': 'На следующий бросок',
  brake: 'На следующий просмотр',
  'kinovid-26': 'На следующий бросок',
  'forgot-something': 'После колеса приколов',
  'maybe-wrong': 'На следующее тематическое колесо',
  disorientation: 'На выбранного игрока',
  pickpocket: 'На выбранного игрока',
  'sticky-slime': 'На клетки поля',
  negativist: 'На выбранного игрока',
  'one-way-magnet': 'На клетку поля',
  'author-recommendation': 'На клетку поля',
  'old-tape': 'На клетку поля',
  'green-elephant': 'На выбранного игрока',
  manipulator: 'На клетку поля',
  'thief-not-steal': 'На выбранного игрока',
  'made-for-each-other': 'На выбранного игрока',
};

const effectArt: Record<string, string> = {
  'quick-step': '🏃', 'two-for-one': '🎞️', cinephile: '🍿', 'mighty-die': '🎲',
  repeller: '🛡️', 'sputnik-vv': '🛰️', sprint: '⚡', insurance: '🛡️',
  stepwalkers: '🥾', 'fast-pass': '🎟️', 'word-eater': '🔤',
  'accounting-mixup': '🔄', 'rags-to-riches': '👑', 'kino-encyclopedia': '🎬',
  'hold-on': '🕕', 'adults-section': '🧩', 'voice-randomizer': '🎧',
  'doesnt-add-up': '🧠', arbiter: '⚖️', 'cant-refuse': '🚫',
  'leaky-pocket': '💸', 'weak-cubes': '🎲', 'slow-stroll': '🐢', nakat: '📈',
  'serial-maniac': '📺', 'slow-mo': '🐌', brake: '🛑', 'kinovid-26': '📼',
  'forgot-something': '↩️', 'maybe-wrong': '❓', disorientation: '💫',
  pickpocket: '🥷', 'sticky-slime': '🟢', negativist: '👿',
  'one-way-magnet': '🧲', 'author-recommendation': '🎥', 'old-tape': '📼',
  'green-elephant': '🐘', manipulator: '🎛️', 'thief-not-steal': '🦹',
  'made-for-each-other': '🫂',
};

export function EffectCards() {
  return (
    <div className="effect-cards">
      {gameBonuses.map((bonus) => (
        <article className={`effect-card effect-card--${bonus.category}`} key={bonus.id}>
          <div className="effect-card__art" role="img" aria-label={`Изображение эффекта «${bonus.title}»`}>
            <span className="emoji-icon">{effectArt[bonus.id] || '✨'}</span>
          </div>
          <div className="effect-card__content">
            <h3>{bonus.title}</h3>
            <div className="effect-card__meta">
              <span className="effect-card__tag effect-card__tag--category">{categoryLabels[bonus.category]}</span>
              <span className="effect-card__tag effect-card__tag--target">{targetLabels[bonus.id] || 'На себя'}</span>
              <span className="effect-card__tag effect-card__tag--timing">{timingLabels[bonus.timing]}</span>
            </div>
            <p>{bonus.description.replace(/\*/g, '').trim()}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
