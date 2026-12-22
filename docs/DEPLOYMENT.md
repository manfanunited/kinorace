# Выкладка Киногонки

GitHub Actions собирает онлайн-версию на Node.js 24, проверяет запуск API из архива и создаёт пробный снимок SQLite. В успешном запуске Actions лежит артефакт с архивом `kinorace-COMMIT.tar.gz` и его SHA-256. Выкладка на VPS выполняется вручную по SSH.

## Подготовка VPS

Нужен Linux с systemd, Node.js 24 по пути `/usr/bin/node`, Caddy, sqlite3, curl, tar и flock. Для домена настройте DNS-запись на VPS и откройте входящие порты 80 и 443 для Caddy. Node слушает только `127.0.0.1:8787`. Релизы хранятся в `/opt/kinorace/releases`, данные партии в `/var/lib/kinorace`, резервные копии — в `/var/backups/kinorace` на том же VPS.

Перенесите каталог `deploy/` из выбранного артефакта на сервер. Из его родительской папки выполните:

```bash
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin kinorace
sudo install -d -m 0700 /etc/kinorace
sudo install -m 0600 deploy/kinorace.env.example /etc/kinorace/game.env
sudo install -m 0644 deploy/kinorace.service deploy/kinorace-backup@.service deploy/kinorace-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
```

В `game.env` задайте публичный HTTPS-адрес. Дневной лимит включён по умолчанию. Перенесите блок из `deploy/Caddyfile` в конфигурацию Caddy и замените `game.example.com` на домен игры. Если VPS обслуживает другие сайты, добавьте отдельный блок. Проверьте конфигурацию через `sudo caddy validate --config /etc/caddy/Caddyfile`, затем запустите или перезагрузите Caddy.

Чтобы включить рейтинг Кинопоиска, зарегистрируйтесь в [Kinopoisk API Unofficial](https://kinopoiskapiunofficial.tech/) и скопируйте API-ключ из [профиля](https://kinopoiskapiunofficial.tech/profile). На VPS откройте `sudoedit /etc/kinorace/game.env`, задайте `KINORACE_KINOPOISK_API_KEY=ваш_ключ` и выполните `sudo systemctl restart kinorace`. Сервер начинает запрос рейтинга при выборе тайтла рулеткой или по ссылке. Без ключа или оценки у источника карточка отображается с прочерком.

Постеры тайтлов с IMDb ID онлайн-версия загружает через домен игры. VPS обращается к IMDb и может использовать постер Кинопоиска как резервный источник при настроенном ключе.

## Установка и обновления

Скопируйте архив и его файл `.sha256` в один каталог на VPS. Для первой установки используйте скрипт из артефакта. При первой установке скрипт выведет сгенерированный пароль администратора в SSH-терминал — сохраните его в менеджере паролей.

```bash
sudo bash deploy/install-release.sh /путь/kinorace-COMMIT.tar.gz
sudo systemctl enable kinorace.service
sudo systemctl start kinorace-backup@daily.service
sudo systemctl enable --now kinorace-backup.timer
```

Скрипт сохраняет SQLite между релизами, создаёт локальную копию перед переключением версии и проверяет `/api/health`. Если запуск не удался и версия схемы совпадает с исходной, он возвращает предыдущий релиз. При изменившейся схеме API остаётся остановленным до разбора журналов. Если в релизе меняются файлы systemd или Caddy, обновите их на VPS и перечитайте конфигурацию соответствующей службы.

Проверка снаружи и расписания:

```bash
curl -fsS https://game.example.com/api/health
sudo systemctl list-timers kinorace-backup.timer
sudo journalctl -u kinorace-backup@daily.service -n 25
sudo du -sh /var/backups/kinorace
```

Откройте `/admin`, создайте тестового игрока, войдите по приглашению и сделайте ход. После перезапуска API и следующей выкладки позиция и история должны сохраниться.

## Локальные резервные копии

Таймер запускает копирование каждый день в 03:15 по GMT+5. Снимок SQLite создаётся через Online Backup API и проходит `integrity_check`, затем архивируется в `/var/backups/kinorace/daily`. Перед обновлением создаётся отдельный архив в `before-release`. Папки доступны только root. Хранятся семь ежедневных копий, три копии перед релизом и одна финальная копия. Архивы занимают место на VPS, поэтому периодически проверяйте свободное пространство.

Ручные команды:

```bash
sudo systemctl start kinorace-backup@daily.service
sudo systemctl start kinorace-backup@final.service
sudo ls -lh /var/backups/kinorace/daily /var/backups/kinorace/before-release /var/backups/kinorace/final
```

Чтобы проверить копию, распакуйте её в отдельный временный каталог и проверьте целостность базы:

```bash
restore_dir=$(mktemp -d)
sudo tar -xzf /var/backups/kinorace/daily/ИМЯ_АРХИВА.tar.gz -C "$restore_dir"
sudo sqlite3 -readonly "$restore_dir/game.sqlite" 'PRAGMA integrity_check;'
sudo sqlite3 -readonly "$restore_dir/game.sqlite" 'SELECT count(*) FROM players;'
sudo test -s "$restore_dir/invite.key" && sudo test -s "$restore_dir/admin.hash"
sudo rm -rf -- "$restore_dir"
```

Ожидаемый результат `integrity_check` — `ok`. Для пробного восстановления запускайте API с копией в отдельном каталоге `KINORACE_DATA_DIR`, не поверх текущей партии. Копии лежат на том же VPS, поэтому они помогают при ошибочном обновлении или повреждении базы, но не защитят при потере самого сервера. Для небольшой временной игры это принятый компромисс.
