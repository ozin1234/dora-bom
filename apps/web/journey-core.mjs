const API = 'https://api.transitous.org/api/v1/';
const incheonDongs = {"만석동": "제물포구", "화수동": "제물포구", "송현동": "제물포구", "화평동": "제물포구", "창영동": "제물포구", "송림동": "제물포구", "중앙동1가": "제물포구", "중앙동2가": "제물포구", "중앙동3가": "제물포구", "중앙동4가": "제물포구", "해안동1가": "제물포구", "해안동2가": "제물포구", "해안동3가": "제물포구", "해안동4가": "제물포구", "관동1가": "제물포구", "관동2가": "제물포구", "관동3가": "제물포구", "항동1가": "제물포구", "항동2가": "제물포구", "항동3가": "제물포구", "항동4가": "제물포구", "항동5가": "제물포구", "항동6가": "제물포구", "항동7가": "제물포구", "송학동1가": "제물포구", "송학동2가": "제물포구", "송학동3가": "제물포구", "사동": "제물포구", "신생동": "제물포구", "신포동": "제물포구", "답동": "제물포구", "신흥동1가": "제물포구", "신흥동2가": "제물포구", "신흥동3가": "제물포구", "선화동": "제물포구", "유동": "제물포구", "율목동": "제물포구", "도원동": "제물포구", "내동": "제물포구", "경동": "제물포구", "용동": "제물포구", "인현동": "제물포구", "전동": "제물포구", "북성동1가": "제물포구", "북성동2가": "제물포구", "북성동3가": "제물포구", "선린동": "제물포구", "송월동1가": "제물포구", "송월동2가": "제물포구", "송월동3가": "제물포구", "중산동": "영종구", "운남동": "영종구", "운서동": "영종구", "운북동": "영종구", "을왕동": "영종구", "남북동": "영종구", "덕교동": "영종구", "무의동": "영종구", "검암동": "서해구", "경서동": "서해구", "공촌동": "서해구", "연희동": "서해구", "심곡동": "서해구", "가정동": "서해구", "신현동": "서해구", "석남동": "서해구", "원창동": "서해구", "가좌동": "서해구", "청라동": "서해구", "백석동": "검단구", "시천동": "검단구", "마전동": "검단구", "당하동": "검단구", "원당동": "검단구", "대곡동": "검단구", "오류동": "검단구", "왕길동": "검단구", "불로동": "검단구"};
const koreanDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul', dateStyle:'short', timeStyle:'short'});
export const localStamp = date => koreanDate.format(new Date(date)).replace(' ', 'T');
const compact = value => value.replace(/\s+/g, '');
const aliases = {'강원특별자치도':['강원도'], '전북특별자치도':['전라북도'], '전남광주통합특별시':['전라남도','광주광역시']};

async function provider(path, params, signal) {
  const url = new URL(API + path);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {signal: AbortSignal.any([AbortSignal.timeout(20000), ...(signal ? [signal] : [])]),
    referrerPolicy:'strict-origin', credentials:'omit'});
  if (!response.ok) throw new Error(response.status === 429 ? '교통 검색 요청이 많습니다. 잠시 뒤 다시 검색해 주세요.' : '교통 시간표에 연결하지 못했습니다. 다시 검색해 주세요.');
  return response.json();
}

export function inRegion(place, region) {
  if (place.country !== 'KR') return false;
  const areas = new Set((place.areas || []).map(a => a.name));
  if (![region.province, ...(aliases[region.province] || [])].some(name => areas.has(name))) return false;
  if (region.province === '인천광역시') {
    for (const area of areas) if (incheonDongs[area]) return incheonDongs[area] === region.district;
    if (areas.has('동구') && region.district === '제물포구') return true;
  }
  return region.district.split(/\s+/).every(name => areas.has(name)) || areas.has(compact(region.district));
}

