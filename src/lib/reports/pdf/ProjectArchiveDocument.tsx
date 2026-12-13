import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer";
import { reportTheme } from "./theme";
import { getBrandLogoBase64 } from "./brand-logo";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";

export type ArchiveField = { label: string; value: string };
export type ArchiveEntry = {
  title: string;
  meta?: string;
  details?: ArchiveField[];
  body?: string;
  files?: string[];
};

export type ProjectArchiveData = {
  projectId: number;
  title: string;
  status: string;
  rawStatus?: string;
  generatedFor: string;
  completedAt: string;
  overview: ArchiveField[];
  client: ArchiveField[];
  professional: ArchiveField[];
  description?: string;
  proposal: ArchiveEntry;
  negotiations: ArchiveEntry[];
  milestones: ArchiveEntry[];
  workUploads: ArchiveEntry[];
  requests: ArchiveEntry[];
  payments: ArchiveEntry[];
  transactions: ArchiveEntry[];
  timeline: ArchiveEntry[];
  reviews: ArchiveEntry[];
  dispute?: ArchiveEntry;
  disputeMessages: ArchiveEntry[];
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 112,
    paddingBottom: 52,
    paddingHorizontal: 36,
    fontFamily: "Helvetica",
    fontSize: 8.5,
    lineHeight: 1.45,
    color: reportTheme.ink,
    backgroundColor: reportTheme.white,
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 92,
    paddingHorizontal: 36,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: reportTheme.ink,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  headerLeft: {
    flex: 1,
    paddingRight: 16,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 7,
  },
  logoBox: {
    width: 26,
    height: 26,
    backgroundColor: reportTheme.white,
    borderRadius: 5,
    padding: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  logoImage: {
    width: 20,
    height: 20,
    objectFit: "contain",
  },
  brandName: {
    color: reportTheme.white,
    fontSize: 10.5,
    fontWeight: "bold",
    letterSpacing: 1.4,
  },
  brandSub: {
    color: reportTheme.cta,
    fontSize: 6.5,
    fontWeight: "bold",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 1,
  },
  title: {
    color: reportTheme.white,
    fontSize: 15.5,
    fontWeight: "bold",
    lineHeight: 1.25,
  },
  headerMeta: {
    marginTop: 3,
    color: "#cbd5e1",
    fontSize: 7.5,
    lineHeight: 1.35,
  },
  headerRight: {
    alignItems: "flex-end",
    minWidth: 145,
  },
  confidentialBadge: {
    backgroundColor: "#1e293b",
    borderWidth: 0.8,
    borderColor: "#334155",
    borderRadius: 3,
    paddingVertical: 3,
    paddingHorizontal: 7,
    marginBottom: 5,
  },
  confidentialText: {
    fontSize: 6.5,
    fontWeight: "bold",
    color: "#38bdf8",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  accentBar: {
    position: "absolute",
    top: 92,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: reportTheme.cta,
  },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 38,
    paddingHorizontal: 36,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: reportTheme.border,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: { color: reportTheme.muted, fontSize: 7.5 },
  hero: {
    marginBottom: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: reportTheme.border,
    borderLeftWidth: 3.5,
    borderLeftColor: reportTheme.primary,
    borderRadius: 6,
    backgroundColor: reportTheme.zebra,
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  heroTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "bold",
    color: reportTheme.ink,
    lineHeight: 1.3,
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 0.8,
  },
  statusText: {
    fontSize: 7,
    fontWeight: "bold",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  heroMeta: {
    marginTop: 6,
    fontSize: 8,
    color: reportTheme.muted,
    lineHeight: 1.35,
  },
  section: { marginBottom: 16 },
  sectionTitle: {
    marginBottom: 9,
    paddingBottom: 4,
    borderBottomWidth: 1.5,
    borderBottomColor: reportTheme.cta,
    color: reportTheme.ink,
    fontSize: 10.5,
    fontWeight: "bold",
    letterSpacing: 0.2,
  },
  overviewCard: {
    paddingTop: 11,
    paddingHorizontal: 12,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: reportTheme.border,
    borderRadius: 6,
    backgroundColor: reportTheme.white,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  gridCell: { width: "50%", paddingRight: 12, marginBottom: 9 },
  label: {
    color: reportTheme.muted,
    fontSize: 6.5,
    fontWeight: "bold",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  value: {
    marginTop: 2,
    color: reportTheme.ink,
    fontSize: 8.5,
    fontWeight: "bold",
    lineHeight: 1.35,
  },
  parties: { flexDirection: "row", gap: 12 },
  party: {
    flex: 1,
    padding: 12,
    borderWidth: 1,
    borderColor: reportTheme.border,
    borderTopWidth: 2.5,
    borderTopColor: reportTheme.primary,
    borderRadius: 6,
    backgroundColor: reportTheme.white,
  },
  partyTitle: {
    marginBottom: 8,
    paddingBottom: 4,
    borderBottomWidth: 0.8,
    borderBottomColor: reportTheme.border,
    color: reportTheme.primary,
    fontSize: 9.2,
    fontWeight: "bold",
    letterSpacing: 0.3,
  },
  partyField: { marginBottom: 7 },
  bodyBox: {
    padding: 12,
    borderLeftWidth: 2.5,
    borderLeftColor: reportTheme.primary,
    borderRadius: 4,
    backgroundColor: reportTheme.zebra,
    color: "#334155",
    fontSize: 8.5,
    lineHeight: 1.5,
  },
  entry: {
    marginBottom: 9,
    padding: 11,
    borderWidth: 1,
    borderColor: reportTheme.border,
    borderRadius: 5,
    backgroundColor: reportTheme.white,
  },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 5,
    borderBottomWidth: 0.6,
    borderBottomColor: "#e2e8f0",
    gap: 8,
  },
  entryTitle: { flex: 1, fontSize: 9.2, fontWeight: "bold", color: reportTheme.ink },
  entryMeta: {
    textAlign: "right",
    fontSize: 7.5,
    fontWeight: "bold",
    color: reportTheme.muted,
  },
  inlineFields: { flexDirection: "row", flexWrap: "wrap", marginTop: 8 },
  inlineField: { width: "33.333%", paddingRight: 10, marginBottom: 6 },
  entryBody: { marginTop: 6, color: "#334155", fontSize: 8.3, lineHeight: 1.45 },
  files: { marginTop: 7, paddingTop: 6, borderTopWidth: 0.8, borderTopColor: reportTheme.border },
  file: { color: reportTheme.muted, fontSize: 7.6, marginTop: 2 },
  empty: {
    padding: 12,
    borderWidth: 1,
    borderColor: reportTheme.border,
    borderRadius: 5,
    backgroundColor: reportTheme.zebra,
    color: reportTheme.muted,
    fontSize: 8,
    textAlign: "center",
  },
});

function formatArchiveValue(value: string | undefined | null): string {
  if (!value) return "Not provided";
  const trimmed = value.trim();
  if (!trimmed) return "Not provided";
  if (
    trimmed.includes("@") ||
    trimmed.startsWith("http") ||
    trimmed.startsWith("INR") ||
    trimmed.startsWith("₹") ||
    trimmed.startsWith("#") ||
    /^\d/.test(trimmed)
  ) {
    return trimmed;
  }
  return capitalizeFirst(trimmed);
}

function getStatusBadgeColors(status: string, rawStatus?: string) {
  const key = (rawStatus || status).toUpperCase();
  if (key.includes("COMPLET") || key.includes("APPROV") || key.includes("PAID")) {
    return { bg: "#dcfce7", border: "#86efac", text: "#15803d" };
  }
  if (key.includes("DISPUT") || key.includes("CANCEL") || key.includes("DECLIN")) {
    return { bg: "#fee2e2", border: "#fca5a5", text: "#b91c1c" };
  }
  if (key.includes("REVISION") || key.includes("PENDING") || key.includes("READY")) {
    return { bg: "#fef3c7", border: "#fcd34d", text: "#b45309" };
  }
  return { bg: "#e0f2fe", border: "#7dd3fc", text: "#0369a1" };
}

function Fields({ fields, columns = 2 }: { fields: ArchiveField[]; columns?: 2 | 3 }) {
  return (
    <View style={columns === 2 ? styles.grid : styles.inlineFields}>
      {fields.map((field, index) => (
        <View
          key={`${field.label}-${index}`}
          style={columns === 2 ? styles.gridCell : styles.inlineField}
        >
          <Text style={styles.label}>{capitalizeWords(field.label)}</Text>
          <Text style={styles.value}>{formatArchiveValue(field.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function Entry({ entry }: { entry: ArchiveEntry }) {
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>{capitalizeFirst(entry.title)}</Text>
        {entry.meta ? <Text style={styles.entryMeta}>{capitalizeFirst(entry.meta)}</Text> : null}
      </View>
      {entry.details?.length ? <Fields fields={entry.details} columns={3} /> : null}
      {entry.body ? <Text style={styles.entryBody}>{capitalizeFirst(entry.body)}</Text> : null}
      {entry.files?.length ? (
        <View style={styles.files}>
          <Text style={styles.label}>Attachments</Text>
          {entry.files.map((file, index) => (
            <Text key={`${file}-${index}`} style={styles.file}>
              {index + 1}. {file}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Section({ title, entries }: { title: string; entries: ArchiveEntry[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} minPresenceAhead={40}>
        {capitalizeWords(title)}
      </Text>
      {entries.length ? (
        entries.map((entry, index) => <Entry key={`${title}-${index}`} entry={entry} />)
      ) : (
        <Text style={styles.empty}>No records available.</Text>
      )}
    </View>
  );
}

function Header({ data }: { data: ProjectArchiveData }) {
  const brandLogo = getBrandLogoBase64();
  const isCompleted =
    data.rawStatus === "COMPLETED" || data.status.toLowerCase().includes("completed");
  const safeTitle = capitalizeWords(data.title || "Marketplace Project");
  const safeViewer = capitalizeWords(data.generatedFor || "Account Holder");

  return (
    <>
      <View style={styles.header} fixed>
        <View style={styles.headerLeft}>
          <View style={styles.brandRow}>
            <View style={styles.logoBox}>
              {brandLogo ? (
                <Image src={brandLogo} style={styles.logoImage} />
              ) : (
                <Text style={{ fontSize: 9, fontWeight: "bold", color: reportTheme.ink }}>KP</Text>
              )}
            </View>
            <View>
              <Text style={styles.brandName}>KLICK-PRO</Text>
              <Text style={styles.brandSub}>Official Project Audit Record</Text>
            </View>
          </View>
          <Text style={styles.title}>
            {isCompleted ? "Completed Project Details" : "Project Progress & Audit Record"}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.confidentialBadge}>
            <Text style={styles.confidentialText}>Official Record</Text>
          </View>
          <Text style={styles.headerMeta}>Project: {safeTitle}</Text>
          <Text style={styles.headerMeta}>Prepared For: {safeViewer}</Text>
        </View>
      </View>
      <View style={styles.accentBar} fixed />
    </>
  );
}

function Footer() {
  return (
    <View style={styles.footer} fixed>
      <Text style={styles.footerText}>Klick-Pro Enterprise Platform · Confidential Project Record</Text>
      <Text
        style={styles.footerText}
        render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
      />
    </View>
  );
}

export function ProjectArchiveDocument({ data }: { data: ProjectArchiveData }) {
  const safeProjectTitle = capitalizeWords(data.title || "Marketplace Project");
  const isCompleted =
    data.rawStatus === "COMPLETED" || data.status.toLowerCase().includes("completed");
  const badgeColors = getStatusBadgeColors(data.status, data.rawStatus);

  return (
    <Document title={`Project - ${safeProjectTitle}`} author="Klick-Pro">
      <Page size="A4" style={styles.page} wrap>
        <Header data={data} />
        <View style={styles.hero} wrap={false}>
          <View style={styles.heroTop}>
            <Text style={styles.heroTitle}>{safeProjectTitle}</Text>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: badgeColors.bg, borderColor: badgeColors.border },
              ]}
            >
              <Text style={[styles.statusText, { color: badgeColors.text }]}>
                {capitalizeWords(data.status)}
              </Text>
            </View>
          </View>
          <Text style={styles.heroMeta}>
            {isCompleted && data.completedAt !== "Not recorded"
              ? `Completed on ${data.completedAt}`
              : `Current status: ${capitalizeWords(data.status)} · Completion date pending`}
          </Text>
        </View>

        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>Project Overview</Text>
          <View style={styles.overviewCard}>
            <Fields fields={data.overview} />
          </View>
        </View>

        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>Project Participants</Text>
          <View style={styles.parties}>
            <View style={styles.party}>
              <Text style={styles.partyTitle}>Client</Text>
              {data.client.map((field, idx) => (
                <View key={`client-${idx}`} style={styles.partyField}>
                  <Text style={styles.label}>{capitalizeWords(field.label)}</Text>
                  <Text style={styles.value}>{formatArchiveValue(field.value)}</Text>
                </View>
              ))}
            </View>
            <View style={styles.party}>
              <Text style={styles.partyTitle}>Professional</Text>
              {data.professional.map((field, idx) => (
                <View key={`pro-${idx}`} style={styles.partyField}>
                  <Text style={styles.label}>{capitalizeWords(field.label)}</Text>
                  <Text style={styles.value}>{formatArchiveValue(field.value)}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {data.description ? (
          <View style={styles.section} wrap={false}>
            <Text style={styles.sectionTitle}>Original Job Description</Text>
            <Text style={styles.bodyBox}>{capitalizeFirst(data.description)}</Text>
          </View>
        ) : null}

        <Section title="Accepted Proposal" entries={[data.proposal]} />
        <Section title="Negotiation History" entries={data.negotiations} />
        <Section title="Milestones" entries={data.milestones} />
        <Section title="Work Submissions & Files" entries={data.workUploads} />
        <Section title="Revision, Review & Completion Requests" entries={data.requests} />
        <Section title="Payments" entries={data.payments} />
        <Section title="Project Ledger" entries={data.transactions} />
        <Section title="Complete Activity Timeline" entries={data.timeline} />
        <Section title="Participant Reviews" entries={data.reviews} />
        {data.dispute ? <Section title="Dispute Details" entries={[data.dispute]} /> : null}
        {data.dispute ? <Section title="Dispute Messages" entries={data.disputeMessages} /> : null}
        <Footer />
      </Page>
    </Document>
  );
}
