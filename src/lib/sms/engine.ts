import { db } from "@/lib/db";
import { SMS_TEMPLATE_REGISTRY } from "./registry";
import { HydratedSmsTemplate, SmsSendOptions, SmsSendResult } from "./types";
import { sendRawSms } from "./sender";
import {
  interpolateVariables,
  calculateSmsCredits,
  extractOrderedVariables,
} from "./format";

export { interpolateVariables, calculateSmsCredits };

/**
 * Retrieves all SMS templates with DB overrides merged on top of the code registry defaults.
 */
export async function getAllSmsTemplates(): Promise<HydratedSmsTemplate[]> {
  try {
    const overrides = await db.smsTemplate.findMany();
    const overrideMap = new Map(overrides.map((row) => [row.key, row]));

    return Object.values(SMS_TEMPLATE_REGISTRY).map((def) => {
      const dbRow = overrideMap.get(def.key);
      if (dbRow) {
        return {
          key: def.key,
          name: dbRow.name || def.name,
          description: dbRow.description || def.description,
          audience: def.audience,
          category: def.category,
          bodyText: dbRow.bodyText,
          senderId: dbRow.senderId || def.defaultSenderId || "KLKPRO",
          dltTemplateId: dbRow.dltTemplateId || def.defaultDltTemplateId || null,
          isActive: dbRow.isActive,
          isCustomized: dbRow.isCustomized,
          updatedAt: dbRow.updatedAt.toISOString(),
          variables: def.variables,
          sampleData: def.sampleData,
        };
      }

      return {
        key: def.key,
        name: def.name,
        description: def.description,
        audience: def.audience,
        category: def.category,
        bodyText: def.defaultBodyText,
        senderId: def.defaultSenderId || "KLKPRO",
        dltTemplateId: def.defaultDltTemplateId || null,
        isActive: true,
        isCustomized: false,
        variables: def.variables,
        sampleData: def.sampleData,
      };
    });
  } catch (error) {
    console.error(
      "Failed to load SMS templates from database, falling back to code defaults:",
      error,
    );
    return Object.values(SMS_TEMPLATE_REGISTRY).map((def) => ({
      key: def.key,
      name: def.name,
      description: def.description,
      audience: def.audience,
      category: def.category,
      bodyText: def.defaultBodyText,
      senderId: def.defaultSenderId || "KLKPRO",
      dltTemplateId: def.defaultDltTemplateId || null,
      isActive: true,
      isCustomized: false,
      variables: def.variables,
      sampleData: def.sampleData,
    }));
  }
}

/**
 * Retrieves a single hydrated SMS template by key.
 */
export async function getSmsTemplateByKey(key: string): Promise<HydratedSmsTemplate | null> {
  const def = SMS_TEMPLATE_REGISTRY[key];
  if (!def) return null;

  try {
    const dbRow = await db.smsTemplate.findUnique({
      where: { key },
    });

    if (dbRow) {
      return {
        key: def.key,
        name: dbRow.name || def.name,
        description: dbRow.description || def.description,
        audience: def.audience,
        category: def.category,
        bodyText: dbRow.bodyText,
        senderId: dbRow.senderId || def.defaultSenderId || "KLKPRO",
        dltTemplateId: dbRow.dltTemplateId || def.defaultDltTemplateId || null,
        isActive: dbRow.isActive,
        isCustomized: dbRow.isCustomized,
        updatedAt: dbRow.updatedAt.toISOString(),
        variables: def.variables,
        sampleData: def.sampleData,
      };
    }
  } catch (err) {
    console.warn(`Failed reading DB SMS template for ${key}, using code default`, err);
  }

  return {
    key: def.key,
    name: def.name,
    description: def.description,
    audience: def.audience,
    category: def.category,
    bodyText: def.defaultBodyText,
    senderId: def.defaultSenderId || "KLKPRO",
    dltTemplateId: def.defaultDltTemplateId || null,
    isActive: true,
    isCustomized: false,
    variables: def.variables,
    sampleData: def.sampleData,
  };
}

/**
 * High-level function to dispatch an SMS using either a registered template or raw text.
 */
