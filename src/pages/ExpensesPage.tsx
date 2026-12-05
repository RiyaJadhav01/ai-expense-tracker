
import { useState, useMemo } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useExpenses } from '@/hooks/useExpenses'
import { supabase } from '@/lib/supabase'
import { EXPENSE_CATEGORIES } from '@/types/expense'
import type { ExpenseCategory } from '@/types/expense'

export interface Expense {
  id?: string
  title?: string
  description?: string
  amount: number
  category: string
  date: string
  receipt_url?: string
}

type FilterCategory = ExpenseCategory | 'All'

// Check whether a category belongs to the official category list.
const isExpenseCategory = (value: unknown): value is ExpenseCategory => {
  return (
    typeof value === 'string' &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  )
}

// Handle older or unexpected category values safely.
const normalizeCategory = (value: unknown): ExpenseCategory => {
  if (value === 'Medical') return 'Bills'
  return isExpenseCategory(value) ? value : 'Other'
}

// Automatically detect an expense category from its description.
const detectCategory = (description: string): ExpenseCategory => {
  const text = description.toLowerCase().trim()

  if (!text) return 'Other'

  const matches = (keywords: string[]) =>
    keywords.some((keyword) => text.includes(keyword))

  if (
    matches([
      'college', 'school', 'tuition', 'university', 'coaching',
      'course', 'exam', 'textbook', 'stationery', 'udemy',
      'coursera', 'education', 'study material',
      'online class', 'workshop', 'certification', 'library', 'printing', 'project fee'
    ])
  ) {
    return 'Education'
  }


  if (
    matches([
      'uber', 'ola', 'taxi', 'cab', 'bus', 'metro', 'train',
      'auto', 'rickshaw', 'petrol', 'diesel', 'fuel',
      'parking', 'toll', 'transport', 'commute', 'flight', 'airline', 'hotel', 'resort', 'vacation',
      'holiday', 'trip', 'travel', 'airbnb', 'tour',
      'booking.com', 'rapido', 'bike', 'scooter', 'vehicle', 'car wash', 'vehicle service', 'tyre', 'repair'
    ])
  ) {
    return 'Transport'
  }

  if (
    matches([
      'food', 'lunch', 'dinner', 'breakfast', 'grocery',
      'milk', 'fruit', 'vegetable', 'cafe', 'coffee',
      'restaurant', 'pizza', 'snack', 'brunch', 'bakery', 'tea',' juice', 'ice cream', 'sweets', 'snacks', 'swiggy', 'zomato', 'vegetables'
    ])
  ) {
    return 'Food'
  }

  if (
    matches([
      'electricity', 'water bill', 'wifi', 'internet bill',
      'utility', 'rent', 'apartment', 'recharge',
      'mobile bill', 'phone bill', 'gas bill', 'maintenance', 'subscription', 'broadband', 'cylinder',' lpg', 'insurance', 'emi', 'loan'
    ])
  ) {
    return 'Bills'
  }

  if (
    matches([
      'netflix', 'spotify', 'movie', 'cinema', 'concert',
      'entertainment', 'game', 'theatre', 'show', 'youtube premium', 'prime video', 'disney', 'hotstar', 'event', 'bowling'
    ])
  ) {
    return 'Entertainment'
  }

  if (
    matches([
      'shopping', 'amazon', 'flipkart', 'clothes',
      'zara', 'jacket', 'shoes', 'fashion', 'purchase',
      'mall', 'store',' meesho', 'myntra', 'accessories', 'electronics', 'furniture', 'beauty', 'cosmetics', 'gifts'
    ])
  ) {
    return 'Shopping'
  }

  return 'Other'
}

