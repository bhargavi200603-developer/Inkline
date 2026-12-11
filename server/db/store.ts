import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { INITIAL_SAMPLE_BLOGS } from '../../src/data/sampleBlogs.ts';
import type { BlogCategory, BlogPost } from '../../src/types/blog.ts';
import { hashPassword, type StoredUser } from '../utils/auth.ts';
import { isSupabaseEnabled, supabase } from './supabaseClient.ts';

export interface DatabaseSchema {
  users: StoredUser[];
  blogs: BlogPost[];
  sessions: Record<string, string>;
}

interface SupabaseBlogRow {
  id: string;
  title: string;
  description: string;
  content: string;
  category: string;
  cover_image?: string | null;
  author_name?: string | null;
  author_email?: string | null;
  published_at?: string | null;
  word_count?: number | null;
  read_time_minutes?: number | null;
}

interface SupabaseUserRow {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  joined_at?: string | null;
  password_hash: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'blog-db.json');

export function createInitialDb(): DatabaseSchema {
  const demoUser: StoredUser = {
    id: 'user-demo-1',
    name: 'Alex Rivera',
    email: 'alex@inkline.dev',
    role: 'Editorial Intern',
    joinedAt: 'Oct 2026',
    passwordHash: hashPassword('password123'),
  };

  return {
    users: [demoUser],
    blogs: INITIAL_SAMPLE_BLOGS,
    sessions: {},
  };
}

export function readDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      const seed = createInitialDb();
      fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    if (!Array.isArray(parsed.blogs) || !Array.isArray(parsed.users)) {
      const seed = createInitialDb();
      fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    return {
      users: parsed.users,
      blogs: parsed.blogs,
      sessions: parsed.sessions || {},
    };
  } catch {
    return createInitialDb();
  }
}

export function writeDb(data: DatabaseSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write local JSON DB:', err);
  }
}

function mapSupabaseBlog(row: SupabaseBlogRow): BlogPost {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    content: row.content,
    category: (row.category || 'Engineering') as BlogCategory,
    coverImage:
      row.cover_image ||
      '/src/assets/images/blog_cover_architecture_1795093229011.jpg',
    authorName: row.author_name || 'Guest Writer',
    authorEmail: row.author_email || 'guest@inkline.dev',
    publishedAt: row.published_at || '',
    wordCount: row.word_count ?? 0,
    readTimeMinutes: row.read_time_minutes ?? 1,
  };
}

function toSupabaseBlogRow(blog: BlogPost): SupabaseBlogRow {
  return {
    id: blog.id,
    title: blog.title,
    description: blog.description,
    content: blog.content,
    category: blog.category,
    cover_image: blog.coverImage,
    author_name: blog.authorName,
    author_email: blog.authorEmail,
    published_at: blog.publishedAt,
    word_count: blog.wordCount,
    read_time_minutes: blog.readTimeMinutes,
  };
}

function mapSupabaseUser(row: SupabaseUserRow): StoredUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'Author',
    joinedAt: row.joined_at || '2026',
    passwordHash: row.password_hash,
  };
}

function sortBlogsByDateDesc(blogs: BlogPost[]): BlogPost[] {
  return [...blogs].sort((a, b) => {
    const timeA = Date.parse(a.publishedAt) || 0;
    const timeB = Date.parse(b.publishedAt) || 0;
    return timeB - timeA;
  });
}

// READ ALL BLOGS
export async function getAllBlogs(): Promise<BlogPost[]> {
  const local = readDb();

  if (isSupabaseEnabled() && supabase) {
    try {
      const { data, error } = await supabase.from('blogs').select('*');
      if (!error && Array.isArray(data)) {
        if (data.length > 0) {
          const mapped = sortBlogsByDateDesc(
            (data as SupabaseBlogRow[]).map(mapSupabaseBlog)
          );
          return mapped;
        }
        // Seed sample blogs to Supabase once if the table is completely empty and local has samples
        if (local.blogs.length > 0) {
          await supabase
            .from('blogs')
            .upsert(local.blogs.map(toSupabaseBlogRow));
        }
      } else if (error) {
        console.warn('Supabase read blogs fallback to local DB:', error.message);
      }
    } catch (err) {
      console.warn('Supabase read blogs error:', err);
    }
  }

  return local.blogs;
}

// READ SINGLE BLOG BY ID
export async function getBlogById(id: string): Promise<BlogPost | null> {
  if (isSupabaseEnabled() && supabase) {
    try {
      const { data, error } = await supabase
        .from('blogs')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!error && data) {
        return mapSupabaseBlog(data as SupabaseBlogRow);
      }
    } catch (err) {
      console.warn('Supabase read single blog error:', err);
    }
  }

  const local = readDb();
  return local.blogs.find((b) => b.id === id) ?? null;
}

