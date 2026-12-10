import type { FilmRouletteRequest } from './filmRoulette.ts';

export function getSpecialThemeFlow(theme: string): FilmRouletteRequest['specialThemeFlow'] {
  switch (theme) {
    case 'На одну букву: фильмы, сериалы, мультфильмы и мультсериалы (не аниме), начинающиеся на букву, которую выберет игрок':
      return 'letter';
    case 'Первый просмотренный тайтл игрока на первом месте (если ты первый, то второго места)':
      return 'first-place';
    case 'Фильм на свое усмотрение':
    case 'Мультфильм на свое усмотрение':
      return 'own-movie';
    case 'Сериал на свое усмотрение':
    case 'Мультсериал на свое усмотрение':
      return 'own-series';
  }
}
