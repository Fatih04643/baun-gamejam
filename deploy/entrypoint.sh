#!/bin/sh
# Açılışta bekleyen migrasyonları uygular, ardından sunucuyu başlatır.
# Örnek veri yalnızca SEED_ON_START=1 ise (ilk kurulum/demo) yüklenir; seed tekrar çalıştırılabilir (var olanı atlar).
set -e
npx prisma migrate deploy
if [ "$SEED_ON_START" = "1" ]; then
  npx tsx prisma/seed.ts
fi
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
