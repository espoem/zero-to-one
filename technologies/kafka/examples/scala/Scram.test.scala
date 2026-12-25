package kafkatrack

import java.text.Normalizer
import java.util.Base64
import org.apache.kafka.common.security.scram.internals.{
  ScramFormatter,
  ScramMechanism
}

class ScramSuite extends munit.FunSuite:
  // The example of RFC 7677, section 3.
  private val messages =
    "n=user,r=rOprNGfwEbeRWgbNEkqO," +
      "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0," +
      "s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096," +
      "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0"
  private val salt = Base64.getDecoder.decode("W22ZaJ0SNY7soEsUEjb6gQ==")

  test("SCRAM gives the values of the example in RFC 7677") {
    val credential = Scram.createCredential(Hash.Sha256, "pencil", salt, 4096)
    val proof = Scram.clientProof(Hash.Sha256, "pencil", salt, 4096, messages)
    assertEquals(
      Base64.getEncoder.encodeToString(proof),
      "dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ="
    )
    assertEquals(Scram.verifyProof(credential, proof, messages), true)
    assertEquals(
      Base64.getEncoder.encodeToString(
        Scram.serverSignature(credential, messages)
      ),
      "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4="
    )
  }

  test("a proof is useless for another login") {
    for hash <- Seq(Hash.Sha256, Hash.Sha512) do
      val credential = Scram.createCredential(hash, "pencil", salt, 4096)
      val proof = Scram.clientProof(hash, "pencil", salt, 4096, messages)
      assertEquals(
        Scram.verifyProof(credential, proof, messages.replace("k0", "k1")),
        false
      )
      assertEquals(
        Scram.verifyProof(
          credential,
          Scram.clientProof(hash, "pen", salt, 4096, messages),
          messages
        ),
        false
      )
  }

  test("the same accented password in two Unicode forms does not match") {
    val composed = Normalizer.normalize("heslo-é", Normalizer.Form.NFC)
    val decomposed = Normalizer.normalize("heslo-é", Normalizer.Form.NFD)
    val credential = Scram.createCredential(Hash.Sha256, composed, salt, 4096)
    val proof = Scram.clientProof(Hash.Sha256, decomposed, salt, 4096, messages)
    assertEquals(Scram.verifyProof(credential, proof, messages), false)
  }

  test("Kafka stores the same keys, also for a password with accents") {
    for (hash, mechanism) <- Seq(
        Hash.Sha256 -> ScramMechanism.SCRAM_SHA_256,
        Hash.Sha512 -> ScramMechanism.SCRAM_SHA_512
      )
    do
      val formatter = new ScramFormatter(mechanism)
      val salted = formatter.saltedPassword("heslo-é", salt, 4096)
      val real = formatter.generateCredential(salt, salted, 4096)
      val ours = Scram.createCredential(hash, "heslo-é", salt, 4096)
      assertEquals(ours.storedKey.toSeq, real.storedKey.toSeq)
      assertEquals(ours.serverKey.toSeq, real.serverKey.toSeq)
  }
