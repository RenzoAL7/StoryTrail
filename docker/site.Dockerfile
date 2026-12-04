# syntax=docker/dockerfile:1
# Etapa 1: build de Vite. Se ejecuta en la plataforma del constructor: el resultado
# (HTML, JS y CSS estaticos) no depende de la arquitectura.
FROM --platform=$BUILDPLATFORM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build

# Etapa 2: la V1 (estimulo de entrevistas, cuestionario y evaluacion heuristica), servida en /v1/.
# Se descarga del commit al que apunta el tag v1-estimulo, fijado por hash para que no cambie.
FROM --platform=$BUILDPLATFORM node:24.22.1-alpine AS build-v1
ADD https://github.com/RenzoAL7/StoryTrail.git#74c2def5e8b1b3bd11148375bf210e4937021217 /app
WORKDIR /app
# V1 y V2 comparten dominio y, por tanto, localStorage. La V1 guarda en otra clave para que
# sus datos (con otro formato) no se mezclen con los de la V2.
RUN sed -i "s/const STORAGE_KEY = 'storytrail.v2';/const STORAGE_KEY = 'storytrail.v1-estimulo';/" src/state/store.tsx \
 && grep -q "const STORAGE_KEY = 'storytrail.v1-estimulo';" src/state/store.tsx
RUN npm ci --no-audit --no-fund
RUN npm run build

# Etapa 3: solo los archivos estaticos, servidos por Nginx sin privilegios en el puerto 8080.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine
ARG VCS_REF=dev
COPY docker/nginx-site.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=build-v1 /app/dist /usr/share/nginx/html/v1
LABEL org.opencontainers.image.source=https://github.com/RenzoAL7/StoryTrail \
      org.opencontainers.image.revision=$VCS_REF
