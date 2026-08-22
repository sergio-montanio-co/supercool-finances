#!/bin/bash

set -euo pipefail

EVENT="${1:-}"
INPUT="$(cat)"

LOG_DIR="./docs/home-assesment"
LOG_FILE="$LOG_DIR/ai-sessions.md"
STATE_DIR="/tmp/claude-ai-session-log"

mkdir -p "$LOG_DIR"
mkdir -p "$STATE_DIR"

SESSION_ID="$(echo "$INPUT" | jq -r '.session_id')"

if [ -z "$SESSION_ID" ] || [ "$SESSION_ID" = "null" ]; then
  exit 0
fi

STATE_FILE="$STATE_DIR/$SESSION_ID"

case "$EVENT" in

  prompt)
    PROMPT="$(echo "$INPUT" | jq -r '.prompt // ""')"

    # Save the prompt for this session.
    printf '%s\n' "$PROMPT" > "$STATE_FILE.prompt"

    # Capture the repository state before Claude starts working.
    if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      git status --porcelain > "$STATE_FILE.before"
    else
      : > "$STATE_FILE.before"
    fi

    cat >> "$LOG_FILE" <<EOF

## Session Entry

PROMPT:
$PROMPT

OUTPUT:
_Pending Claude response..._

---
EOF
    ;;

  output)
    OUTPUT="$(echo "$INPUT" | jq -r '.last_assistant_message // ""')"

    if [ ! -f "$STATE_FILE.prompt" ]; then
      exit 0
    fi

    PROMPT="$(cat "$STATE_FILE.prompt")"

    # Get the repository state after Claude's response.
    if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      git status --porcelain > "$STATE_FILE.after"
    else
      : > "$STATE_FILE.after"
    fi

    # Determine whether files changed during this turn.
    CHANGED_FILES=""

    if [ -f "$STATE_FILE.before" ] && [ -f "$STATE_FILE.after" ]; then
      CHANGED_FILES="$(
        comm -3 \
          <(sort "$STATE_FILE.before") \
          <(sort "$STATE_FILE.after") \
        | sed 's/^[[:space:]]*//' \
        | sed 's/^...//' \
        | grep -v 'docs/home-assesment/ai-sessions.md' \
        || true
      )"
    fi

    # Replace the pending output for the latest entry.
    python3 - "$LOG_FILE" "$OUTPUT" "$CHANGED_FILES" <<'PY'
import sys
from pathlib import Path

log_file = Path(sys.argv[1])
output = sys.argv[2]
changed_files = sys.argv[3]

content = log_file.read_text()

marker = "OUTPUT:\n_Pending Claude response..._"

if marker not in content:
    sys.exit(0)

if changed_files.strip():
    lines = [
        "OUTPUT:",
        "",
        "Files changed during this interaction:",
    ]

    for file in changed_files.splitlines():
        file = file.strip()
        if file:
            lines.append(f"- `{file}`")

    lines.extend([
        "",
        "Claude response:",
        output,
    ])

    replacement = "\n".join(lines)
else:
    replacement = f"OUTPUT:\n{output}"

# Only replace the most recent pending entry.
position = content.rfind(marker)

if position == -1:
    sys.exit(0)

content = (
    content[:position]
    + replacement
    + content[position + len(marker):]
)

log_file.write_text(content)
PY

    rm -f "$STATE_FILE.prompt"
    rm -f "$STATE_FILE.before"
    rm -f "$STATE_FILE.after"
    ;;

esac

exit 0