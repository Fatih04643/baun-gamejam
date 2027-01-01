#!/bin/sh
# Açılışta bekleyen migrasyonları uygular, ardından sunucuyu başlatır.
# Örnek veri yalnızca SEED_ON_START=1 ise (ilk kurulum/demo) yüklenir; seed tekrar çalıştırılabilir (var olanı atlar).
set -e

# Railway gibi platformlar birimi root'a ait bağlar ve konteyneri root olarak başlatmayı gerektirir
# (RAILWAY_RUN_UID=0). Bu durumda yalnızca depolama klasörünün sahipliği düzeltilir; uygulama yine
# yetkisiz "app" kullanıcısıyla çalışır.
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$STORAGE_DIR"
  chown -R app:app "$STORAGE_DIR"
  exec env HOME=/app setpriv --reuid=app --regid=app --init-groups sh "$0" "$@"
fi

npx prisma migrate deploy
if [ "$SEED_ON_START" = "1" ]; then
  npx tsx prisma/seed.ts
fi
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
