# Node.js and a real server in one image, so that the live tests can start, kill and restart servers.
ARG SERVER=redis:8.12.2@sha256:1a83f8503a70bf0197c8a1dbf96a12ade5954714e9170955cc6e9159431b7a71
FROM node:26.15.1-trixie-slim AS node

FROM ${SERVER}
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/lib/*/libatomic.so.1 /usr/local/lib/
RUN ldconfig && node --version
# The start script of the image also loads the modules. As a normal user, it keeps the test folder.
ENV REDIS_SERVER_BIN=/usr/local/bin/docker-entrypoint.sh HOME=/tmp
USER 1000
WORKDIR /track
ENTRYPOINT ["node"]
CMD ["--test", "--test-concurrency=1", "--test-reporter=spec", "examples/ts/integration/*.test.ts"]
