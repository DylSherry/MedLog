# MedLog server

An optional small server for a Raspberry Pi. It sends dose reminders and keeps locked weekly backups.

It stores reminder times, buying-alert times and locked files. It never receives medication names in reminders, and it can't open the backups.

## Set up

Needs Docker, Docker Compose and Tailscale 1.38.3 or later.

```bash
git clone https://github.com/DylSherry/MedLog.git ~/medlog
cd ~/medlog/server
docker compose up -d --build
curl http://127.0.0.1:8787/health        # {"ok":true}
tailscale serve status                   # check port 8443 isn't used already
sudo tailscale funnel --bg --https=8443 8787
docker compose exec medlog node main.mjs code https://YOUR-PI.YOUR-TAILNET.ts.net:8443
```

Paste the printed code into MedLog under **Settings > Reminders and backup**. The code is a password: never post it anywhere.

## Family view

The owner can share a list of medicines with a family member from **Settings > Family view**. That phone gets its own code, which can only read the shared list and mark things as bought. It can't reach the backups or reminders.

The list is locked on the owner's phone. The key travels only inside the family code, never to this server. Turning sharing off deletes the list and ends the code at once.

## Look after it

```bash
docker compose logs --tail 20            # what it has been doing
git pull && docker compose up -d --build # update
sudo tailscale funnel --https=8443 off   # take it off the internet
```

If it doesn't come back after a reboot:

```bash
systemctl is-enabled docker tailscaled   # both should say enabled
docker ps -a --filter name=medlog        # no row means something removed it, such as `docker compose down`
docker compose up -d                     # start it again
```

Everything it stores is in `server/data`. Keep that folder: it holds the backups and the keys that reminders depend on.
