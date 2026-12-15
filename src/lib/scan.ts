export interface ExtractedInvoice {
  provider: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  dueDate: string | null
  totalMinor: number | null
  currency: 'RON' | 'EUR' | null
  vatMinor: number | null
  categoryKey: string | null
  customerNumber: string | null
  serviceAddress: string | null
  propertyId: string | null
}

export type ScanResult =
  | { configured: false }
  | { configured: true; fields: ExtractedInvoice; warnings: string[] }

export async function scanInvoice(file: File, accessToken: string | null): Promise<ScanResult> {
  const url = import.meta.env.VITE_INVOICE_SCAN_URL?.trim()
  if (!url) return { configured: false }
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(url, {
    method: 'POST',
    body,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  })
  if (response.status === 503) return { configured: false }
  if (!response.ok) throw new Error('Scan failed')
  const payload = (await response.json()) as { configured?: boolean; fields?: ExtractedInvoice; warnings?: string[] }
  if (payload.configured === false) return { configured: false }
  return {
    configured: true,
    fields: payload.fields ?? emptyExtraction(),
    warnings: payload.warnings ?? [],
  }
}

export function emptyExtraction(): ExtractedInvoice {
  return {
    provider: null,
    invoiceNumber: null,
    invoiceDate: null,
    dueDate: null,
    totalMinor: null,
    currency: null,
    vatMinor: null,
    categoryKey: null,
    customerNumber: null,
    serviceAddress: null,
    propertyId: null,
  }
}
