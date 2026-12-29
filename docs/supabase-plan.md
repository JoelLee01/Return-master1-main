# 반품관리 시스템 Supabase 전환 계획

조사일: 2026-12-29  
기준 코드: `main` `bccdf2f`  
이 문서는 설계와 진행 기준이다. 승인 전에는 코드 수정, SQL, Supabase 변경, Vercel 환경변수 변경, 운영 배포를 하지 않는다.

이후 작업은 이 문서를 기준으로 한다.

- 다음 단계: `@docs/supabase-plan.md`를 읽고, 아직 안 끝난 다음 단계 1개만 계획 보여주고 승인받은 뒤 진행한다.
- 요약: `@docs/supabase-plan.md`에서 지금까지 완료된 것과 다음 단계만 10줄 내외로 정리한다.
- 한 번에 여러 단계를 진행하지 않는다. 단계마다 승인을 받은 뒤 그 단계만 진행한다.

## 확정 사항

- 프로젝트: `melbyqpnsczxmtkrkixd` (`https://melbyqpnsczxmtkrkixd.supabase.co`)
- 진행 전 대시보드에서 빈 프로젝트인지 확인한다. 기존 프로젝트 삭제나 재생성은 하지 않는다.
- 로그인: Supabase Auth 이메일/비밀번호. 공개 회원가입은 끈다.
- 삭제 권한: `admin`만 반품 삭제와 상품 전체 삭제를 할 수 있다. 삭제 이력은 보관한다.
- LocalStorage는 자동 삭제하지 않는다.
- Supabase 저장이나 조회가 실패하면 기존 LocalStorage 방식으로 돌아간다.
- 기존 UI, 엑셀 업로드, 수거송장 입고 흐름을 유지한다.
- 중복 기준은 현재 새로고침 중복 제거와 DB 유니크를 같게 한다.
- 이번 범위는 Supabase 전환만이다. 판매처 API 연동은 별도 단계다.
- Secret Key와 Service Role Key는 브라우저, 코드, GitHub에 넣지 않는다.

## 현재 구조 요약

- Next.js 정적 내보내기. 운영 주소는 `https://return-master1-main.vercel.app/`.
- 업무 데이터는 PC 브라우저 LocalStorage에 있다. PC마다 데이터가 다르다.
- 저장 키: `pendingReturns`, `completedReturns`, `products`, `smartStoreProducts`, `lastUpdated`, `buttonColors`, `tableSettings`.
- 예전 키 `returnData`, `returnData_backup`은 로드 또는 용량 정리 코드가 지울 수 있다. 전환 작업은 이 삭제를 새로 호출하지 않는다.
- 반품 상태는 `PENDING` 또는 `COMPLETED`. 입고 시 입고 전 목록에서 빼고 입고 완료 목록에 넣으며, `completedAt`은 그날 0시다.
- 상품과 반품은 외래키 없이 바코드, 상품코드, 상품명, 옵션명으로 매칭한다.
- JSON 백업은 `pendingReturns`, `completedReturns`, `products`, `exportDate`, `version`만 담는다. 스마트스토어 목록은 백업에 없다.
- 현재 반품 업로드 경로 `processReturnFiles`는 기존 목록과의 중복 검사를 하지 않는다.
- 새로고침 중복 키: `고객명_주문번호_상품명_옵션명_반품송장 또는 수거송장`.
- Firebase 코드는 남아 있으나 업무 데이터 저장에는 쓰이지 않는다.
- 프로젝트 URL은 응답한다. 대시보드 확인 전에는 빈 프로젝트인지 단정하지 않는다.

## 테이블 설계

기존 필드 의미는 바꾸지 않는다. 목록 전체를 한 번에 덮어쓰지 않고 행 단위로 저장한다.

### `staff_profiles`

- `user_id`, `email`, `display_name`, `role` (`staff` | `admin`), `created_at`
- 직원 계정은 관리자가 만든다. 공개 회원가입은 사용하지 않는다.

### `products`

- `id`, `legacy_id`, `barcode`, `product_name`, `purchase_name`, `option_name`, `zigzag_product_code`, `custom_product_code`
- `created_at`, `updated_at`, `updated_by`, `deleted_at`

### `smartstore_products`

- `id`, `product_code`, `product_name`, `option_name`, `barcode`, `category`, `price`, `stock`, `updated_at`

### `returns`

- `id`, `legacy_id`, `customer_name`, `order_number`, `product_name`, `purchase_name`, `option_name`, `quantity`
- `return_tracking_number`, `pickup_tracking_number`, `return_reason`, `detail_reason`
- `barcode`, `zigzag_product_code`, `custom_product_code`
- `status`, `completed_at`, `match_similarity`, `match_type`, `matched_product_name`, `matched_product_option`
- `product_id`, `source` (`excel` | `manual` | `migration` | 이후 `api`)
- `created_at`, `updated_at`, `updated_by`, `row_version`, `deleted_at`
- 입고 전은 `status = PENDING`이고 `deleted_at`이 비어 있는 행이다.
- 입고 완료는 `status = COMPLETED`이고 `deleted_at`이 비어 있는 행이다.
- 업무 키 유니크: `customer_name`, `order_number`, 상품명(`product_name`이 있으면 그것, 없으면 `purchase_name`), `option_name`, 송장(`return_tracking_number`가 있으면 그것, 없으면 `pickup_tracking_number`).
- 이 키는 새로고침 중복 제거 기준과 같다. 삭제된 행은 유니크에서 제외해 이력을 남긴다.

