import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Élevés : occlusion ambiante + halo + anticrénelage (carte graphique dédiée).
 * Moyens : halo, anticrénelage et étalonnage (bon compromis sur un GPU intégré).
 * Bas : rendu direct, sans post-traitement.
 */
export type GraphicsQuality = "low" | "medium" | "high";

export const GRAPHICS_LABELS: Record<GraphicsQuality, string> = { low: "Bas", medium: "Moyens", high: "Élevés" };

interface SettingsState {
  graphics: GraphicsQuality;
  /** Panneaux repliables de l'interface, mémorisés d'une partie à l'autre. */
  diplomacyOpen: boolean;
  recruitOpen: boolean;
  castleOpen: boolean;
  /** Interface masquée (touche H) : seuls les choix décisifs (Conseil, trahison, succession) restent. */
  hudHidden: boolean;
  /** Le principe du jeu a déjà été lu : le parchemin ne s'ouvre plus tout seul. */
  helpSeen: boolean;
  helpOpen: boolean;
  setGraphics(graphics: GraphicsQuality): void;
  toggleDiplomacy(): void;
  toggleRecruit(): void;
  toggleCastle(): void;
  toggleHud(): void;
  toggleHelp(): void;
  closeHelp(): void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      graphics: "medium",
      diplomacyOpen: false,
      recruitOpen: true,
      castleOpen: false,
      hudHidden: false,
      helpSeen: false,
      helpOpen: false,
      setGraphics: (graphics) => set({ graphics }),
      toggleDiplomacy: () => set((s) => ({ diplomacyOpen: !s.diplomacyOpen })),
      toggleRecruit: () => set((s) => ({ recruitOpen: !s.recruitOpen })),
      toggleCastle: () => set((s) => ({ castleOpen: !s.castleOpen })),
      toggleHud: () => set((s) => ({ hudHidden: !s.hudHidden })),
      toggleHelp: () => set((s) => ({ helpOpen: !s.helpOpen, helpSeen: true })),
      closeHelp: () => set({ helpOpen: false, helpSeen: true }),
    }),
    {
      name: "realms.settings",
      partialize: ({ graphics, diplomacyOpen, recruitOpen, castleOpen, hudHidden, helpSeen }) => ({
        graphics,
        diplomacyOpen,
        recruitOpen,
        castleOpen,
        hudHidden,
        helpSeen,
      }),
      onRehydrateStorage: () => (state) => {
        // Différé : ce rappel s'exécute pendant la création du store, qui n'est pas encore assigné.
        if (state && !state.helpSeen) queueMicrotask(() => useSettingsStore.setState({ helpOpen: true }));
      },
    },
  ),
);
