const STORAGE_KEY = 'gymnote-notebook-v3';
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
  const old = diskSnapshot ? null : JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  data = diskSnapshot ? JSON.parse(diskSnapshot) : {version:3, routines:old?.routines || [], exercises:old?.exercises || {}, logs:old?.logs || [], days:{}, legacyActiveSets:old?.activeSets || {}};
  if (!data || !Array.isArray(data.routines) || !Array.isArray(data.logs) || !data.days || typeof data.days !== 'object') throw Error('invalid');
} catch {
  storageBlocked = true;
  data = {version:3,routines:[],exercises:{},logs:[],days:{}};
}
data.exercises = Object.fromEntries([...new Set([...Object.keys(defaultExercises),...Object.keys(data.exercises || {})])].map(category => [category,[...new Set([...(defaultExercises[category] || []),...(data.exercises?.[category] || [])])]]));
let date = today();
let draft = copy(data.days[date] || {note:'',exercises:[]});
let dirty = false;
let routineDraft = null;
let routineCategory = Object.keys(data.exercises)[0];
const expandedExercises = new Set();
let timerEndAt = null;
let timerInterval = null;
function message(title, text='') { $('messageTitle').textContent=title; $('messageText').textContent=text; $('message').showModal(); }
function persist(next) {
  try {
    if (storageBlocked) throw Error('기존 저장 데이터를 읽을 수 없어 덮어쓰기를 중단했습니다.');
    if (localStorage.getItem(STORAGE_KEY) !== diskSnapshot) throw Error('다른 창에서 기록이 변경되었습니다. 현재 내용을 따로 보관한 뒤 새로고침해 주세요.');
    const serialized = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY,serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw Error('저장 내용을 확인하지 못했습니다.');
    diskSnapshot=serialized; data=next; return true;
  } catch(error) {
    $('status').textContent='저장 실패: 입력 내용은 화면에 남아 있습니다.';
    message('저장하지 못했습니다', `${error.message} 저장 공간과 브라우저 설정을 확인하고 다시 시도해 주세요.`); return false;
  }
}
function changed() { dirty=true; $('saveState').textContent='저장하지 않은 변경 사항'; }
function same(a,b) { return a.category===b.category && a.exercise===b.exercise; }
function previousWeight(item) {
  const records=data.logs.filter(log=>same(log,item) && log.date<date && log.weight!=='' && log.weight!=null && Number.isFinite(Number(log.weight)));
  const last=records.map(log=>log.date).sort().at(-1);
  return last ? Math.max(...records.filter(log=>log.date===last).map(log=>Number(log.weight))) : null;
}
function blankSet() { return {id:uid(),weight:'',reps:'',note:''}; }
function renderDay() {
  $('date').value = date;
  $('exerciseList').innerHTML = draft.exercises.length ? draft.exercises.map((item, i) => {
    const previous = previousWeight(item);
    return `<details class="exercise-card" data-exercise="${i}" ${expandedExercises.has(item.id) ? 'open' : ''}>
      <summary><span class="disclosure-arrow" aria-hidden="true">›</span><span class="exercise-title">${escapeHtml(item.exercise)}</span><span class="set-count">${item.sets.length}세트</span></summary>
      <div class="exercise-content">
        ${previous === null ? '' : `<p class="previous">직전 운동 최고 중량 ${previous} kg</p>`}
        ${item.sets.map((set, j) => `<div class="set-block" data-set="${j}">
          <div class="set-row"><span class="set-index">${j+1}세트</span>
            <label class="line-input"><input type="number" inputmode="decimal" min="0" step="any" data-field="weight" aria-label="${j+1}세트 중량" placeholder="${previous ?? '0'}" value="${escapeHtml(set.weight)}"><span>kg</span></label>
            <label class="line-input"><input type="number" inputmode="numeric" min="1" step="1" data-field="reps" aria-label="${j+1}세트 횟수" placeholder="0" value="${escapeHtml(set.reps)}"><span>회</span></label>
          </div>
          <input class="set-memo" data-field="note" aria-label="${j+1}세트 메모" placeholder="세트 메모" value="${escapeHtml(set.note)}">
        </div>`).join('')}
        <div class="set-actions"><button class="secondary" data-action="add-set">+ 세트 추가</button><button class="secondary" data-action="remove-set" ${item.sets.length ? '' : 'disabled'}>− 세트 삭제</button></div>
        ${item.note ? `<label class="legacy-note">기존 운동 메모<textarea data-field="exerciseNote" aria-label="${escapeHtml(item.exercise)} 메모">${escapeHtml(item.note)}</textarea></label>` : ''}
        <button class="danger remove-exercise" data-action="remove-exercise">운동 삭제</button>
      </div>
    </details>`;
  }).join('') : '<p class="empty">운동 이름을 적고, 눌러서 기록하세요.</p>';
  document.querySelectorAll('details[data-exercise]').forEach(details => details.addEventListener('toggle', () => {
    const item = draft.exercises[Number(details.dataset.exercise)];
    if (!item) return;
    if (details.open) expandedExercises.add(item.id); else expandedExercises.delete(item.id);
  }));
  $('saveState').textContent = dirty ? '저장하지 않은 변경 사항' : (data.days[date] ? '저장된 기록' : '기록을 시작해 보세요');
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
function saveDay() {
  for (const item of draft.exercises) for (const set of item.sets) {
    const w=String(set.weight).trim(), r=String(set.reps).trim();
    if (!w && !r) continue;
    if (!r || (w && (!Number.isFinite(Number(w)) || Number(w)<0)) || !Number.isInteger(Number(r)) || Number(r)<1) {
      message('입력을 확인해 주세요',`${item.exercise}: 횟수는 1 이상의 정수로 입력해 주세요. 중량은 비워두거나 0 이상으로 입력할 수 있어요.`); return false;
    }
  }
  const next=copy(data); next.days[date]=copy(draft);
  next.logs=next.logs.filter(log=>!(log.notebook && log.date===date));
  draft.exercises.forEach(item=>item.sets.forEach((set,index)=> {
    if (String(set.reps).trim()==='') return;
    next.logs.push({id:set.id,notebook:true,date,category:item.category,exercise:item.exercise,setOrder:index,weight:String(set.weight).trim()===''?null:Number(set.weight),reps:Number(set.reps),note:set.note,createdAt:new Date().toISOString()});
  }));
  if (!persist(next)) return false;
  dirty=false; $('status').textContent=''; renderDay(); message('저장되었습니다'); return true;
}
function showView(view) {
  $('homeScreen').hidden = view !== 'home'; $('routineScreen').hidden = view !== 'routine';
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
  $('routineItems').innerHTML = routineDraft.exerciseItems.map((item, i) => `<button class="selected-chip" data-remove-routine="${i}">${escapeHtml(item.exercise)} <span aria-hidden="true">×</span></button>`).join('') || '<p class="hint">아래에서 운동을 골라 루틴에 추가하세요.</p>';
  renderRoutineChoices();
}
function renderRoutineChoices() {
  if (!routineDraft) return;
  $('routineCategoryStrip').innerHTML = Object.keys(data.exercises).map(category => `<button type="button" class="category-button ${category === routineCategory ? 'active' : ''}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('');
  const query = normalizeName($('inlineExerciseName').value);
  $('routineExercisePicker').innerHTML = (data.exercises[routineCategory] || []).filter(name => normalizeName(name).includes(query)).map(name => {
    const selected = routineDraft.exerciseItems.some(item => same(item, {category: routineCategory, exercise: name}));
    return `<button type="button" class="exercise-button ${selected ? 'selected' : ''}" data-name="${escapeHtml(name)}"><span><strong>${escapeHtml(name)}</strong><small>${selected ? '루틴에 추가됨' : escapeHtml(routineCategory) + ' 운동'}</small></span><span>${selected ? '−' : '+'}</span></button>`;
  }).join('') || '<p class="empty">검색 결과가 없습니다. 운동 추가를 누르면 새 운동으로 추가됩니다.</p>';
}
function toggleRoutineExercise(exercise) {
  const item = {category: routineCategory, exercise};
  const index = routineDraft.exerciseItems.findIndex(existing => same(existing, item));
  if (index >= 0) routineDraft.exerciseItems.splice(index, 1); else routineDraft.exerciseItems.push(item);
  renderEditor();
}
function loadRoutine(routine) {
  for (const item of routine.exerciseItems || []) {
    if (!draft.exercises.some(existing => normalizeName(existing.exercise) === normalizeName(item.exercise))) {
      draft.exercises.push({...item, id: uid(), note: '', sets: [blankSet()]});
    }
  }
  changed(); renderDay(); showView('home');
}
function report() {
  const groups=new Map();
  function group(item) { const key=JSON.stringify([item.category,item.exercise]); if(!groups.has(key)) groups.set(key,{...item,rows:[],notes:[]}); return groups.get(key); }
  data.logs.forEach(log=>group(log).rows.push(log));
  Object.entries(data.days).forEach(([day,note])=>note.exercises.forEach(item=>{
    const g=group(item); if(item.note) g.notes.push(`${day}: ${item.note}`);
    item.sets.filter(set=>String(set.weight).trim()==='' && String(set.reps).trim()==='' && set.note).forEach(set=>g.notes.push(`${day} 세트 메모: ${set.note}`));
  }));
  let html='<h1>짐노트 · 전체 운동 기록</h1><p>단위: kg / 횟수 · 종목별, 날짜순 기록</p>', text='짐노트 · 전체 운동 기록\n단위: kg / 횟수\n';
  Object.entries(data.days).sort(([a],[b])=>a.localeCompare(b)).forEach(([day,note])=>{if(note.note){html+=`<h3>${escapeHtml(day)} · 하루 메모</h3><p>${escapeHtml(note.note)}</p>`;text+=`\n${day} 하루 메모: ${note.note}\n`;}});
  for(const g of [...groups.values()].sort((a,b)=>a.exercise.localeCompare(b.exercise,'ko'))) {
    html+=`<h2>${escapeHtml(g.exercise)} · ${escapeHtml(g.category)}</h2><table><thead><tr><th>날짜</th><th>세트</th><th>중량 (kg)</th><th>횟수</th><th>메모</th></tr></thead><tbody>`;
    text+=`\n## ${g.exercise} (${g.category})\n날짜 | 세트 | 중량(kg) | 횟수 | 메모\n`;
    g.rows.sort((a,b)=>a.date.localeCompare(b.date)||(a.setOrder??0)-(b.setOrder??0)).forEach(row=>{
      const values=[row.date,(row.setOrder??0)+1,row.weight??'—',row.reps,row.note||''];
      html+='<tr>'+values.map(v=>`<td>${escapeHtml(v)}</td>`).join('')+'</tr>'; text+=values.join(' | ')+'\n';
    });
    html+='</tbody></table>'+g.notes.map(note=>`<p>${escapeHtml(note)}</p>`).join(''); text+=g.notes.join('\n')+'\n';
  }
  if(!groups.size && !Object.values(data.days).some(day=>day.note)) {html+='<p>저장된 운동 기록이 없습니다.</p>';text+='저장된 운동 기록이 없습니다.';}
  return {html,text};
}
$('confirmMessage').onclick=()=>$('message').close();
$('saveButton').onclick=saveDay;
$('exerciseNameForm').onsubmit = event => { event.preventDefault(); addNamedExercise($('exerciseName').value); $('exerciseName').value = ''; };
$('startTimer').onclick = toggleTimer;
$('restSeconds').onchange = () => { if (timerEndAt === null) $('restCountdown').textContent = formatDuration(Number($('restSeconds').value)); };
document.addEventListener('visibilitychange', () => updateTimer());
$('date').onchange=event=>{
  if(!event.target.value || (dirty && !confirm('저장하지 않은 변경 사항을 버리고 날짜를 이동할까요?'))) {event.target.value=date;return;}
  date=event.target.value;draft=copy(data.days[date] || {note:'',exercises:[]});dirty=false;renderDay();
};
$('exerciseList').oninput=event=>{
  const card=event.target.closest('[data-exercise]');if(!card)return;
  const item=draft.exercises[Number(card.dataset.exercise)],field=event.target.dataset.field;
  if(field==='exerciseNote')item.note=event.target.value;
  else if(field)item.sets[Number(event.target.closest('[data-set]').dataset.set)][field]=event.target.value;
  changed();
};
$('exerciseList').onclick=event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const i=Number(button.closest('[data-exercise]').dataset.exercise),item=draft.exercises[i];
  if(button.dataset.action==='remove-exercise') {if(!confirm(`${item.exercise}을 이 노트에서 삭제할까요?`))return;draft.exercises.splice(i,1);}
  if(button.dataset.action==='add-set')item.sets.push(blankSet());
  if(button.dataset.action==='remove-set')item.sets.pop();
  changed();renderDay();
};
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => showView(button.dataset.view));
$('closeRoutineEditor').onclick = () => { if (routineDraft && !confirm('저장하지 않은 루틴 편집을 닫을까요?')) return; routineDraft = null; renderEditor(); renderRoutines(); };
$('inlineExerciseName').oninput = renderRoutineChoices;
$('routineCategoryStrip').onclick = event => { const button = event.target.closest('[data-category]'); if (button) { routineCategory = button.dataset.category; renderRoutineChoices(); } };
$('routineExercisePicker').onclick = event => { const button = event.target.closest('[data-name]'); if (button) toggleRoutineExercise(button.dataset.name); };
$('inlineExerciseForm').onsubmit = event => {
  event.preventDefault(); const name = $('inlineExerciseName').value.trim(); if (!name) return;
  const names = data.exercises[routineCategory];
  const existing = names.find(value => normalizeName(value) === normalizeName(name));
  if (!existing) names.push(name);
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
$('routineItems').onclick=event=>{const button=event.target.closest('[data-remove-routine]');if(button){routineDraft.exerciseItems.splice(Number(button.dataset.removeRoutine),1);renderEditor();}};
$('saveRoutine').onclick=()=>{if(!routineDraft?.title.trim()){message('루틴 이름을 입력해 주세요');return;}const next=copy(data),i=next.routines.findIndex(r=>r.id===routineDraft.id);if(i<0)next.routines.push(copy(routineDraft));else next.routines[i]=copy(routineDraft);if(persist(next)){routineDraft=null;renderRoutines();renderEditor();message('저장되었습니다');}};
$('exportButton').onclick=()=>{if(dirty){message('먼저 기록을 저장해 주세요','입력 중인 내용을 저장한 뒤 전체 기록을 내보낼 수 있습니다.');return;}$('exportDialog').showModal();};
$('closeExport').onclick=()=>$('exportDialog').close();
$('printButton').onclick=()=>{$('printReport').innerHTML=report().html;$('exportDialog').close();window.print();};
$('textButton').onclick=()=>{const url=URL.createObjectURL(new Blob(['\ufeff'+report().text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`짐노트-전체기록-${today()}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
window.addEventListener('beforeunload',event=>{if(dirty || routineDraft){event.preventDefault();event.returnValue='';}});
renderDay();renderRoutines();
if(storageBlocked){$('status').textContent='기존 데이터를 불러오지 못했습니다. 데이터 보호를 위해 저장을 중단했습니다.';}
