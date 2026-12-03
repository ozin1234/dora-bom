# 돌아봄 (Dora Bom)

진료 예약 시각에 맞춰 **가는 버스와 돌아오는 버스를 함께 추천**하는 개인 과제용 웹 서비스입니다. 가입할 때 시·군·구를 선택합니다. 왕복 계산은 **경상북도 의성군 비안 행복버스** 일부 구간과 **강원특별자치도 삼척시 70번 도계·미로 ↔ 삼척의료원** 구간에서 제공합니다. 나머지 지역은 자료 준비 중이라고 표시합니다.

> 진료 종료와 중간 정류장 시각은 예상이며 실시간 운행·취소·휴일을 반영하지 않습니다. 이동 전 병원과 운행사에 확인하세요.

## 새 노트북에서 시작하기 (Windows PowerShell)

1. Git, [Node.js 24](https://nodejs.org/), [Eclipse Temurin JDK 21](https://adoptium.net/installation)을 설치합니다. `git --version`, `node --version`, `java -version`으로 확인합니다.
2. `git clone https://github.com/ozin1234/dora-bom.git` 후 `cd dora-bom`을 실행합니다. 저장소가 비공개이므로 GitHub 접근 권한이 필요합니다.
3. 필요하면 `.env.example`을 `.env`로 복사하고 로컬 DB 접속 값을 넣습니다. 기본 H2 파일 DB는 설정 없이 동작합니다.
4. `node --run setup`으로 Maven과 의존성을 준비합니다. Maven은 `.tools/`에 자동 다운로드되며 Git에 포함되지 않습니다.
5. `node --run dev`로 실행하고 [http://localhost:8080](http://localhost:8080)을 엽니다.

루트 명령: `node --run check`, `node --run test`, `node --run build`. 빌드 결과는 `services/api/target/api-0.0.1-SNAPSHOT.jar`이며 웹 소스는 `apps/web/`에서 빌드에 포함됩니다. 실행 중 파일 DB는 `services/api/data/`에 만들어지고 Git에서 제외됩니다.

Sites용 Worker 산출물은 `node --run build` 때 `dist/server/index.js`에 별도로 만들어집니다. D1 스키마를 수정할 때만 pnpm 11.25.0으로 `pnpm install --frozen-lockfile` 후 `pnpm exec drizzle-kit generate`를 실행해 `drizzle/`의 새 마이그레이션을 커밋합니다.

## 바로 확인할 입력

1. 가입 화면에서 **경상북도 → 의성군**을 선택하고 아이디·비밀번호를 입력합니다.
2. 출발 `사천(옥연1리)`, 하차 `안계터미널`, 예약 `2026-12-01 10:00`, 진료 60분, 정류장↔병원 이동 여유 각 15분을 입력합니다.
3. 예상 결과는 **가는 버스 08:10→09:00, 돌아오는 버스 11:30→12:20**입니다. 16:00 예약으로 바꾸면 진료 뒤 귀가 버스가 없다고 표시됩니다.
4. 결과는 최근 확인 기록에 저장됩니다. 같은 요청을 네트워크 오류로 재시도해도 중복 저장되지 않습니다.

안계터미널에서 실제 의료기관까지의 도보 시간은 사용자 입력이며, 해당 기관의 진료 시간·예약 여부는 별도로 확인해야 합니다.

삼척시 계정의 추천 예시: 출발 **도계버스터미널**, 하차 **삼척의료원**, 예약 `2026-12-04 11:00`, 진료 60분, 정류장↔병원 이동 여유 각 15분. 예상 종료는 **12:00**, 귀가 정류장 도착 가능 시각은 **12:15**입니다. 추천 버스는 **70번 09:40→10:28**, 귀가는 **70번 13:42→14:31**입니다. 미로면사무소·도계보건출장소 출발도 선택할 수 있습니다. 삼척시 공식 기점 출발 시각과 KTDB 정류장별 시간표를 비교했으며, 경유 정류장 시각은 추정치로 표시합니다.

## 구성

- `apps/web/`: 사용자 화면, CSS, 브라우저 요청 처리
- `services/api/`: 로컬 Spring Boot 4.2.0 / Java 21 / Maven API
- `services/worker/`: Sites 운영용 Cloudflare Worker API. 같은 화면 계약을 따르며 D1에 계정·세션·조회 기록 저장
- `db/migrations/`: Flyway 스키마, 지역 목록, 의성군 및 삼척시 시간표
- `reference/`: 삼척시 공식 기점 출발 시각과 출처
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
