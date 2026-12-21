const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('catalog.js','utf8') + '\n' + fs.readFileSync('app.js','utf8');
function app(seed={}, baseline=[]) {
  const storage = new Map(Object.entries(seed)), elements = new Map();
  const element = id => {if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,setAttribute(){},removeAttribute(){},focus(){},classList:{toggle(){}},showModal(){this.open=true;},close(){this.open=false;}});return elements.get(id);};
  let fail = false;
  const context = vm.createContext({console,crypto:require('node:crypto').webcrypto,Date,JSON,Number,String,Map,Set,Blob,URL,setTimeout,setInterval:()=>1,clearInterval:()=>{},confirm:()=>true,document:{getElementById:element,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(fail)throw Error('QuotaExceededError');storage.set(key,value);}}});
  context.RECORD_BASELINE = baseline;
  vm.runInContext(source,context);
  return {run:code=>vm.runInContext(code,context),storage,element,fail:()=>fail=true};
}
const setup = `draft={note:'하루 메모',exercises:[{id:'e1',category:'가슴',exercise:'벤치 프레스',note:'운동 메모',sets:[{id:'s1',weight:'40',reps:'8',note:'세트 메모'}]}]};`;
const reload = a => app(Object.fromEntries(a.storage));
test('exercise save persists weight, reps and notes, remains in draft and is not finalized',()=>{
  const a=app();a.run(setup);assert.equal(a.run('saveExercise(0)'),true);
  const b=reload(a);assert.equal(b.run('draft.exercises[0].sets[0].weight'),'40');assert.equal(b.run('draft.exercises[0].sets[0].reps'),'8');assert.equal(b.run('draft.exercises[0].sets[0].note'),'세트 메모');assert.equal(b.run('data.workouts.length'),0);assert.equal(b.run('data.logs.length'),0);assert.doesNotMatch(b.run('report().text'),/벤치 프레스/);
});
test('exercise save does not persist other unsaved or invalid exercise changes',()=>{
  const a=app();a.run(setup+"addNamedExercise('레그 컬');draft.exercises[1].sets[0].weight='bad';saveExercise(0);");
  const b=reload(a);assert.equal(b.run('draft.exercises.length'),1);assert.equal(a.run('draft.exercises.length'),2);assert.equal(a.run('dirty'),true);
});
test('repeated exercise saves replace checkpoint, not duplicate',()=>{
  const a=app();a.run(setup+"saveExercise(0);draft.exercises[0].sets[0].reps='12';saveExercise(0);");
  const b=reload(a);assert.equal(b.run('draft.exercises.length'),1);assert.equal(b.run('draft.exercises[0].sets[0].reps'),'12');
});
test('final save uses newest input, clears draft, survives reload and rejects duplicate empty save',()=>{
  const a=app();a.run(setup+"saveExercise(0);draft.exercises[0].sets[0].reps='12';");assert.equal(a.run('saveDay()'),true);assert.equal(a.run('saveDay()'),false);
  const b=reload(a);assert.equal(b.run('draft.exercises.length'),0);assert.equal(b.run('data.workouts.length'),1);assert.equal(b.run('data.workouts[0].exercises[0].sets[0].reps'),'12');assert.equal(b.run('data.logs.length'),1);assert.match(b.element('historyList').innerHTML,/12회/);
});
test('two same-day finals accumulate, newest first, never overwrite',()=>{
  const a=app();a.run(setup+'saveDay();'+setup+"draft.exercises[0].sets[0].weight='60';saveDay();");
  assert.equal(a.run('data.workouts.length'),2);assert.equal(a.run('data.logs.length'),2);assert.equal(a.run('historyWorkouts()[0].exercises[0].sets[0].weight'),'60');assert.equal(a.run("previousWeight({category:'가슴',exercise:'벤치 프레스'})"),60);
});
test('final save includes uncheckpointed exercises too',()=>{
  const a=app();a.run(setup+"saveExercise(0);addNamedExercise('레그 컬');draft.exercises[1].sets[0].reps='15';saveDay();");assert.equal(a.run('data.workouts[0].exercises.length'),2);
});
test('zero sets and note-only exercises are preserved in history and export',()=>{
  const a=app();a.run(setup+'draft.exercises[0].sets=[];saveDay();');assert.equal(a.run('data.logs.length'),0);assert.match(a.run('report().text'),/운동 메모/);assert.match(a.run('report().text'),/하루 메모/);assert.match(a.element('historyList').innerHTML,/운동 메모/);
});
test('invalid partial, negative, fractional and infinite values block saves',()=>{
  for(const values of [[40,''],[-1,5],[20,1.5],[20,0],['Infinity',5]]) {
    const a=app();a.run(setup+`draft.exercises[0].sets[0].weight=${JSON.stringify(values[0])};draft.exercises[0].sets[0].reps=${JSON.stringify(values[1])};`);assert.equal(a.run('saveDay()'),false);assert.equal(a.run('saveExercise(0)'),false);
  }
});
test('reps-only and zero kg are distinct and survive finalization',()=>{
  const a=app();a.run(setup+"draft.exercises[0].sets[0].weight='';saveDay();");assert.equal(a.run('data.logs[0].weight'),null);assert.match(a.run('report().text'),/— \| 8/);
  a.run(setup+"draft.exercises[0].sets[0].weight='0';saveDay();");assert.equal(a.run('data.logs[1].weight'),0);
});
test('failed final save leaves checkpoint, list, and history intact',()=>{
  const a=app();a.run(setup+'saveExercise(0);');a.fail();assert.equal(a.run('saveDay()'),false);assert.equal(a.run('draft.exercises.length'),1);assert.equal(a.run('data.workouts.length'),0);assert.equal(reload(a).run('draft.exercises.length'),1);assert.equal(a.element('messageTitle').textContent,'저장하지 못했습니다');
});
test('failed per-exercise save does not claim success',()=>{
  const a=app();a.run(setup+'changed();');a.fail();assert.equal(a.run('saveExercise(0)'),false);assert.equal(a.run('dirty'),true);assert.equal(a.run('draft.exercises.length'),1);
});
test('v3 day records migrate once and old notebook logs do not duplicate history',()=>{
  const a=app();a.run(setup);const day=a.run('date'), entry=JSON.parse(a.run('JSON.stringify(draft)'));
  const old={version:3,days:{[day]:entry},logs:[{notebook:true,date:day,category:'가슴',exercise:'벤치 프레스',weight:40,reps:8}],routines:[],exercises:{}};
  const b=app({'gymnote-notebook-v3':JSON.stringify(old)});assert.equal(b.run('data.workouts.length'),1);assert.equal(b.run('draft.exercises.length'),0);b.run('persist(data)');assert.equal(reload(b).run('data.workouts.length'),1);assert.match(b.run('report().text'),/세트 메모/);
});
test('legacy data, routines and original key survive migration',()=>{
  const old={routines:[{id:'r',title:'보존 루틴',exerciseItems:[]}],logs:[{category:'가슴',exercise:'벤치 프레스',weight:100,reps:1,date:'2026-08-01'},{category:'가슴',exercise:'벤치 프레스',weight:60,reps:5,date:'2026-08-02'}]};
  const a=app({'plain-lift-log-v2':JSON.stringify(old)});assert.equal(a.run("date='2026-08-03';previousWeight({category:'가슴',exercise:'벤치 프레스'})"),100);a.run(setup+'saveDay()');assert.equal(a.run('data.routines[0].title'),'보존 루틴');assert.equal(a.run('data.workouts.length'),3);assert.equal(a.storage.get('plain-lift-log-v2'),JSON.stringify(old));
});
test('concurrent tab changes cannot be silently overwritten',()=>{
  const a=app();a.run(setup);a.storage.set('gymnote-notebook-v3','other tab');assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.get('gymnote-notebook-v3'),'other tab');
});
test('corrupt saved data is never overwritten',()=>{
  const a=app({'gymnote-notebook-v3':'{broken'});a.run(setup);assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.get('gymnote-notebook-v3'),'{broken');
});
test('history, export and autocomplete escape HTML',()=>{
  const a=app();a.run(setup+"draft.exercises[0].exercise='<script>bad</script>';draft.exercises[0].sets[0].note='<img>';saveDay();");assert.match(a.run('report().html'),/&lt;script&gt;/);assert.doesNotMatch(a.element('historyList').innerHTML,/<script>/);a.element('exerciseName').value='<script>';a.run('renderSuggestions()');assert.match(a.element('exerciseSuggestions').innerHTML,/&lt;script&gt;/);
});
test('partial autocomplete matches catalog and previously saved custom names',()=>{
  const a=app();assert.ok(a.run("exerciseSuggestions('와이드').length")>=2);assert.equal(a.run("exerciseSuggestions('').length"),0);a.run("addNamedExercise('커스텀 와이드 로우');saveExercise(0);");assert.equal(reload(a).run("exerciseSuggestions('커스텀')[0].exercise"),'커스텀 와이드 로우');
});
test('typed exercise names resolve history and avoid duplicates',()=>{
  const a=app();a.run("addNamedExercise('벤치프레스');addNamedExercise('벤치 프레스');");assert.equal(a.run('draft.exercises.length'),1);assert.equal(a.run('draft.exercises[0].category'),'가슴');
});
test('timer and routine selection continue to work',()=>{
  const a=app();a.element('restSeconds').value='90';a.run('toggleTimer();updateTimer(timerEndAt-61000);');assert.equal(a.element('restCountdown').textContent,'01:01');a.run('updateTimer(timerEndAt+5000)');assert.equal(a.run('timerEndAt'),null);
  a.run("routineDraft={id:'r',title:'루틴',exerciseItems:[]};routineCategory='가슴';toggleRoutineExercise('벤치 프레스');loadRoutine(routineDraft);");assert.equal(a.run('draft.exercises.length'),1);
});


