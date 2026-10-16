# Assignment 4 - Public API Container

This image exposes only the three public APIs implemented for Assignment 3:

| Method | Endpoint |
| --- | --- |
| `POST` | `/api/CreateTask` |
| `GET` | `/api/GetTaskbyState` |
| `PATCH` | `/api/PromoteTask2Done` |

The container deliberately does not register the login, UMS, internal TMS, SSE, or React routes. A JWT must be issued by the full TMS application or another trusted authentication service configured with the same `JWT_SECRET`.

## 1. Prerequisites

- Docker Desktop with the Linux container engine running
- An external MySQL database containing the TMS schema
- A JWT issuer using the same secret, issuer (`tms-api`), audience (`tms-web`), and HS256 algorithm

## 2. Build

Run from `TMS/nodejs`:

```powershell
docker build --pull -t tms-public-api:assignment4 .
```

The image uses `node:20-alpine`, installs locked production dependencies, copies only the required API source files, and runs as the unprivileged user `tmsappuser` with UID 4000.

## 3. Verify the assignment constraints

Display the image and its size:

```powershell
docker image ls tms-public-api:assignment4
```

The displayed size must be less than 200 MB. Record this output as assessment evidence.

Verify the configured runtime user:

```powershell
docker image inspect tms-public-api:assignment4 --format '{{.Config.User}}'
```

Expected output:

```text
tmsappuser
```

Inspect the image layers if its size needs investigation:

```powershell
docker history tms-public-api:assignment4
```

## 4. Runtime configuration

Copy `.env.public-api.example` to a file outside the image, such as `.env.public-api`, and replace every placeholder. Never commit or copy the populated file into the image.

For MySQL running on the Windows Docker host, use:

```ini
DB_HOST=host.docker.internal
```

For a remote MySQL server, use its reachable hostname or IP address instead.

The `JWT_SECRET` must match the service that issues the access tokens. The public API container cannot issue a token itself.

## 5. Run

Use host port 3001 so the full TMS can continue using host port 3000:

```powershell
docker run -d `
  --name tms-public-api `
  --env-file .env.public-api `
  --restart unless-stopped `
  -p 3001:3000 `
  tms-public-api:assignment4
```

Inspect its state and logs:

```powershell
docker ps --filter name=tms-public-api
docker logs tms-public-api
docker exec tms-public-api whoami
```

The final command must output `tmsappuser`.

## 6. Obtain and use an external JWT

Obtain a token from the full TMS server:

```http
POST http://localhost:3000/api/login
Content-Type: application/json

{
  "email": "test@test.com",
  "password": "test"
}
```

Send its `accessToken` to the public container:

```http
GET http://localhost:3001/api/GetTaskbyState?state=open&application=TMS
Authorization: Bearer <accessToken>
```

Test all three endpoints with valid, boundary, and invalid data. Also confirm that an internal endpoint returns 404:

```http
POST http://localhost:3001/api/login
```

Expected response:

```json
{
  "code": 404,
  "message": "Endpoint not found"
}
```

## 7. Air-gap export

Export the tested, immutable application image:

```powershell
New-Item -ItemType Directory -Force -Path .\airgap-output
docker save -o .\airgap-output\tms-public-api-assignment4.tar tms-public-api:assignment4
Get-FileHash .\airgap-output\tms-public-api-assignment4.tar -Algorithm SHA256 |
  Format-List |
  Out-File .\airgap-output\manifest.txt
```

Encrypt the image and manifest using GPG AES-256:

```powershell
gpg --symmetric --cipher-algo AES256 `
  --output .\airgap-output\tms-public-api-assignment4.tar.gpg `
  .\airgap-output\tms-public-api-assignment4.tar

gpg --symmetric --cipher-algo AES256 `
  --output .\airgap-output\manifest.txt.gpg `
  .\airgap-output\manifest.txt
```

Transfer only the encrypted files through the approved controlled medium. Communicate the GPG password through a separate secure channel.

## 8. Air-gap import

On the destination system, decrypt both files:

```powershell
gpg --decrypt --output .\tms-public-api-assignment4.tar .\tms-public-api-assignment4.tar.gpg
gpg --decrypt --output .\manifest.txt .\manifest.txt.gpg
```

Calculate the received image hash and compare it with `manifest.txt` before loading it:

```powershell
Get-FileHash .\tms-public-api-assignment4.tar -Algorithm SHA256
Get-Content .\manifest.txt
```

Do not load the image if the hashes differ. If they match:

```powershell
docker load -i .\tms-public-api-assignment4.tar
docker image ls tms-public-api:assignment4
```

Create a destination-specific environment file and run the same image using the command in section 5. Database credentials and other secrets are supplied at runtime and are not transported inside the image.

## 9. Evidence checklist

- Dockerfile and `.dockerignore`
- Successful build output
- Docker Desktop image listing
- Image size below 200 MB
- `tmsappuser` shown as the runtime account
- Container logs showing the API server started
- Successful tests for all three public APIs
- 404 response from `/api/login` on the public container
- External environment configuration demonstrated without exposing secrets
- Exported image, SHA-256 verification, encrypted transfer, and successful `docker load`
