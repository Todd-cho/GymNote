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

(function initCloud() {
  const state = text => { $('syncState').textContent = text; };
  if (storageBlocked || !window.supabase) return state('연결 불가');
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
    state('동기화 대기');
    timer = setTimeout(() => sync(), 500);
  }
  window.scheduleGymSync = schedule;
  function restore(remote) {
    const next = remote.notebook;
    if (dirty || routineDraft) return state('편집을 마친 뒤 다시 동기화하세요');
    if (next?.version !== 4 || !Array.isArray(next.workouts) || !Array.isArray(next.routines) ||
        !Array.isArray(next.logs) || !next.days || !next.pendingByDate || !next.exercises)
      return state('클라우드 기록 형식 확인 필요');
    if (!persist({...next, localRevision:remote.revision, cloudRevision:remote.revision},true))
      return state('기기 저장 실패');
    draft = copy(data.pendingByDate[date] || {note:'',exercises:[]});
    expandedExercises.clear();
    routineCategory = Object.keys(data.exercises)[0];
    renderDay(); renderHistory(); renderRoutines(); renderExerciseHistory();
    state('동기화 완료');
  }
  async function sync(choice) {
    if (!owner || busy || storageBlocked) return;
    const id = owner, token = generation, start = diskSnapshot, previous = conflict;
    busy = true;
    clearConflict();
    state('동기화 중');
    try {
      if (localStorage.getItem(STORAGE_KEY) !== start) return state('다른 창에서 변경됨 · 새로고침 필요');
      const table = () => client.from('gymnote_sync');
      const {data:remote,error} = await table().select('revision,notebook').eq('user_id',id).maybeSingle();
      if (token !== generation) return;
      if (error) throw error;
      if (start !== diskSnapshot) return schedule();
      let action = syncDecision(data,remote);
      if (action === 'empty') return state('연결됨 · 첫 저장 대기');
      if (action === 'missing') return state('서버 기록을 찾을 수 없습니다');
      if (choice && (!previous || previous.revision !== remote?.revision || previous.snapshot !== start))
        return schedule();
      if (action === 'conflict') {
        if (choice) {
          const key = STORAGE_KEY + '-last-conflict-' + id;
          try {
            const backup = JSON.stringify({device:JSON.parse(start || JSON.stringify(data)),cloud:remote.notebook});
            localStorage.setItem(key,backup);
            if (localStorage.getItem(key) !== backup) throw Error();
          } catch {
            conflict = previous;
            $('conflict').hidden = false;
            return state('백업 공간 부족 · 기록 변경 안 됨');
          }
          action = choice;
        }
        else {
          conflict = {...remote,snapshot:start};
          const summary = n => `루틴 ${n.routines.length}개 · 운동 ${n.workouts.length}회 · 중간 저장 ${Object.keys(n.pendingByDate).length}일`;
          $('useLocal').textContent = '이 기기 기록 유지 · ' + summary(data);
          $('useServer').textContent = '클라우드 기록 유지 · ' + summary(remote.notebook);
          $('cloud').open = true;
          $('conflict').hidden = false;
          return state('기록 선택 필요');
        }
      }
      if (action === 'pull') return restore(remote);
      let revision = data.localRevision;
      if (action === 'push') {
        revision ||= uid();
        const {cloudRevision,localRevision,...notebook} = diskSnapshot ? JSON.parse(diskSnapshot) : copy(data);
        const row = {revision,notebook};
        const write = remote ? table().update(row).eq('user_id',id).eq('revision',remote.revision)
          : table().insert({...row,user_id:id});
        const result = await write.select('revision').single();
        if (token !== generation) return;
        if (result.error) throw result.error;
      }
      if (data.cloudRevision !== revision) {
        const next = JSON.parse(diskSnapshot || JSON.stringify(data));
        next.cloudRevision = revision;
        next.localRevision ||= revision;
        if (!persist(next,true)) return state('기기 저장 실패');
      }
      if (data.localRevision !== revision) return schedule();
      state('동기화 완료');
    } catch (error) {
      if (token === generation) state(error.code === '42501' ? '계정 권한 확인 필요' : '기기에 보관 중 · 동기화 재시도 필요');
    } finally { busy = false; }
  }
  function sessionChanged(session) {
    const id = session?.user.id;
    if (owner === id) return;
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
    state('로그인 중');
    try {
      const {error,data:auth} = await client.auth.signInWithPassword({
        email:$('cloudEmail').value.trim(), password:$('cloudPassword').value
      });
      if (error) return state('로그인 실패 · 이메일과 비밀번호 확인');
      sessionChanged(auth.session);
    } catch { state('로그인 연결 실패'); }
    finally { $('cloudPassword').value = ''; }
  };
  $('logout').onclick = async () => {
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) state('연결 해제 실패 · 다시 시도하세요');
  };
  $('syncNow').onclick = () => sync();
  $('bothBackups').onclick = () => {
    if (!conflict || conflict.snapshot !== diskSnapshot) return schedule();
    const url = URL.createObjectURL(new Blob([JSON.stringify({device:data,cloud:conflict.notebook})],{type:'application/json'}));
    const a = document.createElement('a');
    a.href=url; a.download='GymNote-'+today()+'.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  $('useServer').onclick = () => { if (conflict && confirm('기기 기록을 클라우드 기록으로 교체할까요?')) return sync('pull'); };
  $('useLocal').onclick = () => { if (conflict && confirm('클라우드 기록을 이 기기 기록으로 교체할까요?')) return sync('push'); };
  window.addEventListener('online',schedule);
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) schedule(); });
})();
