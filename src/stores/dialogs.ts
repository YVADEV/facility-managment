import { create } from 'zustand'

interface ExpenseDraft {
  id?: string
  propertyId?: string
  dueDate?: string
}

interface DialogState {
  expense: ExpenseDraft | null
  incomeOpen: boolean
  scanOpen: boolean
  openExpense: (draft?: ExpenseDraft) => void
  closeExpense: () => void
  setIncomeOpen: (open: boolean) => void
  setScanOpen: (open: boolean) => void
}

export const useDialogs = create<DialogState>((set) => ({
  expense: null,
  incomeOpen: false,
  scanOpen: false,
  openExpense: (draft) => set({ expense: draft ?? {} }),
  closeExpense: () => set({ expense: null }),
  setIncomeOpen: (incomeOpen) => set({ incomeOpen }),
  setScanOpen: (scanOpen) => set({ scanOpen }),
}))
