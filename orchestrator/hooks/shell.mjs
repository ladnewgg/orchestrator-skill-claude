// Minimal shell splitter for guard.mjs (Bash, best effort for PowerShell).
// Goal: judge what a command RUNS, not the text it carries. `cat > BRIEF.md <<'EOF' … git add -A … EOF`
// or `git commit -m "never git add -A"` run no `git add`, while `bash -c "git add -A"`, `eval …`,
// `$(…)`, backticks and a heredoc fed to a shell do. Not a full parser: when in doubt it keeps text
// visible (a false positive costs a retry, a false negative lets a destructive command through).

const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'pwsh', 'powershell']);
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'nohup', 'time', 'nice', 'builtin', 'xargs', 'npx', 'pnpm', 'bunx']);

// Returns { segments: [{ text, words, nested }], ok } where `text` is the visible text of one simple
// command (quoted words with whitespace replaced by a placeholder) and `nested` lists command strings
// that this segment executes (substitutions, -c strings, eval, heredocs fed to a shell).
export function split(cmd) {
  const s = String(cmd || '');
  const segments = [];
  let words = []; // { text, quoted }
  let word = null;
  let nested = [];
  let heredocs = []; // pending { delim, dash }
  let ok = true;
  let i = 0;
  let lineStart = 0; // index in `segments` of the first segment of the current line

  const startWord = () => {
    if (!word) word = { text: '', quoted: false, hasSpace: false };
  };
  const endWord = () => {
    if (word) words.push(word);
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (words.length || nested.length) segments.push(finish(words, nested));
    words = [];
    nested = [];
  };

  // Reads $( … ) starting at index of "$(", returns [inner, nextIndex].
  const readParen = (from) => {
    let depth = 0;
    let j = from + 1;
    let q = null;
    for (; j < s.length; j++) {
      const c = s[j];
      if (q) {
        if (c === '\\' && q === '"') j++;
        else if (c === q) q = null;
        continue;
      }
      if (c === "'" || c === '"') q = c;
      else if (c === '\\') j++;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) return [s.slice(from + 2, j), j + 1];
    }
    ok = false;
    return [s.slice(from + 2), s.length];
  };
  const readBacktick = (from) => {
    const end = s.indexOf('`', from + 1);
    if (end < 0) {
      ok = false;
      return [s.slice(from + 1), s.length];
    }
    return [s.slice(from + 1, end), end + 1];
  };

  while (i < s.length) {
    const c = s[i];

    if (c === '\n') {
      endSegment();
      i++;
      // Heredoc bodies start on the next line. A body runs if any command of its line is a shell
      // reading stdin (`bash <<EOF`, `cat <<EOF | sh`); otherwise it is data.
      const toShell = segments.slice(lineStart).some((g) => g.shellStdin);
      for (const h of heredocs) {
        const lines = [];
        while (i <= s.length) {
          const nl = s.indexOf('\n', i);
          const line = s.slice(i, nl < 0 ? s.length : nl);
          i = nl < 0 ? s.length + 1 : nl + 1;
          if ((h.dash ? line.replace(/^\t+/, '') : line) === h.delim) break;
          lines.push(line);
          if (nl < 0) {
            ok = false;
            break;
          }
        }
        if (toShell) segments.push(finish([], [lines.join('\n')]));
      }
      heredocs = [];
      lineStart = segments.length;
      i = Math.min(i, s.length);
      continue;
    }
    if (c === ' ' || c === '\t') {
      endWord();
      i++;
      continue;
    }
    if (c === '#' && !word) {
      const nl = s.indexOf('\n', i);
      i = nl < 0 ? s.length : nl;
      continue;
    }
    if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || c === '{' && !word || c === '}' && !word) {
      endSegment();
      i++;
      continue;
    }
    if (c === '<' && s[i + 1] === '<' && s[i + 2] !== '<') {
      // heredoc: <<[-] ['"]?DELIM['"]?
      const m = /^<<(-?)\s*(['"]?)([\w.-]+)\2/.exec(s.slice(i));
      if (m) {
        endWord();
        heredocs.push({ dash: m[1] === '-', delim: m[3] });
        i += m[0].length;
        continue;
      }
    }
    if (c === '\\') {
      startWord();
      word.text += s[i + 1] ?? '';
      i += 2;
      continue;
    }
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) ok = false;
      const content = s.slice(i + 1, end < 0 ? s.length : end);
      startWord();
      word.text += content;
      word.quoted = true;
      if (/\s/.test(content)) word.hasSpace = true;
      i = end < 0 ? s.length : end + 1;
      continue;
    }
    if (c === '"') {
      startWord();
      word.quoted = true;
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === '\\') {
          word.text += s[j + 1] ?? '';
          j++;
        } else if (s[j] === '$' && s[j + 1] === '(') {
          const [inner, next] = readParen(j);
          nested.push(inner);
          word.text += '$()';
          j = next - 1;
        } else if (s[j] === '`') {
          const [inner, next] = readBacktick(j);
          nested.push(inner);
          j = next - 1;
        } else {
          if (/\s/.test(s[j])) word.hasSpace = true;
          word.text += s[j];
        }
      }
      if (j >= s.length) ok = false;
      i = j + 1;
      continue;
    }
    if (c === '$' && s[i + 1] === '(') {
      const [inner, next] = readParen(i);
      nested.push(inner);
      startWord();
      word.text += '$()';
      i = next;
      continue;
    }
    if (c === '`') {
      const [inner, next] = readBacktick(i);
      nested.push(inner);
      i = next;
      continue;
    }
    startWord();
    word.text += c;
    i++;
  }
  endSegment();
  if (heredocs.length) ok = false; // heredoc never closed
  return { segments, ok };
}

