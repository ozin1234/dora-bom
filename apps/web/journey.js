import {findOrigins, localStamp, planJourney} from './journey-core.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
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
  const whole = Math.floor(value/60);
  return (whole ? whole+'시간' : '') + (value%60 || !whole ? (whole?' ':'')+value%60+'분' : '');
}

function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href','#i-'+name);
  svg.setAttribute('class','ic'); svg.setAttribute('aria-hidden','true');
  svg.append(use);
  return svg;
}

function render(plan, back, save) {
  const box = $('journeyResult');
  const time = value => shortTime(value,plan.appointment.slice(0,10));
  const close = el('button',save?'‹  조건 수정':'‹  목록으로');
  close.className='back'; close.onclick=back;
  const title=el('div','');
  title.className='resultTitle';
  title.append(close,el('h2',plan.origin+' ↔ '+plan.hospital),
    el('p',plan.appointment.slice(0,10)+'  ·  예약 '+time(plan.appointment)+'  ·  종료 예상 '+time(plan.estimatedEnd)));
  box.replaceChildren(title);
  const overview=el('div','');
  overview.className='overview';
  const details=[];
  for (const [label,trip,start,end] of [['갈 때',plan.out,plan.origin,plan.hospital],['올 때',plan.back,plan.hospital,plan.origin]]) {
    const out=label==='갈 때';
    const summary=el('div','');
    overview.append(summary);
    summary.append(el('b',label));
    const detail=el('section','');
    detail.className='direction';
    detail.append(el('h3',label+'  ·  '+start+' → '+end));
    details.push(detail);
    if (!trip) {
      const failed=out?plan.outFailed:plan.backFailed;
      summary.append(el('strong',failed?'조회 실패':'경로 없음'));
      detail.append(el('p',failed?'경로를 불러오지 못했어요. 왕복 길찾기에서 다시 조회해 주세요.':'시간에 맞는 경로를 찾지 못했어요. 장소나 예약 시간을 바꿔 보세요.'));
      continue;
    }
    const gap=out?plan.earlyMinutes:plan.waitMinutes;
    const routes=trip.legs.filter(l=>l.mode!=='WALK').map(l=>l.route||'대중교통');
    summary.append(el('strong',time(trip.start)+' → '+time(trip.end)),el('span',routes.length?routes.join(' → ')+' · 환승 '+trip.transfers+'회':'도보'));
    const list=el('ol','');
    for (const leg of trip.legs) {
      const walk=leg.mode==='WALK';
      const item=el('li','');
      if (walk) item.className='walk';
      const desc=el('div','');
      const a=placeName(leg.from,start,end), b=placeName(leg.to,start,end);
      const heading=walk?'도보':(leg.route||'대중교통')+(plan.regionCode!=='51230' && leg.headsign?' ('+leg.headsign+' 방면)':'');
      desc.append(el('strong',heading),el('small',walk?(a===b?a:a+' → '+b):a+' 승차 → '+b+' 하차'));
      item.append(icon(walk?'walk':'bus'),desc,el('span',time(leg.start)+'–'+time(leg.end)));
      list.append(item);
    }
    detail.append(list);
    if (Number.isInteger(gap)) {
      const note=el('p',(out?'병원 도착 후 예약까지 ':'예상 진료 종료 후 출발까지 ')+duration(gap));
      note.className=gap>=60?'warning':'timing';
      note.prepend(icon('time'));
      detail.append(note);
    }
  }
  box.append(overview);
  if(plan.regionCode==='51230')samcheokNotice(plan,box);
  box.append(...details);
  const hint=el('p','시간표 기준 예상 경로입니다. 실제 운행과 진료 종료 시각은 달라질 수 있어요.');
  hint.className='hint'; box.append(hint);
  if (save && (plan.out || plan.back)) {
    const button=el('button','이 일정 저장');
    button.prepend(icon('save')); button.className='primary';
    button.onclick=async()=>{
      button.disabled=true;
      try {await save();button.textContent='저장됨';}
      catch {button.textContent='저장 다시 시도';button.disabled=false;}
    };
    box.append(button);
  }
  box.hidden=false;
  box.focus({preventScroll:true});
  box.scrollIntoView({block:'start'});
}

export function closeJourney() {
  scope?.abort();
  $('picker').close();
  $('journeyForm').reset();
  for(const id of ['originQuery','hospitalQuery']) $(id).value='';
  for(const id of ['choices','journeyHistory','journeyResult','areaExamples']) $(id).replaceChildren();
  $('journeyResult').hidden=true;
  $('findJourney').disabled=false;
}

