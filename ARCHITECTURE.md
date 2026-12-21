# 짐노트 개발자 인수인계 문서

작성 기준: 2026-10-07, 이번 작업의 로컬 소스 기준. 운영 사이트에 대한 배포 확인 문서가 아니다.

## 1. 제품과 현재 범위

짐노트는 운동 이름을 직접 입력하거나 검색해 선택하고, 세트별 중량·횟수·메모를 기록하는 개인용 브라우저 앱이다. 루틴은 운동 목록을 재사용하기 위한 템플릿이다. 운동 기록은 최종 저장한 세션의 스냅샷이다.

화면은 운동 메모 / 루틴 만들기 / 운동 기록 3개다. 그래프, 월간 달력, 로그인, 회원 관리, 서버 동기화, 세트 완료 체크, RIR은 없다. 날짜 입력은 현재 작성할 기록 날짜를 선택하기 위한 컨트롤이다.

이번 변경:

- 부분 이름 자동완성: 예를 들어 `와이드` → 저장된 이름 중 해당 문자열을 포함한 후보.
- `이 운동 저장`: 해당 종목의 세트와 메모를 중간 저장. 목록에 유지.
- `최종 저장`: 화면의 모든 운동을 한 세션으로 확정하고 현재 목록을 비움.
- `운동 기록`: 확정된 세션을 날짜/저장 시각 역순으로 표시. 펼쳐서 세트와 메모 확인.

## 2. 기술 구성

| 항목 | 현재 구현 |
|---|---|
| 프런트엔드 | HTML, CSS, Vanilla JavaScript |
| 앱 구조 | 단일 HTML 문서, hidden 속성으로 화면 전환 |
| UI 상태 | app.js의 전역 lexical 변수와 일반 객체 |
| 데이터 저장 | 브라우저 localStorage의 JSON 문자열 |
| 백엔드 | 없음 |
| 서버 DB | 없음: PostgreSQL/MySQL/SQLite/Firebase 등을 사용하지 않음 |
| API | 자체 HTTP API 호출 없음 |
| 빌드 | 번들러/트랜스파일러/패키지 설치 불필요 |
| 로컬 서버 | Python http.server로 정적 파일만 제공 |
| 테스트 | Node.js 내장 node:test, assert, vm |
| PDF | HTML 인쇄 전용 영역과 window.print() |
| 텍스트 내보내기 | Blob + object URL + download 링크 |
| 앱 설치 표현 | manifest.webmanifest, 아이콘, standalone 표시 |
| 오프라인 실행 보장 | 없음: Service Worker/명시적 오프라인 캐시 미구현 |

`manifest.webmanifest`가 있다고 해서 네이티브 앱, 백그라운드 동기화, 오프라인 캐시가 구현된 것은 아니다. 웹 페이지를 앱처럼 표시하는 설정이다.

## 3. 파일별 책임

| 파일 | 역할 |
|---|---|
| index.html | 세 화면의 뼈대, 폼, 저장/내보내기 대화상자, 인쇄 영역 |
| styles.css | 반응형 UI, 초록·민트 테마, 자동완성/기록 카드, 인쇄 스타일 |
| catalog.js | 부위별 기본 운동 이름 사전(defaultExercises) |
| app.js | 초기 로드/이관, 상태 관리, 렌더링, 이벤트, 저장, 검색, 타이머, 내보내기 |
| app.test.cjs | 저장·이관·검색·보안 이스케이프·타이머 회귀 테스트 |
| manifest.webmanifest | 앱 이름, 시작 URL, 표시 모드, 아이콘 |
| README.md | 실행 방법과 사용자 기능 요약 |
| ARCHITECTURE.md | 본 문서 |
| history-preview.png | 로컬 테스트 예시 기록 화면. 제품 런타임 자산 아님 |

index.html은 catalog.js를 먼저, app.js를 다음에 로드한다. ES module/import 기반 구조가 아니므로 app.js는 먼저 선언된 defaultExercises를 참조한다.

## 4. 시스템 경계

