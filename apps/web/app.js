import {openJourney, closeJourney} from './journey.js?v=7';
const $ = id => document.getElementById(id);
let regions = [];
let profile = null;
let mode = 'signup';
let pendingKey = null;

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', ...(profile?.csrfToken ? {'X-CSRF-Token': profile.csrfToken} : {})},
    ...options
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.message || '요청을 처리하지 못했습니다. 다시 시도해 주세요.'), {code: body.code, status: response.status});
  return body;
}

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
  clearTimeout(notice.timer);
  if(message) notice.timer=setTimeout(()=>{$('notice').hidden=true;},6500);
}

function setBusy(button, busy, normal) {
  button.disabled = busy;
  button.textContent = busy ? '확인하고 있어요…' : normal;
}

function option(value, label) {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = label;
  return item;
}

function setMode(next) {
  mode = next;
  $('signupTab').setAttribute('aria-pressed', next === 'signup');
  $('loginTab').setAttribute('aria-pressed', next === 'login');
  $('authTitle').textContent = next === 'signup' ? '내 지역에서 시작해요' : '다시 만나 반가워요';
  hidePassword();
  $('regionFields').hidden = next !== 'signup';
  $('province').required = next === 'signup';
  $('district').required = next === 'signup';
  $('authSubmit').textContent = next === 'signup' ? '지역 선택하고 시작하기' : '로그인하기';
  $('password').autocomplete = next === 'signup' ? 'new-password' : 'current-password';
  notice('');
}

function fillProvinces() {
  const names = [...new Set(regions.map(r => r.province))];
  $('province').replaceChildren(option('', '시·도 선택'), ...names.map(n => option(n, n)));
}

function fillDistricts() {
  const province = $('province').value;
  const items = regions.filter(r => r.province === province);
  $('district').replaceChildren(option('', '시·군·구 선택'), ...items.map(r => option(r.code, r.district)));
  $('district').disabled = !province;
}

async function showRegionGuide() {
  const guide = await api('/region-guide');
  const routes = $('guideRoutes');
  routes.replaceChildren();
  $('guideTitle').textContent = guide?.title || '이 지역의 확인된 시간표를 준비 중이에요';
  $('guideDescription').textContent = guide?.description ||
    '가입 지역은 저장되었습니다. 운행 시각을 임의로 만들지 않으며, 공식 자료를 확인한 뒤 이곳에 추가합니다.';
  $('guideKicker').textContent = guide ? '공식 자료 · 출발 시각만 확인' : '지역 교통 정보';
  $('guideCaution').hidden = !guide;
  $('guideSource').hidden = !guide;
  routes.hidden = !guide;
  if (!guide) return;
  for (const route of guide.routes) {
    const card = document.createElement('section'); card.className = 'guide-route';
    const name = document.createElement('h4'); name.textContent = `${route.origin} → ${route.destination}`;
    const number = document.createElement('p'); number.textContent = `${route.name}번 · 기점 출발`;
    const times = document.createElement('div'); times.className = 'guide-times';
    for (const departure of route.departures) {
      const time = document.createElement('span'); time.className = 'guide-time';
      time.textContent = departure.time;
      if (departure.note) {
        const note = document.createElement('small'); note.textContent = departure.note; time.append(note);
      }
      times.append(time);
    }
    card.append(name, number, times); routes.append(card);
  }
  $('guideCaution').textContent = guide.caution;
  $('guideSourceLink').href = guide.sourceUrl;
  $('guideSourceLink').textContent = '삼척시 버스정보시스템 ↗';
  $('guideImageLink').href = guide.sourceImageUrl;
  $('guideCheckedOn').textContent = `· 확인일 ${guide.sourceCheckedOn}`;
}

