---
name: context-budget
description: Routes live context checks to the native Codex or Claude Code meter, and gives the compaction decision guide and hook settings for long sessions. Absorbs the former strategic-compact skill. Performs a bounded static component audit only when explicitly requested. Use for context-budget, remaining-capacity, token-overhead, "should I compact", or session-compaction requests.
metadata:
  origin: ECC
---

# Context Budget

Use the provider's native meter for live session usage. Keep the separate,
estimated installation audit behind an explicit opt-in.

## Default: Live Context

Treat an invocation with no audit request and no compaction question as a
live-context request. This includes requests for the current window, remaining
capacity, headroom, token usage, or a context breakdown. When the user instead asks
whether or when to compact, skip to Compaction Strategy.

For this default path:

- Do not call or use tools.
- Do not scan or read files.
- Do not run shell commands, provider CLIs, debug logging, or MCP discovery.
- Reply with only the native command and one short explanation.

Route by the active harness:

| Harness | Native command | Guidance |
| --- | --- | --- |
| Codex CLI | `/status` | Shows current token usage and remaining context capacity. Use `/statusline` and enable **Context stats** plus **Token counters** for a persistent footer meter. |
| Codex app | `/status` | Shows current thread context usage and rate limits. |
| Claude Code | `/context` | Shows the live context breakdown. Use `/context all` for expanded items. |
| Other or unknown | None verified | State that ECC cannot read live provider state and ask which harness is active. |

