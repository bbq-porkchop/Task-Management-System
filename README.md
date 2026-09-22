# Task Management System

A task management system built with a React and Tailwind CSS frontend, an Express/Node.js backend, and a MySQL database.

## Technology

- React with Vite
- Tailwind CSS
- React Router
- Node.js and Express
- JWT authentication using an HttpOnly cookie
- MySQL with `mysql2`
- Argon2id password hashing

## Project structure

```text
Task-Management-System/
├── TMS/
│   ├── frontend/        React application
│   ├── mysql/           Database setup and migrations
│   └── nodejs/          Express API and production server
├── .gitattributes
├── .gitignore
└── README.md
```

## New-device setup

### 1. Install the prerequisites

Install the following software:

- [Git](https://git-scm.com/downloads)
- [Node.js](https://nodejs.org/) with npm
- [MySQL Community Server and MySQL Workbench](https://dev.mysql.com/downloads/installer/)

This project uses npm. pnpm is not required.

Check that Git, Node.js, and npm are available:

```powershell
git --version
node --version
npm --version
```

### 2. Clone the repository

```powershell
git clone <your-github-repository-url>
cd Task-Management-System
```

Replace `<your-github-repository-url>` with the HTTPS or SSH URL shown on the GitHub repository page.

### 3. Create the MySQL database

1. Start MySQL Server.
2. Open MySQL Workbench.
3. Connect using a MySQL administrative account, such as `root`.
4. Open [`TMS/mysql/setup.sql`](TMS/mysql/setup.sql).
5. Execute the complete script.

The script creates:

- The `nodelogin` database
- The `Users` table
- UUID primary keys for users
- A unique email constraint
- A restricted `tms_app` database account
- A seeded test account with all four roles

Seeded application login:

```text
Email: test@test.com
Password: test
```

The seeded password is stored as an Argon2id hash. The short test password is intentionally exempt from the password policy; newly created or changed passwords must satisfy the policy.

### 4. Create the backend environment file

Create `TMS/nodejs/.env` with the following values:

```ini
DB_HOST=localhost
DB_PORT=3306
DB_USER=tms_app
DB_PASSWORD=replace_with_your_password_from_setup_sql
DB_NAME=nodelogin
JWT_SECRET=replace_with_your_long_random_value
PORT=3000
NODE_ENV=development
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_smtp_username
SMTP_PASSWORD=your_smtp_password
MAIL_FROM=Task Management System <no-reply@example.com>
```

The database password must match the password assigned to `tms_app` in `TMS/mysql/setup.sql`.

Generate a JWT signing secret with Node.js:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value after `JWT_SECRET=`. Never commit `.env`; it is excluded by `.gitignore`.

Replace the SMTP values with credentials from your email provider. Use port `587` with `SMTP_SECURE=false` for STARTTLS, or port `465` with `SMTP_SECURE=true`. `MAIL_FROM` is the sender displayed on task-approval notifications. When a task enters Done, every active Project Lead receives an individual email.

### 5. Install backend dependencies

```powershell
cd TMS/nodejs
npm install
```

The `argon2` package may install a platform-specific native binary. If installation fails, confirm that you are using a current supported Node.js version and rerun `npm install`.

### 6. Install frontend dependencies

From the repository root:

```powershell
cd TMS/frontend
npm install
```

## Run in development mode

Development uses two terminals.

### Terminal 1: backend API

```powershell
cd TMS/nodejs
npm start
```

The Express API runs at `http://localhost:3000`.

### Terminal 2: React frontend

```powershell
cd TMS/frontend
npm run dev
```

Open `http://localhost:5173`. Vite automatically proxies `/api` requests to the backend on port 3000.

## Run the production build locally

Build the frontend first:

```powershell
cd TMS/frontend
npm run build
```

Then start the backend:

```powershell
cd ../nodejs
npm start
```

Open `http://localhost:3000`. Express serves the compiled React application from `TMS/frontend/dist`.

| Port   | Purpose                                    |
| ------ | ------------------------------------------ |
| `3000` | Express API and compiled React application |
| `5173` | Vite development frontend with hot reload  |

## Account rules

- Email is the unique login identifier.
- Authentication uses a signed JWT with a two-hour maximum lifetime, stored in an HttpOnly, SameSite browser-session cookie.
- Usernames do not need to be unique.
- A user can have one or more roles: `Admin`, `Project Lead`, `Project Manager`, and `Developer`.
- Only Admin users can access User Management.
- Disabling an account prevents future login.
- User accounts are disabled rather than deleted to preserve audit history.
- New and replacement passwords must contain 8–10 characters, including at least one letter, number, and special character.
- Passwords are stored as Argon2id hashes, never as plaintext.
