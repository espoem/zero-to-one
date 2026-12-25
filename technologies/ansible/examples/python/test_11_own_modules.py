"""Module 11: an own module and an own plugin."""

import json
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.ansible_lab import AnsibleLab
from library.json_setting import desired

PLAY = """
- hosts: web1
  gather_facts: false
  tasks:
    - name: Set
      json_setting: {path: "{{ dest }}/app.json", key: port, value: 80}
"""


@pytest.fixture
def own(lab: AnsibleLab, monkeypatch: pytest.MonkeyPatch) -> AnsibleLab:
    from pathlib import Path

    lab.env["ANSIBLE_LIBRARY"] = str(Path(__file__).parent / "library")
    return lab


def test_the_module_changes_the_file_once(own: AnsibleLab) -> None:
    assert own.play(PLAY).stats("web1")["changed"] == 1
    assert own.play(PLAY).stats("web1")["changed"] == 0
    assert json.loads(own.read("hosts/web1/app.json")) == {"port": 80}


def test_the_module_keeps_foreign_keys(own: AnsibleLab) -> None:
    own.write("hosts/web1/app.json", '{"name": "shop", "port": 1}')
    own.play(PLAY)
    assert json.loads(own.read("hosts/web1/app.json")) == {"name": "shop", "port": 80}


def test_the_module_supports_check_mode(own: AnsibleLab) -> None:
    run = own.play(PLAY, "--check", "--diff")
    assert run.results("Set")["web1"]["diff"]["after"] == {"port": 80}
    assert not (own.root / "hosts/web1/app.json").exists()


def test_a_broken_file_is_an_error_and_stays_untouched(own: AnsibleLab) -> None:
    own.write("hosts/web1/app.json", "{ broken")
    run = own.play(PLAY)
    assert run.code == 2
    assert "is not valid JSON" in run.results("Set")["web1"]["msg"]
    assert own.read("hosts/web1/app.json") == "{ broken"


def test_a_missing_option_is_reported_before_the_module_works(own: AnsibleLab) -> None:
    run = own.play(PLAY.replace(", value: 80", ""))
    assert run.code == 2
    assert "value" in run.results("Set")["web1"]["msg"]


values = st.one_of(st.integers(), st.text(), st.booleans())


@given(
    st.dictionaries(st.text(), values), st.text(), values, st.sampled_from(["present", "absent"])
)
def test_a_second_application_changes_nothing(
    current: dict[str, Any], key: str, value: Any, state: str
) -> None:
    once = desired(current, key, value, state)
    assert desired(once, key, value, state) == once
    assert {k: v for k, v in once.items() if k != key} == {
        k: v for k, v in current.items() if k != key
    }
