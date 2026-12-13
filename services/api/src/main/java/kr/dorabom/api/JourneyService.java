package kr.dorabom.api;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
class JourneyService {
    record Leg(String mode, String route, String from, String to, String start, String end, String headsign) {}
    record Trip(String start, String end, int transfers, List<Leg> legs) {}
    record Request(String appointment, int visit, Integer buffer, List<Trip> outbound, List<Trip> returning) {}
    record Result(String estimatedEnd, Trip out, Trip back, Long earlyMinutes, Long waitMinutes) {}

    Result recommend(Request request) {
        if (request == null || request.visit < 10 || request.visit > 480 ||
                request.buffer == null || request.buffer < 0 || request.buffer > 120) throw invalid();
        LocalDateTime appointment = parse(request.appointment);
        LocalDateTime deadline = appointment.minusMinutes(request.buffer);
        LocalDateTime end = appointment.plusMinutes(request.visit);
        Trip out = select(request.outbound, deadline, false);
        Trip back = select(request.returning, end, true);
        return new Result(end.toString(), out, back,
                out == null ? null : Duration.between(parse(out.end), appointment).toMinutes(),
                back == null ? null : Duration.between(end, parse(back.start)).toMinutes());
    }

    ObjectNode validateSnapshot(ObjectNode plan, ObjectMapper mapper) {
        var request = new Request(plan.path("appointment").asString(""), plan.path("visit").asInt(-1),
                plan.path("buffer").asInt(-1), candidate(plan.get("out"), mapper), candidate(plan.get("back"), mapper));
        Result result = recommend(request);
        if (!result.estimatedEnd().equals(plan.path("estimatedEnd").asString("")) ||
                (result.out() == null && result.back() == null) ||
                (result.out() == null) != plan.get("out").isNull() ||
                (result.back() == null) != plan.get("back").isNull()) throw invalid();
        plan.set("out", mapper.valueToTree(result.out()));
        plan.set("back", mapper.valueToTree(result.back()));
        plan.set("earlyMinutes", mapper.valueToTree(result.earlyMinutes()));
        plan.set("waitMinutes", mapper.valueToTree(result.waitMinutes()));
        return plan;
    }

    private List<Trip> candidate(JsonNode node, ObjectMapper mapper) {
        if (node == null) throw invalid();
        if (node.isNull()) return List.of();
        try { return List.of(mapper.treeToValue(node, Trip.class)); }
        catch (RuntimeException error) { throw invalid(); }
    }

    private Trip select(List<Trip> candidates, LocalDateTime bound, boolean returning) {
        if (candidates == null || candidates.size() > 32) throw invalid();
        Comparator<Trip> order = returning ? Comparator.comparing(Trip::end)
                : Comparator.comparing(Trip::start).reversed();
        order = order.thenComparingInt(Trip::transfers)
                .thenComparing(t -> Duration.between(parse(t.start), parse(t.end)));
        Trip best = null;
        for (Trip trip : candidates) {
            validate(trip);
            LocalDateTime start = parse(trip.start);
            if (!start.toLocalDate().equals(bound.toLocalDate())) continue;
            if (returning ? start.isBefore(bound) : parse(trip.end).isAfter(bound)) continue;
            if (best == null || order.compare(trip, best) < 0) best = trip;
        }
        return best;
    }

    private void validate(Trip trip) {
        if (trip == null || trip.legs == null || trip.legs.isEmpty() || trip.legs.size() > 64 ||
                trip.transfers < 0 || trip.transfers >= trip.legs.size()) throw invalid();
        LocalDateTime previous = parse(trip.start);
        if (trip.legs.getFirst() == null || !trip.start.equals(trip.legs.getFirst().start)) throw invalid();
        for (Leg leg : trip.legs) {
            if (leg == null || leg.mode == null || leg.mode.isBlank() || leg.from == null || leg.to == null) throw invalid();
            LocalDateTime start = parse(leg.start);
            LocalDateTime end = parse(leg.end);
            if (start.isBefore(previous) || end.isBefore(start)) throw invalid();
            previous = end;
        }
        if (!previous.equals(parse(trip.end))) throw invalid();
    }

    private LocalDateTime parse(String stamp) {
        if (stamp == null || stamp.length() != 16) throw invalid();
        try { return LocalDateTime.parse(stamp); }
        catch (DateTimeParseException error) { throw invalid(); }
    }

    static ApiFailure invalid() {
        return new ApiFailure(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "예약 조건과 이동 구간을 확인해 주세요.");
    }
}
