---
title: 바이브코딩 개발 환경 구축 및 실습
date: 2026-12-05
summary: Claude Code와 대화만으로 웹 오목 게임을 기획·개발하고 Render에 배포한 과정을 따라갑니다.
---

Claude Code와 대화만으로 웹 오목 게임을 기획하고, 개발하고, 인터넷에 배포했습니다. 게임을 직접 두어 보고, 어떤 프롬프트로 만들었는지 확인해 보세요.

## 바로가기

https://omok-g10k.onrender.com

https://github.com/Jlim01/coast_guard_project1

> 게임 서버는 무료 요금제라 15분 이상 접속이 없으면 잠듭니다. 처음 열 때 30초~1분 정도 걸릴 수 있습니다.

## 수업 자료

[사용 기술 소개 (PPTX)](files/tech-intro.pptx)

[사용 기술 소개 (PDF)](files/tech-intro.pdf)

[웹 오목 게임 개발기 (PPTX)](files/omok-devlog.pptx)

[웹 오목 게임 개발기 (PDF)](files/omok-devlog.pdf)

## 수업 영상

https://www.youtube.com/watch?v=U-TxMxyqWLI

## 프롬프트 기록

[오목 게임 프롬프트 기록](prompts.md)

## 진행 흐름

1. **기술 선정** — 배포 방식(Render), 언어(Node.js + TypeScript), 매칭(방 코드), 규칙(자유룰 + 렌주룰)을 대화로 결정
2. **개발** — 로컬 2인 · AI 대결 · 온라인 대전 1차 구현, Node.js 설치와 실행 환경 정리
3. **배포** — GitHub에 push하고 Render로 인터넷에 공개
4. **렌주룰** — 흑의 33 · 44 · 장목 금수와 ✕ 표시
5. **E2E 테스트** — Playwright로 배포 사이트를 실제 브라우저에서 검증
