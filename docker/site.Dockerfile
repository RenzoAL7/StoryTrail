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

# Etapa 2: solo los archivos estaticos, servidos por Nginx sin privilegios en el puerto 8080.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine
ARG VCS_REF=dev
COPY docker/nginx-site.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
LABEL org.opencontainers.image.source=https://github.com/RenzoAL7/StoryTrail \
      org.opencontainers.image.revision=$VCS_REF
