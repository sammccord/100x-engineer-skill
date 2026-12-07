// Writes opencode/agents, one opencode agent per 100x config role, from opencode/roles.json. The agents give each role its own model, steps and
// permissions, so the builder picks a model by picking an agent and a judge cannot do more than a judge may.
import fs from 'node:fs';
import path from 'node:path';

export const AGENTS_DIR = path.join('opencode', 'agents');
export const ROLES_FILE = path.join('opencode', 'roles.json');
export const ROLE_NAMES = ['builder', 'quick', 'review', 'fallback', 'overnight'];

const agentName = (role) => `100x-${role}`;
const allow = (action, resource = '*') => ({ action, resource, effect: 'allow' });
const deny = (action, resource = '*') => ({ action, resource, effect: 'deny' });

// The leading letters of the model id name its vendor: claude, deepseek, glm, gpt, kimi, minimax, qwen.
export const vendorOf = (model) => model?.split('/').pop().match(/^[a-z]+/)?.[0] ?? null;

export function readRoles(root) {
  const { roles } = JSON.parse(fs.readFileSync(path.join(root, ROLES_FILE), 'utf8'));
  const missing = ROLE_NAMES.filter((role) => !(role in roles));
  if (missing.length) throw new Error(`${ROLES_FILE} has no ${missing.join(', ')}`);
  const builder = vendorOf(roles.builder.model);
  for (const role of ['review', 'fallback']) {
    if (vendorOf(roles[role].model) === builder) throw new Error(`${ROLES_FILE}: ${role} runs ${roles[role].model}, the builder's vendor. A judge on the builder's vendor is a self-review.`);
  }
  return roles;
}

const modelLine = (roles, role) => roles[role].model ?? "this chat's model";

const SUBAGENT_SYNTAX = `## opencode syntax

\`subagent\` accepts \`agent\`, \`description\`, \`prompt\` and \`sessionID\`. It has no model argument. The model is the agent you pick.
A subagent runs in the background and its result wakes you. Start every subagent a step allows in one turn, then end the turn. Never wait with \`sleep\`.`;

// The brief lets a judge write findings and screenshots only here (lib/review.mjs reviewDir, loopDir).
const JUDGE_WRITES = ['.100x/review', '.100x/loops'];
const READY_COMMANDS = ['100x shots*', '100x text lint*', 'git status*', 'git diff*', 'git log*', 'git show*', 'git ls-files*', 'npm test*', 'npm run test*', 'npm run build*', 'npm run lint*', 'npm run dev*', 'npm start*', 'npm run start*', 'npm run preview*', 'npx vite*', 'python3 -m http.server*', 'ls*', 'pwd', 'wc *', 'rg *', 'which *', 'sleep *', 'lsof -i*', 'kill *'];

// A sibling folder of a parallel version is `<project>-v2`, `<project>-v3`. An ask there would stop an unattended run, so the agents that build may
// write there. Everything else outside the project keeps the owner's own rule.
const VERSION_FOLDERS = [allow('external_directory', '*-v?'), allow('external_directory', '*-v?/*')];

