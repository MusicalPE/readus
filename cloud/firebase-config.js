// 리더스 2 파이어베이스 설정 (공개해도 되는 값 — 보안은 규칙이 지킴)
export const firebaseConfig = {
  apiKey: "",
  authDomain: "readus-pe.firebaseapp.com",
  projectId: "readus-pe",
  storageBucket: "readus-pe.firebasestorage.app",
  messagingSenderId: "",
  appId: ""
};

// 학교 찾기 웹앱 (점퍼스 저장소의 SchoolSearch.gs — 나이스 학교기본정보를 대신 물어봐 줌). 학교 이름·주소처럼 공개된 정보만 다룸
export const SCHOOL_SEARCH_URL = 'https://script.google.com/macros/s/AKfycbyiKhTxLUlJqyXQ9r1sgYII-9vrUCIt1AMYiZvT-E7nsDaUkomuLxh8P03pabcnqRdS9g/exec';
