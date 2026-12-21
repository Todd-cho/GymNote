const STORAGE_KEY = 'gymnote-notebook-v5';
const PREVIOUS_KEY = 'gymnote-notebook-v3';
const LEGACY_KEY = 'plain-lift-log-v2';
const $ = (id) => document.getElementById(id);
const uid = () => crypto.randomUUID();
const copy = (value) => JSON.parse(JSON.stringify(value));
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
let storageBlocked = false;
let diskSnapshot = null;
let data;
try {
  diskSnapshot = localStorage.getItem(STORAGE_KEY);
  if (diskSnapshot !== null) {
    data = JSON.parse(diskSnapshot);
  } else {
    // Start a separate history while retaining saved routines and unfinished drafts.
    const previous = JSON.parse(localStorage.getItem(PREVIOUS_KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '{}');
    data = {version:4, routines:previous.routines ?? [], exercises:previous.exercises ?? {},
      pendingByDate:previous.pendingByDate ?? {}, workouts:[], logs:[], days:{}};
  }
  if (!data || !Array.isArray(data.routines) || !Array.isArray(data.logs) || !data.days || typeof data.days !== 'object') throw Error('invalid');
} catch {
  storageBlocked = true;
  data = {version:3,routines:[],exercises:{},logs:[],days:{}};
}
data.exercises = Object.fromEntries([...new Set([...Object.keys(defaultExercises),...Object.keys(data.exercises || {})])].map(category => [category,[...new Set([...(defaultExercises[category] || []),...(data.exercises?.[category] || [])])]]));
data = migrateData(data);
function catalogKey(category,name) { return JSON.stringify([category,normalizeName(name)]); }
function isHidden(book,category,name) { return book.hiddenExercises?.includes(catalogKey(category,name)); }
for (const [category,names] of Object.entries(data.exercises)) {
  data.exercises[category] = names.filter(name=>!isHidden(data,category,name));
}
let date = today();
let draft = copy(data.pendingByDate[date] || {note:'',exercises:[]});
let dirty = false;
let routineDraft = null;
let routineCategory = Object.keys(data.exercises)[0];
const expandedExercises = new Set();
let timerEndAt = null;
let timerInterval = null;
function message(title, text='') { $('messageTitle').textContent=title; $('messageText').textContent=text; $('message').showModal(); }
function persist(next, fromCloud = false) {
  try {
    if (storageBlocked) throw Error('기존 저장 데이터를 읽을 수 없어 덮어쓰기를 중단했습니다.');
    if (localStorage.getItem(STORAGE_KEY) !== diskSnapshot) throw Error('다른 창에서 기록이 변경되었습니다. 현재 내용을 따로 보관한 뒤 새로고침해 주세요.');
    if (!fromCloud) { window.captureGymBase?.(); next.localRevision = uid(); }
    const serialized = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY,serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw Error('저장 내용을 확인하지 못했습니다.');
    diskSnapshot=serialized; data=next;
    if (!fromCloud) window.scheduleGymSync?.();
    return true;
  } catch(error) {
    $('status').textContent='저장 실패: 입력 내용은 화면에 남아 있습니다.';
    message('저장하지 못했습니다', `${error.message} 저장 공간과 브라우저 설정을 확인하고 다시 시도해 주세요.`); return false;
  }
}
function changed() { dirty = JSON.stringify(draft) !== JSON.stringify(data.pendingByDate[date] || {note:'',exercises:[]}); $('saveState').textContent = dirty ? '저장하지 않은 변경 사항' : (draft.exercises.length ? '종목 저장됨 · 최종 저장 전' : '기록을 시작해 보세요'); }
function same(a,b) { return a.category===b.category && a.exercise===b.exercise; }
function personalBest(item) {
  const best = {weight:null, reps:null};
  const matches = entry => normalizeName(entry.exercise) === normalizeName(item.exercise);
  function include(set) {
    const reps = Number(set.reps);
    if (!Number.isInteger(reps) || reps < 1) return;
    const weight = String(set.weight ?? '').trim() === '' ? null : Number(set.weight);
    if (weight !== null && (!Number.isFinite(weight) || weight < 0)) return;
    if ((weight ?? -1) > (best.weight ?? -1) || (weight === best.weight && reps > best.reps)) {
      best.weight = weight;
      best.reps = reps;
    }
  }
  data.workouts.forEach(w => w.exercises.filter(matches).forEach(e => e.sets.forEach(include)));
  return best;
}
function previousWeight(item) { return personalBest(item).weight; }
function moveItem(items, index, direction) {
  const target = index + direction;
  if (!Number.isInteger(index) || ![-1, 1].includes(direction) || index < 0 || index >= items.length || target < 0 || target >= items.length) return false;
  [items[index], items[target]] = [items[target], items[index]];
  return true;
}
function dragHandle(index, name) {
  return `<button type="button" class="drag-handle" data-drag="${index}" aria-label="${escapeHtml(name)} 순서 변경" title="끌어서 이동하거나 위아래 방향키 사용">☰</button>`;
}
function enableSorting(list, rowSelector, items, refresh) {
  let drag;
  list.onkeydown = event => {
    const handle = event.target.closest('[data-drag]');
    if (!handle || !['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const from = Number(handle.dataset.drag), step = event.key === 'ArrowUp' ? -1 : 1;
    if (moveItem(items(), from, step)) {
      refresh();
      list.querySelector(`[data-drag="${from+step}"]`).focus();
    }
  };
  list.onpointerdown = event => {
    const handle = event.target.closest('[data-drag]');
    if (!handle || !event.isPrimary || event.button !== 0 || drag) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const rows = [...list.querySelectorAll(rowSelector)];
    const from = Number(handle.dataset.drag);
    drag = {rows, from, to:from, id:event.pointerId, y:event.clientY, start:event.clientY};
    drag.rects = rows.map(row=>row.getBoundingClientRect());
    drag.scroll = window.scrollY || 0;
    rows[from].classList.add('dragging');
    function track() {
      const edge = 64;
      if (Math.abs(drag.y - drag.start) > 4) {
        if (drag.y < edge) window.scrollBy(0,-12);
        else if (drag.y > window.innerHeight-edge) window.scrollBy(0,12);
        updateTarget();
      }
      drag.frame = requestAnimationFrame(track);
    }
    track();
  };
  function updateTarget() {
    const {rows,from,y,rects} = drag;
    const dy = y - drag.start + (window.scrollY || 0) - drag.scroll;
    const center = rects[from].top + rects[from].height/2 + dy;
    let to = from;
    rows.forEach((row,i) => {
      const rect = rects[i];
      if (i < from && center < rect.top+rect.height/2) to = Math.min(to,i);
      if (i > from && center > rect.top+rect.height/2) to = i;
    });
    drag.to = to;
    const gap = rects.length > 1 ? rects[1].top-rects[0].top-rects[0].height : 0;
    const step = rects[from].height + gap;
    rows.forEach((row,i)=>{
      const shift = i === from ? dy : i > from && i <= to ? -step : i < from && i >= to ? step : 0;
      row.style.transform = `translateY(${shift}px)`;
    });
    rows[from].dataset.position = (to+1)+' / '+rows.length;
  }
  list.onpointermove = event => {
    if (drag && event.pointerId === drag.id) {
      drag.y = event.clientY;
      updateTarget();
    }
  };
  list.onpointerup = list.onpointercancel = list.onlostpointercapture = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const {rows,from,to,frame} = drag;
    drag = null;
    cancelAnimationFrame(frame);
    rows.forEach(row => {
      row.style.transform = '';
      delete row.dataset.position;
      row.classList.remove('dragging');
    });
    if (event.type !== 'pointerup' || from === to) return;
    const order = items();
    order.splice(to,0,order.splice(from,1)[0]);
    refresh();
    list.querySelector(`[data-drag="${to}"]`).focus({preventScroll:true});
  };
}
function moveDraftExercise(index, direction) {
  if (!moveItem(draft.exercises, index, direction)) return false;
  changed(); renderDay();
  return true;
}
function moveRoutineExercise(index, direction) {
  if (!routineDraft || !moveItem(routineDraft.exerciseItems, index, direction)) return false;
  renderEditor();
  return true;
}
function blankSet() { return {id:uid(),weight:'',reps:'',note:''}; }
function renderDay() {
  $('date').value = date;
  $('activeRoutine').textContent = draft.routineTitle || '';
  $('exerciseList').innerHTML = draft.exercises.length ? draft.exercises.map((item, i) => {
    const best = personalBest(item);
    return `<details class="exercise-card" data-exercise="${i}" ${expandedExercises.has(item.id) ? 'open' : ''}>
      <summary><span class="disclosure-arrow" aria-hidden="true">›</span><span class="exercise-title">${escapeHtml(item.exercise)}</span><span class="set-count">${item.sets.length}세트</span>${dragHandle(i, item.exercise)}</summary>
      <div class="exercise-content">
        ${best.weight === null && best.reps === null ? '' : `<p class="previous">${best.weight === null ? '중량 미기록' : `최고 중량 ${best.weight} kg`} · ${best.reps}회</p>`}
        ${item.sets.map((set, j) => `<div class="set-block" data-set="${j}">
          <div class="set-row"><span class="set-index">${j+1}세트</span>
            <label class="line-input"><input type="number" inputmode="decimal" min="0" step="any" data-field="weight" aria-label="${j+1}세트 중량" placeholder="${best.weight ?? '0'}" value="${escapeHtml(set.weight)}"><span>kg</span></label>
            <label class="line-input"><input type="number" inputmode="numeric" min="1" step="1" data-field="reps" aria-label="${j+1}세트 횟수" placeholder="${best.reps ?? '0'}" value="${escapeHtml(set.reps)}"><span>회</span></label>
          </div>
          <input class="set-memo" data-field="note" aria-label="${j+1}세트 메모" placeholder="세트 메모" value="${escapeHtml(set.note)}">
        </div>`).join('')}
        <div class="set-actions"><button class="secondary" data-action="add-set">+ 세트 추가</button><button class="secondary" data-action="remove-set" ${item.sets.length ? '' : 'disabled'}>− 세트 삭제</button></div>
        ${item.note ? `<label class="legacy-note">기존 운동 메모<textarea data-field="exerciseNote" aria-label="${escapeHtml(item.exercise)} 메모">${escapeHtml(item.note)}</textarea></label>` : ''}
        <div class="exercise-footer"><button class="danger remove-exercise" data-action="remove-exercise">운동 삭제</button><button data-action="save-exercise">이 운동 저장</button></div>
      </div>
    </details>`;
  }).join('') : '<p class="empty">운동 이름을 적고, 눌러서 기록하세요.</p>';
  document.querySelectorAll('details[data-exercise]').forEach(details => details.addEventListener('toggle', () => {
    const item = draft.exercises[Number(details.dataset.exercise)];
    if (!item) return;
    if (details.open) expandedExercises.add(item.id); else expandedExercises.delete(item.id);
  }));
  $('saveState').textContent = dirty ? '저장하지 않은 변경 사항' : (draft.exercises.length ? '종목 저장됨 · 최종 저장 전' : '기록을 시작해 보세요');
}
function normalizeName(value) { return value.trim().replace(/\s/g, '').toLocaleLowerCase(); }
function addNamedExercise(name) {
  name = name.trim();
  if (!name) return;
  const key = normalizeName(name);
  const existing = draft.exercises.find(item => normalizeName(item.exercise) === key);
  if (existing) { expandedExercises.add(existing.id); renderDay(); return; }
  // Resolve typed names to existing identities so previous records remain discoverable.
  const known = [...data.logs, ...data.routines.flatMap(r => r.exerciseItems || []),
    ...Object.entries(data.exercises).flatMap(([category, names]) => names.map(exercise => ({category, exercise})))];
  const match = known.find(item => normalizeName(item.exercise) === key);
  draft.exercises.push({id: uid(), category: match?.category || '직접 입력', exercise: match?.exercise || name, note: '', sets: [blankSet()]});
  changed(); renderDay();
}
function formatDuration(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
function updateTimer(now = Date.now()) {
  if (timerEndAt === null) return;
  const remaining = Math.max(0, Math.ceil((timerEndAt - now) / 1000));
  $('restCountdown').textContent = formatDuration(remaining);
  if (!remaining) {
    clearInterval(timerInterval); timerInterval = null; timerEndAt = null;
    $('startTimer').textContent = '시작'; $('restSeconds').disabled = false;
    $('timerStatus').textContent = '쉬는 시간이 끝났습니다.';
  }
}
function toggleTimer() {
  if (timerEndAt !== null) {
    clearInterval(timerInterval); timerInterval = null; timerEndAt = null;
    $('startTimer').textContent = '시작'; $('restSeconds').disabled = false;
    $('restCountdown').textContent = formatDuration(Number($('restSeconds').value));
    $('timerStatus').textContent = ''; return;
  }
  timerEndAt = Date.now() + Number($('restSeconds').value) * 1000;
  $('startTimer').textContent = '중지'; $('restSeconds').disabled = true;
  $('timerStatus').textContent = ''; updateTimer();
  timerInterval = setInterval(updateTimer, 250);
}
// Upgrade once in memory; the next successful save persists the upgraded document.
function migrateData(source) {
  if (source.version === 4) {
    if (!Array.isArray(source.workouts) || !source.pendingByDate || typeof source.pendingByDate !== 'object') {
      storageBlocked = true;
      return {...source, workouts: [], pendingByDate: {}};
    }
    return source;
  }
  const result = {...source, version: 4, workouts: [], pendingByDate: {}};
  const claimed = new Set();
  for (const [day, entry] of Object.entries(source.days)) {
    if (!entry.exercises?.length && !entry.note) continue;
    const id = `import-day-${day}`;
    result.workouts.push({id, date: day, completedAt: null, imported: true, note: entry.note || '', exercises: copy(entry.exercises || [])});
    source.logs.forEach((log, i) => { if (log.notebook && log.date === day) claimed.add(i); });
  }
  const groups = new Map();
  source.logs.forEach((log, i) => {
    if (claimed.has(i)) return;
    const key = JSON.stringify([log.date, log.routineId || '']);
    if (!groups.has(key)) groups.set(key, {id: `import-log-${i}`, date: log.date, completedAt: null, imported: true, note: '', exercises: []});
    const workout = groups.get(key);
    let exercise = workout.exercises.find(item => same(item, log));
    if (!exercise) { exercise = {id: uid(), category: log.category, exercise: log.exercise, note: '', sets: []}; workout.exercises.push(exercise); }
    exercise.sets.push({id: log.id || uid(), weight: log.weight == null ? '' : String(log.weight), reps: log.reps == null ? '' : String(log.reps), note: log.note || ''});
  });
  result.workouts.push(...groups.values());
  return result;
}
function validateExercises(exercises) {
  for (const item of exercises) for (const set of item.sets) {
    const w = String(set.weight).trim(), r = String(set.reps).trim();
    if (!w && !r) continue;
    if (!r || (w && (!Number.isFinite(Number(w)) || Number(w) < 0)) || !Number.isInteger(Number(r)) || Number(r) < 1) {
      message('입력을 확인해 주세요', `${item.exercise}: 횟수는 1 이상의 정수로 입력해 주세요. 중량은 비워두거나 0 이상으로 입력할 수 있어요.`); return false;
    }
  }
  return true;
}
function rememberExercises(next, items) {
  items.forEach(item => {
    if (isHidden(next,item.category,item.exercise)) return;
    const names = next.exercises[item.category] ||= [];
    if (!names.some(name => normalizeName(name) === normalizeName(item.exercise))) names.push(item.exercise);
  });
}
function saveExercise(index) {
  const item = draft.exercises[index];
  if (!item || !validateExercises([item])) return false;
  const next = copy(data);
  const pending = next.pendingByDate[date] ||= {note: draft.note || '', exercises: []};
  const existing = pending.exercises.findIndex(saved => saved.id === item.id);
  if (existing < 0) pending.exercises.push(copy(item)); else pending.exercises[existing] = copy(item);
  // Preserve the visible order without saving other exercises' unsaved edits.
  const positions = new Map(draft.exercises.map((exercise, i) => [exercise.id, i]));
  pending.exercises.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
  if (draft.routineTitle) pending.routineTitle = draft.routineTitle;
  rememberExercises(next, [item]);
  if (!persist(next)) return false;
  changed(); $('status').textContent = ''; renderDay();
  message('저장되었습니다', `${item.exercise}의 중량, 횟수, 메모를 저장했습니다. 최종 저장 전까지 목록에 남아 있어요.`);
  return true;
}
function saveDay() {
  if (!draft.exercises.length) { message('저장할 운동이 없습니다'); return false; }
  if (!validateExercises(draft.exercises)) return false;
  const next = copy(data);
  const workout = {id: uid(), date, routineTitle: draft.routineTitle || '자유 운동', completedAt: new Date().toISOString(), note: draft.note || '', exercises: copy(draft.exercises)};
  next.workouts.push(workout);
  workout.exercises.forEach(item => item.sets.forEach((set, index) => {
    if (String(set.reps).trim() === '') return;
    next.logs.push({id: uid(), sourceSetId: set.id, workoutId: workout.id, notebook: true, date, category: item.category, exercise: item.exercise, setOrder: index, weight: String(set.weight).trim() === '' ? null : Number(set.weight), reps: Number(set.reps), note: set.note, createdAt: workout.completedAt});
  }));
  rememberExercises(next, workout.exercises);
  delete next.pendingByDate[date];
  if (!persist(next)) return false;
  draft = {note: '', exercises: []}; dirty = false; expandedExercises.clear();
  $('status').textContent = ''; renderDay(); renderHistory();
  message('저장되었습니다', '전체 운동을 기록에 저장했습니다. 새 운동을 입력할 수 있어요.');
  return true;
}
function historyWorkouts() {
  return data.workouts.map((workout, index) => ({...workout, insertionOrder: index}))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.completedAt || '').localeCompare(a.completedAt || '') || b.insertionOrder - a.insertionOrder);
}
function setTable(item) {
  return `${item.note ? `<p class="history-note">${escapeHtml(item.note)}</p>` : ''}${item.sets.length ? `<table><thead><tr><th>세트</th><th>중량</th><th>횟수</th><th>메모</th></tr></thead><tbody>${item.sets.map((set, i) => `<tr><td>${i+1}</td><td>${String(set.weight).trim() === '' ? '—' : escapeHtml(set.weight) + ' kg'}</td><td>${String(set.reps).trim() === '' ? '—' : escapeHtml(set.reps) + '회'}</td><td>${escapeHtml(set.note)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">세트 기록 없음</p>'}`;
}
function deleteRecord(workoutId, exerciseId) {
  const workout = data.workouts.find(w => w.id === workoutId);
  if (!workout || !workoutId) return false;
  const item = workout.exercises.find(e => e.id === exerciseId);
  if (exerciseId !== undefined && !item) return false;
  const whole = exerciseId === undefined;
  const target = whole ? '이 회차 전체' : item.exercise + '의 모든 세트와 메모';
  const label = workout.date + ' · ' + (workout.routineTitle || '이전 운동');
  if (!confirm(`${label}\n${target}를 삭제할까요?\n동기화하면 다른 기기에서도 삭제됩니다. 되돌릴 수 없습니다.`)) return false;
  const next = copy(data);
  const saved = next.workouts.find(w => w.id === workoutId);
  if (!whole) saved.exercises = saved.exercises.filter(e => e.id !== exerciseId);
  const removeSession = whole || (!saved.exercises.length && !saved.note);
  if (removeSession) next.workouts = next.workouts.filter(w => w.id !== workoutId);
  const removedSets = new Set(whole ? [] : item.sets.map(set => set.id));
  next.logs = next.logs.filter(log => log.workoutId !== workoutId ||
    (!removeSession && !removedSets.has(log.sourceSetId)));
  if (!persist(next)) return false;
  renderHistory();
  renderExerciseHistory();
  renderDay();
  return true;
}
$('historyList').onclick = $('byExerciseList').onclick = event => {
  const button = event.target.closest('[data-delete-workout]');
  if (button) deleteRecord(button.dataset.deleteWorkout, button.dataset.deleteItem);
};
function renderHistory() {
  const workouts = historyWorkouts();
  $('historyCount').textContent = `${workouts.length}개의 운동 기록`;
  $('historyList').innerHTML = workouts.map(w => `<details class="history-card">
    <summary><strong>${escapeHtml(w.routineTitle || '이전 운동')}</strong><small>${escapeHtml(w.date)}</small></summary>
    <div class="history-content">${w.note ? `<p class="history-note">${escapeHtml(w.note)}</p>` : ''}
    ${w.exercises.map(item => `<section><h3>${escapeHtml(item.exercise)}</h3>${setTable(item)}</section>`).join('')}
    <button class="danger" type="button" data-delete-workout="${escapeHtml(w.id)}">이 회차 전체 삭제</button></div>
  </details>`).join('') || '<p class="empty">최종 저장한 운동이 여기에 쌓입니다.</p>';
}
function renderExerciseHistory() {
  const groups = new Map();
  for (const workout of historyWorkouts()) for (const item of workout.exercises) {
    if (!item.sets.some(set => Number(set.reps) > 0)) continue;
    const key = normalizeName(item.exercise);
    if (!groups.has(key)) groups.set(key, {name:item.exercise, entries:[]});
    groups.get(key).entries.push({workout,item});
  }
  $('byExerciseList').innerHTML = [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(group =>
    `<details class="history-card"><summary><strong>${escapeHtml(group.name)}</strong><small>${group.entries.length}회 기록</small></summary>
    <div class="history-content">${group.entries.map(({workout,item}) =>
      `<section><h3>${escapeHtml(workout.date)}${workout.routineTitle ? ' · '+escapeHtml(workout.routineTitle) : ''}</h3>${setTable(item)}
      <button class="danger" type="button" data-delete-workout="${escapeHtml(workout.id)}" data-delete-item="${escapeHtml(item.id)}">이 종목 기록 삭제</button></section>`).join('')}</div></details>`
  ).join('') || '<p class="empty">세트를 기록한 운동이 여기에 표시됩니다.</p>';
}
function exerciseSuggestions(query) {
  const key = normalizeName(query);
  if (!key) return [];
  const items = [...data.logs, ...data.workouts.flatMap(w => w.exercises), ...Object.values(data.pendingByDate).flatMap(d => d.exercises), ...data.routines.flatMap(r => r.exerciseItems || []), ...Object.entries(data.exercises).flatMap(([category, names]) => names.map(exercise => ({category, exercise})))];
  const unique = new Map();
  items.forEach(item => { if (!isHidden(data,item.category,item.exercise) && normalizeName(item.exercise).includes(key) && !unique.has(normalizeName(item.exercise))) unique.set(normalizeName(item.exercise), {category: item.category, exercise: item.exercise}); });
  return [...unique.values()].sort((a, b) => Number(normalizeName(b.exercise).startsWith(key)) - Number(normalizeName(a.exercise).startsWith(key)) || a.exercise.localeCompare(b.exercise, 'ko')).slice(0, 12);
}
let suggestions = [];
let activeSuggestion = -1;
function closeSuggestions() {
  $('exerciseSuggestions').hidden = true; $('exerciseName').setAttribute('aria-expanded', 'false'); $('exerciseName').removeAttribute('aria-activedescendant'); activeSuggestion = -1;
}
function renderSuggestions() {
  suggestions = exerciseSuggestions($('exerciseName').value); activeSuggestion = -1;
  $('exerciseSuggestions').innerHTML = suggestions.map((item, i) => `<button type="button" role="option" aria-selected="false" id="suggestion-${i}" data-suggestion="${i}"><span>${escapeHtml(item.exercise)}</span><small>${escapeHtml(item.category)}</small></button>`).join('');
  $('exerciseSuggestions').hidden = !suggestions.length;
  $('exerciseName').setAttribute('aria-expanded', String(Boolean(suggestions.length)));
  $('exerciseName').removeAttribute('aria-activedescendant');
}
function chooseSuggestion(index) {
  if (!suggestions[index]) return;
  addNamedExercise(suggestions[index].exercise); $('exerciseName').value = ''; closeSuggestions(); $('exerciseName').focus();
}
function showView(view) {
  $('homeScreen').hidden = view !== 'home'; $('routineScreen').hidden = view !== 'routine'; $('historyScreen').hidden = view !== 'history'; $('byExerciseScreen').hidden = view !== 'byExercise';
  if (view === 'history') renderHistory();
  if (view === 'byExercise') renderExerciseHistory();
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
}
function renderRoutines() {
  $('routineList').hidden = Boolean(routineDraft);
  $('routineForm').hidden = Boolean(routineDraft);
  $('routineList').innerHTML = data.routines.map((routine, i) => `<article class="routine-card">
    <span class="routine-info"><strong>${escapeHtml(routine.title)}</strong><small>${(routine.exerciseItems || []).length}개 종목</small></span>
    <span class="routine-actions"><button class="secondary" data-edit="${i}">편집</button><button data-choose="${i}">선택</button><button class="danger" data-delete="${i}">삭제</button></span>
  </article>`).join('') || '<p class="empty">아직 만든 루틴이 없습니다.<br>위에서 루틴 제목을 적고 추가해보세요.</p>';
}
function renderEditor() {
  $('routineEditor').hidden = !routineDraft;
  $('routineList').hidden = Boolean(routineDraft);
  $('routineForm').hidden = Boolean(routineDraft);
  if (!routineDraft) return;
  $('editingTitle').value = routineDraft.title;
  $('routineItems').innerHTML = routineDraft.exerciseItems.map((item, i) => `<div class="routine-item" data-routine-index="${i}"><span class="routine-item-name">${i+1}. ${escapeHtml(item.exercise)}</span>${dragHandle(i, item.exercise)}<button type="button" class="secondary" data-remove-routine="${i}" aria-label="${escapeHtml(item.exercise)} 루틴에서 삭제">×</button></div>`).join('') || '<p class="hint">아래에서 운동을 골라 루틴에 추가하세요.</p>';
  renderRoutineChoices();
}
function renderRoutineChoices(refreshCategories = true) {
  if (!routineDraft) return;
  if (refreshCategories) $('routineCategoryStrip').innerHTML = Object.keys(data.exercises).map(category => `<button type="button" class="category-button ${category === routineCategory ? 'active' : ''}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('');
  const query = normalizeName($('inlineExerciseName').value);
  $('routineExercisePicker').innerHTML = (data.exercises[routineCategory] || []).filter(name => normalizeName(name).includes(query)).map(name => {
    const selected = routineDraft.exerciseItems.some(item => same(item, {category: routineCategory, exercise: name}));
    return `<div class="catalog-row"><button type="button" class="exercise-button ${selected ? 'selected' : ''}" data-name="${escapeHtml(name)}"><span><strong>${escapeHtml(name)}</strong><small>${selected ? '루틴에 추가됨' : escapeHtml(routineCategory) + ' 운동'}</small></span><span>${selected ? '−' : '+'}</span></button>
      <button type="button" class="secondary" data-rename="${escapeHtml(name)}" aria-label="${escapeHtml(name)} 이름 수정">수정</button>
      <button type="button" class="danger" data-hide="${escapeHtml(name)}" aria-label="${escapeHtml(name)} 목록에서 삭제">삭제</button></div>`;
  }).join('') || '<p class="empty">검색 결과가 없습니다. 운동 추가를 누르면 새 운동으로 추가됩니다.</p>';
}
function toggleRoutineExercise(exercise) {
  const item = {category: routineCategory, exercise};
  const index = routineDraft.exerciseItems.findIndex(existing => same(existing, item));
  if (index >= 0) routineDraft.exerciseItems.splice(index, 1); else routineDraft.exerciseItems.push(item);
  renderEditor();
}
function loadRoutine(routine) {
  const before = draft.exercises.length;

  for (const item of routine.exerciseItems || []) {
    if (!draft.exercises.some(existing => normalizeName(existing.exercise) === normalizeName(item.exercise))) {
      draft.exercises.push({...item, id: uid(), note: '', sets: [blankSet()]});
    }
  }
  if (draft.exercises.length > before) {
    draft.routineTitle = before && draft.routineTitle && draft.routineTitle !== routine.title
      ? draft.routineTitle + ' + ' + routine.title : routine.title;
  }
  changed(); renderDay(); showView('home');
}
function report() {
  const groups=new Map();
  function group(item) { const key=JSON.stringify([item.category,item.exercise]); if(!groups.has(key)) groups.set(key,{...item,rows:[],notes:[]}); return groups.get(key); }
  data.workouts.forEach(workout => workout.exercises.forEach(item => item.sets.forEach((set, setOrder) => {
    if (String(set.reps).trim() === '') return;
    group(item).rows.push({...set, date: workout.date, setOrder, weight: String(set.weight).trim() === '' ? null : set.weight, savedAt: workout.completedAt || '이전 기록'});
  })));
  data.workouts.forEach(note=>note.exercises.forEach(item=>{
    const day=note.date;
    const g=group(item); if(item.note) g.notes.push(`${day}: ${item.note}`);
    item.sets.filter(set=>String(set.weight).trim()==='' && String(set.reps).trim()==='' && set.note).forEach(set=>g.notes.push(`${day} 세트 메모: ${set.note}`));
  }));
  let html='<h1>짐노트 · 전체 운동 기록</h1><p>단위: kg / 횟수 · 종목별, 날짜순 기록</p>', text='짐노트 · 전체 운동 기록\n단위: kg / 횟수\n';
  data.workouts.slice().sort((a,b)=>a.date.localeCompare(b.date)).forEach(note=>{const day=note.date;if(note.note){html+=`<h3>${escapeHtml(day)} · 하루 메모</h3><p>${escapeHtml(note.note)}</p>`;text+=`\n${day} 하루 메모: ${note.note}\n`;}});
  for(const g of [...groups.values()].sort((a,b)=>a.exercise.localeCompare(b.exercise,'ko'))) {
    html+=`<h2>${escapeHtml(g.exercise)} · ${escapeHtml(g.category)}</h2><table><thead><tr><th>날짜</th><th>세트</th><th>중량 (kg)</th><th>횟수</th><th>메모</th><th>저장 시각</th></tr></thead><tbody>`;
    text+=`\n## ${g.exercise} (${g.category})\n날짜 | 세트 | 중량(kg) | 횟수 | 메모 | 저장 시각(UTC)\n`;
    g.rows.sort((a,b)=>a.date.localeCompare(b.date)||(a.setOrder??0)-(b.setOrder??0)).forEach(row=>{
      const values=[row.date,(row.setOrder??0)+1,row.weight??'—',row.reps,row.note||'',row.savedAt];
      html+='<tr>'+values.map(v=>`<td>${escapeHtml(v)}</td>`).join('')+'</tr>'; text+=values.join(' | ')+'\n';
    });
    html+='</tbody></table>'+g.notes.map(note=>`<p>${escapeHtml(note)}</p>`).join(''); text+=g.notes.join('\n')+'\n';
  }
  if(!groups.size && !data.workouts.some(day=>day.note)) {html+='<p>저장된 운동 기록이 없습니다.</p>';text+='저장된 운동 기록이 없습니다.';}
  return {html,text};
}
// Includes routines and intermediate saves that the text workout report omits.
function backupDocument() {
  return {format:'gymnote-backup', version:1, exportedAt:new Date().toISOString(),
    data:copy(data)};
}
$('backupButton').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(backupDocument(),null,2)],{type:'application/json;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=`짐노트-기록-루틴-백업-${today()}.json`;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
};
enableSorting($('exerciseList'), '[data-exercise]', () => draft.exercises, () => { changed(); renderDay(); });
enableSorting($('routineItems'), '[data-routine-index]', () => routineDraft.exerciseItems, renderEditor);
$('confirmMessage').onclick=()=>$('message').close();
$('saveButton').onclick=saveDay;
$('exerciseNameForm').onsubmit = event => { event.preventDefault(); addNamedExercise($('exerciseName').value); $('exerciseName').value = ''; closeSuggestions(); };
$('startTimer').onclick = toggleTimer;
$('restSeconds').onchange = () => { if (timerEndAt === null) $('restCountdown').textContent = formatDuration(Number($('restSeconds').value)); };
document.addEventListener('visibilitychange', () => updateTimer());
$('date').onchange=event=>{
  if(!event.target.value || (dirty && !confirm('저장하지 않은 변경 사항을 버리고 날짜를 이동할까요?'))) {event.target.value=date;return;}
  date=event.target.value;draft=copy(data.pendingByDate[date] || {note:'',exercises:[]});dirty=false;renderDay();
};
$('exerciseList').oninput=event=>{
  const card=event.target.closest('[data-exercise]');if(!card)return;
  const item=draft.exercises[Number(card.dataset.exercise)],field=event.target.dataset.field;
  if(field==='exerciseNote')item.note=event.target.value;
  else if(field)item.sets[Number(event.target.closest('[data-set]').dataset.set)][field]=event.target.value;
  changed();
};
$('exerciseList').onclick=event=>{
  if(event.target.closest('[data-drag]')) { event.preventDefault(); return; }
  const button=event.target.closest('[data-action]');if(!button)return;
  const i=Number(button.closest('[data-exercise]').dataset.exercise),item=draft.exercises[i];
  if(button.dataset.action==='save-exercise') { saveExercise(i); return; }
  if(button.dataset.action==='remove-exercise') {if(!confirm(`${item.exercise}을 이 노트에서 삭제할까요?`))return;draft.exercises.splice(i,1);if(!draft.exercises.length) delete draft.routineTitle;}
  if(button.dataset.action==='add-set')item.sets.push(blankSet());
  if(button.dataset.action==='remove-set')item.sets.pop();
  changed();renderDay();
};
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => showView(button.dataset.view));
$('closeRoutineEditor').onclick = () => { if (routineDraft && !confirm('저장하지 않은 루틴 편집을 닫을까요?')) return; routineDraft = null; renderEditor(); renderRoutines(); window.scheduleGymSync?.(); };
$('inlineExerciseName').oninput = () => {
  renderRoutineChoices(false);
  $('routineExercisePicker').scrollTop = 0;
};
$('routineCategoryStrip').onclick = event => { const button = event.target.closest('[data-category]'); if (button) { routineCategory = button.dataset.category; renderRoutineChoices(); } };
function editCatalog(category, name, replacement) {
  const next = copy(data), names = next.exercises[category];
  const index = names.indexOf(name);
  if (index < 0 || replacement === name) return;
  if (replacement && names.some((n,i)=>i !== index && normalizeName(n) === normalizeName(replacement)))
    return message('이미 있는 운동입니다');
  const hidden = new Set(next.hiddenExercises || []);
  hidden.add(catalogKey(category,name));
  if (replacement) {
    names[index] = replacement;
    hidden.delete(catalogKey(category,replacement));
  } else names.splice(index,1);
  next.hiddenExercises = [...hidden];
  function rename(routine) {
    if (replacement) for (const item of routine?.exerciseItems || [])
      if (item.category === category && item.exercise === name) item.exercise = replacement;
  }
  next.routines.forEach(rename);
  if (!persist(next)) return;
  rename(routineDraft);
  renderEditor();
}
$('routineExercisePicker').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  const {name,rename,hide} = button.dataset;
  if (name) toggleRoutineExercise(name);
  if (rename) {
    const value = prompt('운동 목록과 루틴에서 사용할 새 이름을 입력하세요. 과거 기록은 유지됩니다.',rename)?.trim();
    if (value) editCatalog(routineCategory,rename,value);
  }
  if (hide && confirm(hide+'을 운동 목록에서 삭제할까요? 기존 루틴과 운동 기록은 유지됩니다.'))
    editCatalog(routineCategory,hide,null);
};
$('inlineExerciseForm').onsubmit = event => {
  event.preventDefault(); const name = $('inlineExerciseName').value.trim(); if (!name) return;
  const names = data.exercises[routineCategory];
  const existing = names.find(value => normalizeName(value) === normalizeName(name));
  if (!existing) { names.push(name); data.hiddenExercises = (data.hiddenExercises || []).filter(k=>k!==catalogKey(routineCategory,name)); }
  const item = {category: routineCategory, exercise: existing || name};
  if (!routineDraft.exerciseItems.some(value => same(value, item))) routineDraft.exerciseItems.push(item);
  $('inlineExerciseName').value = ''; renderEditor();
};
$('routineForm').onsubmit=event=>{event.preventDefault();if(routineDraft && !confirm('편집 중인 루틴을 닫고 새 루틴을 만들까요?'))return;const title=$('routineTitle').value.trim();if(!title)return;routineDraft={id:uid(),title,exerciseItems:[]};$('inlineExerciseName').value='';$('routineTitle').value='';renderEditor();};
$('routineList').onclick=event=>{
  const edit=event.target.closest('[data-edit]'),del=event.target.closest('[data-delete]'),choose=event.target.closest('[data-choose]');
  if(choose) { loadRoutine(data.routines[Number(choose.dataset.choose)]); return; }
  if(edit){if(routineDraft && !confirm('편집 중인 루틴을 닫고 다른 루틴을 열까요?'))return;routineDraft=copy(data.routines[Number(edit.dataset.edit)]);routineDraft.exerciseItems??=[];$('inlineExerciseName').value='';renderEditor();}
  if(del && confirm('이 루틴을 삭제할까요? 이전 운동 기록은 유지됩니다.')){const next=copy(data),removed=next.routines.splice(Number(del.dataset.delete),1)[0];if(persist(next)){if(routineDraft?.id===removed.id)routineDraft=null;renderRoutines();renderEditor();}}
};
$('editingTitle').oninput=event=>routineDraft.title=event.target.value;
$('routineItems').onclick=event=>{
  const button=event.target.closest('[data-remove-routine]');
  if(button){routineDraft.exerciseItems.splice(Number(button.dataset.removeRoutine),1);renderEditor();}
};
$('saveRoutine').onclick=()=>{if(!routineDraft?.title.trim()){message('루틴 이름을 입력해 주세요');return;}const next=copy(data),i=next.routines.findIndex(r=>r.id===routineDraft.id);if(i<0)next.routines.push(copy(routineDraft));else next.routines[i]=copy(routineDraft);if(persist(next)){routineDraft=null;renderRoutines();renderEditor();message('저장되었습니다');}};
$('exportButton').onclick=()=>$('exportDialog').showModal();
$('closeExport').onclick=()=>$('exportDialog').close();
$('printButton').onclick=()=>{$('printReport').innerHTML=report().html;$('exportDialog').close();window.print();};
$('textButton').onclick=()=>{const url=URL.createObjectURL(new Blob(['\ufeff'+report().text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`짐노트-전체기록-${today()}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
window.addEventListener('beforeunload',event=>{if(dirty || routineDraft){event.preventDefault();event.returnValue='';}});
renderDay();renderRoutines();renderHistory();
if(storageBlocked){$('status').textContent='기존 데이터를 불러오지 못했습니다. 데이터 보호를 위해 저장을 중단했습니다.';}

$('exerciseName').oninput = renderSuggestions;
$('exerciseName').onfocus = renderSuggestions;
$('exerciseSuggestions').onclick = event => { const button = event.target.closest('[data-suggestion]'); if (button) chooseSuggestion(Number(button.dataset.suggestion)); };
$('exerciseName').onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') { closeSuggestions(); return; }
  if ($('exerciseSuggestions').hidden) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault(); activeSuggestion = (activeSuggestion + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length;
    document.querySelectorAll('[data-suggestion]').forEach((button, i) => button.setAttribute('aria-selected', String(i === activeSuggestion)));
    $('exerciseName').setAttribute('aria-activedescendant', `suggestion-${activeSuggestion}`);
    $(`suggestion-${activeSuggestion}`).scrollIntoView({block: 'nearest'});
  } else if (event.key === 'Enter' && activeSuggestion >= 0) { event.preventDefault(); chooseSuggestion(activeSuggestion); }
};
document.addEventListener('click', event => { if (!event.target.closest('.exercise-entry')) closeSuggestions(); });
document.addEventListener('focusin', event => { if (!event.target.closest('.exercise-entry')) closeSuggestions(); });
