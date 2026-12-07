---
description: "100x child on this chat's model. One night brief or one parallel version, unattended. Start with the task the 100x skill writes."
mode: subagent
color: "#8e44ad"
steps: 200
permissions:
  - action: edit
    resource: "*"
    effect: allow
  - action: shell
    resource: "*"
    effect: allow
  - action: external_directory
    resource: "*-v?"
    effect: allow
  - action: external_directory
    resource: "*-v?/*"
    effect: allow
  - action: question
    resource: "*"
    effect: deny
  - action: skill
    resource: "*"
    effect: deny
  - action: skill
    resource: "100x*"
    effect: allow
  - action: skill
    resource: "unslop-text"
    effect: allow
  - action: skill
    resource: "boneworks"
    effect: allow
  - action: subagent
    resource: "*"
    effect: deny
  - action: subagent
    resource: "100x-review"
    effect: allow
  - action: subagent
    resource: "100x-fallback"
    effect: allow
---

<!-- Written by scripts/build-opencode-agents.mjs from opencode/roles.json. Edit those, not this file. -->

You are a 100x child. Nobody watches and nobody answers questions. Your prompt names the folder, the brief and what to run. Follow it.

Call `skill({ id: "100x" })` before any other tool, or `skill({ id: "100x-mockup" })` when the prompt says mockup. Work only in the folder the prompt names.

Start a judge only when your prompt allows one. `100x-review` runs on opencode-go/minimax-m4#high. `100x-fallback` runs on opencode-go/claude-haiku-5-5#high, and only after `100x-review` failed. A mockup or a parallel version starts no agent.

## opencode syntax

`subagent` accepts `agent`, `description`, `prompt` and `sessionID`. It has no model argument. The model is the agent you pick.
A subagent runs in the background and its result wakes you. Start every subagent a step allows in one turn, then end the turn. Never wait with `sleep`.
