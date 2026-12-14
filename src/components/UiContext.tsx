import { createContext, useContext } from "react";
import type { Contact, Seller } from "../data/types";

export interface Ui {
  openDrill: (title: string, sellers: Seller[], sub?: string) => void;
  openSeller: (s: Seller) => void;
  contacts: Record<string, Contact> | null;
  canViewContacts: boolean;
  asOf: string | null;
  toast: (m: string) => void;
}
export const UiCtx = createContext<Ui | null>(null);
export const useUi = () => { const u = useContext(UiCtx); if (!u) throw new Error("UiCtx missing"); return u; };
