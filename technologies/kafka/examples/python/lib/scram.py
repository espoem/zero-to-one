import hashlib
import hmac
from dataclasses import dataclass
from typing import Literal

type Hash = Literal["sha256", "sha512"]


@dataclass(frozen=True, slots=True)
class ScramCredential:
    """What the broker stores for a user. The password cannot be read from it."""

    hash: Hash
    salt: bytes
    iterations: int
    stored_key: bytes
    server_key: bytes


def create_credential(
    hash_name: Hash,
    password: str,
    salt: bytes,
    iterations: int,
) -> ScramCredential:
    salted = _salted_password(hash_name, password, salt, iterations)
    return ScramCredential(
        hash=hash_name,
        salt=salt,
        iterations=iterations,
        stored_key=_digest(hash_name, _hmac(hash_name, salted, "Client Key")),
        server_key=_hmac(hash_name, salted, "Server Key"),
    )


def client_proof(
    hash_name: Hash,
    password: str,
    salt: bytes,
    iterations: int,
    messages: str,
) -> bytes:
    """Client: proves the password for this one login.

    `messages` contains the nonces of both sides.
    """
    client_key = _hmac(
        hash_name,
        _salted_password(hash_name, password, salt, iterations),
        "Client Key",
    )
    return _xor(client_key, _hmac(hash_name, _digest(hash_name, client_key), messages))


def verify_proof(credential: ScramCredential, proof: bytes, messages: str) -> bool:
    """Broker: checks the proof with the stored key only."""
    if len(proof) != len(credential.stored_key):
        return False
    client_key = _xor(proof, _hmac(credential.hash, credential.stored_key, messages))
    return hmac.compare_digest(_digest(credential.hash, client_key), credential.stored_key)


def server_signature(credential: ScramCredential, messages: str) -> bytes:
    """Broker: proves to the client that it knows the user too."""
    return _hmac(credential.hash, credential.server_key, messages)


def _salted_password(hash_name: Hash, password: str, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac(
        hash_name,
        password.encode("utf-8"),
        salt,
        iterations,
        32 if hash_name == "sha256" else 64,
    )


def _hmac(hash_name: Hash, key: bytes, message: str) -> bytes:
    return hmac.digest(key, message.encode("utf-8"), hash_name)


def _digest(hash_name: Hash, data: bytes) -> bytes:
    return hashlib.new(hash_name, data).digest()


def _xor(left: bytes, right: bytes) -> bytes:
    return bytes(a ^ b for a, b in zip(left, right, strict=True))
