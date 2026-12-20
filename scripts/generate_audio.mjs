import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const WORKSPACE = 'c:/Users/mikha/greek_trainer';
const vocabPath = path.join(WORKSPACE, 'src/data/vocab.json');
const crosswordsPath = path.join(WORKSPACE, 'src/data/crosswords.json');
const audioDir = path.join(WORKSPACE, 'public/audio');
const manifestPath = path.join(WORKSPACE, 'src/data/audioManifest.json');

fs.mkdirSync(audioDir, { recursive: true });

const vocab = JSON.parse(fs.readFileSync(vocabPath, 'utf8'));
const crosswords = JSON.parse(fs.readFileSync(crosswordsPath, 'utf8'));

function normalizeKey(text) {
  return text.trim().replace(/\s+/g, ' ');
}

function hashName(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

const phrasesSet = new Set();

for (const w of vocab) {
  const g = normalizeKey(w.greek.split('(')[0]);
  if (g) phrasesSet.add(g);
  const c = normalizeKey(w.clean.split('/')[0].split(',')[0]);
  if (c) phrasesSet.add(c);
}

for (const p of crosswords) {
  for (const e of p.entries) {
    const g = normalizeKey(e.greek.split('(')[0]);
    if (g) phrasesSet.add(g);
  }
}

const phrases = Array.from(phrasesSet).sort();
console.log(`Total unique phrases to generate: ${phrases.length}`);

// Load existing manifest if any
let manifest = {};
if (fs.existsSync(manifestPath)) {
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    manifest = {};
  }
}

async function fetchTts(text, retries = 3) {
  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=el&q=${encodeURIComponent(text.slice(0, 200))}`;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 200) throw new Error(`Too small: ${buf.length} bytes`);
      return buf;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
}

async function run() {
  const CONCURRENCY = 6;
  let index = 0;
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;
  let totalBytes = 0;

  async function worker() {
    while (index < phrases.length) {
      const i = index++;
      const phrase = phrases[i];
      const file = `${hashName(phrase)}.mp3`;
      const fullPath = path.join(audioDir, file);

      if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 200) {
        manifest[phrase] = file;
        totalBytes += fs.statSync(fullPath).size;
        skipped++;
        continue;
      }

      try {
        const buf = await fetchTts(phrase);
        fs.writeFileSync(fullPath, buf);
        manifest[phrase] = file;
        totalBytes += buf.length;
        downloaded++;
        if ((downloaded + skipped) % 50 === 0) {
          console.log(`Progress: ${downloaded + skipped}/${phrases.length} (downloaded=${downloaded}, skipped=${skipped}, failed=${failed})`);
        }
        // Small polite delay
        await new Promise((r) => setTimeout(r, 80));
      } catch (err) {
        failed++;
        console.error(`Failed "${phrase}": ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Sort manifest keys for clean diffs
  const sortedManifest = {};
  for (const k of Object.keys(manifest).sort()) {
    sortedManifest[k] = manifest[k];
  }
  fs.writeFileSync(manifestPath, JSON.stringify(sortedManifest, null, 2), 'utf8');

  console.log(`\nDone!`);
  console.log(`Downloaded: ${downloaded}, Skipped: ${skipped}, Failed: ${failed}`);
  console.log(`Manifest entries: ${Object.keys(sortedManifest).length}`);
  console.log(`Total audio size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
}

run();
