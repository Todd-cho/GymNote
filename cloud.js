// Keep a single versioned notebook so a final save and draft removal are atomic.
function syncDecision(local, remote) {
  const empty = !local.routines.length && !local.workouts.length &&
    !Object.keys(local.pendingByDate).length && !local.logs.length;
  if (!remote) return local.cloudRevision ? 'missing' : empty && !local.localRevision ? 'empty' : 'push';
  if (remote.revision === local.localRevision) return 'ack';
  if (remote.revision === local.cloudRevision) return 'push';
  if (local.localRevision === local.cloudRevision && (empty || local.cloudRevision)) return 'pull';
  return 'conflict';
}

// JSONB may reorder object keys. Array order (especially routine order) is significant.
function canonical(value) {
  return JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}
function mergeBooks(local, remote, base, choice) {
  let collision = false;
  function resolve(a,b,old) {
    if (canonical(a) === canonical(b)) return a;
    if (canonical(a) === canonical(old)) return b;
    if (canonical(b) === canonical(old)) return a;
    collision = true;
    return choice === 'pull' ? b : a;
  }
  function records(field,books=[local,remote,base]) {
    const [a,b,o] = books.map(book => new Map((book?.[field] || []).map(x=>[x.id,x])));
    return [...new Set([...b.keys(),...a.keys()])].map(id=>resolve(a.get(id),b.get(id),o.get(id))).filter(Boolean);
  }
  const merged = {...remote, routines:records('routines'), workouts:records('workouts'), logs:records('logs'),
    pendingByDate:{}, exercises:{}, hiddenExercises:[]};
  for (const day of new Set([...Object.keys(local.pendingByDate),...Object.keys(remote.pendingByDate)])) {
    const drafts = [local.pendingByDate[day],remote.pendingByDate[day],base?.pendingByDate[day]];
    const entry = drafts[0] && drafts[1] ? {
      ...drafts[1],
      note:resolve(...drafts.map(d=>d?.note)),
      routineTitle:resolve(...drafts.map(d=>d?.routineTitle)),
      exercises:records('exercises',drafts)
    } : resolve(...drafts);
    if (entry) merged.pendingByDate[day] = entry;
  }
  const sets = new Map(merged.workouts.map(w=>[w.id,new Set(w.exercises.flatMap(e=>e.sets.map(s=>s.id)))]));
  merged.logs = merged.logs.filter(log=>!log.workoutId || sets.get(log.workoutId)?.has(log.sourceSetId));
  const hidden = [local,remote,base].map(book=>new Set(book?.hiddenExercises || []));
  for (const key of new Set([...hidden[0],...hidden[1]])) {
    if (resolve(...hidden.map(set=>set.has(key)))) merged.hiddenExercises.push(key);
  }
  for (const cat of new Set([...Object.keys(remote.exercises),...Object.keys(local.exercises)])) {
    merged.exercises[cat] = [...new Set([...(remote.exercises[cat]||[]),...(local.exercises[cat]||[])])]
      .filter(name=>!isHidden(merged,cat,name));
  }
  return collision && !choice ? null : merged;
}