// CREATE BLOG
export async function createBlogInStore(blog: BlogPost): Promise<BlogPost> {
  if (isSupabaseEnabled() && supabase) {
    const { data, error } = await supabase
      .from('blogs')
      .insert(toSupabaseBlogRow(blog))
      .select('*')
      .single();

    if (error) {
      console.warn('Supabase create blog error:', error.message);
    } else if (data) {
      const created = mapSupabaseBlog(data as SupabaseBlogRow);
      const local = readDb();
      local.blogs = [created, ...local.blogs.filter((b) => b.id !== created.id)];
      writeDb(local);
      return created;
    }
  }

  const local = readDb();
  local.blogs.unshift(blog);
  writeDb(local);
  return blog;
}

// UPDATE BLOG
export async function updateBlogInStore(
  id: string,
  updater: (existing: BlogPost) => BlogPost
): Promise<BlogPost | null> {
  const existing = await getBlogById(id);
  if (!existing) return null;

  const updated = updater(existing);

  if (isSupabaseEnabled() && supabase) {
    const { data, error } = await supabase
      .from('blogs')
      .update(toSupabaseBlogRow(updated))
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      console.warn('Supabase update blog error:', error.message);
    } else if (data) {
      const saved = mapSupabaseBlog(data as SupabaseBlogRow);
      const local = readDb();
      const idx = local.blogs.findIndex((b) => b.id === id);
      if (idx !== -1) {
        local.blogs[idx] = saved;
      } else {
        local.blogs.unshift(saved);
      }
      writeDb(local);
      return saved;
    }
  }

  const local = readDb();
  const idx = local.blogs.findIndex((b) => b.id === id);
  if (idx !== -1) {
    local.blogs[idx] = updated;
  } else {
    local.blogs.unshift(updated);
  }
  writeDb(local);
  return updated;
}

// DELETE BLOG
export async function deleteBlogFromStore(id: string): Promise<boolean> {
  const existing = await getBlogById(id);
  if (!existing) return false;

  if (isSupabaseEnabled() && supabase) {
    const { error } = await supabase.from('blogs').delete().eq('id', id);
    if (error) {
      console.warn('Supabase delete blog error:', error.message);
    }
  }

  const local = readDb();
  local.blogs = local.blogs.filter((b) => b.id !== id);
  writeDb(local);
  return true;
}

// USER HELPERS (Supabase + local JSON)
export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();

  if (isSupabaseEnabled() && supabase) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', normalized)
        .maybeSingle();
      if (!error && data) {
        return mapSupabaseUser(data as SupabaseUserRow);
      }
    } catch (err) {
      console.warn('Supabase find user error:', err);
    }
  }

  const local = readDb();
  return (
    local.users.find((u) => u.email.toLowerCase() === normalized) ?? null
  );
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  const local = readDb();
  const localUser = local.users.find((u) => u.id === id);
  if (localUser) return localUser;

  if (isSupabaseEnabled() && supabase) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!error && data) {
        return mapSupabaseUser(data as SupabaseUserRow);
      }
    } catch (err) {
      console.warn('Supabase find user by id error:', err);
    }
  }

  return null;
}

export async function createUserInStore(user: StoredUser): Promise<StoredUser> {
  if (isSupabaseEnabled() && supabase) {
    const { error } = await supabase.from('users').insert({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      joined_at: user.joinedAt,
      password_hash: user.passwordHash,
    });
    if (error) {
      console.warn('Supabase insert user error:', error.message);
    }
  }

  const local = readDb();
  if (!local.users.some((u) => u.id === user.id)) {
    local.users.push(user);
    writeDb(local);
  }
  return user;
}

export async function updateUserInStore(
  id: string,
  updater: (existing: StoredUser) => StoredUser
): Promise<StoredUser | null> {
  const existing = await findUserById(id);
  if (!existing) return null;
  const updated = updater(existing);

  if (isSupabaseEnabled() && supabase) {
    const { error } = await supabase
      .from('users')
      .update({
        name: updated.name,
        email: updated.email,
        role: updated.role,
        password_hash: updated.passwordHash,
      })
      .eq('id', id);
    if (error) {
      console.warn('Supabase update user error:', error.message);
    }
  }

  const local = readDb();
  const idx = local.users.findIndex((u) => u.id === id);
  if (idx !== -1) {
    local.users[idx] = updated;
  } else {
    local.users.push(updated);
  }
  writeDb(local);
  return updated;
}
