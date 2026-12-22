import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path: string) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
  if (!Number.isInteger(version) || version < 0 || version > 30) {
    db.close();
    throw new Error('Неподдерживаемая версия базы.');
  }
  if (version === 0) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE players (
        id INTEGER PRIMARY KEY,
        name TEXT,
        name_key TEXT UNIQUE,
        color TEXT,
        icon TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        invite_hash TEXT NOT NULL UNIQUE,
        invite_encrypted TEXT NOT NULL,
        UNIQUE (color, icon)
      ) STRICT;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('admin', 'player')),
        player_id INTEGER REFERENCES players(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL,
        CHECK ((role = 'player') = (player_id IS NOT NULL))
      ) STRICT;
      CREATE INDEX sessions_player ON sessions(player_id);
      PRAGMA user_version = 1;
      COMMIT;
    `);
  }
  if (version < 2) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN route_state TEXT NOT NULL DEFAULT '{}';
      CREATE TABLE rolls (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 6),
        completed_at TEXT,
        completed_day TEXT,
        cell_label TEXT,
        steps_moved INTEGER,
        PRIMARY KEY (player_id, id)
      ) STRICT;
      CREATE UNIQUE INDEX rolls_pending ON rolls(player_id) WHERE completed_at IS NULL;
      CREATE INDEX rolls_daily ON rolls(player_id, completed_day);
      PRAGMA user_version = 2;
      COMMIT;
    `);
  }
  if (version < 3) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN move_revision TEXT;
      CREATE TABLE viewing_tasks (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        state TEXT NOT NULL
      ) STRICT;
      CREATE TABLE player_events (
        id INTEGER PRIMARY KEY,
        player_id INTEGER REFERENCES players(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        watched_movie TEXT
      ) STRICT;
      PRAGMA user_version = 3;
      COMMIT;
    `);
  }
  if (version < 4) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE rolls ADD COLUMN reverse INTEGER NOT NULL DEFAULT 0 CHECK (reverse IN (0, 1));
      PRAGMA user_version = 4;
      COMMIT;
    `);
  }
  if (version < 5) {
    db.exec(`
      BEGIN IMMEDIATE;
      UPDATE players SET icon = NULL WHERE id IN (
        SELECT duplicate.id FROM players AS duplicate
        JOIN players AS original ON original.icon = duplicate.icon AND original.id < duplicate.id
      );
      CREATE UNIQUE INDEX players_unique_icon ON players(icon) WHERE icon IS NOT NULL;
      PRAGMA user_version = 5;
      COMMIT;
    `);
  }
  if (version < 6) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS player_id_counter (last_id INTEGER NOT NULL) STRICT;
      INSERT INTO player_id_counter
        SELECT COALESCE(MAX(id), 0) FROM players
        HAVING NOT EXISTS (SELECT 1 FROM player_id_counter);
      UPDATE player_id_counter
        SET last_id = MAX(last_id, (SELECT COALESCE(MAX(id), 0) FROM players));
      CREATE TRIGGER IF NOT EXISTS keep_player_id AFTER INSERT ON players BEGIN
        UPDATE player_id_counter SET last_id = NEW.id WHERE last_id < NEW.id;
      END;
      PRAGMA user_version = 6;
      COMMIT;
    `);
  }
  if (version < 7) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN shared_roll_bonus INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE rolls ADD COLUMN modifier INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE viewing_tasks ADD COLUMN arrival_order INTEGER NOT NULL DEFAULT 0;
      UPDATE viewing_tasks SET arrival_order = player_id;
      CREATE TABLE shared_watches (
        id TEXT PRIMARY KEY,
        host_id INTEGER NOT NULL,
        movie TEXT,
        closed INTEGER NOT NULL DEFAULT 0 CHECK (closed IN (0, 1))
      ) STRICT;
      CREATE TABLE shared_watch_members (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        group_id TEXT NOT NULL REFERENCES shared_watches(id) ON DELETE CASCADE,
        reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1))
      ) STRICT;
      CREATE INDEX shared_watch_group ON shared_watch_members(group_id);
      PRAGMA user_version = 7;
      COMMIT;
    `);
  }
  if (version < 8) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Some local databases reached version 7 before arrival_order was added.
      const columns = db.prepare('PRAGMA table_info(viewing_tasks)').all();
      if (!columns.some((column) => column.name === 'arrival_order')) {
        db.exec(`
          ALTER TABLE viewing_tasks ADD COLUMN arrival_order INTEGER NOT NULL DEFAULT 0;
          UPDATE viewing_tasks SET arrival_order = player_id;
        `);
      }
      db.exec('PRAGMA user_version = 8; COMMIT;');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  }
  if (version < 9) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN next_dice_count INTEGER NOT NULL DEFAULT 1 CHECK (next_dice_count IN (1, 2));
      ALTER TABLE rolls ADD COLUMN second_value INTEGER CHECK (second_value BETWEEN 1 AND 6);
      PRAGMA user_version = 9;
      COMMIT;
    `);
  }
  if (version < 10) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE bonus_wheels (
        id TEXT PRIMARY KEY,
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        sectors TEXT NOT NULL,
        winner_id TEXT,
        awarded_at TEXT,
        used_at TEXT
      ) STRICT;
      CREATE UNIQUE INDEX bonus_wheel_pending ON bonus_wheels(player_id) WHERE awarded_at IS NULL;
      CREATE INDEX bonus_wheel_player ON bonus_wheels(player_id);
      ALTER TABLE rolls ADD COLUMN modifier_details TEXT;
      PRAGMA user_version = 10;
      COMMIT;
    `);
  }
  if (version < 11) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE rolls_with_sides (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        sides INTEGER NOT NULL CHECK (sides IN (4, 6, 8)),
        value INTEGER NOT NULL CHECK (value BETWEEN 1 AND sides),
        second_sides INTEGER CHECK (second_sides IN (4, 6)),
        second_value INTEGER CHECK (
          (second_sides IS NULL AND second_value IS NULL)
          OR (second_sides IS NOT NULL AND second_value IS NOT NULL AND second_value BETWEEN 1 AND second_sides)
        ),
        completed_at TEXT,
        completed_day TEXT,
        cell_label TEXT,
        steps_moved INTEGER,
        reverse INTEGER NOT NULL DEFAULT 0 CHECK (reverse IN (0, 1)),
        modifier INTEGER NOT NULL DEFAULT 0,
        modifier_details TEXT,
        PRIMARY KEY (player_id, id)
      ) STRICT;
      INSERT INTO rolls_with_sides (
        rowid, player_id, id, sides, value, second_sides, second_value,
        completed_at, completed_day, cell_label, steps_moved, reverse, modifier, modifier_details
      )
      SELECT rowid, player_id, id, 6, value, CASE WHEN second_value IS NOT NULL THEN 6 END, second_value,
        completed_at, completed_day, cell_label, steps_moved, reverse, modifier, modifier_details
      FROM rolls;
      DROP TABLE rolls;
      ALTER TABLE rolls_with_sides RENAME TO rolls;
      CREATE UNIQUE INDEX rolls_pending ON rolls(player_id) WHERE completed_at IS NULL;
      CREATE INDEX rolls_daily ON rolls(player_id, completed_day);
      PRAGMA user_version = 11;
      COMMIT;
    `);
  }
  if (version < 12) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE rolls ADD COLUMN consumed_effects TEXT NOT NULL DEFAULT '[]';
      PRAGMA user_version = 12;
      COMMIT;
    `);
  }
  if (version < 13) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN next_roll_braked INTEGER NOT NULL DEFAULT 0 CHECK (next_roll_braked IN (0, 1));
      PRAGMA user_version = 13;
      COMMIT;
    `);
  }
  if (version < 14) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE players ADD COLUMN next_roll_dice_effect TEXT;
      UPDATE players SET next_roll_dice_effect = 'brake' WHERE next_roll_braked = 1;
      ALTER TABLE players DROP COLUMN next_roll_braked;
      PRAGMA user_version = 14;
      COMMIT;
    `);
  }
  if (version < 15) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE game_effect_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        kino_vid_x INTEGER NOT NULL CHECK (kino_vid_x >= 0)
      ) STRICT;
      INSERT INTO game_effect_state (id, kino_vid_x) VALUES (1, 2);
      ALTER TABLE rolls ADD COLUMN kino_vid INTEGER NOT NULL DEFAULT 0 CHECK (kino_vid IN (0, 1));
      CREATE TABLE effect_notices (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version = 15;
      COMMIT;
    `);
  }
  if (version < 16) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE effect_notices ADD COLUMN d8_value INTEGER CHECK (d8_value BETWEEN 1 AND 8);
      UPDATE effect_notices SET d8_value = CAST(substr(message, length('На D8 выпало ') + 1, 1) AS INTEGER)
        WHERE title = 'KinoVid-26' AND message GLOB 'На D8 выпало [1-8].*';
      PRAGMA user_version = 16;
      COMMIT;
    `);
  }
  if (version < 17) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE bonus_wheels ADD COLUMN is_transfer INTEGER NOT NULL DEFAULT 0 CHECK (is_transfer IN (0, 1));
      CREATE TABLE bonus_losses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        title TEXT NOT NULL
      ) STRICT;
      CREATE INDEX bonus_losses_player ON bonus_losses(player_id, id);
      PRAGMA user_version = 17;
      COMMIT;
    `);
  }
  if (version < 18) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE disorientation_traps (
        target_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        owner_id INTEGER REFERENCES players(id) ON DELETE SET NULL,
        owner_name TEXT NOT NULL,
        first_value INTEGER NOT NULL CHECK (first_value BETWEEN 1 AND 6),
        second_value INTEGER NOT NULL CHECK (second_value BETWEEN 1 AND 6 AND second_value <> first_value),
        placed_at TEXT NOT NULL
      ) STRICT;
      ALTER TABLE rolls ADD COLUMN halted INTEGER NOT NULL DEFAULT 0 CHECK (halted IN (0, 1));
      PRAGMA user_version = 18;
      COMMIT;
    `);
  }
  if (version < 19) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE effect_notices ADD COLUMN repulsion TEXT;
      ALTER TABLE bonus_losses ADD COLUMN activity INTEGER NOT NULL DEFAULT 0 CHECK (activity IN (0, 1));
      ALTER TABLE rolls ADD COLUMN disorientation_values TEXT;
      PRAGMA user_version = 19;
      COMMIT;
    `);
  }
  if (version < 20) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE board_traps (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        cell_key TEXT NOT NULL,
        effect_id TEXT NOT NULL,
        theme TEXT NOT NULL,
        content_type TEXT NOT NULL CHECK (content_type IN ('movie', 'series', 'mixed', 'youtube')),
        placed_at TEXT NOT NULL,
        UNIQUE (cell_key, effect_id)
      ) STRICT;
      PRAGMA user_version = 20;
      COMMIT;
    `);
  }
  if (version < 21) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE bonus_wheels ADD COLUMN challenge_modifier INTEGER CHECK (challenge_modifier BETWEEN -3 AND 3);
      PRAGMA user_version = 21;
      COMMIT;
    `);
  }
  if (version < 22) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE bonus_wheels ADD COLUMN armed INTEGER NOT NULL DEFAULT 0 CHECK (armed IN (0, 1));
      ALTER TABLE bonus_wheels ADD COLUMN hold_started INTEGER NOT NULL DEFAULT 0 CHECK (hold_started IN (0, 1));
      PRAGMA user_version = 22;
      COMMIT;
    `);
  }
  if (version < 23) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE board_traps RENAME TO old_board_traps;
      CREATE TABLE board_traps (
        id TEXT PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        cell_key TEXT NOT NULL,
        effect_id TEXT NOT NULL,
        theme TEXT,
        content_type TEXT CHECK (content_type IN ('movie', 'series', 'mixed', 'youtube')),
        placed_at TEXT NOT NULL,
        UNIQUE (cell_key, effect_id)
      ) STRICT;
      INSERT INTO board_traps SELECT * FROM old_board_traps ORDER BY rowid;
      DROP TABLE old_board_traps;
      CREATE TABLE slime_hits (
        id TEXT PRIMARY KEY,
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        owner_id INTEGER REFERENCES players(id) ON DELETE SET NULL,
        owner_name TEXT NOT NULL,
        cell_key TEXT NOT NULL,
        triggered_at TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version = 23;
      COMMIT;
    `);
  }
  if (version < 24) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE personal_traps (
        id TEXT PRIMARY KEY,
        target_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        owner_id INTEGER REFERENCES players(id) ON DELETE SET NULL,
        owner_name TEXT NOT NULL,
        effect_id TEXT NOT NULL CHECK (effect_id IN ('negativist', 'green-elephant')),
        title_data TEXT,
        placed_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX personal_traps_target ON personal_traps(target_id);
      PRAGMA user_version = 24;
      COMMIT;
    `);
  }
  if (version < 25) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE race (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        duration_seconds INTEGER NOT NULL DEFAULT 2678400,
        deadline INTEGER,
        ended_at INTEGER,
        winner_id INTEGER,
        reason TEXT CHECK (reason IN ('finish', 'time')),
        results TEXT
      ) STRICT;
      INSERT INTO race (id) VALUES (1);
      CREATE TABLE race_last_turns (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        roll_id TEXT
      ) STRICT;
      PRAGMA user_version = 25;
      COMMIT;
    `);
  }
  if (version < 26) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Some local databases were created while the race tables were still being developed.
      if (!db.prepare('PRAGMA table_info(race_last_turns)').all().some(({ name }) => name === 'roll_id')) {
        db.exec('ALTER TABLE race_last_turns ADD COLUMN roll_id TEXT');
      }
      if (!db.prepare('PRAGMA table_info(race)').all().some(({ name }) => name === 'ended_at')) {
        db.exec('ALTER TABLE race ADD COLUMN ended_at INTEGER');
        db.prepare(`
          UPDATE race
          SET ended_at = CASE WHEN reason = 'time' THEN deadline ELSE COALESCE(
            (SELECT CAST(unixepoch(completed_at, 'subsec') * 1000 AS INTEGER)
             FROM rolls WHERE player_id = winner_id AND cell_label = '101'
             ORDER BY completed_at DESC LIMIT 1), ?) END
          WHERE winner_id IS NOT NULL
        `).run(Date.now());
      }
      db.exec('PRAGMA user_version = 26; COMMIT;');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  if (version < 27) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE bonus_wheels ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1));
      CREATE TABLE fog_paths (
        from_cell TEXT NOT NULL,
        to_cell TEXT NOT NULL,
        animation TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (from_cell, to_cell, animation)
      ) STRICT;
      INSERT OR IGNORE INTO fog_paths (from_cell, to_cell)
        SELECT key, key FROM (
          SELECT COALESCE('route:' || json_extract(route_state, '$.routePosition'), 'board:' || position) AS key
          FROM players WHERE name IS NOT NULL
          UNION
          SELECT 'board:' || cell_label FROM rolls
          WHERE completed_at IS NOT NULL AND cell_label <> '' AND cell_label NOT GLOB '*[^0-9]*'
        );
      PRAGMA user_version = 27;
      COMMIT;
    `);
  }
  if (version < 28) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE game_effect_state ADD COLUMN daily_limit_enabled INTEGER NOT NULL DEFAULT 1
        CHECK (daily_limit_enabled IN (0, 1));
      CREATE TABLE forced_watches (
        target_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        host_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        host_task_id TEXT NOT NULL
      ) STRICT;
      CREATE INDEX forced_watches_host ON forced_watches(host_id);
      PRAGMA user_version = 28;
      COMMIT;
    `);
  }
  if (version < 29) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE shared_watches ADD COLUMN started_at TEXT;
      PRAGMA user_version = 29;
      COMMIT;
    `);
  }
  if (version < 30) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE bonus_wheels ADD COLUMN spun_at TEXT;
      PRAGMA user_version = 30;
      COMMIT;
    `);
  }
  return db;
}
