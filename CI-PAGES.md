# Проверки PR и выпуск GitHub Pages

14.12.2026. Первый удалённый запуск подтверждён: коммит 641528c, [Actions 49300404249](https://github.com/png-pdf/ux/actions/runs/49300404249), Tests and build и Publish Pages — success. Сайт/version.json содержит полный SHA этого коммита, HTML и оба ресурса /ux/assets/ вернули 200 без авторизации. После первоначальной подготовки владелец отдельно поручил агенту отправку; последующие версии проверять по Actions и version.json, как описано ниже.

Репозиторий https://github.com/png-pdf/ux, сайт https://png-pdf.github.io/ux/. Рабочая папка C:\Users\ASUS\Downloads\ux\ux соответствует корню Git, поэтому working-directory в workflow не нужен. Если подставленные в задании [хостинг]/[HTTPS-адрес] означали другой сайт, перед выпуском изменить эти настройки.

## Команды и артефакт

- Разработка: `pnpm dev --port 5173 --strictPort`.
- Зависимости: `pnpm install --frozen-lockfile`, pnpm 11.25.0.
- Node-тесты: `pnpm test:unit` (51).
- Компоненты: `pnpm test:components` (60, Vitest/jsdom); `pnpm test` выполняет обе команды последовательно.
- Обычная сборка: `pnpm build`, результат dist.
- Сборка для этого сайта: `pnpm build --base=/ux/`.
- Проверка результата: `node scripts/check-pages-build.mjs` — dist/index.html должен ссылаться на существующие файлы /ux/assets/.
- Workflow записывает `dist/version.json` через `node scripts/write-build-version.mjs`: только GITHUB_SHA и время сборки. После выпуска https://png-pdf.github.io/ux/version.json должен содержать SHA отправленного коммита. Это проверка доставки версии без изменения интерфейса.
- Просмотр Pages-сборки локально: `pnpm preview`, открыть указанный сервером адрес с путём /ux/.

В CI Node 24, как в проверенной локальной среде. Vite config в проекте отсутствует: путь задан CLI-параметром. Публикуется только dist, не корень репозитория. VITE_* становятся частью JS клиента. Ни пароли, ни service_role/secret keys, ни .env не нужны для workflow.

## Цепочка workflow

`.github/workflows/pages.yml`, имя CI and GitHub Pages:

1. pull_request в main: Tests and build — установка, Node tests, Component tests, Build for /ux/, Check Pages artifact paths. Нет привязки к github-pages и прав публикации. Supabase для сборки задан вымышленными значениями, тесты используют имитации; к облачной БД запросы не направляются.
2. push в main: те же тесты, проверка наличия двух публичных repository variables, сборка с ними и проверка dist. Только после этого загружается Pages-артефакт.
3. Publish Pages имеет needs: checks; при провале/отмене проверок выпуск не запускается. Окружение github-pages и pages:write/id-token:write доступны только заданию выпуска.
4. Сохранён workflow_dispatch: ручной запуск из main также сначала проверяет проект; из другой ветки публикация запрещена условием.

Новые коммиты PR отменяют старые проверки этого PR. Выпуски main не прерывают уже идущий выпуск. install/test/build работают с contents:read; credentials checkout не сохраняются. Нет pull_request_target, живого RLS, Playwright, smoke, миграций и выпуска Edge Functions.

## Настройки владельцем в GitHub

1. Settings → Actions → General: Actions разрешены, используемые actions разрешены политикой репозитория. Не требуется выдавать всем jobs write-права или добавлять PAT.
2. Settings → Secrets and variables → Actions → Variables: на уровне репозитория должны существовать `VITE_SUPABASE_URL` и `VITE_SUPABASE_PUBLISHABLE_KEY`. Переносить их только в environment нельзя: сборка специально не привязана к production environment. По предыдущей публикации эти repository variables уже были настроены; сейчас Dashboard повторно не проверялся. Значения не печатать; привилегированные ключи не использовать.
3. Settings → Pages → Source: GitHub Actions.
4. Settings → Environments → github-pages → Deployment branches and tags: разрешить только main. Если включены required reviewers, Publish Pages будет ждать разрешения владельца; снимать эту защиту для автоматизации не нужно.
5. После первого PR-запуска: Settings → Branches → Add classic branch protection rule для main → Require status checks to pass before merging → выбрать `Tests and build`. Можно включить Require branches to be up to date before merging. Не выбирать Publish Pages обязательной PR-проверкой: в PR публикация пропущена. Если PR-процесс должен быть обязательным, включить Require a pull request before merging без обязательного чужого review для личного проекта. Наличие YAML само по себе не запрещает merge красного PR.

При неизменном адресе Supabase Site URL/redirects менять не требуется. При смене репозитория или хостинга сверить base, итоговый HTTPS-адрес и allowlist invite/recovery по SETUP.md.

## Где смотреть результат

| Этап | Где смотреть |
|---|---|
| PR | Pull request → Checks → Tests and build → Details |
| Установка | Actions → CI and GitHub Pages → нужный run → Tests and build → Install dependencies |
| Node/компоненты | Там же шаги Node tests и Component tests; ожидаются 51 и 60 passed |
| Сборка/ресурсы | Build for /ux/ и Check Pages artifact paths; при неверном base или отсутствующем файле job падает |
| Артефакт main | Страница run → Artifacts → github-pages |
| Выпуск | Job Publish Pages → Configure Pages / Publish Pages; environment github-pages содержит ссылку выпуска |
| Сайт | https://png-pdf.github.io/ux/; SHA в /ux/version.json сопоставить с коммитом run; затем вручную проверить загрузку и гостевую конвертацию |

## Локальные результаты и остаток

На этапе подготовки pnpm install --frozen-lockfile успешен; pnpm test — 111/111; pnpm build --base=/ux/ с вымышленной публичной конфигурацией успешен; проверка артефакта нашла два существующих файла /ux/assets/. Прежние предупреждения Mantine/use client и размера пакета сохраняются. Во время этой локальной проверки push/коммит не выполнялись; последующая отправка отдельно разрешена владельцем. Секреты не выводятся.

GitHub принял YAML и успешно выполнил actions/Ubuntu для push main. Зависимости устанавливались из lock-файла, оба набора тестов, сборка, проверка путей и публикация прошли. PR-событие отдельно не запускалось: при первом PR проверить зелёный Tests and build и skipped Publish Pages, затем настроить обязательный check в защите main. Все ранее untracked-модули, тесты и scripts включены в опубликованный коммит. Доступного локального YAML/actionlint-валидатора не было, зависимости ради него не устанавливались.

Основа: [GitHub Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [обязательные проверки ветки](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule), [setup-node](https://github.com/actions/setup-node).