test('all-time hints use the reps at the heaviest weight across every date and retain empty inputs',()=>{
  const a=app();
  a.run(setup+"draft.exercises[0].sets[0].weight='100';draft.exercises[0].sets[0].reps='4';saveDay();");
  a.run(setup+"draft.exercises[0].sets[0].weight='40';draft.exercises[0].sets[0].reps='20';saveDay();date='2000-01-01';addNamedExercise('벤치 프레스');renderDay();");
  assert.equal(a.run('personalBest(draft.exercises[0]).weight'),100);
  assert.equal(a.run('personalBest(draft.exercises[0]).reps'),4);
  assert.match(a.element('exerciseList').innerHTML,/placeholder="100" value=""/);
  assert.match(a.element('exerciseList').innerHTML,/placeholder="4" value=""/);
});

test('attached baseline survives empty storage and matches names across categories',()=>{
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync('record-baseline.js','utf8')+';this.baseline=RECORD_BASELINE;',context);
  assert.equal(context.baseline.length,103);
  const a=app({},context.baseline);
  assert.equal(a.run("personalBest({exercise:'덤벨 로우',category:'직접 입력'}).weight"),32);
  assert.equal(a.run("personalBest({exercise:'덤벨 로우',category:'직접 입력'}).reps"),10);
  assert.equal(a.run("personalBest({exercise:'덤벨 레터럴 레이즈'}).reps"),20);
  assert.equal(a.run("personalBest({exercise:'딥스'}).weight"),2025);
});

