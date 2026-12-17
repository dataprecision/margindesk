"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { BUCKET_LABEL, BUCKET_STYLE, POINTER_LABEL, BILLING_TYPES, STAGES, STATUS_STYLE, formatDate, toDateInput, type ContractStatus, type ReviewBucket } from "@/lib/contracts/status";
import type { BillingRule } from "./billing-rules";
import { ShapeSummary, RULE_STATUS_LABEL, RULE_STATUS_STYLE, type TermShape } from "@/components/contracts/term-shape";
import LinePanel, { type PanelMode } from "@/components/contracts/line-panel";
import ContractForm, { type ContractDocument, type ContractFormValues } from "@/components/contracts/contract-form";
import PurchaseOrders, { type PurchaseOrder } from "./purchase-orders";
import ValidationChecklist from "./validation-checklist";
import type { TeamCheck } from "@/lib/contracts/validation";
import ApprovalControls, { ApprovalBadge } from "@/components/contracts/approval-controls";
import { approvalBlockers, type ApprovalView } from "@/lib/contracts/approval";
import { missingParams } from "@/lib/billing/shapes";
import AuditTrail from "./audit-trail";
import DateInput from "@/components/contracts/date-input";

interface Line {
  id: string;
  service: string;
  billing_type: string;
  amount_text: string;
  unit: string | null;
  currency: string;
  start_date: string | null;
  end_date: string | null;
  date_note: string | null;
  read_from: string;
  source_document: string | null;
  quote: string | null;
  extra_rule: string | null;
  verified: boolean;
  status: ContractStatus;
  days_left: number | null;
  shape: string | null;
  params: Record<string, any>;
  period: string | null;
  fx_rate: string | null;
  input_needed: string | null;
  advance_or_arrears: string | null;
  rule_status: "proposed" | "confirmed" | "retired";
  confirmed_by: string | null;
  confirmed_at: string | null;
  rule_evidence: TermShape["rule_evidence"];
  replaces_line_id: string | null;
  approval: ApprovalView;
  approval_note: string | null;
}

interface Task {
  id: string;
  kind: string;
  title: string;
  detail: string | null;
  due_date: string;
  owner: string | null;
  status: "open" | "done" | "dismissed";
}

interface Question {
  text: string;
  resolved?: boolean;
}

interface Pointer { kind: string; text: string; big?: boolean; resolved?: boolean }

interface Contract {
  id: string;
  counterparty: string;
  direction: string;
  basis: string;
  bill_to: string | null;
  start_date: string | null;
  end_date: string | null;
  spoc: string | null;
  stage: string;
  po_status: string | null;
  notes: string | null;
  open_questions: Question[];
  client: { id: string; name: string } | null;
  client_id: string | null;
  spoc_person: { id: string; name: string; email: string } | null;
  spoc_person_id: string | null;
  agreement: { id: string; title: string; kind: string; start_date: string | null; end_date: string | null; notice_days: number | null; auto_renewal: boolean | null; signed: boolean | null; documents: { name: string; uri?: string | null }[]; approval: ApprovalView } | null;
  approval: ApprovalView;
  agreement_id: string | null;
  documents: ContractDocument[] | null;
  validation: TeamCheck[];
  review_bucket: ReviewBucket | null;
  review_pointers: Pointer[];
  read_file: string | null;
  read_at: string | null;
  verified: boolean;
  verified_by: string | null;
  verified_at: string | null;
  loaded_at: string | null;
  status: ContractStatus;
  days_left: number | null;
  lines: Line[];
  purchase_orders: PurchaseOrder[];
  tasks: Task[];
  billing_rules: BillingRule[];
}

const inputClass = "w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500";

