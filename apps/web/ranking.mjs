const minuteMs = 60000;
const koreaOffset = 540 * minuteMs;

function stamp(ms) {
  return new Date(ms + koreaOffset).toISOString().slice(0, 16);
}

function minutesAt(value) {
  const ms = Date.parse(value + ':00+09:00');
  if (!Number.isFinite(ms) || stamp(ms) !== value) throw new Error('잘못된 시각');
  return ms;
}

function validateTrip(trip) {
  if (!Array.isArray(trip.legs) || !trip.legs.length || trip.legs.length > 64 ||
      !Number.isInteger(trip.transfers) || trip.transfers < 0 || trip.transfers >= trip.legs.length ||
      trip.start !== trip.legs[0].start || trip.end !== trip.legs.at(-1).end) throw new Error('잘못된 경로');
  let previous = minutesAt(trip.start);
  for (const leg of trip.legs) {
    const start = minutesAt(leg.start);
    const end = minutesAt(leg.end);
    if (previous > start || start > end || typeof leg.mode !== 'string' || !leg.mode.trim() ||
        typeof leg.from !== 'string' || typeof leg.to !== 'string') throw new Error('잘못된 구간');
    previous = end;
  }
}

export function pickTrip(trips, bound, returning, day) {
  if (!Array.isArray(trips) || trips.length > 32) throw new Error('잘못된 후보 목록');
  const valid = trips.filter(trip => {
    validateTrip(trip);
    return trip.start.slice(0,10) === day &&
      (returning ? minutesAt(trip.start) >= bound : minutesAt(trip.end) <= bound);
  });
  const duration = trip => minutesAt(trip.end) - minutesAt(trip.start);
  valid.sort((a,b) => (returning ? minutesAt(a.end) - minutesAt(b.end) : minutesAt(b.start) - minutesAt(a.start))
    || a.transfers - b.transfers || duration(a) - duration(b));
  return valid[0] || null;
}

export function recommend({appointment, visit, buffer, outbound, returning}) {
  if (!Number.isInteger(visit) || visit < 10 || visit > 480 ||
      !Number.isInteger(buffer) || buffer < 0 || buffer > 120) throw new Error('잘못된 진료 시간');
  const at = minutesAt(appointment);
  const deadline = at - buffer * minuteMs;
  const end = at + visit * minuteMs;
  const out = pickTrip(outbound, deadline, false, stamp(deadline).slice(0,10));
  const back = pickTrip(returning, end, true, stamp(end).slice(0,10));
  return {estimatedEnd:stamp(end), out, back,
    earlyMinutes:out ? (at - minutesAt(out.end)) / minuteMs : null,
    waitMinutes:back ? (minutesAt(back.start) - end) / minuteMs : null};
}
