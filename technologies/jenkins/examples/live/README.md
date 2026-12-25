# Lab: a controller from files

One controller, one agent, a shop with two branches and a shared library. Everything comes from the files in this folder.

```bash
docker compose -f examples/live/docker-compose.yml up -d --build --wait
npm run test:integration
docker compose -f examples/live/docker-compose.yml down -v
```

```mermaid
flowchart LR
    Y["jenkins.yaml and plugins.txt"] --> C["controller, 0 executors"]
    G["repositories shop and library"] --> C
    C --> A["agent linux, 3 executors"]
    A -->|"only main"| D["deployment behind lock and milestone"]
```

The page is `http://127.0.0.1:18080`. The passwords in `docker-compose.yml` are example values for this lab only. The port is open on your own computer only.

| File | Content |
| :-- | :-- |
| [`controller/Dockerfile`](controller/Dockerfile) | Image with fixed plugins |
| [`controller/jenkins.yaml`](controller/jenkins.yaml) | Users, rights, agent, credential, library and jobs |
| [`shop/Jenkinsfile`](shop/Jenkinsfile) | The pipeline of the shop |
| [`library`](library/vars/deployShop.groovy) | The step `deployShop` and its class |
| [`live.test.ts`](live.test.ts) | Checks over the API |

The tests expect a fresh lab, because they look at build number 1. Run `down -v` before you start them again.

Two things are only for a lab: the repositories are folders inside of the controller, and the secret of the agent is handed over through a shared volume. A real installation uses a Git server and a secret store.

## Things to try

1. Remove the milestone inside of the lock in `deployShop.groovy` and run `npm run test:scala`. Which test fails, and why does the live test of the shop stay green?
2. Add an agent in the interface, restart the controller and look for it.
3. Change `price.txt` to `0` and run the tests of the shop with `./build.sh test`. The command returns 0. What result does the build have, and does `main` still deploy?
