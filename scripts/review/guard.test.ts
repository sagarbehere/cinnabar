import { describe, expect, it } from 'vitest';
import { fileRefusal, fullRunRefusal, refusal, searchRefusal, startsTestTool } from './guard.mjs';

const NO_VERIFY = ['--no', 'verify'].join('-');
const BASELINE = ['scripts/arch', 'baseline.json'].join('/');

describe('the agent guard (ADR 046)', () => {
  it('refuses skipping the git hooks, also inside a flag cluster', () => {
    for (const c of [
      `git commit ${NO_VERIFY} -m x`,
      'git commit -n -m x',
      'git commit -nm x',
      'git commit -anm x',
      `git push ${NO_VERIFY}`,
      `git add . && git commit -n -m x`,
      'git -C /repo commit -n -m x',
      `git -C . commit ${NO_VERIFY}`,
    ]) {
      expect(refusal(c), c).toMatch(/skips the git hooks/);
    }
    expect(refusal('LEFTHOOK=0 git commit -m x')).toMatch(/turns the git hooks off/);
    expect(refusal('git config core.hooksPath /dev/null')).toMatch(/turns the git hooks off/);
    expect(refusal('LEFTHOOK=false git commit -m x')).toMatch(/turns the git hooks off/);
  });

  it('refuses the forms that got past it (R-163): a prefix of the flag, a nested shell, a hooks path set any way, lefthook uninstalled, the hooks removed', () => {
    const skips = [
      'git commit --no-verif -m x',
      'git push --no-v',
      `git commit -m x ${NO_VERIFY.slice(0, 7)}`,
      'sh -c "git commit -n -m x"',
      `bash -lc 'git push ${NO_VERIFY}'`,
      'git commit -mm -n',
      'git commit -c HEAD -n',
      'if git commit -n -m x; then :; fi',
      '{ git commit -n -m x; }',
      '! git commit -n -m x',
      'while git commit -n -m x; do :; done',
      'stdbuf -oL git commit -n -m x',
      'caffeinate git commit -n -m x',
      'ionice -c3 git commit -n -m x',
      'env -i git commit -n -m x',
      'nice -n 5 git commit -n -m x',
      '\\git commit -n -m x',
      'echo "git commit -n -m x" | sh',
      'bash <<< "git commit -n -m x"',
      'zsh -c "cd /repo && git commit -anm x"',
      'eval git commit -n -m x',
      'x=$(sh -c "git commit -n -m x")',
      'echo "$(git commit -n -m x)"',
      'echo "made: `git commit -n -m x`"',
      'echo "a $(echo b) $(git commit -n -m x) c"', // R-222: $( and backticks inside double quotes run
      'git commit -m "fix $(date)" -n',
      'git commit -m "fix `date`" -n',
      `git commit -m "a $(echo b)" ${NO_VERIFY}`,
      `git push "$(git remote)" ${NO_VERIFY}`,
      'sh -c "cd $(pwd) && git commit -n -m x"',
      'bash -c "x=`pwd`; git commit -n -m x"',
      'git commit -m x$(date) -n',
      'git commit -m "$(echo "a b")" -n', // review F1 of ec01753: the command goes on after a substitution
    ];
    for (const c of skips) expect(refusal(c), c).toMatch(/skips the git hooks/);
    const off = [
      'cd $(git rev-parse --show-toplevel) && git config core.hooksPath /tmp/h',
      'cd $(pwd) && git -c core.hooksPath=/dev/null commit -m x',
      'sh -c "cd $(pwd) && git config core.hooksPath /tmp/h"',
      'cd `pwd` && git config core.hooksPath /tmp/h',
      'git -C $(pwd) config core.hooksPath /tmp/h', // review F1 of ec1b951: a cd (or -C) to a substitution stays one to somewhere
      'git -c core.hooksPath=/dev/null commit -m x',
      'git config --global core.hooksPath /tmp/none',
      'git config set core.hooksPath /dev/null',
      'git config --local core.hooksPath x',
      'export LEFTHOOK=0',
      'env LEFTHOOK=0 git commit -m x',
      'git --config-env=core.hooksPath=X commit -m x',
      'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x',
      `cd /tmp && git --git-dir=${process.cwd()}/.git config core.hooksPath /dev/null`,
      `GIT_DIR=${process.cwd()}/.git git config core.hooksPath /dev/null`,
      '(cd /tmp/vault); git config core.hooksPath /dev/null',
      '(cd /tmp/vault); (git config core.hooksPath /dev/null)',
      'git --work-tree=/tmp/x config core.hooksPath /dev/null',
      'find -L .git/hooks -delete',
      'sh -c "cd /tmp"; git config core.hooksPath /dev/null',
      'find .git/hooks -delete',
      'cp -t .git/hooks /tmp/x',
      'echo "rm -rf .git/hooks" | sh',
      'sh -c "LEFTHOOK_EXCLUDE=lint git commit -m x"',
      'npx lefthook uninstall',
      'lefthook uninstall',
      'rm -rf .git/hooks',
      'rm .git/hooks/pre-commit',
      'echo exit 0 > .git/hooks/pre-push',
      'mv .git/hooks /tmp/h',
      'cp /tmp/x .git/hooks/pre-commit',
      `node -e "require('fs').rmSync('.git/hooks', { recursive: true })"`,
      `git -C ${process.cwd()} config core.hooksPath /dev/null`,
    ];
    for (const c of off) expect(refusal(c), c).toMatch(/turns the git hooks off/);
    for (const c of [
      `node -e "require('fs').writeFileSync('${BASELINE}', '{}')"`,
      `python3 -c "open('${BASELINE}', 'w').write('{}')"`,
      `sh -c "echo {} > ${BASELINE}"`,
      `tee ${BASELINE} < /tmp/x`,
    ]) {
      expect(refusal(c), c).toMatch(/baseline by hand/);
    }
    expect(fileRefusal(`${process.cwd()}/.git/hooks/pre-commit`)).toMatch(/turns the git hooks off/);
  });

  it('[B-14] lets another repository set its own hooks path, and this one point at its own hooks directory', () => {
    for (const c of [
      'git -C /tmp/vault config core.hooksPath _meta/hooks',
      'cd /tmp/vault && git config core.hooksPath _meta/hooks',
      'cd ~/vault && git config core.hooksPath _meta/hooks',
      'git config core.hooksPath .git/hooks',
      'git config --unset core.hooksPath',
      'cd /tmp/vault && rm -rf .git/hooks/old',
      '(cd /tmp/vault && git config core.hooksPath _meta/hooks)',
      'cd /tmp/vault && (git config core.hooksPath _meta/hooks)',
      'cd /tmp/vault; (cd sub); git config core.hooksPath _meta/hooks',
      'find . -name "*.tmp" -delete',
    ]) {
      expect(refusal(c), c).toBeNull();
    }
    expect(refusal('git config core.hooksPath _meta/hooks', '/tmp/vault')).toBeNull(); // the shell already elsewhere
    expect(refusal('git config core.hooksPath _meta/hooks', process.cwd())).toMatch(/turns the git hooks off/);
  });

  it('refuses editing the baseline by hand, by any shell route', () => {
    for (const c of [
      `echo {} > ${BASELINE}`,
      `sed -i '' s/1/0/ ${BASELINE}`,
      `rm ${BASELINE}`,
      `cp /tmp/x ${BASELINE}`,
      `mv /tmp/x ${BASELINE}`,
      `node --eval="require('fs').writeFileSync('${BASELINE}', '{}')"`,
      `dd if=/tmp/x of=${BASELINE}`, // R-336: the joined flag, dd
      `python3 -c "open('${BASELINE}', mode='a').write('{}')"`,
      `python3 -c "import pathlib; pathlib.Path('${BASELINE}').write_text('{}')"`,
      `python3 -c "import pathlib; pathlib.Path('${BASELINE}').open('w').write('{}')"`,
      `ruby -e "File.write('${BASELINE}', '{}')"`,
    ]) {
      // review F1 of 35edf6e
      expect(refusal(c), c).toMatch(/baseline by hand/);
    }
  });

  it('refuses the editing tools on the baseline', () => {
    expect(fileRefusal(`/repo/${BASELINE}`)).toMatch(/arch:ratchet/);
    expect(fileRefusal('/repo/scripts/arch/check.ts')).toBeNull();
    expect(fileRefusal(undefined)).toBeNull();
  });

  it('lets through what is allowed: reading, other flags, quoted text', () => {
    for (const c of [
      `cat ${BASELINE}`,
      `grep total ${BASELINE} 2>/dev/null`,
      `git diff ${BASELINE} > /tmp/d.txt`,
      'git config core.hooksPath',
      'git config core.hooksPath && echo ok',
      `cp ${BASELINE} /tmp/x`,
      `git checkout --ours ${BASELINE}`,
      'git merge -n main',
      'git push -n origin main',
      'git rebase -n main',
      'git commit -m "x -n y"',
      `git commit -m 'mentions ${NO_VERIFY} in prose'`,
      'git commit -F msg.txt',
      'git commit --amend -m x',
      'npm run verify:fast',
      'ls -n',
      'git commit -mnice', // the message is "nice"
      'git commit -m -n', // the message is "-n"
      'git commit -m x -- --no-v',
      'git push --no-verbose origin main',
      'ls .git/hooks',
      'cat .git/hooks/pre-commit',
      'cp .git/hooks/pre-commit /tmp/x',
      'sh -c "npm run verify:fast"',
      `node -e "console.log(require('fs').readFileSync('${BASELINE}', 'utf8'))"`,
      `python3 -c "import json; print(json.load(open('${BASELINE}'))['total'])"`, // R-336: reading it, by Python or Node
      `python3 -c "print(open('${BASELINE}', 'r').read())"`,
      `node -e "process.stdout.write(require('fs').readFileSync('${BASELINE}', 'utf8'))"`,
      `node --eval="console.log(require('fs').readFileSync('${BASELINE}', 'utf8'))"`,
      `python3 -c "import pathlib; print(pathlib.Path('${BASELINE}').open().read())"`,
      `ruby -e "puts File.read('${BASELINE}')"`,
      'git commit -m "a -> b"',
      'git commit -mm', // a message "m"
      'find . -name pre-commit',
      'nice -n 5 npm run verify:fast',
    ]) {
      expect(refusal(c), c).toBeNull();
    }
  });
});

