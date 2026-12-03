package kr.dorabom.api;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
class PlanService {
    private final JdbcTemplate db;
    private final AccountService accounts;

    PlanService(JdbcTemplate db, AccountService accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    List<Map<String, Object>> stops(String regionCode) {
        return db.queryForList("SELECT id AS \"id\",name AS \"name\" FROM stops WHERE region_code=? ORDER BY name", regionCode);
    }

    List<Map<String, Object>> history(long accountId) {
        return db.query("SELECT p.id, p.appointment_at, p.result_status, o.name AS origin, t.name AS target " +
                "FROM plan_requests p " +
                "JOIN stops o ON o.id=p.origin_stop_id JOIN stops t ON t.id=p.target_stop_id " +
                "WHERE p.account_id=? ORDER BY p.id DESC LIMIT 20", (rs, row) -> Map.of(
                        "id", rs.getLong("id"), "appointmentAt", rs.getTimestamp("appointment_at").toLocalDateTime(),
                        "status", rs.getString("result_status"), "origin", rs.getString("origin"),
                        "target", rs.getString("target")), accountId);
    }

    PlanResult create(long accountId, PlanInput input) {
        String region = accounts.regionCode(accountId);
        int stopCount = db.queryForObject("SELECT COUNT(*) FROM stops WHERE id IN (?,?) AND region_code=?", Integer.class,
                input.originStopId(), input.targetStopId(), region);
        if (stopCount != 2 || input.originStopId() == input.targetStopId()) {
            throw new ApiFailure(HttpStatus.BAD_REQUEST, "INVALID_STOPS", "출발지와 목적지를 다시 선택해 주세요.");
        }
        String fingerprint = digest(input.originStopId() + "|" + input.targetStopId() + "|" + input.appointmentAt()
                + "|" + input.visitMinutes() + "|" + input.walkMinutes());
        List<Long> existing = db.query("SELECT id FROM plan_requests WHERE account_id=? AND idempotency_key=?",
                (rs, row) -> rs.getLong(1), accountId, input.idempotencyKey());
        if (!existing.isEmpty()) return prior(accountId, existing.getFirst(), fingerprint);

        List<Trip> outbound = trips(region, input.originStopId(), input.targetStopId());
        List<Trip> inbound = trips(region, input.targetStopId(), input.originStopId());
        LocalDate date = input.appointmentAt().toLocalDate();
        Trip latestOutbound = outbound.stream()
                .filter(t -> !date.atTime(t.arrival()).plusMinutes(input.walkMinutes()).isAfter(input.appointmentAt()))
                .max((a, b) -> a.arrival().compareTo(b.arrival())).orElse(null);
        LocalDateTime readyToReturn = input.appointmentAt().plusMinutes(input.visitMinutes() + input.walkMinutes());
        Trip earliestReturn = inbound.stream()
                .filter(t -> !date.atTime(t.departure()).isBefore(readyToReturn))
                .min((a, b) -> a.departure().compareTo(b.departure())).orElse(null);
        String status;
        if (outbound.isEmpty() || inbound.isEmpty()) status = "DATA_UNAVAILABLE";
        else if (latestOutbound == null) status = "NO_OUTBOUND";
        else if (earliestReturn == null) status = "NO_RETURN";
        else status = "ROUND_TRIP";

        try {
            db.update("INSERT INTO plan_requests(account_id,idempotency_key,request_fingerprint,origin_stop_id,target_stop_id," +
                            "appointment_at,visit_minutes,walk_minutes,result_status,outbound_trip_id,return_trip_id) " +
                            "VALUES (?,?,?,?,?,?,?,?,?,?,?)", accountId, input.idempotencyKey(), fingerprint,
                    input.originStopId(), input.targetStopId(), input.appointmentAt(), input.visitMinutes(),
                    input.walkMinutes(), status, latestOutbound == null ? null : latestOutbound.id(),
                    "ROUND_TRIP".equals(status) ? earliestReturn.id() : null);
        } catch (DataIntegrityViolationException error) {
            long id = db.queryForObject("SELECT id FROM plan_requests WHERE account_id=? AND idempotency_key=?", Long.class,
                    accountId, input.idempotencyKey());
            return prior(accountId, id, fingerprint);
        }
        long id = db.queryForObject("SELECT id FROM plan_requests WHERE account_id=? AND idempotency_key=?", Long.class,
                accountId, input.idempotencyKey());
        return result(id, status, latestOutbound, "ROUND_TRIP".equals(status) ? earliestReturn : null,
                input.appointmentAt(), input.visitMinutes(), input.walkMinutes());
    }

    PlanResult get(long accountId, long id) {
        List<Map<String, Object>> rows = db.queryForList("SELECT id, result_status, appointment_at, visit_minutes, walk_minutes, outbound_trip_id, return_trip_id " +
                "FROM plan_requests WHERE id=? AND account_id=?", id, accountId);
        if (rows.isEmpty()) throw new ApiFailure(HttpStatus.NOT_FOUND, "NOT_FOUND", "조회 기록을 찾을 수 없습니다.");
        Map<String, Object> row = rows.getFirst();
        Trip out = row.get("OUTBOUND_TRIP_ID") == null ? null : trip(((Number) row.get("OUTBOUND_TRIP_ID")).longValue());
        Trip back = row.get("RETURN_TRIP_ID") == null ? null : trip(((Number) row.get("RETURN_TRIP_ID")).longValue());
        return result(id, (String) row.get("RESULT_STATUS"), out, back,
                ((java.sql.Timestamp) row.get("APPOINTMENT_AT")).toLocalDateTime(),
                ((Number) row.get("VISIT_MINUTES")).intValue(), ((Number) row.get("WALK_MINUTES")).intValue());
    }

    private PlanResult prior(long accountId, long id, String fingerprint) {
        String saved = db.queryForObject("SELECT request_fingerprint FROM plan_requests WHERE id=?", String.class, id);
        if (!saved.equals(fingerprint)) {
            throw new ApiFailure(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "같은 요청 번호로 다른 입력을 보낼 수 없습니다.");
        }
        return get(accountId, id);
    }

    private List<Trip> trips(String region, long from, long to) {
        return db.query("SELECT tr.id,tr.departure_time,tr.arrival_time,tr.route_name,tr.source_url,o.name AS origin,t.name AS target " +
                "FROM trips tr JOIN stops o ON o.id=tr.origin_stop_id JOIN stops t ON t.id=tr.target_stop_id " +
                "WHERE tr.region_code=? AND tr.origin_stop_id=? AND tr.target_stop_id=? ORDER BY tr.departure_time",
                (rs, row) -> mapTrip(rs), region, from, to);
    }

    private Trip trip(long id) {
        return db.queryForObject("SELECT tr.id,tr.departure_time,tr.arrival_time,tr.route_name,tr.source_url,o.name AS origin,t.name AS target " +
                "FROM trips tr JOIN stops o ON o.id=tr.origin_stop_id JOIN stops t ON t.id=tr.target_stop_id WHERE tr.id=?",
                (rs, row) -> mapTrip(rs), id);
    }

    private Trip mapTrip(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Trip(rs.getLong("id"), rs.getTime("departure_time").toLocalTime(),
                rs.getTime("arrival_time").toLocalTime(), rs.getString("route_name"),
                rs.getString("origin"), rs.getString("target"), rs.getString("source_url"));
    }

    private PlanResult result(long id, String status, Trip out, Trip back, LocalDateTime appointmentAt,
                              int visitMinutes, int walkMinutes) {
        String message = switch (status) {
            case "ROUND_TRIP" -> "예약 전 도착하는 마지막 버스와 진료 후 탈 수 있는 첫 버스를 추천합니다.";
            case "NO_OUTBOUND" -> "진료 시각 전에 도착하는 버스가 없습니다.";
            case "NO_RETURN" -> "진료 후 귀가할 수 있는 버스가 없습니다.";
            default -> "이 지역 또는 정류장 구간의 검증된 시간표가 아직 없습니다.";
        };
        String region = db.queryForObject("SELECT s.region_code FROM stops s JOIN plan_requests p ON p.origin_stop_id=s.id WHERE p.id=?",
                String.class, id);
        boolean samcheok = "51230".equals(region);
        String sourceUrl = out != null ? out.sourceUrl() : back != null ? back.sourceUrl() : samcheok ?
                "https://busmaps.com/ko/south-korea/public_transit-line-70-%EC%82%BC%EC%B2%99-1943215610-1167093214" :
                "https://www.usc.go.kr/ko/page.do?mnu_uid=548";
        String officialSourceUrl = samcheok ? "https://samcheokbis.busrang.com/bis/schedule" : null;
        return new PlanResult(id, status, message, out, back, appointmentAt, visitMinutes, walkMinutes,
                appointmentAt.plusMinutes(visitMinutes), appointmentAt.plusMinutes(visitMinutes + walkMinutes),
                false, sourceUrl, officialSourceUrl);
    }

    private static String digest(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
}

record Trip(long id, LocalTime departure, LocalTime arrival, String routeName,
            String origin, String target, String sourceUrl) {}
record PlanResult(long id, String status, String message, Trip outbound, Trip returnTrip,
                  LocalDateTime appointmentAt, int visitMinutes, int walkMinutes,
                  LocalDateTime estimatedEndAt, LocalDateTime readyToReturnAt,
                  boolean operatingDaysConfirmed, String sourceUrl, String officialSourceUrl) {}
record PlanInput(@Min(1) long originStopId, @Min(1) long targetStopId, @NotNull LocalDateTime appointmentAt,
                 @Min(10) @Max(480) int visitMinutes, @Min(0) @Max(120) int walkMinutes,
                 @NotBlank @Pattern(regexp = "[a-zA-Z0-9-]{8,80}") String idempotencyKey) {}
