import {findOrigins, localStamp, planJourney} from './journey-core.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const opt = (label, value = '') => new Option(label, value);
let scope;
const shortTime = (stamp, day) => String(stamp).startsWith(day) ? stamp.slice(11) : String(stamp).replace('T',' ');
const placeName = (name, start, end) => ({START:start, END:end})[name] || name;

// Weekday route numbers published by Samcheok BIS on 2026-12-13.
const samcheokRoutes = new Set(('13-3 13-4 13-6 13-7 21-1 21-3 30-1 30-2 30-3 33 40 41 43 43-1 43-2 ' +
  '45-1 45-2 45-3 45-4 50-1 50-2 50-3 50-4 50-5 51 60 70-1 80 100 101 102 103 104 105 106 107 108 ' +
  '110 111 112 151 201 202 203 210 211 220 221 230 240 242 300 301 302 303 304 305 306 307 310 311 312 ' +
  '313 314 315 322 400 401 402 403 404 405').split(' '));

function samcheokNotice(plan, box) {
  const routes = [plan.out,plan.back].flatMap(trip => trip?.legs || [])
    .filter(leg => leg.mode !== 'WALK').map(leg => leg.route?.match(/^(\d+(?:-\d+)?)(?:\(|$)/)?.[1]);
  if (!routes.length) return;
  const unknown = [...new Set(routes.filter(number => number && !samcheokRoutes.has(number)))];
  const hint = el('p', unknown.length
    ? '교통 API의 ' + unknown.join(', ') + '번은 삼척시 평일 배차표(12월 13일 확인)에 같은 번호가 없습니다. 이용 전 실제 노선과 시간을 확인하세요. '
    : '운행일·승차 시각은 삼척시 배차표와 공지를 확인하세요. ');
  hint.className = 'warning source';
  const link = el('a','삼척시 버스정보시스템');
  link.href = 'https://samcheokbis.busrang.com/bis/schedule';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  hint.append(link);
  box.append(hint);
}

function duration(value) {
  return value < 60 ? value+'분' : Math.floor(value/60)+'시간 '+value%60+'분';
}

function render(plan, save) {
  const box = $('journeyResult');
  box.hidden = false;
  const day = plan.appointment.slice(0,10);
  const time = value => shortTime(value, day);
  box.replaceChildren(el('h3', plan.origin + ' ↔ ' + plan.hospital),
    el('p', day + ' 예약 ' + time(plan.appointment) + ' · 접수 여유 ' + plan.buffer + '분 · 진료 종료 예상 ' + time(plan.estimatedEnd)));
  if (plan.regionCode === '51230') samcheokNotice(plan, box);
  for (const [label, trip, start, end] of [['갈 때',plan.out,plan.origin,plan.hospital], ['올 때',plan.back,plan.hospital,plan.origin]]) {
    box.append(el('h4', label + ' · ' + start + ' → ' + end));
    if (!trip) {
      const failed = label === '갈 때' ? plan.outFailed : plan.backFailed;
      box.append(el('p',failed ? '이 방향의 경로를 불러오지 못했습니다. 다시 검색해 주세요.' : '이 날짜와 시간 조건에 맞는 경로를 찾지 못했습니다. 출발지나 시간을 바꿔 확인하세요.'));
      continue;
    }
    box.append(el('strong', time(trip.start) + ' 출발 → ' + time(trip.end) + ' 도착 · 환승 ' + trip.transfers + '회'));
    const gap = label === '갈 때' ? plan.earlyMinutes : plan.waitMinutes;
    if (Number.isInteger(gap)) {
      const note = el('p', label === '갈 때' ? '병원 도착 후 예약까지 '+duration(gap) : '예상 진료 종료 후 출발까지 '+duration(gap));
      note.className = gap >= 60 ? 'warning' : 'timing';
      box.append(note);
    }
    const list = el('ol','');
    for (const leg of trip.legs) {
      const walk = leg.mode === 'WALK';
      const item = el('li', time(leg.start) + '–' + time(leg.end) + '  ' + (walk ? '도보' : leg.route || '대중교통') +
        (!walk && plan.regionCode !== '51230' && leg.headsign ? ' (' + leg.headsign + ' 방면)' : ''));
      item.append(el('small', placeName(leg.from,start,end) + (walk ? ' → ' : ' 승차 → ') + placeName(leg.to,start,end) + (walk ? '' : ' 하차')));
      list.append(item);
    }
    box.append(list);
  }
  box.append(el('p','시간표 기준 예상 경로입니다. 당일 운행과 실제 진료 종료 시각에 따라 달라질 수 있습니다.'));
  if (save && (plan.out || plan.back)) {
    const button = el('button','이 일정 저장'); button.type='button'; button.className='lookup';
    button.onclick = async () => {
      button.disabled=true;
      try { await save(); button.textContent='저장됨'; }
      catch { button.textContent='저장 다시 시도'; button.disabled=false; }
    };
    box.append(button);
  }
  box.scrollIntoView({block:'nearest'});
}

export function closeJourney() {
  scope?.abort();
  scope = null;
  $('journeyForm').reset();
  $('journeyHistory').replaceChildren();
  $('journeyResult').hidden = true;
  $('legacy').open = false;
  $('findJourney').disabled = false;
}

export async function openJourney(region, api) {
  closeJourney();
  scope = new AbortController();
  const signal = scope.signal;
  const on = (id, type, fn) => $(id).addEventListener(type,fn,{signal});
  let origins = [], catalog = [], revision = 0, searching = 0, planning = 0;
  const from = $('fromChoice'), to = $('hospitalChoice');
  from.replaceChildren(opt('출발지를 검색해 주세요'));
  $('originQuery').placeholder = region.regionCode === '51230' ? '예: 강원대학교도계캠퍼스' : '정류장·역·장소 이름';
  $('originStatus').textContent = region.district + ' 안에서 출발할 곳을 검색하세요.';
  $('journeyStatus').textContent='';
  $('journeyAt').value=localStamp(Date.now()+86400000).slice(0,10)+'T11:00';
  const compact = text=>text.replace(/\s+/g,'').toLowerCase();
  function filterHospitals() {
    const query = compact($('hospitalQuery').value.trim());
    const found = catalog.filter(p=>compact(p.name+' '+p.address).includes(query));
    to.replaceChildren(opt(found.length ? '병원을 선택해 주세요' : '검색 결과 없음'),
      ...found.slice(0,150).map(p=>opt(p.name+' · '+p.address,p.id)));
    $('hospitalAddress').textContent = found.length > 150 ? found.length+'곳 중 150곳 표시 · 이름이나 동네로 좁혀 주세요.' : found.length+'곳';
  }
  function clearResult() {
    revision++;
    $('journeyResult').hidden=true; $('journeyStatus').textContent='';
    $('findJourney').disabled=false;
  }
  on('journeyForm','input',clearResult);
  on('journeyForm','change',clearResult);
  on('hospitalQuery','input',filterHospitals);
  on('hospitalChoice','change',()=>{ $('hospitalAddress').textContent=catalog.find(p=>p.id===to.value)?.address || ''; });
  on('originQuery','input',()=>{searching++; origins=[];from.replaceChildren(opt('출발지를 검색해 주세요'));$('originStatus').textContent='';});
  async function search() {
    const query = $('originQuery').value.trim();
    if (!query) { $('originStatus').textContent='출발지 이름을 입력하세요.'; return; }
    clearResult();
    origins=[]; from.replaceChildren(opt('검색 중…'));
    const id=++searching;
    $('originStatus').textContent='지역 안의 장소를 찾고 있어요…';
    const nearby = catalog.filter(p=>compact(p.name+' '+p.address).includes(compact(query))).slice(0,15)
      .map(p=>({...p,type:'의료기관'}));
    try {
      let matches;
      try { matches = await findOrigins(region,query,signal); }
      catch (error) { if (!nearby.length) throw error; matches=[]; }
      matches = [...matches,...nearby];
      if (id!==searching || signal.aborted) return;
      origins=matches;
      from.replaceChildren(...(origins.length ? origins.map((p,i)=>opt(p.name+' · '+p.type+' · '+p.address,String(i))) : [opt('검색 결과 없음')]));
      $('originStatus').textContent=origins.length ? origins.length+'곳 · 출발할 위치를 확인하세요.' : '지역 안에서 찾지 못했습니다. 가까운 정류장이나 역 이름으로 다시 검색하세요.';
    } catch (error) {
      if (id!==searching || signal.aborted) return;
      from.replaceChildren(opt('다시 검색해 주세요')); $('originStatus').textContent=error.message+' · 출발지 찾기를 눌러 다시 시도하세요.';
    }
  }
  const examples = $('areaExamples');
  examples.replaceChildren();
  examples.hidden = region.regionCode !== '51230';
  if (!examples.hidden) {
    examples.append(el('strong','삼척에서 바로 찾아보기'));
    for (const [place,facility] of [['강원대학교도계캠퍼스','고려의원'],['근덕면사무소','삼척시보건소'],['삼척해수욕장','선한이웃병원']]) {
      const button = el('button', place+' ↔ '+facility);
      button.type = 'button';
      button.className = 'lookup';
      button.onclick = () => {
        const target = catalog.find(p=>p.name===facility);
        if (!target) { $('journeyStatus').textContent='병원 목록을 확인한 뒤 다시 시도하세요.'; return; }
        $('hospitalQuery').value=facility;
        filterHospitals();
        to.value=target.id;
        $('hospitalAddress').textContent=target.address;
        $('originQuery').value=place;
        search();
      };
      examples.append(button);
    }
  }
  on('findOrigin','click',search);
  on('originQuery','keydown',e=>{if(e.key==='Enter'){e.preventDefault();search();}});
  async function history() {
    const plans=await api('/journeys',{signal});
    if(signal.aborted)return;
    const list=$('journeyHistory');
    list.replaceChildren();
    if(!plans.length)list.append(el('p','아직 저장한 병원 일정이 없습니다.'));
    for(const plan of plans) {
      const b=el('button',plan.appointment.replace('T',' ')+' · '+plan.origin+' ↔ '+plan.hospital);
      b.className='lookup'; b.onclick=()=>render({...plan,regionCode:region.regionCode}); list.append(b);
    }
  }
  on('journeyForm','submit',async event=>{
    event.preventDefault();
    const origin=origins[Number(from.value)], hospital=catalog.find(p=>p.id===to.value);
    if(!origin || !hospital || from.value==='')return;
    const current=revision, id=++planning;
    $('journeyResult').hidden=true; $('findJourney').disabled=true;
    $('journeyStatus').textContent='예약 전 도착편과 진료 후 귀가편을 찾고 있어요…';
    try {
      const plan=await planJourney(origin,hospital,$('journeyAt').value,Number($('visit').value),Number($('buffer').value),signal,api);
      if(signal.aborted || current!==revision || id!==planning)return;
      plan.key=crypto.randomUUID();
      plan.regionCode=region.regionCode;
      $('journeyStatus').textContent='';
      render(plan, async()=>{await api('/journeys',{method:'POST',body:JSON.stringify(plan),signal}); await history();});
    } catch(error) {
      if(!signal.aborted && current===revision && id===planning)$('journeyStatus').textContent=error.message+' · 다시 검색해 주세요.';
    } finally {if(!signal.aborted && id===planning)$('findJourney').disabled=false;}
  });
  await Promise.all([api('/hospitals',{signal}).then(rows=>{
    if(signal.aborted)return;
    catalog=rows.map(([id,name,address,lat,lon])=>({id:String(id),name,address,lat,lon}));filterHospitals();
  }).catch(()=>{if(!signal.aborted)$('hospitalAddress').textContent='병원 목록을 불러오지 못했습니다. 새로고침해 주세요.';}),
  history().catch(()=>{if(!signal.aborted)$('journeyHistory').textContent='저장 기록을 불러오지 못했습니다. 새로고침해 주세요.';})]);
}