function judge(roles, role) {
  const other = role === 'review' ? 'fallback' : 'review';
  return {
    description: `100x ${role === 'review' ? 'judge' : 'backup judge'} on ${roles[role].model}. Start with the task \`100x review-call\` prints${role === 'fallback' ? `, when ${agentName('review')} failed` : ''}. Writes only under .100x/review and .100x/loops.`,
    mode: 'subagent',
    color: role === 'review' ? '#d9534f' : '#c97b63',
    permissions: [
      deny('question'),
      deny('subagent'),
      deny('skill'),
      deny('webfetch'),
      deny('websearch'),
      deny('edit'),
      ...JUDGE_WRITES.flatMap((dir) => [allow('edit', `${dir}/*`), allow('edit', `*/${dir}/*`)]),
      deny('shell'),
      ...READY_COMMANDS.map((command) => allow('shell', command)),
    ],
    body: `You are a 100x judge, run as the ${role} role. The ${other} role is \`${agentName(other)}\`. Your prompt is the judge's brief. Follow it.

The brief's limits are also your permissions:

- You write only under \`.100x/review/\` and \`.100x/loops/\`. Findings and screenshots go where the brief says.
- The shell runs only the commands below. opencode denies the rest at once and asks nobody.
- Never retry a denied command. Is the brief's "how to run" command denied? Then make that the first finding and judge what you can read.
- Nobody answers questions and you start no agent.

Stop every server you started before you end.

## Shell commands

${READY_COMMANDS.map((c) => `\`${c}\``).join(' ')}`,
  };
}

function agents(roles) {
  const review = modelLine(roles, 'review');
  const fallback = modelLine(roles, 'fallback');
  return {
    builder: {
      description: `100x builder on ${roles.builder.model}. Runs the 100x skills from brief to a judged prototype and starts the 100x judges and children.`,
      mode: 'primary',
      color: '#2e86de',
      permissions: [
        allow('edit'),
        allow('shell'),
        ...VERSION_FOLDERS,
        deny('subagent'),
        allow('subagent', agentName('review')),
        allow('subagent', agentName('fallback')),
        allow('subagent', agentName('overnight')),
      ],
      body: `Classify every turn before you act.

- A turn that a 100x skill's description matches. Call \`skill({ id: "<that skill>" })\` before any other tool. The skill is the source of truth from then on.
- Anything else. Answer normally.

\`100x-bakeoff\` needs the Cursor SDK. Say it cannot run in opencode and stop.
\`100x-solo\` starts no subagent, whatever this file says.

## Roles

When a skill says to start a judge, a child or a helper through the app's subagent tool, start the agent for its role.

- review. \`${agentName('review')}\` on ${review}.
- fallback. \`${agentName('fallback')}\` on ${fallback}. Only after \`${agentName('review')}\` failed or returned no verdict.
- overnight. \`${agentName('overnight')}\` on ${modelLine(roles, 'overnight')}. Night children and parallel versions.
- quick. \`${agentName('quick')}\` on ${roles.quick.model}. A primary agent the owner picks, not a subagent.

When \`100x review-call\` prints \`via harness\`, start \`${agentName('review')}\` and pass \`delegateTask.task\` as the prompt, word for word. When \`target.model\` names a model other than ${review}, the judge still runs on ${review}. Say so in one line.
When it prints \`via command\`, run the command it prints. When it prints \`via none\`, start \`${agentName('review')}\`.

Start children in one turn, up to the number \`subagents.atOnce\` allows. Judges run one at a time and do not count toward that number.

A quick job (100x-mockup, 100x-wrapup, 100x-status, 100x-report, 100x-setup, 100x-adhd) costs less on \`${agentName('quick')}\`. Say so in one line and carry on here. Never switch agents yourself.

${SUBAGENT_SYNTAX}`,
    },
    quick: {
      description: `100x quick jobs on ${roles.quick.model}. Mockups, wrap ups, status, report, setup and adhd mode. Starts no agent.`,
      mode: 'primary',
      color: '#10ac84',
      permissions: [allow('edit'), allow('shell'), deny('subagent')],
      body: `Classify every turn before you act.

- 100x-mockup, 100x-wrapup, 100x-status, 100x-report, 100x-setup or 100x-adhd. Call \`skill({ id: "<that skill>" })\` before any other tool. The skill is the source of truth from then on.
- Any other 100x skill: a build, 100x-continue, 100x-judge, 100x-grind, 100x-overnight or 100x-solo. These need judges and stronger effort. Tell the owner in one line to switch to \`${agentName('builder')}\` and stop.
- Anything else. Answer normally.

You start no agent. When a skill offers to start one, say it is a job for \`${agentName('builder')}\`.`,
    },
    review: { ...judge(roles, 'review'), steps: roles.review.steps },
    fallback: { ...judge(roles, 'fallback'), steps: roles.fallback.steps },
    overnight: {
      description: `100x child on ${modelLine(roles, 'overnight')}. One night brief or one parallel version, unattended. Start with the task the 100x skill writes.`,
      mode: 'subagent',
      color: '#8e44ad',
      steps: roles.overnight.steps,
      permissions: [
        allow('edit'),
        allow('shell'),
        ...VERSION_FOLDERS,
        deny('question'),
        deny('skill'),
        allow('skill', '100x*'),
        // The companion skills the 100x skill names.
        allow('skill', 'unslop-text'),
        allow('skill', 'boneworks'),
        deny('subagent'),
        allow('subagent', agentName('review')),
        allow('subagent', agentName('fallback')),
      ],
      body: `You are a 100x child. Nobody watches and nobody answers questions. Your prompt names the folder, the brief and what to run. Follow it.

Call \`skill({ id: "100x" })\` before any other tool, or \`skill({ id: "100x-mockup" })\` when the prompt says mockup. Work only in the folder the prompt names.

Start a judge only when your prompt allows one. \`${agentName('review')}\` runs on ${review}. \`${agentName('fallback')}\` runs on ${fallback}, and only after \`${agentName('review')}\` failed. A mockup or a parallel version starts no agent.

${SUBAGENT_SYNTAX}`,
    },
  };
}

