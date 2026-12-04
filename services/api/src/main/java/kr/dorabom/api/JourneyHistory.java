package kr.dorabom.api;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/journeys")
class JourneyHistory {
    private final AccountService accounts;
    private final JdbcTemplate db;
    private final ObjectMapper mapper;

    JourneyHistory(AccountService accounts, JdbcTemplate db, ObjectMapper mapper) {
        this.accounts = accounts;
        this.db = db;
        this.mapper = mapper;
    }

    @GetMapping(produces = "application/json")
    String history(HttpServletRequest request) {
        List<String> rows = db.queryForList("SELECT payload FROM journeys WHERE account_id=? ORDER BY id DESC LIMIT 10",
                String.class, accounts.accountId(request));
        return "[" + String.join(",", rows) + "]";
    }

    @PostMapping
    Map<String, Boolean> save(HttpServletRequest request, @RequestBody String raw) {
        long account = accounts.accountId(request);
        accounts.verifyCsrf(request);
        if (raw.length() > 24000) throw new ApiFailure(HttpStatus.PAYLOAD_TOO_LARGE, "TOO_LARGE", "경로가 너무 깁니다.");
        JsonNode plan;
        try { plan = mapper.readTree(raw); } catch (RuntimeException error) { throw invalid(); }
        if (plan == null || !plan.isObject()) throw invalid();
        String key = plan.path("key").asString("");
        if (!key.matches("[a-f0-9-]{36}")) throw invalid();
        for (String field : List.of("origin", "hospital", "appointment", "estimatedEnd")) {
            if (!plan.path(field).isString() || plan.get(field).asString().length() > 180) throw invalid();
        }
        for (String field : List.of("out", "back")) {
            JsonNode trip = plan.get(field);
            if (trip == null) throw invalid();
            if (trip.isNull()) continue;
            JsonNode legs = trip.path("legs");
            if (!trip.path("start").isString() || !trip.path("end").isString() ||
                    !legs.isArray() || legs.isEmpty() || legs.size() > 64) throw invalid();
            for (JsonNode leg : legs) {
                for (String name : List.of("start", "end", "from", "to", "mode")) {
                    if (!leg.path(name).isString()) throw invalid();
                }
            }
        }
        try {
            db.update("INSERT INTO journeys(account_id,request_key,payload) VALUES(?,?,?)", account, key, raw);
        } catch (DuplicateKeyException retry) {
            String stored = db.queryForObject("SELECT payload FROM journeys WHERE account_id=? AND request_key=?",
                    String.class, account, key);
            if (!raw.equals(stored)) throw new ApiFailure(HttpStatus.CONFLICT, "KEY_CONFLICT", "다시 조회한 뒤 저장해 주세요.");
        }
        return Map.of("saved", true);
    }

    private static ApiFailure invalid() {
        return new ApiFailure(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "경로를 다시 조회하세요.");
    }
}
