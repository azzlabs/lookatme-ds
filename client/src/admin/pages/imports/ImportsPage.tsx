import {
  IMPORT_KIND_LABELS,
  IMPORT_KINDS,
  IMPORT_STATUS_LABELS,
  IMPORT_STATUSES,
  type ImportDto,
} from '@lookatme/shared';
import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Can, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button } from '../../../ui/Button.js';
import {
  chipsFromParams,
  DataList,
  FilterChips,
  FilterMenu,
  Pagination,
  SearchInput,
  type FilterOption,
} from '../../../ui/DataList.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { TagBadge } from '../../../ui/Tags.js';
import { ImportModal } from './ImportModal.js';
import { ImportStatusBadge } from './ImportProgress.js';

const DEFAULTS = { sort: 'createdAt', order: 'desc', filterKeys: ['kind', 'status'] } as const;
const KIND_OPTIONS: FilterOption[] = IMPORT_KINDS.map((k) => ({
  value: k,
  label: IMPORT_KIND_LABELS[k],
}));
const STATUS_OPTIONS: FilterOption[] = IMPORT_STATUSES.map((s) => ({
  value: s,
  label: IMPORT_STATUS_LABELS[s],
}));

export function ImportsPage() {
  const tz = useTimezone();
  const [open, setOpen] = useState(false);
  const { list, query, items, total, refreshing } = useDataList<ImportDto>(
    'imports',
    '/api/imports',
    DEFAULTS,
  );
  const chips = chipsFromParams(list, {
    kind: { name: 'Tipo', options: KIND_OPTIONS },
    status: { name: 'Stato', options: STATUS_OPTIONS },
  });

  return (
    <>
      <PageHeading
        title="Importazioni"
        actions={
          <Can role="editor">
            <Button icon={FileUp} split onClick={() => setOpen(true)}>
              Nuova importazione
            </Button>
          </Can>
        }
      />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <>
            <SearchInput value={list.state.q} onChange={list.setQ} placeholder="Cerca per nome" />
            <FilterMenu
              label="Tipo"
              options={KIND_OPTIONS}
              values={list.state.filters.kind ?? []}
              onChange={(v) => list.setFilter('kind', v)}
            />
            <FilterMenu
              label="Stato"
              options={STATUS_OPTIONS}
              values={list.state.filters.status ?? []}
              onChange={(v) => list.setFilter('status', v)}
            />
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        footer={
          total > 0 && (
            <Pagination
              page={list.state.page}
              pageSize={list.state.pageSize}
              total={total}
              onPage={list.setPage}
              onPageSize={list.setPageSize}
            />
          )
        }
      >
        {query.isPending ? (
          <div className="h-40" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FileUp}
            title={
              list.hasFilters ? 'Nessuna importazione per questi filtri' : 'Nessuna importazione'
            }
          >
            {!list.hasFilters &&
              'Importa un PDF o un gruppo di immagini per creare molte slide in un colpo solo.'}
          </EmptyState>
        ) : (
          <Table>
            <THead>
              <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                Nome
              </SortableTH>
              <TH>Tipo</TH>
              <TH>Tag</TH>
              <SortableTH column="status" {...list.state} onSort={list.toggleSort}>
                Stato
              </SortableTH>
              <TH className="text-right">Slide</TH>
              <TH>Autore</TH>
              <SortableTH column="createdAt" {...list.state} onSort={list.toggleSort}>
                Data
              </SortableTH>
            </THead>
            <tbody>
              {items.map((imp) => (
                <TR key={imp.id}>
                  <TD className="font-bold text-gray-800">
                    <Link
                      to={`/admin/imports/${imp.id}`}
                      className="hover:text-primary hover:underline"
                    >
                      {imp.name}
                    </Link>
                  </TD>
                  <TD>{IMPORT_KIND_LABELS[imp.kind]}</TD>
                  <TD>{imp.tag && <TagBadge tag={imp.tag} />}</TD>
                  <TD>
                    <ImportStatusBadge status={imp.status} />
                    {imp.status === 'processing' && imp.totalItems > 0 && (
                      <span className="ml-2 text-xs text-gray-500">
                        {imp.processedItems + imp.failedItems}/{imp.totalItems}
                      </span>
                    )}
                  </TD>
                  <TD className="text-right">
                    {imp.slideCount > 0 ? (
                      <Link
                        to={`/admin/slides?importId=${imp.id}`}
                        className="text-primary hover:underline"
                      >
                        {imp.slideCount}
                      </Link>
                    ) : (
                      0
                    )}
                    {imp.failedItems > 0 && (
                      <span className="ml-1 text-xs text-danger">({imp.failedItems} errori)</span>
                    )}
                  </TD>
                  <TD>{imp.createdBy?.name ?? '—'}</TD>
                  <TD className="whitespace-nowrap">{formatDateTime(imp.createdAt, tz)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>
      <ImportModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