export async function openJourney(region, api, showPage) {
  closeJourney();
  scope=new AbortController();
  const signal=scope.signal;
  const on=(id,type,fn)=>$(id).addEventListener(type,fn,{signal});
  let origin, hospital, catalog=[], searching=0, revision=0, catalogFailed=false;
  const picker=$('picker');
  const choices=$('choices');
  const status=$('placeStatus');
  $('journeyAt').value=localStamp(Date.now()+86400000).slice(0,10)+'T11:00';
  $('originQuery').placeholder=region.district+' 정류장·역·장소 이름';
  const compact=text=>text.replace(/\s+/g,'').toLowerCase();

  function change() {
    revision++;
    $('findJourney').disabled=false;
    $('journeyStatus').textContent='';
    for (const [item,id,placeholder] of [[origin,'fromChoice','어디서 출발하세요?'],[hospital,'hospitalChoice','방문할 병원을 선택하세요']]) {
      $(id).textContent=item?.name||placeholder;
      $(id).classList.toggle('selected',!!item);
    }
    const at=$('journeyAt').value;
    const t=Date.parse(at+':00+09:00');
    const end=t+Number($('visit').value)*60000;
    const deadline=t-Number($('buffer').value)*60000;
    const fmt=value=>shortTime(localStamp(value),at.slice(0,10));
    $('estimate').textContent=Number.isFinite(t) && $('visit').validity.valid && $('buffer').validity.valid ?
      fmt(deadline)+'까지 도착   ·   '+fmt(end)+' 진료 종료 예상':'시간과 소요 시간을 확인하세요.';
  }
  change();
  on('journeyForm','input',change);
  for(const b of document.querySelectorAll('[data-step]')) {
    b.addEventListener('click',()=>{
      const input=b.parentElement.querySelector('input');
      input.value=Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value)+Number(b.dataset.step)));
      change();
    },{signal});
  }

  function options(items, isStart) {
    choices.replaceChildren();
    for (const p of items.slice(0,150)) {
      const b=el('button','');
      const name=el('span','');
      name.append(el('b',p.name),el('small',(p.type?p.type+' · ':'')+p.address));
      b.append(icon(isStart?'pin':'clinic'),name,icon('arrow'));
      b.onclick=()=>{
        if(isStart)origin=p;else hospital=p;
        change();picker.close();
      };
      choices.append(b);
    }
    choices.scrollTop=0;
  }
  function hospitals() {
    const query=compact($('hospitalQuery').value);
    const found=catalog.filter(p=>compact(p.name+p.address).includes(query));
    status.textContent=catalogFailed?'병원 목록을 불러오지 못했습니다. 새로고침해 주세요.':
      !catalog.length?'병원 목록을 불러오고 있어요…':!found.length?'일치하는 병원이 없어요. 다른 이름이나 주소를 검색해 보세요.':
      region.district+' 병원 '+found.length+'곳'+(found.length>150?' 중 150곳 표시 · 동네로 좁혀 보세요.':'');
    options(found,false);
  }
  function openPicker(start) {
    searching++;
    $('originFields').hidden=!start;
    $('hospitalFields').hidden=start;
    $('pickerTitle').textContent=start?'출발지 찾기':'방문할 병원';
    choices.replaceChildren();
    status.textContent=region.district+' 안에서 출발할 곳을 검색하세요.';
    if(!start)hospitals();
    picker.showModal();
    $(start?'originQuery':'hospitalQuery').focus();
  }
  on('pickOrigin','click',()=>openPicker(true));
  on('pickHospital','click',()=>openPicker(false));
  on('picker','close',()=>{searching++;});
  on('hospitalQuery','input',hospitals);
  on('originQuery','input',()=>{searching++;choices.replaceChildren();status.textContent='검색을 눌러 출발지를 확인하세요.';});
  async function search(example=false) {
    const query=$('originQuery').value.trim();
    if(!query){status.textContent='출발지 이름을 입력하세요.';return;}
    const id=++searching;
    const message=example?$('journeyStatus'):status;
    choices.replaceChildren();
    message.textContent='지역 안의 장소를 찾고 있어요…';
    const nearby=catalog.filter(p=>compact(p.name+p.address).includes(compact(query))).slice(0,15)
      .map(p=>({...p,type:'의료기관'}));
    try {
      let matches;
      try {matches=await findOrigins(region,query,signal);}
      catch(error){if(!nearby.length)throw error;matches=[];}
      if(id!==searching||signal.aborted)return;
      matches.push(...nearby);
      if(!matches.length){message.textContent='출발지를 찾지 못했어요. 가까운 정류장이나 역을 검색해 보세요.';return;}
      if(example){
        origin=matches.find(p=>compact(p.name)===compact(query)&&p.type==='정류장·역')||matches[0];change();
        $('journeyStatus').textContent='출발할 위치를 확인한 뒤 경로를 찾아보세요.';
      } else {
        status.textContent=matches.length+'곳 · 출발할 위치를 선택하세요.';
        options(matches,true);
      }
    }catch(e){if(id===searching&&!signal.aborted)message.textContent=e.message+' · 다시 검색해 주세요.';}
  }
  on('findOrigin','click',()=>search());
  on('originQuery','keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search();}});
  const examples=$('areaExamples');
  examples.hidden=region.regionCode!=='51230';
  if(!examples.hidden){
    examples.append(el('h2','삼척에서 바로 찾아보기'));
    for(const [place,facility] of [['강원대학교도계캠퍼스','고려의원'],['근덕면사무소','삼척시보건소'],['삼척해수욕장','선한이웃병원']]){
      const b=el('button','');
      b.setAttribute('aria-label',place+' ↔ '+facility);
      const pair=el('span','');
      pair.append(el('small',place.replace('강원대학교도계캠퍼스','강원대 도계캠퍼스')),el('b',facility));
      b.append(icon('route'),pair,icon('arrow'));
      b.onclick=()=>{
        const target=catalog.find(p=>p.name===facility);
        if(!target){$('journeyStatus').textContent='병원 목록을 확인한 뒤 다시 시도하세요.';return;}
        $('originQuery').value=place;
        $('hospitalQuery').value='';
        origin=null; hospital=target;
        change();search(true);
      };
      examples.append(b);
    }
  }
  async function history() {
    const plans=await api('/journeys',{signal});
    if(signal.aborted)return;
    const list=$('journeyHistory');
    list.replaceChildren();
    if(!plans.length){
      list.append(icon('save'),el('h3','저장한 일정이 없어요'),el('p','경로를 찾은 뒤 ‘이 일정 저장’을 눌러 보세요.'));
      const start=el('button','왕복 길찾기');start.className='lookup';start.onclick=()=>showPage('searchPage');list.append(start);
    }
    for(const plan of plans){
      const b=el('button','');
      const desc=el('span','');
      desc.append(el('small',plan.appointment.replace('T',' ')),el('b',plan.origin+' ↔ '+plan.hospital));
      b.append(icon('calendar'),desc,icon('arrow'));
      b.onclick=()=>{
        $('savedPage').hidden=true;
        render({...plan,regionCode:region.regionCode},()=>showPage('savedPage'));
      };
      list.append(b);
    }
  }
  on('journeyForm','submit',async event=>{
    event.preventDefault();
    if(!origin||!hospital){openPicker(!origin);return;}
    const current=++revision;
    $('findJourney').disabled=true;
    $('journeyStatus').textContent='예약 전 도착편과 진료 후 귀가편을 찾고 있어요…';
    try {
      const plan=await planJourney(origin,hospital,$('journeyAt').value,Number($('visit').value),Number($('buffer').value),signal,api);
      if(signal.aborted||current!==revision||$('searchPage').hidden)return;
      plan.key=crypto.randomUUID();
      plan.regionCode=region.regionCode;
      $('searchPage').hidden=true;
      render(plan,()=>showPage('searchPage'),async()=>{
        await api('/journeys',{method:'POST',body:JSON.stringify(plan),signal});
        await history();
      });
    }catch(error){
      if(!signal.aborted&&current===revision)$('journeyStatus').textContent=error.message+' · 다시 검색해 주세요.';
    }finally{
      if(!signal.aborted&&current===revision){
        $('findJourney').disabled=false;
        if($('journeyStatus').textContent.endsWith('있어요…'))$('journeyStatus').textContent='';
      }
    }
  });
  on('navigation','click',e=>{if(e.target.closest('[data-page]')){searching++;change();}});
  await Promise.all([api('/hospitals',{signal}).then(rows=>{
    if(signal.aborted)return;
    catalog=rows.map(([id,name,address,lat,lon])=>({id:String(id),name,address,lat,lon}));
    if(picker.open&&!$('hospitalFields').hidden)hospitals();
  }).catch(()=>{if(!signal.aborted){catalogFailed=true;if(picker.open&&!$('hospitalFields').hidden)hospitals();}}),
  history().catch(()=>{if(!signal.aborted)$('journeyHistory').textContent='저장 기록을 불러오지 못했습니다. 새로고침해 주세요.';})]);
}
