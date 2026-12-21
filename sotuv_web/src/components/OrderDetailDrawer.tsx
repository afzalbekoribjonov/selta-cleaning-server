import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  X,
  Pencil,
  User,
  Phone,
  MapPin,
  CalendarClock,
  Clock3,
  Users,
  StickyNote,
  Copy,
  Navigation,
  History,
  Package,
  MessageSquare,
  LayoutDashboard,
  Share2,
  Truck,
  Tag,
  UserCheck,
  AlertCircle,
  CheckCircle2,
  Circle,
} from 'lucide-react'
import { useOrder } from '@/hooks/useOrder'
import { useOrderItems } from '@/hooks/useOrderItems'
import { useComments } from '@/hooks/useComments'
import { subscribeStatusHistory, type Order, type StatusHistoryEntry } from '@/lib/orders'
import { subId, type OrderItem } from '@/lib/order-items'
import { STATUS_CONFIG, TARIFF_CONFIG, colorStageFor, COLOR_STAGE_HEX } from '@/lib/status-config'
import { useTariffs } from '@/hooks/useTariffs'
import { useOrderSources } from '@/hooks/useOrderSources'
import { formatPhoneDisplay } from '@/lib/phone'
import { formatAmount, formatMoney, unitAmountOf, unitOfCalcType, UNIT_LABELS, UNIT_ORDER } from '@/lib/format'
import { dateKey, dueLabel, daysUntilDate, formatDateTime, formatDayKey, timeAgo } from '@/lib/uz-dates'
import {
  SERVICE_LABEL,
  distinctTariffs,
  effectiveDueDate,
  itemStageCounts,
  itemTotal,
  orderAmount,
  serviceKind,
} from '@/lib/order-view'
import { useStaff } from '@/lib/data-context'
import { useEscapeClose } from '@/hooks/useUi'
import { cn } from '@/lib/utils'
import { CommentsSection } from '@/components/CommentsSection'
import { EditOrderModal } from '@/components/EditOrderModal'
import { TeamAssignModal } from '@/components/TeamAssignModal'
import { Spinner } from '@/components/Spinner'
import { PrepaymentCard } from '@/components/PrepaymentCard'
import { BonusInfo } from '@/components/BonusInfo'
import { StageBar } from '@/components/ui/primitives'
import { useCopy } from '@/components/ui/Toast'
import { FlagPills, PhaseBadge, SERVICE_ICON, TariffDots } from '@/components/orders/OrderBits'

type Tab = 'info' | 'items' | 'history' | 'comments'

export function OrderDetailDrawer({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const order = useOrder(orderId)
  const { items, loading: itemsLoading } = useOrderItems(orderId)
  const { comments } = useComments(orderId)
  const [tab, setTab] = useState<Tab>('info')
  const [editOpen, setEditOpen] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  useEscapeClose(onClose, !editOpen && !teamOpen)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  useEffect(() => setTab('info'), [orderId])

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-ink/35 backdrop-blur-[1px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Buyurtma"
    >
      <div className="flex h-full w-full flex-col bg-bg shadow-2xl animate-[slideIn_.18s_ease-out] sm:max-w-2xl">
        {order === undefined ? (
          <Spinner className="py-24" />
        ) : order === null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle size={28} className="text-gray" />
            <p className="text-sm font-bold text-gray-dark">Buyurtma topilmadi yoki o'chirilgan</p>
            <button onClick={onClose} className="rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-bold text-white">
              Yopish
            </button>
          </div>
        ) : (
          <>
            <Header
              order={order}
              onClose={onClose}
              onEdit={() => setEditOpen(true)}
              onTeam={() => setTeamOpen(true)}
              tab={tab}
              setTab={setTab}
              itemCount={order.serviceType === 'onsite' ? null : itemTotal(order)}
              commentCount={comments.length}
            />
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4 sm:px-6">
              {tab === 'info' && <InfoTab order={order} onTeam={() => setTeamOpen(true)} onTab={setTab} />}
              {tab === 'items' && <ItemsTab order={order} items={items} loading={itemsLoading} />}
              {tab === 'history' && <HistoryTab order={order} items={items} />}
              {tab === 'comments' && <CommentsSection orderId={order.id} />}
            </div>
          </>
        )}
      </div>

      {order && editOpen && <EditOrderModal order={order} onClose={() => setEditOpen(false)} />}
      {order && teamOpen && <TeamAssignModal orderId={order.id} onClose={() => setTeamOpen(false)} />}
    </div>
  )
}

