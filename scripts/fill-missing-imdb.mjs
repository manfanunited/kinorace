import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';

const [catalogPath, datasets, reportPath] = process.argv.slice(2);
const { titleCatalog } = await import(pathToFileURL(resolve(catalogPath)).href);
const catalogText = await readFile(catalogPath, 'utf8');
const target = Object.values(titleCatalog).flatMap(({ entries }) => entries)
  .filter((row) => row[8].startsWith('catalog:') && !row[3]);
const verified = new Map([
  ['catalog:1:42', { title: 'Приключение «Посейдона»', year: 1972, id: 'tt0069113' }],
  ['catalog:1:45', { title: 'Ад в поднебесье', year: 1974, id: 'tt0072308' }],
  ['catalog:14:10', { title: 'Говори с ней', year: 2002, id: 'tt0287467' }],
  ['catalog:14:12', { title: '21 грамм', year: 2003, id: 'tt0315733' }],
  ['catalog:14:24', { title: 'Матч-пойнт', year: 2005, id: 'tt0416320' }],
  ['catalog:14:36', { title: 'Революционная дорога', year: 2008, id: 'tt0959337' }],
  ['catalog:14:42', { title: '500 дней лета', year: 2009, id: 'tt1022603' }],
  ['catalog:14:49', { title: 'Кхамбакхт Ишк', year: 2009, id: 'tt1144804' }],
  ['catalog:route-21:3', { title: 'Леди Джорджи', year: 1983, id: 'tt0297580' }],
]);
const imdbIds = new Set([...verified.values()].map(({ id }) => id));
const languages = { ru: new Map(), en: new Map() };
const normalized = (name) => name.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, '');
const searches = new Map();
const titleKey = (name) => name.trim().replaceAll('_', ' ').normalize('NFC').toLowerCase();

for (const row of target) {
  const [title, year, type] = row;
  const base = title.split(/\s+—\s+(?=[А-ЯЁ].*\(|.*(?:сезон|серий|сериал|фильм))/i)[0].replace(/\s+\[[^\]]+\]$/, '');
  const alternate = base.match(/^(.*?)\s*\(([^()]*)\)$/);
  const latin = alternate?.[2].split(', ')[0];
  const titles = { ru: new Set(), en: new Set() };
  for (const [lang, name] of [['ru', base], ['ru', alternate?.[1]], ['en', latin]]) {
    if (!name || (lang === 'en' && (!/[a-z]/i.test(name) || /[а-яё]/i.test(name)))) continue;
    const kinds = lang === 'ru'
      ? type === 'series' ? ['телесериал', 'мультсериал', 'аниме', 'сериал'] : ['фильм', 'мультфильм', 'аниме']
      : type === 'series' ? ['TV series'] : ['film'];
    titles[lang].add(name);
    for (const kind of kinds) {
      titles[lang].add(`${name} (${kind})`);
      if (year && lang === 'ru') titles[lang].add(`${name} (${kind}, ${year})`);
    }
    if (year && lang === 'en' && type === 'movie') titles.en.add(`${name} (${year} film)`);
  }
  searches.set(row[8], titles);
  for (const lang of ['ru', 'en']) {
    for (const name of titles[lang]) languages[lang].set(name, null);
  }
}

async function request(host, params) {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const usePost = params.action === 'query';
  let failure;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`https://${host}/w/api.php${usePost ? '' : `?${query}`}`, {
        method: usePost ? 'POST' : 'GET',
        body: usePost ? query : undefined,
        signal: AbortSignal.timeout(15000),
        headers: { 'User-Agent': 'KinoraceCatalog/1.0 (metadata reconciliation; https://kinorace.ru)' },
      });
      if (!response.ok) throw new Error(`${host}: HTTP ${response.status}`);
      const body = await response.json();
      if (body.error) {
        if (body.error.code === 'maxlag') await new Promise((done) => setTimeout(done, 5000));
        throw new Error(`${host}: ${body.error.code}`);
      }
      return body;
    } catch (error) {
      failure = error;
      await new Promise((done) => setTimeout(done, 1000 * (attempt + 1)));
    }
  }
  throw failure;
}

async function batches(values, size, callback) {
  const chunks = [];
  for (let index = 0; index < values.length; index += size) chunks.push(values.slice(index, index + size));
  for (let index = 0; index < chunks.length; index += 2) {
    await Promise.all(chunks.slice(index, index + 2).map(callback));
    if (index + 2 < chunks.length) await new Promise((done) => setTimeout(done, 400));
  }
}

for (const lang of ['ru', 'en']) {
  await batches([...languages[lang].keys()], 40, async (names) => {
    const query = (await request(`${lang}.wikipedia.org`, {
      action: 'query', prop: 'pageprops', ppprop: 'wikibase_item|disambiguation', redirects: '1', titles: names.join('|'),
    })).query;
    const aliases = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])]
      .map(({ from, to }) => [titleKey(from), titleKey(to)]));
    const pages = new Map(query.pages.filter(({ ns, pageprops }) =>
      ns === 0 && pageprops?.wikibase_item && !Object.hasOwn(pageprops, 'disambiguation'))
      .map(({ title, pageprops }) => [titleKey(title), pageprops.wikibase_item]));
    for (const name of names) {
      let key = titleKey(name);
      for (let hops = 0; aliases.has(key) && hops < 8; hops++) key = aliases.get(key);
      if (pages.has(key)) languages[lang].set(name, pages.get(key));
    }
  });
  console.log(`Read ${languages[lang].size} Wikipedia title variants (${lang})`);
}

