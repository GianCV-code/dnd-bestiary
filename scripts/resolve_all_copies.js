import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BESTIARY_PATH = path.resolve(__dirname, '../public/data/bestiary.json');

const CR_TO_XP = {
  "0": 10, "1/8": 25, "1/4": 50, "1/2": 100,
  "1": 200, "2": 450, "3": 700, "4": 1100, "5": 1800,
  "6": 2300, "7": 2900, "8": 3900, "9": 5000, "10": 5900,
  "11": 7200, "12": 8400, "13": 10000, "14": 11500, "15": 13000,
  "16": 15000, "17": 18000, "18": 20000, "19": 22000, "20": 25000,
  "21": 33000, "22": 41000, "23": 50000, "24": 62000, "25": 75000,
  "26": 90000, "27": 105000, "28": 120000, "29": 135000, "30": 155000
};

function crToNumber(cr) {
  if (typeof cr === 'object' && cr !== null) {
    cr = cr.cr || cr.coven || cr.lair || '0';
  }
  if (typeof cr === 'number') return cr;
  if (!cr || cr === '—') return 0;
  if (cr === '1/8') return 0.125;
  if (cr === '1/4') return 0.25;
  if (cr === '1/2') return 0.5;
  const num = parseFloat(cr);
  return isNaN(num) ? 0 : num;
}

function extractRawCr(crVal) {
  if (crVal === undefined || crVal === null) return null;
  if (typeof crVal === 'object') {
    if (crVal.cr !== undefined && crVal.cr !== null) return String(crVal.cr);
    if (crVal.coven !== undefined) return String(crVal.coven);
    if (crVal.lair !== undefined) return String(crVal.lair);
    return null;
  }
  return String(crVal);
}

function parseRawType(typeVal) {
  let creatureType = 'monstrosity';
  let typeTags = [];
  if (typeof typeVal === 'string') {
    creatureType = typeVal.toLowerCase();
  } else if (typeof typeVal === 'object' && typeVal !== null) {
    if (typeof typeVal.type === 'string') {
      creatureType = typeVal.type.toLowerCase();
    } else if (Array.isArray(typeVal.type)) {
      creatureType = String(typeVal.type[0] || 'monstrosity').toLowerCase();
    } else if (typeVal.choose) {
      creatureType = 'humanoid';
    }
    if (Array.isArray(typeVal.tags)) {
      typeTags = typeVal.tags.map(t => typeof t === 'string' ? t.toLowerCase() : (t.tag || ''));
    }
  }
  return { type: creatureType, typeTags };
}

function parseRawAlignment(alignVal) {
  if (Array.isArray(alignVal)) {
    const str = alignVal
      .map(a => typeof a === 'string' ? a : (a && a.alignment ? a.alignment.join('') : ''))
      .filter(Boolean)
      .join(' / ')
      .toUpperCase();
    return str || 'Unaligned';
  }
  if (typeof alignVal === 'string') return alignVal;
  return 'Unaligned';
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'NodeJS-Bestiary-Resolver' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetchJson(res.headers.location));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function getExternalUrlsFromImporter() {
  const src = fs.readFileSync(path.resolve(__dirname, 'import_bestiary.js'), 'utf8');
  const urls = [];
  const regex = /url:\s*'(https:\/\/raw\.githubusercontent\.com\/TheGiddyLimit\/homebrew\/master\/[^']+)'/g;
  let match;
  while ((match = regex.exec(src)) !== null) {
    urls.push(match[1]);
  }
  return urls;
}

const atkPrefixMap = {
  'mw,rw': 'Melee or Ranged Weapon Attack',
  'ms,rs': 'Melee or Ranged Spell Attack',
  'm,r': 'Melee or Ranged Attack',
  'mp,rp': 'Melee or Ranged Power Attack',
  'mw,rs': 'Melee Weapon or Ranged Spell Attack',
  'mw': 'Melee Weapon Attack',
  'rw': 'Ranged Weapon Attack',
  'ms': 'Melee Spell Attack',
  'rs': 'Ranged Spell Attack',
  'mp': 'Melee Power Attack',
  'rp': 'Ranged Power Attack',
  'm': 'Melee Attack',
  'r': 'Ranged Attack'
};

