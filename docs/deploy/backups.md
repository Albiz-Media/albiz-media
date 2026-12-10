# Backups

For a **managed** database outside the stack (Supabase, Azure), use the
provider's backups and leave the `backup` profile off.

For the bundled database, `albiz-backup` runs `pg_dump` every night
(`BACKUP_SCHEDULE`, UTC), keeps `BACKUP_KEEP_DAYS` days in the `albiz_backups`
volume and uploads each file to Azure.

**A copy on the same server is not a backup.** Set `BACKUP_UPLOAD_URL`.

## Off-server copy

1. Create a private container, preferably in a **different** storage account
   from the media.
2. Create a SAS for the container with **create** and **write** only, so a
   stolen server cannot read or delete old backups. Note its expiry date.
3. Save the full container SAS URL as the secret `BACKUP_UPLOAD_URL`, in single
   quotes, and add the name to `deploy/<env>.secrets`.
4. Add a lifecycle rule on the account to delete blobs after, say, 30 days, and
   switch on soft delete.
5. Optional: `BACKUP_PING_URL` (a healthchecks.io check, daily period) so a
   missing backup raises an alert.

## Make one now

```bash
docker exec albiz-vps-albiz-backup-1 sh /backup-run.sh
docker exec albiz-vps-albiz-backup-1 ls -lh /backups
```

## Restore test (monthly)

Restores into a spare database; the live one is not touched.

```bash
P=albiz-vps
FILE=albiz-YYYYMMDDTHHMMSSZ.dump          # from the list above, or downloaded from Azure
docker exec $P-albiz-db-1 createdb -U albiz restore_test
docker exec $P-albiz-backup-1 cat /backups/$FILE |
  docker exec -i $P-albiz-db-1 pg_restore -U albiz -d restore_test \
    --no-owner --exit-on-error --single-transaction
docker exec $P-albiz-db-1 psql -U albiz -d restore_test -c 'select count(*) from "User";'
docker exec $P-albiz-db-1 dropdb -U albiz restore_test
```

## Real restore

Stop `albiz-app` and `albiz-cron`, take one more backup of the current state,
then:

```bash
docker exec $P-albiz-db-1 dropdb -U albiz --force albiz
docker exec $P-albiz-db-1 createdb -U albiz albiz
docker exec $P-albiz-backup-1 cat /backups/$FILE |
  docker exec -i $P-albiz-db-1 pg_restore -U albiz -d albiz \
    --no-owner --exit-on-error --single-transaction
```

Start the two containers again and check `/api/health`.
