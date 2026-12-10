import type { DatabaseSync } from 'node:sqlite';
import type { BoardPosition, MovementStep } from '../src/game/forwardMovement.ts';
import type { FogPath } from '../src/game/online.ts';
import { boardCellKey } from '../src/game/boardTrapTargets.ts';

export function createFogStore(db: DatabaseSync) {
  const insert = db.prepare('INSERT OR IGNORE INTO fog_paths (from_cell, to_cell, animation) VALUES (?, ?, ?)');
  const list = db.prepare('SELECT from_cell AS "from", to_cell AS "to", NULLIF(animation, \'\') AS animation FROM fog_paths');

  function reveal(position: BoardPosition) {
    const key = boardCellKey(position);
    insert.run(key, key, '');
  }

  function revealMovement(start: BoardPosition, steps: readonly MovementStep[]) {
    let from = boardCellKey(start);
    for (const step of steps) {
      const to = boardCellKey(step);
      if (from !== to) {
        const [first, second] = !step.animation && from > to ? [to, from] : [from, to];
        insert.run(first, second, step.animation ?? '');
      }
      from = to;
    }
  }

  return {
    paths: () => list.all() as FogPath[],
    reveal, revealMovement,
  };
}