function Header({
  order,
  onClose,
  onEdit,
  onTeam,
  tab,
  setTab,
  itemCount,
  commentCount,
}: {
  order: Order
  onClose: () => void
  onEdit: () => void
  onTeam: () => void
  tab: Tab
  setTab: (t: Tab) => void
  itemCount: number | null
  commentCount: number
}) {
  const copy = useCopy()
  const navigate = useNavigate()
  const kind = serviceKind(order)
  const KindIcon = SERVICE_ICON[kind]
  const gps = order.gpsCoords?.trim()
  const mapUrl = gps && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(gps) ? `https://yandex.uz/maps/?pt=${gps.split(',').reverse().join(',')}&z=17&l=map` : null
  const needsTeam = order.serviceType === 'onsite' && order.status === 'new'

  function shareText() {
    const lines = [
      `Buyurtma #${order.orderNumber}`,
      `Mijoz: ${order.customerName || "Noma'lum"}`,
      `Telefon: ${formatPhoneDisplay(order.phone)}`,
      order.location ? `Manzil: ${order.location}` : null,
      `Xizmat: ${SERVICE_LABEL[kind]}`,
      `Summa: ${formatMoney(orderAmount(order))}`,
      mapUrl ? `Xarita: ${mapUrl}` : null,
    ]
    return lines.filter(Boolean).join('\n')
  }

  const tabs: { key: Tab; label: string; icon: typeof User; count?: number | null }[] = [
    { key: 'info', label: 'Umumiy', icon: LayoutDashboard },
    { key: 'items', label: 'Mahsulot', icon: Package, count: itemCount },
    { key: 'history', label: 'Tarix', icon: History },
    { key: 'comments', label: 'Izohlar', icon: MessageSquare, count: commentCount },
  ]

  return (
    <div className="border-b border-border bg-surface">
      <div className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-primary/10 text-brand-primary">
          <KindIcon size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-xl font-extrabold text-ink">#{order.orderNumber}</h2>
            <PhaseBadge order={order} />
            <TariffDots tariffs={distinctTariffs(order)} withLabel />
          </div>
          <p className="mt-0.5 truncate text-sm font-bold text-ink">{order.customerName || "Noma'lum mijoz"}</p>
          <p className="text-xs text-gray-dark">
            {SERVICE_LABEL[kind]} · {formatDateTime(order.createdAt)}
          </p>
        </div>
        <button onClick={onClose} className="-mr-1 rounded-xl p-2 text-gray-dark hover:bg-bg hover:text-ink" aria-label="Yopish">
          <X size={22} />
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:px-6">
        <ActionButton href={`tel:${order.phone.replace(/[^\d+]/g, '')}`} icon={Phone} label="Qo'ng'iroq" primary />
        <ActionButton onClick={() => copy(formatPhoneDisplay(order.phone), 'Telefon raqam nusxalandi')} icon={Copy} label="Raqam" />
        {mapUrl && <ActionButton href={mapUrl} icon={Navigation} label="Xarita" external />}
        <ActionButton onClick={onEdit} icon={Pencil} label="Tahrirlash" />
        {needsTeam && <ActionButton onClick={onTeam} icon={Users} label="Jamoa" tone="danger" />}
        <ActionButton onClick={() => copy(shareText(), "Buyurtma ma'lumoti nusxalandi")} icon={Share2} label="Ulashish" />
        <ActionButton
          onClick={() => navigate(`/mijozlar?tel=${order.phone.replace(/\D/g, '').slice(-9)}`)}
          icon={UserCheck}
          label="Mijoz tarixi"
        />
      </div>

      <div className="flex gap-1 px-2 sm:px-4" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'relative flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 pb-2.5 pt-1.5 text-xs font-extrabold transition-colors sm:text-sm',
              tab === t.key ? 'text-brand-primary' : 'text-gray-dark hover:text-ink',
            )}
          >
            <t.icon size={15} className="hidden shrink-0 sm:block" />
            <span className="truncate">{t.label}</span>
            {t.count != null && t.count > 0 && (
              <span className={cn('rounded-full px-1.5 text-[10px] leading-4', tab === t.key ? 'bg-brand-primary text-white' : 'bg-bg text-gray-dark')}>
                {t.count}
              </span>
            )}
            {tab === t.key && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-brand-primary" />}
          </button>
        ))}
      </div>
    </div>
  )
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  href,
  primary,
  external,
  tone,
}: {
  icon: typeof User
  label: string
  onClick?: () => void
  href?: string
  primary?: boolean
  external?: boolean
  tone?: 'danger'
}) {
  const cls = cn(
    'flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition-colors',
    primary
      ? 'bg-success text-white shadow-sm hover:bg-success/90'
      : tone === 'danger'
        ? 'animate-pulse bg-danger text-white'
        : 'bg-bg text-ink ring-1 ring-border hover:bg-brand-primary/5 hover:text-brand-primary',
  )
  if (href) {
    return (
      <a href={href} className={cls} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
        <Icon size={15} />
        {label}
      </a>
    )
  }
  return (
    <button onClick={onClick} className={cls}>
      <Icon size={15} />
      {label}
    </button>
  )
}

