#!/usr/bin/env bash
# Nightly backup of every app's SQLite database (+ etapp photos), one folder per app:
#   $BACKUP_DIR/<app>/<date>_<time>.db   (etapp also <date>_<time>-uploads.tar.gz)
#   $BACKUP_DIR/<app>/<date>_<time>.session-secret   for an app that made its own
# Uses sqlite3's online .backup, which is safe while the apps are running.
# Needs: sqlite3 and bash (the service installs both).
# DATA_DIR is where the apps keep their data (the stack's APP_SUITE_DATA_DIR in Komodo).
# BACKUP_DIR should be on another disk than DATA_DIR, and must already exist: if the disk isn't
# mounted the folder is missing and the script stops instead of filling the system disk.
# Runs every night in the `backup` service of compose.yml (DATA_DIR=/data, BACKUP_DIR=/backup there).
# By hand on the host: DATA_DIR=<the stack's APP_SUITE_DATA_DIR> BACKUP_DIR=/media/backup ./backup.sh
set -euo pipefail

DATA_DIR="${DATA_DIR:?set DATA_DIR to the apps data folder}"
BACKUP_DIR="${BACKUP_DIR:?set BACKUP_DIR to the backup folder (on another disk)}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"

[ -d "$BACKUP_DIR" ] || { echo "error: $BACKUP_DIR does not exist (is the backup disk mounted?)" >&2; exit 1; }
# Never a disk's root or /media itself: the disk holds other things (films) that must never be touched.
case "$(cd "$BACKUP_DIR" && pwd -P)" in
  /|/media|/mnt|/home) echo "error: BACKUP_DIR must be its own folder, e.g. /media/backup" >&2; exit 1 ;;
esac

APPS="runplan:fartlek shopsplit:kvitt etapp:etapp garden:garden pil:pil notis:notis recept:recept rose:rose klapp:klapp hundora:hundora stjarnklart:stjarnklart"

# Data folder → app name. Fartlek and Kvitt still keep their data in runplan/ and shopsplit/.
for pair in $APPS; do
  folder="${pair%%:*}" app="${pair##*:}"
  # Only app.db: demo/ holds visitors' throwaway demo databases and is left out on purpose.
  db="$DATA_DIR/$folder/app.db"
  [ -f "$db" ] || { echo "skip $app (no database yet)"; continue; }
  mkdir -p "$BACKUP_DIR/$app"
  sqlite3 "$db" ".backup '$BACKUP_DIR/$app/$STAMP.db'"
  # The session secret an app made itself. Without it a restored database has everybody signed out.
  if [ -f "$DATA_DIR/$folder/session-secret" ]; then
    (umask 077 && cp "$DATA_DIR/$folder/session-secret" "$BACKUP_DIR/$app/$STAMP.session-secret")
  fi
  echo "backed up $app"
done
if [ -d "$DATA_DIR/etapp/uploads" ]; then
  mkdir -p "$BACKUP_DIR/etapp"
  tar -czf "$BACKUP_DIR/etapp/$STAMP-uploads.tar.gz" -C "$DATA_DIR/etapp" uploads
  echo "backed up etapp uploads"
fi

# Keep KEEP_DAYS days. Only inside the app folders this script writes, and only its own file names:
# nothing else under BACKUP_DIR, and nothing outside it, is ever deleted.
for pair in $APPS; do
  dir="$BACKUP_DIR/${pair##*:}"
  [ -d "$dir" ] || continue
  find "$dir" -mindepth 1 -maxdepth 1 -type f \( -name '20??-??-??_????.db' -o -name '20??-??-??_????.session-secret' -o -name '20??-??-??_????-uploads.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
done
echo "done: $STAMP"
