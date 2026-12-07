import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { agentProblems, generatedFiles, ROLES_FILE, vendorOf } from '../lib/opencode-agents.mjs';
import { ROOT } from './helpers.mjs';

test('opencode/agents is what the build writes from opencode/roles.json', () => {
  assert.deepEqual(agentProblems(ROOT), [], 'run `node scripts/build-opencode-agents.mjs` and commit the result');
});

test('the vendor is the leading letters of the model id', () => {
  assert.equal(vendorOf('opencode-go/deepseek-v4.1-flash#high'), 'deepseek');
  assert.equal(vendorOf('opencode-go/glm-5.3#high'), 'glm');
  assert.equal(vendorOf(null), null);
});

test('a judge on the builder vendor is refused', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '100x-opencode-'));
  const roles = JSON.parse(fs.readFileSync(path.join(ROOT, ROLES_FILE), 'utf8'));
  roles.roles.review.model = 'opencode-go/deepseek-v4-pro#high';
  fs.mkdirSync(path.join(root, 'opencode'));
  fs.writeFileSync(path.join(root, ROLES_FILE), JSON.stringify(roles));
  assert.throws(() => generatedFiles(root), /self-review/);
});

test('a judge may write only its findings folders and starts no agent', () => {
  const text = generatedFiles(ROOT).get('100x-review.md');
  const rules = [...text.matchAll(/action: (\w+)\n {4}resource: (".*")\n {4}effect: (\w+)/g)].map(([, action, resource, effect]) => [action, JSON.parse(resource), effect]);
  const last = (action, resource) => rules.filter(([a, r]) => a === action && r === resource).at(-1)?.[2];
  assert.equal(last('edit', '*'), 'deny');
  assert.equal(last('edit', '.100x/review/*'), 'allow');
  assert.equal(last('edit', '.100x/loops/*'), 'allow');
  assert.equal(last('edit', '.100x/*'), undefined);
  assert.equal(last('subagent', '*'), 'deny');
  assert.equal(last('question', '*'), 'deny');
  assert.equal(last('shell', '*'), 'deny');
  assert.ok(!rules.some(([a, r, e]) => a === 'shell' && e === 'allow' && /^git (commit|push)|install/.test(r)));
});