### `receive_events`

- `id`, `return_id`, `tracking_number`, `received_by`, `received_at`, `result` (`received` | `already`)

### `deletion_logs`

- `id`, `target_table`, `target_id`, `deleted_by`, `deleted_at`, `snapshot`
- 반품 삭제와 상품 전체 삭제 때 남긴다. 원본 행은 `deleted_at`으로 숨기고 바로 지우지 않는다.

### `migration_runs`

- `id`, `source_label`, `started_at`, `finished_at`
- `pending_count`, `completed_count`, `product_count`, `smartstore_count`
- `status`, `checksum`

관계:

- `returns.product_id`는 매칭된 경우에만 `products.id`를 가리킨다.
- `receive_events.return_id`는 `returns.id`를 가리킨다.
- `smartstore_products`는 반품과 코드, 상품명, 옵션으로 매칭하고 필수 외래키는 두지 않는다.

## RLS

- 업무 테이블은 모두 RLS를 켠다.
- 로그인하지 않은 사용자는 읽기와 쓰기를 할 수 없다.
- `staff_profiles`에 있는 로그인 사용자만 조회할 수 있다.
- `staff`는 업로드, 수정, 입고, 되돌리기, 백업을 할 수 있다.
- `admin`만 반품 삭제, 상품 전체 삭제, 직원 등록을 할 수 있다.
- 삭제는 `deleted_at` 기록과 `deletion_logs` 저장으로 처리한다.
- 브라우저는 URL과 anon 키만 사용한다.
- 입고는 `status = PENDING`인 행만 `COMPLETED`로 바꾸는 조건부 업데이트로 처리한다.
- 수정은 `row_version`이 같을 때만 저장한다.
- Realtime은 `returns`, `products`, `smartstore_products`만 구독한다.

## 이전 절차

1. 사용할 PC마다 JSON 백업을 받는다. 스마트스토어 목록은 별도 파일로 남긴다.
2. 입고 전, 입고 완료, 상품, 스마트스토어 건수를 기록한다.
3. PC마다 데이터가 다르면 기준 PC를 먼저 정한다. 여러 PC 데이터를 바로 합치지 않는다.
4. 기준 데이터의 업무 키 중복을 센다. 중복이 있으면 이전 전에 보고한다.
5. `legacy_id` 또는 업무 키로 upsert한다. 같은 이전을 다시 해도 행이 늘지 않게 `migration_runs`로 확인한다.
6. 이전 후에도 LocalStorage는 그대로 둔다.
7. 건수, 주요 필드, 입고 전/완료 상태를 백업과 대조한다.
8. 실패하면 앱은 기존 LocalStorage 읽기로 돌아간다.
9. 기존 JSON 복원 기능은 유지한다.

## 단계별 체크리스트

- [x] 현재 코드와 LocalStorage 구조 조사
- [x] 설계 문서 `docs/supabase-plan.md` 작성
- [ ] 대시보드에서 `melbyqpnsczxmtkrkixd`가 빈 프로젝트인지 확인
- [ ] 스키마, RLS, 이메일 로그인, 공개 회원가입 OFF 적용
- [ ] Supabase 클라이언트와 환경변수 연결. 기본 동작은 LocalStorage 유지
- [ ] 백업, 이전, 건수 대조. LocalStorage는 유지
- [ ] 조회를 Supabase로 전환. 실패 시 LocalStorage 폴백
- [ ] 엑셀 업로드, 목록, 수거송장 입고, 수정, 관리자 삭제, 백업, 복원을 Supabase 저장으로 전환
- [ ] Realtime 동기화와 중복 입고 방지
- [ ] 브라우저 두 개로 다중 PC 확인
- [ ] 기존 기능 회귀 테스트
- [ ] 테스트 통과 후에만 운영 배포

## 수정 예정 파일

승인된 단계에서만 수정한다.

- `package.json`, `package-lock.json`
- `.env.local.example`
- `src/app/page.tsx`
- `src/app/providers.tsx`
- `src/hooks/useReturnState.tsx`
- `src/types/returns.ts`
- `src/utils/excel.ts`
- 추가 예정: Supabase 클라이언트, 저장 모듈, 로그인 화면, SQL 마이그레이션
- Vercel 환경변수는 코드가 아니라 배포 설정이다.

## 승인 대기

다음 단계는 대시보드에서 프로젝트가 비어 있는지 확인하는 것이다. 그 확인과 다음 단계 계획이 승인되기 전에는 코드와 DB를 변경하지 않는다.
