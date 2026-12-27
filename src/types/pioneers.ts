export type PioneerVisibility = 'public' | 'private';

export interface PioneerRecord {
  id: string;
  name: string;
  imageUrl: string;
  joinedAt: string;
  role?: string;
  handle?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PioneersState {
  visibility: PioneerVisibility;
  pioneers: PioneerRecord[];
  updatedAt: string;
}
