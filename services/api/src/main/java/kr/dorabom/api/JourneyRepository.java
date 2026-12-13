package kr.dorabom.api;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Repository
class JourneyRepository {
    private final JdbcTemplate db;
    private final ObjectMapper mapper;

    JourneyRepository(JdbcTemplate db, ObjectMapper mapper) {
        this.db = db;
        this.mapper = mapper;
    }

    List<ObjectNode> recent(long account) {
        return db.query("SELECT id,payload FROM journeys WHERE account_id=? ORDER BY id DESC LIMIT 10",
                (row, index) -> restore(row.getLong("id"), row.getString("payload")), account);
    }

    ObjectNode byKey(long account, String key) {
        return db.queryForObject("SELECT id,payload FROM journeys WHERE account_id=? AND request_key=?",
                (row, index) -> restore(row.getLong("id"), row.getString("payload")), account, key);
    }

    // V5 snapshots include their own legs. Only V6 rows need reconstruction.
    private ObjectNode restore(long id, String payload) {
        ObjectNode plan = (ObjectNode) mapper.readTree(payload);
        for (String direction : List.of("out", "back")) {
            if (!(plan.get(direction) instanceof ObjectNode trip) || trip.has("legs")) continue;
            var legs = trip.putArray("legs");
            db.query("SELECT * FROM journey_legs WHERE journey_id=? AND direction=? ORDER BY sequence_no", row -> {
                legs.addObject().put("mode", row.getString("travel_mode")).put("route", row.getString("route_name"))
                        .put("from", row.getString("origin_name")).put("to", row.getString("destination_name"))
                        .put("start", row.getObject("departure_at", LocalDateTime.class).toString())
                        .put("end", row.getObject("arrival_at", LocalDateTime.class).toString())
                        .put("headsign", row.getString("headsign"));
            }, id, direction);
        }
        return plan;
    }

    @Transactional
    public void insert(long account, String key, ObjectNode plan) {
        ObjectNode summary = plan.deepCopy();
        for (String direction : List.of("out", "back")) {
            if (summary.get(direction) instanceof ObjectNode trip) trip.remove("legs");
        }
        db.update("INSERT INTO journeys(account_id,request_key,payload) VALUES(?,?,?)",
                account, key, mapper.writeValueAsString(summary));
        long id = db.queryForObject("SELECT id FROM journeys WHERE account_id=? AND request_key=?",
                Long.class, account, key);
        for (String direction : List.of("out", "back")) {
            int sequence = 0;
            for (var leg : plan.path(direction).path("legs")) {
                db.update("""
                    INSERT INTO journey_legs(journey_id,direction,sequence_no,travel_mode,route_name,
                        origin_name,destination_name,departure_at,arrival_at,headsign)
                    VALUES(?,?,?,?,?,?,?,?,?,?)
                    """, id, direction, sequence++, leg.get("mode").asString(), leg.path("route").asString(null),
                        leg.get("from").asString(), leg.get("to").asString(),
                        LocalDateTime.parse(leg.get("start").asString()), LocalDateTime.parse(leg.get("end").asString()),
                        leg.path("headsign").asString(null));
            }
        }
    }
}
