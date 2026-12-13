# 돌아봄 (Dora Bom)

가입 지역에서 출발지와 병원을 고르면 진료 예약에 맞춘 왕복 경로를 찾습니다. 전국 269개 가입 지역에 건강보험심사평가원 병원 목록을 연결했습니다. 선택한 장소와 날짜의 대중교통·도보 후보는 Transitous가 제공합니다. 갈 때는 접수 기한 안에 도착하는 후보 중 가장 늦게 출발하는 편, 올 때는 예상 진료 종료 후 가장 빨리 귀가하는 편을 표시합니다.

[삼척 과제 시연 및 평가표 대조](docs/overview.md) · [검증 기록](docs/verification.md)

## 새 노트북에서 시작하기 (Windows PowerShell)

1. Git, [Node.js 24](https://nodejs.org/), [Eclipse Temurin JDK 21](https://adoptium.net/installation)을 설치합니다. `git --version`, `node --version`, `java -version`으로 확인합니다.
2. `git clone https://github.com/ozin1234/dora-bom.git` 후 `cd dora-bom`을 실행합니다.
3. 필요하면 `.env.example`을 `.env`로 복사하고 로컬 DB 접속 값을 넣습니다. 기본 H2 파일 DB는 설정 없이 동작합니다.
4. `node --run setup`으로 Maven과 의존성을 준비합니다. Maven은 `.tools/`에 자동 다운로드되며 Git에 포함되지 않습니다.
5. `node --run dev`로 실행하고 [http://localhost:8080](http://localhost:8080)을 엽니다.

루트 명령: `node --run check`, `node --run test`, `node --run build`. 빌드 결과는 `services/api/target/api-0.0.1-SNAPSHOT.jar`이며 웹 소스는 `apps/web/`에서 빌드에 포함됩니다. 실행 중 파일 DB는 `services/api/data/`에 만들어지고 Git에서 제외됩니다.

Sites용 Worker 산출물은 `node --run build` 때 `dist/server/index.js`에 별도로 만들어집니다. D1 스키마를 수정할 때만 pnpm 11.25.0으로 `pnpm install --frozen-lockfile` 후 `pnpm exec drizzle-kit generate`를 실행해 `drizzle/`의 새 마이그레이션을 커밋합니다.

## 바로 확인할 입력

1. 서울특별시 종로구로 가입하고 출발지에 **광화문역**을 입력해 정류장·역 **광화문**을 고릅니다.
2. 병원은 **서울대학교병원 (대학로 101)**, 예약은 운행 시간표 범위 내의 다음 평일 **11:00**, 예상 진료 시간 60분, 접수 여유 15분으로 선택합니다.
3. 왕복 경로 찾기를 누르면 병원 도착 마감 10:45와 예상 진료 종료 12:00을 적용합니다. 각 방향에 추천 출발·도착 시각과 도보·승하차·환승 구간이 표시됩니다. 운행편이 없는 방향은 따로 안내합니다.
4. **이 일정 저장**으로 계정에 저장하고 다시 로그인해 열 수 있습니다. 동일 요청을 재시도하면 한 건만 저장됩니다.

전국 지역 선택과 실제 노선 수록 범위는 다릅니다. 검색일·운행사·지도 데이터에 따라 경로가 없거나 시각이 달라집니다. 병원 예약 자체와 교통편 운행 여부는 해당 기관에 확인하세요.

## 구성

- `apps/web/`: 사용자 화면, CSS, 브라우저 요청 처리
- `services/api/`: 로컬 Spring Boot 4.2.0 / Java 21 / Maven API
- `services/worker/`: Sites 운영용 Cloudflare Worker API. 같은 화면 계약을 따르며 D1에 계정·세션·조회 기록 저장
- `db/migrations/`: Flyway 스키마, 지역 목록, 의성군 및 삼척시 시간표
- `reference/`: 지역별 병원 좌표 목록 및 이전 삼척시 시간표
- `scripts/`: 루트 명령
- `docs/`: 문제 정의, API 계약, 데이터 출처, 검증 기록
- `.github/workflows/`: PR 검사·테스트·빌드

## 환경변수

| 이름 | 용도 | 로컬 필수 | 별도 Spring 호스팅 |
|---|---|---:|---:|
| `PORT` | 서버 포트 | 아니요 | 호스트에 따라 |
| `DB_URL` | JDBC 주소 | 아니요 | 예 |
| `DB_USER` | DB 사용자 | 아니요 | 예 |
| `DB_PASSWORD` | DB 비밀번호 | 아니요 | 예 |

로컬 기본값은 파일 기반 H2입니다. 위 DB 환경변수는 Spring 서버를 별도로 호스팅할 때만 필요합니다. Sites 운영은 별도 D1 바인딩 `DB`를 사용하며 DB 비밀번호가 없습니다. `.env`는 로컬 Spring 개발에서만 `scripts/run.mjs`가 읽습니다. 과거 프로젝트 키는 사용하지 않습니다.

## 환경 구분

| 환경 | 주소 | 데이터 |
|---|---|---|
| 로컬 | http://localhost:8080 | `services/api/data/` H2 파일 |
| 미리보기 | 아직 없음 | 별도 DB 필요 |
| 운영 | https://dora-bom.hydroai4.chatgpt.site | 돌아봄 전용 Sites D1 |

소스와 배포 산출물은 분리되어 있습니다. 운영 배포나 GitHub PR 상태는 [검증 기록](docs/verification.md)에 따로 기록합니다.

Sites 배포와 데이터 분리 방법은 [배포 절차](docs/deployment.md)에 있습니다. Dockerfile은 Spring 서버를 별도 호스트에 배포할 때만 사용합니다.

## 라이선스와 출처

돌아봄 애플리케이션 코드는 [MIT](LICENSE)로 공개합니다. 병원·행정·교통·지도 데이터에는 각 제공자의 이용 조건이 적용됩니다. [데이터 출처](docs/data-sources.md)와 [Transitous 이용 정책](https://transitous.org/api/)을 확인하세요.
