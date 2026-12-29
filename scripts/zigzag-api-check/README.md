# 지그재그 Open API 조회 검증

반품관리 웹앱·Supabase·Vercel과 분리된 **조회 전용** 도구입니다.
Mutation(반품 승인/거부, 교환 승인, 수거, 운송장 등록 등)은 호출하지 않습니다.

## 문서에서 확인한 내용

| 항목 | 출처 |
| --- | --- |
| GraphQL 예제 주소 | 사용자 제공 문서 `https://openapi.alpha.zigzag.kr/1/graphql` |
| 인증 헤더 | `CEA algorithm=HmacSHA256, access-key=..., signed-date=..., signature=...` |
| 주문 조회 권한 | `GET_ORDER` (`ShopAuthScope`, 문서의 GET-ORDER) |
| 반품·교환 요청 조회 | `requested_order_item_list` |
| 반품/교환 구분 | 동일 Query, `OrderItemRequestType` = `RETURN` / `EXCHANGE` |
| 교환 신규 주문 | 별도 Query `exchange_new_order_item_list` |
| 스키마 | 공식 `https://zigzag.kr/_openapi/openapi.graphql` |

운영 주소는 예제의 alpha와 다를 수 있습니다. 이 도구는 **설정한 URL만** 호출하며, 운영 호스트를 임의로 붙이지 않습니다.

### 서명

카카오스타일 공식 코드 샘플의 방식:

1. `signed-date` = Unix milliseconds
2. GraphQL query 문자열의 공백을 한 칸으로 정규화
3. `HMAC-SHA1(secret, "{signedDate}.{query}")` hex
4. 헤더에는 `algorithm=HmacSHA256` 이라고 표기 (공식 샘플의 관례)

파트너 PDF가 Coupang형 CEA(`signedDate + METHOD + path + query`, `yyMMddTHHmmssZ`, HMAC-SHA256)를 명시하면:

```
ZIGZAG_SIGNING_MODE=cea-path
```

## 인증정보 입력

Cursor가 키를 파일에 넣지 않습니다. 로컬에서만 입력하세요.

프로젝트 루트 `.env.local` (이미 `.gitignore` 대상) 또는 `scripts/zigzag-api-check/.env.local`:

```
ZIGZAG_ACCESS_KEY=발급받은_액세스키
ZIGZAG_SECRET_KEY=발급받은_시크릿키
ZIGZAG_API_URL=https://openapi.alpha.zigzag.kr/1/graphql
```

키 발급: 카카오스타일 파트너센터 → 스토어 설정 → API 인증키. 권한에 **주문 조회(GET-ORDER)** 포함.

넣지 말 것: Git, 브라우저 LocalStorage, Supabase, Vercel 환경변수.

## 실행

```bash
node scripts/zigzag-api-check/run.mjs
```

단위 테스트(실 API 호출 없음):

```bash
node --test scripts/zigzag-api-check/zigzag-api-check.test.mjs
```

키가 없으면 조회를 성공으로 처리하지 않고 종료 코드 2로 안내만 출력합니다.

## 출력

고객 이름·연락처·주소·원본 JSON은 출력하지 않습니다. 요약만 봅니다.

- 인증 / 반품 조회 / 교환 조회 성공·실패
- 건수, 페이지네이션
- 필드: 확인/미확인, 값있음 N건, null, 빈문자열, 필드없음

## 오류 구분

인증키, 서명, IP 제한, 권한, URL/환경, GraphQL Query, Enum, 데이터 없음, 서버 오류.

IP 제한이 나와도 이 도구는 IP·네이버 API·파트너센터 설정을 바꾸지 않습니다. 호출 PC의 IP를 파트너센터에 등록한 뒤 그 PC에서 다시 실행하세요.
