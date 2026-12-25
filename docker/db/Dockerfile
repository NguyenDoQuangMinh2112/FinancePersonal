# postgres:16-alpine plus pgvector (Milo's memory embeddings). Built on the same Alpine image the
# project has always used: moving an existing volume to the Debian-based pgvector/pgvector image
# would change the C library's text sort order and corrupt text indexes until a REINDEX.
FROM postgres:16-alpine

ARG PGVECTOR_VERSION=1.0.0
ARG PGVECTOR_SHA256=4c51677b5620bce4544f06b34e354805ce05662be58927ae6119ce54c4d15952

RUN set -eu; \
    apk add --no-cache --virtual .pgvector-build build-base; \
    wget -qO /tmp/pgvector.tar.gz "https://github.com/pgvector/pgvector/archive/refs/tags/v${PGVECTOR_VERSION}.tar.gz"; \
    echo "${PGVECTOR_SHA256}  /tmp/pgvector.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/pgvector.tar.gz -C /tmp; \
    make -C "/tmp/pgvector-${PGVECTOR_VERSION}" OPTFLAGS="" with_llvm=no install; \
    rm -rf /tmp/pgvector*; \
    apk del .pgvector-build
