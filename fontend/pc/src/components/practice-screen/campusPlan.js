// 校园局部坐标，东为 +X，南为 +Z。广严大道北段从校门向西南延伸。
export const northGate = { x: 24, z: -116, yaw: -.77 };

export function localPoint(origin, x, z) {
  const c = Math.cos(origin.yaw), s = Math.sin(origin.yaw);
  return { x: origin.x + x * c + z * s, z: origin.z - x * s + z * c };
}

export const buildings = [
  { id: 'A', name: '忠孝大楼', code: 'A 教', x: 15, z: 161, yaw: Math.PI, width: 110, depth: 34, floors: 5, pattern: /忠孝/ },
  { id: 'B', name: '仁爱大楼', code: 'B 教', x: 15, z: 86, yaw: 0, width: 114, depth: 30, floors: 5, pattern: /仁爱/ },
  { id: 'C', name: '信义大楼', code: 'C 教', x: 0, z: 38, yaw: 0, width: 84, depth: 27, floors: 5, pattern: /信义/ },
  { id: 'L', name: '锦城图书馆', code: '图书馆', ...localPoint(northGate, 0, 205), yaw: northGate.yaw + Math.PI, width: 88, depth: 23, floors: 5, pattern: /图书馆/ },
  { id: 'S', name: '四维大楼', code: 'X · Z · D 教', ...localPoint(northGate, -105, 14), yaw: northGate.yaw, width: 146, depth: 48, wingZ: 14, wing: 19, floors: 5, pattern: /四维/ },
  { id: 'H', name: '和平大楼', code: '东 · 主 · 西', ...localPoint(northGate, 76, 22), yaw: northGate.yaw, width: 112, depth: 43, wingZ: 11.5, wing: 9, floors: 7, pattern: /和平/ },
  { id: 'T', name: '至善大楼', code: '至善', ...localPoint(northGate, 213, 80), yaw: northGate.yaw, width: 78, depth: 70, wingZ: -25, wing: 14, floors: 9, pattern: /至善/ },
];

// 轮廓与平面降级视图共用，依次为桃李湖、苹果湖和爱心湖。
export const lakes = [
  [[-111,-91],[-106,-99],[-97,-101],[-88,-97],[-80,-89],[-75,-80],[-65,-73],[-60,-66],[-64,-57],[-75,-52],[-84,-55],[-94,-62],[-99,-72],[-108,-80]],
  [[-41,-9],[-38,-25],[-31,-37],[-22,-34],[-7,-23],[5,-10],[13,3],[9,11],[-5,14],[-23,14],[-37,11]],
  [[-31,200],[-27,193],[-21,192],[-14,196],[-7,193],[-2,199],[-2,208],[-8,224],[-12,231],[-18,227],[-29,211]],
];

export function lessonPlace(lesson) {
  if (lesson.place_type === 'outside') return {};
  const parts = [lesson.location, lesson.room_location, lesson.room_name, lesson.room_code]
    .filter(Boolean).map(value => String(value).normalize('NFKC').toUpperCase().trim());
  const text = parts.join(' ');
  const names = buildings.filter(item => item.pattern.test(text));
  const codes = [...text.matchAll(/(?:^|[^A-Z0-9])([ABCXZD])\s*(?:教(?:学楼)?|座|栋|楼|区)?[\s-]*(\d{3,4})(?!\d)/g)];
  if (names.length > 1 || new Set(codes.map(match => match[1] + match[2])).size > 1) return {};
  const [named] = names;
  const [coded] = codes;
  const wing = coded?.[1] || text.match(/(?:^|[^A-Z0-9])([ABCXZD])\s*(?:教(?:学楼)?|座|栋|楼|区)/)?.[1];
  const block = named?.id === 'T' && /[ABC]\s*区/.test(text);
  const key = block ? named.id : wing && ('XZD'.includes(wing) ? 'S' : wing);
  const building = named || buildings.find(item => item.id === key);
  if (!building || (key && named && key !== named.id)) return {};
  const number = coded?.[2] || text.match(/(?:^|[^\dA-Z])(\d{3,4})(?:室|教室|报告厅|宣讲室|实验室|机房|$|\s)/)?.[1];
  const explicit = text.match(/(?:^|\D)(\d{1,2})\s*(?:楼|层|F)(?![A-Z])/);
  if (explicit && number && Number(explicit[1]) !== Number(number.slice(0, -2))) return { building: building.id };
  const floor = Number(explicit?.[1] || number?.slice(0, -2));
  const room = coded ? wing + (block ? '区' : '') + number : number || '';
  return { building: building.id, floor: floor > 0 && floor <= building.floors ? floor : null, room,
    wing: wing || text.match(/东楼|西楼|主楼/)?.[0] || '' };
}

export function lessonState(item, time, relativeDay) {
  if (!item.start || !item.end || item.start >= item.end) return 'unknown';
  if (relativeDay < 0 || (relativeDay === 0 && time >= item.end)) return 'finished';
  if (relativeDay > 0 || time < item.start) return 'upcoming';
  return 'live';
}

export const stateText = { live: '上课中', upcoming: '待上课', finished: '已结束', unknown: '时间待定' };

export function locateLessons(rows, bases) {
  const lookup = new Map((bases || []).map(base => [base.id, base]));
  return (rows || []).map(row => {
    const place = lessonPlace(row);
    const building = buildings.find(item => item.id === place.building);
    const base = lookup.get(row.base_id);
    const label = base?.name || (building && place.room ? [building.name, place.wing?.endsWith('楼') ? place.wing : '', place.room].filter(Boolean).join(' ') :
      row.location || row.room_location || row.room_name || row.room_code || (row.place_type === 'outside' ? '校外地点待补充' : '教室待补充'));
    const raw = [...new Set([row.location, row.room_location, row.room_name].filter(Boolean))].join(' · ');
    return { ...row, ...place, label, raw, base, start: row.start_time?.slice(0, 5), end: row.end_time?.slice(0, 5) };
  });
}

// 各教学区只做相对位置示意，不推断门牌的实测坐标。
export function roomPosition(building, lesson) {
  const columns = building.id === 'S' ? 12 : 8;
  const section = ({ X: 0, Z: 1, D: 2, 西楼: 0, 主楼: 1, 东楼: 2 })[lesson.wing];
  const number = Math.max(0, Number(lesson.room?.slice(-2) || 1) - 1);
  const column = section === undefined ? Math.floor(number / 2) % columns
    : Math.floor((section + ((Math.floor(number / 2) % 4) + 0.5) / 4) * columns / 3);
  return { x: ((column + 0.5) / columns - 0.5) * building.width, z: (number % 2 ? 1 : -1) * 5.6,
    width: building.width / columns, depth: 8 };
}