export function ExpensesPage() {
  const { user } = useAuth()
  const { expenses, loading, error } = useExpenses(user?.id)

  const currentDate = new Date()
  const today = currentDate.toISOString().split('T')[0]

  const [editingId, setEditingId] = useState<string | null>(null)

  // Filter and search state
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] =
    useState<FilterCategory>('All')
  const [sortBy, setSortBy] = useState('date-desc')

  // Date filter state
  const [selectedMonth, setSelectedMonth] = useState(
    (currentDate.getMonth() + 1).toString().padStart(2, '0')
  )
  const [selectedYear, setSelectedYear] = useState(
    currentDate.getFullYear().toString()
  )

  // Add/Edit expense modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newCategory, setNewCategory] =
    useState<ExpenseCategory>('Shopping')
  const [newDate, setNewDate] = useState(today)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Receipt scanning state
  const [isScanning, setIsScanning] = useState(false)
  const [receiptUrl, setReceiptUrl] = useState('')

  const months = [
    { value: '01', label: 'January' },
    { value: '02', label: 'February' },
    { value: '03', label: 'March' },
    { value: '04', label: 'April' },
    { value: '05', label: 'May' },
    { value: '06', label: 'June' },
    { value: '07', label: 'July' },
    { value: '08', label: 'August' },
    { value: '09', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
  ]

  const years = Array.from(
    { length: 5 },
    (_, index) => currentDate.getFullYear() - index
  )

  // Handle receipt upload and AI extraction
  const handleScanReceipt = async (file: File) => {
    if (!user?.id) {
      alert('Please sign in before uploading a receipt.')
      return
    }

    setIsScanning(true)

    try {
      const fileName = `${user.id}/${Date.now()}-${file.name}`

      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(fileName, file)

      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage
        .from('receipts')
        .getPublicUrl(fileName)

      const uploadedUrl = publicUrlData.publicUrl
      setReceiptUrl(uploadedUrl)

      const { data: extractedData, error: functionError } =
        await supabase.functions.invoke('categorize-expense', {
          body: { imageUrl: uploadedUrl },
        })

      if (functionError) {
        throw new Error(
          functionError.message || 'Error calling AI receipt function'
        )
      }

      if (extractedData?.amount != null) {
        setNewAmount(String(extractedData.amount))
      }

      if (extractedData?.category) {
        setNewCategory(normalizeCategory(extractedData.category))
      }

      if (extractedData?.date) {
        setNewDate(extractedData.date)
      }

      if (extractedData?.merchant) {
        setNewTitle(String(extractedData.merchant))
      }
    } catch (err: unknown) {
      console.error('Error scanning receipt:', err)

      const errorMessage =
        err instanceof Error ? err.message : 'Unknown error'

      alert(
        `Could not automatically read the receipt: ${errorMessage}. Please fill in the details manually.`
      )
    } finally {
      setIsScanning(false)
    }
  }

  // Automatically categorize the expense title
  const handleTitleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value

    setNewTitle(text)
    setNewCategory(detectCategory(text))
  }

  // Filter and sort expenses
  const filteredAndSortedExpenses = useMemo(() => {
    const list = ((expenses as Expense[]) || []).filter((exp) => {
      const expDate = new Date(exp.date)

      const expMonth = (expDate.getMonth() + 1)
        .toString()
        .padStart(2, '0')

      const expYear = expDate.getFullYear().toString()

      const matchesDate =
        expMonth === selectedMonth && expYear === selectedYear

      const matchesCategory =
        selectedCategory === 'All' ||
        exp.category === selectedCategory

      const title = String(
        exp.title || exp.description || ''
      ).toLowerCase()

      const matchesSearch = title.includes(searchQuery.toLowerCase())

      return matchesDate && matchesCategory && matchesSearch
    })

    return list.sort((a, b) => {
      if (sortBy === 'date-desc') {
        return new Date(b.date).getTime() - new Date(a.date).getTime()
      }

      if (sortBy === 'date-asc') {
        return new Date(a.date).getTime() - new Date(b.date).getTime()
      }

      if (sortBy === 'amount-desc') {
        return Number(b.amount || 0) - Number(a.amount || 0)
      }

      if (sortBy === 'amount-asc') {
        return Number(a.amount || 0) - Number(b.amount || 0)
      }

      return 0
    })
  }, [
    expenses,
    selectedMonth,
    selectedYear,
    selectedCategory,
    searchQuery,
    sortBy,
  ])

  // Calculate total filtered spending
  const filteredTotal = useMemo(() => {
    return filteredAndSortedExpenses.reduce(
      (acc, curr) => acc + Number(curr.amount || 0),
      0
    )
  }, [filteredAndSortedExpenses])

  // Reset modal fields
  const resetForm = () => {
    setNewTitle('')
    setNewAmount('')
    setNewCategory('Shopping')
    setNewDate(today)
    setReceiptUrl('')
    setEditingId(null)
  }

  // Handle adding or updating an expense
  const handleAddExpense = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!newTitle.trim() || !newAmount || !newDate) {
      alert('Please fill in all fields.')
      return
    }

    const amount = Number(newAmount)

    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Please enter a valid amount greater than zero.')
      return
    }

    if (!user?.id) {
      alert('Please sign in before saving an expense.')
      return
    }

    setIsSubmitting(true)

    try {
      const expenseData = {
        description: newTitle.trim(),
        amount,
        category: newCategory,
        date: newDate,
        receipt_url: receiptUrl || null,
      }

      if (editingId) {
        const { error: updateError } = await supabase
          .from('expenses')
          .update(expenseData)
          .eq('id', editingId)
          .eq('user_id', user.id)

        if (updateError) throw updateError
      } else {
        const { error: insertError } = await supabase
          .from('expenses')
          .insert([
            {
              user_id: user.id,
              ...expenseData,
            },
          ])

        if (insertError) throw insertError
      }

      resetForm()
      setIsAddModalOpen(false)
      window.location.reload()
    } catch (err: unknown) {
      console.error('Error saving expense:', err)

      const errorMessage =
        err instanceof Error ? err.message : 'Failed to save expense.'

      alert(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle deleting an expense
  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this expense?')) {
      return
    }

    try {
      const { error: deleteError } = await supabase
        .from('expenses')
        .delete()
        .eq('id', id)

      if (deleteError) throw deleteError

      window.location.reload()
    } catch (err: unknown) {
      console.error('Error deleting expense:', err)

      const errorMessage =
        err instanceof Error ? err.message : 'Failed to delete expense.'

      alert(errorMessage)
    }
  }

  // Load an existing expense into the edit form
  const handleEdit = (exp: Expense) => {
    setEditingId(exp.id || null)
    setNewTitle(String(exp.description || exp.title || ''))
    setNewAmount(String(exp.amount || ''))
    setNewCategory(normalizeCategory(exp.category))
    setNewDate(String(exp.date || today))
    setReceiptUrl(String(exp.receipt_url || ''))
    setIsAddModalOpen(true)
  }

  if (loading) {
    return (
      <div className="text-center py-12 text-slate-500 font-medium">
        Loading expenses...
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center text-red-600 py-12 font-medium">
        Error: {error}
      </div>
    )
  }

  return (
    <div className="space-y-6 relative">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Expenses
          </h1>

          <p className="text-sm text-slate-500 mt-0.5">
            Manage and filter your transaction history
          </p>
        </div>

        <button
          onClick={() => {
            resetForm()
            setIsAddModalOpen(true)
          }}
          className="inline-flex items-center justify-center bg-brand-600 hover:bg-brand-700 text-white font-medium text-sm px-4 py-2 rounded-xl shadow-sm transition-colors"
        >
          + Add Expense
        </button>
      </div>

      {/* Filter Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          placeholder="Search description..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-white border border-slate-300 text-slate-700 text-sm rounded-xl px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />

        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="bg-white border border-slate-300 text-slate-700 text-sm rounded-xl px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          {months.map((month) => (
            <option key={month.value} value={month.value}>
              {month.label}
            </option>
          ))}
        </select>

        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="bg-white border border-slate-300 text-slate-700 text-sm rounded-xl px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          {years.map((year) => (
            <option key={year} value={String(year)}>
              {year}
            </option>
          ))}
        </select>

        {/* Corrected Category Filter */}
        <select
          value={selectedCategory}
          onChange={(e) =>
            setSelectedCategory(e.target.value as FilterCategory)
          }
          className="bg-white border border-slate-300 text-slate-700 text-sm rounded-xl px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          <option value="All">All Categories</option>

          {EXPENSE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="bg-white border border-slate-300 text-slate-700 text-sm rounded-xl px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          <option value="date-desc">Newest First</option>
          <option value="date-asc">Oldest First</option>
          <option value="amount-desc">Highest Amount</option>
          <option value="amount-asc">Lowest Amount</option>
        </select>
      </div>

      {/* Monthly Total Summary */}
      <div className="bg-brand-50 border border-brand-100 rounded-2xl p-4 flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-brand-600">
            Total Filtered Spending
          </span>

          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            ₹{filteredTotal.toLocaleString('en-IN')}
          </h2>
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Showing {filteredAndSortedExpenses.length} transaction(s)
        </div>
      </div>

      {/* Expenses List */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {filteredAndSortedExpenses.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-sm">
            No expenses found matching your criteria.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredAndSortedExpenses.map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between px-6 py-4 hover:bg-slate-50/80 transition-colors"
              >
                <div className="space-y-1">
                  <h4 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                    {exp.title || exp.description || 'Unnamed Expense'}

                    {exp.receipt_url && (
                      <a
                        href={exp.receipt_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-brand-600 bg-brand-50 px-2 py-0.5 rounded-md hover:underline font-medium"
                      >
                        📄 View Receipt
                      </a>
                    )}
                  </h4>

                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{exp.date}</span>
                    <span>•</span>

                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                      {exp.category}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <span className="font-bold text-slate-900 text-sm">
                    ₹{Number(exp.amount || 0).toLocaleString('en-IN')}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEdit(exp)}
                      className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 transition-colors"
                      title="Edit"
                      aria-label="Edit expense"
                    >
                      ✏️
                    </button>

                    <button
                      onClick={() => {
                        if (exp.id) handleDelete(exp.id)
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                      title="Delete"
                      aria-label="Delete expense"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add/Edit Expense Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Expense' : 'Add New Expense'}
              </h3>

              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false)
                  resetForm()
                }}
                className="text-slate-400 hover:text-slate-600 text-sm font-semibold"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="space-y-4">
              {/* Receipt Upload */}
              <div className="space-y-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Scan Receipt with AI (Optional)
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-center px-3 py-2 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold rounded-xl cursor-pointer border border-brand-200 transition-colors">
                    <span>📷 Take Photo</span>

                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          handleScanReceipt(e.target.files[0])
                        }
                        e.target.value = ''
                      }}
                      className="hidden"
                    />
                  </label>

                  <label className="flex items-center justify-center px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer border border-slate-300 transition-colors">
                    <span>📁 Upload File</span>

                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          handleScanReceipt(e.target.files[0])
                        }
                        e.target.value = ''
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {isScanning && (
                  <p className="text-xs text-brand-600 font-medium text-center animate-pulse mt-1">
                    ✨ Analyzing receipt image and extracting details...
                  </p>
                )}

                {receiptUrl && !isScanning && (
                  <p className="text-xs text-green-600 font-medium text-center mt-1">
                    ✓ Receipt uploaded successfully!
                  </p>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description / Title / Merchant
                </label>

                <input
                  type="text"
                  required
                  placeholder="e.g., Grocery or Store Name"
                  value={newTitle}
                  onChange={handleTitleChange}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              {/* Amount */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Amount (₹)
                </label>

                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Corrected Add Expense Category Dropdown */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>

                  <select
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(normalizeCategory(e.target.value))
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {EXPENSE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date
                  </label>

                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false)
                    resetForm()
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting || isScanning}
                  className="px-4 py-2 text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : editingId
                      ? 'Update Expense'
                      : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default ExpensesPage
