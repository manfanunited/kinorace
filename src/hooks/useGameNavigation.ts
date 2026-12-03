import { useEffect, useState } from 'react';
import type { Player } from '../game/model';

function readCurrentSection() {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '');

  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function playerSlug(name: string) {
  return name
    .trim()
    .toLocaleLowerCase('ru')
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '');
}

export function useGameNavigation() {
  const [tab, setTab] = useState(readCurrentSection);

  const openSection = (section: string) => {
    const nextPath = section ? `/${section}` : '/';
    window.history.pushState({}, '', nextPath);
    setTab(section);
  };

  const openPlayer = (player: Player) => {
    const slug = playerSlug(player.name);
    const nextPath = `/player/${encodeURIComponent(slug)}`;

    window.history.pushState({}, '', nextPath);
    setTab(`player/${slug}`);
  };

  useEffect(() => {
    const syncSection = () => setTab(readCurrentSection());

    window.addEventListener('popstate', syncSection);
    return () => window.removeEventListener('popstate', syncSection);
  }, []);

  return { tab, openSection, openPlayer };
}
