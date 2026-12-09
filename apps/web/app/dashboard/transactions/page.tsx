'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Keyboard, ListChecks } from 'lucide-react'
import { useTransactions, useRefreshAll, useDuplicateGroups } from '@/lib/hooks'
import { TransactionTable } from '@/components/dashboard/TransactionTable'
import { SimilarTransactionClusters } from '@/components/dashboard/transactions/SimilarTransactionClusters'
import { TransactionInsightsPanel } from '@/components/dashboard/transactions/TransactionInsightsPanel'
import { ManualTransactionForm } from '@/components/forms/ManualTransactionForm'
import { TransactionFilters } from '@/components/forms/TransactionFilters'
import { ExportButton } from '@/components/ui/ExportButton'
import { Spinner } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { useRealtimeRefresh } from '@/contexts/RealtimeContext'
import { useAuth } from '@/components/auth-provider'
import { usePreferences } from '@/lib/PreferencesContext'
import { useTranslation } from '@/lib/translations'
import { NEW_TRANSACTION_PARAM } from '@/lib/transaction-entry'

const SEARCH_INPUT_ID = 'transactions-search-input'
const TRANSACTION_FORM_ID = 'manual-transaction-panel'

function updateFormVisibility(open: boolean) {
  const url = new URL(window.location.href)
  if (open) {
    url.searchParams.set(NEW_TRANSACTION_PARAM, '1')
  } else {
    url.searchParams.delete(NEW_TRANSACTION_PARAM)
  }
  window.history.replaceState(null, '', url)
}

function changeTransactionType(type: string) {
  const url = new URL(window.location.href)
  if (type === 'income' || type === 'expense') {
    if (url.searchParams.get('type') === type) return
    url.searchParams.set('type', type)
  } else {
    if (!url.searchParams.has('type')) return
    url.searchParams.delete('type')
  }
  window.history.pushState(null, '', url)
}

function isTypingTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null
  if (!element) return false

  const tagName = element.tagName.toLowerCase()
  return (
    element.isContentEditable ||
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select'
  )
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TransactionsLoading />}>
      <TransactionsContent />
    </Suspense>
  )
}

function TransactionsLoading() {
  const { language } = usePreferences()
  const { t } = useTranslation(language)
  return (
    <div className="flex items-center justify-center min-h-[400px]">
      <Spinner size="lg" label={t('loading')} />
    </div>
  )
}

function TransactionsContent() {
  const { user } = useAuth()
  const { language } = usePreferences()
  const { t } = useTranslation(language)
  const searchParams = useSearchParams()
  const showForm = searchParams.get(NEW_TRANSACTION_PARAM) === '1'
  const typeParam = searchParams.get('type')
  const transactionType = typeParam === 'income' || typeParam === 'expense' ? typeParam : ''
  const formRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const { data: transactions, error, isLoading, mutate: mutateTransactions } = useTransactions(
    transactionType ? { ...filters, type: transactionType } : filters,
  )
  const { data: duplicateGroups } = useDuplicateGroups({ days: 90, windowDays: 1, amountTolerance: 0 })
  const refreshAll = useRefreshAll()

  useRealtimeRefresh(() => {
    void mutateTransactions()
  }, [mutateTransactions])

  const duplicateIds = useMemo(() => {
    if (!duplicateGroups) return new Set<string>()
    return new Set(duplicateGroups.flatMap((group) => group.transactions.map((tx) => tx.id)))
  }, [duplicateGroups])
  const duplicateCount = duplicateIds.size

  const closeForm = useCallback(() => {
    updateFormVisibility(false)
    toggleRef.current?.focus()
  }, [])

  useEffect(() => {
    if (showForm) formRef.current?.focus()
  }, [showForm])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.getElementById(SEARCH_INPUT_ID)?.focus()
        return
      }

      if (isTypingTarget(event.target)) {
        if (event.key === 'Escape' && showForm) {
          closeForm()
        }
        return
      }

      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        if (showForm) closeForm()
        else updateFormVisibility(true)
      }

      if (event.key === '/' || event.key.toLowerCase() === 'f') {
        event.preventDefault()
        document.getElementById(SEARCH_INPUT_ID)?.focus()
      }

      if (event.key === 'Escape' && showForm) {
        event.preventDefault()
        closeForm()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeForm, showForm])

  const handleSuccess = async () => {
    closeForm()
    await refreshAll()
  }

  return (
    <div className="space-y-6" id="main-content">
      {/* Breadcrumbs */}
      <Breadcrumbs
        items={[
          { label: t('transactions'), icon: <ListChecks className="w-4 h-4" /> }
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t('all_transactions')}</h1>
          {!isLoading && !error && (
            <p className="text-muted-foreground mt-1">
              {t('total_transactions', { count: transactions?.length || 0 })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!error && transactions && transactions.length > 0 && (
            <ExportButton transactions={transactions} />
          )}
          <Button
            ref={toggleRef}
            onClick={() => showForm ? closeForm() : updateFormVisibility(true)}
            variant="primary"
            data-testid="add-transaction-toggle"
            aria-expanded={showForm}
            aria-controls={showForm ? TRANSACTION_FORM_ID : undefined}
          >
            {showForm ? t('close_form') : t('new_transaction')}
          </Button>
        </div>
      </div>

      {showForm && (
        <section
          id={TRANSACTION_FORM_ID}
          ref={formRef}
          tabIndex={-1}
          aria-label={t('manual_transaction')}
          className="max-w-2xl rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <ManualTransactionForm onSuccess={handleSuccess} />
        </section>
      )}

      <div className="rounded-2xl border border-border/70 bg-card/70 px-4 py-3 text-xs text-muted-foreground backdrop-blur-sm">
        <p className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <Keyboard className="h-3.5 w-3.5 text-primary" />
          {language === 'tr' ? 'Kısayollar:' : 'Shortcuts:'}
          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-foreground">N</span> {language === 'tr' ? 'yeni işlem' : 'new transaction'}
          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-foreground">/</span> {language === 'tr' ? 'filtre arama' : 'filter search'}
          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-foreground">Ctrl/Cmd + K</span> {language === 'tr' ? 'arama odakla' : 'focus search'}
          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-foreground">Esc</span> {language === 'tr' ? 'form kapat' : 'close form'}
        </p>
      </div>

      {!error && transactions && transactions.length > 0 && (
        <TransactionInsightsPanel
          transactions={transactions}
          duplicateCount={duplicateCount}
        />
      )}

      {!error && transactions && transactions.length > 0 && (
        <SimilarTransactionClusters
          transactions={transactions}
          onApplied={async () => {
            await mutateTransactions()
          }}
        />
      )}

      <TransactionFilters
        searchInputId={SEARCH_INPUT_ID}
        transactionType={transactionType}
        onTypeChange={changeTransactionType}
        onFilterChange={setFilters}
      />

      {isLoading ? (
        <TransactionsLoading />
      ) : error ? (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-destructive">
          {t('server_error')}
        </p>
      ) : transactions && transactions.length > 0 ? (
        <TransactionTable
          transactions={transactions}
          title="Tüm İşlemler"
          currentUserId={user?.id}
          duplicateIds={duplicateIds}
          onRefresh={mutateTransactions}
        />
      ) : (
        <div className="p-8 text-center bg-card rounded-2xl border border-border">
          <p className="text-muted-foreground">Henüz işlem yok. Yeni işlem ekleyin veya PDF yükleyin.</p>
        </div>
      )}
    </div>
  )
}