const entities = new Map();
const qids = [...new Set(Object.values(languages).flatMap((values) => [...values.values()]).filter(Boolean))];
await batches(qids, 40, async (ids) => {
  const body = await request('www.wikidata.org', { action: 'wbgetentities', props: 'claims', ids: ids.join('|') })
    .catch((error) => {
      console.warn(`Wikidata batch unavailable: ${error.message}`);
      return { entities: {} };
    });
  for (const [qid, entity] of Object.entries(body.entities)) {
    const ids = [...new Set((entity.claims?.P345 ?? []).filter(({ rank }) => rank !== 'deprecated')
      .map(({ mainsnak }) => mainsnak.datavalue?.value).filter((value) => /^tt\d+$/.test(value ?? '')))];
    entities.set(qid, ids);
    for (const id of ids) imdbIds.add(id);
  }
});
console.log(`Read ${entities.size} Wikidata items`);

function lines(name) {
  return createInterface({ input: createReadStream(join(datasets, `title.${name}.tsv.gz`)).pipe(createGunzip()), crlfDelay: Infinity });
}

const identity = (title, year, type) => `${normalized(title)}|${year ?? ''}|${type}`;
const scan = new Map();
for (const [title, year, type, , , , , , key] of target) {
  const name = normalized(title);
  if (name.length >= 5 && year) scan.set(identity(title, year, type), key);
}
const aliases = new Map();
const aliasNames = new Set([...scan.keys()].map((key) => key.split('|')[0]));
for await (const line of lines('akas')) {
  const [id, , name] = line.split('\t', 3);
  if (!name) continue;
  const key = normalized(name);
  if (!aliasNames.has(key)) continue;
  const ids = aliases.get(key) ?? new Set();
  aliases.set(key, ids.add(id));
  imdbIds.add(id);
}
const basics = new Map();
const types = new Map([
  ['movie','movie'], ['short','movie'], ['tvMovie','movie'], ['tvSpecial','movie'], ['video','movie'], ['tvShort','movie'],
  ['tvSeries','series'], ['tvMiniSeries','series'],
]);
for await (const line of lines('basics')) {
  const [id, rawType, name, originalTitle, , startYear, , runtime] = line.split('\t', 8);
  if (!imdbIds.has(id)) continue;
  basics.set(id, { type: types.get(rawType), name, originalTitle, year: Number(startYear) || null, runtime: Number(runtime) || null });
}
const ratings = new Map();
for await (const line of lines('ratings')) {
  const [id, rating] = line.split('\t', 2);
  if (basics.has(id)) ratings.set(id, Number(rating));
}

const matched = [];
const unresolved = [];
const changes = new Map();
for (const row of target) {
  const [title, year, type, , , , , , key] = row;
  const evidence = new Map();
  function record(id, source) {
    if (!evidence.has(id)) evidence.set(id, new Set());
    evidence.get(id).add(source);
  }
  const manual = verified.get(key);
  if (manual) {
    if (manual.title !== title || manual.year !== year) throw new Error(`Stale manual match: ${key}`);
    record(manual.id, `https://www.imdb.com/title/${manual.id}/`);
  }
  const variants = searches.get(key);
  for (const lang of ['ru', 'en']) {
    for (const name of variants[lang]) {
      const qid = languages[lang].get(name);
      for (const id of entities.get(qid) ?? []) record(id, `https://www.wikidata.org/wiki/${qid}`);
    }
  }
  if (scan.has(identity(title, year, type))) {
    for (const id of aliases.get(normalized(title)) ?? []) record(id, 'IMDb title.akas');
  }
  const candidates = [...evidence].map(([id, sources]) => ({ id, ...basics.get(id), sources: [...sources] }));
  const compatible = candidates.filter((item) => item.type === type && year !== null && item.year === year);
  const match = manual ? compatible.find(({ id }) => id === manual.id) : compatible.length === 1 ? compatible[0] : null;
  if (manual && !match) throw new Error(`Manual ID absent or contradictory: ${manual.id}`);
  if (!match) {
    unresolved.push({ key, title, year, type, candidates });
    continue;
  }
  const next = [...row];
  next[3] = match.id;
  next[4] = ratings.get(match.id) ?? row[4];
  next[5] = match.runtime ?? row[5];
  next[6] = match.originalTitle || row[6];
  changes.set(key, next);
  matched.push({ key, title, year, ...match });
}

let updated = 0;
const output = catalogText.replace(/^    (\[.*\]),\r?$/gm, (line, json) => {
  const row = JSON.parse(json);
  const next = changes.get(row[8]);
  if (!next) return line;
  updated++;
  return `    ${JSON.stringify(next)},${line.endsWith('\r') ? '\r' : ''}`;
});
if (updated !== changes.size) throw new Error('Catalogue rows have changed');
await writeFile(reportPath, JSON.stringify({ matched, unresolved }, null, 2));
await writeFile(catalogPath, output);
console.log(`Matched ${updated} of ${target.length}; ${unresolved.length} left for manual review`);
