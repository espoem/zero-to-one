import os
import uuid

import pytest
from confluent_kafka.schema_registry import SchemaRegistryClient
from confluent_kafka.schema_registry.avro import AvroDeserializer, AvroSerializer
from confluent_kafka.schema_registry.error import SchemaRegistryError
from confluent_kafka.serialization import MessageField, SerializationContext

V1 = '{"type":"record","name":"Order","fields":[{"name":"id","type":"string"}]}'
V2 = (
    '{"type":"record","name":"Order","fields":[{"name":"id","type":"string"},'
    '{"name":"currency","type":"string","default":"EUR"}]}'
)


@pytest.fixture
def registry() -> SchemaRegistryClient:
    url = os.environ.get("SCHEMA_REGISTRY", "http://localhost:8081")
    client = SchemaRegistryClient({"url": url, "max.retries": 0, "timeout": 10})
    try:
        client.get_subjects()
    except Exception:
        pytest.skip(f"registry not reachable on {url}")
    return client


@pytest.mark.integration
def test_the_official_serializer_registers_schemas_unless_told_otherwise(
    registry: SchemaRegistryClient,
) -> None:
    topic = f"orders-{uuid.uuid4().hex[:8]}"
    context = SerializationContext(topic, MessageField.VALUE)
    strict = AvroSerializer(registry, V1, conf={"auto.register.schemas": False})
    with pytest.raises(SchemaRegistryError):
        strict({"id": "o-1"}, context)

    data = AvroSerializer(registry, V1)({"id": "o-1"}, context)
    assert data is not None and data[0] == 0
    assert registry.get_versions(f"{topic}-value") == [1]
    assert AvroDeserializer(registry, V2)(data, context) == {"id": "o-1", "currency": "EUR"}
