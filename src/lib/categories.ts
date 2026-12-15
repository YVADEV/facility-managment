import type { ExpenseClassification } from '@/types/domain.ts'

export interface CategoryTemplate {
  key: string
  nameRo: string
  nameEn: string
  color: string
  icon: string
  classification: ExpenseClassification
}

export const CATEGORY_TEMPLATES: CategoryTemplate[] = [
  { key: 'gas', nameRo: 'Gaz', nameEn: 'Gas', color: '#F97316', icon: 'flame', classification: 'operating' },
  { key: 'electricity', nameRo: 'Electricitate', nameEn: 'Electricity', color: '#EAB308', icon: 'zap', classification: 'operating' },
  { key: 'water', nameRo: 'Apă', nameEn: 'Water', color: '#0EA5E9', icon: 'droplets', classification: 'operating' },
  { key: 'internet', nameRo: 'Internet', nameEn: 'Internet', color: '#8B5CF6', icon: 'wifi', classification: 'operating' },
  { key: 'maintenance_fee', nameRo: 'Întreținere', nameEn: 'Maintenance fee', color: '#14B8A6', icon: 'building', classification: 'operating' },
  { key: 'waste', nameRo: 'Salubritate', nameEn: 'Waste', color: '#78716C', icon: 'trash', classification: 'operating' },
  { key: 'repairs', nameRo: 'Reparații', nameEn: 'Repairs', color: '#64748B', icon: 'hammer', classification: 'operating' },
  { key: 'insurance', nameRo: 'Asigurări', nameEn: 'Insurance', color: '#6366F1', icon: 'shield', classification: 'operating' },
  { key: 'taxes', nameRo: 'Impozite', nameEn: 'Taxes', color: '#EC4899', icon: 'landmark', classification: 'tax' },
  { key: 'rent', nameRo: 'Chirie', nameEn: 'Rent', color: '#16A34A', icon: 'banknote', classification: 'operating' },
  { key: 'financing', nameRo: 'Finanțare', nameEn: 'Financing', color: '#0F766E', icon: 'landmark', classification: 'financing' },
  { key: 'capex', nameRo: 'Investiții', nameEn: 'Capital expenditure', color: '#B45309', icon: 'hammer', classification: 'capex' },
  { key: 'other', nameRo: 'Altele', nameEn: 'Other', color: '#98A2B3', icon: 'file', classification: 'operating' },
]

export const CALENDAR_FILTER_KEYS = [
  'gas',
  'electricity',
  'water',
  'internet',
  'maintenance_fee',
  'insurance',
  'taxes',
  'repairs',
  'rent',
] as const

export function categoryByKey(key: string): CategoryTemplate | undefined {
  return CATEGORY_TEMPLATES.find((category) => category.key === key)
}
