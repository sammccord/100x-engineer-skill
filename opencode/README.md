# 100x agents for opencode

Five opencode agents, one for each 100x config role. Each agent pins a model, a step limit and permissions. In opencode the subagent tool has no model argument, so the builder picks a model by picking an agent.

| Agent | Mode | Job |
|---|---|---|
| `100x-builder` | primary | Runs the 100x skills. Starts the judges and the night children. |
| `100x-quick` | primary | Mockups, wrap ups, status, report, setup and adhd mode at low effort. Starts no agent. |
| `100x-review` | subagent | The judge. Another vendor than the builder. |
| `100x-fallback` | subagent | The backup judge, on a third vendor. |
| `100x-overnight` | subagent | One night brief or one parallel version, unattended. Runs on the model of the chat that starts it. |

The models and the reasons for each are in `roles.json`.

## Cost

- The builder and quick agents spend the most tokens, so they run the model with the best score per dollar past 100K context.
- The judge runs once per polish pass and once per review round. It runs a stronger model than the builder, on another vendor, and that model must see screenshots.
- The judges deny `skill`, `webfetch`, `websearch` and `subagent`. A judge loads no skill text and starts no agent.
- A judge writes only under `.100x/review/` and `.100x/loops/`, the two folders its brief names.
- A child may load only the `100x` skills and their companions, `unslop-text` and `boneworks`.
- The judges have a step limit of 60. A child has a limit of 200.

## Concurrency

- A subagent runs in the background. The builder starts all the children it may in one turn, up to `subagents.atOnce`, and its turn ends until a result wakes it. It does not poll with `sleep`.
- A child starts its own judge, so the builder, the child and the judge make three levels. That needs `experimental.subagent_depth` of 2 or more in `opencode.jsonc`.
- The judges and the children deny `question`. A denied call fails at once, so an unattended run never waits on a prompt.
- A judge's shell runs a short list of commands. It holds `100x shots`, `100x text lint`, read-only git, a few read commands and the npm scripts. opencode denies the rest at once and asks nobody.
- The builder and the children may write in the sibling folders of parallel versions (`<project>-v2` and up). Other folders outside the project keep your own `external_directory` rule.

## Install

1. Link the 100x skills into opencode, so `skill({ id: "100x" })` finds them:

   ```sh
   100x install --also opencode
   ```

2. Link the agents into the opencode config:

   ```sh
   mkdir -p ~/.config/opencode/agents
   ln -s "$PWD"/opencode/agents/100x-*.md ~/.config/opencode/agents/
   ```

3. Give 100x the same models, so `100x review-call` names the judge you start:

   ```sh
   node scripts/build-opencode-agents.mjs
   ```

   Run the `100x config role` commands it prints.

4. Check that opencode reads the agents:

   ```sh
   opencode debug agents | grep 100x
   ```

Pick `100x-builder` or `100x-quick` with Tab, or start a run with `opencode run --agent 100x-builder "100x <brief>"`.

## Change a model

1. Edit `roles.json`. A model is `provider/model#variant`, as `opencode models` lists it. A null model makes the agent use the model of the chat that starts it.
2. Run `node scripts/build-opencode-agents.mjs`. It refuses a judge on the builder's vendor, because a judge on the builder's own vendor reviews its own work.
3. Commit `opencode/agents` and run the `100x config role` commands it prints.

CI runs `node scripts/build-opencode-agents.mjs --check` and fails when the agents do not match `roles.json`.
