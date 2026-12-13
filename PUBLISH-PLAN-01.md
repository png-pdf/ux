# Публикация GitHub Pages

Дата: 13.12.2026. Статус: подготовлено локально, живая публикация ещё не подтверждена.

- Аккаунт: png-pdf, существующий репозиторий ux.
- Код: https://github.com/png-pdf/ux
- Целевой сайт: https://png-pdf.github.io/ux/
- Ветка выпуска: main. Source: GitHub Actions. Окружение: github-pages, выпуск только из main.
- Workflow: .github/workflows/pages.yml, установка из lock-файла, сборка pnpm build --base=/ux/, публикация только dist.
- VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY читаются из GitHub Actions variables. Это публичная конфигурация клиента. Ни secret/service_role, ни пароль БД, ни SMTP-пароль в сборку не передаются.
- В восстановлении пароля redirect учитывает import.meta.env.BASE_URL: локально /, на Pages /ux/.
- Supabase Site URL должен стать адресом сайта выше; разрешённые redirects: https://png-pdf.github.io/ux/?auth=invite и https://png-pdf.github.io/ux/?auth=recovery. Локальные адреса для разработки сохранить.
- При переименовании аккаунта или репозитория обновить base, ссылки, Site URL и redirect allowlist.

## Проверки и сохранность

Сохранены проверенные локальные bundle-копии истории (вне репозитория, не публикуются). Email автора/коммиттера в четырёх локальных коммитах main/vtoraya заменён на проверенный GitHub noreply. Токены и пароли не печатались. .env.local, зависимости, сборка, архивы и резервные копии исключены из отправки.

Локальная сборка для /ux/ успешна; dist/index.html ссылается на /ux/assets/. Предупреждения Mantine и размера пакета сохраняются. Настройки Public/Pages/окружения, запуск Actions, доступ к коду без авторизации и вход с опубликованного сайта пока не объявляются проверенными.

Текущая конфигурация GitHub ещё приватная. Перед изменением Public нужно подтвердить, что любой посетитель сможет видеть код и историю. Почта и сессия Supabase вводятся владельцем только в Dashboard, не в переписку.
