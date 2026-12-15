#!/bin/sh
# Yedekten geri yükleme. DİKKAT: mevcut veritabanı yedekteki hâliyle DEĞİŞTİRİLİR; dosyalar yedekten geri yazılır.
# Kullanım:  sh scripts/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/storage-YYYYMMDD-HHMMSS.tar.gz
set -eu
DB_DUMP="$1"
STORAGE_TAR="$2"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"

printf "Veritabanı ve dosyalar %s / %s ile değiştirilecek. Devam için EVET yazın: " "$DB_DUMP" "$STORAGE_TAR"
read -r answer
[ "$answer" = "EVET" ] || { echo "İptal edildi."; exit 1; }

# Önce iki arşivin de okunabildiği doğrulanır: bozuk yedek hiçbir şeye dokunmadan reddedilir.
$COMPOSE exec -T db pg_restore --list < "$DB_DUMP" > /dev/null
tar -tzf "$STORAGE_TAR" > /dev/null

$COMPOSE stop app
$COMPOSE exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$DB_DUMP"
# Dosyalar mevcutların üzerine açılır, hiçbir dosya silinmez. Yedekten sonra yüklenmiş dosyalar diskte kalır
# ama veritabanında kaydı olmadığı için erişilemez.
$COMPOSE run --rm --no-deps -T --entrypoint tar app -C /data -xzf - < "$STORAGE_TAR"
$COMPOSE start app
echo "Geri yükleme tamam. /api/health kontrol edin."
