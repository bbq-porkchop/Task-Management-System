FROM node:20-alpine

WORKDIR /app

# Install the bundled dependencies transferred from the connected environment.
COPY tms-public-api-1.0.0.tgz ./
COPY package*.json ./
RUN npm install ./tms-public-api-1.0.0.tgz --prefix ./temp \
      --offline --omit=dev --ignore-scripts --no-audit --no-fund \
    && cmp package.json ./temp/node_modules/tms-public-api/package.json \
    && mv ./temp/node_modules/tms-public-api/node_modules ./node_modules \
    && rm -r ./temp ./tms-public-api-1.0.0.tgz \
    && npm cache clean --force

# Copy only the files required by the three public APIs.
COPY public-api-server.js apis.js auth.js permissions.js database.js mailer.js ./

# Use a fixed, unprivileged account rather than root at runtime.
RUN adduser -u 4000 -H -D tmsappuser && chmod -R 755 /app

USER tmsappuser

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "public-api-server.js"]
