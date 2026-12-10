export function normalizeMovieDuration(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  return match?.[0];
}

export function isMovieLongerThan150Minutes(duration: string | undefined, assumedLong: boolean) {
  const match = duration && /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(duration);
  return match
    ? Number(match[1]) * 60 + Number(match[2]) > 150
    : assumedLong;
}