```mermaid
flowchart LR
  Server[정적 파일 서버] --> HTML[index.html / styles.css]
  Server --> JS[catalog.js / app.js]
  User[사용자] --> DOM[브라우저 화면과 이벤트]
  DOM <--> State[메모리: draft / data / UI 상태]
  State --> Save[persist: 검증 후 JSON 쓰기]
  Save <--> LS[(브라우저 localStorage)]
  State --> History[운동 기록 화면]
  State --> Export[인쇄 HTML / 텍스트 파일]
```

정적 서버는 파일만 전달한다. 사용자가 중량이나 메모를 입력할 때 서버로 전송하는 코드가 없다. Git 저장소에 운동 데이터가 저장되는 것도 아니다. 데이터는 접속한 기기·브라우저의 사이트별 저장소에 있다.

## 5. 저장 키와 데이터 모델

현재 저장 키는 `gymnote-notebook-v5`이다. 이전 키에서는 루틴, 운동 목록, 중간 저장만 가져온다. 아래의 기존 기록 이관 설명은 초기화 이전 버전에 해당한다.

현재 키는 호환성을 위해 `gymnote-notebook-v3`를 유지한다. 키 이름의 v3와 내부 스키마 버전은 별개이며 현재 `version: 4`다. 아주 오래된 키는 `plain-lift-log-v2`다.

```ts
interface Store {
  version: 4;
  routines: Routine[];
  exercises: Record<string, string[]>; // 부위 -> 운동 이름들
  workouts: Workout[];                // 최종 기록의 기준 데이터
  pendingByDate: Record<string, Draft>; // 종목별 중간 저장
  logs: FlatSetLog[];                 // 기존 호환 및 검색용 평탄화 기록
  days: Record<string, Draft>;         // 이전 버전 원본 보존용; 신규 기록 안 씀
  legacyActiveSets?: Record<string, unknown>; // 옛 입력 중 데이터 보존용
}
interface Draft {
  note: string; // 이전 하루 메모 호환. 신규 하루 메모 입력 UI는 없음
  exercises: ExerciseEntry[];
}
interface ExerciseEntry {
  id: string;
  category: string;
  exercise: string;
  note: string; // 이전 운동 단위 메모 호환
  sets: SetEntry[];
}
interface SetEntry {
  id: string;
  weight: string; // 입력 UI 상태: "40", "0", ""
  reps: string;   // 입력 UI 상태: "12", ""
  note: string;
}
interface Workout extends Draft {
  id: string;
  date: string;                 // 선택한 운동 날짜 YYYY-MM-DD
  completedAt: string | null;    // 새 기록은 UTC ISO 시각
  imported?: boolean;            // 이전 기록 이관 표시
}
interface Routine {
  id: string;
  title: string;
  exerciseItems: Array<{category: string; exercise: string}>;
  // 기존 createdAt 등 부가 필드는 보존 가능
}
interface FlatSetLog {
  id: string;
  sourceSetId?: string;
  workoutId?: string;
  notebook?: boolean;
  date: string;
  category: string;
  exercise: string;
  setOrder: number;
  weight: number | null; // 빈 중량은 null, 0kg와 구분
  reps: number;
  note: string;
  createdAt: string;
  // 구버전 routineId 등 필드가 존재할 수 있음
}
```

예를 들어 오늘 벤치프레스 40kg 12회 1세트를 종목 저장하면 `pendingByDate[오늘].exercises`에 저장된다. 최종 저장하면 새 Workout ID를 만들고 exercises 스냅샷을 workouts에 추가한 뒤 그 날짜의 pending을 삭제한다. 이 변경은 같은 JSON 문서에 함께 반영된다.

`workouts`가 기록 화면과 내보내기, 최고 중량의 기준이다. `logs`는 과거 호환성과 운동명 탐색에 남겨두었고 최종 저장 때 함께 추가된다. SQL 테이블도 인덱스도 아니며, 데이터가 일부 중복되는 현재 구조다. 후속 리팩터링에서는 logs를 workouts에서 파생하거나 별도 인덱스로 재구축하는 설계가 가능하다.

## 6. 메모리 상태와 저장된 상태의 차이