export async function sendSms(options: SmsSendOptions): Promise<SmsSendResult> {
  let messageBody = options.body || "";
  let senderId = options.senderId || process.env.FAST2SMS_SENDER_ID?.trim() || "KLKPRO";
  let dltTemplateId = options.dltTemplateId;
  let orderedVariables: string[] | undefined;

  if (options.templateKey) {
    const tpl = await getSmsTemplateByKey(options.templateKey);
    if (!tpl) {
      console.warn(`[SMS Engine] Unknown template key "${options.templateKey}"`);
      if (!options.body) {
        return { ok: false, error: `Unknown template key "${options.templateKey}"` };
      }
    } else if (!tpl.isActive) {
      console.log(`[SMS Engine] Template "${options.templateKey}" is disabled. Skipping dispatch.`);
      return { ok: true, provider: "noop" };
    } else {
      const vars = {
        ...(tpl.sampleData || {}),
        ...(options.variables || {}),
      };
      messageBody = interpolateVariables(tpl.bodyText, vars);
      orderedVariables = extractOrderedVariables(tpl.bodyText, vars);
      senderId = tpl.senderId || senderId;
      dltTemplateId = tpl.dltTemplateId || dltTemplateId;
    }
  } else if (options.variables) {
    orderedVariables = extractOrderedVariables(messageBody, options.variables);
    messageBody = interpolateVariables(messageBody, options.variables);
  }

  return sendRawSms({
    to: options.to,
    body: messageBody,
    senderId,
    dltTemplateId,
    templateKey: options.templateKey,
    otpCode: options.otpCode,
    orderedVariables,
  });
}

/**
 * Resolves an SMS template key from event notification type and audience.
 */
export function resolveSmsTemplate(
  type?: string,
  audience?: "CLIENT" | "PROFESSIONAL" | "ADMIN" | "SYSTEM",
): string | undefined {
  if (!type) return undefined;
  const isProf = audience === "PROFESSIONAL";
  const isAdmin = audience === "ADMIN";

  if (type.startsWith("PROJECT_ACTIVITY_")) {
    if (type.includes("REVISION")) {
      return isProf ? "prof_revision_requested" : "client_milestone_submitted";
    }
    if (type.includes("MILESTONE") || type.includes("DELIVERABLE") || type.includes("WORK")) {
      return "client_milestone_submitted";
    }
    if (type.includes("DISPUTE")) {
      return "dispute_urgent_alert";
    }
    if (type.includes("PAYOUT") || type.includes("PAYMENT")) {
      return "prof_payout_released";
    }
    return isProf ? "prof_proposal_accepted" : "client_milestone_submitted";
  }

  switch (type) {
    case "WELCOME_CLIENT":
    case "WELCOME_PROFESSIONAL":
    case "CLIENT_WELCOME":
      return "auth_welcome";
    case "NEW_ACCOUNT":
      return isAdmin ? undefined : "auth_welcome";
    case "JOB_POSTED":
      return "client_job_posted";
    case "JOB_MATCH":
    case "NEW_JOB":
    case "NEW_JOB_POSTED":
    case "NEW_HIRE_REQUEST":
      return "prof_job_match";
    case "VERIFICATION_APPROVED":
      return "prof_verification_approved";
    case "VERIFICATION_REJECTED":
      return "prof_verification_rejected";
    case "NEW_PROPOSAL":
    case "PROPOSAL_RECEIVED":
    case "PROPOSAL_UPDATED":
    case "REQUEST_COUNTERED":
      return "client_proposal_received";
    case "PROPOSAL_ACCEPTED":
    case "REQUEST_ACCEPTED":
      return isProf ? "prof_proposal_accepted" : undefined;
    case "MILESTONE_SUBMITTED":
      return "client_milestone_submitted";
    case "MILESTONE_FUNDED":
    case "WALLET_MILESTONE_FUNDED":
      if (isAdmin) return undefined;
      return isProf ? "prof_milestone_funded" : "client_escrow_funded";
    case "CLIENT_MILESTONE_RECEIPT":
      return "client_escrow_funded";
    case "PAYOUT_RELEASED":
    case "MILESTONE_PAYOUT_APPROVED":
      return "prof_payout_released";
    case "WALLET_TOPUP_RECEIPT":
      return "wallet_topup_receipt";
    case "WITHDRAWAL_REQUESTED":
      return isAdmin ? undefined : "withdrawal_requested_receipt";
    case "WITHDRAWAL_COMPLETED":
    case "PAYOUT_COMPLETED":
      return "withdrawal_completed_receipt";
    case "WITHDRAWAL_FAILED":
    case "PAYOUT_FAILED":
    case "PAYOUT_REVERSED":
      return "withdrawal_failed_notice";
    case "REFUND_PROCESSED":
      return "client_refund_processed";
    case "REVISION_REQUESTED":
    case "MILESTONE_REVISION_REQUESTED":
      return "prof_revision_requested";
    case "DISPUTE_RAISED":
    case "DISPUTE_OPENED":
    case "DISPUTE_CONTESTED":
      return "dispute_urgent_alert";
    case "DISPUTE_RESOLVED":
    case "DISPUTE_DECIDED":
      return "dispute_resolved";
    case "DISPUTE_UPDATED":
      return "dispute_resolved";
    default:
      return undefined;
  }
}
