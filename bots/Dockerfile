# The bot server (spec/ai_bots.md, "Hosting"). One always-on container that
# holds the scheduler, the OpenRouter key, each bot's agent key and the bot
# database, and reaches the game only through the game's public API.
#
# Build (from the repo root):
#   docker build -f bots/Dockerfile -t woe-bots .
# Run:
#   docker run -v woe_bots:/data \
#     -e WOE_GAME_URL=https://your-game.example \
#     -e WOE_OPERATOR_KEY=woe_op_... \
#     -e BOT_ADMIN_SECRET=change-me-change-me woe-bots
#
# Runs anywhere Docker does. See README.md, "Running it".

# Node 24: the database is node:sqlite, which Node 22 does not ship unflagged.
FROM node:24-slim
WORKDIR /app

RUN corepack enable

# Install deps (tsx, and what the shared engine imports) against the frozen lockfile.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Only what the service imports: its own folder, the game's shared engine and
# types (lib/), and components/ for the one pure helper lib/ reaches into.
# Deliberately not `COPY . .`: the repo root holds .env.local, and there is no
# .dockerignore to keep it out of an image.
COPY tsconfig.json ./
COPY lib ./lib
COPY components ./components
COPY bots ./bots

ENV NODE_ENV=production \
    BOT_DB_PATH=/data/bots.sqlite \
    BOT_ADMIN_PORT=8790 \
    BOT_ADMIN_HOST=::

# The SQLite file lives on the mounted volume.
VOLUME /data
# The admin API. Keep it private: publish it only to the game's admin console.
EXPOSE 8790

# Graceful stop: on SIGTERM the service lets running sessions finish, then
# closes the database.
STOPSIGNAL SIGTERM

# tsx directly, not `pnpm bots`: the signal then reaches the service itself.
CMD ["node_modules/.bin/tsx", "bots/main.ts"]