- `data`: 마지막 성공 저장 내용을 기반으로 한 앱 데이터. 사전 편집은 일부 메모리 변경도 포함할 수 있다.
- `draft`: 현재 날짜의 입력 복사본. 타이핑할 때 이 객체를 수정한다.
- `diskSnapshot`: 마지막으로 읽거나 성공적으로 쓴 JSON 원문.
- `dirty`: 현재 draft와 해당 날짜의 저장된 pending이 다른지 나타내는 상태.
- `routineDraft`: 편집 중인 루틴 복사본. 저장 전에는 기존 루틴을 바꾸지 않는다.
- `expandedExercises`: 접고 펼친 운동 ID 집합. 저장 데이터 아님.
- `suggestions`, `activeSuggestion`: 현재 자동완성 후보 및 키보드 선택 위치.
- `timerEndAt`, `timerInterval`: 타이머 런타임 상태. 새로고침 시 복원되지 않는다.

일반 입력에는 자동 저장이 없다. 중간 저장 버튼이나 최종 저장 버튼을 누르기 전에는 메모리에만 존재한다. 저장하지 않은 변경 사항과 편집 중 루틴이 있으면 beforeunload 경고를 요청하지만, 브라우저/모바일 OS가 모든 종료 상황에서 이를 보장하지는 않는다.

## 7. 서비스 흐름

### 7.1 초기 진입

1. 현재 키를 읽어 JSON.parse.
2. 현재 키가 없으면 옛 키를 읽음. 둘 다 없으면 빈 데이터 생성.
3. 기본 최상위 형태를 확인. 실패하면 쓰기 차단과 오류 메시지.
4. 기본 사전과 저장된 운동 사전을 합침.
5. migrateData로 v4 구조 확보.
6. 브라우저 로컬 날짜를 선택. 해당 날짜 pending을 draft로 복사.
7. 운동 메모·루틴·기록 화면 렌더링 및 이벤트 연결.

### 7.2 자동완성

1. 운동 이름 input/focus → renderSuggestions.
2. exerciseSuggestions가 공백 제거·소문자화한 검색어를 생성.
3. 기존 logs, 완료 workouts, 저장된 pending, 루틴, 운동 사전을 합쳐 검색.
4. 포함 검색 후 정규화한 이름 기준 중복 제거.
5. 검색어로 시작하는 이름 우선, 이후 한국어 이름순. 최대 12개.
6. 후보 클릭 또는 방향키/Enter로 선택. Escape·바깥 클릭·포커스 이탈로 닫음.
7. 기존 addNamedExercise 경로로 입력 목록에 추가. 없는 이름은 직접 추가 가능.

서버 검색, AI 추천, 오타 교정, 초성 검색, 퍼지 검색은 아니다. 예를 들어 띄어쓰기 차이는 무시하지만 오타까지 보정하지 않는다. 동일한 이름을 여러 부위에 사용하면 이름 기준으로 후보가 합쳐지는 현재 제약이 있다. 이후 exerciseId를 도입하면 구분을 명확히 할 수 있다.

### 7.3 종목 저장

1. 클릭한 카드의 index로 draft의 해당 운동을 선택.
2. 그 종목의 세트만 검증. 다른 운동의 잘못된 입력은 이 저장을 막지 않는다.
3. data를 깊은 복사해 next 생성.
4. pendingByDate[date]에서 운동 ID가 같으면 교체, 없으면 추가.
5. 운동 이름을 사전에 등록.
6. persist(next).
7. 성공하면 화면 유지, 변경 상태 재계산, 확인 팝업.

다른 운동의 미저장 입력을 몰래 저장하지 않는다. 다른 운동에 저장 전 변경이 있으면 dirty는 유지된다. 저장 순서와 화면 순서 차이 때문에 dirty가 보수적으로 남을 수 있다. 중간 저장은 완료 세션이 아니므로 기록 탭/PDF에는 나타나지 않는다.

### 7.4 최종 저장

