FROM mcr.microsoft.com/playwright:v1.45.0-focal

WORKDIR /app

# Install Node.js 20
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs

# Install pnpm
RUN npm install -g pnpm

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/ packages/

RUN pnpm install --frozen-lockfile

RUN mkdir -p /app/data

EXPOSE 3000

ENV DATABASE_PATH=/app/data/crosspost.db
ENV UPLOAD_DIR=/app/data/uploads
ENV PORT=3000
ENV CORS_ORIGIN=*

CMD ["sh", "-c", "cd packages/server && npx tsx src/index.ts"]