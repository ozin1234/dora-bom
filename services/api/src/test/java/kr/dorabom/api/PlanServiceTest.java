package kr.dorabom.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDateTime;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class PlanServiceTest {
    PlanService plans;
    JdbcTemplate db;

    @BeforeEach void setup() {
        DriverManagerDataSource source = new DriverManagerDataSource(
                "jdbc:h2:mem:plan_" + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1", "sa", "");
        Flyway.configure().dataSource(source).load().migrate();
        db = new JdbcTemplate(source);
        plans = new PlanService(db, new AccountService(db));
    }

    private long account() {
        String username = "test_" + UUID.randomUUID().toString().replace("-", "");
        db.update("INSERT INTO accounts(username,password_hash,region_code) VALUES (?,?,?)", username, "unused", "47730");
        return db.queryForObject("SELECT id FROM accounts WHERE username=?", Long.class, username);
    }

    private long stop(String name) {
        return db.queryForObject("SELECT id FROM stops WHERE region_code='47730' AND name=?", Long.class, name);
    }

    private PlanInput input(String time, String key) {
        return new PlanInput(stop("사천(옥연1리)"), stop("안계터미널"), LocalDateTime.parse(time), 60, 15, key);
    }

    @Test void findsOutboundAndReturnWithVisitAndWalkingBuffers() {
        PlanResult result = plans.create(account(), input("2026-12-01T10:00", "test-key-0001"));
        assertEquals("ROUND_TRIP", result.status());
        assertEquals("08:10", result.outbound().departure().toString());
        assertEquals("11:30", result.returnTrip().departure().toString());
    }

    @Test void reportsWhenLastReturnLeavesBeforeVisitEnds() {
        PlanResult result = plans.create(account(), input("2026-12-01T16:00", "test-key-0002"));
        assertEquals("NO_RETURN", result.status());
    }

    @Test void retryDoesNotStoreAnotherPlanAndChangedPayloadConflicts() {
        long id = account();
        PlanInput original = input("2026-12-01T10:00", "test-key-0003");
        long first = plans.create(id, original).id();
        long repeated = plans.create(id, original).id();
        assertEquals(first, repeated);
        assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM plan_requests WHERE account_id=?", Integer.class, id));
        assertThrows(ApiFailure.class, () -> plans.create(id, input("2026-12-01T11:00", "test-key-0003")));
    }

    @Test void anotherAccountCannotReadSavedPlan() {
        long owner = account();
        long other = account();
        long planId = plans.create(owner, input("2026-12-01T10:00", "test-key-0004")).id();
        ApiFailure failure = assertThrows(ApiFailure.class, () -> plans.get(other, planId));
        assertEquals("NOT_FOUND", failure.code);
    }

    @Test void samcheokAppointmentRecommendsRoute70AndPersistsEstimatedVisit() {
        String username = "samcheok_" + UUID.randomUUID().toString().replace("-", "");
        db.update("INSERT INTO accounts(username,password_hash,region_code) VALUES (?,?,?)", username, "unused", "51230");
        long accountId = db.queryForObject("SELECT id FROM accounts WHERE username=?", Long.class, username);
        long origin = db.queryForObject("SELECT id FROM stops WHERE region_code='51230' AND name='도계버스터미널'", Long.class);
        long hospital = db.queryForObject("SELECT id FROM stops WHERE region_code='51230' AND name='삼척의료원'", Long.class);
        PlanResult result = plans.create(accountId, new PlanInput(origin, hospital,
                LocalDateTime.parse("2026-12-04T11:00"), 60, 15, "samcheok-test-001"));
        assertEquals("ROUND_TRIP", result.status());
        assertEquals("70", result.outbound().routeName());
        assertEquals("09:40", result.outbound().departure().toString());
        assertEquals("10:28", result.outbound().arrival().toString());
        assertEquals(LocalDateTime.parse("2026-12-04T12:00"), result.estimatedEndAt());
        assertEquals("13:42", result.returnTrip().departure().toString());
        assertEquals("14:31", plans.get(accountId, result.id()).returnTrip().arrival().toString());
    }
}
