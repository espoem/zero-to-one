"""Releases a good and a broken version while a client keeps buying."""

import shutil
import sys
import tempfile
from pathlib import Path

from demo.shop import BROKEN, Client, Shop
from lib.ansible_lab import AnsibleLab, Run

HOSTS = ("web1", "web2", "web3")


def inventory(root: Path, shops: dict[str, Shop]) -> str:
    web = "".join(f"        {host}: {{shop_port: {shop.port}}}\n" for host, shop in shops.items())
    return f"""\
all:
  vars:
    ansible_connection: local
    ansible_python_interpreter: {sys.executable}
    balancer_dir: {root}/balancer
    shop_dir: {root}/hosts/{{{{ inventory_hostname }}}}
  hosts:
    balancer:
  children:
    web:
      hosts:
{web}"""


def release(lab: AnsibleLab, version: str, last_good: str) -> Run:
    values = f"release_version={version} release_last_good={last_good}"
    return lab.command("ansible-playbook", "release.yml", "-e", values)


def main() -> None:
    with tempfile.TemporaryDirectory() as folder:
        lab = AnsibleLab(Path(folder))
        shutil.copytree(Path(__file__).parent / "project", lab.root, dirs_exist_ok=True)
        shops: dict[str, Shop] = {}
        for host in HOSTS:
            lab.write(f"hosts/{host}/app.json", '{"version": "1.0"}\n')
            shops[host] = Shop(lab.root / "hosts" / host)
            lab.write(f"balancer/{host}", f"{shops[host].port}\n")
        lab.write("inventory.yml", inventory(lab.root, shops))

        def versions() -> list[str]:
            return [shop.version for shop in shops.values()]

        with Client(lab.root / "balancer") as client:
            good = release(lab, "2.0", "1.0")
            assert good.code == 0, good.out + good.err
            assert versions() == ["2.0"] * 3
            print(f"Release 2.0: exit code {good.code}, versions {versions()}")

            again = release(lab, "2.0", "1.0")
            assert again.code == 0
            assert not any("Restart the shop" in name for name in again.order())
            print("Release 2.0 again: no restart")

            broken = release(lab, BROKEN, "2.0")
            assert broken.code != 0
            assert versions() == ["2.0"] * 3
            tried = list(broken.results("Check the health"))
            assert tried == ["web1"]
            print(
                f"Release {BROKEN}: exit code {broken.code}, tried on {tried}, versions {versions()}"
            )
        for shop in shops.values():
            shop.server.shutdown()
        assert client.answers["failed"] == 0, client.answers
        assert client.answers["2.0"] > 0
        print(f"Requests during all releases: {client.answers.total()}, failed: 0")


if __name__ == "__main__":
    main()