async function showPlanner() {
  $('authSection').hidden = true;
  $('plannerSection').hidden = false;
  $('regionTitle').textContent = `${profile.province} ${profile.district}`;
  $('navigation').hidden = $('logout').hidden = false;
  $('oldTab').hidden = $('noData').hidden = $('plannerFormWrap').hidden = $('historySection').hidden = true;
  $('authForm').reset();
  pendingKey = null;
  hidePassword();
  fillDistricts();
  showPage('searchPage');
  const current = profile;
  await openJourney(profile, api, showPage);
  if (profile !== current || !['51230','47730'].includes(profile.regionCode)) return;
  const stops = await api('/stops');
  if (profile !== current) return;
  const isSamcheok = profile.regionCode === '51230';
  $('noData').hidden = !isSamcheok && stops.length > 0;
  $('allRoutes').hidden = !isSamcheok;
  $('plannerFormWrap').hidden = profile.regionCode !== '47730' || stops.length === 0;
  $('historySection').hidden = stops.length === 0;
  if (!$('noData').hidden) await showRegionGuide();
  if (profile !== current) return;
  $('oldTab').hidden = false;
  $('origin').replaceChildren(...stops.map(s => option(s.id, s.name)));
  $('target').replaceChildren(...stops.map(s => option(s.id, s.name)));
  $('plannerScope').textContent = profile.regionCode === '51230' ?
    '현재 추천 구간: 70번 버스 · 도계/미로에서 삼척의료원 왕복' :
    '시간표가 확인된 정류장 구간만 추천합니다.';
  const destination = stops.find(s => s.name.includes(profile.regionCode === '51230' ? '삼척의료원' : '안계터미널'));
  if (destination) $('target').value = String(destination.id);
  const start = stops.find(s => s.name.includes(profile.regionCode === '51230' ? '도계버스터미널' : '사천'));
  if (start) $('origin').value = String(start.id);
  const tomorrow = new Date(Date.now() + 86400000);
  tomorrow.setHours(profile.regionCode === '51230' ? 11 : 10, 0, 0, 0);
  const local = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  $('appointment').value = local;
  if (stops.length > 0) await loadHistory();
}

function time(value) { return value?.slice(0, 5) || ''; }
function clock(value) { return value?.slice(11, 16) || ''; }
function minuteOf(value) { const [hour, minute] = time(value).split(':').map(Number); return hour * 60 + minute; }
function element(tag, className, value) {
  const node = document.createElement(tag); node.className = className; node.textContent = value; return node;
}

function renderResult(plan) {
  const el = $('result');
  el.hidden = false;
  el.className = `result ${plan.status === 'ROUND_TRIP' ? '' : 'bad'}`;
  el.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = ({ROUND_TRIP: '예약에 맞는 왕복 버스를 찾았어요', NO_OUTBOUND: '진료 전에 도착할 버스가 없어요',
    NO_RETURN: '진료 후 돌아올 버스가 없어요', DATA_UNAVAILABLE: '확인된 시간표가 없어요'})[plan.status] || '조회 결과';
  const body = document.createElement('p');
  body.textContent = plan.message;
  el.append(heading, body);
  const summary = document.createElement('div'); summary.className = 'plan-summary';
  summary.append(element('span', '', `예약 ${clock(plan.appointmentAt)}`),
    element('span', '', `예상 진료 종료 ${clock(plan.estimatedEndAt)}`),
    element('span', '', `귀가 정류장 도착 가능 ${clock(plan.readyToReturnAt)}`));
  el.append(summary);
  if (plan.outbound || plan.returnTrip) {
    const grid = document.createElement('div');
    grid.className = 'trip-grid';
    for (const [label, trip] of [['갈 때', plan.outbound], ['돌아올 때', plan.returnTrip]]) {
      const box = document.createElement('div');
      box.className = 'trip';
      const title = document.createElement('strong'); title.textContent = `${label} · ${trip?.routeName || '버스 없음'}`;
      const detail = document.createElement('span'); detail.textContent = trip ? `${time(trip.departure)} → ${time(trip.arrival)}` : '가능한 버스 없음';
      box.append(title, detail);
      if (trip) {
        box.append(element('small', 'trip-stops', `${trip.origin} 탑승 → ${trip.target} 하차`));
        const gap = label === '갈 때' ? minuteOf(plan.appointmentAt.slice(11)) - minuteOf(trip.arrival) - plan.walkMinutes :
          minuteOf(trip.departure) - minuteOf(plan.readyToReturnAt.slice(11));
        box.append(element('small', 'trip-reason', label === '갈 때' ? `병원 이동 ${plan.walkMinutes}분 후 예약까지 ${gap}분 여유` :
          `진료·정류장 이동 후 대기 약 ${gap}분`));
      }
      grid.append(box);
    }
    el.append(grid);
  }
  const caution = document.createElement('span');
  caution.className = 'warning';
  caution.textContent = '정류장 시각과 진료 종료는 예상입니다. 실시간 도착·운행 취소·휴일 운행은 반영되지 않습니다. 이동 전에 운행사와 병원에 확인해 주세요.';
  el.append(caution);
  if (plan.status !== 'DATA_UNAVAILABLE') {
    const source = document.createElement('p'); source.className = 'source';
    const link = document.createElement('a'); link.href = plan.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = plan.officialSourceUrl ? '정류장별 시간표 (KTDB 자료) ↗' : '의성군 공식 시간표 ↗';
    source.append('자료 출처: ', link);
    if (plan.officialSourceUrl) {
      const official = document.createElement('a'); official.href = plan.officialSourceUrl;
      official.target = '_blank'; official.rel = 'noopener noreferrer'; official.textContent = '삼척시 공식 배차·공지 확인 ↗';
      source.append(' · ', official);
    }
    el.append(source);
  }
  el.scrollIntoView({behavior: 'smooth', block: 'start'});
}

