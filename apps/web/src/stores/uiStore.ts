import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
  // Mobile sidebar state
  isMobileSidebarOpen: boolean;
  openMobileSidebar: () => void;
  closeMobileSidebar: () => void;
  toggleMobileSidebar: () => void;

  // Theme state (if not handled elsewhere)
  theme: 'light' | 'dark' | 'system';
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      isMobileSidebarOpen: false,
      openMobileSidebar: () => set({ isMobileSidebarOpen: true }),
      closeMobileSidebar: () => set({ isMobileSidebarOpen: false }),
      toggleMobileSidebar: () => set((state) => ({ isMobileSidebarOpen: !state.isMobileSidebarOpen })),

      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'webloom-ui-store',
      partialize: (state) => ({ theme: state.theme }),
    }
  )
);