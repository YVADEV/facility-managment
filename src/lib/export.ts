import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function exportCsv(filename: string, rows: string[][]) {
  const body = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n')
  downloadBlob(filename, new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8' }))
}

export function exportExcel(filename: string, rows: string[][]) {
  const table = rows.map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`).join('')}</Row>`).join('')
  const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Raport"><Table>${table}</Table></Worksheet></Workbook>`
  downloadBlob(filename, new Blob([xml], { type: 'application/vnd.ms-excel' }))
}

export function exportPdf(filename: string, title: string, rows: string[][]) {
  const doc = new jsPDF()
  doc.text(title, 14, 16)
  autoTable(doc, { startY: 22, head: rows.slice(0, 1), body: rows.slice(1) })
  doc.save(filename)
}

function escapeXml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