describe('test tools beside a full run (ADR 114)', () => {
  const run = { record: null, words: 'the full run of 8d2313b (started 10:07, pid 42)' }; // as `runningFullRun` names it

  it('refuses npx, tsc, vitest and playwright started directly while a full run goes', () => {
    for (const c of [
      'npx tsc -p apps/app --noEmit',
      'cd /repo && npx vitest run x',
      'tsc --noEmit',
      'TZ=UTC vitest run',
      'npx playwright test',
      'echo a; tsc6 -p x',
      'cat a | npx vitest',
      'x=$(npx tsc)',
      'echo a\nnpx tsc',
      'if true; then npx tsc; fi',
      'for f in a; do vitest run $f; done',
      'time npx vitest',
      'env TZ=UTC npx vitest',
      'echo x | xargs npx tsc',
      'timeout 60 npx playwright test',
      'sh -c "npx vitest run"',
      'bash -c "cd x && tsc --noEmit"',
      'echo "$(npx vitest)"',
      './node_modules/.bin/vitest run',
      '/usr/local/bin/tsc --noEmit',
      'sh -c "cd $(pwd) && npx vitest"',
      'FOO="$(pwd)" npx vitest',
      'echo $((1 + 2)); npx tsc',
    ]) {
      // R-222: quoted $(, a path to the tool; after a substitution
      expect(startsTestTool(c), c).toBe(true);
      expect(fullRunRefusal(c, run), c).toMatch(/^the full run of 8d2313b \(started 10:07, pid 42\) is going/);
    }
  });

  it('lets them through with no full run, and lets through what only names a tool', () => {
    expect(fullRunRefusal('npx tsc --noEmit', null)).toBeNull();
    for (const c of [
      'npm run typecheck',
      'npm run verify:fast',
      'cat playwright.config.ts',
      'grep -n vitest vitest.config.ts',
      'pgrep -fl "vitest/dist/workers|playwright"',
      'git commit -m "npx tsc ran"',
      'ls node_modules/vitest',
      'echo done npx',
      'cat <<EOF\nnpx tsc\nEOF',
      "echo '$(npx vitest)'",
      'git commit -m "run \\`npx tsc\\` later"',
    ]) {
      // single quotes and an escaped backtick are text
      expect(startsTestTool(c), c).toBe(false);
      expect(fullRunRefusal(c, run), c).toBeNull();
    }
  });
});

