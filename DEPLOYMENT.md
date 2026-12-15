# 소비 탑 배포

[GitHub Pages에서 소비 탑 열기](https://fireration.github.io/money_web/)

월간 예산과 지출은 Supabase에 저장됩니다. 첫 예산을 저장하면 브라우저에 기록을 찾는 데 쓰는 무작위 키가 생성됩니다. 회원가입이나 로그인이 필요하지 않습니다. 같은 브라우저에서는 새로고침 후에도 기록이 복원되며, 브라우저 데이터를 지우거나 다른 기기에서 접속하면 새 기록으로 시작합니다. 월은 한국 표준시를 기준으로 구분합니다.

## GitHub Pages

저장소의 **Settings → Pages**에서 **Deploy from a branch**, **main**, **/docs**를 사용합니다. [GitHub Pages 공식 문서](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Supabase

- `supabase/migrations/`의 마이그레이션을 파일 순서대로 적용합니다. `money-web`에는 이미 적용되어 있습니다.
- `docs/config.js`에는 `money-web`의 프로젝트 URL과 브라우저용 Publishable key가 설정되어 있습니다. [Supabase API 키 공식 문서](https://supabase.com/docs/guides/api/api-keys)
- 공개 API는 기록 키의 해시로 예산과 지출 조회·변경을 제한합니다. 표는 Data API에 노출하지 않는 스키마에 두며, 행 수준 보안(RLS)으로 각 브라우저의 행만 처리합니다.
