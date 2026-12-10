import Link from "next/link";
import { PageFrame } from "@/components/page-frame";

type Section = { title: string; paragraphs?: string[]; bullets?: string[] };

const pages: Record<string, { title: string; intro: string; updated: string; sections: Section[] }> = {
  privacy: {
    title: "Privacy policy",
    intro: "A plain-language summary of the information this application handles and the controls currently available.",
    updated: "December 10, 2026",
    sections: [
      { title: "Information used by the application", bullets: [
        "Account details include your email address, optional display name, password hash, and session or password-recovery token digests.",
        "Data you choose to analyze can include uploaded dataset contents, saved datasets, dashboard configurations, reports, and query history.",
        "External database connection details are saved for your account; the connection password is encrypted before it is stored.",
        "The application records limited dashboard share access outcomes and times. Its documentation says it does not store IP addresses for this history.",
      ] },
      { title: "How information is used", paragraphs: [
        "The application uses account and dataset information to provide sign-in, saved analysis, workspaces, dashboard sharing, reports, and related features you request.",
        "Uploaded source files are discarded after processing. If you enable local Ollama assistance, analysis evidence may be sent to the configured Ollama service to generate commentary or suggestions.",
        "Password recovery and scheduled reports can send email through the SMTP service configured by the operator. Local development uses Mailpit.",
      ] },
      { title: "Browser storage and cookies", paragraphs: [
        "Authentication uses a server-managed session cookie configured as HttpOnly and SameSite. Secure-cookie behavior depends on the deployment configuration.",
        "Guest dashboards and active dashboard drafts use browser storage. Documented active drafts expire after 24 hours without activity; guest dashboard data is temporary.",
      ] },
      { title: "Retention, deletion, and service providers", paragraphs: [
        "A complete retention schedule, account deletion workflow, and list of production service providers are not specified in the project documentation. Operators should publish those details for their deployment.",
        "The application can connect to external SQL databases selected and configured by the user. Those databases remain subject to their own operators’ policies.",
      ] },
      { title: "Questions", paragraphs: ["No privacy contact is specified in the project. See the Security contact page for the currently documented reporting route."] },
    ],
  },
  terms: {
    title: "Terms of service",
    intro: "Basic use guidance for this application. Deployment-specific commercial terms and legal provisions have not been provided.",
    updated: "December 10, 2026",
    sections: [
      { title: "Using the service", paragraphs: ["Use the application only with data and database accounts you are authorized to access. You are responsible for choosing what to upload, connect, save, and share."] },
      { title: "Accounts and access", paragraphs: ["Keep your sign-in details private. Workspace roles and dashboard sharing settings control access within the application; review share permissions and revoke links when access is no longer needed."] },
      { title: "Analysis and AI assistance", paragraphs: ["Review imported data and generated analysis before relying on it. AI assistance provides suggestions; it does not replace checking calculations, assumptions, or business decisions against their source evidence."] },
      { title: "Operational limits", bullets: [
        "Dataset imports are bounded by the limits documented in the project, including row, column, file-size, and format limits.",
        "Availability, support commitments, warranties, payment terms, governing law, and dispute procedures are not specified by this project.",
      ] },
      { title: "Changes and contact", paragraphs: ["A deployment operator should publish the terms applicable to that deployment and provide a contact for questions. No terms contact is specified here."] },
    ],
  },
  "account-security": {
    title: "Account security",
    intro: "Use the account controls and sharing settings below to protect access to your data and dashboards.",
    updated: "December 10, 2026",
    sections: [
      { title: "Sign-in and passwords", paragraphs: ["Account passwords must be 12 to 128 characters. Passwords are stored as Argon2 hashes. Use a unique password and do not share it."] },
      { title: "Recovery and sessions", bullets: [
        "Use “Forgot password?” in Settings to request a reset link. Recovery links expire after 20 minutes and can be used once.",
        "A successful password reset invalidates the account’s existing sessions.",
        "In Settings, use “Sign out all devices” and confirm with your password to revoke all account sessions.",
        "The application does not currently show a per-device session list or provide a separate change-password form; use password recovery to set a new password.",
      ] },
      { title: "Protect shared dashboards", paragraphs: ["Public share links are viewer-only. Private and invite-only links require authentication; links can also have an optional password and expiry. Review access and revoke links from the dashboard library when they are no longer needed. Workspace roles are Admin, Editor, and Viewer."] },
      { title: "Protect connected data", paragraphs: ["Use a dedicated read-only account on an external SQL database where possible. Database connections must be allowlisted by the application operator, and saved connection passwords are encrypted in the application database."] },
      { title: "Account controls", paragraphs: ["Manage your sign-in, recovery, and sessions in Settings."] },
    ],
  },
  security: {
    title: "Security contact",
    intro: "Please report suspected security issues responsibly so they can be reviewed without exposing users or data.",
    updated: "December 10, 2026",
    sections: [
      { title: "Report privately", paragraphs: ["This project does not specify a monitored security email address or confirm that private vulnerability reporting is enabled for its GitHub repository. Check the repository’s Security tab for an available private reporting option before sending sensitive details."] },
      { title: "What to include", bullets: [
        "A concise description of the issue and its potential impact.",
        "Steps to reproduce using a test account or non-sensitive sample data.",
        "Any relevant version, configuration, and screenshots or logs with secrets and personal data removed.",
      ] },
      { title: "Please avoid", bullets: [
        "Do not include passwords, session tokens, database credentials, personal data, or real customer datasets in a report.",
        "Do not publish exploit details or access another person’s account or data while investigating.",
      ] },
      { title: "Repository", paragraphs: ["Use the repository’s Security page to check available reporting options."] },
    ],
  },
};

export function SecurityInformation({ page }: { page: keyof typeof pages }) {
  const content = pages[page];
  return <PageFrame title={content.title} description={content.intro}>
    <article className="security-page" aria-label={content.title}>
      <div className="security-page-meta"><span>Updated {content.updated}</span><span>Project information</span></div>
      <div className="security-page-sections">
        {content.sections.map((section) => <section className="security-info-section" key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.bullets && <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>}
          {section.title === "Account controls" && <p><Link className="security-inline-link" href="/settings">Open account settings</Link></p>}
          {section.title === "Repository" && <p><a className="security-inline-link" href="https://github.com/ChanchalDwivedi/ai-business-analyst/security" target="_blank" rel="noreferrer">Open the GitHub Security page<span className="sr-only"> (opens in a new tab)</span></a></p>}
          {section.title === "Questions" && <p><Link className="security-inline-link" href="/security">View security contact information</Link></p>}
        </section>)}
      </div>
    </article>
  </PageFrame>;
}
