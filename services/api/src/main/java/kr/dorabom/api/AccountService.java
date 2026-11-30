package kr.dorabom.api;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

@Service
class AccountService {
    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    AccountService(JdbcTemplate db) { this.db = db; }

    List<Map<String, Object>> regions() {
        return db.queryForList("SELECT code AS \"code\", province_name AS \"province\", district_name AS \"district\" FROM regions ORDER BY province_name, district_name");
    }

    Map<String, Object> signup(String username, String password, String regionCode, HttpServletRequest request) {
        if (db.queryForObject("SELECT COUNT(*) FROM regions WHERE code=?", Integer.class, regionCode) == 0) {
            throw new ApiFailure(HttpStatus.BAD_REQUEST, "INVALID_REGION", "지역을 다시 선택해 주세요.");
        }
        try {
            db.update("INSERT INTO accounts(username,password_hash,region_code) VALUES (?,?,?)",
                    username.toLowerCase(), encoder.encode(password), regionCode);
        } catch (DuplicateKeyException error) {
            throw new ApiFailure(HttpStatus.CONFLICT, "USERNAME_TAKEN", "이미 사용 중인 아이디입니다.");
        }
        long id = db.queryForObject("SELECT id FROM accounts WHERE username=?", Long.class, username.toLowerCase());
        return startSession(id, request);
    }

    Map<String, Object> login(String username, String password, HttpServletRequest request) {
        List<Map<String, Object>> rows = db.queryForList("SELECT id,password_hash FROM accounts WHERE username=?", username.toLowerCase());
        if (rows.isEmpty() || !encoder.matches(password, (String) rows.getFirst().get("PASSWORD_HASH"))) {
            throw new ApiFailure(HttpStatus.UNAUTHORIZED, "BAD_CREDENTIALS", "아이디 또는 비밀번호를 확인해 주세요.");
        }
        return startSession(((Number) rows.getFirst().get("ID")).longValue(), request);
    }

    private Map<String, Object> startSession(long id, HttpServletRequest request) {
        HttpSession previous = request.getSession(false);
        if (previous != null) previous.invalidate();
        HttpSession session = request.getSession(true);
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        session.setAttribute("accountId", id);
        session.setAttribute("csrf", Base64.getUrlEncoder().withoutPadding().encodeToString(bytes));
        return profile(id, (String) session.getAttribute("csrf"));
    }

    Map<String, Object> me(HttpServletRequest request) {
        long id = accountId(request);
        return profile(id, (String) request.getSession(false).getAttribute("csrf"));
    }

    long accountId(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute("accountId") instanceof Number id)) {
            throw new ApiFailure(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요합니다.");
        }
        return id.longValue();
    }

    String regionCode(long accountId) {
        return db.queryForObject("SELECT region_code FROM accounts WHERE id=?", String.class, accountId);
    }

    void verifyCsrf(HttpServletRequest request) {
        accountId(request);
        String expected = (String) request.getSession(false).getAttribute("csrf");
        if (expected == null || !expected.equals(request.getHeader("X-CSRF-Token"))) {
            throw new ApiFailure(HttpStatus.FORBIDDEN, "CSRF_REQUIRED", "요청을 다시 시도해 주세요.");
        }
    }

    private Map<String, Object> profile(long id, String csrf) {
        Map<String, Object> user = db.queryForMap("SELECT a.username, a.region_code AS regionCode, r.province_name AS province, r.district_name AS district FROM accounts a JOIN regions r ON r.code=a.region_code WHERE a.id=?", id);
        return Map.of("username", user.get("USERNAME"), "regionCode", user.get("REGIONCODE"),
                "province", user.get("PROVINCE"), "district", user.get("DISTRICT"), "csrfToken", csrf);
    }
}
