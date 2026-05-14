import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_PROJECT_ID = 'badminton-tournament-3f47a';

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function readEnvFileValue(name) {
  if (!existsSync('.env')) return undefined;

  const lines = readFileSync('.env', 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    if (key !== name) continue;

    return trimmed.slice(separatorIndex + 1).trim().replace(/^['"]|['"]$/g, '');
  }

  return undefined;
}

function databaseInstanceFromUrl(databaseUrl) {
  if (!databaseUrl) return undefined;

  try {
    return new URL(databaseUrl).hostname.split('.')[0];
  } catch {
    return undefined;
  }
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

function parseJsonObjects(text) {
  const objects = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        objects.push(text.slice(start, index + 1));
        start = -1;
      }
    }
  }

  return objects.map((candidate) => {
    try {
      return JSON.parse(candidate);
    } catch {
      return undefined;
    }
  }).filter(Boolean);
}

const firebaseJson = readJson('firebase.json');
const localRulesPath = firebaseJson.database?.rules || 'database.rules.json';
const localRules = readJson(localRulesPath);
const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || DEFAULT_PROJECT_ID;
const databaseInstance = process.env.FIREBASE_DATABASE_INSTANCE
  || databaseInstanceFromUrl(process.env.FIREBASE_DATABASE_URL)
  || databaseInstanceFromUrl(readEnvFileValue('VITE_FIREBASE_DATABASE_URL'));

if (!databaseInstance) {
  console.error('Could not determine Firebase Realtime Database instance.');
  console.error('Set FIREBASE_DATABASE_INSTANCE or VITE_FIREBASE_DATABASE_URL.');
  process.exit(1);
}

const firebaseBinary = process.platform === 'win32' ? 'firebase.cmd' : 'firebase';
const localFirebaseBinary = path.join('node_modules', '.bin', firebaseBinary);
const command = existsSync(localFirebaseBinary) ? localFirebaseBinary : firebaseBinary;
const args = [
  'database:get',
  '/.settings/rules',
  '--project',
  projectId,
  '--instance',
  databaseInstance,
  '--json',
];

if (process.env.FIREBASE_TOKEN) {
  args.push('--token', process.env.FIREBASE_TOKEN);
}

const result = spawnSync(command, args, {
  encoding: 'utf8',
  env: {
    ...process.env,
    NO_COLOR: '1',
  },
});

if (result.status !== 0) {
  console.error('Failed to read deployed Firebase database rules.');
  if (result.stdout) console.error(result.stdout.trim());
  if (result.stderr) console.error(result.stderr.trim());
  process.exit(result.status || 1);
}

const parsedObjects = parseJsonObjects(result.stdout);
const liveRules = parsedObjects.find((candidate) => candidate.rules);

if (!liveRules) {
  console.error('Firebase CLI did not return a rules document.');
  console.error(result.stdout.trim());
  process.exit(1);
}

if (stableStringify(localRules) !== stableStringify(liveRules)) {
  console.error('Live Firebase database rules do not match local database.rules.json.');
  console.error(`Project: ${projectId}`);
  console.error(`Instance: ${databaseInstance}`);
  console.error('Run: npm run test:rules && firebase deploy --only database --project ' + projectId);
  process.exit(1);
}

console.log(`Live Firebase database rules match ${localRulesPath} for ${projectId}/${databaseInstance}.`);
