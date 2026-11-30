-- Timetable shown on the Uiseong County website, checked 2026-11-30.
-- The page does not specify operating weekdays/holidays. Results must require operator confirmation.
INSERT INTO stops(region_code, name) VALUES ('47730', '사천(옥연1리)');
INSERT INTO stops(region_code, name) VALUES ('47730', '비안정류소');
INSERT INTO stops(region_code, name) VALUES ('47730', '안계터미널');

INSERT INTO trips(region_code, route_name, origin_stop_id, target_stop_id, departure_time, arrival_time, source_url, source_checked_on)
SELECT '47730', '비안 행복버스', o.id, t.id, x.departure_time, x.arrival_time,
  'https://www.usc.go.kr/ko/page.do?mnu_uid=548', DATE '2026-11-30'
FROM (VALUES
  ('사천(옥연1리)', '안계터미널', TIME '08:10', TIME '09:00'),
  ('사천(옥연1리)', '안계터미널', TIME '10:10', TIME '11:00'),
  ('사천(옥연1리)', '안계터미널', TIME '12:30', TIME '13:20'),
  ('사천(옥연1리)', '안계터미널', TIME '15:40', TIME '16:30'),
  ('비안정류소', '안계터미널', TIME '08:40', TIME '09:00'),
  ('비안정류소', '안계터미널', TIME '10:40', TIME '11:00'),
  ('비안정류소', '안계터미널', TIME '13:00', TIME '13:20'),
  ('비안정류소', '안계터미널', TIME '16:10', TIME '16:30'),
  ('안계터미널', '비안정류소', TIME '09:10', TIME '09:30'),
  ('안계터미널', '비안정류소', TIME '11:30', TIME '11:50'),
  ('안계터미널', '비안정류소', TIME '14:30', TIME '15:00'),
  ('안계터미널', '비안정류소', TIME '16:40', TIME '17:00'),
  ('안계터미널', '사천(옥연1리)', TIME '09:10', TIME '10:00'),
  ('안계터미널', '사천(옥연1리)', TIME '11:30', TIME '12:20'),
  ('안계터미널', '사천(옥연1리)', TIME '14:30', TIME '15:30'),
  ('안계터미널', '사천(옥연1리)', TIME '16:40', TIME '17:30')
) AS x(origin_name, target_name, departure_time, arrival_time)
JOIN stops o ON o.region_code = '47730' AND o.name = x.origin_name
JOIN stops t ON t.region_code = '47730' AND t.name = x.target_name;
