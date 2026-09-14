const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('catalog.js','utf8') + '\n' + fs.readFileSync('app.js','utf8');
function app(seed={}) {
  const storage = new Map(Object.entries(seed)), elements = new Map();
  const element = id => {if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',classList:{toggle(){}},showModal(){this.open=true;},close(){this.open=false;}});return elements.get(id);};
  let fail = false;
  const context = vm.createContext({console,crypto:require('node:crypto').webcrypto,Date,JSON,Number,String,Map,Set,Blob,URL,setTimeout,setInterval:()=>1,clearInterval:()=>{},confirm:()=>true,document:{getElementById:element,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(fail)throw Error('QuotaExceededError');storage.set(key,value);}}});
  vm.runInContext(source,context);
  return {run:code=>vm.runInContext(code,context),storage,element,fail:()=>fail=true};
}
const setup = `draft={note:'하루 메모',exercises:[{category:'가슴',exercise:'벤치 프레스',note:'운동 메모',sets:[{id:'s1',weight:'40',reps:'8',note:'세트 메모'}]}]};`;
test('one set saves, reloads, and repeated saves do not duplicate',()=>{
  const a=app();a.run(setup);assert.equal(a.run('saveDay()'),true);a.run('saveDay()');
  const b=app(Object.fromEntries(a.storage));assert.equal(b.run('draft.exercises[0].sets[0].weight'),'40');assert.equal(b.run('data.logs.length'),1);assert.equal(a.element('messageTitle').textContent,'저장되었습니다');
});
test('zero sets and memo-only entries are preserved and exported',()=>{
  const a=app();a.run(setup+'draft.exercises[0].sets=[];saveDay();');assert.equal(a.run('data.logs.length'),0);assert.match(a.run('report().text'),/운동 메모/);assert.match(a.run('report().text'),/하루 메모/);
});
test('invalid partial set blocks save; zero kg is valid',()=>{
  const a=app();a.run(setup+"draft.exercises[0].sets[0].reps='';");assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.has('gymnote-notebook-v3'),false);a.run("draft.exercises[0].sets[0].reps='1';draft.exercises[0].sets[0].weight='0';");assert.equal(a.run('saveDay()'),true);
});
test('storage failure does not claim success or lose draft',()=>{
  const a=app();a.run(setup+'dirty=true;');a.fail();assert.equal(a.run('saveDay()'),false);assert.equal(a.element('messageTitle').textContent,'저장하지 못했습니다');assert.equal(a.run('draft.exercises[0].sets[0].weight'),'40');assert.equal(a.run('dirty'),true);
});
test('legacy records and routines survive migration; latest day maximum is used',()=>{
  const old={routines:[{id:'r',title:'보존 루틴',exerciseItems:[]}],logs:[{category:'가슴',exercise:'벤치 프레스',weight:100,reps:1,date:'2026-08-01'},{category:'가슴',exercise:'벤치 프레스',weight:50,reps:8,date:'2026-08-02'},{category:'가슴',exercise:'벤치 프레스',weight:60,reps:5,date:'2026-08-02'}]};
  const a=app({'plain-lift-log-v2':JSON.stringify(old)});assert.equal(a.run("date='2026-08-03';previousWeight({category:'가슴',exercise:'벤치 프레스'})"),60);a.run(setup+'saveDay()');assert.equal(a.run('data.routines[0].title'),'보존 루틴');assert.equal(a.run('data.logs.length'),4);assert.equal(a.storage.get('plain-lift-log-v2'),JSON.stringify(old));assert.match(a.run('report().text'),/2026-08-01/);
});
test('concurrent tab updates cannot be overwritten silently',()=>{
  const a=app();a.run(setup);a.storage.set('gymnote-notebook-v3','changed in another tab');assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.get('gymnote-notebook-v3'),'changed in another tab');
});
test('corrupt stored data is never overwritten',()=>{
  const a=app({'gymnote-notebook-v3':'{broken'});assert.equal(a.run('saveDay()'),false);assert.equal(a.storage.get('gymnote-notebook-v3'),'{broken');
});
test('export escapes HTML and contains per-set and exercise notes',()=>{
  const a=app();a.run(setup+"draft.note='<script>bad</script>';saveDay();");assert.match(a.run('report().html'),/&lt;script&gt;/);assert.doesNotMatch(a.run('report().html'),/<script>/);assert.match(a.run('report().text'),/세트 메모/);
});

