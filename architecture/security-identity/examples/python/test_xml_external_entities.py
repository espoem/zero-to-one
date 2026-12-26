"""XML external entities (Module 11): the parser setting decides if a document can read a file."""

from __future__ import annotations

import io
import xml.etree.ElementTree as ElementTree
import xml.sax
from pathlib import Path
from xml.sax.handler import ContentHandler, feature_external_ges

import pytest


class TextCollector(ContentHandler):
    def __init__(self) -> None:
        super().__init__()
        self.text = ""

    def characters(self, content: str) -> None:
        self.text += content


def parse(document: str, *, external_entities: bool) -> str:
    collector = TextCollector()
    parser = xml.sax.make_parser()
    parser.setContentHandler(collector)
    parser.setFeature(feature_external_ges, external_entities)
    parser.parse(io.BytesIO(document.encode()))
    return collector.text


@pytest.fixture
def document(tmp_path: Path) -> str:
    secret = tmp_path / "secret.txt"
    secret.write_text("database-password")
    return f'<!DOCTYPE order [<!ENTITY x SYSTEM "{secret.as_uri()}">]><order>&x;</order>'


def test_enabled_external_entities_copy_a_local_file_into_the_document(document: str) -> None:
    assert parse(document, external_entities=True) == "database-password"


def test_disabled_external_entities_leave_the_file_unread(document: str) -> None:
    assert parse(document, external_entities=False) == ""


def test_expat_stops_exponential_entity_expansion() -> None:
    levels = "".join(f'<!ENTITY e{level} "{f"&e{level - 1};" * 10}">' for level in range(1, 9))
    bomb = f'<!DOCTYPE order [<!ENTITY e0 "{"x" * 30}">{levels}]><order>&e8;</order>'
    assert len(bomb) < 1000  # it would expand to 3 GB
    with pytest.raises(ElementTree.ParseError, match="amplification"):
        ElementTree.fromstring(bomb)
