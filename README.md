# 오사카 겨울 가족여행

초등학교 1학년과 떠나는 오사카 3박 4일 가이드. 홈 달력에서 날짜를 고르면 요약을 볼 수 있고, 공통 메뉴에서 상세 일정·교통·준비·캐릭터 가게 페이지로 이동합니다.

## 로컬에서 열기

```sh
python3 -m http.server 8000 --directory docs
```

브라우저에서 http://localhost:8000 을 엽니다. 빌드나 패키지 설치가 필요 없습니다. 체크리스트 상태는 사용 중인 브라우저에 저장됩니다.

## GitHub Pages

저장소 **Settings → Pages**에서 **Deploy from a branch**, **main**, **/docs**를 선택합니다. `docs/.nojekyll`로 정적 파일을 그대로 배포합니다. 사이트 파일은 프로젝트 URL 아래에서도 작동하도록 상대 경로를 사용합니다.
