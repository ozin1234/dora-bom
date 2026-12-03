# Sites 배포

돌아봄 운영 서비스는 K-ROAD와 같은 Sites의 Cloudflare Workers와 D1 방식을 사용합니다. 프로젝트 ID와 D1은 **돌아봄 전용**입니다. K-ROAD의 코드·DB·환경변수·배포는 사용하지 않습니다.

## 구성

- GitHub `main`: 원본 소스, Windows 로컬 Spring API, Sites Worker API, 검증 코드
- Sites 소스 저장소: 검증한 동일 소스 상태를 별도로 저장
- `scripts/build-sites.mjs`: 웹 소스, 공식 시·군·구 목록, 의성군 시각표와 삼척시 출발 시각 안내를 읽어 Worker 산출물 생성
- `drizzle/`: Sites D1의 계정·세션·조회 기록 스키마 마이그레이션
- `.openai/hosting.json`: 돌아봄 Site ID와 `DB` 바인딩. 비밀값 없음

## 적용 순서

1. GitHub PR에서 `node --run check`, `test`, `build`를 통과시킵니다. Worker 테스트는 빈 SQLite DB에 Drizzle 마이그레이션을 적용해 가입→왕복 계산→기록→재시도·권한을 확인합니다.
2. `main` 소스를 별도 Sites 소스 체크아웃에 동기화하고 `node scripts/build-sites.mjs`로 `dist/server/index.js`를 만듭니다.
3. Sites에 이 소스 커밋과 같은 산출물을 저장하고 배포합니다. Sites가 D1 마이그레이션을 먼저 적용합니다. 기존 D1 데이터는 삭제하지 않습니다.
4. 운영 HTTPS에서 `/api/health`, 지역 269개, 가입·진료 왕복 결과·기록, 비로그인 차단을 확인합니다. 실제 운행 요일·휴일은 확인되지 않았다는 안내를 유지합니다.

로컬 H2와 운영 D1은 서로 다른 데이터 저장소입니다. 계정과 기록이 자동으로 이동하지 않습니다. 운영 주소는 [돌아봄](https://dora-bom.hydroai4.chatgpt.site)이며, 사용자의 요청으로 공개 접근으로 설정했습니다. 계정·조회 기록 API는 세션 인증을 요구합니다.