function Section({ title, icon: Icon, children, action, className }: { title: string; icon: typeof User; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-border bg-surface p-4 sm:p-5', className)}>
      <div className="mb-3 flex items-center gap-2">
        <Icon size={16} className="shrink-0 text-brand-primary" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-extrabold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function InfoTab({ order, onTeam, onTab }: { order: Order; onTeam: () => void; onTab: (t: Tab) => void }) {
  const { nameOf } = useStaff()
  const { nameOf: sourceName } = useOrderSources()
  const due = effectiveDueDate(order)
  const kind = serviceKind(order)
  const total = itemTotal(order)
  const stages = itemStageCounts(order)
  const unitTotals = UNIT_ORDER.filter((u) => (order.itemUnitTotals[u] ?? 0) > 0)

  return (
    <div className="space-y-4">
      <FlagPills order={order} max={8} />

      {order.serviceType === 'onsite' && order.status === 'new' && (
        <button
          onClick={onTeam}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-danger bg-danger-bg py-3 text-sm font-extrabold text-danger hover:bg-danger/10"
        >
          <Users size={17} />
          {order.assignedTeam.length > 0 ? "Jamoani o'zgartirish" : 'Jamoa biriktirish'}
        </button>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <Metric
          label="Summa"
          value={formatMoney(orderAmount(order))}
          hint={order.totalPrice <= 0 && order.estimatedPrice ? 'taxminiy' : undefined}
          strong
          className="col-span-2 sm:col-span-1"
        />
        <Metric
          label={order.serviceType === 'onsite' ? 'Xizmat' : 'Mahsulotlar'}
          value={order.serviceType === 'onsite' ? 'Joyida' : `${total} ta`}
          hint={unitTotals.map((u) => `${formatAmount(order.itemUnitTotals[u])} ${UNIT_LABELS[u]}`).join(' · ') || undefined}
        />
        <Metric
          label="Muddat"
          value={due && order.status !== 'done' ? formatDayKey(dateKey(due)) : order.status === 'done' ? 'Yakunlangan' : '—'}
          hint={due && order.status !== 'done' ? dueLabel(due) : undefined}
          danger={!!due && order.status !== 'done' && daysUntilDate(due) < 0}
        />
      </div>

      {order.serviceType === 'pickup' && total > 0 && (
        <Section
          title="Sexdagi holat"
          icon={Package}
          action={
            <button onClick={() => onTab('items')} className="text-xs font-extrabold text-brand-primary hover:underline">
              Batafsil →
            </button>
          }
        >
          <StageBar stages={stages} total={total} className="h-2.5" />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {stages.map((s) => (
              <div key={s.key} className="flex items-center gap-2 rounded-xl bg-bg px-3 py-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-dark">{s.label}</span>
                <span className="text-sm font-extrabold text-ink">{s.count}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Mijoz va buyurtma" icon={User}>
        <dl className="divide-y divide-border text-sm">
          <InfoRow icon={User} label="Mijoz" value={order.customerName || "Noma'lum"} />
          <InfoRow icon={Phone} label="Telefon" value={formatPhoneDisplay(order.phone)} />
          <InfoRow icon={MapPin} label="Manzil" value={order.location || '—'} />
          <InfoRow icon={SERVICE_ICON[kind]} label="Xizmat turi" value={SERVICE_LABEL[kind]} />
          {order.source && <InfoRow icon={Tag} label="Manba" value={sourceName(order.source)} />}
          <InfoRow
            icon={Clock3}
            label="Qabul qildi"
            value={`${nameOf(order.createdBy, 'Xodim')} · ${formatDateTime(order.createdAt)}`}
          />
          {order.pickedUpAt && (
            <InfoRow
              icon={Truck}
              label="Olib keldi"
              value={`${order.pickedUpByName ?? nameOf(order.pickedUpBy, 'Dastavchik')} · ${formatDateTime(order.pickedUpAt)}`}
            />
          )}
          {order.assignment && (
            <InfoRow
              icon={Navigation}
              label="Topshiriq"
              value={`${order.assignment.driverName ?? nameOf(order.assignment.driverId, 'Dastavchik')}${order.assignment.date ? ` · ${formatDayKey(order.assignment.date)}` : ''}`}
            />
          )}
          {order.serviceType === 'onsite' && order.assignedTeam.length > 0 && (
            <InfoRow icon={Users} label="Jamoa" value={order.assignedTeam.map((id) => nameOf(id, 'Xodim')).join(', ')} />
          )}
          {order.serviceType === 'onsite' && order.dueDate && (
            <InfoRow icon={CalendarClock} label="Muddat" value={`${formatDayKey(dateKey(order.dueDate))} · ${dueLabel(order.dueDate)}`} />
          )}
        </dl>
      </Section>

      {(order.notedItems.length > 0 || order.estimatedPrice != null) && (
        <section className="rounded-2xl border border-brand-accent/40 bg-brand-accent/10 p-4 sm:p-5">
          <div className="mb-2 flex items-center gap-2">
            <StickyNote size={15} className="text-brand-primary-dark" />
            <span className="text-sm font-extrabold text-ink">Sotuv menejeri qaydlari</span>
          </div>
          {order.notedItems.map((n, i) => (
            <p key={i} className="text-sm font-semibold text-ink">
              {i + 1}. {n}
            </p>
          ))}
          {order.estimatedPrice != null && (
            <p className="mt-1.5 text-sm font-extrabold text-brand-primary">Taxminiy summa: {formatMoney(order.estimatedPrice)}</p>
          )}
        </section>
      )}

      <PrepaymentCard order={order} />
      <BonusInfo order={order} />

      {order.lastComment && (
        <button
          onClick={() => onTab('comments')}
          className="flex w-full items-start gap-2.5 rounded-2xl border border-border bg-surface p-4 text-left hover:border-brand-primary/40"
        >
          <MessageSquare size={16} className="mt-0.5 shrink-0 text-brand-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-gray-dark">
              Oxirgi izoh · {order.lastComment.authorName}
              {order.lastComment.at && ` · ${timeAgo(order.lastComment.at)}`}
            </span>
            <span className="mt-0.5 block text-sm text-ink">{order.lastComment.text}</span>
          </span>
        </button>
      )}
    </div>
  )
}

function Metric({
  label,
  value,
  hint,
  strong,
  danger,
  className,
}: {
  label: string
  value: string
  hint?: string
  strong?: boolean
  danger?: boolean
  className?: string
}) {
  return (
    <div className={cn('min-w-0 rounded-2xl border bg-surface px-4 py-3', danger ? 'border-danger/40 bg-danger-bg/40' : 'border-border', className)}>
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-dark">{label}</p>
      <p className={cn('mt-0.5 truncate font-heading text-lg font-extrabold', danger ? 'text-danger' : strong ? 'text-brand-primary' : 'text-ink')}>{value}</p>
      {hint && <p className={cn('truncate text-xs font-semibold', danger ? 'text-danger' : 'text-gray-dark')}>{hint}</p>}
    </div>
  )
}

function InfoRow({ icon: Icon, label, value }: { icon: typeof User; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
      <Icon size={15} className="mt-0.5 shrink-0 text-gray-dark" />
      <dt className="w-28 shrink-0 text-xs font-semibold text-gray-dark sm:w-32">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-sm font-semibold text-ink">{value}</dd>
    </div>
  )
}

const CONDITION_LABELS: Record<string, string> = { average: "O'rtacha", bad: 'Yomon', veryBad: 'Juda yomon' }

function measurement(item: OrderItem): string {
  const unit = unitOfCalcType(item.calcType)
  if (item.calcType === 'size') return item.sizeVariant === 'large' ? 'Katta' : 'Kichik'
  if (item.calcType === 'fixed') return ''
  const amount = unitAmountOf(item.calcType, item.qty)
  if (unit !== 'dona' && amount <= 0) return ''
  const dims = item.calcType === 'sqm' && item.width != null && item.height != null ? ` (${item.width}×${item.height})` : ''
  return `${formatAmount(amount)} ${UNIT_LABELS[unit]}${dims}`
}

function ItemsTab({ order, items, loading }: { order: Order; items: OrderItem[]; loading: boolean }) {
  const { nameOf } = useStaff()
  const tariffs = useTariffs()
  const [filter, setFilter] = useState<string>('all')
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const i of items) c[i.status ?? 'pending'] = (c[i.status ?? 'pending'] ?? 0) + 1
    return c
  }, [items])
  if (loading) return <Spinner className="py-16" />
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-gray-dark">
        {order.serviceType === 'onsite' ? 'Joyida yuvish — mahsulotlar jamoa tomonidan joyida yoziladi' : 'Hali mahsulot qo\'shilmagan'}
      </div>
    )
  }
  const shown = filter === 'all' ? items : items.filter((i) => (i.status ?? 'pending') === filter)
  const sum = items.reduce((s, i) => s + i.price, 0)

  return (
    <div className="space-y-3">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        <FilterPill active={filter === 'all'} onClick={() => setFilter('all')} label="Hammasi" count={items.length} />
        {Object.entries(counts).map(([status, n]) => (
          <FilterPill
            key={status}
            active={filter === status}
            onClick={() => setFilter(status)}
            label={STATUS_CONFIG[status]?.label ?? status}
            count={n}
            color={STATUS_CONFIG[status]?.color}
          />
        ))}
      </div>
      <div className="space-y-2">
        {shown.map((item) => {
          const st = STATUS_CONFIG[item.status ?? 'pending']
          const tariff = item.tariff ? TARIFF_CONFIG[item.tariff] : null
          const failed = item.qcStatus === 'failed'
          const done = item.status === 'done'
          const days = item.dueDate && !done ? daysUntilDate(item.dueDate) : null
          const m = measurement(item)
          const stage = !done && item.status && item.tariff && item.createdAt ? colorStageFor(item.tariff, item.createdAt, tariffs) : null
          const people = [
            item.washedBy && { k: 'Yuvdi', v: nameOf(item.washedBy, 'Xodim'), at: item.washedAt },
            item.packedBy && { k: 'Qadoqladi', v: nameOf(item.packedBy, 'Xodim'), at: item.packedAt },
            (item.deliveredBy || item.deliveredByName) && {
              k: 'Topshirdi',
              v: item.deliveredByName ?? nameOf(item.deliveredBy, 'Dastavchik'),
              at: item.deliveredAt,
            },
          ].filter(Boolean) as { k: string; v: string; at?: Date }[]
          return (
            <div key={item.id} className={cn('rounded-2xl border bg-surface p-3.5', failed ? 'border-danger/40' : 'border-border')}>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-primary/10 px-2 py-0.5 text-xs font-extrabold text-brand-primary">
                  {stage && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: COLOR_STAGE_HEX[stage] }}
                      title={stage === 'green' ? 'Vaqtida' : stage === 'yellow' ? 'Muddat yaqinlashmoqda' : 'Kechikmoqda'}
                    />
                  )}
                  {subId(item, order.orderNumber)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-bold', done ? 'text-success' : 'text-ink')}>{item.name}</p>
                  <p className="text-xs text-gray-dark">
                    {[m, item.condition ? `${CONDITION_LABELS[item.condition] ?? item.condition}${item.conditionSurchargePercent ? ` +${item.conditionSurchargePercent}%` : ''}` : null]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {item.price <= 0 && !done ? (
                    <span className="rounded-md bg-warning-bg px-1.5 py-0.5 text-[10px] font-extrabold text-[#B45309]">O'lchanmagan</span>
                  ) : (
                    <p className="text-sm font-extrabold text-ink">{formatMoney(item.price)}</p>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {st && (
                  <span className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold" style={{ color: st.color, background: st.bg }}>
                    {st.label}
                  </span>
                )}
                {tariff && (
                  <span className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold" style={{ color: tariff.color, background: tariff.bg }}>
                    {tariff.label}
                  </span>
                )}
                {days !== null && item.dueDate && (
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[10px] font-extrabold',
                      days < 0 ? 'bg-danger-bg text-danger' : days <= 1 ? 'bg-warning-bg text-[#B45309]' : 'bg-bg text-gray-dark',
                    )}
                  >
                    {formatDayKey(dateKey(item.dueDate))} · {dueLabel(item.dueDate)}
                  </span>
                )}
                {(item.returnCount ?? 0) > 0 && (
                  <span className="rounded-md bg-danger-bg px-1.5 py-0.5 text-[10px] font-extrabold text-danger">
                    {item.returnCount} marta qayta yuvilgan
                  </span>
                )}
              </div>
              {people.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-bg px-3 py-2">
                  {people.map((p) => (
                    <p key={p.k} className="text-[11px] text-gray-dark">
                      {p.k}: <b className="font-bold text-ink">{p.v}</b>
                      {p.at && <span className="text-gray"> · {formatDateTime(p.at)}</span>}
                    </p>
                  ))}
                </div>
              )}
              {failed && (
                <p className="mt-2 text-xs font-semibold text-danger">
                  {item.qcNote ? `Sifat nazorati rad etdi: ${item.qcNote}` : 'Sifat nazorati rad etdi — qayta ishlov kerak'}
                </p>
              )}
            </div>
          )
        })}
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-brand-primary px-4 py-3 text-white">
        <span className="text-sm font-bold">Jami: {items.length} ta mahsulot</span>
        <span className="font-heading text-lg font-extrabold">{formatMoney(sum)}</span>
      </div>
    </div>
  )
}

function FilterPill({ active, onClick, label, count, color }: { active: boolean; onClick: () => void; label: string; count: number; color?: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold',
        active ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink',
      )}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: active ? '#fff' : color }} />}
      {label}
      <span className={cn('text-[10px] font-extrabold', active ? 'text-white/80' : 'text-gray-dark')}>{count}</span>
    </button>
  )
}