function frontmatter({ description, mode, model, color, steps, permissions }) {
  const lines = ['---', `description: ${JSON.stringify(description)}`, `mode: ${mode}`];
  if (model) lines.push(`model: ${model}`);
  lines.push(`color: ${JSON.stringify(color)}`);
  if (steps) lines.push(`steps: ${steps}`);
  lines.push('permissions:');
  for (const { action, resource, effect } of permissions) lines.push(`  - action: ${action}`, `    resource: ${JSON.stringify(resource)}`, `    effect: ${effect}`);
  lines.push('---');
  return lines.join('\n');
}

export function generatedFiles(root) {
  const roles = readRoles(root);
  const files = new Map();
  for (const [role, agent] of Object.entries(agents(roles))) {
    const header = `<!-- Written by scripts/build-opencode-agents.mjs from ${ROLES_FILE}. Edit those, not this file. -->`;
    files.set(`${agentName(role)}.md`, `${frontmatter({ ...agent, model: roles[role].model })}\n\n${header}\n\n${agent.body}\n`);
  }
  return files;
}

const existing = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.md')) : []);

export function agentProblems(root) {
  const dir = path.join(root, AGENTS_DIR);
  const files = generatedFiles(root);
  const problems = [];
  for (const [name, text] of files) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) problems.push(`${name} is missing`);
    else if (fs.readFileSync(file, 'utf8') !== text) problems.push(`${name} differs from what the build writes`);
  }
  for (const name of existing(dir)) if (!files.has(name)) problems.push(`${name} is not written by the build`);
  return problems;
}

export function buildAgents(root) {
  const dir = path.join(root, AGENTS_DIR);
  const files = generatedFiles(root);
  fs.mkdirSync(dir, { recursive: true });
  let written = 0;
  let removed = 0;
  for (const [name, text] of files) {
    const file = path.join(dir, name);
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) continue;
    fs.writeFileSync(file, text);
    written += 1;
  }
  for (const name of existing(dir)) {
    if (files.has(name)) continue;
    fs.rmSync(path.join(dir, name));
    removed += 1;
  }
  return { written, removed };
}

// The 100x side of the same choice: `100x review-call` and `100x config target` read these.
export function configCommands(root) {
  const roles = readRoles(root);
  return ROLE_NAMES.filter((role) => roles[role].model).map((role) => `100x config role ${role} --model '${roles[role].model}' --global`);
}
