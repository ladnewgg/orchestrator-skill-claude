#!/usr/bin/env node
// Orchestrator doctor: checks that the tools, skills and MCP servers the agents are told to use are installed,
// and describes the machine (for the "machine constraints" of the briefs). Run by the top agent at the entry gate.
//   node .claude/orchestrator/doctor.mjs            table + install commands for what is missing
//   node .claude/orchestrator/doctor.mjs --json     the same as JSON (for an agent)
// Exit code: 1 if a required item is missing and `preflight.strict` is true (default), else 0.
// Detection reads local files only (PATH, ~/.claude.json, .mcp.json, installed plugins, skill folders): a
// claude.ai connector or a skill provided another way may be reported missing although it works. Say so to the user.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const home = os.homedir();
const claudeHome = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');

// What each item is, how to find it, how to install it. `source` of a skill can be overridden in
// `preflight.sources` of the project config (e.g. your own marketplace).
export const CATALOG = {
  coderabbit: {
    kind: 'cli',
    what: 'CodeRabbit CLI: AI review of a diff (checker, once per package)',
    bins: ['coderabbit', 'cr'],
    plugins: [/^coderabbit@/],
    install: ['curl -fsSL https://cli.coderabbit.ai/install.sh | sh', 'coderabbit auth login'],
  },
  aikido: {
    kind: 'plugin',
    what: 'Aikido: SAST, secrets, dependencies (checker, on every dev task)',
    plugins: [/^aikido@/],
    mcp: [/aikido/i],
    install: ['/plugin install aikido@claude-plugins-official   (inside Claude Code)', '/aikido:setup   (browser login, or a token on a headless machine)'],
  },
  playwright: {
    kind: 'mcp',
    what: 'Playwright MCP: screenshots and journeys (pm-frontend, review-lead, e2e-inspector)',
    mcp: [/playwright/i],
    install: ['claude mcp add --scope user playwright -- npx @playwright/mcp@latest'],
  },
  context7: {
    kind: 'mcp',
    what: 'context7 MCP: up-to-date library docs (PMs and devs)',
    mcp: [/context7/i],
    install: ['claude mcp add --scope user context7 -- npx -y @upstash/context7-mcp'],
  },
  supabase: { kind: 'mcp', what: 'Supabase MCP (pm-db, dev-sql, read-only)', mcp: [/supabase/i], install: ['see https://supabase.com/docs/guides/getting-started/mcp'] },
  neon: { kind: 'mcp', what: 'Neon MCP (pm-db, dev-sql, read-only)', mcp: [/neon/i], install: ['see https://neon.com/docs/ai/neon-mcp-server'] },
  stripe: { kind: 'mcp', what: 'Stripe MCP (pm-backend, test mode, read)', mcp: [/stripe/i], install: ['see https://docs.stripe.com/mcp'] },
  'design-taste-frontend': {
    kind: 'skill',
    what: 'taste skill: visual direction (pm-frontend)',
    install: ['/plugin marketplace add Leonxlnx/taste-skill', '/plugin install taste-skill@taste-skill'],
  },
  'ui-ux-pro-max': { kind: 'skill', what: 'UI/UX reference: palettes, fonts, guidelines (pm-frontend, dev-ui)' },
  'apple-design': { kind: 'skill', what: 'motion and interaction rules (dev-ui)' },
  impeccable: { kind: 'skill', what: 'critique and audit of an interface (pm-frontend, review-lead, auditor)' },
};

const SKILL_HINT = (name) => [
  `install the "${name}" skill at user level: ~/.claude/skills/${name}/SKILL.md, or through its plugin marketplace`,
  'a skill enabled on claude.ai (Settings → Capabilities → Skills) is synced to Claude Code under ~/.claude/skills/synced/',
  `tip: put its install command in "preflight.sources" of .claude/orchestrator.config.json so this doctor prints it`,
];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function which(bin) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const ext of exts) {
      const file = path.join(dir, bin + ext);
      try {
        if (fs.statSync(file).isFile()) return file;
      } catch {}
    }
  }
  return null;
}

function projectRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

function installedPlugins() {
  const data = readJson(path.join(claudeHome, 'plugins', 'installed_plugins.json'));
  const out = [];
  for (const [id, installs] of Object.entries(data?.plugins || {})) {
    for (const i of Array.isArray(installs) ? installs : [installs]) out.push({ id, path: i?.installPath || null });
  }
  return out;
}

function mcpServers(project, plugins) {
  const names = new Set();
  const add = (obj) => Object.keys(obj || {}).forEach((n) => names.add(n));
  const user = readJson(path.join(home, '.claude.json'));
  add(user?.mcpServers);
  add(user?.projects?.[project]?.mcpServers);
  add(readJson(path.join(project, '.mcp.json'))?.mcpServers);
  for (const p of plugins) {
    if (!p.path) continue;
    const m = readJson(path.join(p.path, '.mcp.json'));
    add(m?.mcpServers || m);
  }
  return [...names];
}

