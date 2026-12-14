# 자동매매 봇 (바이낸스 선물)

앱 차트와 **같은 규칙**으로 "지금 들고 있어야 할 포지션"을 계산해서, 바이낸스 선물 계좌를 그 상태에 맞춰요.
기본은 **테스트넷(데모 트레이딩)** 이고, 실제 돈 계좌는 두 군데를 함께 바꿔야만 켜져요.

## 무엇을 하나요

15분마다 한 번 점검해요 (15분봉 마감 1분 뒤).

| 상황 | 봇이 하는 일 |
|---|---|
| 새 진입 신호가 막 나옴 (기본 30분 이내) | 시장가 진입. 물량 = 1R 금액 ÷ 1R 가격폭. 거래소에 손절 주문도 함께 걸어 둠 |
| 신호가 나온 뒤 가격이 0.5R 넘게 도망감 | 이번엔 안 들어감 (추격 금지) |
| 차트에서 청산 신호 (180선 반대 이탈, 30일선 이탈 등) | 시장가 정리 + 손절 주문 취소 |
| 반대 신호 | 정리하고 반대로 진입 |
| 손절선이 움직임 | 거래소 손절 주문을 옮김 |
| 거래소 손절 주문이 체결됨 | 같은 거래에 다시 들어가지 않음 |
| 직접 연 포지션 | 건드리지 않음 |

손절 주문 위치:
- **스윙 ATR 손절**(장중에 닿으면 끝): 손절선 그대로 거래소에 걸어요.
- **단타 180선 / 스윙 30일선**(봉 종가로 판단): 차트처럼 봉 마감 때 봇이 정리하고, 거래소에는 봇이 멈췄을 때를 대비한 **비상 손절**을 손절선에서 1R 더 떨어진 곳에 걸어요.

안 하는 것: 스윙 모드의 추가 진입(피라미딩)은 아직 안 해요. 첫 진입만 따라가요.

## 설정 `server/bot.json`

| 항목 | 기본값 | 뜻 |
|---|---|---|
| `network` | `testnet` | `live`로 바꾸고 `BOT_LIVE=YES`까지 줘야 실계좌 |
| `mode` | `day` | `day` 단타 15분봉, `swing` 스윙 4시간봉 (한 계좌에 하나만) |
| `ma30` | `true` | 30일선 필터 (앱 기본과 같음) |
| `syms` | BTC·ETH·SOL | 따라갈 종목 |
| `riskUsdt` | 10 | 1R = 손절 한 번에 잃는 금액(USDT) |
| `leverage` | 3 | 레버리지. 물량은 1R로 정해지고, 레버리지는 증거금만 바꿔요 |
| `maxPositions` | 3 | 동시에 들고 있을 최대 포지션 수 (직접 연 포지션도 셈) |
| `maxEntryAgeMin` | 30 | 신호가 이보다 오래됐으면 진입 안 함 |
| `maxSlipR` | 0.5 | 가격이 신호가에서 이만큼(R) 넘게 벗어나면 진입 안 함 |
| `emergencyStopR` | 1 | 비상 손절을 손절선에서 몇 R 더 떨어뜨릴지 |
| `cfg` | `{}` | 앱 설정 페이지 값 덮어쓰기 (비우면 앱 기본값) |

## 1. 테스트넷 API 키 만들기

1. [demo.binance.com](https://demo.binance.com) 접속 → 오른쪽 위 프로필 → **Demo Trading API**
2. System generated 키 생성 → API Key, Secret Key 복사 (Secret은 한 번만 보여요)
3. 권한은 **Reading + Futures**만. 출금(Withdrawals)은 절대 켜지 마세요
4. 데모 선물 화면에서 포지션 모드가 **단방향(One-way)** 인지 확인

키는 코드에 넣지 말고 깃허브 저장소 **Settings → Secrets and variables → Actions → Secrets**에
`BINANCE_API_KEY`, `BINANCE_API_SECRET` 로 저장해요. (`NTFY_TOPIC`이 있으면 주문할 때마다 휴대폰 알림도 와요)

## 2. 어디서 돌릴까요 (중요)

바이낸스 선물 API는 **미국 IP를 막아요**. 깃허브 기본 서버(ubuntu-latest)는 미국에 있어서 실계좌는 안 되고, 테스트넷도 막힐 가능성이 높아요.
그래서 한국·일본 서버를 깃허브의 **self-hosted runner**로 붙이는 방법을 추천해요. 키는 계속 깃허브 시크릿에만 있고, 서버에는 남지 않아요.

| 선택지 | 비용 | 장점 | 단점 |
|---|---|---|---|
| **오라클 클라우드 프리 티어** (서울·춘천·도쿄·오사카) | 무료 | 항상 켜진 무료 서버 | 가입 시 카드 인증, 무료 자리 부족하면 생성이 늦을 수 있음 |
| **AWS Lightsail / Vultr** (서울·도쿄) | 월 약 5~6달러 | 만들기 쉽고 안정적 | 매달 비용 |
| **집 PC** (한국) | 무료 | 바로 가능 | PC가 24시간 켜져 있어야 함, 꺼지면 비상 손절만 남음 |
| 깃허브 기본 서버 (미국) | 무료 | 설정 없음 | 바이낸스 선물 차단. 테스트넷만 DRY로 한 번 시험해 볼 수 있음 |

self-hosted runner 붙이기 (리눅스 서버 기준):
1. 저장소 **Settings → Actions → Runners → New self-hosted runner** → Linux 선택 → 나오는 명령을 서버에서 그대로 실행
2. `sudo ./svc.sh install && sudo ./svc.sh start` 로 서비스 등록 (재부팅해도 자동 시작)
3. 서버에 Node 20 설치, 크롬 의존 패키지 설치: `sudo npx playwright install-deps chromium`
4. 저장소 **Variables**에 `BOT_RUNNER=self-hosted` 추가

## 3. 켜기

1. **Actions → 자동매매 봇 → Run workflow** (DRY 체크된 채로) → 로그에서 잔고·할 일이 잘 나오는지 확인
2. 괜찮으면 Variables에 `BOT_ENABLED=1` 추가 → 15분마다 자동으로 돌아요
3. 끄려면 `BOT_ENABLED`를 지우거나 0으로

## 실계좌로 바꾸기 (나중에)

테스트넷에서 충분히 지켜본 뒤에만:
1. 바이낸스 본계정에서 **거래 권한만 있는** 선물 API 키 발급 + **IP 제한**(runner 서버 IP)
2. 시크릿의 키를 새 키로 교체
3. `server/bot.json`의 `network`를 `live`로, Variables에 `BOT_LIVE=YES` 추가 (둘 다 있어야 켜져요)

## 로컬 시험

```sh
# 가짜 거래소 + 과거 CSV로 열흘치 돌려 보기 (키 필요 없음)
MOCK_KLINES=./csv MOCK_EXCHANGE=/tmp/ex.json BOT_STATE=/tmp/st.json \
SIM_FROM=1770249600000 SIM_TO=1771113600000 node server/bot.mjs

# 테스트넷 계좌로 주문 없이 확인
BINANCE_API_KEY=... BINANCE_API_SECRET=... DRY=1 node server/bot.mjs
```