export default function ContractDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const { data: session } = useSession();
  const isLegal = session?.user?.role === "legal";
  const [contract, setContract] = useState<Contract | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [header, setHeader] = useState<ContractFormValues | null>(null);
  const [docEdit, setDocEdit] = useState<{ original: string; name: string; type: string; date: string; signed: string; uri: string } | null>(null);
  const [panel, setPanel] = useState<{ mode: PanelMode; line?: Line; doc?: string } | null>(null);
  const [newTask, setNewTask] = useState<{ title: string; due_date: string; owner: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/contracts/${id}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Failed to load contract");
      setContract(data);
    } catch (e: any) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  const call = async (url: string, method: string, body?: unknown) => {
    setSaving(true);
    setError("");
    try {
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Save failed");
      await load();
      return data ?? true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (!contract) {
    return <div className="container mx-auto px-4 py-8 text-gray-600">{error || "Loading contract…"}</div>;
  }

  const startHeaderEdit = () => {
    setHeader({
      counterparty: contract.counterparty,
      client_id: contract.client_id ?? "",
      agreement_id: contract.agreement_id ?? "",
      basis: contract.basis,
      direction: contract.direction,
      bill_to: contract.bill_to ?? "",
      start_date: toDateInput(contract.start_date),
      end_date: toDateInput(contract.end_date),
      spoc: contract.spoc ?? "",
      spoc_person_id: contract.spoc_person_id ?? "",
      stage: contract.stage,
      po_status: contract.po_status ?? "",
      notes: contract.notes ?? "",
      documents: Array.isArray(contract.documents) ? contract.documents : [],
    });
    setEditingHeader(true);
  };
  const documents = Array.isArray(contract.documents) ? contract.documents : [];

  // Terms grouped by the document they were read from. A term names its source
  // document in free text; the match is on the document's file name.
  const docFor = (l: Line) => {
    const src = (l.source_document ?? "").toLowerCase();
    if (!src) return null;
    return documents.find((d) => d.name && src.includes(d.name.toLowerCase())) ?? documents.find((d) => d.name && d.name.toLowerCase().includes(src.split(" (")[0].slice(0, 40))) ?? null;
  };
  const groups: { key: string; doc: ContractDocument | null; title: string; lines: Line[] }[] = [];
  for (const d of documents) if (d?.name && !groups.some((g) => g.key === `doc:${d.name}`)) groups.push({ key: `doc:${d.name}`, doc: d, title: d.name, lines: [] });
  const supersededIds = new Set(contract.lines.map((l) => l.replaces_line_id).filter(Boolean) as string[]);
  const historyOf = (l: Line): Line[] => { const out: Line[] = []; let cur = l; while (cur.replaces_line_id) { const prev = contract.lines.find((x) => x.id === cur.replaces_line_id); if (!prev) break; out.push(prev); cur = prev; } return out; };
  for (const l of contract.lines.filter((x) => !supersededIds.has(x.id))) {
    const d = docFor(l);
    const key = d ? `doc:${d.name}` : l.source_document ? `src:${l.source_document.split(" (")[0]}` : "none";
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, doc: d, title: l.source_document ? l.source_document.split(" (")[0] : "Source document not recorded", lines: [] }; groups.push(g); }
    g.lines.push(l);
  }
  const docsWithTerms = groups.filter((g) => g.key !== "none" && g.lines.length > 0).length;
  const saveDoc = async () => {
    if (!docEdit) return;
    const next = documents.map((d) => (d.name === docEdit.original ? { ...d, name: docEdit.name.trim() || d.name, type: docEdit.type || null, date: docEdit.date || null, signed: docEdit.signed === "" ? null : docEdit.signed === "true", uri: docEdit.uri.trim() || d.uri } : d));
    const renamed = docEdit.name.trim() && docEdit.name.trim() !== docEdit.original;
    if (renamed) {
      // Terms name their document in free text: keep them pointing at the renamed file.
      for (const l of contract.lines.filter((x) => docFor(x)?.name === docEdit.original)) {
        await fetch(`/api/contracts/lines/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source_document: (l.source_document ?? "").replace(docEdit.original, docEdit.name.trim()) }) });
      }
    }
    if (await call(`/api/contracts/${id}`, "PATCH", { documents: next })) setDocEdit(null);
  };
  const removeDoc = async (name: string, termCount: number) => {
    if (!window.confirm(termCount ? `Remove "${name}" from this contract? Its ${termCount} billing line${termCount > 1 ? "s" : ""} are kept and will show under "source not attached".` : `Remove "${name}" from this contract?`)) return;
    await call(`/api/contracts/${id}`, "PATCH", { documents: documents.filter((d) => d.name !== name) });
  };
  const questions = contract.open_questions || [];
  const pointers = contract.review_pointers || [];
  const openPointers = pointers.filter((p) => !p.resolved && p.kind !== "uninvoiced");
  const togglePointer = (index: number) =>
    call(`/api/contracts/${id}`, "PATCH", { review_pointers: pointers.map((p, i) => (i === index ? { ...p, resolved: !p.resolved } : p)) });
  const toggleQuestion = (index: number) =>
    call(`/api/contracts/${id}`, "PATCH", { open_questions: questions.map((q, i) => (i === index ? { ...q, resolved: !q.resolved } : q)) });

  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900">{value}</dd>
    </div>
  );

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/contracts" className="text-sm text-gray-600 hover:text-gray-900">← Contracts</Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-1">{contract.counterparty}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_STYLE[contract.status]}`}>{contract.status}</span>
            {contract.review_bucket && (
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${BUCKET_STYLE[contract.review_bucket]}`}>
                {BUCKET_LABEL[contract.review_bucket]}{contract.review_bucket === "open" ? ` (${openPointers.length})` : ""}
              </span>
            )}
            {contract.agreement && (() => {
              const agEnd = contract.agreement.end_date ? new Date(contract.agreement.end_date) : null;
              const beyond = !!(agEnd && contract.end_date && new Date(contract.end_date) > agEnd);
              const expired = !!(agEnd && agEnd < new Date());
              return (
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${beyond || expired ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-700"}`}>
                  Governed by {contract.agreement.kind} {contract.agreement.title.length > 40 ? contract.agreement.title.slice(0, 40) + "…" : contract.agreement.title}{agEnd ? ` (ends ${formatDate(agEnd)})` : ""}{beyond ? " · this contract runs beyond it" : expired ? " · expired" : ""}
                </span>
              );
            })()}
            <ApprovalBadge approval={contract.approval} size="sm" />
            {contract.agreement && <span className="text-xs text-gray-600">{contract.agreement.kind}: <ApprovalBadge approval={contract.agreement.approval} /></span>}
            {!contract.verified && <span className="text-sm text-amber-700">Read from documents on {formatDate(contract.loaded_at)}. Not yet checked by all three teams.</span>}
          </div>
        </div>
        <div className="flex gap-2">
          {!editingHeader && (
            <button onClick={startHeaderEdit} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700">Edit details</button>
          )}
        </div>
      </div>

      {/* Fixed above everything (including the line panel's overlay) so a refused save or submit is always seen, wherever the page is scrolled. */}
      {error && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-start gap-3 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 shadow-lg">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={() => setError("")} className="shrink-0 text-xs font-medium text-red-700 hover:underline">Dismiss</button>
        </div>
      )}

      {contract.direction !== "vendor" && contract.validation && (
        <ValidationChecklist contractId={id} clientId={contract.client?.id ?? contract.client_id} checks={contract.validation} documents={documents} saving={saving} call={call} role={session?.user?.role} />
      )}

      {contract.direction !== "vendor" && (
        <section className={`rounded-lg border shadow-sm p-6 ${contract.approval.status === "approved" ? "border-green-200 bg-green-50" : contract.approval.status === "lapsed" || contract.approval.stored === "sent_back" ? "border-amber-200 bg-amber-50" : "border-gray-200 bg-white"}`}>
          {contract.agreement && (
            <div className="mb-5 pb-5 border-b border-gray-200 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-gray-900">{contract.agreement.kind} approval</h2>
                <p className="text-xs text-gray-500 mt-1">
                  <Link href={`/companies/${contract.client?.id ?? contract.client_id}`} className="text-blue-700 hover:underline">{contract.agreement.title}</Link>
                  {" · "}{formatDate(contract.agreement.start_date)} → {formatDate(contract.agreement.end_date)}. Contracting submits it once its dates and the signed document are on the company page; a different contracting person or the owner approves.
                </p>
              </div>
              <div className="min-w-[16rem]">
                <ApprovalControls kind="agreement" endpoint={`/api/agreements/${contract.agreement.id}/approval`} approval={contract.agreement.approval} role={session?.user?.role} me={session?.user?.email} saving={saving} call={call} compact blockers={approvalBlockers("agreement", contract.agreement)} />
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-gray-900">Contract approval</h2>
              <p className="text-xs text-gray-500 mt-1">The final sign-off, by someone other than the person who last changed the contract (maker-checker). It needs the three team checks, an approved {contract.agreement ? contract.agreement.kind : "agreement"} and every live billing line approved. Any later change to the paper, the agreement or a line drops it back to draft.</p>
              {isLegal && <p className="text-xs text-gray-700 mt-2">Your part: mark the paper checked above, submit the {contract.agreement ? contract.agreement.kind : "agreement"}, and submit each billing line below once its wording and clause are right. Invoicing approves the lines; the contract itself is then submitted and approved by finance or the owner.</p>}
            </div>
            <div className="min-w-[16rem]">
              <ApprovalControls kind="contract" endpoint={`/api/contracts/${id}/approval`} approval={contract.approval} role={session?.user?.role} me={session?.user?.email} saving={saving} call={call}
                blockers={[
                  ...(contract.validation ?? []).filter((t) => !t.done).map((t) => `${t.team === "paper" ? "contracting" : t.team === "commercial" ? "billing lines" : "Zoho and tax"} not checked`),
                  ...(contract.agreement && contract.agreement.approval.status !== "approved" ? [`${contract.agreement.kind} is ${contract.agreement.approval.status === "lapsed" ? "lapsed" : contract.agreement.approval.status.replace("_", " ")}`] : []),
                  ...((n) => (n ? [`${n} billing line${n > 1 ? "s" : ""} not approved`] : []))(contract.lines.filter((l) => l.rule_status !== "retired" && !contract.lines.some((x) => x.replaces_line_id === l.id) && l.approval.status !== "approved").length),
                ]} />
            </div>
          </div>
        </section>
      )}

      <section className="bg-white rounded-lg shadow p-6">
        {editingHeader && header ? (
          <ContractForm
            initial={header}
            mode="edit"
            saving={saving}
            onSave={async (values) => { const ok = await call(`/api/contracts/${id}`, "PATCH", values); if (ok) setEditingHeader(false); return ok; }}
            onCancel={() => setEditingHeader(false)}
          />
        ) : (
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
            {field("Contract start", formatDate(contract.start_date))}
            {field("Contract end", <>{formatDate(contract.end_date)}{contract.days_left !== null && <span className="text-gray-500"> · {contract.days_left < 0 ? `${-contract.days_left} days ago` : `${contract.days_left} days left`}</span>}</>)}
            {field("Based on", contract.basis)}
            {field("Stage", STAGES.find((s) => s.value === contract.stage)?.label ?? contract.stage)}
            {field("Type", { customer: "Customer (we bill)", vendor: "Vendor (we pay)", both: "Customer and vendor", nda: "NDA only" }[contract.direction] ?? contract.direction)}
            {field("SPOC", contract.spoc_person ? contract.spoc_person.name : contract.spoc ? <>{contract.spoc} <span className="text-xs text-amber-700">(not linked to People)</span></> : "—")}
            {field("Purchase orders", contract.po_status || "—")}
            {field("Invoiced to", contract.bill_to || "—")}
            {field("Client in MarginDesk", contract.client ? contract.client.name : <span className="text-gray-400">Not linked</span>)}
            {documents.length > 0 && (
              <div className="col-span-2 md:col-span-4">
                {field("Documents", (
                  <ul className="space-y-0.5">
                    {documents.map((d, i) => (
                      <li key={i}>
                        {d.uri && /^https?:/.test(d.uri) ? <a href={d.uri} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{d.name}</a> : d.name}
                        {(d.type || d.date || d.signed != null) && <span className="text-xs text-gray-500"> · {[d.type, d.date, d.signed === true ? "signed" : d.signed === false ? "unsigned" : null].filter(Boolean).join(", ")}</span>}
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            )}
            {contract.notes && <div className="col-span-2 md:col-span-4">{field("Notes", contract.notes)}</div>}
          </dl>
        )}
      </section>


      <section className="bg-white rounded-lg shadow">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-200">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900">Billing lines</h2>
            <p className="text-xs text-gray-500 mt-1">{contract.lines.length - supersededIds.size} billing line{contract.lines.length - supersededIds.size === 1 ? "" : "s"} from {docsWithTerms || "no"} document{docsWithTerms === 1 ? "" : "s"}. A billing line is one chargeable thing in the contract. Each shows what the document says (contracting checks this) and how the amount is worked out each period (invoicing sets this). Each line is submitted by one person and approved by another; a change of price from a date is kept as a new dated version.</p>
          </div>
          <button onClick={() => setPanel({ mode: "add" })} className="px-3 py-1.5 border border-gray-300 rounded-md text-sm hover:bg-gray-50 whitespace-nowrap">Add billing line</button>
        </div>

        {groups.map((g) => (
          <div key={g.key} className="border-b border-gray-200 last:border-b-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-gray-50 px-4 sm:px-6 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <div className="text-sm font-medium text-gray-900 break-words">
                  {g.doc?.uri && /^https?:/.test(g.doc.uri) ? <a href={g.doc.uri} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{g.title}</a> : g.title}
                </div>
                <div className="text-xs text-gray-500">
                  {g.doc ? [g.doc.type, g.doc.date, g.doc.signed === true ? "signed" : g.doc.signed === false ? "unsigned" : null].filter(Boolean).join(", ") : g.key === "none" ? "Billing lines with no source document" : "Named on the lines, not attached to this contract"}
                  {" · "}{g.lines.length} billing line{g.lines.length === 1 ? "" : "s"}
                  {g.doc && !(g.doc.uri && /^https?:/.test(g.doc.uri)) && <span className="ml-1 text-amber-700">· no web link yet</span>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setPanel({ mode: "add", doc: g.doc?.name ?? (g.key === "none" ? "" : g.title) })} className="px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-medium hover:bg-blue-700 whitespace-nowrap">Add billing line</button>
                {g.doc && <button onClick={() => setDocEdit({ original: g.doc!.name, name: g.doc!.name, type: g.doc!.type ?? "", date: g.doc!.date ?? "", signed: g.doc!.signed == null ? "" : String(g.doc!.signed), uri: g.doc!.uri && /^https?:/.test(g.doc!.uri) ? g.doc!.uri : "" })} className="px-3 py-1.5 border border-gray-300 bg-white rounded-md text-xs font-medium hover:bg-gray-50 whitespace-nowrap">Edit document</button>}
                {g.doc && <button disabled={saving} onClick={() => removeDoc(g.doc!.name, g.lines.length)} className="px-2 py-1.5 text-xs text-red-600 hover:underline whitespace-nowrap">Remove</button>}
              </div>
            </div>

            <ul className="divide-y divide-gray-100">
              {g.lines.map((l) => (
                <li key={l.id} className="px-4 sm:px-6 py-4">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-6 gap-y-3">
                    <div className="lg:col-span-6 min-w-0">
                      <div className="text-sm font-medium text-gray-900 break-words">{l.service}</div>
                      <div className="mt-1 text-sm text-gray-800 tabular-nums break-words"><span className="text-xs text-gray-500">{l.billing_type}: </span>{l.currency} {l.amount_text}{l.unit ? <span className="text-xs text-gray-500"> {l.unit}</span> : null}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600 tabular-nums">
                        <span>{formatDate(l.start_date)} → {formatDate(l.end_date)}</span>
                        <span className={`px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${STATUS_STYLE[l.status]}`}>{l.status}</span>
                        {l.read_from !== "Contract" && <span className="text-amber-700 font-medium">Read from: {l.read_from}</span>}
                      </div>
                      {l.date_note && <div className="text-xs text-gray-500 mt-1">{l.date_note}</div>}
                      {(l.quote || l.extra_rule) && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-blue-700">Clause as written</summary>
                          <div className="mt-1 border-l-2 border-gray-200 pl-3 text-xs text-gray-600 space-y-1">
                            {l.source_document && <div>{l.source_document}</div>}
                            {l.quote && <div className="text-gray-900">“{l.quote}”</div>}
                            {l.extra_rule && <div>{l.extra_rule}</div>}
                          </div>
                        </details>
                      )}
                    </div>
                    <div className="lg:col-span-4 min-w-0">
                      <div className="flex flex-wrap items-start gap-2">
                        {l.rule_status === "retired" && <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${RULE_STATUS_STYLE[l.rule_status]}`}>{RULE_STATUS_LABEL[l.rule_status]}</span>}
                        <div className="min-w-0 flex-1"><ShapeSummary term={l} /></div>
                      </div>
                      <div className="mt-2">
                        <ApprovalControls kind="line" endpoint={`/api/contracts/lines/${l.id}/approval`} approval={l.approval} role={session?.user?.role} me={session?.user?.email} saving={saving} call={call} compact blockers={approvalBlockers("line", l, { missingParams })} onFix={() => setPanel({ mode: "edit", line: l })} />
                      </div>
                      {!isLegal && (
                        <div className="mt-1 text-xs">
                          {l.rule_status !== "retired" ? <button disabled={saving} onClick={() => call(`/api/contracts/lines/${l.id}`, "PATCH", { rule_status: "retired" })} className="text-gray-500 hover:underline">Retire</button> : <button disabled={saving} onClick={() => call(`/api/contracts/lines/${l.id}`, "PATCH", { rule_status: "proposed" })} className="text-blue-700 hover:underline">Restore</button>}
                        </div>
                      )}
                    </div>
                    <div className="lg:col-span-2 flex flex-wrap lg:flex-col lg:items-end gap-x-3 gap-y-1 text-xs">
                      <button onClick={() => setPanel({ mode: "edit", line: l })} className="px-3 py-1.5 border border-gray-300 rounded-md font-medium hover:bg-gray-50">Edit</button>
                      <button onClick={() => setPanel({ mode: "revise", line: l })} className="text-blue-700 hover:underline">Change from a date</button>
                      <button onClick={() => { if (window.confirm(`Delete the billing line "${l.service}"? To end it from a date, set its end date instead.`)) call(`/api/contracts/lines/${l.id}`, "DELETE"); }} className="text-red-600 hover:underline">Delete</button>
                    </div>
                    {historyOf(l).length > 0 && (
                      <details className="lg:col-span-12">
                        <summary className="cursor-pointer text-xs text-blue-700">Earlier versions ({historyOf(l).length})</summary>
                        <ul className="mt-1 border-l-2 border-gray-200 pl-3 space-y-1 text-xs text-gray-600">
                          {historyOf(l).map((h) => (
                            <li key={h.id} className="tabular-nums">{formatDate(h.start_date)} → {formatDate(h.end_date)}: {h.currency} {h.amount_text}{h.shape ? <span className="text-gray-500"> · {RULE_STATUS_LABEL[h.rule_status].toLowerCase()}</span> : null} <button onClick={() => setPanel({ mode: "edit", line: h })} className="ml-1 text-blue-700 hover:underline">open</button></li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                </li>
              ))}
              {g.lines.length === 0 && <li className="px-4 sm:px-6 py-3 text-xs text-gray-500">No billing lines recorded from this document yet.</li>}
            </ul>
          </div>
        ))}
        {groups.length === 0 && <div className="px-6 py-8 text-center text-sm text-gray-500">No documents or billing lines yet. Attach the agreement from the checklist above, then add its billing lines.</div>}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-lg shadow">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">Follow-ups</h2>
            {!newTask && <button onClick={() => setNewTask({ title: "", due_date: toDateInput(new Date()), owner: contract.spoc ?? "" })} className="text-sm font-medium text-blue-700 hover:underline">Add follow-up</button>}
          </div>
          <ul className="divide-y divide-gray-200">
            {newTask && (
              <li className="px-6 py-4 bg-blue-50 space-y-2">
                <input className={inputClass} placeholder="What needs doing?" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  <DateInput className={`${inputClass} w-44`} value={newTask.due_date} onChange={(e) => setNewTask({ ...newTask, due_date: e.target.value })} />
                  <input className={`${inputClass} w-44`} placeholder="Owner" value={newTask.owner} onChange={(e) => setNewTask({ ...newTask, owner: e.target.value })} />
                  <button disabled={saving} onClick={async () => { if (await call("/api/contracts/tasks", "POST", { ...newTask, contract_id: id })) setNewTask(null); }} className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium disabled:opacity-50">Add</button>
                  <button onClick={() => setNewTask(null)} className="px-3 py-1 border border-gray-300 rounded text-xs">Cancel</button>
                </div>
              </li>
            )}
            {contract.tasks.map((t) => (
              <li key={t.id} className="px-6 py-4 flex items-start justify-between gap-4">
                <div className={t.status === "open" ? "" : "opacity-60"}>
                  <div className={`text-sm text-gray-900 ${t.status === "done" ? "line-through" : ""}`}>{t.title}</div>
                  <div className="text-xs text-gray-500">Due {formatDate(t.due_date)}{t.owner ? ` · ${t.owner}` : ""}{t.status !== "open" ? ` · ${t.status}` : ""}</div>
                  {t.detail && <div className="mt-1 text-xs text-gray-600 whitespace-pre-line">{t.detail}</div>}
                </div>
                <div className="flex gap-2 text-xs whitespace-nowrap">
                  {t.status === "open" ? (
                    <>
                      <button onClick={() => call(`/api/contracts/tasks/${t.id}`, "PATCH", { status: "done" })} className="text-green-700 hover:underline">Done</button>
                      <button onClick={() => call(`/api/contracts/tasks/${t.id}`, "PATCH", { status: "dismissed" })} className="text-gray-500 hover:underline">Dismiss</button>
                    </>
                  ) : (
                    <button onClick={() => call(`/api/contracts/tasks/${t.id}`, "PATCH", { status: "open" })} className="text-blue-700 hover:underline">Reopen</button>
                  )}
                </div>
              </li>
            ))}
            {contract.tasks.length === 0 && !newTask && <li className="px-6 py-8 text-center text-sm text-gray-500">No follow-ups for this contract.</li>}
          </ul>
        </section>

        {pointers.length > 0 && (
          <section className="bg-white rounded-lg shadow">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Open pointers ({openPointers.length})</h2>
              <p className="text-xs text-gray-500 mt-1">
                Where the contract and our invoicing disagree, a number is missing, or the paper is not in effect. Tick a pointer once it is settled; the entry is clean when none are left.
                {contract.read_at && ` Read from the documents on ${formatDate(contract.read_at)}.`}
              </p>
            </div>
            <ul className="divide-y divide-gray-200">
              {pointers.map((p, i) => (
                <li key={i} className="px-6 py-3">
                  <label className="flex items-start gap-3 text-sm cursor-pointer">
                    <input type="checkbox" className="mt-1" checked={!!p.resolved} disabled={saving} onChange={() => togglePointer(i)} />
                    <span className={p.resolved ? "text-gray-400 line-through" : "text-gray-800"}>
                      <span className={`mr-2 px-1.5 py-0.5 rounded text-xs font-medium ${p.kind === "uninvoiced" ? "bg-blue-50 text-blue-700" : p.big ? "bg-red-100 text-red-700" : "bg-amber-50 text-amber-800"}`}>
                        {POINTER_LABEL[p.kind] ?? p.kind}{p.big ? " · large account" : ""}
                      </span>
                      {p.text}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">Open questions ({questions.filter((q) => !q.resolved).length})</h2>
            <p className="text-xs text-gray-500 mt-1">What the documents leave unclear. Tick a question once it is settled.</p>
          </div>
          <ul className="divide-y divide-gray-200">
            {questions.map((q, i) => (
              <li key={i} className="px-6 py-3">
                <label className="flex items-start gap-3 text-sm cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={!!q.resolved} disabled={saving} onChange={() => toggleQuestion(i)} />
                  <span className={q.resolved ? "text-gray-400 line-through" : "text-gray-800"}>{q.text}</span>
                </label>
              </li>
            ))}
            {questions.length === 0 && <li className="px-6 py-8 text-center text-sm text-gray-500">No open questions.</li>}
          </ul>
        </section>
      </div>

      <PurchaseOrders contractId={id} purchaseOrders={contract.purchase_orders} onChange={load} />

      <AuditTrail contractId={id} />

      {docEdit && (
        <div className="fixed inset-0 z-50 !mt-0 flex items-start justify-center bg-gray-900/40 p-4 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget) setDocEdit(null); }}>
          <form className="w-full max-w-xl rounded-lg bg-white shadow-xl p-6 space-y-3 mt-8" onSubmit={(e) => { e.preventDefault(); saveDoc(); }}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Edit document</h2>
              <button type="button" onClick={() => setDocEdit(null)} className="text-sm text-gray-500 hover:text-gray-900">Close</button>
            </div>
            <label className="block text-sm text-gray-700">Name<input className={inputClass} value={docEdit.name} onChange={(e) => setDocEdit({ ...docEdit, name: e.target.value })} required /></label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-sm text-gray-700">Type
                <select className={inputClass} value={docEdit.type} onChange={(e) => setDocEdit({ ...docEdit, type: e.target.value })}>
                  {["", "MSA", "SOW", "Work order", "Addendum", "Renewal", "PO", "NDA", "Email approval", "Other", ...(["", "MSA", "SOW", "Work order", "Addendum", "Renewal", "PO", "NDA", "Email approval", "Other"].includes(docEdit.type) ? [] : [docEdit.type])].map((t) => <option key={t} value={t}>{t || "Not set"}</option>)}
                </select>
              </label>
              <label className="block text-sm text-gray-700">Dated<input className={inputClass} value={docEdit.date} onChange={(e) => setDocEdit({ ...docEdit, date: e.target.value })} placeholder="YYYY-MM-DD" /></label>
              <label className="block text-sm text-gray-700">Signed?
                <select className={inputClass} value={docEdit.signed} onChange={(e) => setDocEdit({ ...docEdit, signed: e.target.value })}><option value="">Not known</option><option value="true">Signed</option><option value="false">Unsigned</option></select>
              </label>
            </div>
            <label className="block text-sm text-gray-700">SharePoint link<input className={inputClass} value={docEdit.uri} onChange={(e) => setDocEdit({ ...docEdit, uri: e.target.value })} placeholder="https://dwao.sharepoint.com/…" pattern="https://.*" title="A web link starting with https://" /></label>
            <div className="flex gap-2 pt-2 border-t border-gray-200">
              <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-50">Save document</button>
              <button type="button" onClick={() => setDocEdit(null)} className="px-4 py-2 border border-gray-300 rounded-md text-sm">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {panel && (
        <LinePanel
          key={`${panel.mode}:${panel.line?.id ?? panel.doc ?? "new"}`}
          mode={panel.mode}
          line={panel.line}
          presetDocument={panel.doc}
          contractId={id}
          clientId={contract.client_id}
          documents={documents}
          role={session?.user?.role}
          saving={saving}
          call={call}
          onAttach={(files) => call(`/api/contracts/${id}`, "PATCH", { documents: [...documents, ...files.map((f) => ({ ...f, type: "Link" }))] })}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
