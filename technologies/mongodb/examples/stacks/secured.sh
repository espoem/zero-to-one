#!/bin/sh
# A server with users, roles and TLS. The certificates are made at the start and live in the container.
set -eu
mkdir -p /data/tls /data/db
cd /data/tls

openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=Test CA' -keyout ca.key -out ca.crt
certificate() { # name, subject, more fields
  openssl req -newkey rsa:2048 -nodes -subj "$2" -keyout "$1.key" -out "$1.csr"
  echo "$3" > "$1.ext"
  openssl x509 -req -in "$1.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 \
    -extfile "$1.ext" -out "$1.crt"
  cat "$1.key" "$1.crt" > "$1.pem"
}
certificate server '/O=example/OU=database/CN=localhost' 'subjectAltName=DNS:localhost,IP:127.0.0.1'
certificate report '/O=example/OU=programs/CN=report' 'extendedKeyUsage=clientAuth'
openssl rand -base64 48 > members.key
chmod 400 members.key

mongod --replSet secured --port 27300 --dbpath /data/db --bind_ip_all --wiredTigerCacheSizeGB 0.25 \
  --auth --keyFile members.key \
  --tlsMode requireTLS --tlsCertificateKeyFile server.pem --tlsCAFile ca.crt \
  --tlsAllowConnectionsWithoutCertificates \
  --fork --logpath /data/mongod.log > /dev/null

# Without a user, a connection from the same machine may start the set and create the first user.
mongosh --quiet --port 27300 --tls --tlsCAFile ca.crt --eval '
  rs.initiate({ _id: "secured", members: [{ _id: 0, host: "127.0.0.1:27300" }] });
  while (!db.hello().isWritablePrimary) sleep(100);
  db.getSiblingDB("admin").createUser({
    user: "admin", pwd: "test-only", roles: ["root"],
  });'
touch /data/ready
exec tail -F /data/mongod.log > /dev/null
