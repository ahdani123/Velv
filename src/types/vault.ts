export type MediaType = 'ai' | 'real' | 'unknown';

export type GenderKey =
  | 'girl'
  | 'boy'
  | 'androgynous'
  | 'couple'
  | 'girls'
  | 'boys';

export const GENDER_LABELS: Record<GenderKey, string> = {
  girl: 'Girl',
  boy: 'Boy',
  androgynous: 'Androgynous',
  couple: 'Couple',
  girls: 'Girls',
  boys: 'Boys',
};

export interface VaultEntry {
  id: string;
  title: string;
  caption?: string;
  prompt?: string;
  negativePrompt?: string;
  params?: string;
  gen?: {
    model?: string;
    [key: string]: unknown;
  };
  images: string[];
  mediaType?: MediaType;
  gender?: string;
  starred?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VaultConfig {
  worker?: string;
  url?: string;
  user?: string;
  pass?: string;
  enc?: string;
  autoLock?: number;
  blurOnHide?: boolean;
}

export type ViewMode = 'feed' | 'grid';
export type AiFilter = 'all' | 'ai' | 'real';