export async function findOrigins(region, query, signal) {
  // Many Korean station records omit the final 역 in their stop name.
  if (query.length > 2 && query.endsWith('역')) query = query.slice(0,-1);
  let results = await provider('geocode', {text:region.district+' '+query, language:'ko', limit:35}, signal);
  if (Array.isArray(results) && !results.some(p=>inRegion(p,region) && compact(p.name || '').includes(compact(query)))) {
    results = await provider('geocode',{text:query,language:'ko',limit:35},signal);
  }
  if (!Array.isArray(results)) throw new Error('출발지 응답을 읽을 수 없습니다.');
  const seen = new Set();
  return results.filter(p => inRegion(p,region) && p.name && Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .filter(p => p.type !== 'AREA' && (compact(p.name).includes(compact(query)) || p.type === 'ADDRESS'))
    .map(p => ({name:p.name, lat:p.lat, lon:p.lon,
      address:[...new Set((p.areas || []).filter(a=>a.adminLevel>=4).map(a=>a.name))].join(' '),
      type:p.type === 'STOP' ? '정류장·역' : '장소', id:p.id || [p.lat,p.lon].join(',')}))
    .filter(p => {const key=p.name+'|'+p.lat.toFixed(4)+'|'+p.lon.toFixed(4); if(seen.has(key))return false; seen.add(key); return true;}).slice(0,15);
}

export function choose(data, bound, inbound, day) {
  if (!Array.isArray(data.itineraries)) throw new Error('교통 경로 응답을 읽을 수 없습니다.');
  const all = [...data.itineraries,...(data.direct || []).filter(i=>i.legs?.every(l=>l.mode==='WALK'))];
  const valid = all.filter(i => {
    const start=Date.parse(i.startTime), end=Date.parse(i.endTime);
    return Number.isFinite(start) && Number.isFinite(end) && end>=start && i.legs?.length &&
      i.legs.every(l=>!l.cancelled && l.from && l.to && Number.isFinite(Date.parse(l.startTime)) && Number.isFinite(Date.parse(l.endTime))) &&
      localStamp(start).slice(0,10)===day && (inbound ? start>=bound : end<=bound);
  });
  valid.sort((a,b)=>(inbound ? Date.parse(a.endTime)-Date.parse(b.endTime) : Date.parse(b.startTime)-Date.parse(a.startTime)) ||
    (a.transfers||0)-(b.transfers||0) || a.duration-b.duration);
  const i=valid[0];
  if(!i)return null;
  return {start:localStamp(i.startTime), end:localStamp(i.endTime), transfers:i.transfers||0,
    legs:i.legs.map(l=>({mode:l.mode, route:l.routeShortName||l.displayName||l.routeLongName||'',
      from:l.from.name,to:l.to.name,start:localStamp(l.startTime),end:localStamp(l.endTime), headsign:l.headsign||''}))};
}

export async function planJourney(origin,hospital,appointment,visit,buffer,signal) {
  const at=Date.parse(appointment+':00+09:00');
  if(!Number.isFinite(at)||localStamp(at)!==appointment || !Number.isInteger(visit)||visit<10||visit>480||
    !Number.isInteger(buffer)||buffer<0||buffer>120) throw new Error('예약 시간과 소요 시간을 확인해 주세요.');
  const deadline=at-buffer*60000, end=at+visit*60000;
  const coord=p=>p.lat+','+p.lon;
  async function direction(from,to,bound,inbound) {
    const data=await provider('plan',{fromPlace:coord(from),toPlace:coord(to),arriveBy:String(!inbound),
      time:new Date(bound).toISOString(),numItineraries:6,language:'ko'},signal);
    return choose(data,bound,inbound,localStamp(bound).slice(0,10));
  }
  const [out,back]=await Promise.allSettled([direction(origin,hospital,deadline,false),direction(hospital,origin,end,true)]);
  if (out.status === 'rejected' && back.status === 'rejected') throw out.reason;
  return {origin:origin.name,hospital:hospital.name,address:hospital.address,appointment,visit,buffer,
    estimatedEnd:localStamp(end),out:out.value || null,back:back.value || null,
    outFailed:out.status==='rejected',backFailed:back.status==='rejected'};
}
