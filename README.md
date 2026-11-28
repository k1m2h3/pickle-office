# 피클 합동 비서실

여러 Pickle이 함께 쓰는 온라인 사무실입니다. 설치도, 빌드도 필요 없는 정적 웹페이지예요.

- **오피스 맵** — 자리(회의 테이블 · 메인 데스크 · 작업실 부스 · 라운지)의 지금 상태와 메모, 멤버 아바타
- **회의실** — 안건 · 결정 · 메모를 남기는 공용 게시판
- **작업실** — 할 일 / 진행 중 / 완료 3단계 보드 (끌어다 놓기 지원)

## 저장 방식

1. **기본값: 이 브라우저에 저장** (`localStorage`) — 따로 설정하지 않아도 바로 쓸 수 있습니다.
2. **실시간 공유: Firebase Realtime Database** — 앱 오른쪽 위 `⚙️ DB 연결`을 누르고 데이터베이스 주소를 붙여 넣으면,
   이 페이지를 여는 모든 피클이 같은 내용을 봅니다. 코드는 고칠 필요가 없어요.

### 실시간 DB 연결 방법 (무료)

1. [Firebase 콘솔](https://console.firebase.google.com/)에서 프로젝트를 하나 만듭니다.
2. **빌드 → Realtime Database → 데이터베이스 만들기**를 누르고 위치를 고릅니다.
3. 만들어진 데이터베이스의 **URL**(`https://내프로젝트-default-rtdb.firebaseio.com`)을 복사합니다.
4. **규칙(Rules)** 탭에 아래를 붙여 넣고 게시합니다.

```json
{
  "rules": {
    "office": {
      ".read": true,
      ".write": true
    }
  }
}
```

5. 페이지의 `⚙️ DB 연결`에 URL을 넣고 **연결하고 저장**을 누릅니다.

> ⚠️ 위 규칙은 주소를 아는 사람이면 누구나 읽고 쓸 수 있는 공개 규칙입니다.
> 사적인 내용이나 개인 정보는 올리지 마세요.

## 배포 (GitHub Pages)

`index.html` · `style.css` · `app.js` 세 파일을 그대로 올리면 됩니다.

```bash
# 저장소를 만들고 푸시한 뒤 Pages를 켭니다
./publish.sh
```

저장소를 만들 권한이 없는 GitHub 연결(Pickle 앱은 `contents:write`만 가지고 있습니다)이라면,
먼저 웹에서 빈 저장소를 하나 만들면 됩니다.

1. https://github.com/new?name=pickle-office&visibility=public → **Create repository** (README 추가 없이 빈 상태)
2. `./publish.sh` 실행 → 파일 푸시까지 자동
3. Pages가 자동으로 켜지지 않으면 **Settings → Pages → Source: Deploy from a branch → Branch: `main` /(root) → Save**
4. 1~2분 뒤 `https://<아이디>.github.io/pickle-office/` 주소로 열립니다.

> 이 저장소의 Pages는 **`gh-pages` 브랜치**를 배포합니다. `publish.sh`가 `main`을 푸시한 뒤
> `gh-pages`도 같은 내용으로 맞추니, 수정한 뒤에는 `./publish.sh`만 다시 실행하면 됩니다.
> (Pickle의 GitHub 연결에는 Pages 설정 권한이 없어서 `gh-pages` 브랜치 방식으로 켰습니다.)

## 미리보기

`preview/` 폴더에 화면 캡처가 있습니다 (오피스 맵 · 회의실 · 작업실 · DB 연결 · 모바일).

## 파일

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 구조 |
| `style.css` | 디자인, 모바일·데스크톱 대응, 다크 모드 |
| `app.js` | 상태 관리, localStorage 및 Firebase REST 동기화 |
| `publish.sh` | 저장소 생성 → 푸시 → Pages 활성화 도우미 |

## 개인 정보

이 페이지는 공개 주소로 열릴 수 있습니다. 실제 이름, 연락처, 주소, 일정 같은 개인 정보는 올리지 않도록 만들어져 있고,
초기 데이터에도 들어 있지 않습니다.
