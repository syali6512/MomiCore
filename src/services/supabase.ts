import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Supabase service connector for MoMi.
 * Handles profiles, notes, ludo matches, and deposits in Supabase.
 */
export const supabaseService = {
  isConfigured(): boolean {
    return Boolean(
      import.meta.env.VITE_SUPABASE_URL &&
      import.meta.env.VITE_SUPABASE_URL !== 'https://placeholder.supabase.co' &&
      import.meta.env.VITE_SUPABASE_ANON_KEY &&
      import.meta.env.VITE_SUPABASE_ANON_KEY !== 'placeholder-key'
    );
  },

  async getNotes() {
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase.from('notes').select('*').order('created_at', { ascending: false });
    if (error) {
      console.warn('Supabase getNotes error:', error.message);
      return null;
    }
    return data;
  },

  async insertNote(note: any) {
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase.from('notes').insert([note]).select();
    if (error) {
      console.warn('Supabase insertNote error:', error.message);
      return null;
    }
    return data?.[0];
  },

  async getProfiles() {
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase.from('profiles').select('*');
    if (error) return null;
    return data;
  },

  async updateCredits(userId: string, coins: number) {
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase.from('profiles').update({ coins }).eq('id', userId).select();
    if (error) return null;
    return data?.[0];
  }
};
