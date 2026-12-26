#!/usr/bin/env bash
# 一键校验 + 打包 + 多 DPR 自检，并汇总结果。
# 用法: bash dy_verify.sh <工程目录> [actions1.json ...]
#   例: bash dy_verify.sh G:/Github/NRGameBox/game_chousi_dy /path/actions_chousi.json
# 环境变量:
#   DY_CLI   覆盖 CLI 可执行文件路径
#   DY_DPRS  自检 DPR 列表，默认 "1 2"（如 DY_DPRS=1 只跑 1x）
# 退出码: 0 全部通过; 2 参数错误; 5 check/pack 失败; 6 自检失败
set -u

CLI="${DY_CLI:-/c/Users/Administrator/AppData/Local/Programs/douyin-interact-bridge-cli/douyin-interact-bridge-cli.exe}"

if [ $# -lt 1 ]; then
  echo "用法: dy_verify.sh <工程目录> [actions.json ...]" >&2
  exit 2
fi

DIR="$1"; shift
[ -f "$CLI" ] || { echo "找不到 CLI: $CLI（可用 DY_CLI 覆盖）" >&2; exit 2; }

TMP_BASE="${TMPDIR:-${TEMP:-/c/Users/Administrator/AppData/Local/Temp}}"
if command -v cygpath >/dev/null 2>&1; then TMP_WIN="$(cygpath -m "$TMP_BASE")"; else TMP_WIN="$TMP_BASE"; fi
W="$TMP_WIN/dyverify-$$"
mkdir -p "$W" || { echo "无法创建临时目录: $W" >&2; exit 2; }
echo "临时目录: $W"

# ---------- 1. check ----------
echo "== check: $DIR"
"$CLI" check "$DIR" --json > "$W/check.json" 2> "$W/check.err"
RC=$?
node -e '
const fs = require("fs");
let j;
try { j = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
catch (e) { console.log("  [check] 输出无法解析:", e.message); process.exit(1); }
const errs = j.errors || [];
console.log("  ok:", j.ok, "| errors:", errs.length, "| warnings:", (j.warnings || []).length);
for (const e of errs.slice(0, 8)) {
  console.log("   ERR", typeof e === "string" ? e : JSON.stringify({ code: e.code, message: e.message, file: e.file || e.path, line: e.line }));
}
process.exit(j.ok ? 0 : 1);
' "$W/check.json" || { echo "  check 失败，详见 $W/check.json / $W/check.err"; head -c 600 "$W/check.err"; exit 5; }

# ---------- 2. pack ----------
echo "== pack: $DIR"
"$CLI" pack "$DIR" --json > "$W/pack.json" 2> "$W/pack.err"
node -e '
const fs = require("fs");
let j;
try { j = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
catch (e) { console.log("  [pack] 输出无法解析:", e.message); process.exit(1); }
console.log("  ok:", j.ok, "| files:", j.files, "| bytes:", j.bytes, "| sha256:", j.sha256);
console.log("  zip:", j.zip);
console.log("  warnings:", (j.warnings || []).length, "| container:", (j.container || {}).status, "| ready_7001:", (j.container || {}).ready_7001);
process.exit(j.ok ? 0 : 1);
' "$W/pack.json" || { echo "  pack 失败，详见 $W/pack.json / $W/pack.err"; head -c 600 "$W/pack.err"; exit 5; }

# 取 ZIP 路径：node 打印到 stdout 的第二个非空行
ZIP="$(node -e '
const fs = require("fs");
const j = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(j.zip || ""));
' "$W/pack.json")"
[ -n "$ZIP" ] && [ -f "$ZIP" ] || { echo "  找不到打包产物 ZIP: $ZIP" >&2; exit 5; }
echo "  ZIP: $ZIP"

# ---------- 3. preview selftest ----------
FAIL=0
for ACT in "$@"; do
  [ -f "$ACT" ] || { echo "找不到 actions 文件: $ACT" >&2; exit 2; }
  BASE="$(basename "$ACT" .json)"
  for DPR in ${DY_DPRS:-1 2}; do
    OUT="$W/st_${BASE}_dpr${DPR}.json"
    EV="$W/ev_${BASE}_dpr${DPR}"
    echo "== preview: $BASE dpr=$DPR  (evidence: $EV)"
    "$CLI" preview "$ZIP" --json --no-open --port 0 --selftest-browser auto \
      --actions "$ACT" --dpr "$DPR" --evidence "$EV" > "$OUT" 2> "$W/st_${BASE}_dpr${DPR}.err"
    PRC=$?
    if ! node -e '
const fs = require("fs");
let j;
try { j = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
catch (e) { console.log("  [preview] 输出无法解析:", e.message, "exit:", process.argv[2]); process.exit(1); }
const st = j.selftest || {};
console.log("  ok:", j.ok, "| actions:", st.actions, "| startup:", st.startup, "| round_trip:", st.round_trip, "| exit:", process.argv[2]);
for (const s of (st.steps || [])) {
  const ob = s.observed ? JSON.stringify(s.observed) : "";
  console.log("   -", s.id, ":", s.status, ob.slice(0, 120));
  if (s.status !== "passed") process.exitCode = 1;
}
if (!j.ok || st.actions !== "passed") process.exitCode = 1;
' "$OUT" "$PRC"; then
      FAIL=1
      echo "  ! 该组自检未通过，详见 $OUT"
    fi
  done
done

echo
if [ "$FAIL" -eq 0 ]; then
  echo "全部通过。check/pack 与自检结果保存在: $W"
  exit 0
else
  echo "存在失败项。结果保存在: $W"
  exit 6
fi
