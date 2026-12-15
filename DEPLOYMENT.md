# 소비 탑 배포

브라우저에서 실행되는 정적 웹앱입니다. 월간 예산과 지출은 Supabase에 저장됩니다. 사용자가 처음 예산을 저장할 때 Supabase 익명 세션이 생성됩니다. 같은 브라우저의 세션으로 새로고침 후에도 기록을 불러올 수 있습니다. 월은 한국 표준시를 기준으로 구분합니다.

## GitHub Pages

저장소 **Settings → Pages → Build and deployment**에서 **Deploy from a branch**, **main**, **/docs**를 선택하고 저장합니다. 배포 상태와 주소는 같은 화면에서 확인할 수 있습니다. [GitHub Pages 공식 문서](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Supabase

1. 프로젝트의 SQL Editor에서 `supabase/migrations/`의 마이그레이션을 적용합니다. 이미 적용한 프로젝트에서는 이 단계를 건너뜁니다.
2. **Authentication → Sign In / Providers**에서 **Allow anonymous sign-ins**를 켭니다. [Supabase 익명 로그인 공식 문서](https://supabase.com/docs/guides/auth/auth-anonymous)
3. `docs/config.js`에 프로젝트 URL과 브라우저용 Publishable key를 넣습니다. 연결된 `money-web` 프로젝트 값은 입력되어 있습니다. [Supabase API 키 공식 문서](https://supabase.com/docs/guides/api/api-keys)

예산과 지출 테이블에는 소유자에 따른 행 수준 보안(RLS)이 적용됩니다. 브라우저에 저장된 세션을 지우거나 다른 기기에서 열면 새 방문자로 시작합니다.
