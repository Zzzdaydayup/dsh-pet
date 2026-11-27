#!/usr/bin/env bash
# 一键安装 dsh-pet-games 到 DSH profile（macOS / Linux）
# 用法:
#   bash scripts/install.sh                                  # 用当前仓库本地路径
#   bash scripts/install.sh --source github --repo owner/dsh-pet-games
set -euo pipefail

SOURCE=file
REPO=""
PROFILE=web
SKIP_PET=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --source) SOURCE="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --skip-pet) SKIP_PET=1; shift ;;
    *) echo "未知参数: $1"; exit 1 ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "=== 环境检查 ==="
command -v dsh >/dev/null || { echo "找不到 dsh，请先安装 DeepSeek Harness"; exit 1; }
command -v node >/dev/null || { echo "找不到 node"; exit 1; }
echo "  OK   node $(node -v) / dsh 可用"

echo "=== 检查 dsh-pet（桌宠本体）==="
if dsh --profile "$PROFILE" --dump-config 2>/dev/null | grep -q 'dsh-pet'; then
  echo "  OK   dsh-pet 已安装"
elif [[ $SKIP_PET -eq 1 ]]; then
  echo "  !    跳过 dsh-pet（--skip-pet）"
else
  dsh plugin --profile "$PROFILE" add dsh-pet
fi

echo "=== 安装 dsh-pet-games ==="
if [[ "$SOURCE" == "github" ]]; then
  [[ -n "$REPO" ]] || { echo "--source github 需要 --repo <owner/name>"; exit 1; }
  SPEC="github:$REPO"
else
  SPEC="file:$ROOT"
fi
echo "  spec = $SPEC"
dsh plugin --profile "$PROFILE" add "$SPEC"

echo "=== 验证配置 ==="
dsh --profile "$PROFILE" --dump-config 2>/dev/null | grep -q 'dsh-pet-games' \
  && echo "  OK   配置树里已有 dsh-pet-games" \
  || { echo "  配置树里没找到 dsh-pet-games"; exit 1; }

cat <<'EOF'

=== 下一步（要你手动做）===
  1. 重启 dsh web
  2. 验证：curl -s http://127.0.0.1:3080/sharkpig-games/state
  3. 刷新页面，右键点小猪，应看到 🍅 番茄钟 / 🍖 猪猪食堂 / 🔔 勿扰
EOF
