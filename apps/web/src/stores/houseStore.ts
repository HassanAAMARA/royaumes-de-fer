import type { House } from "@realms/shared";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface HouseState {
  house: House | null;
  setHouse: (house: House) => void;
}

export const useHouseStore = create<HouseState>()(
  persist(
    (set) => ({
      house: null,
      setHouse: (house) => set({ house }),
    }),
    { name: "realms:house", version: 1 },
  ),
);
