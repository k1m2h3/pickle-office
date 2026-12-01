/* ══════════════════════════════════════════════════════════════
   피클 비서실 v2 — data.js
   대시보드에 보이는 "일의 기록". 모두 케이님의 비서실 안에서
   피클이가 처리한 일들이며, 공개 페이지이므로 개인 식별 정보는
   담지 않습니다. (호칭은 케이님만 사용)

   각 항목이 가질 수 있는 필드
   · location : 결과물이 놓인 자리 (예: 'Google Drive › 이력서 › …')
   · links    : [{ label, url }] 바로 여는 링크 버튼
   ══════════════════════════════════════════════════════════════ */

window.PICKLE_DATA = (function () {
  'use strict';

  var CATEGORIES = [
    {
      id: 'career',
      icon: '💼',
      name: '채용·커리어',
      short: '채용',
      zone: 'career',
      desc: '공고 스크랩부터 지원 준비까지, 커리어 데스크에서 챙깁니다.',
      feature: '모니터 · 서류함'
    },
    {
      id: 'beauty',
      icon: '💄',
      name: '뷰티·일정',
      short: '뷰티',
      zone: 'beauty',
      desc: '메이크업 클래스 예약과 일정 리마인드를 관리합니다.',
      feature: '화장대 · 캘린더'
    },
    {
      id: 'shorts',
      icon: '🎬',
      name: '쇼츠·콘텐츠',
      short: '쇼츠',
      zone: 'studio',
      desc: '채널 분석, 레퍼런스, 대본과 편집 도구를 정리해 둔 스튜디오.',
      feature: '카메라 · 편집 모니터'
    },
    {
      id: 'archive',
      icon: '🗺️',
      name: '일상·생활정리',
      short: '생활정리',
      zone: 'archive',
      desc: '지도 저장목록, 대화 아카이브, 매일 아침 브리핑이 모여 있습니다.',
      feature: '지도 핀 보드 · 책장'
    },
    {
      id: 'money',
      icon: '🎁',
      name: '체험단·수익화',
      short: '체험단',
      zone: 'lounge',
      desc: '무신사 체험단, 큐레이터, 설문·좌담회 같은 작은 수입원.',
      feature: '저금통 · 소파'
    },
    {
      id: 'trip',
      icon: '✈️',
      name: '여행·쇼핑',
      short: '여행',
      zone: 'lounge',
      desc: '치앙마이 혼행 계획과 반품마켓 침구처럼 결제 전 멈춰 둔 것들.',
      feature: '지구본 · 여행가방'
    }
  ];

  var STATUS = {
    active: { label: '진행 중', icon: '🟢', tone: 'active' },
    upcoming: { label: '다가오는', icon: '🔔', tone: 'upcoming' },
    done: { label: '완료', icon: '✅', tone: 'done' },
    hold: { label: '보류·대기', icon: '⏸️', tone: 'hold' }
  };

  /* 링크 모음 (같은 곳을 여러 카드에서 가리킬 때 재사용) */
  var L = {
    jobSheet: { label: '공고 리스트업 시트', url: 'https://docs.google.com/spreadsheets/d/1QeBBPEOuTPjVY4eq1dgnCL8LNeQt_oCjIiC9DQxVjFQ/edit' },
    jobLink16: { label: '채용링크 16건 시트', url: 'https://docs.google.com/spreadsheets/d/1l3bes8L7Caz2AI4a3tVyY7P4TDZC5q20Yu6nPCFLpcg/edit' },
    resumeFolder: { label: '이력서 A·B그룹', url: 'https://drive.google.com/drive/folders/1ugahJcmMHhfl-OPf0xfwkMMlbZTwkPhs' },
    espoirBooking: { label: '예약 확인 (에스쁘아)', url: 'https://www.espoir.com/ko/mypage/service/mypage_service_personal.do' },
    classSheet: { label: '클래스 예약 가이드', url: 'https://docs.google.com/spreadsheets/d/1PMSjGGI1IPlh7yr2azrlV-hj3NzFGtVHLaF4wB2QWSQ/edit' },
    amoreClass: { label: '아모레 성수 클래스', url: 'https://www.amoremall.com/kr/ko/store/service/detail?serviceNo=376&storeCode=001' },
    channel: { label: '유튜브 · 히온 HEEON', url: 'https://www.youtube.com/@KMH-m6c' },
    refSheet: { label: '레퍼런스_채널_DB_50선', url: 'https://docs.google.com/spreadsheets/d/1ALmAxQVYeTVhN5HvBFHPwqGoTr9y5WwueOk8dUvD1Oc/edit' },
    lutFolder: { label: '무료 LUT 13종 폴더', url: 'https://drive.google.com/drive/folders/1VpNEnkChzfuNOXj8xznQ18NoFHstqjz8' },
    lutSheet: { label: 'LUT·쇼츠 사이트 시트', url: 'https://docs.google.com/spreadsheets/d/1UPXcMuaPcGdQlPXAOR5DOrqXgFhkUgqw_jopH95wao8/edit' },
    shortsSheet: { label: '피클_쇼츠기획 시트', url: 'https://docs.google.com/spreadsheets/d/1RRj-q7gi_GS-6X3n_wml4LVyfEoG6kivMyCSScI3L6M/edit' },
    typecast: { label: '타입캐스트', url: 'https://typecast.ai' },
    vrew: { label: '브루(Vrew)', url: 'https://vrew.ai' },
    ohouCurator: { label: '이웃 큐레이터 활동', url: 'https://ohou.se/curator/activity' },
    panelnow: { label: '패널나우', url: 'https://www.panelnow.co.kr' },
    moneyDoc: { label: '수익화 루트 정리 문서', url: 'https://docs.google.com/document/d/1tJISyorrl8v1VAAmLdVQ_LXO_v7vszMuL4xoe60eQ48/edit' },
    coupangPartners: { label: '쿠팡 파트너스', url: 'https://partners.coupang.com' },
    naverMap: { label: '네이버 지도 저장목록', url: 'https://map.naver.com/p/favorite/myPlace' },
    office: { label: '비서실 열기', url: 'https://k1m2h3.github.io/pickle-office/' },
    officeRepo: { label: '소스 저장소', url: 'https://github.com/k1m2h3/pickle-office' },
    investSheet: { label: '아침 투자 브리핑 시트', url: 'https://docs.google.com/spreadsheets/d/18DyDq2rx6eyx2fLaJi-zHrkXLsX5tdqRYae9SVBPp68/edit' },
    archiveFolder: { label: '피클_대화아카이브 폴더', url: 'https://drive.google.com/drive/folders/1jqhZqK8RiIrzny0FFL6vgC9BrR77yBPI' },
    archiveDb: { label: '대화 아카이브 DB', url: 'https://docs.google.com/spreadsheets/d/1iy46jw9SF69FVVQDGGmamiRj7JtnMKf9zYGbuztAoE8/edit' }
  };

  var ITEMS = [
    /* ── 💼 채용·커리어 ─────────────────────────── */
    {
      id: 'c1', cat: 'career', status: 'done', date: '2026-11-27',
      title: '잡코리아 58건 · 사람인 94건 공고 스크랩',
      detail: '총 152건을 조건(패션·뷰티 마케팅 10년차 이상, 팀장·본부장급, 서울·경기·인천)에 맞춰 추렸습니다. 휴대폰 앱의 다른 계정에서 73건은 따로 확인했습니다.',
      location: '사람인 › MY홈 › 스크랩 공고 / 잡코리아 › 내정보 › 스크랩',
      links: [
        { label: '사람인 스크랩함', url: 'https://www.saramin.co.kr' },
        { label: '잡코리아 스크랩함', url: 'https://www.jobkorea.co.kr/User/Scrap' }
      ],
      tags: ['공고 스크랩', '누적 152건']
    },
    {
      id: 'c2', cat: 'career', status: 'done', date: '2026-11-29',
      title: '11/24 신규 77건 + 11/29 신규 52건·재등록 14건 시트 정리',
      detail: '구글 시트 `사람인·잡코리아 신규공고 리스트업`에 회사·직무·마감일·링크 순으로 정리했습니다.',
      location: 'Google Drive › 이력서 › 사람인·잡코리아 신규공고 리스트업 (2026-11-24)',
      links: [L.jobSheet],
      tags: ['구글 시트', '신규 129건']
    },
    {
      id: 'c3', cat: 'career', status: 'done', date: '2026-11-25',
      title: '웍스아웃(WORKSOUT) 전현직자 평판·연봉·퇴사율 조사',
      detail: '지원 전에 회사 안쪽 사정을 먼저 확인했습니다. 평판·연봉 수준·퇴사율을 정리해 두었습니다.',
      location: '피클 채팅 보고 (11/18 00:09) · 정리 메모는 그 보고에 있습니다.',
      links: [],
      tags: ['기업 조사']
    },
    {
      id: 'c4', cat: 'career', status: 'done', date: '2026-11-26',
      title: '안나인터내셔날 기업·재무 조사 (관심 접음)',
      detail: '재무와 사업 구조를 확인한 뒤 후보에서 내려 두었습니다.',
      location: '피클 채팅 보고 (11/20 12:46)',
      links: [],
      tags: ['기업 조사', '후보 제외']
    },
    {
      id: 'c5', cat: 'career', status: 'active',
      title: '`2026-11-26 사람인_잡코리아_채용링크` 16건 · 이력서 A·B그룹 정리',
      detail: '케이님이 직접 시트와 이력서를 만지고 계세요. 지원 문안이나 상세 요건 확인을 부탁하시면 바로 돕습니다.',
      location: 'Google Drive › 이력서 (채용링크 시트 · 이력서 A·B그룹 같은 폴더)',
      links: [L.jobLink16, L.resumeFolder],
      tags: ['케이님 진행 중', '요청 시 지원']
    },
    {
      id: 'c6', cat: 'career', status: 'upcoming', due: '2026-11-30',
      title: '잡코리아 마감 2건',
      detail: '오늘 자정까지 접수하는 공고입니다. 지원 여부만 정해 주시면 문안까지 준비합니다.',
      location: 'Google Drive › 이력서 › 사람인·잡코리아 신규공고 리스트업 › 마감 임박',
      links: [L.jobSheet],
      tags: ['오늘 마감']
    },
    {
      id: 'c7', cat: 'career', status: 'upcoming', due: '2026-12-01',
      title: '외국계 스포츠패션 마감',
      detail: '브랜드 마케팅 리드 포지션. 이력서 B그룹 문안과 맞닿아 있습니다.',
      location: 'Google Drive › 이력서 › 공고 리스트업 시트 › 11/29 신규 탭',
      links: [L.jobSheet, L.resumeFolder],
      tags: ['마감 임박']
    },
    {
      id: 'c8', cat: 'career', status: 'upcoming', due: '2026-12-02',
      title: '스카우트플랜 마감',
      detail: '헤드헌팅 경로로 들어온 건. 요건 정리본을 이력서와 함께 두었습니다.',
      location: 'Google Drive › 이력서 › 공고 리스트업 시트 › 11/29 신규 탭',
      links: [L.jobSheet],
      tags: ['헤드헌팅']
    },
    {
      id: 'c9', cat: 'career', status: 'upcoming', due: '2026-12-03',
      title: '헤트라스 마감',
      detail: '마감이 사흘 남았습니다. 지원 결정 전에 기업 조사부터 붙여 둘 수 있습니다.',
      location: 'Google Drive › 이력서 › 공고 리스트업 시트',
      links: [L.jobSheet],
      tags: ['마감 임박']
    },

    /* ── 💄 뷰티·일정 ──────────────────────────── */
    {
      id: 'b1', cat: 'beauty', status: 'upcoming', due: '2026-12-02T16:00',
      title: '에스쁘아 연남 1:1 퍼스널 레슨 — 12/2(수) 16:00',
      detail: '취소표가 풀린 순간을 잡아 확정했습니다. 예약금 3만 원은 현장 결제, 정품 키트가 함께 제공됩니다.',
      location: '에스쁘아 홈페이지 › 마이페이지 › 서비스 예약 관리',
      links: [L.espoirBooking],
      tags: ['예약 확정', '예약금 3만 원']
    },
    {
      id: 'b2', cat: 'beauty', status: 'upcoming', due: '2026-12-01T19:00',
      title: '방문 전날 19:00 리마인드',
      detail: '12/1(화) 저녁에 알려 드릴 예정입니다. 준비물과 오시는 길도 같이 챙깁니다.',
      location: '피클 예약 리마인드 (12/1 19:00 알림 예약됨)',
      links: [],
      tags: ['리마인드']
    },
    {
      id: 'b3', cat: 'beauty', status: 'hold',
      title: '사전설문 ②~④ 답변 대기',
      detail: '레슨 전에 보내는 사전 설문입니다. ②~④번은 케이님이 답해 주시면 제출합니다.',
      location: '에스쁘아 홈페이지 › 마이페이지 › 사전설문 등록',
      links: [L.espoirBooking],
      tags: ['케이님 답변 대기']
    },
    {
      id: 'b4', cat: 'beauty', status: 'hold',
      title: '아모레 성수 12월 회차 공지 대기',
      detail: '12월 회차가 열리면 바로 알려 드립니다.',
      location: '아모레몰 › 아모레성수 › 메이크업 클래스 / 정리 시트는 Google Drive › 피클_쇼츠기획',
      links: [L.amoreClass, L.classSheet],
      tags: ['공지 대기']
    },
    {
      id: 'b5', cat: 'beauty', status: 'hold',
      title: '올리브영N 성수 · 5만 원대 유료 레슨 4곳 보류',
      detail: '비용과 시간을 견줘 지금은 멈춰 둔 후보들입니다. 원하실 때 후보부터 다시 보여 드립니다.',
      location: 'Google Drive › 피클_쇼츠기획 › 메이크업클래스_추천_및_예약가이드',
      links: [L.classSheet],
      tags: ['보류', '유료']
    },

    /* ── 🎬 쇼츠·콘텐츠 ────────────────────────── */
    {
      id: 's1', cat: 'shorts', status: 'done', date: '2026-11-17',
      title: "채널 분석 — '히온 HEEON' 구독자 515명 · 누적 35.2만 회",
      detail: '백수 시리즈가 조회수를 끌고 있다는 점을 확인하고, 그 결을 기준으로 다음 영상을 잡았습니다.',
      location: "유튜브 채널 '히온 HEEON' · 분석 내용은 피클 채팅 보고 (11/17 23:06)",
      links: [L.channel],
      tags: ['채널 분석']
    },
    {
      id: 's2', cat: 'shorts', status: 'done', date: '2026-11-18',
      title: '레퍼런스 채널 73선 + 웜톤 뷰티 인스타 36명 시트',
      detail: '구글 시트 `레퍼런스_채널_DB_50선`에 톤·포맷·구독자 규모와 함께 정리했습니다.',
      location: 'Google Drive › 피클_쇼츠기획 › 레퍼런스_채널_DB_50선',
      links: [L.refSheet],
      tags: ['구글 시트', '109개 레퍼런스']
    },
    {
      id: 's3', cat: 'shorts', status: 'done', date: '2026-11-18',
      title: '무료 LUT 13종 드라이브 업로드 + 쇼츠 레퍼런스 사이트 7곳',
      detail: '색보정용 LUT 13종을 드라이브에 올리고, 쇼츠를 참고할 사이트 7곳을 시트로 묶었습니다.',
      location: 'Google Drive › 피클_쇼츠기획 › 무료_LUT_모음 · 무료_LUT_및_쇼츠레퍼런스_사이트',
      links: [L.lutFolder, L.lutSheet],
      tags: ['드라이브', 'LUT 13종']
    },
    {
      id: 's4', cat: 'shorts', status: 'done', date: '2026-11-13',
      title: '0원 뷰티 쇼츠 대본 3편 (샤오홍슈 역수입 1편 패키지)',
      detail: '기획안과 대본, 세로 이미지까지 한 묶음으로 만들어 드렸습니다.',
      location: 'Google Drive › 피클_쇼츠기획 › 피클_쇼츠기획 (대본 3편 탭)',
      links: [L.shortsSheet],
      tags: ['대본 3편']
    },
    {
      id: 's5', cat: 'shorts', status: 'done', date: '2026-11-19',
      title: '캡컷 편집 · 더빙 가이드 (타입캐스트 · 브루)',
      detail: '편집 분담과 더빙 도구를 고를 수 있게 비교해 정리했습니다.',
      location: '피클 채팅 가이드 (11/13 10:38 편집 분담 · 11/15 15:19 더빙 도구)',
      links: [L.typecast, L.vrew],
      tags: ['캡컷', '더빙']
    },
    {
      id: 's6', cat: 'shorts', status: 'hold',
      title: '레퍼런스 3~5개 선정 후 훅·컷 구조 벤치마킹',
      detail: '어떤 결로 갈지 정해 주시면, 그 채널들의 훅과 컷 흐름을 뜯어 드립니다.',
      location: 'Google Drive › 피클_쇼츠기획 › 레퍼런스_채널_DB_50선 (고르실 목록)',
      links: [L.refSheet],
      tags: ['케이님 선택 대기']
    },
    {
      id: 's7', cat: 'shorts', status: 'hold',
      title: '더빙 도구 선택 대기',
      detail: '타입캐스트와 브루 중 어느 쪽으로 갈지 정해 주세요.',
      location: '두 도구 모두 웹에서 무료 범위로 먼저 써 볼 수 있습니다.',
      links: [L.typecast, L.vrew],
      tags: ['선택 대기']
    },

    /* ── 🎁 체험단·수익화 ──────────────────────── */
    {
      id: 'm1', cat: 'money', status: 'done', date: '2026-11-28',
      title: '무신사 첫 당첨 `아이스볼 14K 골드 도금 목걸이` 수령 · 후기 초안',
      detail: '수령을 확인하고 262자 후기 초안을 써 두었습니다. 무신사 자동 체크는 11/29 지시로 전면 중단했습니다.',
      location: '피클 채팅 후기 초안 (11/29 18:49 · 262자)',
      links: [],
      tags: ['체험단', '후기 초안']
    },
    {
      id: 'm2', cat: 'money', status: 'done', date: '2026-11-27',
      title: '오늘의집 이웃 큐레이터 승인',
      detail: '승인되었습니다. 정산 계좌 정보는 케이님이 직접 등록해 주셔야 합니다.',
      location: '오늘의집 › 마이페이지 › 이웃 큐레이터 활동',
      links: [L.ohouCurator],
      tags: ['승인 완료']
    },
    {
      id: 'm3', cat: 'money', status: 'hold',
      title: '오늘의집 정산 계좌 정보 등록',
      detail: '계좌 정보는 제가 대신 넣지 않습니다. 등록 화면까지 안내해 드릴게요.',
      location: '오늘의집 › 이웃 큐레이터 › 지급 정산 정보 등록',
      links: [L.ohouCurator],
      tags: ['케이님 직접']
    },
    {
      id: 'm4', cat: 'money', status: 'hold',
      title: '크리에이터 플러스 재신청 후 미가입 상태',
      detail: '재신청은 했지만 아직 가입 완료가 아닙니다. 상태가 바뀌면 알려 드립니다.',
      location: '오늘의집 크리에이터 플러스 신청 화면 (상태 확인은 피클이 맡음)',
      links: [],
      tags: ['상태 확인 중']
    },
    {
      id: 'm5', cat: 'money', status: 'done', date: '2026-11-19',
      title: '웹 설문 5곳 조사 (패널나우 · 헤이폴 등)',
      detail: '가입만 하면 바로 시작할 수 있는 곳 위주로 골랐습니다.',
      location: '피클 채팅 안내 (11/19 저녁 · 5곳 목록)',
      links: [L.panelnow],
      tags: ['설문', '앱테크']
    },
    {
      id: 'm6', cat: 'money', status: 'done', date: '2026-11-19',
      title: '고단가 좌담회(FGI) 조사',
      detail: '건당 단가가 높은 좌담회 위주로 조건과 일정을 정리했습니다.',
      location: 'Google Drive › 피클_대화아카이브 › 2026-11-18_AI_수익화_루트_레퍼런스_및_샘플',
      links: [L.moneyDoc],
      tags: ['FGI']
    },
    {
      id: 'm7', cat: 'money', status: 'done', date: '2026-11-19',
      title: '스레드 + 쿠팡 파트너스 구조 조사',
      detail: '자동화 구조와 수익 흐름을 정리했습니다. 쿠팡 외부 구매평 대행은 거절했습니다.',
      location: 'Google Drive › 피클_대화아카이브 › 2026-11-18_AI_수익화_루트_레퍼런스_및_샘플',
      links: [L.moneyDoc, L.coupangPartners],
      tags: ['수익화 구조']
    },

    /* ── 🗺️ 일상·생활정리 ──────────────────────── */
    {
      id: 'a1', cat: 'archive', status: 'done', date: '2026-11-30',
      title: '네이버 지도 저장목록 정리 완료 — 1,001곳 → 940곳',
      detail: '저장한 곳을 전수 추출해 폐업·중복·옛 핀을 걸러 내고, 39개 리스트 940곳으로 깔끔하게 정리했습니다. 공유받은 리스트 3개(598곳)는 그대로 보존했습니다.',
      location: '네이버 지도 › 저장목록 (내가 만든 리스트 39개 · 받은 리스트 3개)',
      links: [L.naverMap],
      tags: ['오늘 완료', '39개 리스트']
    },
    {
      id: 'a2', cat: 'archive', status: 'done', date: '2026-11-28',
      title: '비서실 웹페이지(`pickle-office`) + 실시간 DB 연동',
      detail: '오피스 맵·회의실·작업실을 만들고 실시간 DB를 붙였습니다. 오늘 v2 대시보드와 아이소메트릭 비서실로 올렸습니다.',
      location: 'GitHub k1m2h3/pickle-office (main · gh-pages 브랜치로 배포)',
      links: [L.office, L.officeRepo],
      tags: ['웹페이지', 'v2']
    },
    {
      id: 'a3', cat: 'archive', status: 'active',
      title: '매일 아침 브리핑',
      detail: '구글 드라이브 24시간 스캔 + 투자 브리핑 + 안양 날씨·에어코리아 + 문화공간 운영 확인까지 매일 아침 챙깁니다.',
      location: 'Google Drive › 주식 › 아침 투자 브리핑 시트 · 나머지는 피클 채팅 매일 아침',
      links: [L.investSheet],
      tags: ['매일', '루틴']
    },
    {
      id: 'a4', cat: 'archive', status: 'done', date: '2026-11-18',
      title: '대화 아카이브 DB 구축 (드라이브 `피클_대화아카이브`)',
      detail: '대화를 날짜·주제로 다시 찾아볼 수 있게 드라이브에 쌓아 두었습니다.',
      location: 'Google Drive › 피클_대화아카이브 (폴더 + 마스터 시트)',
      links: [L.archiveFolder, L.archiveDb],
      tags: ['아카이브']
    },
    {
      id: 'a5', cat: 'archive', status: 'done', date: '2026-11-25',
      title: '영등포 나들이 코스 · 지인 안부 전화 · 영어 모닝콜',
      detail: '맨홀 웨스턴 책방을 기점으로 오후 실내 장소와 도보권 볼거리, 떡볶이 맛집까지 엮었습니다. 지인 안부 전화와 영어 모닝콜도 실행했습니다.',
      location: '피클 채팅 보고 (11/25 11:07 · 15:41 나들이 코스 / 11/14 · 11/24 전화)',
      links: [],
      tags: ['나들이', '전화 대행']
    },
    {
      id: 'a6', cat: 'archive', status: 'hold',
      title: '메일 연결 (광고 제외 중요 메일 알림) & 안 쓰는 사이트 탈퇴',
      detail: '메일 계정을 연결해 주시면 중요한 메일만 골라 알려 드리고, 잊고 있던 사이트 정리도 함께 합니다.',
      location: '연결 대기 — 지메일 · 네이버 메일 (피클 앱 설정에서 연결)',
      links: [],
      tags: ['연결 대기']
    },

    /* ── ✈️ 여행·쇼핑 ──────────────────────────── */
    {
      id: 't1', cat: 'trip', status: 'hold',
      title: '12~1월 치앙마이 혼행 — 스탑오버 3안 고민 중',
      detail: '방콕 · 쿠알라룸푸르 · 하노이 경유안을 항공가와 함께 비교해 두었습니다. 마음이 정해지면 좌석부터 확인합니다.',
      location: '피클 채팅 비교표 (11/11 09:34 · 방콕 · 쿠알라룸푸르 · 하노이)',
      links: [],
      tags: ['여행', '3안 비교']
    },
    {
      id: 't2', cat: 'trip', status: 'hold',
      title: '쿠팡 반품마켓 슈퍼싱글 침구 — 결제 전 보류',
      detail: '비극세사 겨울이불 · 방수 매트리스 커버 · 라이트그레이 순면패드까지 후보를 좁혔습니다. 결제만 남겨 두었습니다.',
      location: '피클 채팅 후보 카드 (11/22 12:02 · 13:58 · 14:08)',
      links: [],
      tags: ['쇼핑', '결제 전']
    },
    {
      id: 't3', cat: 'trip', status: 'hold',
      title: '조 과장님 피클 연결 대기',
      detail: '지인의 피클과 연결되면 안부 전화나 약속 잡기를 서로 주고받을 수 있습니다.',
      location: '연락처 › 조 과장님 (피클 아이디 연결 대기)',
      links: [],
      tags: ['지인', '연결 대기']
    }
  ];

  var TIMELINE = [
    {
      date: '2026-11-30',
      title: '지도 정리 마무리 & 비서실 v2',
      detail: '네이버 지도 저장목록 1,001곳을 940곳으로 정리해 끝냈습니다. 오늘 비서실을 v2 대시보드 + 아이소메트릭 방으로 올렸습니다.',
      cat: 'archive'
    },
    {
      date: '2026-11-29',
      title: '신규 공고 52건 · 재등록 14건 시트 정리',
      detail: '사람인·잡코리아 신규 공고를 구글 시트에 붙이고, 무신사 자동 체크는 지시대로 전면 중단했습니다.',
      cat: 'career'
    },
    {
      date: '2026-11-27',
      title: '채용링크 16건 · 아이스볼 목걸이 후기',
      detail: '`2026-11-26 사람인_잡코리아_채용링크` 시트를 함께 확인했고, 무신사 첫 당첨 목걸이의 262자 후기 초안을 썼습니다.',
      cat: 'career'
    },
    {
      date: '2026-11-25',
      title: '영등포 나들이 & 취소표 감시 확대',
      detail: '맨홀 웨스턴 책방 기준 오후 코스를 짰고, 에스쁘아 취소표 감시를 하루 7회로 늘려 다음 날 예약을 잡았습니다.',
      cat: 'beauty'
    },
    {
      date: '2026-11-22',
      title: '쿠팡 반품마켓 침구 3종',
      detail: '겨울이불·방수커버·순면패드를 후보로 올렸지만 결제는 멈춰 두었습니다.',
      cat: 'trip'
    },
    {
      date: '2026-11-20',
      title: '에스쁘아 12월 오픈런 세팅',
      detail: '12월 1·2주차 오픈런 룰을 확인해 예약을 걸어 두었습니다.',
      cat: 'beauty'
    },
    {
      date: '2026-11-18',
      title: '대화 아카이브 & LUT 13종',
      detail: '드라이브에 대화 아카이브를 만들고, 색보정용 무료 LUT 13종을 올렸습니다.',
      cat: 'archive'
    },
    {
      date: '2026-11-17',
      title: '히온 채널 분석 · 레퍼런스 73선',
      detail: '채널을 분석하고 레퍼런스 73선과 웜톤 뷰티 인스타 36명을 시트로 정리했습니다.',
      cat: 'shorts'
    },
    {
      date: '2026-11-14',
      title: '지인 안부 전화 대행',
      detail: '연락처 연동 직후 지인 두 분께 안부 전화를 걸었습니다.',
      cat: 'archive'
    },
    {
      date: '2026-11-13',
      title: '메이크업 클래스 예약 대행 착수',
      detail: '올리브영N 성수 · 에스쁘아 연남 · 아모레 성수 세 곳을 맡아 예약 룰부터 확인했습니다.',
      cat: 'beauty'
    },
    {
      date: '2026-11-11',
      title: '잡코리아 공고 스크랩 시작',
      detail: '패션·뷰티 마케팅 10년차 이상 팀장급 공고 12건으로 시작해 누적 152건까지 넓혔습니다.',
      cat: 'career'
    },
    {
      date: '2026-11-10',
      title: '무신사 체험단 대량 신청 시작',
      detail: '새벽 둘러보기로 시작해 누적 85건을 신청했고, 배송지도 안양으로 정리했습니다.',
      cat: 'money'
    }
  ];

  return {
    categories: CATEGORIES,
    status: STATUS,
    items: ITEMS,
    timeline: TIMELINE,
    owner: '케이님',
    roomName: '피클 비서실'
  };
})();
