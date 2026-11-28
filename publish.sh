#!/usr/bin/env bash
# ───────────────────────────────────────────────────────────────
#  피클 합동 비서실 — GitHub 저장소 만들기 → 푸시 → Pages 켜기
#
#  사용법:  ./publish.sh [owner/repo]
#  기본값:  k1m2h3/pickle-office
#
#  gh CLI가 사용자 계정으로 로그인되어 있어야 하고,
#  그 권한에 "저장소 만들기(Administration: write)"가 있어야 합니다.
# ───────────────────────────────────────────────────────────────
set -euo pipefail

REPO="${1:-k1m2h3/pickle-office}"
OWNER="${REPO%%/*}"
NAME="${REPO##*/}"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "▸ 저장소: ${REPO}"
echo "▸ 폴더:   ${HERE}"

# 1) 저장소가 없으면 만든다
if gh repo view "${REPO}" >/dev/null 2>&1; then
  echo "• 저장소가 이미 있습니다. 그대로 푸시합니다."
else
  echo "• 저장소를 만듭니다…"
  gh repo create "${REPO}" --public \
    --description "피클 합동 비서실 — 여러 Pickle이 함께 쓰는 온라인 사무실" \
    --homepage "https://${OWNER}.github.io/${NAME}/"
fi

# 2) git 초기화 및 푸시
cd "${HERE}"
if [ ! -d .git ]; then
  git init -q -b main
fi
git add -A
if ! git diff --cached --quiet; then
  git -c user.name="${OWNER}" -c user.email="${OWNER}@users.noreply.github.com" \
    commit -q -m "피클 합동 비서실 첫 배포"
else
  echo "• 커밋할 변경이 없습니다."
fi
git remote remove origin >/dev/null 2>&1 || true
git remote add origin "https://github.com/${REPO}.git"
git push -u origin main

# 3) Pages 배포용 브랜치(gh-pages)도 main과 같은 내용으로 맞춘다
#    Pickle 앱 권한에는 Pages 설정 권한이 없어서, gh-pages 브랜치를 푸시하면
#    GitHub이 Pages를 자동으로 켜고 그 브랜치를 배포합니다.
git push -f origin main:gh-pages >/dev/null 2>&1 \
  && echo "• gh-pages 브랜치를 main과 동기화했습니다." \
  || echo "• gh-pages 동기화에 실패했습니다(무시하고 계속)."

# 4) GitHub Pages 켜기 (이미 켜져 있으면 무시)
echo "• GitHub Pages를 켭니다…"
gh api -X POST "repos/${REPO}/pages" \
  -H "Accept: application/vnd.github+json" \
  -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 \
  && echo "• Pages를 새로 켰습니다." \
  || {
    echo "• Pages API 호출이 거부되었습니다. 노출된 오류:"
    gh api -X POST "repos/${REPO}/pages" \
      -H "Accept: application/vnd.github+json" \
      -f "source[branch]=main" -f "source[path]=/" 2>&1 | head -5 || true
    echo "  → GitHub 웹에서 Settings → Pages 에서 직접 켜 주세요."
  }

URL="https://${OWNER}.github.io/${NAME}/"
echo
echo "▸ 주소: ${URL}"
echo "▸ 첫 배포는 1~2분 걸릴 수 있습니다. 아래로 상태를 확인하세요:"
echo "    curl -s -o /dev/null -w '%{http_code}\\n' ${URL}"
