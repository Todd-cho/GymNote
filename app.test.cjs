const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('catalog.js','utf8') + '\n' + fs.readFileSync('app.js','utf8');
function app(seed={}) {
  const storage = new Map(Object.entries(seed)), elements = new Map();
  const element = id => {if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,setAttribute(){},removeAttribute(){},focus(){},classList:{toggle(){}},showModal(){this.open=true;},close(){this.open=false;}});return elements.get(id);};
  let fail = false;
  const context = vm.createContext({console,crypto:require('node:crypto').webcrypto,Date,JSON,Number,String,Map,Set,Blob,URL,setTimeout,setInterval:()=>1,clearInterval:()=>{},confirm:()=>true,document:{getElementById:element,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(fail)throw Error('QuotaExceededError');storage.set(key,value);}}});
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
test('fresh history retains saved routines and drafts and only shows new completions',()=>{
  const a=app();a.run(setup+"data.routines=[{title:'가슴',exerciseItems:[]}];saveDay();"+setup+"saveExercise(0)");
  const old=a.storage.get('gymnote-notebook-v5');
  const b=app({'gymnote-notebook-v3':old});
  b.run("showView('byExercise')");
  assert.equal(b.run('historyWorkouts().length'),0);
  assert.doesNotMatch(b.element('byExerciseList').innerHTML,/벤치 프레스/);
  assert.doesNotMatch(b.run('report().text'),/벤치 프레스/);
  assert.equal(b.run('personalBest(draft.exercises[0]).weight'),null);
  assert.equal(b.run('data.routines[0].title'),'가슴');
  b.run("draft.exercises[0].sets[0].weight='25';saveDay()");
  const c=reload(b);
  assert.equal(c.run('historyWorkouts().length'),1);
  assert.equal(c.run("personalBest({exercise:'벤치 프레스'}).weight"),25);
  assert.equal(c.storage.get('gymnote-notebook-v3'),old);
});
test('legacy routines survive without importing old logs',()=>{
  const old={routines:[{id:'r',title:'보존 루틴',exerciseItems:[]}],logs:[{category:'가슴',exercise:'벤치 프레스',weight:100,reps:1,date:'2026-08-01'},{category:'가슴',exercise:'벤치 프레스',weight:60,reps:5,date:'2026-08-02'}]};
  const a=app({'plain-lift-log-v2':JSON.stringify(old)});assert.equal(a.run("date='2026-08-03';previousWeight({category:'가슴',exercise:'벤치 프레스'})"),null);a.run(setup+'saveDay()');assert.equal(a.run('data.routines[0].title'),'보존 루틴');assert.equal(a.run('data.workouts.length'),1);assert.equal(a.storage.get('plain-lift-log-v2'),JSON.stringify(old));
});
test('concurrent tab changes cannot be silently overwritten',()=>{
  const a=app();a.run(setup);a.storage.set('gymnote-notebook-v5','other tab');assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.get('gymnote-notebook-v5'),'other tab');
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

test('missing values do not become zero, but a recorded zero weight is retained',()=>{
  const a=app();a.run(setup+"draft.exercises[0].exercise='맨몸';draft.exercises[0].sets[0].weight='0';saveDay()");
  assert.equal(a.run("personalBest({exercise:'맨몸'}).weight"),0);
  assert.equal(a.run("personalBest({exercise:'없는 운동'}).weight"),null);
});

test('JSON backup preserves routines, and checkpoints',()=>{
  const old={routines:[{id:'r',title:'기존 루틴',exerciseItems:[{exercise:'벤치 프레스',category:'가슴'}]}],logs:[]};
  const a=app({'plain-lift-log-v2':JSON.stringify(old)});
  a.run(setup+'saveExercise(0);');
  const backup=JSON.parse(a.run('JSON.stringify(backupDocument())'));
  assert.deepEqual(backup.data.routines,old.routines);
  assert.equal(backup.data.workouts.length,0);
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
  const a=app();a.run(setup+"draft.exercises[0].sets[0].reps='5';saveDay()");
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
test('pointer drag skips multiple rows and cancellation keeps the order',()=>{
  const a=app();
  a.run(`
    globalThis.requestAnimationFrame=()=>1;
    globalThis.cancelAnimationFrame=()=>{};
    const list=$('exerciseList');
    list.querySelectorAll=()=>[0,1,2].map(i=>({
      style:{},dataset:{},classList:{add(){},remove(){}},getBoundingClientRect:()=>({top:i*60,height:60})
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

function cloudApp() {
  const a=app();
  a.run(`
    let server=null, authListener;
    const fakeTable = {
      select(){return this},eq(){return this},
      maybeSingle(){return {data:server}},
      insert(row){server=copy(row);return this},
      update(row){server=copy(row);return this},
      single(){return {data:server}}
    };
    window.supabase={createClient:()=>({auth:{onAuthStateChange(fn){authListener=fn}},from:()=>fakeTable})};
    let scheduled;
    setTimeout=(fn,delay)=>{scheduled={fn,delay};return 1};
    const clearTimeout=()=>{};
  `);
  a.run(fs.readFileSync('cloud.js','utf8'));
  a.run("authListener('SIGNED_IN',{user:{id:'user'}})");
  a.sync=()=>a.run('scheduled.fn()');
  return a;
}
test('sync restores routines and workouts to a new device and protects concurrent changes',async()=>{
  const a=cloudApp(), b=cloudApp();
  a.run(setup+"data.routines=[{id:'r',title:'가슴',exerciseItems:[]}];saveDay()");
  await a.sync();
  assert.equal(a.run('server.notebook.workouts.length'),1);
  b.run('server='+a.run('JSON.stringify(server)'));
  await b.sync();
  assert.equal(b.run('data.routines[0].title'),'가슴');
  assert.equal(b.run('data.workouts.length'),1);
  b.run(setup+"saveDay();server.revision='another-device'");
  await b.sync();
  assert.equal(b.element('conflict').hidden,true);
  assert.equal(b.run('server.notebook.workouts.length'),2);
  assert.equal(b.run('data.workouts.length'),2);
});
test('only concurrent changes to the same routine need a choice, unrelated records survive',async()=>{
  const a=cloudApp();
  a.run("data.routines=[{id:'r',title:'local'}];"+setup+"saveDay();server={revision:'remote',notebook:{...copy(data),routines:[{id:'r',title:'remote'},{id:'other',title:'extra'}],workouts:[],logs:[]}}");
  await a.sync();
  assert.equal(a.element('conflict').hidden,false);
  await a.element('useServer').onclick();
  assert.equal(a.run('data.workouts.length'),1);
  assert.equal(a.run('data.routines[0].title'),'remote');
  assert.equal(a.run('server.notebook.routines.length'),2);
  assert.ok(a.storage.has('gymnote-notebook-v5-last-conflict-user'));
});
test('failed backup prevents conflict resolution',async()=>{
  const a=cloudApp();
  a.run("data.routines=[{id:'r',title:'local'}];server={revision:'remote',notebook:{...copy(data),routines:[{id:'r',title:'other'}]}}");
  await a.sync();
  a.fail();
  await a.element('useServer').onclick();
  assert.equal(a.run('data.routines[0].title'),'local');
  assert.equal(a.element('conflict').hidden,false);
});
test('a disconnected save stays local until retry, then uploads the latest checkpoint',async()=>{
  const a=cloudApp();
  a.run(setup+"saveExercise(0);fakeTable.maybeSingle=()=>({error:Error('offline')})");
  await a.sync();
  assert.equal(a.run('server'),null);
  assert.equal(a.run('scheduled.delay'),2000);
  assert.equal(a.element('syncAlert').hidden,true);
  assert.equal(reload(a).run('draft.exercises.length'),1);
  a.run("fakeTable.maybeSingle=()=>({data:null})");
  await a.sync();
  assert.equal(a.run('server.notebook.pendingByDate[date].exercises[0].sets[0].weight'),'40');
});
test('signed-in users see no login panel and expired sessions offer login again',async()=>{
  const a=cloudApp();
  await a.sync();
  assert.equal(a.element('cloud').hidden,true);
  assert.equal(a.element('conflict').hidden,true);
  a.run("authListener('SIGNED_OUT',null)");
  assert.equal(a.element('cloud').hidden,false);
  assert.equal(a.element('connected').hidden,true);
});

test('delete just one exercise, preserving the routine, remaining sets and draft',()=>{
  const a=app();
  a.run(setup+"data.routines=[{title:'가슴'}];addNamedExercise('레그 컬');draft.exercises[1].sets[0].reps='15';saveDay();"+setup+"saveExercise(0);draft.exercises[0].sets[0].weight='88';changed();");
  assert.equal(a.run("deleteRecord(data.workouts[0].id,'e1')"),true);
  assert.equal(a.run('draft.exercises[0].sets[0].weight'),'88');
  assert.equal(a.run('dirty'),true);
  assert.doesNotMatch(a.element('byExerciseList').innerHTML,/벤치 프레스/);
  const b=reload(a);
  assert.equal(b.run('data.logs.length'),1);
  assert.equal(b.run('data.logs[0].exercise'),'레그 컬');
  assert.equal(b.run('data.routines[0].title'),'가슴');
  assert.equal(b.run('draft.exercises[0].sets[0].weight'),'40');
  assert.doesNotMatch(b.run('report().text'),/벤치 프레스/);
});
test('deleting a same-day session recalculates paired hints and syncs the deletion',async()=>{
  const a=cloudApp();
  a.run(setup+'saveDay();'+setup+"draft.exercises[0].sets[0].weight='80';saveDay();");
  await a.sync();
  assert.equal(a.run('server.notebook.workouts.length'),2);
  a.run('deleteRecord(data.workouts[1].id)');
  await a.sync();
  assert.equal(a.run('server.notebook.workouts.length'),1);
  assert.equal(a.run('server.notebook.logs.length'),1);
  assert.equal(a.run("personalBest({exercise:'벤치 프레스'}).weight"),40);
  a.run("deleteRecord(data.workouts[0].id)");
  await a.sync();
  assert.equal(a.run('server.notebook.workouts.length'),0);
});
test('cancel and failed writes keep records intact; last exercise removes empty session',()=>{
  const a=app();
  a.run(setup+"draft.note='';saveDay();confirm=()=>false");
  assert.equal(a.run('deleteRecord(data.workouts[0].id)'),false);
  const b=reload(a);
  a.fail();
  assert.equal(a.run('confirm=()=>true;deleteRecord(data.workouts[0].id)'),false);
  assert.equal(a.run('data.workouts.length'),1);
  assert.equal(b.run("deleteRecord(data.workouts[0].id,'e1');data.workouts.length"),0);
});

test('catalog rename propagates to routines; removal survives restart without deleting history',()=>{
  const a=app();
  a.run(setup+"saveDay();data.routines=[{id:'r',title:'가슴',exerciseItems:[{category:'가슴',exercise:'벤치 프레스'}]}];routineDraft=copy(data.routines[0]);editCatalog('가슴','벤치 프레스','바벨 벤치');");
  assert.equal(a.run('routineDraft.exerciseItems[0].exercise'),'바벨 벤치');
  a.run("editCatalog('가슴','바벨 벤치',null);editCatalog('가슴','딥스',null)");
  const b=reload(a);
  assert.equal(b.run("data.exercises['가슴'].some(n=>['딥스','벤치 프레스','바벨 벤치'].includes(n))"),false);
  assert.equal(b.run("exerciseSuggestions('바벨 벤치').some(e=>e.exercise==='바벨 벤치')"),false);
  assert.equal(b.run("exerciseSuggestions('바벨 벤치').some(e=>e.exercise==='인클라인 바벨 벤치 프레스')"),true);
  assert.equal(b.run('data.routines[0].exerciseItems[0].exercise'),'바벨 벤치');
  assert.equal(b.run("data.workouts[0].exercises[0].exercise"),'벤치 프레스');
});
test('independent edits, deletion and new routines merge across devices',async()=>{
  const a=cloudApp();
  a.run("data.routines=[{id:'a',title:'A'},{id:'b',title:'B'},{id:'c',title:'C'}];persist(copy(data))");
  await a.sync();
  a.run("const next=copy(data);next.routines[0].title='local';next.routines.pop();persist(next);server.notebook.routines[1].title='remote';server.notebook.routines.push({id:'d',title:'D'});server.revision='changed'");
  await a.sync();
  assert.equal(a.run("data.routines.map(r=>r.title).join(',')"),'local,remote,D');
  assert.equal(a.run("server.notebook.routines.map(r=>r.title).join(',')"),'local,remote,D');
  assert.equal(a.element('conflict').hidden,true);
});
test('same-day independent checkpoints merge; JSONB key order does not trigger a conflict',()=>{
  const a=cloudApp();
  a.run("const left=copy(data),right=copy(data);left.routines=[{id:'1',title:'A'}];right.routines=[{title:'A',id:'1'}];left.pendingByDate[date]={note:'',exercises:[{id:'a'}]};right.pendingByDate[date]={note:'',exercises:[{id:'b'}]}");
  assert.equal(a.run('mergeBooks(left,right,null).pendingByDate[date].exercises.length'),2);
});
