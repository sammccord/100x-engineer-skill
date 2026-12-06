#!/usr/bin/env node
// Writes opencode/agents from opencode/roles.json. Run it after any change to the roles or to lib/opencode-agents.mjs, and commit the result.
//   node scripts/build-opencode-agents.mjs           write the agents and print the matching `100x config role` commands
//   node scripts/build-opencode-agents.mjs --check   say whether the agents are current, and exit 1 when they are not
import { agentProblems, buildAgents, configCommands } from '../lib/opencode-agents.mjs';
import { REPO_ROOT } from '../lib/paths.mjs';

const args = process.argv.slice(2);
if (args.some((a) => a !== '--check')) {
  console.error('usage: node scripts/build-opencode-agents.mjs [--check]');
  process.exit(2);
}

if (args.includes('--check')) {
  const problems = agentProblems(REPO_ROOT);
  for (const problem of problems) console.error(`opencode/agents: ${problem}`);
  if (problems.length) {
    console.error('Run `node scripts/build-opencode-agents.mjs` and commit the result.');
    process.exit(1);
  }
  console.log('opencode/agents is current');
} else {
  const { written, removed } = buildAgents(REPO_ROOT);
  console.log(written || removed ? `opencode/agents: wrote ${written}, removed ${removed}` : 'opencode/agents is current');
  console.log(`So 100x names the same models, run:\n${configCommands(REPO_ROOT).join('\n')}`);
}
