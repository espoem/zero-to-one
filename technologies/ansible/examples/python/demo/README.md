# Demo: a rolling release

Three shop servers stand behind a load balancer. A client buys all the time. Ansible releases a good version, releases it again, and then tries a broken one.

```bash
mise exec -- npm run demo:e2e
```

```mermaid
sequenceDiagram
    participant A as Ansible
    participant L as Load balancer
    participant S as Shop on one host
    A->>L: take the host out
    A->>S: wait until no request is active
    A->>S: write the configuration, restart
    A->>S: health check
    alt healthy
        A->>L: put the host back, next host
    else not healthy
        A->>S: install the last good version
        A->>L: put the host back
        A->>A: stop the release
    end
```

| Step | Result |
| :-- | :-- |
| Version 2.0 | All three hosts change one after the other |
| Version 2.0 again | No change and no restart |
| Version 3.0, which is broken | The first host fails its check, goes back to 2.0, and the release stops |
| The client | No failed request during all three runs |

The load balancer is a folder with one file for each host. The servers are small HTTP servers in the script, and [the playbook](project/release.yml) is a normal one that could run against real hosts with other values.

## Things to try

1. Remove the task that waits for active requests. The numbers stay good here, because the restart does not cut connections. Think about which servers behave differently.
2. Rename `release_version` to `shop_version` in the playbook and in [`rolling_release.py`](rolling_release.py). The rollback then installs the broken version again, because an extra variable wins over everything.
3. Remove the last task of the playbook. The release of 3.0 continues to the next hosts and ends with success.
