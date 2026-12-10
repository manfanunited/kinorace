type Outcome = { max: number; result: string; modifier: number };
type Challenge = {
  link: string;
  field: string;
  unit: string;
  min: number;
  max: number;
  outcomes: Outcome[];
  failedModifier?: number;
};

export const onlineChallengeIds = ['word-eater', 'kino-encyclopedia', 'doesnt-add-up', 'adults-section'] as const;

export function isOnlineChallenge(id: string) {
  return onlineChallengeIds.some((challengeId) => challengeId === id);
}

export const bonusChallenges: Record<string, Challenge | undefined> = {
  'word-eater': {
    link: 'https://wordle.belousov.one/',
    field: 'Количество попыток', unit: 'попыток', min: 1, max: 6, failedModifier: -3,
    outcomes: [
      { max: 2, result: '1–2 попытки', modifier: 2 },
      { max: 3, result: '3 попытки', modifier: 1 },
      { max: 4, result: '4 попытки', modifier: 0 },
      { max: 5, result: '5 попыток', modifier: -1 },
      { max: 6, result: '6 попыток', modifier: -2 },
    ],
  },
  'kino-encyclopedia': {
    link: 'https://kinoguesser.ru/daily',
    field: 'Количество очков', unit: 'очков', min: 0, max: 10_000,
    outcomes: [
      { max: 150, result: '0–150 очков', modifier: -2 },
      { max: 300, result: '151–300 очков', modifier: -1 },
      { max: 400, result: '301–400 очков', modifier: 0 },
      { max: 525, result: '401–525 очков', modifier: 1 },
      { max: 10_000, result: '526+ очков', modifier: 2 },
    ],
  },
  'adults-section': {
    link: 'https://www.rule34dle.org/ru/daily',
    field: 'Правильных ответов', unit: 'правильных ответов', min: 0, max: 10,
    outcomes: [
      { max: 1, result: '0–1 правильный ответ', modifier: -3 },
      { max: 3, result: '2–3 правильных ответа', modifier: -2 },
      { max: 4, result: '4 правильных ответа', modifier: -1 },
      { max: 5, result: '5 правильных ответов', modifier: 0 },
      { max: 7, result: '6–7 правильных ответов', modifier: 1 },
      { max: 9, result: '8–9 правильных ответов', modifier: 2 },
      { max: 10, result: '10 правильных ответов', modifier: 3 },
    ],
  },
  'doesnt-add-up': {
    link: 'https://shoditsa.ru/',
    field: 'Количество попыток', unit: 'попыток', min: 1, max: 10, failedModifier: -3,
    outcomes: [
      { max: 2, result: '1–2 попытки', modifier: 2 },
      { max: 4, result: '3–4 попытки', modifier: 1 },
      { max: 6, result: '5–6 попыток', modifier: 0 },
      { max: 8, result: '7–8 попыток', modifier: -1 },
      { max: 10, result: '9–10 попыток', modifier: -2 },
    ],
  },
};

export function getChallengeResult(id: string, value: number | null) {
  const challenge = bonusChallenges[id];
  if (!challenge) return undefined;
  if (value === null) {
    return challenge.failedModifier === undefined ? undefined
      : { label: 'не отгадал', modifier: challenge.failedModifier };
  }
  if (!Number.isInteger(value) || value < challenge.min || value > challenge.max) return undefined;
  const outcome = challenge.outcomes.find(({ max }) => value <= max);
  return outcome ? { label: `${value} ${challenge.unit}`, modifier: outcome.modifier } : undefined;
}
