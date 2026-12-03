-- Route 70 terminal departures cross-checked with Samcheok BIS on 2026-12-03.
-- Intermediate stop times are KTDB GTFS estimates displayed by Busmaps (updated 2026-10-07).
-- These are schedule estimates, not live predictions; check notices and operator before travel.
INSERT INTO stops(region_code, name) VALUES ('51230', '도계버스터미널');
INSERT INTO stops(region_code, name) VALUES ('51230', '도계보건출장소');
INSERT INTO stops(region_code, name) VALUES ('51230', '미로면사무소');
INSERT INTO stops(region_code, name) VALUES ('51230', '삼척의료원');

INSERT INTO trips(region_code, route_name, origin_stop_id, target_stop_id, departure_time, arrival_time, source_url, source_checked_on)
SELECT '51230', '70', o.id, t.id, x.departure_time, x.arrival_time,
  'https://busmaps.com/ko/south-korea/public_transit-line-70-%EC%82%BC%EC%B2%99-1943215610-1167093214', DATE '2026-12-03'
FROM (VALUES
  ('도계버스터미널', '삼척의료원', TIME '09:40', TIME '10:28'),
  ('도계버스터미널', '삼척의료원', TIME '12:10', TIME '12:58'),
  ('도계보건출장소', '삼척의료원', TIME '09:41', TIME '10:28'),
  ('도계보건출장소', '삼척의료원', TIME '12:11', TIME '12:58'),
  ('미로면사무소', '삼척의료원', TIME '10:15', TIME '10:28'),
  ('미로면사무소', '삼척의료원', TIME '12:45', TIME '12:58'),
  ('삼척의료원', '도계버스터미널', TIME '09:43', TIME '10:33'),
  ('삼척의료원', '도계버스터미널', TIME '11:34', TIME '12:24'),
  ('삼척의료원', '도계버스터미널', TIME '13:42', TIME '14:31'),
  ('삼척의료원', '도계버스터미널', TIME '16:02', TIME '16:51'),
  ('삼척의료원', '도계보건출장소', TIME '09:43', TIME '10:32'),
  ('삼척의료원', '도계보건출장소', TIME '11:34', TIME '12:22'),
  ('삼척의료원', '도계보건출장소', TIME '13:42', TIME '14:29'),
  ('삼척의료원', '도계보건출장소', TIME '16:02', TIME '16:49'),
  ('삼척의료원', '미로면사무소', TIME '09:43', TIME '09:58'),
  ('삼척의료원', '미로면사무소', TIME '11:34', TIME '11:48'),
  ('삼척의료원', '미로면사무소', TIME '13:42', TIME '13:56'),
  ('삼척의료원', '미로면사무소', TIME '16:02', TIME '16:15')
) AS x(origin_name, target_name, departure_time, arrival_time)
JOIN stops o ON o.region_code = '51230' AND o.name = x.origin_name
JOIN stops t ON t.region_code = '51230' AND t.name = x.target_name;