interface TimelineEntry {
  at: Date
  title: string
  who: string | null
  note: string | null
  color: string
}

function HistoryTab({ order, items }: { order: Order; items: OrderItem[] }) {
  const { nameOf } = useStaff()
  const [history, setHistory] = useState<StatusHistoryEntry[] | null>(null)
  useEffect(() => subscribeStatusHistory(order.id, setHistory), [order.id])

  const entries = useMemo(() => {
    const list: TimelineEntry[] = []
    for (const h of history ?? []) {
      if (!h.changedAt) continue
      const st = STATUS_CONFIG[h.toStatus]
      list.push({
        at: h.changedAt,
        title: h.fromStatus ? `${STATUS_CONFIG[h.fromStatus]?.label ?? h.fromStatus} → ${st?.label ?? h.toStatus}` : `Buyurtma ochildi · ${st?.label ?? h.toStatus}`,
        who: h.changedBy ? nameOf(h.changedBy, 'Xodim') : null,
        note: h.note,
        color: st?.color ?? '#7A7482',
      })
    }
    for (const i of items) {
      const sid = subId(i, order.orderNumber)
      if (i.washedAt) list.push({ at: i.washedAt, title: `${sid} ${i.name} — yuvildi`, who: i.washedBy ? nameOf(i.washedBy, 'Xodim') : null, note: null, color: '#2F80D6' })
      if (i.packedAt) list.push({ at: i.packedAt, title: `${sid} ${i.name} — qadoqlandi`, who: i.packedBy ? nameOf(i.packedBy, 'Xodim') : null, note: null, color: '#B07400' })
      if (i.deliveredAt)
        list.push({
          at: i.deliveredAt,
          title: `${sid} ${i.name} — topshirildi`,
          who: i.deliveredByName ?? (i.deliveredBy ? nameOf(i.deliveredBy, 'Dastavchik') : null),
          note: null,
          color: '#1E9E5A',
        })
    }
    return list.sort((a, b) => b.at.getTime() - a.at.getTime())
  }, [history, items, nameOf, order.orderNumber])

  if (history === null) return <Spinner className="py-16" />
  if (entries.length === 0) {
    return <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-gray-dark">Tarix hali bo'sh</div>
  }
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:bg-border">
        {entries.map((e, idx) => (
          <li key={idx} className="relative flex gap-3 pl-0">
            <span className="relative z-10 mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-surface">
              {idx === 0 ? <CheckCircle2 size={16} style={{ color: e.color }} /> : <Circle size={12} fill={e.color} color={e.color} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{e.title}</p>
              <p className="text-xs text-gray-dark">
                {formatDateTime(e.at)}
                {e.who && <> · {e.who}</>}
              </p>
              {e.note && <p className="mt-0.5 text-xs italic text-gray-dark">{e.note}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
