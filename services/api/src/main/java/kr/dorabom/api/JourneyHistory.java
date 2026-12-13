package kr.dorabom.api;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/journeys")
class JourneyHistory {
    private final AccountService accounts;
    private final JourneyRepository repository;
    private final JourneyService service;
    private final ObjectMapper mapper;

    JourneyHistory(AccountService accounts, JourneyRepository repository, JourneyService service, ObjectMapper mapper) {
        this.accounts = accounts;
        this.repository = repository;
        this.service = service;
        this.mapper = mapper;
    }

    @GetMapping
    List<ObjectNode> history(HttpServletRequest request) {
        return repository.recent(accounts.accountId(request));
    }

    @PostMapping("/recommend")
    JourneyService.Result recommend(HttpServletRequest request, @RequestBody JourneyService.Request input) {
        accounts.verifyCsrf(request);
        return service.recommend(input);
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
        ObjectNode normalized = service.validateSnapshot((ObjectNode) plan, mapper);
        try {
            repository.insert(account, key, normalized);
        } catch (DuplicateKeyException retry) {
            if (!repository.byKey(account, key).equals(mapper.readTree(mapper.writeValueAsString(normalized)))) {
                throw new ApiFailure(HttpStatus.CONFLICT, "KEY_CONFLICT", "다시 조회한 뒤 저장해 주세요.");
            }
        }
        return Map.of("saved", true);
    }

    private static ApiFailure invalid() {
        return new ApiFailure(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "경로를 다시 조회하세요.");
    }
}
