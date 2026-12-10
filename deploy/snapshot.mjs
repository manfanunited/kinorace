import { constants, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const [dataDir, outputDir] = process.argv.slice(2);
if (!dataDir || !outputDir) throw new Error('Usage: node snapshot.mjs DATA_DIR NEW_OUTPUT_DIR');

mkdirSync(outputDir, { mode: 0o700 });
const filename = 'game.sqlite';
const source = new DatabaseSync(join(dataDir, filename), { readOnly: true });
const target = join(outputDir, filename);
try {
  source.exec('PRAGMA busy_timeout = 5000');
  await backup(source, target);
} finally {
  source.close();
}

const snapshot = new DatabaseSync(target);
try {
  snapshot.exec('PRAGMA journal_mode = DELETE');
  const issues = snapshot.prepare('PRAGMA integrity_check').all();
  if (issues.length !== 1 || issues[0].integrity_check !== 'ok') {
    throw new Error('SQLite integrity check failed');
  }
} finally {
  snapshot.close();
}

for (const name of ['invite.key', 'admin.hash']) {
  copyFileSync(join(dataDir, name), join(outputDir, name), constants.COPYFILE_EXCL);
}
