
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Trainer } from '../types';

// Constants from environment
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';

// Lazy-loaded singleton to prevent top-level module crash
let supabaseInstance: SupabaseClient | null = null;

export const getSupabase = () => {
  if (!supabaseInstance) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      console.warn("Supabase credentials missing. Database operations will be disabled.");
      return null;
    }
    supabaseInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return supabaseInstance;
};

// For backward compatibility with existing imports
export const supabase = getSupabase()!; 

export const db = {
  async login(email: string, password: string) {
    const client = getSupabase();
    if (!client) throw new Error("Database not configured");
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async logout() {
    const client = getSupabase();
    if (client) await client.auth.signOut();
  },

  async getCurrentUser(): Promise<User | null> {
    const client = getSupabase();
    if (!client) return null;
    try {
      const { data: { user } } = await client.auth.getUser();
      return user;
    } catch {
      return null;
    }
  },

  async getTrainers(): Promise<Trainer[]> {
    const client = getSupabase();
    if (!client) return [];
    try {
      const { data, error } = await client
        .from('trainers')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as Trainer[];
    } catch (err: any) {
      console.error("Supabase Fetch Error:", err.message);
      return []; 
    }
  },

  async createTrainer(trainer: Omit<Trainer, 'id' | 'certificationId'>): Promise<Trainer> {
    const client = getSupabase();
    if (!client) throw new Error("Database not configured");
    
    const { count } = await client.from('trainers').select('*', { count: 'exact', head: true });
    const nextNum = ((count || 0) + 1).toString().padStart(4, '0');
    const year = new Date().getFullYear();
    const certificationId = `ILA-CLT-${year}-${nextNum}`;

    const newTrainer = {
      ...trainer,
      id: crypto.randomUUID(),
      certificationId,
      created_at: new Date().toISOString()
    };

    const { data, error } = await client.from('trainers').insert([newTrainer]).select().single();
    if (error) throw error;
    return data as Trainer;
  },

  async updateTrainer(id: string, updates: Partial<Trainer>): Promise<Trainer> {
    const client = getSupabase();
    if (!client) throw new Error("Database not configured");

    const cleanUpdates = { ...updates };
    delete (cleanUpdates as any).id;
    delete (cleanUpdates as any).certificationId;
    delete (cleanUpdates as any).created_at;

    const { data, error } = await client.from('trainers').update(cleanUpdates).eq('id', id).select().single();
    if (error) throw error;
    return data as Trainer;
  },

  async deleteTrainer(id: string): Promise<void> {
    const client = getSupabase();
    if (!client) throw new Error("Database not configured");
    const { error } = await client.from('trainers').delete().eq('id', id);
    if (error) throw error;
  }
};
