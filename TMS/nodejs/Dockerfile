FROM node:20-alpine

WORKDIR /app

# Install locked production dependencies before copying source for better layer caching.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
    && npm cache clean --force

# Copy only the files required by the three public APIs.
COPY public-api-server.js apis.js auth.js permissions.js database.js mailer.js ./

# Use a fixed, unprivileged account rather than root at runtime.
RUN addgroup -g 4000 -S tmsappgroup \
    && adduser -u 4000 -S -D -H -G tmsappgroup tmsappuser \
    && chown -R tmsappuser:tmsappgroup /app

USER tmsappuser

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "public-api-server.js"]
