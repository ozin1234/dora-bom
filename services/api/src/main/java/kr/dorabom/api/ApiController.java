package kr.dorabom.api;

import java.util.List;
import java.util.Map;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class ApiController {
    private final AccountService accounts;
    private final PlanService plans;

    ApiController(AccountService accounts, PlanService plans) {
        this.accounts = accounts;
        this.plans = plans;
    }

    @GetMapping("/health") Map<String, String> health() { return Map.of("status", "ok"); }
    @GetMapping("/regions") List<Map<String, Object>> regions() { return accounts.regions(); }

    @PostMapping("/auth/signup")
    Map<String, Object> signup(@Valid @RequestBody SignupInput input, HttpServletRequest request) {
        return accounts.signup(input.username(), input.password(), input.regionCode(), request);
    }

    @PostMapping("/auth/login")
    Map<String, Object> login(@Valid @RequestBody LoginInput input, HttpServletRequest request) {
        return accounts.login(input.username(), input.password(), request);
    }

    @GetMapping("/auth/me") Map<String, Object> me(HttpServletRequest request) { return accounts.me(request); }

    @PostMapping("/auth/logout")
    Map<String, String> logout(HttpServletRequest request) {
        accounts.verifyCsrf(request);
        request.getSession(false).invalidate();
        return Map.of("status", "logged_out");
    }

    @GetMapping(value = "/hospitals", produces = "application/json")
    String hospitals(HttpServletRequest request) throws IOException {
        String code = accounts.regionCode(accounts.accountId(request));
        try (InputStream raw = getClass().getResourceAsStream("/reference/hospitals/" + code + ".json.gz")) {
            if (raw == null) return "[]";
            try (var gzip = new java.util.zip.GZIPInputStream(raw)) {
                return new String(gzip.readAllBytes(), StandardCharsets.UTF_8);
            }
        }
    }

    @GetMapping("/stops")
    List<Map<String, Object>> stops(HttpServletRequest request) {
        long id = accounts.accountId(request);
        return plans.stops(accounts.regionCode(id));
    }

    @GetMapping(value = "/region-guide", produces = "application/json")
    String regionGuide(HttpServletRequest request) throws IOException {
        String regionCode = accounts.regionCode(accounts.accountId(request));
        if (!"51230".equals(regionCode)) return "null";
        try (InputStream source = getClass().getResourceAsStream("/reference/samcheok-guide.json")) {
            if (source == null) throw new IOException("Samcheok guide resource is missing");
            return new String(source.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @PostMapping("/plans")
    PlanResult create(@Valid @RequestBody PlanInput input, HttpServletRequest request) {
        accounts.verifyCsrf(request);
        return plans.create(accounts.accountId(request), input);
    }

    @GetMapping("/plans")
    List<Map<String, Object>> history(HttpServletRequest request) {
        return plans.history(accounts.accountId(request));
    }

    @GetMapping("/plans/{id}")
    PlanResult get(@PathVariable long id, HttpServletRequest request) {
        return plans.get(accounts.accountId(request), id);
    }
}

record SignupInput(@NotBlank @Pattern(regexp = "[a-zA-Z0-9_]{3,30}") String username,
                   @NotBlank @Size(min = 8, max = 72) String password,
                   @NotBlank String regionCode) {}
record LoginInput(@NotBlank String username, @NotBlank String password) {}