function cleanTextString(text) {
  if (!text || typeof text !== 'string') return text;
  let str = text;

  str = str
    .replace(/Ataque\s*con\s*arma\s*cuerpo\s*a\s*cuerpo\s*o\s*a\s*distancia\s*:\s*/gi, 'Melee or Ranged Weapon Attack: ')
    .replace(/Ataque\s*de\s*conjuro\s*cuerpo\s*a\s*cuerpo\s*o\s*a\s*distancia\s*:\s*/gi, 'Melee or Ranged Spell Attack: ')
    .replace(/Ataque\s*cuerpo\s*a\s*cuerpo\s*o\s*a\s*distancia\s*:\s*/gi, 'Melee or Ranged Attack: ')
    .replace(/Ataque\s*de\s*poder\s*cuerpo\s*a\s*cuerpo\s*o\s*a\s*distancia\s*:\s*/gi, 'Melee or Ranged Power Attack: ')
    .replace(/Ataque\s*con\s*arma\s*cuerpo\s*a\s*cuerpo\s*:\s*/gi, 'Melee Weapon Attack: ')
    .replace(/Ataque\s*con\s*arma\s*a\s*distancia\s*:\s*/gi, 'Ranged Weapon Attack: ')
    .replace(/Ataque\s*de\s*conjuro\s*cuerpo\s*a\s*cuerpo\s*:\s*/gi, 'Melee Spell Attack: ')
    .replace(/Ataque\s*de\s*conjuro\s*a\s*distancia\s*:\s*/gi, 'Ranged Spell Attack: ')
    .replace(/Ataque\s*cuerpo\s*a\s*cuerpo\s*:\s*/gi, 'Melee Attack: ')
    .replace(/Ataque\s*a\s*distancia\s*:\s*/gi, 'Ranged Attack: ')
    .replace(/Ataque\s*\(\s*([^)]+)\s*\)\s*:\s*/gi, 'Attack ($1): ')
    .replace(/Salvaci[oó]n\s*de\s*Fuerza\s*(?:\(Strength\))?\s*:\s*/gi, 'Strength Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*Destreza\s*(?:\(Dexterity\))?\s*:\s*/gi, 'Dexterity Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*Constituci[oó]n\s*(?:\(Constitution\))?\s*:\s*/gi, 'Constitution Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*Inteligencia\s*(?:\(Intelligence\))?\s*:\s*/gi, 'Intelligence Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*Sabidur[ií]a\s*(?:\(Wisdom\))?\s*:\s*/gi, 'Wisdom Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*Carisma\s*(?:\(Charisma\))?\s*:\s*/gi, 'Charisma Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*([a-zA-Záéíóú]+)\s*\(([^)]+)\)\s*:\s*/gi, '$2 Saving Throw: ')
    .replace(/Salvaci[oó]n\s*de\s*([a-zA-Záéíóú]+)\s*:\s*/gi, '$1 Saving Throw: ')
    .replace(/Salvaci[oó]n\s*\(([^)]+)\)\s*:\s*/gi, 'Saving Throw ($1): ')
    .replace(/Salvaci[oó]n\s*:\s*/gi, 'Saving Throw: ')
    .replace(/\bCD\s*(\d+)/gi, 'DC $1')
    .replace(/\bCD\s*equals\b/gi, 'DC equals')
    .replace(/\b(?:tu\s*modificador\s*de\s*ataque\s*de\s*conjuro|tu\s*ataque\s*de\s*conjuro)\b/gi, 'your spell attack modifier')
    .replace(/\b(?:tu\s*CD\s*de\s*salvaci[oó]n(?:\s*de\s*conjuros)?)\b/gi, 'your spell save DC');

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)\s+(?:Melee\s+or\s+Ranged\s+(?:Weapon\s+|Spell\s+)?Attack|Melee\s+(?:Weapon\s+|Spell\s+)?Attack|Ranged\s+(?:Weapon\s+|Spell\s+)?Attack|Attack)\s*:\s*([+-]?\s*\d+)?\s*(?:to\s*hit|para\s*impactar)?\s*,?\s*/gi,
    (match, tag, bonus) => {
      const label = atkPrefixMap[tag.toLowerCase()];
      if (bonus) {
        const cleanBonus = bonus.replace(/\s+/g, '');
        const b = (cleanBonus.startsWith('+') || cleanBonus.startsWith('-')) ? cleanBonus : `+${cleanBonus}`;
        return `${label}: ${b} to hit, `;
      }
      return `${label}: `;
    }
  );

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)\s+(?:automatic|automático)\s+hit\s*,?\s*/gi,
    (match, tag) => `${atkPrefixMap[tag.toLowerCase()]}: Automatic hit, `
  );

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)\s+(your\s+spell\s+attack\s+modifier|PB(?:\s*[+-]\s*\d+)?)\s*(?:to\s*hit|para\s*impactar)?\s*,?\s*/gi,
    (match, tag, mod) => `${atkPrefixMap[tag.toLowerCase()]}: ${mod} to hit, `
  );

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp)\s*([+-]?\s*\d+)\s*(?:to\s*hit|para\s*impactar)?\s*,?\s*/gi,
    (match, tag, bonus) => {
      const label = atkPrefixMap[tag.toLowerCase()];
      if (!label) return match;
      const cleanBonus = bonus.replace(/\s+/g, '');
      const b = (cleanBonus.startsWith('+') || cleanBonus.startsWith('-')) ? cleanBonus : `+${cleanBonus}`;
      return `${label}: ${b} to hit, `;
    }
  );

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(m|r)\s*([+-]?\s*\d+)\s*(?:to\s*hit|para\s*impactar)?\s*,?\s*/gi,
    (match, tag, bonus) => {
      const label = atkPrefixMap[tag.toLowerCase()];
      if (!label) return match;
      const cleanBonus = bonus.replace(/\s+/g, '');
      const b = (cleanBonus.startsWith('+') || cleanBonus.startsWith('-')) ? cleanBonus : `+${cleanBonus}`;
      return `${label}: ${b} to hit, `;
    }
  );

  str = str.replace(
    /(?:^|(?<=[:.\n•\-]\s*))\b(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)\s*,\s*/gi,
    (match, tag) => `${atkPrefixMap[tag.toLowerCase()]}: `
  );
  str = str.replace(
    /^(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)\s+(?=(?:reach|range|one\b|each\b|all\b|the\b))/gi,
    (match, tag) => `${atkPrefixMap[tag.toLowerCase()]}: `
  );

  str = str.replace(/([+-]?\d+)\s+para\s+impactar\b/gi, '$1 to hit');

  str = str
    .replace(/\balcance\s*(\d+\s*(?:ft\.?|pies|m\.?))\s*(?:or|o)\s*rango\s*([\d\/]+\s*(?:ft\.?|pies|m\.?))/gi, 'reach $1 or range $2')
    .replace(/\balcance\s*(\d+\s*(?:ft\.?|pies|m\.?))/gi, 'reach $1')
    .replace(/\brango\s*([\d\/]+\s*(?:ft\.?|pies|m\.?))/gi, 'range $1')
    .replace(/\bun\s+objetivo\b/gi, 'one target')
    .replace(/\buna\s+criatura\b/gi, 'one creature')
    .replace(/\bdos\s+objetivos\b/gi, 'two targets')
    .replace(/\bcada\s+criatura\b/gi, 'each creature');

  const isSavingThrow = /saving throw|salvaci[oó]n/i.test(str);
  str = str
    .replace(/\bImpacto:\s*/gi, 'Hit: ')
    .replace(/\bFallo:\s*/gi, isSavingThrow ? 'Failure: ' : 'Miss: ')
    .replace(/(?:^|\s|[.,;])(?:Éxito|Exito):\s*/gi, ' Success: ')
    .replace(/\bPrimer\s+Fallo:\s*/gi, 'First Failure: ')
    .replace(/\bSegundo\s+Fallo:\s*/gi, 'Second Failure: ')
    .replace(/\bFallo\s+o\s+[EÉ]xito:\s*/gi, 'Failure or Success: ')
    .replace(/\bFallo\s+por\s+(\d+)\s+o\s+m[aá]s:\s*/gi, 'Failure by $1 or more: ')
    .replace(/\bHalf damage\b/gi, 'half damage')
    .replace(/\bmitad\s+de\s+daño\b/gi, 'half damage')
    .replace(/\bsi\s+falla\s+la\s+salvaci[oó]n\b/gi, 'on a failed save')
    .replace(/\bsi\s+tiene\s+[eé]xito\s+en\s+la\s+salvaci[oó]n\b/gi, 'on a successful save')
    .replace(/\b\(Recarga\s*([0-9–-]+)\)/gi, '(Recharge $1)')
    .replace(/\bRecarga\s*([0-9–-]+)/gi, 'Recharge $1')
    .replace(/\b\(Recarga\)/gi, '(Recharge)')
    .replace(/\bRecarga\b/gi, 'Recharge')
    .replace(/,\s*,/g, ',')
    .replace(/:\s*:/g, ':');

  return str.replace(/\s{2,}/g, ' ').trim();
}

