FROM node:24-alpine AS build
WORKDIR /app
RUN npm install --global pnpm@10.28.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json workspace.vite.mts ./
COPY packages/ packages/
COPY opsli-arco/ opsli-arco/
RUN pnpm install --frozen-lockfile && pnpm --filter opsli-arco typecheck && pnpm --filter opsli-arco build

FROM nginx:stable-alpine
ENV OPSLI_BACKEND=http://opsli-boot:7000
COPY opsli-arco/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/opsli-arco/dist/ /usr/share/nginx/html/
EXPOSE 80