(function initCloud() {
  let retryDelay = 2000, retryTimer, queued = false;
  function state(text, urgent = false) {
    $('syncState').textContent = text;
    $('syncAlert').hidden = !urgent;
    $('syncAlert').textContent = urgent ? text : '';
    if (text === '동기화 완료' || text === '연결됨 · 첫 저장 대기') retryDelay = 2000;
  }
  if (storageBlocked || !window.supabase) return state('로그인을 사용할 수 없습니다. 새로고침해 주세요.',true);
  const client = window.supabase.createClient('https://ovhxmafchlopuwmrsekd.supabase.co', 'sb_publishable_-r_BBpS0CLgHjq5cuRUNpA_vyxYmLdr', {
    auth: {detectSessionInUrl:false}
  });
  let owner, busy = false, timer, conflict, generation = 0;
  function clearConflict() {
    conflict = null;
    $('conflict').hidden = true;
  }
  function schedule() {
    if (!owner) return;
    clearTimeout(timer);
    clearTimeout(retryTimer);
    state('동기화 대기');
    timer = setTimeout(() => sync(), 500);
  }
  window.scheduleGymSync = schedule;
  function retry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(()=>sync(),retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60000);
  }
  window.captureGymBase = () => {
    if (data.cloudRevision && data.localRevision === data.cloudRevision && diskSnapshot) {
      const {cloudRevision,localRevision,...notebook} = JSON.parse(diskSnapshot);
      rememberBase({revision:cloudRevision,notebook});
    }
  };
  function rememberBase(remote) {
    try { localStorage.setItem(STORAGE_KEY+'-base',JSON.stringify(remote)); } catch { /* saved notebook remains intact */ }
  }
  function restore(remote) {
    const next = remote.notebook;
    if (dirty || routineDraft) return state('편집을 마친 뒤 다시 동기화하세요');
    if (next?.version !== 4 || !Array.isArray(next.workouts) || !Array.isArray(next.routines) ||
        !Array.isArray(next.logs) || !next.days || !next.pendingByDate || !next.exercises)
      return state('클라우드 기록 형식 확인 필요',true);
    if (!persist({...next, localRevision:remote.revision, cloudRevision:remote.revision},true))
      return state('기기 저장 실패',true);
    rememberBase(remote);
    draft = copy(data.pendingByDate[date] || {note:'',exercises:[]});
    expandedExercises.clear();
    routineCategory = Object.keys(data.exercises)[0];
    renderDay(); renderHistory(); renderRoutines(); renderExerciseHistory();
    state('동기화 완료');
  }
  async function sync(choice) {
    if (!owner || storageBlocked) return;
    if (busy) { queued = true; return; }
    clearTimeout(timer);
    clearTimeout(retryTimer);
    const id = owner, token = generation, start = diskSnapshot, previous = conflict;
    busy = true;
    clearConflict();
    state('동기화 중');
    try {
      if (localStorage.getItem(STORAGE_KEY) !== start) return state('다른 창에서 변경됨 · 새로고침 필요',true);
      const table = () => client.from('gymnote_sync');
      const {data:remote,error} = await table().select('revision,notebook').eq('user_id',id).maybeSingle();
      if (token !== generation) return;
      if (error) throw error;
      if (start !== diskSnapshot) return schedule();
      let action = syncDecision(data,remote);
      if (action === 'ack' && data.cloudRevision === remote.revision) return state('동기화 완료');
      if (action === 'empty') return state('연결됨 · 첫 저장 대기');
      if (action === 'missing') return state('서버 기록을 찾을 수 없습니다',true);
      if (choice && (!previous || previous.revision !== remote?.revision || previous.snapshot !== start))
        return schedule();
      if (action === 'conflict') {
        let saved;
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY+'-base')); } catch {}
        const base = saved?.revision === data.cloudRevision ? saved?.notebook : null;
        const local = JSON.parse(start || JSON.stringify(data));
        const merged = mergeBooks(local,remote.notebook,base,choice);
        if (choice) {
          const key = STORAGE_KEY + '-last-conflict-' + id;
          try {
            const backup = JSON.stringify({device:JSON.parse(start || JSON.stringify(data)),cloud:remote.notebook});
            localStorage.setItem(key,backup);
            if (localStorage.getItem(key) !== backup) throw Error();
          } catch {
            conflict = previous;
            $('conflict').hidden = false;
            return state('백업 공간 부족 · 기록 변경 안 됨',true);
          }
        }
        if (!merged) {
          conflict = {...remote,snapshot:start};
          const summary = n => `루틴 ${n.routines.length}개 · 운동 ${n.workouts.length}회 · 중간 저장 ${Object.keys(n.pendingByDate).length}일`;
          $('useLocal').textContent = '이 기기 기록 유지 · ' + summary(data);
          $('useServer').textContent = '클라우드 기록 유지 · ' + summary(remote.notebook);

          $('conflict').hidden = false;
          return state('같은 기록이 양쪽에서 변경됨');
        }
        if (dirty || routineDraft) return state('편집을 저장한 후 병합됩니다');
        if (canonical(merged) === canonical(remote.notebook)) return restore(remote);
        // Stage the union locally first. A racing write will retry against this base.
        if (!persist({...merged,localRevision:uid(),cloudRevision:remote.revision},true)) return state('기기 저장 실패',true);
        rememberBase(remote);
        draft = copy(data.pendingByDate[date] || {note:'',exercises:[]});
        renderRoutines(); renderHistory(); renderExerciseHistory(); renderDay();
        action = 'push';

      }
      if (action === 'pull') return restore(remote);
      let revision = data.localRevision;
      let synced = remote;
      if (action === 'push') {
        revision ||= uid();
        const {cloudRevision,localRevision,...notebook} = diskSnapshot ? JSON.parse(diskSnapshot) : copy(data);
        const row = {revision,notebook};
        const write = remote ? table().update(row).eq('user_id',id).eq('revision',remote.revision)
          : table().insert({...row,user_id:id});
        const result = await write.select('revision').single();
        if (token !== generation) return;
        if (result.error) {
          if (['PGRST116','23505'].includes(result.error.code)) return schedule();
          throw result.error;
        }
        synced = row;
      }
      rememberBase(synced);
      if (data.cloudRevision !== revision) {
        const next = JSON.parse(diskSnapshot || JSON.stringify(data));
        next.cloudRevision = revision;
        next.localRevision ||= revision;
        if (!persist(next,true)) return state('기기 저장 실패',true);
      }
      if (data.localRevision !== revision) return schedule();
      state('동기화 완료');
    } catch (error) {
      if (token !== generation) return;
      if (error.code === '42501') return state('계정 권한을 확인해 주세요.',true);
      state('기기에 저장됨 · 자동으로 다시 연결합니다');
      retry();
    } finally {
      busy = false;
      if (queued) { queued = false; schedule(); }
    }
  }
  function sessionChanged(session) {
    const id = session?.user.id;
    $('cloud').hidden = !!id;
    if (owner === id) return;
    clearTimeout(timer);
    clearTimeout(retryTimer);
    $('loginStatus').textContent = '';
    if (!id) {
      $('loginLabel').textContent = '다시 로그인';
      $('cloud').open = false;
    }
    generation++;
    owner = id;
    clearConflict();
    $('login').hidden = !!id;
    $('connected').hidden = !id;
    $('account').textContent = session?.user.email || '';
    if (id) schedule(); else state('이 기기에 저장');
  }
  client.auth.onAuthStateChange((event,session) => sessionChanged(session));
  $('login').onsubmit = async event => {
    event.preventDefault();
    $('loginStatus').textContent = '로그인 중';
    try {
      const {error,data:auth} = await client.auth.signInWithPassword({
        email:$('cloudEmail').value.trim(), password:$('cloudPassword').value
      });
      if (error) { $('loginStatus').textContent = '이메일과 비밀번호를 확인해 주세요.'; return; }
      sessionChanged(auth.session);
    } catch { $('loginStatus').textContent = '인터넷 연결을 확인해 주세요.'; }
    finally { $('cloudPassword').value = ''; }
  };
  $('logout').onclick = async () => {
    if (!confirm('이 기기에서 로그아웃할까요? 기기에 저장한 기록은 남습니다.')) return;
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) state('로그아웃 실패 · 다시 시도하세요');
    else $('exportDialog').close();
  };
  window.addEventListener('pageshow',schedule);
  setInterval(() => {
    if (owner && !document.hidden && !busy && !conflict && !dirty && !routineDraft) schedule();
  }, 120000);
  $('bothBackups').onclick = () => {
    if (!conflict || conflict.snapshot !== diskSnapshot) return schedule();
    const url = URL.createObjectURL(new Blob([JSON.stringify({device:data,cloud:conflict.notebook})],{type:'application/json'}));
    const a = document.createElement('a');
    a.href=url; a.download='GymNote-'+today()+'.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  $('useServer').onclick = () => { if (conflict && confirm('충돌한 항목에 클라우드 변경을 적용할까요?')) return sync('pull'); };
  $('useLocal').onclick = () => { if (conflict && confirm('충돌한 항목에 이 기기 변경을 적용할까요?')) return sync('push'); };
  window.addEventListener('online',schedule);
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) schedule();
    else if (owner && !busy && !conflict && data.localRevision !== data.cloudRevision) sync();
  });
})();
