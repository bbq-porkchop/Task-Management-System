# Task Management System

A task management system built with a React and Tailwind CSS frontend, an Express/Node.js backend, and a MySQL database.

## Technology

- React with Vite
- Tailwind CSS
- React Router
- Node.js and Express
- Express sessions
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
SESSION_SECRET=replace_with_your_long_random_value
PORT=3000
```

The database password must match the password assigned to `tms_app` in `TMS/mysql/setup.sql`.

Generate a session secret with Node.js:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value after `SESSION_SECRET=`. Never commit `.env`; it is excluded by `.gitignore`.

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

## Database migrations

`TMS/mysql/migrations` contains one-time scripts for databases created using older versions of this project. Run them in numerical order with an administrative MySQL Workbench connection.

Do not run the migration scripts after creating a fresh database with the current `setup.sql`; the latest schema is already included.

## Account rules

- Email is the unique login identifier.
- Usernames do not need to be unique.
- A user can have one or more roles: `Admin`, `Project Lead`, `Project Manager`, and `Developer`.
- Only Admin users can access User Management.
- Disabling an account prevents future login.
- User accounts are disabled rather than deleted to preserve audit history.
- New and replacement passwords must contain 8–10 characters, including at least one letter, number, and special character.
- Passwords are stored as Argon2id hashes, never as plaintext.

## Common problems

### `EADDRINUSE: address already in use :::3000`

Another process is already using port 3000. Stop the existing Node process or identify it in PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 3000
```

### Login produces a server or JSON error

Check that:

- MySQL Server is running.
- `TMS/nodejs/.env` contains the correct database credentials.
- The backend is running on port 3000.
- The database was created with the current `setup.sql`.
- You restarted Node after changing backend code.

### A direct route returns an error on port 3000

Rebuild the frontend and restart Node:

```powershell
cd TMS/frontend
npm run build
cd ../nodejs
npm start
```

## Normal Git workflow

The repository includes `.gitattributes` to keep source-code line endings consistent across Windows and other systems.

```powershell
git add .
git status
git commit -m "Describe your changes"
git push
```

`git add --renormalize .` is only needed after adding or changing the `.gitattributes` rules.
