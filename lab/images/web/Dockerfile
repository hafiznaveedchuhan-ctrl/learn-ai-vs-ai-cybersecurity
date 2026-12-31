# Valmora's made-up internet banking front page (no real bank, no real data).
FROM nginx:1.27-alpine
COPY index.html /usr/share/nginx/html/index.html
# Step 13: nftables, and Lynis from its own release (Alpine has no Lynis package), baked in: the running lab is sealed.
ARG LYNIS_VERSION=3.1.4
RUN apk add --no-cache nftables \
 && wget -qO- "https://github.com/CISOfy/lynis/archive/refs/tags/${LYNIS_VERSION}.tar.gz" | tar -xz -C /opt \
 && mv "/opt/lynis-${LYNIS_VERSION}" /opt/lynis \
 && printf '#!/bin/sh\ncd /opt/lynis && exec ./lynis "$@"\n' > /usr/local/bin/lynis && chmod 755 /usr/local/bin/lynis
