#!/bin/sh
# Üretim yedeği: PostgreSQL (pg_dump, özel biçim) + yüklenen dosyalar (storage birimi).
# Kullanım (sunucuda, proje dizininde):  sh scripts/backup.sh [hedef_dizin]
# Önerilen: cron ile günlük, 14 gün saklama; yedekleri sunucu dışına (ör. şifreli nesne deposu) kopyalayın.
set -eu
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
DEST="${1:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST"
umask 077

$COMPOSE exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$DEST/db-$STAMP.dump"
$COMPOSE run --rm --no-deps -T --entrypoint sh app -c 'tar -C /data -czf - storage' > "$DEST/storage-$STAMP.tar.gz"

# Bütünlük kontrolü: arşiv listelenebilmeli.
$COMPOSE exec -T db pg_restore --list < "$DEST/db-$STAMP.dump" > /dev/null
tar -tzf "$DEST/storage-$STAMP.tar.gz" > /dev/null

find "$DEST" -name 'db-*.dump' -mtime +14 -delete
find "$DEST" -name 'storage-*.tar.gz' -mtime +14 -delete
echo "Yedek tamam: $DEST/db-$STAMP.dump, $DEST/storage-$STAMP.tar.gz"
