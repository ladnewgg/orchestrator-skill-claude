#!/usr/bin/env node
// One worktree per package, cross-platform.
//   node .claude/orchestrator/worktree.mjs add <package> <branch> [base] [--link-node-modules]
//   node .claude/orchestrator/worktree.mjs remove <package>
//   node .claude/orchestrator/worktree.mjs list
// Worktrees live in <root>/.claude/worktrees/<package>. No environment file is copied.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function mainRoot() {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], process.cwd());
  return path.dirname(common);
}

function config(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, '.claude', 'orchestrator.config.json'), 'utf8'));
  } catch {
    return {};
  }
}

function checkPackage(name) {
  if (!/^[a-zA-Z0-9][\w-]{0,63}$/.test(name || '')) {
    console.error(`Invalid package name: "${name}" (letters, digits, - and _).`);
    process.exit(64);
  }
}

const [action, ...rest] = process.argv.slice(2);
const options = rest.filter((a) => a.startsWith('--'));
const positional = rest.filter((a) => !a.startsWith('--'));
const root = mainRoot();
const wtDir = path.join(root, '.claude', 'worktrees');

try {
  if (action === 'add') {
    const [pkg, branch, baseArg] = positional;
    checkPackage(pkg);
    if (!branch) throw new Error('missing branch.');
    const base = baseArg || config(root).baseBranch || 'main';
    const target = path.join(wtDir, pkg);
    if (fs.existsSync(target)) throw new Error(`worktree ${target} already exists.`);
    fs.mkdirSync(wtDir, { recursive: true });
    let branchExists = true;
    try {
      git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], root);
    } catch {
      branchExists = false;
    }
    if (branchExists) git(['worktree', 'add', target, branch], root);
    else git(['worktree', 'add', '-b', branch, target, base], root);

    if (options.includes('--link-node-modules')) {
      const source = path.join(root, 'node_modules');
      if (fs.existsSync(source)) {
        fs.symlinkSync(source, path.join(target, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
      }
    }
    console.log(target);
  } else if (action === 'remove') {
    const [pkg] = positional;
    checkPackage(pkg);
    const target = path.join(wtDir, pkg);
    const link = path.join(target, 'node_modules');
    try {
      if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
    } catch {
      /* no link */
    }
    git(['worktree', 'remove', target], root);
    console.log(`removed: ${target}`);
  } else if (action === 'list') {
    console.log(git(['worktree', 'list'], root));
  } else {
    console.error('Usage: worktree.mjs add <package> <branch> [base] [--link-node-modules] | remove <package> | list');
    process.exit(64);
  }
} catch (e) {
  console.error(`[worktree] ${e.stderr?.toString().trim() || e.message}`);
  console.error('If the worktree has uncommitted changes, commit them or ask the human: no --force.');
  process.exit(1);
}