test('new records can exceed baseline with fewer reps',()=>{
  const a=app({},[{exercise:'벤치 프레스',category:'가슴',weight:80,reps:20}]);
  a.run(setup+"draft.exercises[0].sets[0].weight='100';saveDay();");
  assert.equal(a.run("personalBest({exercise:'벤치 프레스'}).weight"),100);
  assert.equal(a.run("personalBest({exercise:'벤치 프레스'}).reps"),8);
});

test('missing values do not become zero, but a recorded zero weight is retained',()=>{
  const a=app({},[{exercise:'맨몸',weight:0,reps:15}]);
  assert.equal(a.run("personalBest({exercise:'맨몸'}).weight"),0);
  assert.equal(a.run("personalBest({exercise:'없는 운동'}).weight"),null);
});

test('JSON backup preserves routines, checkpoints, legacy fields and baseline',()=>{
  const old={routines:[{id:'r',title:'기존 루틴',exerciseItems:[{exercise:'벤치 프레스',category:'가슴'}]}],logs:[]};
  const a=app({'plain-lift-log-v2':JSON.stringify(old)},[{exercise:'벤치 프레스',weight:100,reps:20}]);
  a.run(setup+'saveExercise(0);');
  const backup=JSON.parse(a.run('JSON.stringify(backupDocument())'));
  assert.deepEqual(backup.data.routines,old.routines);
  assert.equal(backup.recordBaseline[0].weight,100);
  assert.equal(Object.values(backup.data.pendingByDate)[0].exercises[0].sets[0].reps,'8');
  assert.deepEqual(JSON.parse(reload(a).run('JSON.stringify(data.routines)')),old.routines);
});

