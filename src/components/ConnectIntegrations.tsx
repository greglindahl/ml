import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import "bootstrap-icons/font/bootstrap-icons.css";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/EmptyState";
import { ListToolbar, useListControls } from "./ListToolbar";
import { matchesFilter, type ListFilterDef } from "./ListFilters";
import { IntegrationsTable } from "./ConnectTables";
import { StatusBadge } from "./ListTable";
import {
  INTEGRATION_STATUS_LABELS,
  MAX_ACCOUNTS,
  getCredentialStatus,
  type DamCredential,
  type Integration,
} from "@/lib/mockConnectData";

export type IntegrationsVariant = "table" | "modal" | "page";

export const INTEGRATION_VARIANTS: { value: IntegrationsVariant; label: string }[] = [
  { value: "table", label: "Table" },
  { value: "modal", label: "Add-connection catalog" },
  { value: "page", label: "Catalog page" },
];

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const includesText = (query: string, ...fields: (string | null | undefined)[]) => {
  const q = query.trim().toLowerCase();
  return !q || fields.some((f) => f?.toLowerCase().includes(q));
};

const INTEGRATION_FILTERS: ListFilterDef[] = [
  { id: "status", proposed: true, label: "Status", icon: "bi-activity", options: options(INTEGRATION_STATUS_LABELS) },
];
const INTEGRATION_FILTER_SETTINGS = INTEGRATION_FILTERS.map((d) => ({ key: d.id, label: d.label }));

// Placeholder copy for the prototype. Real descriptions and capabilities come from product.
const INFO: Record<string, { description: string; can: { kind: "read" | "write"; label: string }[] }> = {
  BOX: { description: "Import from Box folders and publish content back to Box.", can: [{ kind: "read", label: "Browse folders and download files to import" }, { kind: "write", label: "Upload published content" }] },
  DROPBOX: { description: "Import files from Dropbox folders and keep them in sync.", can: [{ kind: "read", label: "Browse folders and download files to import" }, { kind: "write", label: "Upload published content" }] },
  SLACK: { description: "Publish galleries and assets to approved Slack channels.", can: [{ kind: "read", label: "See channels you approve" }, { kind: "write", label: "Post to approved channels" }] },
  GOOGLE_DRIVE: { description: "Import files from Google Drive folders.", can: [{ kind: "read", label: "Browse folders and download files to import" }] },
  GOOGLE_PHOTOS: { description: "Import photos from Google Photos albums.", can: [{ kind: "read", label: "Browse albums and download photos" }] },
  MICROSOFT_TEAMS: { description: "Publish to Microsoft Teams channels.", can: [{ kind: "write", label: "Post to approved channels" }] },
  ONEDRIVE: { description: "Import files from OneDrive folders.", can: [{ kind: "read", label: "Browse folders and download files to import" }] },
  FRAME_IO: { description: "Import video from Frame.io projects.", can: [{ kind: "read", label: "Browse projects and download assets" }] },
  BYNDER: { description: "Import from your Bynder media library.", can: [{ kind: "read", label: "Search the library and download assets" }] },
  CANTO: { description: "Import from your Canto media library.", can: [{ kind: "read", label: "Search the library and download assets" }] },
  PHOTOSHELTER: { description: "Import from PhotoShelter collections and galleries.", can: [{ kind: "read", label: "Browse collections and download images" }] },
  SMUGMUG: { description: "Import from SmugMug galleries.", can: [{ kind: "read", label: "Browse galleries and download photos" }] },
};
const infoFor = (i: Integration) => INFO[i.damType] ?? { description: "", can: [] };

// ---------------------------------------------------------------------------
// Connect / reauthorize / disconnect flow, shared by every layout
// ---------------------------------------------------------------------------

/** inline: the caller shows its own progress (the catalog drawer), so no modal dialog. */
type Flow = { integration: Integration; phase: "name" | "redirect"; name: string; replace?: DamCredential; inline?: boolean };

