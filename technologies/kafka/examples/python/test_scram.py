import base64
import unicodedata

from lib.scram import Hash, client_proof, create_credential, server_signature, verify_proof

# The example of RFC 7677, section 3.
_MESSAGES = (
    "n=user,r=rOprNGfwEbeRWgbNEkqO,"
    "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,"
    "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0"
)
_SALT = base64.b64decode("W22ZaJ0SNY7soEsUEjb6gQ==")


def test_scram_gives_the_values_of_the_example_in_rfc_7677() -> None:
    credential = create_credential("sha256", "pencil", _SALT, 4096)
    proof = client_proof("sha256", "pencil", _SALT, 4096, _MESSAGES)
    assert base64.b64encode(proof).decode("ascii") == (
        "dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ="
    )
    assert verify_proof(credential, proof, _MESSAGES) is True
    assert base64.b64encode(server_signature(credential, _MESSAGES)).decode("ascii") == (
        "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4="
    )


def test_a_proof_is_useless_for_another_login() -> None:
    hashes: tuple[Hash, ...] = ("sha256", "sha512")
    for hash_name in hashes:
        credential = create_credential(hash_name, "pencil", _SALT, 4096)
        proof = client_proof(hash_name, "pencil", _SALT, 4096, _MESSAGES)
        assert verify_proof(credential, proof, _MESSAGES.replace("k0", "k1")) is False
        wrong_proof = client_proof(hash_name, "pen", _SALT, 4096, _MESSAGES)
        assert verify_proof(credential, wrong_proof, _MESSAGES) is False


def test_the_same_accented_password_in_two_unicode_forms_does_not_match() -> None:
    composed = unicodedata.normalize("NFC", "heslo-é")
    decomposed = unicodedata.normalize("NFD", "heslo-é")
    credential = create_credential("sha256", composed, _SALT, 4096)
    proof = client_proof("sha256", decomposed, _SALT, 4096, _MESSAGES)
    assert verify_proof(credential, proof, _MESSAGES) is False
