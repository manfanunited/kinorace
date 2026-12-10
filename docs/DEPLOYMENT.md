# Выкладка Киногонки

GitHub Actions собирает онлайн-версию на Node.js 24, проверяет запуск API из архива и создаёт пробный снимок SQLite. В разделе Actions у успешного запуска лежит артефакт с архивом `kinorace-COMMIT.tar.gz` и его SHA-256. Для пробной партии используйте артефакт из доверенной ветки. Выкладка в этом этапе запускается вручную по SSH.

## Подготовка VPS

Нужен Linux с systemd, Node.js 24 по пути `/usr/bin/node`, Caddy, sqlite3, restic, curl, tar и flock. Для домена должна быть настроена DNS-запись на VPS, входящие порты 80 и 443 доступны Caddy. Node слушает только `127.0.0.1:8787`. Релизы хранятся в `/opt/kinorace/releases`, данные партии в `/var/lib/kinorace`.

Перенесите распакованный каталог `deploy/` из того же артефакта на сервер. Из его родительской папки выполните один раз:

```bash
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin kinorace
sudo install -d -m 0700 /etc/kinorace
sudo install -m 0600 deploy/kinorace.env.example /etc/kinorace/game.env
sudo install -m 0600 deploy/restic.env.example /etc/kinorace/backup.env
sudo install -m 0644 deploy/kinorace.service deploy/kinorace-backup@.service deploy/kinorace-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
```

В `game.env` задайте публичный HTTPS-адрес. Дневной лимит включён по умолчанию в серверном шаблоне. Перенесите блок из `deploy/Caddyfile` в конфигурацию Caddy и замените `game.example.com` на тот же домен. Если VPS обслуживает другие сайты, добавьте отдельный блок для игры. Проверьте конфигурацию через `sudo caddy validate --config /etc/caddy/Caddyfile`, затем запустите или перезагрузите Caddy.

## Внешнее хранилище

В `/etc/kinorace/backup.env` укажите частный restic-репозиторий. Для S3 задайте его URL и ключи доступа к выделенному бакету. Положите пароль шифрования в `/etc/kinorace/restic-password` с правами `0600` и сохраните его отдельно от VPS. GitHub Actions не получает эти данные.

Инициализация нового репозитория выполняется один раз в оболочке root. Формат `backup.env` для этих команд — строки `ИМЯ=значение` с кавычками там, где они требуются Bash.

```bash
set -a
. /etc/kinorace/backup.env
set +a
export RESTIC_PASSWORD_FILE=/etc/kinorace/restic-password
restic init
```

Если репозиторий уже создан, проверьте доступ командой `restic snapshots`. [Руководство restic по настройке репозитория](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

## Первый запуск и обновления

Скопируйте архив и его файл `.sha256` в один каталог на VPS. Для первой установки используйте подготовленный скрипт из артефакта. Для следующих установок можно запустить скрипт текущего релиза.
Если в релизе меняются файлы systemd или Caddy, обновите их на VPS и перечитайте конфигурацию соответствующей службы.

```bash
sudo bash deploy/install-release.sh /путь/kinorace-COMMIT.tar.gz
sudo systemctl enable kinorace.service
sudo systemctl start kinorace-backup@daily.service
sudo systemctl enable --now kinorace-backup.timer
```

При первой установке скрипт выводит сгенерированный пароль администратора в SSH-терминал. Сохраните его в менеджере паролей. Следующие установки создают внешнюю копию перед переключением, сохраняют SQLite между релизами и проверяют `/api/health`. Если запуск не удался и версия схемы совпадает с исходной, скрипт возвращает предыдущий релиз. При изменившейся схеме API остаётся остановленным до разбора журналов. Восстановление поверх действующей партии выполняется отдельно, после сохранения текущих данных.

Проверка снаружи:

```bash
curl -fsS https://game.example.com/api/health
sudo systemctl list-timers kinorace-backup.timer
sudo journalctl -u kinorace-backup@daily.service -n 25
```

Откройте `/admin`, создайте тестового игрока, войдите по приглашению и сделайте ход. После перезапуска API и следующей выкладки позиция и история должны сохраниться.

## Проверка восстановления копии

Таймер отправляет зашифрованный снимок каждый день в 03:15 по GMT+5. Хранятся копии за семь последних дней с успешным бэкапом и три копии перед выкладкой. Финальную копию можно создать командой `sudo systemctl start kinorace-backup@final.service`.

В оболочке root с настройками restic из предыдущего раздела:

```bash
restic snapshots --tag daily
restore_dir=$(mktemp -d)
restic restore latest --tag daily --target "$restore_dir"
snapshot="$restore_dir/run/kinorace-backup-daily/data"
sqlite3 -readonly "$snapshot/game.sqlite" 'PRAGMA integrity_check;'
sqlite3 -readonly "$snapshot/game.sqlite" 'SELECT count(*) FROM players;'
test -s "$snapshot/invite.key" && test -s "$snapshot/admin.hash"
```

Ожидаемый результат проверки целостности — `ok`. Для пробного запуска восстановите файлы в отдельный каталог и укажите его в `KINORACE_DATA_DIR`. Проверьте открытие админки, профили, отзывы и незавершённый ход. При реальном восстановлении отзовите восстановленные сессии и замените приглашения через админку. Пароль администратора и пароль restic храните отдельно.
