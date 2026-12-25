"""Module 13: administration tasks with their checks in a container."""

import os
import subprocess
from functools import cache
from pathlib import Path

import pytest

from lib.ansible_lab import AnsibleLab

IMAGE = "registry.fedoraproject.org/fedora:45"


@cache
def practice() -> dict[str, str]:
    """Runs all practice tasks once and returns the answer for each of them."""
    cli = os.environ.get("CONTAINER_CLI", "docker")
    folder = Path(__file__).parent / "practice"
    try:
        subprocess.run([cli, "info"], capture_output=True, check=True, timeout=30)
    except FileNotFoundError, subprocess.SubprocessError:
        pytest.skip("no container engine is running")
    command = [
        cli,
        "run",
        "--rm",
        "-v",
        f"{folder}:/practice:ro",
        IMAGE,
        "bash",
        "/practice/run.sh",
    ]
    done = subprocess.run(command, capture_output=True, text=True, timeout=900)
    assert done.returncode == 0, done.stdout + done.stderr
    print(done.stdout)
    return dict(line.split(": ", 1) for line in done.stdout.splitlines() if ": " in line)


@pytest.mark.integration
def test_the_package_source_and_packages_are_there() -> None:
    assert practice()["01-packages"] == "ok"


@pytest.mark.integration
def test_the_account_has_its_groups_and_sudo() -> None:
    assert practice()["02-accounts"] == "ok"


@pytest.mark.integration
def test_new_files_in_the_shared_folder_belong_to_the_group() -> None:
    assert practice()["03-shared-folder"] == "ok"


@pytest.mark.integration
def test_the_schedule_belongs_to_the_account() -> None:
    assert practice()["04-schedule"] == "ok"


@pytest.mark.integration
def test_the_restored_file_equals_the_original() -> None:
    assert practice()["05-archive"] == "ok"


@pytest.mark.integration
def test_the_report_contains_facts_and_a_default() -> None:
    assert practice()["06-report"] == "ok"


@pytest.mark.integration
def test_only_a_fixed_salt_gives_the_same_password_hash_again() -> None:
    assert practice()["password hashes"] == "2 random, 1 with a salt"


def test_a_renamed_schedule_leaves_the_old_one(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - ansible.builtin.cron:
            name: NAME
            cron_file: "{{ dest }}/schedule"
            user: deploy
            hour: "2"
            job: /usr/local/bin/shop-backup
    """
    assert lab.play(playbook.replace("NAME", "shop backup")).code == 0
    assert lab.play(playbook.replace("NAME", "nightly backup")).code == 0
    assert lab.read("hosts/web1/schedule").count("shop-backup") == 2
