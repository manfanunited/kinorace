import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

const [inputFile, datasets, outputFile, reportFile] = process.argv.slice(2);
const source = JSON.parse((await readFile(inputFile, 'utf8')).replace(/^\uFEFF/, ''));
const normalize = (title) => title.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, '');
const titleIndex = new Map();
const mediaTypes = new Set(['movie', 'short', 'tvMovie', 'video', 'tvSeries', 'tvMiniSeries', 'tvSpecial', 'tvShort', 'tvEpisode']);
const isSeries = (type) => type === 'tvSeries' || type === 'tvMiniSeries';
const yearPattern = /\b(?:18|19|20)\d{2}\b/;
const ratingPattern = /^(10(?:[.,]0)?|[0-9][.,]\d{1,2})$/;

function parseEntry(entry, themeType) {
  const cells = entry.cells;
  const prose = entry.text?.replace(/^\d+[.)]\s+/, '') ?? '';
  const yearGroup = prose.match(/\(([^()]*(?:18|19|20)\d{2}[^()]*)\)/);
  const titleField = cells?.[1] ?? (yearGroup ? prose.slice(0, yearGroup.index) : prose.split(/\s+—\s+(?=(?:IMDb|⭐|\d|фильм|сериал|аниме))/i)[0]);
  const title = titleField.trim().replace(/^«(.*)»$/, '$1');
  if (!title) throw new Error(`Empty title: ${JSON.stringify(entry)}`);
  const year = Number((cells?.[2] ?? yearGroup?.[1] ?? '').match(yearPattern)?.[0]) || null;
  const label = cells?.[3] ?? (yearGroup ? prose.slice(yearGroup.index + yearGroup[0].length) : prose.slice(titleField.length));
  const declaredType = themeType !== 'mixed' ? themeType : /сериал|\b(?:OVA|ONA)\b/i.test(label) ? 'series'
    : /фильм|анимация/i.test(label) ? 'movie' : null;
  const documentRating = cells?.slice(4).findLast((field) => ratingPattern.test(field)) ??
    prose.match(/(?:IMDb\s*|⭐\s*|\s—\s)(10(?:[.,]0)?|[0-9][.,]\d{1,2})(?!\d)/i)?.[1];
  const titleWithoutNote = title.split(/\s+—\s+/)[0].replace(/\s+\[[^\]]+\]$/, '').trim();
  const alternative = titleWithoutNote.match(/^(.*?)\s*\(([^()]*)\)$/);
  const proseAlternative = yearGroup?.[1].split(',')[0].trim();
  const aliases = [...new Set([title, alternative?.[1], alternative?.[2],
    proseAlternative && !yearPattern.test(proseAlternative) ? proseAlternative : null, titleWithoutNote]
    .filter(Boolean).map(normalize).filter(Boolean))];
  return { title, aliases, year, declaredType, rating: documentRating ? Number(documentRating.replace(',', '.')) : null, letter: entry.letter };
}

for (const group of source) {
  group.entries = group.entries.map((entry) => parseEntry(entry, group.contentType));
  for (const entry of group.entries) {
    for (const alias of entry.aliases) if (!titleIndex.has(alias)) titleIndex.set(alias, new Map());
  }
}

function lines(dataset) {
  const file = createReadStream(join(datasets, `title.${dataset}.tsv.gz`));
  const unzip = createGunzip();
  file.on('error', (error) => unzip.destroy(error));
  return createInterface({ input: file.pipe(unzip), crlfDelay: Infinity });
}

const aliasIds = new Set();
for await (const line of lines('akas')) {
  const [id, , alias, region, language] = line.split('\t', 5);
  if (!alias || (!['RU', 'SU', 'US', 'GB', 'XWW'].includes(region) && !['ru', 'en'].includes(language))) continue;
  const matches = titleIndex.get(normalize(alias));
  if (!matches) continue;
  matches.set(id, 1);
  aliasIds.add(id);
}

const titles = new Map();
for await (const line of lines('basics')) {
  const [id, type, title, originalTitle, , startYear, , minutes] = line.split('\t', 8);
  if (!mediaTypes.has(type)) continue;
  const primaryMatches = titleIndex.get(normalize(title));
  const originalMatches = titleIndex.get(normalize(originalTitle));
  if (!primaryMatches && !originalMatches && !aliasIds.has(id)) continue;
  primaryMatches?.set(id, 2);
  originalMatches?.set(id, 2);
  titles.set(id, { type, originalTitle, year: Number(startYear) || null, minutes: Number(minutes) || null });
}

const ratings = new Map();
for await (const line of lines('ratings')) {
  const [id, value] = line.split('\t', 2);
  if (titles.has(id)) ratings.set(id, Number(value));
}

function resolve(entry) {
  const candidates = new Map();
  for (const alias of entry.aliases) {
    for (const [id, strength] of titleIndex.get(alias)) {
      const title = titles.get(id);
      if (!title || (entry.year !== null && entry.year !== title.year)) continue;
      const score = strength + (entry.declaredType === (isSeries(title.type) ? 'series' : 'movie') ? 3 : 0)
        + (title.type === 'tvEpisode' ? -1 : 0);
      candidates.set(id, Math.max(candidates.get(id) ?? 0, score));
    }
  }
  const ranked = [...candidates].sort((a, b) => b[1] - a[1]);
  const tied = ranked.filter(([, score]) => score === ranked[0][1]);
  const plausible = entry.year !== null && entry.rating !== null
    ? tied.filter(([id]) => Math.abs((ratings.get(id) ?? -100) - entry.rating) <= 0.2)
    : [];
  const id = tied.length === 1 ? tied[0][0] : plausible.length === 1 ? plausible[0][0] : null;
  return { id, candidates: ranked.slice(0, 5).map(([candidate]) => candidate) };
}

const report = [];
const code = [];
for (const group of source) {
  if (group.theme === 'Союзмультфильм') {
    code.push(`  ${JSON.stringify(group.key)}: { theme: ${JSON.stringify(group.theme)}, contentType: ${JSON.stringify(group.contentType)}, entries: soyuzmultfilmEntries },`);
    continue;
  }
  const entries = group.entries.map((entry, index) => {
    const { id, candidates } = resolve(entry);
    const match = id ? titles.get(id) : null;
    const type = entry.declaredType ?? (match && isSeries(match.type) ? 'series' : 'movie');
    if (!match) {
      report.push({ cell: group.key, title: entry.title, year: entry.year, candidates });
    }
    return [entry.title, entry.year ?? match?.year ?? null, type, id,
      (id && ratings.get(id)) || (group.theme.includes('на кинопоиске') ? null : entry.rating),
      match?.minutes ?? null, match?.originalTitle ?? null, entry.letter ?? null, `catalog:${group.key}:${index + 1}`];
  });
  code.push(`  ${JSON.stringify(group.key)}: { theme: ${JSON.stringify(group.theme)}, contentType: ${JSON.stringify(group.contentType)}, entries: [`);
  for (const entry of entries) code.push(`    ${JSON.stringify(entry)},`);
  code.push('  ] },');
}

await writeFile(outputFile, `// Generated from the owner's Word catalogue by scripts/build-title-catalog.mjs.\n`
  + `import type { TitleCatalog } from './titleCatalog.ts';\nimport { soyuzmultfilmEntries } from './soyuzmultfilm.ts';\n\nexport const titleCatalog: TitleCatalog = {\n${code.join('\n')}\n};\n`);
await writeFile(reportFile, JSON.stringify(report, null, 2));
console.log(`${source.length} cells, ${source.reduce((n, group) => n + group.entries.length, 0)} entries, ${report.length} uncertain IMDb matches`);
