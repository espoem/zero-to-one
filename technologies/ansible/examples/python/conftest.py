from pathlib import Path

import pytest

from lib.ansible_lab import AnsibleLab


@pytest.fixture
def lab(tmp_path: Path) -> AnsibleLab:
    return AnsibleLab(tmp_path)
