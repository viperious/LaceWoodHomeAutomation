#!/usr/bin/env node
// Sets which Home Assistant entities are exposed to Alexa (Home Assistant
// Cloud) from a list kept in a file, so the list can be redone at any time.
//
//   node scripts/alexa-expose.mjs              preview only, changes nothing
//   node scripts/alexa-expose.mjs --apply      make Home Assistant match the list
//
//   node scripts/alexa-expose.mjs --leftovers-only [--apply]
//       Ignore the list. Only un-expose entries whose entity no longer exists
//       in Home Assistant (no entity registry entry and no current state).
//       Unavailable and disabled entities still exist and are left alone.
//   node scripts/alexa-expose.mjs --restore <file> [--apply]
//       Ignore the list. Expose again whatever the saved file had exposed.
//
// Options:
//   --list <file>   the list (default: homeassistant/alexa-exposed.txt)
//   --env <file>    file holding HA_URL and HA_TOKEN (default: the nearest
//                   .env at or above this repo; real environment variables win)
//   --assistant <id>  default cloud.alexa
//   --save <file>   write the current exposure settings (all assistants) to
//                   this file before doing anything else, for --restore
//
// The list has one entity id per line. Blank lines and anything after "#" are
// ignored. With --apply, every entity in the list is exposed and every other
// entity is un-exposed. Needs Node 22 or later; installs nothing.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const opts = { apply: false, list: join(repoRoot, 'homeassistant', 'alexa-exposed.txt'), env: null, assistant: 'cloud.alexa', leftoversOnly: false, save: null, restore: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') opts.apply = true;
    else if (a === '--list') opts.list = resolve(argv[++i]);
    else if (a === '--env') opts.env = resolve(argv[++i]);
    else if (a === '--assistant') opts.assistant = argv[++i];
    else if (a === '--leftovers-only') opts.leftoversOnly = true;
    else if (a === '--save') opts.save = resolve(argv[++i]);
    else if (a === '--restore') opts.restore = resolve(argv[++i]);
    else if (a === '--help' || a === '-h') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 25).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
    else fail(`Unknown option: ${a}`);
  }
  if (opts.leftoversOnly && opts.restore) fail('Use --leftovers-only or --restore, not both.');
  return opts;
}

function fail(msg) { console.error(msg); process.exit(1); }

function findEnvFile() {
  for (let dir = repoRoot; ; dir = dirname(dir)) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) return candidate;
    if (dirname(dir) === dir) return null;
  }
}

function loadSettings(envPath) {
  const fromFile = {};
  const file = envPath ?? findEnvFile();
  if (file) {
    if (!existsSync(file)) fail(`No such file: ${file}`);
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      if (line.trimStart().startsWith('#') || !line.includes('=')) continue;
      const i = line.indexOf('=');
      fromFile[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  const url = process.env.HA_URL || fromFile.HA_URL;
  const token = process.env.HA_TOKEN || fromFile.HA_TOKEN;
  if (!url || !token) fail('HA_URL and HA_TOKEN are needed, as environment variables or in a .env file (see --env).');
  return { url, token };
}

function readList(path) {
  if (!existsSync(path)) fail(`List file not found: ${path}`);
  const ids = [];
  const bad = [];
  readFileSync(path, 'utf8').split(/\r?\n/).forEach((raw, n) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    if (/^[a-z0-9_]+\.[a-z0-9_]+$/.test(line)) ids.push(line);
    else bad.push(`line ${n + 1}: ${line}`);
  });
  if (bad.length) fail(`These lines in ${path} are not entity ids:\n  ${bad.join('\n  ')}`);
  return [...new Set(ids)];
}

function connect({ url, token }) {
  return new Promise((ready, reject) => {
    const ws = new WebSocket(url.replace(/^http/, 'ws').replace(/\/$/, '') + '/api/websocket');
    const pending = new Map();
    let nextId = 1;
    const call = (type, extra = {}) => new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej, type });
      ws.send(JSON.stringify({ id, type, ...extra }));
    });
    ws.onerror = () => reject(new Error(`Could not reach Home Assistant at ${url}`));
    ws.onclose = () => { for (const p of pending.values()) p.rej(new Error('Connection closed')); };
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (msg.type === 'auth_invalid') reject(new Error('Home Assistant rejected the token.'));
      else if (msg.type === 'auth_ok') ready({ call, close: () => ws.close(), version: msg.ha_version });
      else if (msg.type === 'result') {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (!p) return;
        if (msg.success) p.res(msg.result);
        else p.rej(new Error(`${p.type}: ${msg.error?.message ?? 'failed'}`));
      }
    };
  });
}