test('reordering a routine survives save, reload and selection',()=>{
  const a=app();a.run("routineDraft={id:'order',title:'순서 루틴',exerciseItems:[{category:'가슴',exercise:'벤치 프레스'},{category:'하체',exercise:'레그 컬'},{category:'등',exercise:'덤벨 로우'}]};moveRoutineExercise(2,-1);moveRoutineExercise(1,-1);");
  a.element('saveRoutine').onclick();
  const b=reload(a);b.run('loadRoutine(data.routines[0]);');
  assert.equal(b.run("draft.exercises.map(e=>e.exercise).join(',')"),'덤벨 로우,벤치 프레스,레그 컬');
});

test('reordering a workout keeps set data and expanded state, then persists final order',()=>{
  const a=app();a.run(setup+"addNamedExercise('레그 컬');expandedExercises.add('e1');moveDraftExercise(0,1);");
  assert.equal(a.run('draft.exercises[1].sets[0].note'),'세트 메모');
  assert.equal(a.run("expandedExercises.has('e1')"),true);
  assert.equal(a.run('dirty'),true);
  a.run('saveDay();');
  assert.equal(reload(a).run("data.workouts[0].exercises.map(e=>e.exercise).join(',')"),'레그 컬,벤치 프레스');
});

test('checkpoint saves reordered positions without saving another exercise edits',()=>{
  const a=app();a.run(setup+"saveExercise(0);addNamedExercise('레그 컬');saveExercise(1);draft.exercises[0].sets[0].weight='invalid';moveDraftExercise(1,-1);saveExercise(0);");
  const b=reload(a);
  assert.equal(b.run("draft.exercises.map(e=>e.exercise).join(',')"),'레그 컬,벤치 프레스');
  assert.equal(b.run('draft.exercises[1].sets[0].weight'),'40');
  assert.equal(a.run('dirty'),true);
});

test('boundary and invalid moves leave order unchanged and show a drag handle',()=>{
  const a=app();a.run(setup);
  for(const code of ['moveDraftExercise(0,-1)','moveDraftExercise(0,1)','moveDraftExercise(-1,1)','moveDraftExercise(0,0)']) assert.equal(a.run(code),false);
  assert.equal(a.run('draft.exercises[0].id'),'e1');
  a.run('renderDay()');
  assert.match(a.element('exerciseList').innerHTML,/data-drag="0"/);
});