1. 빈 목록이면 중단. 모든 세트를 검증.
2. 현재 draft 전체를 새 Workout에 복사. 이전 종목 저장 후 수정한 최신 입력도 포함.
3. workouts에 append. 날짜로 기존 세션을 덮어쓰지 않음.
4. 횟수가 입력된 세트를 logs에 평탄화하여 추가.
5. 해당 날짜 pending 삭제 및 사전 업데이트.
6. JSON 전체를 persist.
7. 성공한 경우에만 draft와 펼침 상태를 비움.
8. 기록 화면 갱신, 저장 확인 팝업.

같은 날짜에 오전/저녁 운동을 따로 최종 저장하면 두 세션이 남는다. 저장 직후 버튼을 다시 누르면 빈 목록 검증에 걸려 빈 세션이 추가되지 않는다. 서버식 idempotency key를 구현한 것은 아니다.

### 7.5 기록 조회

운동 기록 탭은 workouts를 복사해 운동 날짜 내림차순, 같은 날짜는 저장 시각 내림차순, 시각까지 같으면 나중에 추가된 순서로 정렬한다. stack이라는 사용감은 최신 카드가 위로 쌓이는 목록으로 구현했다. pop으로 삭제하는 자료구조 API는 없다.

날짜 카드를 펼치면 운동별 세트, 중량, 횟수, 메모가 보인다. 이번 범위의 완료 기록은 읽기 전용이다. 최종 저장한 과거 기록 수정/삭제 UI, 페이지네이션, 기록 검색은 없다. 날짜 선택은 과거 기록 편집이 아니라 해당 날짜에 추가 세션을 작성하거나 중간 저장을 이어 쓰는 기능이다.

### 7.6 루틴

루틴은 운동의 category/name 목록만 저장한다. 중량이나 횟수 처방은 저장하지 않는다. 루틴 선택 시 현재 draft에 없는 이름의 운동을 빈 1세트로 추가하고 운동 메모 화면으로 이동한다. 중복은 정규화한 이름 기준으로 방지한다. 루틴 삭제는 완료 운동 기록을 삭제하지 않는다.

## 8. 입력 규칙

- 기본 1세트. 최소 세트 수 강제 없음. 0세트와 메모만 있는 운동도 저장 가능.
- 횟수만 입력 가능. 중량은 빈 문자열로 보존, 평탄화 로그에서는 null.
- 중량 입력 시 유한한 0 이상의 숫자. 0kg와 미입력은 다른 값.
- 횟수는 1 이상의 정수.
- 중량만 입력하고 횟수는 비워두면 저장 차단.
- 중량·횟수가 둘 다 비어 있으면 메모 세트로 허용.
- 세트 메모는 문자열 그대로 보존하며 출력할 때 HTML 이스케이프.
- placeholder로 표시한 이전 중량은 실제 값으로 저장하지 않음.

새로 완료한 기록에서 공백을 제거한 운동명으로 최고 중량을 찾고, 그 중량에서 수행한 가장 많은 횟수를 함께 표시한다.

## 9. 저장 안전장치와 한계

persist의 순서:

```text
쓰기 차단 여부 확인
→ localStorage 현재 원문과 diskSnapshot 비교
→ next를 JSON.stringify
→ localStorage.setItem
→ 즉시 getItem으로 동일 문자열인지 확인
→ 성공하면 data/diskSnapshot 교체
```

QuotaExceededError, 브라우저 저장 금지, 읽기 실패 등은 catch되어 실패 팝업으로 나타난다. 실패 시 입력 목록을 비우지 않는다. 다른 탭이 저장한 흔적이 있으면 덮어쓰기를 중단한다.

다만 이것은 서버 트랜잭션이나 엄격한 원자적 compare-and-swap이 아니다. 여러 탭의 읽기-쓰기 사이 경합은 완전히 해결하지 못한다. 탭 간 자동 병합, Web Locks, IndexedDB 트랜잭션, 서버 revision 제어는 미구현이다. 즉시 다시 읽었다는 것은 해당 브라우저 저장소에 기록되었음을 확인한 것이지 클라우드 백업이나 영구 디스크 보장을 의미하지 않는다.