test('typed exercise names reuse historical identity and stay collapsed initially',()=>{
  const a=app({'plain-lift-log-v2':JSON.stringify({routines:[],logs:[{category:'가슴',exercise:'벤치 프레스',weight:50,reps:8,date:'2026-01-01'}]})});
  a.run("addNamedExercise('  벤치프레스  ')");
  assert.equal(a.run('draft.exercises[0].exercise'),'벤치 프레스');
  assert.equal(a.run('draft.exercises[0].category'),'가슴');
  assert.equal(a.run('previousWeight(draft.exercises[0])'),50);
  assert.equal(a.run('expandedExercises.size'),0);
  a.run("addNamedExercise('벤치 프레스')");
  assert.equal(a.run('draft.exercises.length'),1);
  assert.equal(a.run('expandedExercises.size'),1);
});
test('custom exercise and its single set survive reload',()=>{
  const a=app();a.run("addNamedExercise('나만의 운동');draft.exercises[0].sets[0].weight='12';draft.exercises[0].sets[0].reps='3';draft.exercises[0].sets[0].note='짧은 메모';saveDay();");
  const b=app(Object.fromEntries(a.storage));assert.equal(b.run('draft.exercises[0].exercise'),'나만의 운동');assert.match(b.run('report().text'),/짧은 메모/);
});
test('timer start, elapsed time, completion and stop follow wall clock',()=>{
  const a=app();a.element('restSeconds').value='90';a.run('toggleTimer()');assert.equal(a.element('startTimer').textContent,'중지');
  a.run('updateTimer(timerEndAt - 61000)');assert.equal(a.element('restCountdown').textContent,'01:01');
  a.run('updateTimer(timerEndAt + 5000)');assert.equal(a.element('restCountdown').textContent,'00:00');assert.equal(a.element('startTimer').textContent,'시작');assert.equal(a.run('timerEndAt'),null);
  a.run('toggleTimer();toggleTimer();');assert.equal(a.run('timerEndAt'),null);assert.equal(a.element('restCountdown').textContent,'01:30');
});
test('routine inline selection toggles and loading does not duplicate typed exercises',()=>{
  const a=app();a.run("routineDraft={id:'r',title:'루틴',exerciseItems:[]};routineCategory='가슴';toggleRoutineExercise('벤치 프레스');");assert.equal(a.run('routineDraft.exerciseItems.length'),1);
  a.run("toggleRoutineExercise('벤치 프레스');");assert.equal(a.run('routineDraft.exerciseItems.length'),0);
  a.run("toggleRoutineExercise('벤치 프레스');addNamedExercise('벤치프레스');loadRoutine(routineDraft);");assert.equal(a.run('draft.exercises.length'),1);
});

test('reps alone save, reload, export and do not create a zero weight record',()=>{
  const a=app();a.run(setup+"draft.exercises[0].sets[0].weight='';draft.exercises[0].sets[0].reps='15';");
  assert.equal(a.run('saveDay()'),true);
  const b=app(Object.fromEntries(a.storage));
  assert.equal(b.run('draft.exercises[0].sets[0].reps'),'15');
  assert.equal(b.run('data.logs[0].reps'),15);
  assert.equal(b.run('data.logs[0].weight'),null);
  assert.match(b.run('report().text'),/— \| 15/);
  b.run("date='2099-01-01'");
  assert.equal(b.run('previousWeight(draft.exercises[0])'),null);
});
test('edited repetitions replace previous saved repetitions without duplicates',()=>{
  const a=app();a.run(setup+'saveDay();');a.run("draft.exercises[0].sets[0].reps='12';saveDay();");
  const b=app(Object.fromEntries(a.storage));
  assert.equal(b.run('draft.exercises[0].sets[0].reps'),'12');
  assert.equal(b.run('data.logs.length'),1);
  assert.equal(b.run('data.logs[0].reps'),12);
});
