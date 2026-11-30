# 배포 준비

웹과 API를 하나의 Spring Boot 컨테이너로 제공합니다. `Dockerfile`은 검증한 저장소 소스에서 jar를 다시 빌드합니다. 로컬 H2 파일은 컨테이너 재시작 때 보존되지 않으므로 공개 서비스에는 별도 PostgreSQL이 필요합니다.

## Render에서 설정할 때

1. 새 Render 계정 또는 기존 계정을 GitHub의 **이 저장소만** 읽을 수 있게 연결합니다. 기존 K-ROAD 서비스와 DB는 사용하지 않습니다.
2. 새 PostgreSQL을 만들고 접속 주소·사용자·비밀번호를 기록합니다. 수업 발표 후에도 데이터를 유지할 계획이라면 요금제와 백업 정책을 먼저 결정합니다.
3. 새 Web Service에서 비공개 `ozin1234/dora-bom`의 `main`을 선택하고 Docker 런타임을 사용합니다. 헬스 체크 경로는 `/api/health`입니다.
4. 서비스 비밀변수 `DB_URL=jdbc:postgresql://호스트:포트/DB명`, `DB_USER`, `DB_PASSWORD`를 설정합니다. 호스트가 `PORT`를 주입하면 그대로 사용합니다. 값을 GitHub에 커밋하지 않습니다.
5. 최초 시작 시 Flyway V1→V2→V3이 자동 적용됩니다. 기존 DB에 적용할 때는 먼저 백업합니다. 배포 후 `/api/health`와 비로그인 `/api/plans` 차단, 가입→왕복 결과→기록까지 확인합니다.
6. 운영 URL과 배포된 커밋을 README와 검증 기록에 적습니다. 로컬·운영 DB와 주소는 서로 구분합니다.

[Render 무료 서비스 안내](https://render.com/docs/free)에 따르면 무료 웹 서비스는 유휴 시 중단되고 무료 PostgreSQL에는 만료 조건이 있습니다. 지속 운영 계획은 계정 소유자가 선택해야 합니다. 실제 운영 배포는 계정 연결과 DB 준비 후 검증합니다.
