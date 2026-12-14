# Проверки PR и выпуск GitHub Pages

## Smoke после deploy — проверено 14.12.2026

Актуальный результат: [run 49366777872, attempt 2](https://github.com/png-pdf/ux/actions/runs/49366777872/attempts/2), checks/deploy/smoke success, **3 passed/0 skipped**. После обновления владельцем Environment Secrets подтверждены вход, сохранение, восстановление после reload, повторное скачивание с совпадающими байтами и выход. Первое invalid_credentials устранено верными данными аккаунта; задержка apt устранена использованием Chrome runner. Секреты не выводились. [Доказательства и история](SMOKE-PLAN-01.md).

По отдельному поручению добавлена задача `Smoke published site`: checks → deploy → smoke. После проверки окружения владелец отдельно поручил агенту push и наблюдение всей цепочки; этот раздел описывает подготовку, актуальный результат подтверждается по Actions. Предыдущий успешный удалённый запуск ниже не включал smoke.

deploy экспортирует page_url, smoke получает его через needs.deploy.outputs.page_url. SMOKE_EXPECTED_SHA = github.sha; до действий на сайте Playwright ждёт совпадения /ux/version.json с этим SHA до 45 секунд. Допустим только текущий HTTPS-хост/путь проекта, произвольный адрес не принимается. Секреты не отправляются на другой адрес из ошибочного output. В main весь workflow сериализован, включая smoke.

Окружение **production-smoke** создано агентом через GitHub API 14.12.2026 по отдельному поручению. После добавления секретов владельцем выполнена повторная read-only сверка: присутствуют оба имени **SMOKE_TEST_EMAIL** и **SMOKE_TEST_PASSWORD**, отсутствующих нет. Единственная разрешённая ветка **main**, теги не разрешены; required reviewers нет, wait timer=0. Использован существующий доступ Git только в памяти, токен не выводился/не сохранялся. Значения секретов не запрашивались; после обновления владельцем секретов авторизованный CI-прогон attempt 2 подтвердил успешный вход. Настройки при повторной сверке не менялись, push не выполнялся.

Для последующей замены секретов владелец открывает [Settings → Environments](https://github.com/png-pdf/ux/settings/environments) → **production-smoke** → **Environment secrets**. Оба секрета уже добавлены (не Variables):

- `SMOKE_TEST_EMAIL` — email отдельного тестового аккаунта рабочего Supabase;
- `SMOKE_TEST_PASSWORD` — пароль этого аккаунта.

Аккаунт должен уже существовать и уметь входить по паролю; обычных пользовательских прав достаточно. Не использовать аккаунт с личными данными, service_role/secret/API/SMTP-ключи не нужны. В workflow значения передаются только через env шага `Run smoke on deployed version`, не сборке, checkout, установке зависимостей/браузера или загрузке отчёта. Если секрет отсутствует, runner завершает CI с кодом 1 до браузера, без вывода значения; локальный пропуск auth без переменных сохранён.

Публикация остаётся в **github-pages**; тесты используют отдельное **production-smoke**. Если для production-smoke задать required reviewers, выполнение тестов будет ждать одобрения. На PR или при неуспешном/skipped deploy задача smoke не запускается. permissions smoke — только contents:read; новых токенов/PAT не требуется.

Локально и в CI используется установленный Google Chrome, channel=chrome. В hosted Ubuntu Chrome уже включён в [образ runner](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2604-Readme.md); шаг Check preinstalled smoke browser проверяет его версию. Переустановка браузера/системных зависимостей не нужна. Первый запуск с install --with-deps потратил почти весь лимит на apt, поэтому этот этап исправлен. Retries=0, три сценария те же, что в [SMOKE-PLAN-01.md](SMOKE-PLAN-01.md). Успешный auth-прогон сохраняет один маленький синтетический PDF в тестовом аккаунте на 30 суток; данные не удаляет.

Результат: Actions → run → **Smoke published site** → **Run smoke on deployed version**; в консоли TEST/STEP/FAILED показывают остановку. После запуска даже при падении загружается безопасный артефакт **smoke-report-RUN_ID** (7 суток), внутри index.html и results.json. Если preflight/установка не позволили создать отчёт, читать лог шага; upload предупреждает об отсутствии файлов. Trace, видео, screenshots, сырые ошибки/сетевые ответы и состояние входа в артефакт не входят.

Падение smoke делает workflow неуспешным, однако deploy уже завершился: сайт остаётся опубликованным, автоматического отката нет. Smoke не назначать обязательным PR-check — на PR он skipped.

Локально проверены 11 утверждений настроек, ожидаемый отказ CI без секретов (exit 1), реальный гостевой smoke с переданными URL/SHA (2 passed/1 skipped), 111 локальных тестов и сборка. Секретов аккаунта в текущей среде нет; авторизованный сценарий и новая задача на Ubuntu/GitHub ещё не проверены. После настройки секретов и push ожидается 3 passed без skipped. Перед коммитом включить все новые smoke-файлы, package.json и pnpm-lock.yaml, не только YAML. Подробнее о механизме — [job outputs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/pass-job-outputs), [Environment secrets](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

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

В CI Node 24, как в проверенной локальной среде. Vite config в проекте отсутствует: путь задан CLI-параметром. Публикуется только dist, не корень репозитория. VITE_* становятся частью JS клиента. Сборке/публикации пароли, service_role/secret keys и .env не нужны; пароль отдельного аккаунта используется только новым post-deploy smoke, как описано выше.

## Цепочка workflow

`.github/workflows/pages.yml`, имя CI and GitHub Pages:

1. pull_request в main: Tests and build — установка, Node tests, Component tests, Build for /ux/, Check Pages artifact paths. Нет привязки к github-pages и прав публикации. Supabase для сборки задан вымышленными значениями, тесты используют имитации; к облачной БД запросы не направляются.
2. push в main: те же тесты, проверка наличия двух публичных repository variables, сборка с ними и проверка dist. Только после этого загружается Pages-артефакт.
3. Publish Pages имеет needs: checks; при провале/отмене проверок выпуск не запускается. Окружение github-pages и pages:write/id-token:write доступны только заданию выпуска.
4. Сохранён workflow_dispatch: ручной запуск из main также сначала проверяет проект; из другой ветки публикация запрещена условием.
5. После успешного Publish Pages запускается Smoke published site в production-smoke с URL из deploy и ожидаемым SHA; подробности нового этапа выше.

Новые коммиты PR отменяют старые проверки этого PR. Выпуски main не прерывают уже идущий выпуск. install/test/build работают с contents:read; credentials checkout не сохраняются. Нет pull_request_target, живого RLS, миграций и выпуска Edge Functions; Playwright smoke — отдельная задача после deploy, не PR-проверка.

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
| Smoke | Job Smoke published site → Run smoke on deployed version; Artifacts → smoke-report-RUN_ID → index.html |
| Сайт | https://png-pdf.github.io/ux/; SHA в /ux/version.json сопоставить с коммитом run; затем вручную проверить загрузку и гостевую конвертацию |

## Локальные результаты и остаток

На этапе подготовки pnpm install --frozen-lockfile успешен; pnpm test — 111/111; pnpm build --base=/ux/ с вымышленной публичной конфигурацией успешен; проверка артефакта нашла два существующих файла /ux/assets/. Прежние предупреждения Mantine/use client и размера пакета сохраняются. Во время этой локальной проверки push/коммит не выполнялись; последующая отправка отдельно разрешена владельцем. Секреты не выводятся.

GitHub принял YAML и успешно выполнил actions/Ubuntu для push main. Зависимости устанавливались из lock-файла, оба набора тестов, сборка, проверка путей и публикация прошли. PR-событие отдельно не запускалось: при первом PR проверить зелёный Tests and build и skipped Publish Pages, затем настроить обязательный check в защите main. Все ранее untracked-модули, тесты и scripts включены в опубликованный коммит. Доступного локального YAML/actionlint-валидатора не было, зависимости ради него не устанавливались.

Основа: [GitHub Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [обязательные проверки ветки](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule), [setup-node](https://github.com/actions/setup-node).
