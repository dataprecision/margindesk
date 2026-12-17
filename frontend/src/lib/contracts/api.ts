import { prisma } from "@/lib/prisma";
import type { UserRole } from "@prisma/client";
import { dateProblem } from "@/lib/contracts/status";

export const CONTRACT_API_ROLES: UserRole[] = ["owner", "finance", "legal", "billing"];
/** Billing rules, drafts and purchase-order consumption: not the contracting team. */
export const BILLING_API_ROLES: UserRole[] = ["owner", "finance", "billing", "pm"];

/** "" / undefined -> null, otherwise a Date; throws, in words the user can act on, when it cannot be right. */
export function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const problem = dateProblem(String(value));
  if (problem) throw new Error(`Not saved, a date is wrong. ${problem}.`);
  return new Date(String(value));
}

/** A single clean figure ("1,65,000", "2500.50") -> number, anything else -> null. */
export function parseAmount(text: unknown): number | null {
  const s = String(text ?? "").trim();
  if (!/^[\d,]+(\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ""));
  return isFinite(n) ? n : null;
}

export async function audit(user: { id: string }, entity: string, entityId: string, action: string, before: unknown, after: unknown) {
  await prisma.auditLog.create({
    data: {
      actor_id: user.id,
      entity,
      entity_id: entityId,
      action,
      before_json: before === undefined ? undefined : JSON.parse(JSON.stringify(before)),
      after_json: after === undefined ? undefined : JSON.parse(JSON.stringify(after)),
    },
  });
}
