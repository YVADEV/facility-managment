import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { ConfirmDialog, EmptyState, ErrorState, LoadingSkeleton, PageHeader, PropertySelector, SearchInput } from '@/components/shared.tsx'
import { Button, Dialog, Field, SelectInput, TextInput } from '@/components/ui/primitives.tsx'
import { useI18n } from '@/lib/i18n.ts'
import { useSelection } from '@/stores/selection.ts'
import { useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'
import type { DocumentCategory } from '@/types/domain.ts'

const CATEGORIES: DocumentCategory[] = ['contracts', 'invoices', 'insurance', 'property_deeds', 'warranties', 'tenant_docs', 'other']

export function DocumentsPage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const selection = useSelection((state) => state.selection)
  const query = useWorkspace()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<DocumentCategory | 'all'>((params.get('category') as DocumentCategory | null) ?? 'all')
  const [open, setOpen] = useState(params.get('upload') === '1')
  const [name, setName] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const data = query.data
  if (query.isLoading) return <LoadingSkeleton />
  if (query.isError || !data) return <ErrorState onRetry={() => void query.refetch()} />
  const properties = visibleProperties(data, selection)
  const ids = new Set(properties.map((property) => property.id))
  const docs = data.documents.filter((doc) => !doc.archivedAt && (!doc.propertyId || ids.has(doc.propertyId)) && (category === 'all' || doc.category === category) && doc.name.toLowerCase().includes(search.toLowerCase()))

  async function upload() {
    if (!file) return
    const bytes = new Uint8Array(await file.arrayBuffer())
    await repo.saveDocument({
      name: name || file.name,
      category: category === 'all' ? 'other' : category,
      propertyId: propertyId || null,
      tenantId: null,
      leaseId: null,
      expenseId: null,
      maintenanceTicketId: null,
      inventoryItemId: null,
      expiresAt: null,
      file: { name: file.name, mimeType: file.type || 'application/octet-stream', bytes },
    })
    setOpen(false)
    await invalidate()
  }

  return (
    <div>
      <PageHeader title={t('documents.title')} subtitle={t('documents.subtitle')} actions={
        <>
          <div className="w-56"><SearchInput value={search} onChange={setSearch} placeholder={t('common.search')} /></div>
          <PropertySelector properties={data.properties} />
          <SelectInput className="w-48" value={category} onChange={(event) => setCategory(event.target.value as DocumentCategory | 'all')} aria-label={t('expense.category')}>
            <option value="all">{t('common.all')}</option>
            {CATEGORIES.map((item) => <option key={item} value={item}>{t(`doc.${item}`)}</option>)}
          </SelectInput>
          <Button onClick={() => setOpen(true)}>{t('documents.upload')}</Button>
        </>
      } />
      {docs.length === 0 ? <EmptyState title={t('documents.empty')} /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {docs.map((doc) => (
            <article key={doc.id} className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-medium">{doc.name}</p>
              <p className="text-xs text-subtle">{t(`doc.${doc.category}`)} · {data.properties.find((property) => property.id === doc.propertyId)?.code ?? t('selector.all')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => void repo.resolveMedia(doc.source, doc.href).then(setPreview)}>{t('documents.preview')}</Button>
                <Button variant="secondary" onClick={() => void repo.resolveMedia(doc.source, doc.href).then((url) => { const link = document.createElement('a'); link.href = url; link.download = doc.name; link.click() })}>{t('documents.download')}</Button>
                <Button variant="ghost" onClick={() => { const next = window.prompt(t('documents.rename'), doc.name); if (next) void repo.saveDocument({ id: doc.id, name: next, category: doc.category, propertyId: doc.propertyId, tenantId: doc.tenantId, leaseId: doc.leaseId, expenseId: doc.expenseId, maintenanceTicketId: doc.maintenanceTicketId, inventoryItemId: doc.inventoryItemId, expiresAt: doc.expiresAt }).then(invalidate) }}>{t('documents.rename')}</Button>
                <Button variant="danger" onClick={() => setRemoveId(doc.id)}>{t('common.delete')}</Button>
              </div>
            </article>
          ))}
        </div>
      )}
      <Dialog open={open} title={t('documents.upload')} onClose={() => setOpen(false)}>
        <div className="grid gap-3">
          <Field label={t('income.title')}><TextInput value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label={t('common.property')}>
            <SelectInput value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
              <option value="">{t('selector.all')}</option>
              {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
            </SelectInput>
          </Field>
          <input type="file" accept="application/pdf,image/*" aria-label={t('documents.upload')} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <Button onClick={() => void upload()}>{t('common.save')}</Button>
        </div>
      </Dialog>
      <Dialog open={preview != null} title={t('documents.preview')} onClose={() => setPreview(null)} wide>
        {preview ? (preview.startsWith('data:image') || preview.startsWith('blob:') ? <img src={preview} alt="" className="max-h-[60vh] w-full object-contain" /> : <iframe title={t('documents.preview')} src={preview} className="h-[60vh] w-full rounded-xl border border-line" />) : null}
      </Dialog>
      <ConfirmDialog open={removeId != null} title={t('common.delete')} body={t('documents.deleteConfirm')} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')} onClose={() => setRemoveId(null)} onConfirm={() => { if (removeId) void repo.deleteDocument(removeId).then(invalidate); setRemoveId(null) }} />
    </div>
  )
}
