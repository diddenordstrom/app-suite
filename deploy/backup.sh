#!/usr/bin/env bash
# Nightly backup of every app's SQLite database (+ etapp photos), one folder per app:
#   $BACKUP_DIR/<app>/<date>_<time>.db   (etapp also <date>_<time>-uploads.tar.gz)
# Uses sqlite3's online .backup, which is safe while the apps are running.
# Needs: sqlite3 on the host (apt install sqlite3).
# DATA_DIR is where the apps keep their data (the stack's APP_SUITE_DATA_DIR in Komodo).
# BACKUP_DIR should be on another disk than DATA_DIR, and must already exist: if the disk isn't
# mounted the folder is missing and the script stops instead of filling the system disk.
# Cron example (03:15 every night), running the copy Komodo keeps checked out:
#   15 3 * * * DATA_DIR=/home/didrik/stacks/app-suite/data BACKUP_DIR=/media/backup /etc/komodo/stacks/app-suite/deploy/backup.sh >> /home/didrik/stacks/app-suite/backup.log 2>&1
set -euo pipefail

DATA_DIR="${DATA_DIR:?set DATA_DIR to the apps data folder}"
BACKUP_DIR="${BACKUP_DIR:?set BACKUP_DIR to the backup folder (on another disk)}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"

[ -d "$BACKUP_DIR" ] || { echo "error: $BACKUP_DIR does not exist (is the backup disk mounted?)" >&2; exit 1; }

# Data folder → app name. Fartlek and Kvitt still keep their data in runplan/ and shopsplit/.
for pair in runplan:fartlek shopsplit:kvitt etapp:etapp garden:garden pil:pil; do
  folder="${pair%%:*}" app="${pair##*:}"
  # Only app.db: demo/ holds visitors' throwaway demo databases and is left out on purpose.
  db="$DATA_DIR/$folder/app.db"
  [ -f "$db" ] || { echo "skip $app (no database yet)"; continue; }
  mkdir -p "$BACKUP_DIR/$app"
  sqlite3 "$db" ".backup '$BACKUP_DIR/$app/$STAMP.db'"
  echo "backed up $app"
done
if [ -d "$DATA_DIR/etapp/uploads" ]; then
  mkdir -p "$BACKUP_DIR/etapp"
  tar -czf "$BACKUP_DIR/etapp/$STAMP-uploads.tar.gz" -C "$DATA_DIR/etapp" uploads
  echo "backed up etapp uploads"
fi

# Keep KEEP_DAYS days. Only files this script writes, so anything else on the disk is left alone.
find "$BACKUP_DIR" -mindepth 2 -maxdepth 2 -type f \( -name '20*.db' -o -name '20*-uploads.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
echo "done: $STAMP"
