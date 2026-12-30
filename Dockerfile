# L'image de Séance (x86-64 et ARM 64 bits) : le serveur, l'interface compilée ici, et ffmpeg pour les sous-titres et « Regarder maintenant ».

# L'interface est la même pour toutes les machines : compilée sur celle qui construit, sans émulation.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS interface
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY vite.config.js ./
COPY app ./app
RUN npm run build

FROM node:24-trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
COPY serveur ./serveur
COPY outils ./outils
COPY docker/modules ./docker/modules
COPY --from=interface /build/interface ./interface
ENV SEANCE_DOCKER=1 \
  SEANCE_DONNEES=/donnees \
  SRTMERGER_DATA=/donnees/srtmerger \
  NODE_PATH=/app/docker/modules \
  NODE_ENV=production
USER node
CMD ["node", "serveur/docker/index.js"]