function headIndex(words) {
  let k = 0;
  while (k < words.length) {
    const t = words[k].text;
    if (/^[A-Za-z_]\w*=/.test(t) && !words[k].quoted) k++;
    else if (WRAPPERS.has(t)) k++;
    else if (k > 0 && WRAPPERS.has(words[k - 1].text) && t.startsWith('-')) k++;
    else break;
  }
  return k;
}

function finish(words, nested) {
  const k = headIndex(words);
  const head = words[k] ? words[k].text.split('/').pop() : '';
  const run = [...nested];
  let shellStdin = false;
  // bash -c "…", sh -lc '…': the string runs. A shell without -c runs its stdin.
  if (SHELLS.has(head)) {
    shellStdin = true;
    for (let j = k + 1; j < words.length; j++) {
      if (/^-\w*c$/.test(words[j].text) && words[j + 1]) {
        run.push(words[j + 1].text);
        shellStdin = false;
        break;
      }
      if (/^-(Command|c)$/i.test(words[j].text) && words[j + 1]) {
        run.push(words.slice(j + 1).map((w) => w.text).join(' '));
        shellStdin = false;
        break;
      }
      if (!words[j].text.startsWith('-')) {
        shellStdin = false; // bash script.sh: runs a file, not stdin
        break;
      }
    }
  }
  // eval "…": all its arguments run.
  if (head === 'eval') run.push(words.slice(k + 1).map((w) => w.text).join(' '));
  // A quoted word with whitespace is data (a message, a brief, a pattern): hidden. A quoted word
  // without whitespace is still an argument ("-A", ".env"): kept.
  const text = words.map((w) => (w.quoted && w.hasSpace ? '"…"' : w.text)).join(' ');
  return { text, head, nested: run, shellStdin };
}

// Every simple command that `cmd` runs, as visible text, nested commands included (depth-limited).
export function commands(cmd, depth = 0) {
  if (depth > 4) return [String(cmd)];
  const { segments, ok } = split(cmd);
  if (!ok) return [String(cmd)]; // unbalanced quotes or heredoc: judge the raw text, as before
  const out = [];
  for (const seg of segments) {
    if (seg.text) out.push(seg.text);
    for (const n of seg.nested) out.push(...commands(n, depth + 1));
  }
  return out;
}
