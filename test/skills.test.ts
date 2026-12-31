// Other agents find the skills in .agents/skills, which only points to .claude/skills. Both must describe the same skills.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

test('every agent finds the same skills', () => {
  const root = new URL('../', import.meta.url), names = (dir: string) => readdirSync(new URL(dir, root)).filter((n) => !n.startsWith('.')).sort();
  assert.deepEqual(names('.agents/skills/'), names('.claude/skills/'));
  for (const name of names('.claude/skills/')) {
    const read = (dir: string) => readFileSync(new URL(`${dir}/skills/${name}/SKILL.md`, root), 'utf-8').replaceAll('\r\n', '\n'), head = (text: string) => text.split('\n---\n')[0];
    assert.equal(head(read('.agents')), head(read('.claude')), `${name}: copy the name and description to .agents/skills`);
    assert.ok(read('.agents').includes(`.claude/skills/${name}/SKILL.md`));
  }
});
