#!/bin/sh
# Makes a compressed copy of the whole database and removes copies older than 30 days.
#
#   MONGO_URI='mongodb+srv://...' BACKUP_DIR=/var/backups/school sh scripts/backup.sh
#
# Needs `mongodump` (MongoDB Database Tools). Schedule it nightly (cron, or your host's scheduler), then COPY the
# files off the server (object storage, another machine) because a backup on the same disk is not a backup.
# If you use MongoDB Atlas, its built-in continuous backups do this better: use those and treat this as a spare.
set -eu
: "${MONGO_URI:?Set MONGO_URI to the database connection string}"
DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
mkdir -p "$DIR"
OUT="$DIR/school-$STAMP.archive.gz"
mongodump --uri="$MONGO_URI" --archive="$OUT" --gzip --quiet
[ -s "$OUT" ] || { echo "Backup is empty: something went wrong" >&2; rm -f "$OUT"; exit 1; }
find "$DIR" -name 'school-*.archive.gz' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $OUT ($(du -h "$OUT" | cut -f1))"
# Restore (to an EMPTY or staging database first!):
#   mongorestore --uri="$MONGO_URI" --archive="$OUT" --gzip --drop