async function readState(ha, assistant) {
  const [expose, registry, states, exposeNew, config] = await Promise.all([
    ha.call('homeassistant/expose_entity/list'),
    ha.call('config/entity_registry/list'),
    ha.call('get_states'),
    ha.call('homeassistant/expose_new_entities/get', { assistant }).catch(() => null),
    ha.call('get_config'),
  ]);
  const exposed = new Set(Object.entries(expose.exposed_entities).filter(([, v]) => v[assistant] === true).map(([id]) => id));
  return {
    raw: expose.exposed_entities,
    haState: config.state,
    exposed,
    registry: new Map(registry.map(e => [e.entity_id, e])),
    states: new Map(states.map(s => [s.entity_id, s])),
    exposeNew: exposeNew?.expose_new ?? null,
  };
}

function section(title, ids, describe) {
  console.log(`\n${title}: ${ids.length}`);
  for (const id of ids) console.log(`  ${id}${describe ? describe(id) : ''}`);
}

const opts = parseArgs(process.argv.slice(2));
const listMode = !opts.leftoversOnly && !opts.restore;
const wanted = listMode ? readList(opts.list) : [];
const ha = await connect(loadSettings(opts.env)).catch(e => fail(e.message));

const send = async (ids, should_expose) => {
  for (let i = 0; i < ids.length; i += 100) {
    await ha.call('homeassistant/expose_entity', { assistants: [opts.assistant], entity_ids: ids.slice(i, i + 100), should_expose });
  }
};