test('failed checkpoint after reorder preserves saved order and unsaved draft',()=>{
  const a=app();a.run(setup+"saveExercise(0);addNamedExercise('레그 컬');saveExercise(1);moveDraftExercise(1,-1);");a.fail();
  assert.equal(a.run('saveExercise(0)'),false);
  assert.equal(a.run('draft.exercises[0].exercise'),'레그 컬');
  assert.equal(reload(a).run('draft.exercises[0].exercise'),'벤치 프레스');
});

test('same weight takes best matching reps and excludes lighter sets',()=>{
  const a=app({},[{exercise:'벤치 프레스',weight:40,reps:5}]);
  a.run(setup+"saveDay();"+setup+"draft.exercises[0].sets[0].weight='20';draft.exercises[0].sets[0].reps='30';saveDay();");
  assert.equal(a.run("personalBest({exercise:'벤치프레스'}).reps"),8);
});
test('routine title survives checkpoint and history groups only performed exercises',()=>{
  const a=app();
  a.run("loadRoutine({title:'가슴',exerciseItems:[{exercise:'벤치 프레스',category:'가슴'}]});draft.exercises[0].sets[0].reps='10';saveExercise(0)");
  const b=reload(a);
  b.run("addNamedExercise('레그 컬');saveDay();date='2024-01-01';"+setup+"saveDay();showView('byExercise')");
  assert.match(b.element('historyList').innerHTML,/<strong>가슴<\/strong><small>/);
  const html=b.element('byExerciseList').innerHTML;
  assert.equal((html.match(/<details/g)||[]).length,1);
  assert.match(html,/벤치 프레스.*2회 기록/s);
  assert.doesNotMatch(html,/레그 컬/);
  assert.match(html,/10회.*2024-01-01.*8회/s);
});
test('archive preserves actual pairs and avoids duplicate sessions',()=>{
  const a=app();
  a.run(fs.readFileSync('record-baseline.js','utf8'));
  assert.equal(a.run('ARCHIVED_WORKOUTS.flatMap(w=>w.exercises).flatMap(e=>e.sets).length'),941);
  assert.equal(a.run('data.workouts.push(ARCHIVED_WORKOUTS[0]);historyWorkouts().length'),38);
  assert.equal(a.run('RECORD_BASELINE.every(b=>{const sets=ARCHIVED_WORKOUTS.flatMap(w=>w.exercises).filter(e=>same(e,b)).flatMap(e=>e.sets);return sets.some(s=>+s.weight===b.weight && +s.reps===b.reps)&&sets.every(s=>+s.weight<b.weight || (+s.weight===b.weight && +s.reps<=b.reps))})'),true);
});

test('pointer drag skips multiple rows and cancellation keeps the order',()=>{
  const a=app();
  a.run(`
    globalThis.requestAnimationFrame=()=>1;
    globalThis.cancelAnimationFrame=()=>{};
    const list=$('exerciseList');
    list.querySelectorAll=()=>[0,1,2].map(i=>({
      classList:{add(){},remove(){}},getBoundingClientRect:()=>({top:i*60,height:60})
    }));
    list.querySelector=()=>({focus(){}});
    const handle={dataset:{drag:'0'},setPointerCapture(){}};
    const start={pointerId:1,isPrimary:true,button:0,target:{closest:()=>handle},preventDefault(){},clientY:30};
    for(const name of ['A','B','C']) addNamedExercise(name);
    list.onpointerdown(start);
    list.onpointermove({pointerId:1,clientY:170});
    list.onpointercancel({pointerId:1,type:'pointercancel'});
  `);
  assert.equal(a.run("draft.exercises.map(e=>e.exercise).join('')"),'ABC');
  a.run("list.onpointerdown(start);list.onpointermove({pointerId:1,clientY:170});list.onpointerup({pointerId:1,type:'pointerup'})");
  assert.equal(a.run("draft.exercises.map(e=>e.exercise).join('')"),'BCA');
});
