# Supabase 마이그레이션

이 폴더의 SQL은 반품관리 중앙 DB 스키마와 RLS를 준비한다.

운영 프로젝트 `melbyqpnsczxmtkrkixd`에는 별도 승인 전까지 실행하지 않는다.

계정은 공개 회원가입으로 만들지 않는다.

1. Supabase Auth에서 공개 회원가입을 끈다.
2. 관리자가 대시보드에서 이메일 계정을 만든다.
3. `staff_profiles`에 `admin` 역할을 넣는다. 클라이언트는 이 테이블을 수정할 수 없다.
4. 브라우저에는 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ADMIN_EMAIL`만 둔다.
5. 반품과 상품은 로그인 없이 조회할 수 있다. 수정은 관리자만 할 수 있다.
6. 입고는 반품의 최종 상태만 바꾸고, 별도 입고 이력 테이블은 두지 않는다.
