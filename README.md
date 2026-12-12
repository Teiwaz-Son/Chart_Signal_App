# 코인 4시간봉 반전 차트

바이낸스 공개 시세로 4시간봉 추세 반전 신호를 보여주는 차트예요. 휴대폰 홈 화면에 설치해서 앱처럼 쓸 수 있어요.

## 휴대폰에 설치하기

앱 주소를 휴대폰 브라우저로 연 다음:

- **아이폰**: Safari로 열기 → 아래쪽 공유 버튼(네모에 위 화살표) → **홈 화면에 추가**
- **안드로이드**: Chrome으로 열기 → 오른쪽 위 점 세 개 → **홈 화면에 추가** 또는 **앱 설치**

## 파일 구성

- `index.html` 차트 본체
- `manifest.webmanifest` 앱 이름·아이콘 정보
- `sw.js` 인터넷이 끊겨도 앱 화면이 열리게 해 주는 파일 (시세는 항상 새로 받음)
- `icons/` 앱 아이콘
- `vendor/` 차트 라이브러리 [lightweight-charts](https://github.com/tradingview/lightweight-charts) 4.1.3 (Apache-2.0)
