# API 계약

## 지역 병원 왕복 경로

인증과 CSRF 검사를 거친 `POST /api/journeys/recommend`가 `appointment, visit, buffer, outbound[], returning[]`을 받습니다. 한국 시각은 YYYY-MM-DDTHH:mm, 진료 시간은 10~480분, 접수 여유는 0~120분입니다. 후보마다 start, end, transfers, legs를 보냅니다. 한 방향당 최대 32개, 후보당 최대 64개 구간입니다. 응답의 out과 back은 각각 경로 또는 null입니다. estimatedEnd는 진료 종료 예상 시각, earlyMinutes는 도착부터 예약까지, waitMinutes는 진료 종료부터 귀가 출발까지의 분입니다. 저장 시 서버에서 시간 조건을 재검사합니다.

인증된 `GET /api/hospitals`는 가입 지역의 병원을 `[id, name, address, latitude, longitude]` 목록으로 반환합니다. 브라우저가 Transitous v1 geocode로 출발지를 찾고 plan을 두 번 호출합니다. 한국 시간으로 예약에서 접수 여유를 뺀 도착 마감과, 예약에 진료 시간을 더한 귀가 출발 하한을 각각 적용합니다. `POST /api/journeys`는 CSRF 토큰과 요청 UUID, 장소명, 예약·예상 종료, 두 방향의 구간 스냅샷을 받아 저장합니다. 같은 계정·키·내용 재전송은 성공, 다른 내용은 409입니다. `GET /api/journeys`는 자기 계정의 최근 10건을 반환합니다.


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
{"originStopId":1,"targetStopId":3,"appointmentAt":"2026-12-01T10:00","visitMinutes":60,"walkMinutes":15,"idempotencyKey":"sample-request-001"}
```

`walkMinutes`는 정류장과 진료 장소 사이 **각 방향**에 적용합니다. `idempotencyKey`가 같고 입력도 같으면 저장된 결과를 돌려주며, 같은 키에 다른 입력이면 `409 IDEMPOTENCY_CONFLICT`를 돌려줍니다.

결과 `status`는 `ROUND_TRIP`, `NO_OUTBOUND`, `NO_RETURN`, `DATA_UNAVAILABLE` 중 하나입니다. 결과에는 `appointmentAt`, `visitMinutes`, `walkMinutes`, `estimatedEndAt`, `readyToReturnAt`, 왕복 버스의 `routeName`·출발/도착 정류장·시각, `sourceUrl`과 (삼척시일 때) `officialSourceUrl`을 포함합니다. `operatingDaysConfirmed`가 `false`이면 실제 운행 확인이 필요합니다. 지역이 달라 정류장 데이터가 없으면 화면에서 계산 폼을 표시하지 않습니다.

삼척시 `GET /api/region-guide`는 참고용 70·70-1번 양쪽 기점 출발 시각을 반환합니다. `POST /api/plans`는 별도 70번 정류장별 시간표의 도계·미로 ↔ 삼척의료원 구간만 사용합니다. 예약 전 안전하게 도착하는 마지막 출발과 예상 진료 종료·도보 후 첫 귀가편을 고릅니다. 결과는 확정 경로가 아닌 시간표 기반 추천입니다.
