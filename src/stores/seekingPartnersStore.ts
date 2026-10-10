import { create } from 'zustand';
import type { PublicSeekingPartner } from '../types/registrationRequest';

/**
 * Public, sanitised "players looking for a partner" as published in the public snapshot
 * (publicTournaments/{id}/seekingPartners). Contains only id, category, first name and note.
 * Not persisted: it always mirrors the last snapshot received.
 */
interface SeekingPartnersState {
  partners: Record<string, PublicSeekingPartner>;
  /** True once a public snapshot has been received (so "not in the list" is meaningful). */
  loaded: boolean;
  setPartners: (partners: Record<string, PublicSeekingPartner>) => void;
  reset: () => void;
}

export const useSeekingPartnersStore = create<SeekingPartnersState>()((set) => ({
  partners: {},
  loaded: false,
  setPartners: (partners) => set({ partners, loaded: true }),
  reset: () => set({ partners: {}, loaded: false }),
}));
