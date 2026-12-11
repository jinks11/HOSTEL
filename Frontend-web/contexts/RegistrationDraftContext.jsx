import React, { createContext, useCallback, useContext, useState } from "react";
import { useLocalSearchParams } from "expo-router";

const RegistrationDraftContext = createContext(null);

export function RegistrationDraftProvider({ children }) {
  const [draft, setDraft] = useState({});
  const updateDraft = useCallback((values) => {
    setDraft((previous) => ({ ...previous, ...values }));
  }, []);
  const resetDraft = useCallback((values = {}) => setDraft(values), []);

  return (
    <RegistrationDraftContext.Provider value={{ draft, updateDraft, resetDraft }}>
      {children}
    </RegistrationDraftContext.Provider>
  );
}

export function useRegistrationDraft() {
  const { draft, updateDraft, resetDraft } = useContext(RegistrationDraftContext);
  const { fromReview } = useLocalSearchParams();
  return {
    params: { ...draft, fromReview: fromReview === "true" ? "true" : undefined },
    updateDraft,
    resetDraft,
  };
}