function skillNames(project, plugins) {
  const names = new Set();
  const scan = (dir, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      const file = path.join(dir, e.name, 'SKILL.md');
      if (fs.existsSync(file)) {
        names.add(e.name);
        const front = (fs.readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
        const n = (front.match(/^name:\s*["']?([\w:.-]+)/m) || [])[1];
        if (n) names.add(n.includes(':') ? n.slice(n.lastIndexOf(':') + 1) : n);
      } else if (depth > 0) scan(path.join(dir, e.name), depth - 1);
    }
  };
  scan(path.join(claudeHome, 'skills'), 2); // user skills + synced/<id>/<name>
  scan(path.join(project, '.claude', 'skills'), 1);
  for (const p of plugins) if (p.path) scan(path.join(p.path, 'skills'), 1);
  return names;
}

// Machine profile, for the briefs and for the parallelism suggested by install.mjs.
export function machineProfile(domains = []) {
  const ramGb = Math.round((os.totalmem() / 2 ** 30) * 10) / 10;
  const cores = os.cpus().length;
  const notes = [];
  if (ramGb < 8) notes.push(`low RAM (${ramGb} GB): one heavy command at a time, never two dev servers or browsers at once`);
  if (cores <= 4) notes.push(`${cores} CPU cores: builds, test suites and headless browsers are slow; budget the verification loops`);
  if (process.arch.startsWith('arm')) notes.push(`${process.arch}: some binaries (Docker images, scanners) may be missing or emulated`);
  if (domains.includes('frontend'))
    notes.push('headless browsers render WebGL/3D in software here (slow, can freeze the page): verify 2D first, cap 3D render checks');
  return {
    os: `${process.platform} ${process.arch}`,
    cores,
    ramGb,
    suggested: {
      heavySlots: ramGb < 8 ? 1 : ramGb < 16 ? 2 : 3,
      devsPerManager: cores >= 8 && ramGb >= 16 ? 4 : 3,
    },
    notes,
  };
}

export function diagnose(project = projectRoot()) {
  const config = readJson(path.join(project, '.claude', 'orchestrator.config.json')) || {};
  const pre = config.preflight || {};
  const domains = config.domains || ['frontend', 'backend', 'db'];
  const stack = config.stack || {};
  const optional = new Set(pre.optional || []);

  // Required by default: everything the agents are told to use for the active domains.
  const wanted = ['coderabbit', 'aikido', 'playwright', 'context7'];
  if (domains.includes('frontend')) wanted.push('design-taste-frontend', 'ui-ux-pro-max', 'apple-design', 'impeccable');
  if (domains.includes('db') && ['supabase', 'neon'].includes(stack.db)) wanted.push(stack.db);
  if (domains.includes('backend') && stack.payments === 'stripe') wanted.push('stripe');
  const house = config.houseSkills || {};
  const houseNames = [...new Set(['all', ...domains].flatMap((d) => house[d] || []))];
  for (const extra of pre.require || []) if (!wanted.includes(extra)) wanted.push(extra);

  const plugins = installedPlugins();
  const pluginIds = plugins.map((p) => p.id);
  const mcp = mcpServers(project, plugins);
  const skills = skillNames(project, plugins);

  const items = [];
  const check = (name, entry, house = false) => {
    let found = null;
    if (entry.bins) for (const b of entry.bins) found ||= which(b) && `bin ${b}`;
    if (!found && entry.plugins) found = pluginIds.find((id) => entry.plugins.some((r) => r.test(id))) || null;
    if (!found && entry.mcp) found = mcp.find((n) => entry.mcp.some((r) => r.test(n))) || null;
    if (!found && entry.kind === 'skill') found = skills.has(name) ? `skill ${name}` : null;
    const source = pre.sources?.[name];
    items.push({
      name,
      kind: entry.kind,
      what: house ? 'house skill (config houseSkills)' : entry.what,
      status: found ? 'ok' : 'missing',
      found,
      required: !optional.has(name),
      install: found ? [] : source ? [].concat(source) : entry.install || SKILL_HINT(name),
    });
  };
  for (const name of wanted) check(name, CATALOG[name] || { kind: 'skill', what: 'required by preflight.require' });
  for (const name of houseNames) check(name, { kind: 'skill' }, true);

  const missing = items.filter((i) => i.status === 'missing' && i.required);
  return { project, items, missing: missing.map((i) => i.name), strict: pre.strict !== false, machine: machineProfile(domains) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const report = diagnose();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('Orchestrator doctor\n');
    for (const i of report.items) {
      const mark = i.status === 'ok' ? 'OK     ' : i.required ? 'MISSING' : 'missing';
      console.log(`${mark}  ${i.name.padEnd(22)} ${i.kind.padEnd(6)} ${i.found ? `(${i.found})` : i.what}`);
    }
    const todo = report.items.filter((i) => i.status === 'missing');
    if (todo.length) {
      console.log('\nTo install:');
      for (const i of todo) {
        console.log(`  ${i.name}${i.required ? '' : ' (optional)'}`);
        for (const line of i.install) console.log(`    ${line}`);
      }
      console.log('\nDetection only reads local files: a claude.ai connector or a skill provided another way may show as missing.');
      console.log('To silence an item on purpose, add it to "preflight.optional" in .claude/orchestrator.config.json.');
    }
    const m = report.machine;
    console.log(`\nMachine: ${m.os}, ${m.cores} cores, ${m.ramGb} GB RAM. Suggested: heavySlots ${m.suggested.heavySlots}, devsPerManager ${m.suggested.devsPerManager}.`);
    for (const n of m.notes) console.log(`  - ${n}`);
    console.log(report.missing.length ? `\n${report.missing.length} required item(s) missing: ${report.missing.join(', ')}.` : '\nEverything required is installed.');
  }
  process.exit(report.missing.length && report.strict ? 1 : 0);
}
