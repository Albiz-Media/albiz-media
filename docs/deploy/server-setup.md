# First server setup

## Size

These are estimates; check the real use after the first deploys.

| Setup | CPU / RAM / disk |
|---|---|
| The server also builds the image (self-hosted runner) | 4 vCPU / 8 GB / 80 GB |
| GitHub builds, the server only runs | 2 vCPU / 4 GB / 40 GB |

On a server shared with other projects, check that the ports in
`deploy/<env>.env` are free (`ss -ltnp`).

## Steps (Ubuntu 24.04)

1. **Updates and firewall.** Allow SSH, 80 and 443 only. The stack listens on
   127.0.0.1, so its ports need no firewall rule.
2. **Docker Engine** with the Compose (2.23.1 or newer) and Buildx plugins,
   from Docker's own repository.
3. **A deploy user** in the `docker` group, with SSH keys only. Docker group
   access is as powerful as root.
4. **The stack directory**, writable by that user:
   `sudo install -d -o deploy -g deploy /opt/albiz-vps`
5. **Connect GitHub**, one of:
   - *Self-hosted runner* (default): register it for this repository as the
     deploy user, install it as a service, give it the label
     `albiz-vps-production` or `albiz-vps-development`. It needs `git`, `curl`
     and `python3`.
   - *SSH*: set `DEPLOY_MODE=ssh`, `DEPLOY_RUNNER=["ubuntu-latest"]` and the
     `SSH_*` secrets. In `sshd_config` set `MaxSessions 64`. `SSH_KNOWN_HOSTS`
     comes from `ssh-keyscan <server>`, checked against the server's own key.
6. **Reverse proxy with TLS.** With CloudPanel: add the site as a reverse proxy
   to `http://127.0.0.1:3030`, issue the certificate, then add the settings from
   [infra/nginx/albiz.conf.example](../../infra/nginx/albiz.conf.example).
   The forwarded-address lines matter for security.
7. **GitHub environments:** fill them in ([README.md](README.md),
   [environment.md](environment.md)).
8. **First deploy:** `ALLOW_NEW_STACK=true`, run **Build and Deploy**, then
   delete that variable.
9. **Check:** `curl https://<domain>/api/health`, then sign in and upload a
   picture.

After the first push of the image, the GHCR package
`albiz-media/albiz-media/app` must be linked to this repository with write
access (it is automatic when the workflow creates it).

Nothing is kept on the server between deploys except images, containers and
volumes. Old images pile up: remove them now and then with
`docker image prune -a --filter "until=720h"` (this also removes rollback
copies, which are then pulled from GHCR again).
