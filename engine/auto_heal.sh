#!/usr/bin/env bash
# ==============================================================================
# AUTO-HEAL CLOSED-LOOP ENGINE (`engine/auto_heal.sh`)
# Directive: DIR-UPGRADE-PRESCRIPTIVE-INSPECTOR-037
#
# Closed-loop workflow:
#   1. Run `engine/qa_banner_inspector.py` -> generates `remediation_hints.json` on FAIL
#   2. Read `remediation_hints.json` & patch CSS in `templates/master_1080x1080.html`
#   3. Re-render via `node engine/assemble_gsshop_master.mjs`
#   4. Re-audit until 100% PASS (or abort after MAX_ITERS)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

PNG_PATH="${1:-${ROOT_DIR}/output/TASK_GSSHOP/gsshop_master_1080x1080.png}"
META_PATH="${2:-${ROOT_DIR}/output/TASK_GSSHOP/gsshop_master_1080x1080.json}"
HTML_PATH="${3:-${ROOT_DIR}/templates/master_1080x1080.html}"
HINTS_PATH="${4:-${ROOT_DIR}/output/TASK_GSSHOP/remediation_hints.json}"
MAX_ITERS="${MAX_ITERS:-5}"

cd "${ROOT_DIR}"

echo "================================================================"
echo "🩺 STARTING PRESCRIPTIVE AUTO-HEAL LOOP (MAX_ITERS=${MAX_ITERS})"
echo "   Banner : ${PNG_PATH}"
echo "   Meta   : ${META_PATH}"
echo "   HTML   : ${HTML_PATH}"
echo "   Hints  : ${HINTS_PATH}"
echo "================================================================"

for ((iter=1; iter<=MAX_ITERS; iter++)); do
  echo ""
  echo ">>> [Iteration ${iter}/${MAX_ITERS}] Running QA Inspector..."
  if python3 engine/qa_banner_inspector.py "${PNG_PATH}" "${META_PATH}" --remediation-out "${HINTS_PATH}"; then
    echo "✅ [AUTO-HEAL] Banner PASSED 100% QA assertions on iteration ${iter}!"
    exit 0
  fi

  if [[ "${iter}" -eq "${MAX_ITERS}" ]]; then
    echo "❌ [AUTO-HEAL] Reached MAX_ITERS=${MAX_ITERS} without reaching 100% PASS."
    exit 1
  fi

  echo ">>> [Iteration ${iter}/${MAX_ITERS}] Applying prescriptive CSS fixes from ${HINTS_PATH}..."
  python3 engine/apply_remediation_hints.py --hints "${HINTS_PATH}" --html "${HTML_PATH}"

  echo ">>> [Iteration ${iter}/${MAX_ITERS}] Re-rendering Master Banner via Playwright..."
  node engine/assemble_gsshop_master.mjs
done
