import { createContext, useContext, useState, ReactNode } from "react";
import type { HelpRequestDraft } from "@/lib/community";

interface HelpDraftContextType {
  pendingDraft: HelpRequestDraft | null;
  setPendingDraft: (draft: HelpRequestDraft | null) => void;
  clearDraft: () => void;
}

const HelpDraftContext = createContext<HelpDraftContextType | undefined>(undefined);

export const HelpDraftProvider = ({ children }: { children: ReactNode }) => {
  const [pendingDraft, setPendingDraft] = useState<HelpRequestDraft | null>(null);

  return (
    <HelpDraftContext.Provider
      value={{
        pendingDraft,
        setPendingDraft,
        clearDraft: () => setPendingDraft(null),
      }}
    >
      {children}
    </HelpDraftContext.Provider>
  );
};

export const useHelpDraft = () => {
  const context = useContext(HelpDraftContext);
  if (!context) {
    throw new Error("useHelpDraft must be used within a HelpDraftProvider");
  }
  return context;
};
