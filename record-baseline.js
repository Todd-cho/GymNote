// Attached workout export, 2026-12-09. Independent all-time maxima; never cleared by browser storage.
const RECORD_BASELINE = [
  {
    "exercise": "덤벨 레터럴 레이즈",
    "category": "어깨",
    "weight": 6.0,
    "reps": 30.0
  },
  {
    "exercise": "덤벨 로우",
    "category": "등",
    "weight": 32.0,
    "reps": 15.0
  },
  {
    "exercise": "덤벨 바이셉 컬",
    "category": "이두/전완",
    "weight": 12.0,
    "reps": 10.0
  },
  {
    "exercise": "덤벨 숄더 프레스",
    "category": "어깨",
    "weight": 24.0,
    "reps": 12.0
  },
  {
    "exercise": "덤벨 스티프 레그 데드리프트",
    "category": "하체",
    "weight": 22.0,
    "reps": 10.0
  },
  {
    "exercise": "데드리프트",
    "category": "하체",
    "weight": 100.0,
    "reps": 6.0
  },
  {
    "exercise": "디클라인 체스트 프레스 머신",
    "category": "가슴",
    "weight": 70.0,
    "reps": 11.0
  },
  {
    "exercise": "디클라인 풀오버",
    "category": "가슴",
    "weight": 16.0,
    "reps": 20.0
  },
  {
    "exercise": "딥스",
    "category": "가슴",
    "weight": 2025.0,
    "reps": 13.0
  },
  {
    "exercise": "라잉 바벨 트라이셉 익스텐션",
    "category": "삼두근",
    "weight": 20.0,
    "reps": 15.0
  },
  {
    "exercise": "랫 풀다운 뉴트럴 그립",
    "category": "등",
    "weight": 40.0,
    "reps": 12.0
  },
  {
    "exercise": "랫 풀다운 와이드 그립",
    "category": "등",
    "weight": 20.0,
    "reps": 12.0
  },
  {
    "exercise": "랫 풀다운 중간 그립",
    "category": "등",
    "weight": 50.0,
    "reps": 15.0
  },
  {
    "exercise": "레그 레이즈",
    "category": "직접 입력",
    "weight": 0.0,
    "reps": 12.0
  },
  {
    "exercise": "레그 익스텐션",
    "category": "하체",
    "weight": 55.0,
    "reps": 30.0
  },
  {
    "exercise": "레그 컬",
    "category": "하체",
    "weight": 45.0,
    "reps": 15.0
  },
  {
    "exercise": "로우 로우",
    "category": "등",
    "weight": 25.0,
    "reps": 15.0
  },
  {
    "exercise": "롱풀",
    "category": "등",
    "weight": 77.0,
    "reps": 11.0
  },
  {
    "exercise": "리버스 펙덱 플라이",
    "category": "어깨",
    "weight": 52.5,
    "reps": 20.0
  },
  {
    "exercise": "맥그립 랫풀다운",
    "category": "직접 입력",
    "weight": 65.0,
    "reps": 10.0
  },
  {
    "exercise": "머신 레그 프레스",
    "category": "하체",
    "weight": 80.0,
    "reps": 15.0
  },
  {
    "exercise": "머신 숄더 프레스",
    "category": "어깨",
    "weight": 55.0,
    "reps": 15.0
  },
  {
    "exercise": "머신 체스트 프레스",
    "category": "가슴",
    "weight": 60.0,
    "reps": 12.0
  },
  {
    "exercise": "머신 핵스쿼트",
    "category": "하체",
    "weight": 70.0,
    "reps": 12.0
  },
  {
    "exercise": "바벨 로우",
    "category": "등",
    "weight": 22.5,
    "reps": 20.0
  },
  {
    "exercise": "바벨 바이셉 컬",
    "category": "이두/전완",
    "weight": 2.5,
    "reps": 12.0
  },
  {
    "exercise": "바벨 벤치프레스",
    "category": "직접 입력",
    "weight": 20.0,
    "reps": 10.0
  },
  {
    "exercise": "바벨 슈러그",
    "category": "등",
    "weight": 10.0,
    "reps": 15.0
  },
  {
    "exercise": "바벨 티바로우",
    "category": "등",
    "weight": 55.0,
    "reps": 15.0
  },
  {
    "exercise": "밤레레",
    "category": "직접 입력",
    "weight": 8.0,
    "reps": 22.0
  },
  {
    "exercise": "벤치 프레스",
    "category": "가슴",
    "weight": 30.0,
    "reps": 20.0
  },
  {
    "exercise": "불가리안 스플릿 스쿼트",
    "category": "하체",
    "weight": 14.0,
    "reps": 15.0
  },
  {
    "exercise": "불스스",
    "category": "직접 입력",
    "weight": 20.0,
    "reps": 10.0
  },
  {
    "exercise": "브이 스쿼트",
    "category": "하체",
    "weight": 60.0,
    "reps": 12.0
  },
  {
    "exercise": "비하인드 넥프레스 머신",
    "category": "직접 입력",
    "weight": 15.0,
    "reps": 15.0
  },
  {
    "exercise": "사레레",
    "category": "직접 입력",
    "weight": 5.0,
    "reps": 20.0
  },
  {
    "exercise": "사이드 레터럴 레이즈",
    "category": "어깨",
    "weight": 4.0,
    "reps": 22.0
  },
  {
    "exercise": "사이드 크런치",
    "category": "하체",
    "weight": 0.0,
    "reps": 20.0
  },
  {
    "exercise": "스미스 머신 바벨 로우",
    "category": "등",
    "weight": 22.5,
    "reps": 12.0
  },
  {
    "exercise": "스미스 머신 바벨 슈러그",
    "category": "등",
    "weight": 10.0,
    "reps": 12.0
  },
  {
    "exercise": "스미스 머신 비하인드 넥 프레스",
    "category": "어깨",
    "weight": 7.5,
    "reps": 15.0
  },
  {
    "exercise": "스미스 머신 숄더 프레스",
    "category": "어깨",
    "weight": 35.0,
    "reps": 30.0
  },
  {
    "exercise": "스미스 머신 스쿼트",
    "category": "하체",
    "weight": 45.0,
    "reps": 15.0
  },
  {
    "exercise": "스티프 데드리프트",
    "category": "하체",
    "weight": 40.0,
    "reps": 10.0
  },
  {
    "exercise": "시티드 로우",
    "category": "등",
    "weight": 65.0,
    "reps": 12.0
  },
  {
    "exercise": "시티드 로우 (넓은 그립)",
    "category": "등",
    "weight": 45.0,
    "reps": 12.0
  },
  {
    "exercise": "아틀란티스 숄더 프레스",
    "category": "직접 입력",
    "weight": 15.0,
    "reps": 12.0
  },
  {
    "exercise": "암 풀다운",
    "category": "등",
    "weight": 30.0,
    "reps": 15.0
  },
  {
    "exercise": "어브덕션",
    "category": "하체",
    "weight": 45.0,
    "reps": 15.0
  },
  {
    "exercise": "언더그립 맥그립 랫풀다운",
    "category": "등",
    "weight": 40.0,
    "reps": 17.0
  },
  {
    "exercise": "언더그립 풀오버",
    "category": "직접 입력",
    "weight": 45.0,
    "reps": 10.0
  },
  {
    "exercise": "언더그립 풀오버 머신",
    "category": "가슴",
    "weight": 45.0,
    "reps": 20.0
  },
  {
    "exercise": "오버헤드 프레스",
    "category": "어깨",
    "weight": 17.5,
    "reps": 10.0
  },
  {
    "exercise": "와이드 랫 풀다운 머신",
    "category": "등",
    "weight": 25.0,
    "reps": 15.0
  },
  {
    "exercise": "원암 덤벨로우",
    "category": "직접 입력",
    "weight": 28.0,
    "reps": 15.0
  },
  {
    "exercise": "윗가슴 케이블 플라이",
    "category": "가슴",
    "weight": 10.0,
    "reps": 15.0
  },
  {
    "exercise": "인클라인 덤벨 체스트 프레스",
    "category": "가슴",
    "weight": 26.0,
    "reps": 12.0
  },
  {
    "exercise": "인클라인 덤벨 체스트 플라이",
    "category": "가슴",
    "weight": 15.0,
    "reps": 8.0
  },
  {
    "exercise": "인클라인 덤벨 컬",
    "category": "직접 입력",
    "weight": 10.0,
    "reps": 15.0
  },
  {
    "exercise": "인클라인 덤벨 컬",
    "category": "이두/전완",
    "weight": 10.0,
    "reps": 12.0
  },
  {
    "exercise": "인클라인 덤벨 프리쳐컬",
    "category": "직접 입력",
    "weight": 10.0,
    "reps": 15.0
  },
  {
    "exercise": "인클라인 바벨 벤치 프레스",
    "category": "가슴",
    "weight": 20.0,
    "reps": 10.0
  },
  {
    "exercise": "인클라인 벤치 프레스 머신",
    "category": "직접 입력",
    "weight": 32.5,
    "reps": 15.0
  },
  {
    "exercise": "인클라인 사레레",
    "category": "직접 입력",
    "weight": 3.0,
    "reps": 20.0
  },
  {
    "exercise": "인클라인 스미스 머신 벤치 프레스",
    "category": "가슴",
    "weight": 20.0,
    "reps": 8.0
  },
  {
    "exercise": "인클라인 체스트 플라이 머신",
    "category": "가슴",
    "weight": 20.0,
    "reps": 16.0
  },
  {
    "exercise": "인클라인 프레스 머신",
    "category": "가슴",
    "weight": 32.5,
    "reps": 12.0
  },
  {
    "exercise": "천국의 계단",
    "category": "직접 입력",
    "weight": 4.0,
    "reps": 10.0
  },
  {
    "exercise": "체스트 서포티드 덤벨 로우",
    "category": "등",
    "weight": 10.0,
    "reps": 12.0
  },
  {
    "exercise": "체스트 서포티드 티바 로우",
    "category": "등",
    "weight": 57.5,
    "reps": 23.0
  },
  {
    "exercise": "케이블 뉴트럴 다운",
    "category": "직접 입력",
    "weight": 25.0,
    "reps": 12.0
  },
  {
    "exercise": "케이블 레터럴 레이즈",
    "category": "어깨",
    "weight": 7.0,
    "reps": 20.0
  },
  {
    "exercise": "케이블 로프 삼두",
    "category": "직접 입력",
    "weight": 35.0,
    "reps": 12.0
  },
  {
    "exercise": "케이블 리버스 플라이",
    "category": "어깨",
    "weight": 10.0,
    "reps": 30.0
  },
  {
    "exercise": "케이블 바이셉 컬",
    "category": "이두/전완",
    "weight": 20.0,
    "reps": 12.0
  },
  {
    "exercise": "케이블 베이지안 컬",
    "category": "직접 입력",
    "weight": 15.0,
    "reps": 10.0
  },
  {
    "exercise": "케이블 업라이트 로우",
    "category": "직접 입력",
    "weight": 40.0,
    "reps": 15.0
  },
  {
    "exercise": "케이블 오버헤드 트라이셉 익스텐션",
    "category": "삼두근",
    "weight": 35.0,
    "reps": 15.0
  },
  {
    "exercise": "케이블 이지바 삼두",
    "category": "직접 입력",
    "weight": 40.0,
    "reps": 8.0
  },
  {
    "exercise": "케이블 체스트 플라이",
    "category": "가슴",
    "weight": 37.5,
    "reps": 25.0
  },
  {
    "exercise": "케이블 트라이셉 익스텐션",
    "category": "삼두근",
    "weight": 35.0,
    "reps": 12.0
  },
  {
    "exercise": "케이블 트라이셉 푸시다운",
    "category": "삼두근",
    "weight": 45.0,
    "reps": 10.0
  },
  {
    "exercise": "케이블 프론트 레이즈",
    "category": "어깨",
    "weight": 20.0,
    "reps": 50.0
  },
  {
    "exercise": "케이블 해머 바이셉 컬",
    "category": "직접 입력",
    "weight": 40.0,
    "reps": 12.0
  },
  {
    "exercise": "케이블 헤머컬",
    "category": "이두/전완",
    "weight": 40.0,
    "reps": 15.0
  },
  {
    "exercise": "크런치",
    "category": "하체",
    "weight": 50.0,
    "reps": 15.0
  },
  {
    "exercise": "클로즈 그립 랫풋다운",
    "category": "직접 입력",
    "weight": 1.0,
    "reps": 4.0
  },
  {
    "exercise": "토로우",
    "category": "직접 입력",
    "weight": 25.0,
    "reps": 8.0
  },
  {
    "exercise": "토처 시티드로우",
    "category": "등",
    "weight": 97.0,
    "reps": 12.0
  },
  {
    "exercise": "토처 핵프레스",
    "category": "직접 입력",
    "weight": 40.0,
    "reps": 12.0
  },
  {
    "exercise": "투암 하이로우",
    "category": "등",
    "weight": 25.0,
    "reps": 12.0
  },
  {
    "exercise": "티바 로우",
    "category": "등",
    "weight": 50.0,
    "reps": 6.0
  },
  {
    "exercise": "파나타 서클 로우",
    "category": "가슴",
    "weight": 50.0,
    "reps": 10.0
  },
  {
    "exercise": "펜들레이 로우",
    "category": "직접 입력",
    "weight": 15.0,
    "reps": 8.0
  },
  {
    "exercise": "풀업",
    "category": "직접 입력",
    "weight": 35.0,
    "reps": 12.0
  },
  {
    "exercise": "풀업 오버 그립",
    "category": "등",
    "weight": 25.0,
    "reps": 12.0
  },
  {
    "exercise": "프리처컬",
    "category": "이두/전완",
    "weight": 8.0,
    "reps": 15.0
  },
  {
    "exercise": "하이 로우",
    "category": "등",
    "weight": 40.0,
    "reps": 15.0
  },
  {
    "exercise": "해머컬",
    "category": "이두/전완",
    "weight": 14.0,
    "reps": 10.0
  },
  {
    "exercise": "행잉 레그 레이즈",
    "category": "하체",
    "weight": 0.0,
    "reps": 13.0
  },
  {
    "exercise": "후면 레이즈",
    "category": "등",
    "weight": 16.0,
    "reps": 15.0
  },
  {
    "exercise": "힙 쓰러스트",
    "category": "하체",
    "weight": 30.0,
    "reps": 12.0
  },
  {
    "exercise": "힙 어브덕션",
    "category": "하체",
    "weight": 37.5,
    "reps": 15.0
  }
];
