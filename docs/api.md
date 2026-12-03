# API 계약

JSON 요청·응답. 오류는 `{ "code": "...", "message": "..." }` 형식입니다. 세션 쿠키는 HttpOnly, SameSite=Strict입니다. 가입·로그인 응답의 `csrfToken`을 이후 POST 요청의 `X-CSRF-Token`에 넣습니다.

| 메서드·경로 | 동작 |
|---|---|
| `GET /api/health` | 서버 상태 |
| `GET /api/regions` | 가입용 시·도/시·군·구 목록 |
| `POST /api/auth/signup` | `{username,password,regionCode}` 가입 및 로그인 |
| `POST /api/auth/login` | `{username,password}` 로그인 |
| `GET /api/auth/me` | 현재 계정/지역 |
| `POST /api/auth/logout` | 로그아웃 |
| `GET /api/stops` | 가입 지역의 제공 정류장 |
| `GET /api/region-guide` | 가입 지역의 공식 참고 시간표. 삼척시는 `DEPARTURE_ONLY`, 그 외 지역은 `null` |
| `POST /api/plans` | 왕복 일정 계산 및 저장 |
| `GET /api/plans` | 본인의 최근 조회 기록 |
| `GET /api/plans/{id}` | 본인의 한 조회 결과 |

`POST /api/plans` 예시:

```json
{"originStopId":1,"targetStopId":3,"appointmentAt":"2026-12-01T10:00:00","visitMinutes":60,"walkMinutes":15,"idempotencyKey":"sample-request-001"}
```

`walkMinutes`는 정류장과 진료 장소 사이 **각 방향**에 적용합니다. `idempotencyKey`가 같고 입력도 같으면 저장된 결과를 돌려주며, 같은 키에 다른 입력이면 `409 IDEMPOTENCY_CONFLICT`를 돌려줍니다.

결과 `status`는 `ROUND_TRIP`, `NO_OUTBOUND`, `NO_RETURN`, `DATA_UNAVAILABLE` 중 하나입니다. `operatingDaysConfirmed`가 `false`이면 결과에 실제 운행 확인이 필요합니다. 지역이 달라 정류장 데이터가 없으면 화면에서 계산 폼을 표시하지 않습니다.

삼척시 `GET /api/region-guide`는 70·70-1번 양쪽 기점의 출발 시각, 공식 출처와 확인일을 반환합니다. 중간 정류장과 병원 도착 시각이 없으므로 이 자료로 `POST /api/plans`의 왕복 가능 결과를 만들지 않습니다.
