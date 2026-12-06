# AI 항해단 교육 자료

AI 항해단(해양경찰 교육생 AI 동아리) 정기 교육의 차시별 자료 사이트입니다.

- 사이트: https://jlim01.github.io/coast_guard_ai-team/
- 2차시 실습 결과물(웹 오목 게임): https://github.com/Jlim01/coast_guard_project1

## 구조

```
index.html, assets/      사이트 화면 (GitHub Pages가 그대로 서비스)
lessons/<차시>/page.md   차시 페이지 (맨 위 title · date · summary)
lessons/<차시>/files/    내려받기 자료
lessons/<차시>/*.md      하위 페이지
lessons/lessons.json     사이드바·목록용 차시 목록
editor-key.json          편집용 GitHub 키 (편집 비밀번호로 암호화됨)
```

## 편집

운영진은 사이트에서 바로 편집합니다. 페이지의 **편집** 또는 사이드바의 **새 페이지**를 누르고 편집 비밀번호를 입력하면,
본문 편집·파일 첨부·페이지 삭제를 할 수 있고 **저장**하면 이 저장소에 커밋 하나로 반영됩니다(1~2분 뒤 사이트에 보임).

처음 한 번은 **편집 설정**에서 GitHub 키(fine-grained token, 이 저장소만, Contents: Read and write)를 등록해야 합니다.
키는 편집 비밀번호로 암호화되어 `editor-key.json`에만 저장됩니다.
