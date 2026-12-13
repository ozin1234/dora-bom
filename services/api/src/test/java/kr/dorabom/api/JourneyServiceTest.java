package kr.dorabom.api;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class JourneyServiceTest {
    private final JourneyService service = new JourneyService();

    private JourneyService.Trip trip(String from, String to) {
        String start = "2026-12-15T" + from;
        String end = "2026-12-15T" + to;
        var leg = new JourneyService.Leg("BUS", "43-1", "A", "B", start, end, "");
        return new JourneyService.Trip(start, end, 0, List.of(leg));
    }

    @Test void selectsLatestArrivalSafeDepartureAndEarliestHomeArrival() {
        var out = trip("10:15","10:45");
        var back = trip("12:15","12:35");
        var result = service.recommend(new JourneyService.Request("2026-12-15T11:00",60,15,
                List.of(trip("10:00","10:20"),trip("10:18","10:46"),out),
                List.of(trip("11:59","12:10"),trip("12:00","12:40"),back)));
        assertEquals(out,result.out());
        assertEquals(back,result.back());
        assertEquals(15L,result.earlyMinutes());
        assertEquals(15L,result.waitMinutes());
    }

    @Test void excludesLastBusBeforeEndAndDistinguishesNextDay() {
        var result = service.recommend(new JourneyService.Request("2026-12-15T23:30",60,15,
                List.of(trip("22:30","23:00")), List.of(trip("23:40","23:55"))));
        assertEquals("2026-12-16T00:30",result.estimatedEnd());
        assertNotNull(result.out());
        assertNull(result.back());
        assertNull(result.waitMinutes());
    }

    @Test void rejectsImpossibleLegsAndInvalidDurations() {
        assertThrows(ApiFailure.class, () -> service.recommend(new JourneyService.Request(
                "2026-12-15T11:00",60,15,List.of(trip("10:20","10:00")),List.of())));
        assertThrows(ApiFailure.class, () -> service.recommend(new JourneyService.Request(
                "2026-12-15T11:00",-1,15,List.of(),List.of())));
    }
}
