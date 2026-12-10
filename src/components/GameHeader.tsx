import { Clapperboard } from 'lucide-react';
import type { ReactNode } from 'react';

type Props = {
  tab: string;
  openSection: (tab: string) => void;
  accountActions?: ReactNode;
  timer?: string;
};

export function GameHeader({ tab, openSection, accountActions, timer }: Props) {
  return (
    <header className={`topbar kinogonka-header${accountActions ? ' kinogonka-header--account' : ''}`}>
      <nav className="kinogonka-nav" aria-label="Главная навигация">
        <button
          className={`header-nav-button ${tab === 'effects' ? 'is-active' : ''}`}
          onClick={() => openSection('effects')}
        >
          Эффекты
        </button>
        <button
          className={`header-nav-button ${tab === 'rules' ? 'is-active' : ''}`}
          onClick={() => openSection('rules')}
        >
          Правила
        </button>
      </nav>
      <div className={`kinogonka-brand${timer ? ' kinogonka-brand--timer' : ''}`}>
        <button
          className="kinogonka-title"
          type="button"
          onClick={() => openSection('')}
          aria-label="На главную"
        >
          <Clapperboard size={30} strokeWidth={2.4} />
          <span>Киногонка</span>
        </button>
        {timer && (
          <span className="kinogonka-timer" role="timer" aria-label="Дни, часы, минуты, секунды">
            {timer}
          </span>
        )}
      </div>
      <nav className="kinogonka-nav kinogonka-nav--right" aria-label="Разделы игры">
        <button
          className={`header-nav-button ${tab === 'statistics' ? 'is-active' : ''}`}
          onClick={() => openSection('statistics')}
        >
          Статистика
        </button>
      </nav>
      {accountActions && <div className="kinogonka-nav kinogonka-account">{accountActions}</div>}
    </header>
  );
}