async function loadHistory() {
  const items = await api('/plans');
  const list = $('historyList');
  list.replaceChildren();
  if (!items.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = '아직 확인한 일정이 없습니다.'; list.append(empty); return; }
  for (const item of items) {
    const row = document.createElement('div'); row.className = 'history-item';
    const description = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = `${item.origin} → ${item.target}`;
    const small = document.createElement('small'); small.textContent = `${String(item.appointmentAt).replace('T', ' ').slice(0, 16)} · ${item.status === 'ROUND_TRIP' ? '왕복 후보' : '다른 일정 필요'}`;
    description.append(title, small);
    const button = document.createElement('button'); button.type = 'button'; button.textContent = '결과 보기';
    button.addEventListener('click', async () => { try { renderResult(await api(`/plans/${item.id}`)); } catch (e) { notice(e.message); } });
    row.append(description, button); list.append(row);
  }
}

function hidePassword() {
  $('password').type = 'password';
  $('reveal').setAttribute('aria-pressed','false');
}

function showPage(id) {
  for (const button of document.querySelectorAll('[data-page]')) {
    const active = id === button.dataset.page;
    $(button.dataset.page).hidden = !active;
    if (active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  $('journeyResult').hidden = true;
  $('plannerTitle').textContent = {searchPage:'어느 병원에 가시나요?', savedPage:'저장한 일정', legacy:'정류장 시간표'}[id];
  window.scrollTo(0,0);
}

async function startup() {
  $('help').onclick = () => $('guide').showModal();
  for (const button of document.querySelectorAll('[data-close]')) {
    button.onclick = () => button.closest('dialog').close();
  }
  $('reveal').onclick = () => {
    const visible = $('password').type === 'password';
    $('password').type = visible ? 'text' : 'password';
    $('reveal').setAttribute('aria-pressed',visible);
  };
  for (const button of document.querySelectorAll('[data-page]')) {
    button.onclick = () => showPage(button.dataset.page);
  }
  $('signupTab').addEventListener('click', () => setMode('signup'));
  $('loginTab').addEventListener('click', () => setMode('login'));
  $('province').addEventListener('change', fillDistricts);
  $('authForm').addEventListener('submit', async event => {
    event.preventDefault(); notice('');
    const button = $('authSubmit'); const normal = button.textContent; setBusy(button, true, normal);
    $('signupTab').disabled = $('loginTab').disabled = true;
    try {
      const input = {username: $('username').value.trim(), password: $('password').value};
      if (mode === 'signup') input.regionCode = $('district').value;
      profile = await api(`/auth/${mode}`, {method: 'POST', body: JSON.stringify(input)});
      await showPlanner();
    } catch (e) { notice(e.message); }
    finally { $('signupTab').disabled = $('loginTab').disabled = false; setBusy(button, false, normal); }
  });
  $('planForm').addEventListener('submit', async event => {
    event.preventDefault(); notice('');
    const button = $('planSubmit'); setBusy(button, true, '왕복 일정 확인하기 →');
    if (!pendingKey) pendingKey = crypto.randomUUID();
    try {
      const plan = await api('/plans', {method: 'POST', body: JSON.stringify({
        originStopId: Number($('origin').value), targetStopId: Number($('target').value),
        appointmentAt: $('appointment').value, visitMinutes: Number($('visitMinutes').value),
        walkMinutes: Number($('walkMinutes').value), idempotencyKey: pendingKey
      })});
      pendingKey = null;
      renderResult(plan); await loadHistory();
    } catch (e) { notice(e.message); if (e.code === 'IDEMPOTENCY_CONFLICT') pendingKey = null; }
    finally { setBusy(button, false, '왕복 일정 확인하기 →'); }
  });
  for (const field of ['origin', 'target', 'appointment', 'visitMinutes', 'walkMinutes']) $(field).addEventListener('change', () => { pendingKey = null; });
  $('refreshHistory').addEventListener('click', () => loadHistory().catch(e => notice(e.message)));
  $('logout').addEventListener('click', async () => { try { await api('/auth/logout', {method: 'POST'}); closeJourney(); profile = null; $('navigation').hidden = $('logout').hidden = true; setMode('login'); $('plannerSection').hidden = true; $('authSection').hidden = false; $('result').hidden = true; notice(''); } catch(e) { notice(e.message); } });
  try {
    regions = await api('/regions'); fillProvinces();
    try { profile = await api('/auth/me'); await showPlanner(); } catch (e) { if (e.status !== 401) notice(e.message); }
  } catch (e) { notice(`지역 목록을 불러오지 못했습니다. 새로고침해 주세요. ${e.message}`); }
}
startup();