try {
  const now = await readState(ha, opts.assistant);
  const exists = id => now.registry.has(id) || now.states.has(id);
  const label = id => {
    const name = now.states.get(id)?.attributes?.friendly_name ?? now.registry.get(id)?.name ?? now.registry.get(id)?.original_name;
    return name ? `  (${name})` : '';
  };

  console.log(`Home Assistant ${ha.version}, assistant ${opts.assistant}`);

  if (opts.save) {
    if (existsSync(opts.save)) fail(`Will not overwrite ${opts.save}`);
    mkdirSync(dirname(opts.save), { recursive: true });
    writeFileSync(opts.save, JSON.stringify({
      saved_at: new Date().toISOString(),
      ha_version: ha.version,
      note: 'Result of homeassistant/expose_entity/list. Restore with: node scripts/alexa-expose.mjs --restore <this file> --apply',
      exposed_entities: now.raw,
    }, null, 2) + '\n');
    console.log(`Saved current exposure settings to ${opts.save} (${Object.keys(now.raw).length} entries, ${now.exposed.size} exposed to ${opts.assistant}).`);
  }

  if (opts.leftoversOnly) {
    if (now.haState !== 'RUNNING') fail(`Home Assistant is "${now.haState}", not fully started, so its entity list may be incomplete. Try again later.`);
    const leftovers = [...now.exposed].filter(id => !exists(id)).sort();
    const real = [...now.exposed].filter(exists).sort();
    const realDisabled = real.filter(id => now.registry.get(id)?.disabled_by);
    const realUnavailable = real.filter(id => now.states.get(id)?.state === 'unavailable');
    console.log(`Leftovers only: the list file is ignored.`);
    console.log(`Exposed now: ${now.exposed.size}.  Real entities (untouched): ${real.length}.  Leftovers: ${leftovers.length}.`);
    console.log(`Of the real ones, ${realDisabled.length} are disabled and ${realUnavailable.length} are unavailable right now; they stay exposed.`);
    section('Would be un-exposed, leftovers of entities that no longer exist', leftovers);
    if (!opts.apply) {
      console.log('\nPreview only. Nothing was changed. Run again with --apply to make these changes.');
    } else if (!leftovers.length) {
      console.log('\nNothing to change.');
    } else {
      const stray = leftovers.filter(exists);
      if (stray.length) fail(`Refusing: these exist in Home Assistant: ${stray.join(', ')}`);
      await send(leftovers, false);
      const after = await readState(ha, opts.assistant);
      const stillOn = leftovers.filter(id => after.exposed.has(id));
      const lost = real.filter(id => !after.exposed.has(id));
      console.log(`\nApplied: un-exposed ${leftovers.length - stillOn.length} leftovers. Exposed now: ${after.exposed.size}.`);
      if (stillOn.length) { section('Did not take effect', stillOn); process.exitCode = 1; }
      if (lost.length) { section('Real entities that are no longer exposed (unexpected)', lost, label); process.exitCode = 1; }
    }
  } else if (opts.restore) {
    if (!existsSync(opts.restore)) fail(`No such file: ${opts.restore}`);
    const saved = JSON.parse(readFileSync(opts.restore, 'utf8')).exposed_entities;
    const toExpose = Object.entries(saved).filter(([id, v]) => v[opts.assistant] === true && !now.exposed.has(id)).map(([id]) => id).sort();
    console.log(`Restore from ${opts.restore}. Exposed now: ${now.exposed.size}.`);
    section('Would be exposed again', toExpose, label);
    if (!opts.apply) console.log('\nPreview only. Nothing was changed. Run again with --apply to make these changes.');
    else {
      await send(toExpose, true);
      const after = await readState(ha, opts.assistant);
      const wrong = toExpose.filter(id => !after.exposed.has(id));
      console.log(`\nApplied: exposed ${toExpose.length - wrong.length}. Exposed now: ${after.exposed.size}.`);
      if (wrong.length) { section('Did not take effect', wrong); process.exitCode = 1; }
    }
  } else {
  const missing = wanted.filter(id => !exists(id));
  const usable = wanted.filter(exists);
  const wantedSet = new Set(usable);
  const toExpose = usable.filter(id => !now.exposed.has(id)).sort();
  const toRemove = [...now.exposed].filter(id => !wantedSet.has(id)).sort();
  const removeLive = toRemove.filter(exists);
  const removeStale = toRemove.filter(id => !exists(id));
  const unchanged = usable.filter(id => now.exposed.has(id));
  const disabled = usable.filter(id => now.registry.get(id)?.disabled_by);
  const unavailable = usable.filter(id => now.states.get(id)?.state === 'unavailable');

  console.log(`List: ${opts.list} (${wanted.length} entities)`);
  console.log(`Exposed now: ${now.exposed.size}.  After applying: ${usable.length}.`);
  console.log(`Stay exposed: ${unchanged.length}`);
  section('Would be exposed (in the list, not exposed now)', toExpose, label);
  section('Would be un-exposed (exposed now, not in the list)', removeLive, label);
  section('Would be un-exposed, leftovers of entities that no longer exist', removeStale);
  if (missing.length) section('In the list but not in Home Assistant (skipped)', missing);
  if (disabled.length) section('In the list but disabled in Home Assistant', disabled, label);
  if (unavailable.length) section('In the list but unavailable right now', unavailable, label);
  if (now.exposeNew) console.log('\nNote: "expose new entities" is ON for this assistant, so new devices will keep adding themselves. This script does not change that setting.');

  if (!opts.apply) {
    console.log('\nPreview only. Nothing was changed. Run again with --apply to make these changes.');
  } else if (!toExpose.length && !toRemove.length) {
    console.log('\nNothing to change.');
  } else {
    await send(toExpose, true);
    await send(toRemove, false);
    const after = await readState(ha, opts.assistant);
    const wrong = [...toExpose.filter(id => !after.exposed.has(id)), ...toRemove.filter(id => after.exposed.has(id))];
    console.log(`\nApplied: exposed ${toExpose.length}, un-exposed ${toRemove.length}. Exposed now: ${after.exposed.size}.`);
    if (wrong.length) { section('Did not take effect', wrong); process.exitCode = 1; }
  }
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  ha.close();
}
