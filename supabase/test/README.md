# 테스트용 Supabase (운영과 분리)

이 폴더는 **로컬 테스트 전용**이다.

- 운영 프로젝트 `melbyqpnsczxmtkrkixd` (`https://melbyqpnsczxmtkrkixd.supabase.co`)에는 연결하지 않는다.
- 운영 SQL 실행, 운영 데이터 이전, 운영 배포는 하지 않는다.
- 테스트 DB는 이 머신의 PostgreSQL 데이터베이스 `return_rls`만 사용한다.

## 구성

1. `bootstrap.sql`로 테스트 DB에 스키마·RLS·관리자 프로필·샘플 데이터를 넣는다.
2. `scripts/test-supabase-server.mjs`가 Auth와 REST를 로컬에서 제공한다.
3. 앱은 `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`만 본다.

## 관리자 계정 (테스트)

- 화면 아이디: `ADMIN`
- 비밀번호는 테스트 서버 환경변수 `TEST_ADMIN_PASSWORD`로만 검증한다. 클라이언트 코드에 넣지 않는다.
- Auth 이메일: `admin@test.local` (`NEXT_PUBLIC_SUPABASE_ADMIN_EMAIL`)
- 역할: `staff_profiles.role = admin`

운영 대시보드에서 같은 구성을 만들 때는 운영 프로젝트가 아니라 **별도 테스트 프로젝트**에서만 한다.