describe('ADR 118: no word boundary in an extended-regex search', () => {
  it('refuses grep -E, egrep and git grep -E with \\b in the pattern, quoted or not, in a cluster, after other commands', () => {
    for (const c of [
      String.raw`sh -c 'grep -E "x\b" f'`,
      String.raw`nice -n 5 grep -E "x\b" f`,
      String.raw`git grep -n -E "store\.(a|b)\b" -- apps`,
      String.raw`grep -E '\bfoo\b' file.ts`,
      String.raw`grep -rnE "x\b" packages`,
      String.raw`egrep "x\b" f`,
      String.raw`grep --extended-regexp "x\b" f`,
      String.raw`git -C /repo grep -E "x\b"`,
      String.raw`cd /repo && git grep -l -E "export (type|interface) $n\b" -- 'packages/*.ts' | head`,
      String.raw`f=$(git grep -l -E "a|b\b" -- x | tr '\n' ' ')`,
      String.raw`grep -E -e "x\b" f`,
      String.raw`grep -E x\bfoo f`,
      String.raw`LC_ALL=C grep -E "x\b" f`,
      String.raw`grep -E --regexp='x\b' f`,
      String.raw`git -c core.quotepath=off grep -E "x\b"`,
      String.raw`git --no-pager grep -E "x\b"`,
      String.raw`git --git-dir .git grep -E "x\b"`,
    ]) {
      expect(searchRefusal(c), c).toMatch(/has no `\\b`.*-w.*-P/);
    }
  });

  it('lets through -P, -w, basic regexes, rg, other tools, and \\b outside the extended grep', () => {
    for (const c of [
      String.raw`git grep -n -P "x\b" -- apps`,
      String.raw`grep -E -P "x\b" f`,
      String.raw`grep --perl-regexp -E "x\b" f`,
      String.raw`grep -e -E "x\b" f`,
      String.raw`git grep -n -w -E "store\.(a|b)" -- apps`,
      String.raw`grep "x\b" f`,
      String.raw`rg -e "x\b" packages`,
      String.raw`grep -E "a|b" f && echo "x\b"`,
      String.raw`python3 -c "import re; re.search(r'\bx', 'grep -E')"`,
      String.raw`git log --grep "x\b"`,
      'cat <<\'EOF\'\ngrep -E "x\\b" f\nEOF',
    ]) {
      expect(searchRefusal(c), c).toBeNull();
    }
  });
});