function cleanEntries(entries) {
  if (!entries) return entries;
  if (typeof entries === 'string') return cleanTextString(entries);
  if (Array.isArray(entries)) {
    const merged = [];
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      if (typeof item === 'string' && /^(mw,rw|ms,rs|m,r|mp,rp|mw,rs|mw|rw|ms|rs|mp|rp|m|r)$/i.test(item.trim()) && i + 1 < entries.length && typeof entries[i + 1] === 'string') {
        const next = entries[i + 1];
        merged.push(cleanTextString(`${item} ${next}`));
        i++;
      } else {
        merged.push(cleanEntries(item));
      }
    }
    return merged;
  }
  if (typeof entries === 'object') {
    const res = { ...entries };
    if (res.name) res.name = cleanTextString(res.name);
    if (res.entry) res.entry = cleanTextString(res.entry);
    if (res.entries) res.entries = cleanEntries(res.entries);
    if (res.items) res.items = cleanEntries(res.items);
    return res;
  }
  return entries;
}

async function masterResolve() {
  console.log('--- Step 1: Loading Bestiary ---');
  const raw = JSON.parse(fs.readFileSync(BESTIARY_PATH, 'utf8'));
  console.log(`Loaded ${raw.length} creatures from bestiary.`);

  const baseMap = new Map();
  raw.forEach(c => {
    const key = `${c.name.toLowerCase()}__${(c.source || '').toLowerCase()}`;
    if (!baseMap.has(key)) baseMap.set(key, c);
    if (!baseMap.has(c.name.toLowerCase()) || (c.source || '').toLowerCase() === 'mm') {
      baseMap.set(c.name.toLowerCase(), c);
    }
  });

  // Step 2: Fetch ALL 5eTools Official + 3PP/Crossover raw JSONs
  console.log('\n--- Step 2: Fetching 5eTools Official Index ---');
  const index = await fetchJson('https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/bestiary/index.json');
  const files = Object.entries(index);
  console.log(`Fetched index with ${files.length} official books.`);

  const rawByKey = new Map();
  const rawByName = new Map();
  const copyMap = new Map();

  const batchSize = 20;
  for (let i = 0; i < files.length; i += batchSize) {
    const chunk = files.slice(i, i + batchSize);
    await Promise.all(chunk.map(async ([code, filename]) => {
      try {
        const url = `https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/bestiary/${filename}`;
        const data = await fetchJson(url);
        for (const m of (data.monster || [])) {
          if (!m.name) continue;
          const src = (m.source || code).toLowerCase();
          const key = `${m.name.toLowerCase()}__${src}`;
          rawByKey.set(key, m);
          if (!rawByName.has(m.name.toLowerCase()) || src === 'mm' || src === 'xmm') {
            rawByName.set(m.name.toLowerCase(), m);
          }
          if (m._copy) {
            copyMap.set(key, m._copy);
            if (!copyMap.has(m.name.toLowerCase())) {
              copyMap.set(m.name.toLowerCase(), m._copy);
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }));
  }

  console.log('\n--- Step 3: Fetching ALL 3PP & Crossover collections ---');
  const thirdPartyUrls = getExternalUrlsFromImporter();
  console.log(`Fetching ${thirdPartyUrls.length} 3PP/Crossover files...`);

  for (let i = 0; i < thirdPartyUrls.length; i += 8) {
    const chunk = thirdPartyUrls.slice(i, i + 8);
    await Promise.all(chunk.map(async (url) => {
      try {
        const data = await fetchJson(url);
        for (const m of (data.monster || [])) {
          if (!m.name) continue;
          const src = (m.source || '').toLowerCase();
          const key = `${m.name.toLowerCase()}__${src}`;
          rawByKey.set(key, m);
          if (!rawByName.has(m.name.toLowerCase())) {
            rawByName.set(m.name.toLowerCase(), m);
          }
          if (m._copy) {
            copyMap.set(key, m._copy);
            if (!copyMap.has(m.name.toLowerCase())) {
              copyMap.set(m.name.toLowerCase(), m._copy);
            }
          }
        }
      } catch (e) {
        console.warn('Could not fetch 3PP collection:', url);
      }
    }));
  }

  console.log(`Total raw 5eTools monsters indexed: ${rawByKey.size} (_copy entries: ${copyMap.size})`);

  // Helper to trace raw 5eTools _copy chain for a specific raw field
  function resolveRawField(rawMonster, field) {
    const visited = new Set();
    let curr = rawMonster;
    while (curr) {
      if (curr[field] !== undefined && curr[field] !== null) {
        return curr[field];
      }
      if (!curr._copy) break;
      const copyName = (curr._copy.name || '').toLowerCase();
      const copySrc = (curr._copy.source || '').toLowerCase();
      const visitKey = `${copyName}__${copySrc}`;
      if (visited.has(visitKey)) break;
      visited.add(visitKey);
      curr = rawByKey.get(visitKey) || rawByName.get(copyName);
    }
    return undefined;
  }

  // Step 4: Resolve and repair creatures
  console.log('\n--- Step 4: Resolving and Repairing Bestiary Creatures ---');
  let repairedCount = 0;
  let crRepairedCount = 0;
  let crClearedNoCrCount = 0;
  let sizeRepairedCount = 0;
  let typeRepairedCount = 0;
  let alignmentRepairedCount = 0;
  let passiveRepairedCount = 0;
  let legendaryRepairedCount = 0;
  let prunedCount = 0;
  const filteredCreatures = [];

  for (const c of raw) {
    const hasActions = c.action && c.action.length > 0;
    const hasTraits = c.trait && c.trait.length > 0;
    const hasBonus = c.bonus && c.bonus.length > 0;
    const hasReactions = c.reaction && c.reaction.length > 0;
    const hasSpells = c.spellcasting && c.spellcasting.length > 0;

    const key = `${c.name.toLowerCase()}__${(c.source || '').toLowerCase()}`;
    const rawMonster = rawByKey.get(key) || rawByName.get(c.name.toLowerCase());
    const copyDef = (rawMonster && rawMonster._copy) || copyMap.get(key) || copyMap.get(c.name.toLowerCase());

    // Exact CR / Size / Type / Alignment / Passive resolution from raw 5eTools data
    if (rawMonster) {
      const resolvedCrVal = resolveRawField(rawMonster, 'cr');
      const resolvedCrStr = extractRawCr(resolvedCrVal);
      if (resolvedCrStr !== null) {
        if (String(c.cr) !== resolvedCrStr) {
          c.cr = resolvedCrStr;
          c.crNumeric = crToNumber(resolvedCrStr);
          c.xp = (rawMonster.xp !== undefined) ? rawMonster.xp : (CR_TO_XP[resolvedCrStr] || 0);
          crRepairedCount++;
        }
      } else {
        // Creature genuinely has NO CR in 5eTools (e.g. summoned spirits, Avatar of Death, Mighty Servant of Leuk-o)
        if (c.cr === '0' && c.xp === 10) {
          c.cr = '—';
          c.crNumeric = 0;
          c.xp = 0;
          crClearedNoCrCount++;
        }
      }

      if (rawMonster._copy) {
        if (!rawMonster.size) {
          const rSize = resolveRawField(rawMonster, 'size');
          const resolvedSize = Array.isArray(rSize) ? rSize[0] : rSize;
          if (resolvedSize && c.size !== resolvedSize) {
            c.size = resolvedSize;
            sizeRepairedCount++;
          }
        }
        if (!rawMonster.type) {
          const rType = resolveRawField(rawMonster, 'type');
          if (rType) {
            const parsed = parseRawType(rType);
            if (c.type !== parsed.type || JSON.stringify(c.typeTags) !== JSON.stringify(parsed.typeTags)) {
              c.type = parsed.type;
              c.typeTags = parsed.typeTags;
              typeRepairedCount++;
            }
          }
        }
        if (!rawMonster.alignment) {
          const rAlign = resolveRawField(rawMonster, 'alignment');
          if (rAlign) {
            const parsedAlign = parseRawAlignment(rAlign);
            if (c.alignment !== parsedAlign) {
              c.alignment = parsedAlign;
              alignmentRepairedCount++;
            }
          }
        }
        if (rawMonster.passive === undefined) {
          const rPassive = resolveRawField(rawMonster, 'passive');
          if (rPassive !== undefined && c.passivePerception !== rPassive) {
            c.passivePerception = rPassive;
            passiveRepairedCount++;
          }
        }
      }
    }

    if (copyDef) {
      // Chained copy resolution against normalized bestiary baseMap
      const visited = new Set();
      let currentCopy = copyDef;
      let finalBase = null;

      while (currentCopy && !visited.has(currentCopy.name.toLowerCase())) {
        visited.add(currentCopy.name.toLowerCase());
        const baseKey = `${currentCopy.name.toLowerCase()}__${(currentCopy.source || '').toLowerCase()}`;
        const candidate = baseMap.get(baseKey) || baseMap.get(currentCopy.name.toLowerCase());

        if (candidate && (candidate.hp !== 10 || candidate.ac !== 10 || (candidate.action && candidate.action.length > 0))) {
          finalBase = candidate;
          break;
        }

        const nextKey = `${currentCopy.name.toLowerCase()}__${(currentCopy.source || '').toLowerCase()}`;
        currentCopy = copyMap.get(nextKey) || copyMap.get(currentCopy.name.toLowerCase());
      }

      const base = finalBase;

      if (base) {
        if (c.hp === 10 && base.hp !== 10) {
          c.hp = base.hp;
          c.hpFormula = base.hpFormula;
        }
        if (c.ac === 10 && base.ac !== 10) {
          c.ac = base.ac;
          c.acText = base.acText;
        }
        if (c.speed && c.speed.walk === 0 && !c.speed.fly && !c.speed.swim && !c.speed.climb && !c.speed.burrow) {
          if (base.speed && (base.speed.walk > 0 || base.speed.fly > 0 || base.speed.swim > 0)) {
            c.speed = { ...base.speed };
          }
        }
        if (c.str === 10 && c.dex === 10 && c.con === 10 && c.int === 10 && c.wis === 10 && c.cha === 10) {
          c.str = base.str;
          c.dex = base.dex;
          c.con = base.con;
          c.int = base.int;
          c.wis = base.wis;
          c.cha = base.cha;
        }
        if (!hasActions && base.action && base.action.length > 0) {
          c.action = base.action.map(a => ({ name: a.name, entries: cleanEntries(a.entries) }));
        }
        if (!hasTraits && base.trait && base.trait.length > 0) {
          c.trait = base.trait.map(t => ({ name: t.name, entries: cleanEntries(t.entries) }));
        }
        if (!hasBonus && base.bonus && base.bonus.length > 0) {
          c.bonus = base.bonus.map(b => ({ name: b.name, entries: cleanEntries(b.entries) }));
        }
        if (!hasReactions && base.reaction && base.reaction.length > 0) {
          c.reaction = base.reaction.map(r => ({ name: r.name, entries: cleanEntries(r.entries) }));
        }
        if ((!c.legendary || c.legendary.length === 0) && base.legendary && base.legendary.length > 0) {
          c.legendary = base.legendary.map(l => ({ name: l.name, entries: cleanEntries(l.entries) }));
          if (!c.legendaryHeader && base.legendaryHeader) c.legendaryHeader = base.legendaryHeader;
          legendaryRepairedCount++;
        }
        if ((!c.mythic || c.mythic.length === 0) && base.mythic && base.mythic.length > 0) {
          c.mythic = base.mythic.map(m => ({ name: m.name, entries: cleanEntries(m.entries) }));
          if (!c.mythicHeader && base.mythicHeader) c.mythicHeader = base.mythicHeader;
        }
        if (!hasSpells && base.spellcasting && base.spellcasting.length > 0) {
          c.spellcasting = base.spellcasting;
        }
        if (c.senses === '—' && base.senses !== '—') c.senses = base.senses;
        if (c.languages === '—' && base.languages !== '—') c.languages = base.languages;
        if ((!c.immune || c.immune.length === 0) && base.immune && base.immune.length > 0) c.immune = [...base.immune];
        if ((!c.resist || c.resist.length === 0) && base.resist && base.resist.length > 0) c.resist = [...base.resist];
        if ((!c.vulnerable || c.vulnerable.length === 0) && base.vulnerable && base.vulnerable.length > 0) c.vulnerable = [...base.vulnerable];
        if ((!c.conditionImmune || c.conditionImmune.length === 0) && base.conditionImmune && base.conditionImmune.length > 0) c.conditionImmune = [...base.conditionImmune];
        if ((!c.save || Object.keys(c.save).length === 0) && base.save && Object.keys(base.save).length > 0) c.save = { ...base.save };
        if ((!c.skill || Object.keys(c.skill).length === 0) && base.skill && Object.keys(base.skill).length > 0) c.skill = { ...base.skill };
        if ((!c.environment || c.environment.length === 0) && base.environment && base.environment.length > 0) c.environment = [...base.environment];

        repairedCount++;
      }
    }

    // Sanitize entries
    ['action', 'bonus', 'reaction', 'legendary', 'mythic', 'trait'].forEach(prop => {
      if (Array.isArray(c[prop])) {
        c[prop] = c[prop].map(item => ({
          ...item,
          name: cleanTextString(item.name),
          entries: cleanEntries(item.entries)
        }));
      }
    });

    const updatedHasActions = c.action && c.action.length > 0;
    const updatedHasTraits = c.trait && c.trait.length > 0;
    const updatedHasBonus = c.bonus && c.bonus.length > 0;
    const updatedHasReactions = c.reaction && c.reaction.length > 0;
    const updatedHasSpells = c.spellcasting && c.spellcasting.length > 0;
    if (!updatedHasActions && !updatedHasTraits && !updatedHasBonus && !updatedHasReactions && !updatedHasSpells && c.hp === 10 && c.ac === 10) {
      prunedCount++;
      continue;
    }

    filteredCreatures.push(c);
  }

  console.log(`\n=== MASTER RESOLUTION SUMMARY ===`);
  console.log(`Repaired _copy statblocks: ${repairedCount}`);
  console.log(`CR & XP repaired: ${crRepairedCount}`);
  console.log(`No-CR creatures normalized ('0' -> '—'): ${crClearedNoCrCount}`);
  console.log(`Size repaired: ${sizeRepairedCount}`);
  console.log(`Type & Tags repaired: ${typeRepairedCount}`);
  console.log(`Alignment repaired: ${alignmentRepairedCount}`);
  console.log(`Passive Perception repaired: ${passiveRepairedCount}`);
  console.log(`Legendary actions repaired: ${legendaryRepairedCount}`);
  console.log(`Pruned empty stubs: ${prunedCount}`);
  console.log(`Writing ${filteredCreatures.length} creatures to bestiary.json...`);
  fs.writeFileSync(BESTIARY_PATH, JSON.stringify(filteredCreatures, null, 2), 'utf8');
  console.log('Master resolution finished successfully!');
}

masterResolve().catch(console.error);
