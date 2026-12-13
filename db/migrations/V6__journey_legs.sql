CREATE TABLE journey_legs (
    journey_id BIGINT NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
    direction VARCHAR(4) NOT NULL CHECK (direction IN ('out', 'back')),
    sequence_no INTEGER NOT NULL CHECK (sequence_no >= 0),
    travel_mode VARCHAR(64) NOT NULL,
    route_name TEXT,
    origin_name TEXT NOT NULL,
    destination_name TEXT NOT NULL,
    departure_at TIMESTAMP NOT NULL,
    arrival_at TIMESTAMP NOT NULL,
    headsign TEXT,
    PRIMARY KEY (journey_id, direction, sequence_no),
    CHECK (arrival_at >= departure_at)
);
