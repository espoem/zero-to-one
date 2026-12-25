package kafkatrack

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

enum Hash(val digestName: String, val macName: String, val length: Int):
  case Sha256 extends Hash("SHA-256", "HmacSHA256", 32)
  case Sha512 extends Hash("SHA-512", "HmacSHA512", 64)

/** What the broker stores for a user. The password cannot be read from it. */
final case class ScramCredential(
    hash: Hash,
    salt: Array[Byte],
    iterations: Int,
    storedKey: Array[Byte],
    serverKey: Array[Byte]
)

object Scram:
  def createCredential(
      hash: Hash,
      password: String,
      salt: Array[Byte],
      iterations: Int
  ): ScramCredential =
    val salted = saltedPassword(hash, password, salt, iterations)
    ScramCredential(
      hash = hash,
      salt = salt,
      iterations = iterations,
      storedKey = digest(hash, hmac(hash, salted, "Client Key")),
      serverKey = hmac(hash, salted, "Server Key")
    )

  /** Client: proves the password for this one login. `messages` contains the
    * nonces of both sides.
    */
  def clientProof(
      hash: Hash,
      password: String,
      salt: Array[Byte],
      iterations: Int,
      messages: String
  ): Array[Byte] =
    val salted = saltedPassword(hash, password, salt, iterations)
    val clientKey = hmac(hash, salted, "Client Key")
    xor(clientKey, hmac(hash, digest(hash, clientKey), messages))

  /** Broker: checks the proof with the stored key only. */
  def verifyProof(
      credential: ScramCredential,
      proof: Array[Byte],
      messages: String
  ): Boolean =
    if proof.length != credential.storedKey.length then false
    else
      val clientSignature =
        hmac(credential.hash, credential.storedKey, messages)
      val clientKey = xor(proof, clientSignature)
      MessageDigest.isEqual(
        digest(credential.hash, clientKey),
        credential.storedKey
      )

  /** Broker: proves to the client that it knows the user too. */
  def serverSignature(
      credential: ScramCredential,
      messages: String
  ): Array[Byte] =
    hmac(credential.hash, credential.serverKey, messages)

  private def saltedPassword(
      hash: Hash,
      password: String,
      salt: Array[Byte],
      iterations: Int
  ): Array[Byte] =
    require(iterations >= 1, "iterations must be positive")
    val key = password.getBytes(StandardCharsets.UTF_8)
    val mac = Mac.getInstance(hash.macName)
    mac.init(new SecretKeySpec(key, hash.macName))
    mac.update(salt)
    mac.update(Array[Byte](0, 0, 0, 1))
    var u = mac.doFinal()
    val result = u.clone()
    var i = 1
    while i < iterations do
      u = mac.doFinal(u)
      var j = 0
      while j < result.length do
        result(j) = (result(j) ^ u(j)).toByte
        j += 1
      i += 1
    result

  private def hmac(
      hash: Hash,
      key: Array[Byte],
      message: String
  ): Array[Byte] =
    val mac = Mac.getInstance(hash.macName)
    mac.init(new SecretKeySpec(key, hash.macName))
    mac.doFinal(message.getBytes(StandardCharsets.UTF_8))

  private def digest(hash: Hash, data: Array[Byte]): Array[Byte] =
    MessageDigest.getInstance(hash.digestName).digest(data)

  private def xor(left: Array[Byte], right: Array[Byte]): Array[Byte] =
    val out = new Array[Byte](left.length)
    var i = 0
    while i < left.length do
      out(i) = (left(i) ^ right(i)).toByte
      i += 1
    out