These commands are documented in the [Codex command reference](https://developers.openai.com/codex/cli/slash-commands) and [Claude Code command reference](https://code.claude.com/docs/en/commands).

A skill cannot invoke a TUI slash command on the user's behalf. Never replace
the native command with an estimated scan and never infer an audit request from
phrases such as “context is heavy” or “how much is left.”

## Explicit Static Audit

Run an installation/configuration audit only when the user explicitly says
`--audit`, “audit installed components,” or equivalent unambiguous wording.
`--verbose` changes report detail; it does not opt into an audit by itself.

If the audit scope is ambiguous, ask for the harness and installation root
before reading anything. Keep every audit bounded and read-only:

1. Inspect only the named plugin/install root and the named harness's known
   configuration files.
2. Never recursively enumerate the workspace root, home directory, provider
   cache, transcripts, debug logs, or unrelated worktrees.
3. Never launch a provider CLI, MCP server, or debug session to count tools.
4. Cap inventory output at 50 entries per component class. Summarize the rest.
5. Do not write temporary logs or copy configuration content into the report.

Audit only the component metadata relevant to eager discovery:

- agent and skill descriptions;
- command descriptions when the harness discovers them eagerly;
- always-loaded instruction files in the explicitly named scope;
- configured MCP tool schemas when an existing bounded manifest exposes them.

Full skill, agent, command, and rule bodies are generally on-demand content.
Report their disk size separately from estimated eager overhead instead of
adding every body to the session baseline.

## Audit Output

Return a compact report containing:

- harness and exact paths inspected;
- estimated eager/discovery overhead by component class;
- installed counts and the heaviest metadata entries;
- assumptions, unavailable measurements, and up to three optimizations.

Every calculated token number is an estimate of static configuration overhead,
not live session context. Do not claim that an estimate is provider-reported,
current, exact, or evidence of realized savings. Direct the user back to the
native live-context command for current usage.

## Optional Selected-Record Diagnostic

Inspect a persisted record only when the user explicitly selects that file for this diagnostic. This is separate from the default live-context request and the installation audit.

For a local file diagnostic, explicitly select a stable, regular JSONL file or a snapshot you
intend to inspect. Replace the example path below; this does not find or reconnect a session.
The snippet prints aggregate byte counts only. It reads one line at a time, so memory use depends
on the largest record; avoid very large records and actively growing files.

```sh
python3 - "/path/to/selected-session.jsonl" <<'EOF'
import json
import sys

total = attachment = other = unclassified = 0
try:
    with open(sys.argv[1], "rb") as source:
        for raw in source:
            size = len(raw)
            total += size
            try:
                record = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                unclassified += size
                continue
            record_type = record.get("type") if isinstance(record, dict) else None
            if not isinstance(record_type, str):
                unclassified += size
            elif record_type == "attachment":
                attachment += size
            else:
                other += size
except OSError:
    print("Cannot read selected JSONL file.", file=sys.stderr)
    raise SystemExit(1)

pct = attachment * 100.0 / total if total else 0.0
print(f"persisted {total}B | attachment records {attachment}B ({pct:.1f}%) | "
      f"other records {other}B | unclassified {unclassified}B")
EOF
```

The three categories add up to the original file bytes, including line endings and blank lines.
`attachment` is an exact record-type filter, not a guarantee about a harness's current internal
schema. Other records have a different string `type`; malformed JSON, invalid UTF-8, nonobject
values, missing or non-string types, and blank lines are unclassified. Neither category means
"conversation," and the percentage is only a share of persisted bytes.

These counts do not establish active context, remaining room, token usage, billing, or what a
reconnect loads. For current harness-reported context and usage, use the version-appropriate
[`/context` and `/usage` commands (`/cost` is an alias)](https://code.claude.com/docs/en/commands).

## Compaction Strategy (absorbed from `strategic-compact`)

When the user asks whether or when to compact — or a session is approaching its limit —
use this section instead of the terse live-context reply.

### Why compact at boundaries

Auto-compaction triggers at arbitrary points: often mid-task, unaware of logical task
boundaries, and capable of interrupting a multi-step operation. Compact at phase edges
instead: after exploration and before execution, after a milestone, and before a major
context shift.

### Decision guide

| Phase transition | Compact? | Why |
| --- | --- | --- |
| Research → Planning | Yes | Research context is bulky; the plan is the distilled output |
| Planning → Implementation | Yes | The plan is written down; free context for code |
| Implementation → Testing | Maybe | Keep it if tests reference recent code; compact when switching focus |
| Debugging → Next feature | Yes | Debug traces pollute unrelated work |
| Mid-implementation | No | Losing variable names, file paths, and partial state is costly |
| After a failed approach | Yes | Clear the dead-end reasoning before retrying |

### What survives

| Persists | Lost |
| --- | --- |
| Always-loaded instruction files | Intermediate reasoning and analysis |
| Files on disk | File contents read earlier |
| Memory files and the project mind | Multi-step conversation context |
| Git state (commits, branches) | Tool call history and counts |
| The task list — **only if the todo tools exist** | Nuanced preferences stated verbally |

> **Do not rely on the task list surviving.** Recent Claude Code versions removed the
> todo/task tools by default on newer models; `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` restores
> them per machine and does not travel with a skill. Write the plan to a file before
> compacting — a file survives every version and every model.

### Best practices

1. Compact after planning, once the plan is **written to a file**.
2. Compact after debugging, before unrelated work.
3. Do not compact mid-implementation.
4. The hook tells you *when*; you decide *if*.
5. Write state to files or memory before compacting.
6. Use `/compact` with a summary: `/compact Focus on implementing auth middleware next`.

### Hook setup

The `suggest-compact.js` hook runs on PreToolUse (Edit/Write) and combines two signals:

1. **Context size (primary)** — sums `input_tokens + cache_read_input_tokens +
   cache_creation_input_tokens` from the latest usage record and suggests `/compact` at a
   window-scaled threshold (160k on a 200k window, 250k on a 1M window), re-reminding
   after each additional 60k. A valid native compaction budget can lower the threshold to
   80% of that budget.
2. **Tool-call count (secondary)** — suggests at a configurable threshold (default 50
   calls), then every 25 calls.

Tool count alone is a weak proxy: a few large reads can fill a window in very few calls,
while many tiny calls can cross 50 with an empty window. The context-size signal fires
when it matters.

**Plugin install:** no setup. The plugin's `hooks/hooks.json` already registers the hook
(`pre:edit-write:suggest-compact`, active in `standard` and `strict`). Do not duplicate it
in `settings.json` — `~/.claude/scripts/` does not exist on plugin installs.

**Manual install:** add to `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit",
        "hooks": [{ "type": "command", "command": "node ~/.claude/scripts/hooks/suggest-compact.js" }]
      },
      {
        "matcher": "Write",
        "hooks": [{ "type": "command", "command": "node ~/.claude/scripts/hooks/suggest-compact.js" }]
      }
    ]
  }
}
```

### Configuration

- `COMPACT_THRESHOLD` — tool calls before the first suggestion (default 50)
- `COMPACT_CONTEXT_THRESHOLD` — context tokens before the size suggestion; `0` disables it
- `COMPACT_CONTEXT_INTERVAL` — additional tokens before the suggestion repeats (default 60000)
- `COMPACT_STATE_TTL_DAYS` — days before stale per-session state is swept (default 14)
- `ECC_CONTEXT_WINDOW_TOKENS` — explicit window size, overriding auto-detection
- `CLAUDE_CODE_AUTO_COMPACT_WINDOW` — the native auto-compact trigger, used only as a last-resort fallback

Window precedence: `ECC_CONTEXT_WINDOW_TOKENS`, a `[1m]` marker, a known large-window model
family, observed tokens above 200k, the native auto-compact fallback, then the inferred
200k default. The native compact trigger is not proof of model capacity.

### Token-optimization patterns

- **Trigger-table lazy loading** — load skills on demand instead of at session start.
- **Context composition awareness** — always-loaded instruction files, loaded skills
  (1–5K tokens each), conversation history, and tool results are the main consumers.
- **Duplicate instruction detection** — the same rules in global and project files, or
  multiple skills covering one domain, waste baseline context.

## Related

- `continuous-learning-v2` — captures patterns before a session ends
- `cost-tracking` — token spend rather than context capacity