function useConnectFlow(integrations: Integration[], setIntegrations: Dispatch<SetStateAction<Integration[]>>) {
  const latest = useRef(integrations);
  latest.current = integrations;

  const [flow, setFlow] = useState<Flow | null>(null);
  const [disconnecting, setDisconnecting] = useState<{ integration: Integration; credential: DamCredential } | null>(null);

  const finish = (f: Flow) => {
    const current = latest.current.find((i) => i.damType === f.integration.damType)!;
    // Prototype stand-in: reusing an existing name simulates signing in as an already-connected account.
    const duplicate = !f.replace && current.credentials.find((c) => c.name.toLowerCase() === f.name.toLowerCase());
    if (duplicate) {
      toast({
        variant: "destructive",
        title: `${current.label} failed to authenticate.`,
        description: `That ${current.label} account is already connected as ${duplicate.name}. Sign in with a different account.`,
      });
    } else {
      setIntegrations((prev) =>
        prev.map((i) => {
          if (i.damType !== current.damType) return i;
          if (f.replace) return { ...i, credentials: i.credentials.map((c) => (c.id === f.replace!.id ? { ...c, status: "ACTIVE" } : c)) };
          const credential: DamCredential = {
            id: `cred-${i.damType.toLowerCase()}-${Date.now()}`,
            name: f.name,
            damType: i.damType,
            status: "ACTIVE",
            authorizedBy: "You",
          };
          return { ...i, credentials: [...i.credentials, credential] };
        }),
      );
      toast({ title: `${f.name} is now connected.` });
    }
    setFlow(null);
  };

  const redirect = (f: Flow) => {
    setFlow({ ...f, phase: "redirect" });
    // Stands in for the full-page OAuth round trip to the provider and back.
    setTimeout(() => finish(f), 1500);
  };

  const start = (i: Integration) =>
    i.credentials.length === 0
      ? redirect({ integration: i, phase: "redirect", name: i.label })
      : setFlow({ integration: i, phase: "name", name: "" });

  const connectInline = (i: Integration, name: string) => redirect({ integration: i, phase: "redirect", name, inline: true });

  const reauthorize = (i: Integration, c: DamCredential, inline = false) =>
    redirect({ integration: i, phase: "redirect", name: c.name, replace: c, inline });

  const dialogs = (
    <>
      <Dialog open={!!flow && !flow.inline} onOpenChange={(open) => !open && flow?.phase === "name" && setFlow(null)}>
        <DialogContent className="sm:max-w-[420px]">
          {flow?.phase === "name" ? (
            <>
              <DialogHeader>
                <DialogTitle>Name this {flow.integration.label} account</DialogTitle>
                <DialogDescription>
                  This is how you'll tell your {flow.integration.label} accounts apart when creating imports. You'll then be taken to {flow.integration.label} to sign in.
                </DialogDescription>
              </DialogHeader>
              <Input
                autoFocus
                placeholder={`e.g. Agency ${flow.integration.label}`}
                value={flow.name}
                onChange={(e) => setFlow({ ...flow, name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && flow.name.trim() && redirect({ ...flow, name: flow.name.trim() })}
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setFlow(null)}>Cancel</Button>
                <Button disabled={!flow.name.trim()} onClick={() => redirect({ ...flow, name: flow.name.trim() })}>
                  Continue to sign in
                </Button>
              </DialogFooter>
            </>
          ) : (
            <DialogHeader>
              <DialogTitle>Connecting to {flow?.integration.label}</DialogTitle>
              <DialogDescription>Redirecting to {flow?.integration.label} to sign in…</DialogDescription>
            </DialogHeader>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!disconnecting} onOpenChange={(open) => !open && setDisconnecting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Integration</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to disconnect {disconnecting?.integration.label} · {disconnecting?.credential.name}? Once disconnected, all active imports using {disconnecting?.credential.name} will stop running.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const { integration: i, credential } = disconnecting!;
                setIntegrations((prev) =>
                  prev.map((x) => (x.damType === i.damType ? { ...x, credentials: x.credentials.filter((c) => c.id !== credential.id) } : x)),
                );
                toast({ title: `${i.label} · ${credential.name} disconnected` });
              }}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return {
    start,
    connectInline,
    redirecting: flow?.phase === "redirect" ? flow.integration.damType : null,
    reauthorize, disconnect: (integration: Integration, credential: DamCredential) => setDisconnecting({ integration, credential }),
    dialogs,
  };
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function Logo({ integration, size = 36 }: { integration: Integration; size?: number }) {
  return (
    <span className="rounded-md bg-muted inline-flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }}>
      <i className={cn("bi", integration.icon, "text-foreground")} style={{ fontSize: size / 2 }} />
    </span>
  );
}

function IntegrationChips({ integration }: { integration: Integration }) {
  const n = integration.credentials.length;
  if (!n) return null;
  const needsReauth = integration.credentials.some((c) => getCredentialStatus(c) === "reauthorize");
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge tone="success">Connected</StatusBadge>
      <StatusBadge tone="secondary">{n > MAX_ACCOUNTS ? `${n} accounts` : `${n} of ${MAX_ACCOUNTS}`}</StatusBadge>
      {needsReauth && <StatusBadge tone="danger">Needs reauthorization</StatusBadge>}
    </span>
  );
}

function CatalogCard({ integration, onClick }: { integration: Integration; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left border rounded-lg bg-white p-4 flex flex-col gap-3 hover:border-primary/50 hover:shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center gap-3">
        <Logo integration={integration} />
        <span className="font-medium text-[14px]">{integration.label}</span>
      </span>
      <span className="text-[13px] text-muted-foreground line-clamp-2">{infoFor(integration).description}</span>
      <IntegrationChips integration={integration} />
    </button>
  );
}

function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{children}</div>;
}

function Capabilities({ integration }: { integration: Integration }) {
  const { can } = infoFor(integration);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">What Greenfly can do</span>
      <ul className="flex flex-col gap-1.5">
        {can.map((c) => (
          <li key={c.label} className="flex items-center gap-2 text-[13px]">
            <StatusBadge tone="secondary">{c.kind === "read" ? "Read" : "Write"}</StatusBadge>
            {c.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccountList({
  integration,
  onReauthorize,
  onDisconnect,
}: {
  integration: Integration;
  onReauthorize?: (c: DamCredential) => void;
  onDisconnect?: (c: DamCredential) => void;
}) {
  if (!integration.credentials.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">
        Connected accounts ({integration.credentials.length > MAX_ACCOUNTS ? integration.credentials.length : `${integration.credentials.length} of ${MAX_ACCOUNTS}`})
      </span>
      <ul className="flex flex-col border rounded-lg divide-y bg-white">
        {integration.credentials.map((c) => {
          const status = getCredentialStatus(c);
          return (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px]">
              <span className="flex flex-col min-w-0">
                <span className="font-medium truncate">{c.name}</span>
                <span className="text-muted-foreground text-[12px]">
                  {status === "reauthorize" ? "Needs reauthorization" : `Authorized by ${c.authorizedBy}`}
                </span>
              </span>
              {onDisconnect && (
                <span className="flex items-center gap-2 flex-shrink-0">
                  {status === "reauthorize" && onReauthorize && (
                    <Button size="sm" variant="destructive" className="h-8" onClick={() => onReauthorize(c)}>Reauthorize</Button>
                  )}
                  <Button size="sm" variant="outline" className="h-8" onClick={() => onDisconnect(c)}>Disconnect</Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ConnectButton({ integration, onClick }: { integration: Integration; onClick: () => void }) {
  const n = integration.credentials.length;
  if (n >= MAX_ACCOUNTS) return <Button disabled>{n > MAX_ACCOUNTS ? "Account limit reached" : `${n} of ${MAX_ACCOUNTS} connected`}</Button>;
  return <Button onClick={onClick}>{n === 0 ? "Connect" : "Add another account"}</Button>;
}

// ---------------------------------------------------------------------------
// Option 1: "Add connection" catalog modal over the connections table
// ---------------------------------------------------------------------------

function CatalogModal({
  open,
  onOpenChange,
  integrations,
  onConnect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  integrations: Integration[];
  onConnect: (i: Integration) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const integration = integrations.find((i) => i.damType === selected);
  const list = integrations.filter((i) => includesText(query, i.label, infoFor(i).description));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setSelected(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-[720px] max-h-[85vh] overflow-y-auto">
        {integration ? (
          <>
            <button type="button" className="self-start text-[13px] text-primary hover:underline inline-flex items-center gap-1" onClick={() => setSelected(null)}>
              <i className="bi bi-chevron-left" /> All integrations
            </button>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3">
                <Logo integration={integration} size={40} />
                {integration.label}
              </DialogTitle>
              <DialogDescription>{infoFor(integration).description} You can add more accounts later, up to {MAX_ACCOUNTS}.</DialogDescription>
            </DialogHeader>
            <Capabilities integration={integration} />
            <AccountList integration={integration} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setSelected(null)}>Back</Button>
              <ConnectButton
                integration={integration}
                onClick={() => {
                  onOpenChange(false);
                  setSelected(null);
                  onConnect(integration);
                }}
              />
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Add connection</DialogTitle>
              <DialogDescription>Choose an integration to connect an account.</DialogDescription>
            </DialogHeader>
            <div className="relative">
              <i className="bi bi-search absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus className="pl-9" placeholder="Search integrations" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {list.length === 0 ? (
              <p className="text-[13px] text-muted-foreground py-8 text-center">No integrations match "{query}".</p>
            ) : (
              <CardGrid>
                {list.map((i) => (
                  <CatalogCard key={i.damType} integration={i} onClick={() => setSelected(i.damType)} />
                ))}
              </CardGrid>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Option 2: the catalog is the page; accounts live in a drawer
// ---------------------------------------------------------------------------

function CatalogPage({
  integrations,
  flow,
  onClearAll,
}: {
  integrations: Integration[];
  flow: ReturnType<typeof useConnectFlow>;
  onClearAll: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const select = (damType: string | null) => {
    setSelected(damType);
    setNaming(false);
    setName("");
  };
  const integration = integrations.find((i) => i.damType === selected);
  const redirecting = !!integration && flow.redirecting === integration.damType;
  const connected = integrations.filter((i) => i.credentials.length);
  const available = integrations.filter((i) => !i.credentials.length);

  if (!integrations.length) return <EmptyState icon="bi-plug" title="No integrations found." onClearAll={onClearAll} />;

  return (
    <>
      {connected.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[14px] font-semibold">Connected</h2>
          <CardGrid>
            {connected.map((i) => (
              <CatalogCard key={i.damType} integration={i} onClick={() => select(i.damType)} />
            ))}
          </CardGrid>
        </section>
      )}
      {available.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[14px] font-semibold">Available</h2>
          <CardGrid>
            {available.map((i) => (
              <CatalogCard key={i.damType} integration={i} onClick={() => select(i.damType)} />
            ))}
          </CardGrid>
        </section>
      )}
      <Sheet open={!!integration} onOpenChange={(open) => !open && select(null)}>
        <SheetContent className="sm:max-w-[460px] overflow-y-auto flex flex-col gap-5">
          {integration && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-3">
                  <Logo integration={integration} size={40} />
                  {integration.label}
                </SheetTitle>
                <SheetDescription>{infoFor(integration).description}</SheetDescription>
              </SheetHeader>
              <AccountList
                integration={integration}
                onReauthorize={(c) => flow.reauthorize(integration, c, true)}
                onDisconnect={(c) => flow.disconnect(integration, c)}
              />
              {naming && !redirecting ? (
                <div className="flex flex-col gap-2 border rounded-lg bg-white p-3">
                  <label htmlFor="new-account-name" className="text-[13px] font-medium">Name this {integration.label} account</label>
                  <Input
                    id="new-account-name"
                    autoFocus
                    placeholder={`e.g. Agency ${integration.label}`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && name.trim()) {
                        flow.connectInline(integration, name.trim());
                        select(integration.damType);
                      }
                    }}
                  />
                  <span className="text-[12px] text-muted-foreground">
                    This is how you'll tell your {integration.label} accounts apart when creating imports. You'll then be taken to {integration.label} to sign in.
                  </span>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" onClick={() => setNaming(false)}>Cancel</Button>
                    <Button
                      disabled={!name.trim()}
                      onClick={() => {
                        flow.connectInline(integration, name.trim());
                        select(integration.damType);
                      }}
                    >
                      Continue to sign in
                    </Button>
                  </div>
                </div>
              ) : redirecting ? (
                <Button disabled className="self-start">Redirecting to {integration.label}…</Button>
              ) : (
                <ConnectButton
                  integration={integration}
                  onClick={() => (integration.credentials.length === 0 ? flow.connectInline(integration, integration.label) : setNaming(true))}
                />
              )}
              <Capabilities integration={integration} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

function VariantToggle({ value, onChange }: { value: IntegrationsVariant; onChange: (v: IntegrationsVariant) => void }) {
  return (
    <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
      <span>Prototype layout</span>
      <div className="inline-flex rounded-md border border-dashed border-amber-500 bg-amber-50 p-0.5">
        {INTEGRATION_VARIANTS.map((v) => (
          <button
            key={v.value}
            type="button"
            aria-pressed={value === v.value}
            onClick={() => onChange(v.value)}
            className={cn("px-2.5 py-1 rounded text-[12px]", value === v.value ? "bg-white text-foreground shadow-sm font-medium" : "hover:text-foreground")}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function IntegrationsTab({
  integrations,
  onChange,
  variant,
  onVariantChange,
  catalogOpen,
  onCatalogOpenChange,
}: {
  integrations: Integration[];
  onChange: Dispatch<SetStateAction<Integration[]>>;
  variant: IntegrationsVariant;
  onVariantChange: (v: IntegrationsVariant) => void;
  catalogOpen: boolean;
  onCatalogOpenChange: (open: boolean) => void;
}) {
  const controls = useListControls("connect.integrations", { filters: INTEGRATION_FILTER_SETTINGS });
  const { search, filters } = controls;
  const flow = useConnectFlow(integrations, onChange);

  const rows = useMemo(
    () =>
      integrations.filter(
        (i) =>
          (includesText(search, i.label) || i.credentials.some((c) => includesText(search, c.name))) &&
          matchesFilter(filters, "status", i.credentials.length ? i.credentials.map(getCredentialStatus) : "not-connected"),
      ),
    [integrations, search, filters],
  );
  const hasConnections = integrations.some((i) => i.credentials.length);
  const tableRows = variant === "modal" ? rows.filter((i) => i.credentials.length) : rows;

  return (
    <>
      <VariantToggle value={variant} onChange={onVariantChange} />
      {/* No gear: prod's integrations list has no pagination or column manager. */}
      <ListToolbar controls={controls} filterDefs={INTEGRATION_FILTERS} searchPlaceholder="Search integrations" sheetTitle="Integration Filters" searchProposed />
      <div className="min-h-[400px] flex flex-col gap-6">
        {variant === "page" ? (
          <CatalogPage integrations={rows} flow={flow} onClearAll={controls.clearAll} />
        ) : variant === "modal" && !hasConnections ? (
          <EmptyState
            icon="bi-plug"
            title="No connections yet."
            description={
              <Button className="mt-2" onClick={() => onCatalogOpenChange(true)}>
                <i className="bi bi-plus-circle text-base" /> Add Connection
              </Button>
            }
          />
        ) : tableRows.length === 0 ? (
          <EmptyState icon="bi-plug" title="No integrations found." onClearAll={controls.clearAll} />
        ) : (
          <IntegrationsTable
            integrations={tableRows}
            connectionsOnly={variant === "modal"}
            onAuthorize={(i, credential) => (credential ? flow.reauthorize(i, credential) : flow.start(i))}
            onDisconnect={flow.disconnect}
          />
        )}
      </div>
      {variant === "modal" && (
        <CatalogModal open={catalogOpen} onOpenChange={onCatalogOpenChange} integrations={integrations} onConnect={flow.start} />
      )}
      {flow.dialogs}
    </>
  );
}