localStorage는 origin 단위다. `http://localhost:8000`, `http://127.0.0.1:8000`, 운영 HTTPS 주소는 별개 저장소다. 브라우저 프로필, 기기, 시크릿 모드가 달라도 기록이 공유되지 않는다. 기록은 사용자가 브라우저 데이터를 삭제하면 사라질 수 있다. 앱 자체 암호화/로그인/자동 백업은 없다.

## 10. 기존 데이터 이관

- 기존 v3 days의 날짜별 스냅샷은 완료 Workout으로 이관한다. 입력 화면에는 재등장하지 않고 기록 탭에서 확인한다.
- 대응되는 notebook 로그는 이미 해당 날짜 스냅샷에 포함되므로 두 번째 세션으로 만들지 않는다.
- 그 외 옛 logs는 날짜+routineId 기준으로 묶고 종목별 세트로 변환한다.
- 과거 데이터에 정확한 세션 종료 시각이 없으면 추정하지 않는다. completedAt=null, imported=true, UI는 ‘이전 버전 기록’으로 표시한다.
- 원래 v2 키는 수정하지 않는다. v3의 days와 legacyActiveSets는 원본 보존 필드로 유지한다.
- 이관은 최초 로드 시 메모리에서 수행되며 다음 성공 저장에 포함된다. version 4 이후에는 재이관하지 않는다.
- 구버전 activeSets는 원본만 보존하고 완료 기록으로 자동 승격하지 않는다.

최상위와 v4 핵심 필드의 검증은 있으나 모든 중첩 필드에 대한 완전한 스키마 검증 라이브러리는 없다. 임의로 손상된 과거 데이터 전체를 자동 복구하는 도구도 없다. 개발자는 실제 사용자 데이터 변경 전 원본 JSON을 별도로 보관하고 이관 회귀 테스트를 유지하는 것이 좋다.

## 11. 내보내기

report()는 완료 workouts를 종목별로 모아 HTML과 텍스트를 만든다. 세트 중량·횟수·세트 메모, 기존 운동/하루 메모, 저장 시각을 포함한다. 빈 숫자의 메모 세트는 별도 메모 문장으로 내보낸다. 같은 날짜 여러 세션은 저장 시각으로 구분할 수 있다.

PDF는 별도 PDF 라이브러리나 API가 아니다. #printReport에 HTML을 넣고 window.print()를 호출한다. @media print에서 앱 UI를 숨기고 표만 표시한다. 사용자가 운영체제 인쇄 창에서 PDF 저장을 선택한다. 따라서 직접 PDF 다운로드, 파일 경로 제어, 최종 PDF 생성 성공 감지는 하지 않는다.

텍스트는 UTF-8 BOM을 넣은 Blob을 만들고 object URL로 다운로드한다. 잠시 뒤 URL을 해제한다. 내보내기는 다른 AI 서비스에 자동 업로드하지 않는다. 사용자가 ChatGPT 등에 직접 첨부한다. 현재 내보내기는 사람/AI가 읽는 문서이며 앱으로 되가져오는 복원용 JSON 백업 기능은 아니다.

## 12. 타이머와 UI 구현

타이머는 시작 시 Date.now()+설정 초를 timerEndAt에 저장한다. 250ms 간격으로 남은 시간 = 종료 시각 - 현재 시각을 계산한다. 콜백 횟수를 세는 방식이 아니어서 백그라운드 지연 뒤에도 다시 계산할 수 있다. visibilitychange에서도 갱신한다. 시스템 시간 변경에는 영향을 받을 수 있다. 새로고침을 넘어 지속하는 타이머, 시스템 알림, 진동, 소리 기능은 없다.

운동 카드와 기록 카드는 네이티브 details/summary를 사용한다. 폼 입력은 이벤트 위임으로 처리하며 배열 인덱스와 data-field로 대상을 찾는다. 일부 변경 후 innerHTML로 목록을 재생성하므로 입력 DOM/커서가 새로 생성될 수 있다. 세트 입력 자체는 전체 렌더링 대신 draft만 수정한다.

