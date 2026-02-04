# Backend - Room Booking System

Backend API menggunakan GraphQL dan Prisma ORM untuk sistem pemesanan ruangan.

## Tech Stack

- **Apollo Server 4** - GraphQL server (standalone)
- **Prisma ORM** - Database ORM untuk PostgreSQL
- **Express.js** - File upload endpoint
- **JWT** - Authentication
- **bcryptjs** - Password hashing

## Setup

1. Install dependencies:
```bash
npm install
```

2. Setup environment variables:
```bash
cp .env.example .env
```

3. Update `.env` dengan database credentials Anda

4. Generate Prisma Client:
```bash
npm run prisma:generate
```

5. Run database migrations:
```bash
npm run prisma:migrate
```

## Development

```bash
npm run dev
```

GraphQL server akan berjalan di `http://localhost:4000/graphql`  
File upload endpoint di `http://localhost:4001/upload/avatar`

## Database Commands

- Generate Prisma Client: `npm run prisma:generate`
- Create migration: `npm run prisma:migrate`
- Push schema to DB: `npm run prisma:push`
- Open Prisma Studio: `npm run prisma:studio`

## GraphQL API

API GraphQL tersedia di endpoint `/graphql` dengan fitur:

- User management (register, login, update, delete)
- Room management (CRUD operations)
- Booking management (create, update, approve, cancel)
- Schedule management
- Notification system

## Authentication

Gunakan JWT token di header:
```
Authorization: Bearer YOUR_TOKEN_HERE
```
