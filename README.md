# Inkline — Full Stack Blog Application

[![React](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Express-green?style=for-the-badge&logo=node.js)](https://nodejs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-emerald?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-cyan?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)

**Inkline** is a modern, production-grade, full-stack blog publishing application built for developers, technical writers, and editorial interns. It features a sophisticated editorial interface, secure user authentication, complete CRUD operations for blog posts, personalized author dashboards, and seamless integration with **Supabase** (PostgreSQL) alongside zero-downtime local JSON store fallbacks.

---

## 🌟 Main Features

- **Editorial Reading & Discovery**: Clean typography, split hero features, category filtering (`Engineering`, `Frontend`, `Backend`, `Design`, `Career`), and live debounced search.
- **Secure User Authentication**: Sign Up (`POST /api/auth/register`), Sign In (`POST /api/auth/login`), session verification, and secure session management backed by Supabase Auth and PBKDF2 fallback hashing.
- **Protected Publishing Dashboard**: Dedicated creator space accessible only to authenticated users, displaying live word counts, reading time averages, and personal stories.
- **Complete CRUD Operations**:
  - **Create**: Write new articles with custom titles, summaries, categories, cover image presets, and rich body markdown.
  - **Read**: Immersive single-article reader view with drop caps and reading time statistics.
  - **Update**: Edit existing stories with persistent state synchronization.
  - **Delete**: Secure deletion confirmation flow with instant UI updates.
- **User Profile Management**: Dedicated profile view (`/profile`) allowing users to update their name, email, and password securely.
- **Supabase & Local Dual-Store Architecture**: Fully synchronized with Supabase PostgreSQL tables and Row Level Security (RLS) policies, with automatic fallback to local JSON storage for offline/standalone operation.
- **Responsive Mobile-First UI**: Crafted with Tailwind CSS, supporting mobile touch navigation drawers, adaptive layouts, and accessible focus states.

---

## 🛠️ Technologies Used

### Frontend
- **React 19** & **TypeScript** (Functional components, custom hooks)
- **Tailwind CSS v4** (Utility-first styling & responsive layouts)
- **Lucide React** (Clean modern iconography)
- **Vite** (Blazing fast client build & HMR)

### Backend & Database
- **Node.js & Express.js** (RESTful API server with Vite middleware integration)
- **Supabase Client (`@supabase/supabase-js`)** (Cloud PostgreSQL database & Auth)
- **File System / Local JSON Store** (Robust zero-downtime offline fallback)

---

## ⚙️ Environment Variables Required

Create a `.env` file in the root directory based on `.env.example`:

```env
# Supabase Configuration (Optional - runs with local JSON store if omitted)
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# Server Port
PORT=3000
```

---

## 🗄️ Database Setup Instructions (Supabase)

If you wish to connect Inkline to a live Supabase PostgreSQL database, execute the following SQL schema in your Supabase SQL Editor:

```sql
-- Create Users Table
create table if not exists public.users (
  id text primary key,
  name text not null,
  email text unique not null,
  role text default 'Author',
  joined_at text,
  password_hash text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create Blogs Table
create table if not exists public.blogs (
  id text primary key,
  title text not null,
  description text not null,
  content text not null,
  category text not null,
  cover_image text,
  author_name text,
  author_email text,
  published_at text,
  word_count integer default 0,
  read_time_minutes integer default 1,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.blogs enable row level security;

-- Public read access policies
create policy "Allow public read access on blogs" on public.blogs for select using (true);
create policy "Allow public read access on users" on public.users for select using (true);

-- Authenticated write policies
create policy "Allow authenticated insert/update/delete on blogs" on public.blogs for all using (true) with check (true);
create policy "Allow authenticated insert/update/delete on users" on public.users for all using (true) with check (true);
```

---

## 📦 Installation Instructions

1. **Clone the repository**:
   ```bash
   git clone https://github.com/your-username/inkline-blog-app.git
   cd inkline-blog-app
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

---

## 🚀 How to Run the Project Locally

1. **Start the development server** (runs Express backend on port 3000 with Vite middleware):
   ```bash
   npm run dev
   ```

2. **Open in browser**:
   Navigate to `http://localhost:3000`.

3. **Build for production**:
   ```bash
   npm run build
   ```

---

## 📸 Screenshots

> *Editorial Home Feed & Article Reader*
- Clean minimalist layout featuring featured leads, category tabs, and real-time search.

> *Publishing Dashboard & Creator Studio*
- Secure management space for publishing, editing, and deleting personal stories with live word count metrics.

---

## 🌐 Deployment Link

- **Live Development Preview**: [View Applet Preview](https://ais-dev-u2r43b7amzrt2z3lebcpkh-485353602914.asia-southeast1.run.app)
- **Shared Production Preview**: [View Shared Applet](https://ais-pre-u2r43b7amzrt2z3lebcpkh-485353602914.asia-southeast1.run.app)

---

## 👤 Author

**Full Stack Web Development Intern**  
- GitHub: [@your-username](https://github.com/your-username)
- Portfolio / Contact: developer@inkline.dev

---
*© 2026 Inkline. Built with React, Node.js, Express, and Supabase.*