자동완성은 combobox/listbox/option ARIA 속성과 키보드 이동을 갖는다. confirm/message는 브라우저 confirm 및 native dialog를 사용한다. 동적으로 넣는 사용자 문자열은 escapeHtml을 거친다. 이것이 CSP나 전체 보안 감사의 대체는 아니며 CDN/외부 스크립트도 현재 사용하지 않는다.

## 13. 실행 및 검증

```powershell
python -m http.server 8000 --bind 127.0.0.1
node --check app.js
node --test app.test.cjs
```

브라우저 접속: http://localhost:8000 (기존 기록이 이 주소에 있다면 주소 유지).

Node는 테스트 용도이며 사용자 브라우저 런타임이나 백엔드가 아니다. 테스트는 vm에서 실제 app.js를 실행하고 DOM/localStorage를 모킹한다. 저장 성공/실패, 종목만 저장, 전체 확정, 반복 저장, 같은 날짜 여러 세션, 횟수만 저장, 메모만 저장, 기존 데이터 이관, 검색, 문자열 이스케이프, 타이머를 검증한다. DOM 모킹 테스트만으로 레이아웃이나 모든 실제 브라우저 동작이 검증되는 것은 아니다.

별도 실제 브라우저 확인: 와이드 검색 → 방향키/Enter 선택 → 40kg/12회/메모 입력 → 종목 저장 → 새로고침 복원 → 최종 저장 → 입력 목록 비워짐 → 기록 탭에서 값 확인. 테스트 데이터는 127.0.0.1 주소의 별도 저장소에서 생성했다.

## 14. 성능과 확장 시 주의점

현재 앱은 소규모 개인 기록에 맞는 단순 구조다. 저장할 때 전체 JSON을 복사/직렬화해 동기 쓰기한다. 검색 시 여러 배열을 합쳐 선형 탐색하고, 기록 탭은 전체 세션을 정렬·렌더링한다. 최고 중량도 카드마다 세션을 탐색한다. 데이터가 크게 늘면 저장 지연, 렌더링 지연, 용량 문제가 생길 수 있다. 현 단계에는 페이지네이션·가상 목록·검색 인덱스가 없다.

규모가 커질 때 권장 순서(미구현 제안):

1. 저장/이관/도메인 검증/렌더러를 모듈로 분리하고 타입과 중첩 스키마 검증 추가.
2. exerciseId를 도입해 이름 변경과 동명이종목을 안정적으로 처리.
3. 로컬 지속 저장을 IndexedDB로 바꾸고 트랜잭션, JSON 백업/복원, 기록 페이지네이션 추가.
4. 여러 기기 사용이 필요해지면 인증+API+서버 DB 도입.
5. 오프라인 수정 동기화 정책, 충돌 처리, revision, idempotency를 설계.

서버 DB를 도입한다면 users / exercises / routines / routine_exercises / workouts / workout_exercises / workout_sets 같은 관계형 모델을 고려할 수 있다. workouts.user_id 및 각 하위 레코드의 소유권 검증, API 인증, 접근 제어, 백업/복구가 함께 필요하다. 이 테이블이나 서버는 현재 존재하지 않는다.

## 15. 개발자에게 전달할 짧은 설명

“짐노트는 빌드 없는 Vanilla JS 단일 페이지 운동 기록 앱입니다. 서버 DB나 로그인 없이 localStorage의 하나의 JSON 문서로 동작합니다. 입력 중 상태는 draft, 종목 중간 저장은 pendingByDate, 최종 기록은 workouts로 구분합니다. 최종 저장은 세션 append와 해당 날짜 pending 삭제를 같은 JSON 쓰기에 포함한 뒤 성공했을 때만 화면을 비웁니다. 기존 v2/v3 데이터는 보존하면서 v4로 이관합니다. 자동완성은 저장된 운동명들의 부분 문자열 검색이며 기록 화면과 PDF/텍스트 내보내기는 완료 세션을 읽습니다. 현재는 개인·단일 브라우저 사용에 맞춰져 있고, 다중 기기 동기화에는 별도 인증/API/DB 설계가 필요합니다.”
