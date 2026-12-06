import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { INITIAL_SAMPLE_BLOGS } from '../../src/data/sampleBlogs.ts';
import type { BlogPost } from '../../src/types/blog.ts';
import { hashPassword, type StoredUser } from '../utils/auth.ts';
import { isSupabaseEnabled, supabase } from './supabaseClient.ts';

export interface DatabaseSchema {
  users: StoredUser[];
  blogs: BlogPost[];
  sessions: Record<string, string>;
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

  // If Supabase is enabled, also sync in background
  const client = supabase;
  if (isSupabaseEnabled() && client) {
    Promise.resolve().then(async () => {
      try {
        for (const blog of data.blogs) {
          await client.from('blogs').upsert({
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
          });
        }
      } catch (syncErr) {
        console.warn('Supabase background sync note:', syncErr);
      }
    });
  }
}

export async function readDbFromSupabase(): Promise<DatabaseSchema | null> {
  const client = supabase;
  if (!isSupabaseEnabled() || !client) return null;
  try {
    const [{ data: sbBlogs, error: blogErr }, { data: sbUsers, error: userErr }] =
      await Promise.all([
        client.from('blogs').select('*').order('published_at', { ascending: false }),
        client.from('users').select('*'),
      ]);

    if (blogErr || userErr) {
      return null;
    }

    const blogs: BlogPost[] = (sbBlogs || []).map((b: any) => ({
      id: b.id,
      title: b.title,
      description: b.description,
      content: b.content,
      category: b.category,
      coverImage: b.cover_image || b.coverImage,
      authorName: b.author_name || b.authorName,
      authorEmail: b.author_email || b.authorEmail,
      publishedAt: b.published_at || b.publishedAt,
      wordCount: b.word_count || b.wordCount || 0,
      readTimeMinutes: b.read_time_minutes || b.readTimeMinutes || 1,
    }));

    const users: StoredUser[] = (sbUsers || []).map((u: any) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role || 'Author',
      joinedAt: u.joined_at || u.joinedAt || '2026',
      passwordHash: u.password_hash || u.passwordHash,
    }));

    const local = readDb();
    return {
      users: users.length > 0 ? users : local.users,
      blogs: blogs.length > 0 ? blogs : local.blogs,
      sessions: local.sessions,
    };
  } catch {
    return null;
  }
}
