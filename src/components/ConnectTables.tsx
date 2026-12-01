import { useMemo, useState } from "react";
import "bootstrap-icons/font/bootstrap-icons.css";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  HEAD_TEXT,
  HeadCell,
  RowActions,
  SortableHeadCell,
  StatusBadge,
  TableShell,
  sortRows,
  time,
  usePage,
  useSort,
} from "./ListTable";
import type { VisibilityMap } from "./TableSettingsDrawer";
import { cn } from "@/lib/utils";
import {
  EXPORT_STATUS_LABELS,
  IMPORT_STATUS_LABELS,
  formatConnectDate,
  getDamTypeLabel,
  getExportDisplayStatus,
  getImportDisplayStatus,
  getImportRunState,
  getCredentialStatus,
  MAX_ACCOUNTS,
  type ConnectExport,
  type ConnectGalleryRef,
  type DamCredential,
  type DamImport,
  type Integration,
  type RoutingRule,
} from "@/lib/mockConnectData";

function GalleryLinks({ galleries }: { galleries: ConnectGalleryRef[] }) {
  return (
    <>
      {galleries.map((g, i) => (
        // Keep each name + its comma together; wrap only between galleries.
        <span key={g.id} className="whitespace-nowrap">
          <button className="text-primary hover:underline">{g.name}</button>
          {i < galleries.length - 1 && ", "}
        </span>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

export const IMPORT_COLUMNS = [
  { key: "service", label: "Service" },
  { key: "importedFrom", label: "Imported From" },
  { key: "destination", label: "Destination" },
  { key: "created", label: "Created" },
  { key: "status", label: "Status" },
  { key: "startDate", label: "Start Date" },
  { key: "endDate", label: "End Date" },
  { key: "captureRange", label: "Capture Range" },
  { key: "lastRun", label: "Last Run" },
];

type ImportSortField = "importedFrom" | "created" | "status" | "startDate" | "endDate" | "lastRun";

const MAX_TAGS = 5;

function ImportLastRun({ imp }: { imp: DamImport }) {
  const state = getImportRunState(imp);
  const counts = `${imp.completedFiles}/${imp.totalFiles}`;

  if (state === "preparing") return <span className="text-muted-foreground">Preparing…</span>;
  if (state === "failed") return <span className="text-destructive">Failed</span>;
  if (state === "importing") {
    return (
      <div className="flex flex-col gap-1 min-w-[120px]">
        <span>Importing {counts}</span>
        <Progress value={(imp.completedFiles / Math.max(1, imp.totalFiles)) * 100} className="h-[5px]" />
      </div>
    );
  }
  return (
    <div className="flex flex-col">
      <span className={cn("inline-flex items-center gap-1.5", state === "errors" && "text-destructive")}>
        {state === "errors" ? `Imported ${counts}` : `Completed ${counts}`}
        {imp.type === "POLLING" && (
          <Tooltip>
            <TooltipTrigger asChild>
              <i className="bi bi-arrow-repeat text-muted-foreground" aria-label="Polling" />
            </TooltipTrigger>
            <TooltipContent>Polling</TooltipContent>
          </Tooltip>
        )}
      </span>
      <span className="text-muted-foreground text-[12px]">{formatConnectDate(imp.dateCompleted)}</span>
      {state === "errors" && (
        <button className="text-primary hover:underline text-left text-[12px]">View Errors</button>
      )}
    </div>
  );
}

export function ImportsTable({
  imports,
  perPage,
  columnVisibility,
  onPauseToggle,
  onArchiveToggle,
}: {
  imports: DamImport[];
  perPage: number;
  columnVisibility: VisibilityMap;
  onPauseToggle: (imp: DamImport) => void;
  onArchiveToggle: (imp: DamImport) => void;
}) {
  const show = (key: string) => columnVisibility[key] !== false;
  const sort = useSort<ImportSortField>("created");

  const sorted = useMemo(
    () =>
      sortRows(imports, sort.field, sort.direction, (row, field) => {
        switch (field) {
          case "importedFrom": return row.folderName ?? row.tags[0] ?? null;
          case "created": return time(row.dateRequested);
          case "status": return IMPORT_STATUS_LABELS[getImportDisplayStatus(row)];
          case "startDate": return time(row.runAfter);
          case "endDate": return time(row.runUntil);
          case "lastRun": return time(row.dateCompleted);
        }
      }),
    [imports, sort.field, sort.direction],
  );
  const { page, setPage, paged } = usePage(sorted, perPage);

  return (
    <TableShell pagination={{ page: page, perPage: perPage, total: sorted.length, onPageChange: setPage }}>
      <TableHeader>
        <TableRow className="bg-[#f9fbfd]">
          {show("service") && <HeadCell label="Service" />}
          {show("importedFrom") && <SortableHeadCell label="Imported From" field="importedFrom" sort={sort} />}
          {show("destination") && <HeadCell label="Destination" />}
          {show("created") && <SortableHeadCell label="Created" field="created" sort={sort} />}
          {show("status") && <SortableHeadCell label="Status" field="status" sort={sort} />}
          {show("startDate") && <SortableHeadCell label="Start Date" field="startDate" sort={sort} />}
          {show("endDate") && <SortableHeadCell label="End Date" field="endDate" sort={sort} />}
          {show("captureRange") && <HeadCell label="Capture Range" />}
          {show("lastRun") && <SortableHeadCell label="Last Run" field="lastRun" sort={sort} />}
          <TableHead className="w-[40px]" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {paged.map((imp) => {
          const status = getImportDisplayStatus(imp);
          return (
            <TableRow key={imp.id} className="text-[13px] align-top">
              {show("service") && (
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium">{imp.credential.name}</span>
                    <span className="text-muted-foreground text-[12px]">{getDamTypeLabel(imp.credential.damType)}</span>
                    {imp.credential.status === "INVALID" && <StatusBadge tone="danger">Invalid credentials</StatusBadge>}
                  </div>
                </TableCell>
              )}
              {show("importedFrom") && (
                <TableCell className="min-w-[160px] max-w-[240px]">
                  {imp.folderName && (
                    <span className="inline-flex items-center gap-1.5">
                      <i className="bi bi-folder text-muted-foreground" />
                      {imp.folderName}
                    </span>
                  )}
                  {imp.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {imp.tags.slice(0, MAX_TAGS).map((tag) => (
                        <Badge key={tag} colorStyle="secondary" theme="subtle" shape="rounded" className="text-[12px] normal-case tracking-normal font-normal">
                          {tag}
                        </Badge>
                      ))}
                      {imp.tags.length > MAX_TAGS && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-[12px] text-primary cursor-default">+ {imp.tags.length - MAX_TAGS} more</span>
                          </TooltipTrigger>
                          <TooltipContent>{imp.tags.slice(MAX_TAGS).join(", ")}</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  )}
                </TableCell>
              )}
              {show("destination") && (
                <TableCell className="min-w-[180px] max-w-[240px]">
                  {imp.galleries.length > 0 && (
                    <div>
                      <span className="text-muted-foreground">Gallery: </span>
                      <GalleryLinks galleries={imp.galleries} />
                    </div>
                  )}
                  {imp.routingRules.length > 0 && (
                    <div>
                      <span className="text-muted-foreground">Routing Rule: </span>
                      {imp.routingRules.map((r) => (
                        <button key={r.id} className="text-primary hover:underline">{r.name}</button>
                      ))}
                    </div>
                  )}
                </TableCell>
              )}
              {show("created") && <TableCell className="whitespace-nowrap">{formatConnectDate(imp.dateRequested)}</TableCell>}
              {show("status") && (
                <TableCell>
                  <span className="inline-flex items-center gap-1.5">
                    <StatusBadge tone={status === "active" ? "success" : status === "paused" ? "warning" : "secondary"}>
                      {IMPORT_STATUS_LABELS[status]}
                    </StatusBadge>
                    {status === "paused" && imp.type === "ONE_TIME" && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <i className="bi bi-pause-circle text-muted-foreground" aria-label="One-time Import" />
                        </TooltipTrigger>
                        <TooltipContent>One-time Import</TooltipContent>
                      </Tooltip>
                    )}
                  </span>
                </TableCell>
              )}
              {show("startDate") && <TableCell className="whitespace-nowrap">{formatConnectDate(imp.runAfter)}</TableCell>}
              {show("endDate") && <TableCell className="whitespace-nowrap">{formatConnectDate(imp.runUntil)}</TableCell>}
              {show("captureRange") && (
                <TableCell className="whitespace-nowrap">
                  {imp.capturedAfter || imp.capturedBefore ? (
                    <div className="flex flex-col">
                      <span><span className="text-muted-foreground">Start: </span>{formatConnectDate(imp.capturedAfter)}</span>
                      <span><span className="text-muted-foreground">End: </span>{formatConnectDate(imp.capturedBefore)}</span>
                    </div>
                  ) : (
                    "—"
                  )}
                </TableCell>
              )}
              {show("lastRun") && (
                <TableCell>
                  <ImportLastRun imp={imp} />
                </TableCell>
              )}
              <TableCell>
                <RowActions
                  actions={
                    status === "archived"
                      ? [{ label: "Unarchive Import", icon: "bi-archive", onSelect: () => onArchiveToggle(imp) }]
                      : [
                          status === "paused"
                            ? { label: "Resume Import", icon: "bi-play-circle", onSelect: () => onPauseToggle(imp) }
                            : { label: "Pause Import", icon: "bi-pause-circle", onSelect: () => onPauseToggle(imp) },
                          { label: "Archive Import", icon: "bi-archive", onSelect: () => onArchiveToggle(imp) },
                        ]
                  }
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </TableShell>
  );
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export const EXPORT_COLUMNS = [
  { key: "integration", label: "Integration" },
  { key: "sourceGallery", label: "Source Gallery" },
  { key: "destination", label: "Destination" },
  { key: "created", label: "Created" },
  { key: "status", label: "Status" },
];

export function ExportsTable({
  exports,
  perPage,
  columnVisibility,
  onArchiveToggle,
}: {
  exports: ConnectExport[];
  perPage: number;
  columnVisibility: VisibilityMap;
  onArchiveToggle: (exp: ConnectExport) => void;
}) {
  const show = (key: string) => columnVisibility[key] !== false;
  // Prod only sorts Exports by Created.
  const sort = useSort<"created">("created");
  const sorted = useMemo(
    () => sortRows(exports, sort.field, sort.direction, (row) => row.created.getTime()),
    [exports, sort.field, sort.direction],
  );
  const { page, setPage, paged } = usePage(sorted, perPage);

  return (
    <TableShell pagination={{ page: page, perPage: perPage, total: sorted.length, onPageChange: setPage }}>
      <TableHeader>
        <TableRow className="bg-[#f9fbfd]">
          {show("integration") && <HeadCell label="Integration" />}
          {show("sourceGallery") && <HeadCell label="Source Gallery" />}
          {show("destination") && <HeadCell label="Destination" />}
          {show("created") && <SortableHeadCell label="Created" field="created" sort={sort} />}
          {show("status") && <HeadCell label="Status" />}
          <TableHead className="w-[40px]" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {paged.map((exp) => {
          const status = getExportDisplayStatus(exp);
          return (
            <TableRow key={exp.id} className="text-[13px]">
              {show("integration") && (
                <TableCell>
                  <div className="flex flex-col">
                    <span className="font-semibold">{getDamTypeLabel(exp.damType)}</span>
                    <span className="text-muted-foreground text-[12px]">{exp.credential?.name ?? "[Integration Removed]"}</span>
                  </div>
                </TableCell>
              )}
              {show("sourceGallery") && (
                <TableCell>
                  <button className="text-primary hover:underline">{exp.sourceGallery.name}</button>
                </TableCell>
              )}
              {show("destination") && (
                <TableCell>
                  <span className="inline-flex items-center gap-1.5">
                    <i className="bi bi-slack text-muted-foreground" />
                    {exp.destinationChannel}
                  </span>
                </TableCell>
              )}
              {show("created") && <TableCell className="whitespace-nowrap">{formatConnectDate(exp.created)}</TableCell>}
              {show("status") && (
                <TableCell>
                  {status === "invalid" ? (
                    <span className="inline-flex items-center gap-1.5 text-destructive whitespace-nowrap">
                      <i className="bi bi-exclamation-triangle" />
                      {EXPORT_STATUS_LABELS.invalid}
                    </span>
                  ) : (
                    <StatusBadge tone={status === "active" ? "success" : "secondary"}>{EXPORT_STATUS_LABELS[status]}</StatusBadge>
                  )}
                </TableCell>
              )}
              <TableCell>
                <RowActions
                  actions={[
                    status === "archived"
                      ? { label: "Unarchive Export", icon: "bi-archive", onSelect: () => onArchiveToggle(exp) }
                      : { label: "Archive Export", icon: "bi-archive", onSelect: () => onArchiveToggle(exp) },
                  ]}
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </TableShell>
  );
}

// ---------------------------------------------------------------------------
// Routing rules
// ---------------------------------------------------------------------------

// Tag and Selected Gallery(s) are separate columns, as in prod's routing-rule-table.
export const ROUTING_RULE_COLUMNS = [
  { key: "name", label: "Rule Name" },
  { key: "tag", label: "Tag" },
  { key: "galleries", label: "Selected Gallery(s)" },
  { key: "created", label: "Created" },
];

const MAX_MAPPINGS = 2;

export function RoutingRulesTable({
  rules,
  perPage,
  columnVisibility,
  onDelete,
}: {
  rules: RoutingRule[];
  perPage: number;
  columnVisibility: VisibilityMap;
  onDelete: (rule: RoutingRule) => void;
}) {
  const show = (key: string) => columnVisibility[key] !== false;
  const showMappings = show("tag") || show("galleries");
  const sort = useSort<"name" | "created">("created");
  const sorted = useMemo(
    () => sortRows(rules, sort.field, sort.direction, (row, field) => (field === "name" ? row.name : row.created.getTime())),
    [rules, sort.field, sort.direction],
  );
  const { page, setPage, paged } = usePage(sorted, perPage);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <TableShell pagination={{ page: page, perPage: perPage, total: sorted.length, onPageChange: setPage }}>
      <TableHeader>
        <TableRow className="bg-[#f9fbfd]">
          {show("name") && <SortableHeadCell label="Rule Name" field="name" sort={sort} />}
          {show("tag") && <TableHead><span className={HEAD_TEXT}>Tag</span></TableHead>}
          {show("galleries") && <TableHead><span className={HEAD_TEXT}>Selected Gallery(s)</span></TableHead>}
          {show("created") && <SortableHeadCell label="Created" field="created" sort={sort} />}
          <TableHead className="w-[40px]" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {paged.flatMap((rule) => {
          // One table row per tag mapping so each tag lines up with its galleries across the
          // two columns; the rule's own cells span them.
          const isExpanded = expanded.has(rule.id);
          const visible = isExpanded ? rule.tagMappings : rule.tagMappings.slice(0, MAX_MAPPINGS);
          const hidden = rule.tagMappings.length - MAX_MAPPINGS;
          const mappings = showMappings && visible.length > 0 ? visible : [null];
          const span = mappings.length;
          return mappings.map((m, i) => {
            const isFirst = i === 0;
            const isLast = i === span - 1;
            const toggle = isLast && showMappings && hidden > 0 && (
              <button className="block mt-1.5 text-primary hover:underline text-left text-[12px]" onClick={() => toggleExpanded(rule.id)}>
                {isExpanded ? "Show Less" : `${hidden} More`}
              </button>
            );
            const sub = cn(!isFirst && "pt-0", !isLast && "pb-1.5");
            return (
              <TableRow key={`${rule.id}-${i}`} className={cn("text-[13px] align-top hover:bg-transparent", !isLast && "border-b-0")}>
                {isFirst && show("name") && (
                  <TableCell rowSpan={span} className="align-top">
                    <button className="text-primary hover:underline text-left font-medium">{rule.name}</button>
                  </TableCell>
                )}
                {show("tag") && (
                  <TableCell className={sub}>
                    {m && (
                      <span className="inline-flex items-center gap-1.5">
                        <i className="bi bi-tag text-muted-foreground" />
                        {m.tag}
                      </span>
                    )}
                    {toggle}
                  </TableCell>
                )}
                {show("galleries") && (
                  <TableCell className={sub}>
                    {m && (
                      <div className="flex flex-wrap gap-1">
                        {m.galleries.map((g) => (
                          <Badge key={g.id} colorStyle="primary" theme="subtle" shape="rounded" className="text-[12px] normal-case tracking-normal font-normal">
                            {g.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {!show("tag") && toggle}
                  </TableCell>
                )}
                {isFirst && show("created") && (
                  <TableCell rowSpan={span} className="align-top whitespace-nowrap">
                    {rule.created.toLocaleString("en-US", { month: "numeric", day: "numeric", year: "2-digit", hour: "numeric", minute: "2-digit" })}
                  </TableCell>
                )}
                {isFirst && (
                  <TableCell rowSpan={span} className="align-top">
                    <RowActions
                      actions={[
                        { label: "Edit Rule", icon: "bi-pencil", onSelect: () => {} },
                        { label: "Delete Rule", icon: "bi-trash", onSelect: () => onDelete(rule), destructive: true },
                      ]}
                    />
                  </TableCell>
                )}
              </TableRow>
            );
          });
        })}
      </TableBody>
    </TableShell>
  );
}

// ---------------------------------------------------------------------------
// Integrations
// ---------------------------------------------------------------------------

/** Plain card table, API order, no pagination — same as prod. */
export function IntegrationsTable({
  integrations,
  connectionsOnly = false,
  onAuthorize,
  onDisconnect,
}: {
  integrations: Integration[];
  /** Hide the Authorize / Add rows: connecting happens elsewhere (the catalog). */
  connectionsOnly?: boolean;
  onAuthorize: (integration: Integration, credential: DamCredential | null) => void;
  onDisconnect: (integration: Integration, credential: DamCredential) => void;
}) {
  const rows = integrations.flatMap((integration) => {
    const list: { integration: Integration; credential: DamCredential | null; first: boolean; isAdd: boolean }[] =
      integration.credentials.map((credential, idx) => ({ integration, credential, first: idx === 0, isAdd: false }));
    if (!connectionsOnly && integration.credentials.length < MAX_ACCOUNTS) {
      list.push({ integration, credential: null, first: list.length === 0, isAdd: list.length > 0 });
    }
    return list;
  });

  return (
    <TableShell>
      <TableHeader>
        <TableRow className="bg-[#f9fbfd]">
          <HeadCell label="Integration" />
          <HeadCell label="Name" />
          <HeadCell label="Status" />
          <HeadCell label="Details" />
          <HeadCell label="Action" className="text-right" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ integration, credential, isAdd }) => {
          const status = getCredentialStatus(credential);
          return (
            <TableRow key={credential?.id ?? `${integration.damType}-add`} className="text-[13px]">
              <TableCell>
                <span className="inline-flex items-center gap-3">
                  <span className="w-9 h-9 rounded-md bg-muted inline-flex items-center justify-center flex-shrink-0">
                    <i className={cn("bi", integration.icon, "text-[18px] text-foreground")} />
                  </span>
                  <span className="font-medium">{integration.label}</span>
                </span>
              </TableCell>
              <TableCell>
                {credential ? (
                  <span className="font-medium">{credential.name}</span>
                ) : isAdd ? (
                  <span className="text-muted-foreground">Add another account</span>
                ) : null}
              </TableCell>
              <TableCell>
                {status === "connected" && (
                  <div className="flex flex-col gap-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <StatusBadge tone="success">Connected</StatusBadge>
                      {integration.isCcg && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span><StatusBadge tone="secondary">CCG</StatusBadge></span>
                          </TooltipTrigger>
                          <TooltipContent>Client Credentials Grant</TooltipContent>
                        </Tooltip>
                      )}
                    </span>
                    <span className="text-muted-foreground text-[12px]">Authorized by: {credential!.authorizedBy}</span>
                  </div>
                )}
                {status === "reauthorize" && (
                  <span className="inline-flex items-start gap-1.5 text-destructive max-w-[320px]">
                    <i className="bi bi-exclamation-triangle mt-0.5" />
                    {credential!.name} has been disconnected. Please select reauthorize to reconnect.
                  </span>
                )}
              </TableCell>
              <TableCell>
                {integration.damType === "BOX" && credential && (
                  <button className="text-primary hover:underline">
                    {integration.isCcg ? "Edit CCG settings…" : "Switch to CCG…"}
                  </button>
                )}
              </TableCell>
              <TableCell className="text-right">
                {status === "not-connected" && (
                  <Button size="sm" className="h-8" onClick={() => onAuthorize(integration, null)}>
                    {isAdd ? "Add account" : "Authorize"}
                  </Button>
                )}
                {status === "connected" && (
                  <Button size="sm" variant="outline" className="h-8" onClick={() => onDisconnect(integration, credential!)}>Disconnect</Button>
                )}
                {status === "reauthorize" && (
                  <Button size="sm" variant="destructive" className="h-8" onClick={() => onAuthorize(integration, credential)}>Reauthorize</Button>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </TableShell>
  );
}
