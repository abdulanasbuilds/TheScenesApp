export type LegalSection = Readonly<{
  id: string;
  title: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}>;

export type LegalDocument = Readonly<{
  slug: string;
  title: string;
  summary: string;
  status?: "not-in-effect";
  sections: readonly LegalSection[];
}>;

/**
 * Product-specific policy copy, based on the current application code and repository decisions.
 * These documents intentionally avoid promising legal entity details, response times, retention
 * periods, or workflows that the operator has not confirmed or the product does not implement.
 */
export const legalDocuments: readonly LegalDocument[] = [
  {
    slug: "terms",
    title: "Terms of Service",
    summary:
      "The terms for using The Scenes to discover learning, join communities, publish learning content and participate in events.",
    sections: [
      {
        id: "agreement",
        title: "1. About these Terms",
        paragraphs: [
          "These Terms apply when you visit or use The Scenes at thescenes.app and its related web application (the “Service”). By creating an account or using an account-only feature, you agree to these Terms and the Community Guidelines. If you do not agree, do not create an account or use those features.",
          "The Scenes is a learning and community platform. The legal name and address of the operator have not been supplied in the project materials. Before relying on these Terms as a final contract, the operator must identify itself and confirm the governing-law and dispute-resolution provisions with qualified counsel.",
        ],
      },
      {
        id: "eligibility",
        title: "2. Eligibility and your account",
        paragraphs: [
          "You must be legally able to accept these Terms where you live. You are responsible for the accuracy of the information you provide, keeping your sign-in credentials private, and activity through your account. Contact us promptly if you believe someone else has accessed it.",
          "Some accounts require email confirmation. You can update profile information, change your password or email, review sessions, sign out other sessions, and request an export in Settings. Account deletion is not currently self-service; see Account deletion for the request process and its limits.",
        ],
      },
      {
        id: "service",
        title: "3. The Service and changes",
        paragraphs: [
          "The Service currently supports public discovery, profiles, communities, courses and learning progress, community posts and comments, and community events. Availability depends on the active deployment and its configuration. Some screens or integrations may be unavailable, change, or be withdrawn. We may update the Service for operational, safety, legal or product reasons.",
          "The Scenes does not currently offer checkout, paid subscriptions, marketplace purchases, creator payouts, or monetization. No creator fee, revenue share, payout, paid feature, refund or payment-processing term is created by these Terms. Creator-specific commercial terms are not in effect.",
        ],
      },
      {
        id: "user-content",
        title: "4. Your content and permissions",
        paragraphs: [
          "You keep ownership of content you submit, to the extent you own it. You are responsible for having the rights and permissions needed to submit it and for complying with applicable law and these Terms.",
          "You grant The Scenes a non-exclusive, worldwide, royalty-free permission to host, store, reproduce, format, display and make your submitted content available as needed to operate, secure and improve the Service and the audience or access settings you select. This permission ends when the content is removed from the Service, except for copies retained in backups, records, or where retention is necessary or permitted by law. This does not transfer ownership to The Scenes.",
          "Content shared in a public area may be visible to other people and may be copied, indexed or retained by them. Do not post information you need to keep confidential. Private-community access controls are not a guarantee that members will not copy or disclose content they can see.",
        ],
      },
      {
        id: "acceptable-use",
        title: "5. Rules for using The Scenes",
        paragraphs: ["You must not use the Service to:"],
        bullets: [
          "break the law, infringe another person’s rights, or facilitate fraud, abuse or harm",
          "harass, threaten, stalk, exploit, discriminate against or impersonate another person",
          "publish malware, deceptive material, spam, or content that violates the Community Guidelines",
          "access accounts, data, systems or communities without permission, or interfere with the security or operation of the Service",
          "scrape, copy or redistribute Service content in ways that violate rights, access controls or applicable law",
          "misrepresent the source, authorship, qualifications or safety of content you publish",
        ],
      },
      {
        id: "moderation",
        title: "6. Community safety and enforcement",
        paragraphs: [
          "We may take reasonable action on content or accounts that violate these Terms, the Community Guidelines or applicable law, including restricting access or removing material where the available tools and circumstances permit. Community owners may have controls within their own spaces. We do not promise that every item will be reviewed or removed, and response times are not guaranteed.",
          "The Service does not currently provide a complete in-product reporting, appeals or moderation case-management workflow. You can contact help@thescenes.app to raise a concern. See Reporting & moderation for what to include and what is not currently available.",
        ],
      },
      {
        id: "third-parties",
        title: "7. Third-party services and links",
        paragraphs: [
          "The Service may link to or display resources hosted by other people or services, such as external learning resources or video providers. Those services have their own terms and privacy practices. We do not control them and are not responsible for their content or availability.",
        ],
      },
      {
        id: "availability",
        title: "8. Disclaimers and limits",
        paragraphs: [
          "The Service and user-provided learning content are provided on an “as available” basis. To the extent allowed by applicable law, The Scenes disclaims implied warranties that cannot be excluded. We do not guarantee uninterrupted access, that user content is accurate or suitable for you, or a particular learning outcome.",
          "Nothing in these Terms excludes or limits liability where applicable law does not allow that exclusion or limitation. The operator must have counsel confirm any final limitation-of-liability language and the rules that apply in each intended market before publication.",
        ],
      },
      {
        id: "changes-and-contact",
        title: "9. Changes and contact",
        paragraphs: [
          "We may revise these Terms. We will update the date or version information when a revised version is published. If a change materially affects your use, we will take reasonable steps to draw it to your attention where required by law. Continued use after an effective update is subject to applicable law and any consent the law requires.",
          "Questions about these Terms: help@thescenes.app. The operator’s legal identity, notice address, governing law, and dispute process remain owner-confirmation and legal-review items.",
        ],
      },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy Notice",
    summary:
      "What information The Scenes handles to provide accounts, learning, communities, safety and support—and what remains unverified about deployment operations.",
    sections: [
      {
        id: "information",
        title: "1. Information we handle",
        paragraphs: [
          "Depending on how you use The Scenes, the application may handle the information below. The exact data available can vary between local preview and a connected deployment.",
        ],
        bullets: [
          "Account and profile information: email address, display name, handle, optional headline, bio, location and profile images.",
          "Service activity: community memberships, course enrolments, lesson completions, posts, comments, event RSVPs, notifications and notification preferences.",
          "Support messages: the subject, message, category, page path, guest/member status, a pseudonymous account reference when signed in, timestamp and request reference. Do not include passwords, recovery links, payment data or sensitive personal information in feedback.",
          "Technical and security information: authentication/session data, request identifiers, rate-limit and security signals, and operational logs. The exact hosting-provider log fields and retention periods require operator confirmation.",
          "Information stored in your browser: onboarding selections can be stored in local storage; an unfinished post draft can be stored in session storage. Authentication uses server-managed, HTTP-only cookies in connected mode. Optional browser push requires a browser permission and subscription.",
        ],
      },
      {
        id: "uses",
        title: "2. How information is used",
        paragraphs: ["The application uses information to:"],
        bullets: [
          "create and secure accounts, authenticate you, and maintain your session",
          "show public profiles, communities and learning content, and provide membership and learning-progress features",
          "store content and activity you choose to submit, operate events and notifications, and apply your preferences",
          "receive support feedback, prevent duplicate submissions, apply rate limits and investigate service failures or abuse",
          "meet legal obligations and protect the Service, users and the operator where necessary",
        ],
      },
      {
        id: "visibility",
        title: "3. Public content and your choices",
        paragraphs: [
          "Your public profile fields and content submitted to a public community may be visible to people who visit the Service. Information in private communities is intended to be limited by access controls, but people who can see it may copy or share it. Avoid publishing confidential, financial, health or other sensitive information.",
          "You can edit profile details, change account credentials, manage notification preferences, manage browser push where enabled, and request an account-data export in Settings. Account deletion is not currently an automated self-service feature; see Account deletion.",
        ],
      },
      {
        id: "cookies",
        title: "4. Cookies, browser storage and analytics",
        paragraphs: [
          "Connected sign-in uses HTTP-only cookies to maintain authentication sessions. The browser also stores the onboarding selections described above; these are not authentication credentials. Post drafts are kept in session storage by the browser for the draft workflow.",
          "A review of the application source found no first-party advertising or analytics tags. During a live-site inspection on 8 December 2026, the public site attempted to load a Cloudflare Insights beacon, but the browser blocked the request under the site's Content Security Policy. This does not establish whether edge-level analytics or logging is enabled or what data it processes. The operator must confirm production cookies, edge/security logs, enabled integrations and any consent obligations before publishing this Notice. The application does not currently show a cookie-preference control.",
        ],
      },
      {
        id: "sharing",
        title: "5. Service providers and sharing",
        paragraphs: [
          "To operate connected features, information may be processed by service providers configured for the deployment. The codebase includes Supabase for authentication and application data, Cloudflare for hosting and profile-image object storage, and a server-side GitHub Issues adapter for feedback when that provider is configured. A memory-backed feedback path is also used in some environments. External resources you open are governed by their providers’ practices.",
          "We do not include feedback passwords, cookies, tokens, email addresses or protected content in the GitHub feedback issue created by the application. The feedback message itself is sent to the configured feedback provider. The operator must confirm which providers and regions are active in the public deployment and their current contractual/privacy terms.",
          "We do not sell personal information as a feature of the application. Information may be disclosed where required by law or when reasonably necessary to protect people, rights, security or the Service. No public processor list, international transfer assessment or data-processing contact has been confirmed in the project materials.",
        ],
      },
      {
        id: "retention",
        title: "6. Retention and security",
        paragraphs: [
          "Information is retained as needed to provide the Service, maintain security and records, resolve requests, and comply with applicable obligations. The repository does not establish a complete, approved retention schedule or deletion timetable. Do not infer a fixed deletion period from this notice.",
          "The application uses access controls, server-side authentication and security measures, but no internet service can guarantee absolute security. The operator should confirm backup, log, support-ticket and provider retention behavior before publication.",
        ],
      },
      {
        id: "rights",
        title: "7. Your privacy choices and requests",
        paragraphs: [
          "Depending on where you live, privacy law may give you rights to access, correct, export, delete, restrict or object to certain processing, or to complain to a regulator. Available rights and exceptions depend on the law that applies. Use Settings for the available profile and export controls, or email help@thescenes.app for a privacy request. We may need to verify the request before acting.",
          "There is no designated privacy officer, operator mailing address, confirmed legal entity, or approved response-time commitment in the materials available for this implementation. Those details and applicable legal bases must be confirmed by the operator and qualified counsel.",
        ],
      },
      {
        id: "updates-contact",
        title: "8. Updates and contact",
        paragraphs: [
          "We may update this Notice as the Service or applicable requirements change. The operator should publish an effective date and communicate material changes in a manner required by applicable law.",
          "Privacy questions and requests: help@thescenes.app. This contact route is an email address only; a formal privacy-request process and service-level commitment have not been verified.",
        ],
      },
    ],
  },
  {
    slug: "community-guidelines",
    title: "Community Guidelines",
    summary:
      "Standards for posts, comments, profiles, courses and other contributions in The Scenes communities.",
    sections: [
      {
        id: "purpose",
        title: "1. Make room for useful learning",
        paragraphs: [
          "The Scenes is for sharing knowledge, learning with others and building focused communities. Treat people with respect, discuss ideas in good faith, and help make participation useful and safe for people with different backgrounds and experience.",
        ],
      },
      {
        id: "respect",
        title: "2. Respect people",
        paragraphs: ["Do not use the Service to:"],
        bullets: [
          "threaten, harass, bully, stalk, shame or encourage violence against a person",
          "target people with hateful or dehumanizing abuse based on personal characteristics",
          "share intimate images, sexual exploitation, child sexual abuse material, or sexual content involving a minor",
          "impersonate someone, mislead people about your identity or qualifications, or publish another person’s private information without permission",
          "repeatedly contact someone after they have asked you to stop",
        ],
      },
      {
        id: "honesty-and-safety",
        title: "3. Be honest and keep the space safe",
        paragraphs: ["Do not post or promote:"],
        bullets: [
          "scams, phishing, malware, spam, deceptive offers or fabricated endorsements",
          "instructions or services intended to facilitate illegal activity or serious harm",
          "content that infringes copyright, trademark, privacy, publicity or other rights",
          "false or misleading claims about a course, credential, result, product or safety-critical advice",
          "content that is unrelated in a way that disrupts a community’s stated purpose",
        ],
      },
      {
        id: "content-and-privacy",
        title: "4. Share responsibly",
        paragraphs: [
          "Only share material you have the right to use. Credit sources where appropriate. Do not upload secrets, passwords, recovery links, financial account details, private messages or information that someone else expects to remain confidential. Public content may be copied or indexed outside your control.",
          "If you teach or offer advice, describe its scope honestly. The Scenes does not verify every member, course, statement, credential or outcome, and learning content is not a substitute for professional advice where that matters.",
        ],
      },
      {
        id: "enforcement",
        title: "5. How concerns may be handled",
        paragraphs: [
          "The Scenes may restrict access or remove content when appropriate and technically available. A community owner may also manage their own space. Enforcement is based on the information available and applicable requirements; we cannot promise to detect or act on every violation or within a set time.",
          "In-product reporting and appeals are not currently available as complete workflows. To raise a concern, email help@thescenes.app with the relevant page or content URL, a clear description and any context needed to understand it. Do not send passwords, recovery links or unnecessary sensitive information. See Reporting & moderation for details.",
        ],
      },
      {
        id: "contact",
        title: "6. Contact",
        paragraphs: [
          "Questions about these Guidelines: help@thescenes.app. These Guidelines supplement the Terms of Service and may be updated as safety tools and practices evolve.",
        ],
      },
    ],
  },
  {
    slug: "reporting-and-moderation",
    title: "Reporting & Moderation",
    summary:
      "How to contact The Scenes about a safety, content or account concern—and what reporting and review tools are not yet available.",
    sections: [
      {
        id: "current-status",
        title: "1. Current status",
        paragraphs: [
          "The current application has community posts, comments and member-facing community features, but it does not provide a complete in-product report button, moderation queue, case tracking or appeals workflow. Do not assume that a report submitted through another feature reaches a dedicated moderation team.",
          "The feedback form is a general support channel. Its delivery can depend on deployment configuration; the application does not present it as an emergency service or guarantee a response time. A report is not confirmed until you receive an acknowledgment from the channel you used.",
        ],
      },
      {
        id: "send-a-report",
        title: "2. How to raise a concern",
        paragraphs: [
          "Email help@thescenes.app. Use a subject such as “Safety report” or “Copyright notice”. Include the URL of the relevant profile, post, comment, course or event; describe what happened and why it concerns you; and tell us whether there is an immediate safety risk. Share only information needed to understand the issue.",
          "If you are reporting content involving a child or an immediate threat, do not attach or redistribute illegal or intimate material. Contact local emergency services or the relevant authority if someone is in immediate danger. Email is not monitored as an emergency-response channel.",
        ],
      },
      {
        id: "review-and-action",
        title: "3. Review and possible action",
        paragraphs: [
          "A report may be reviewed by the operator or a community owner, depending on the issue and the controls available. Possible steps may include requesting clarification, restricting access, removing content, or taking account action where lawful and technically possible. We do not promise a particular outcome, investigation method or response time.",
          "The product does not currently provide a formal appeal form, status tracker, published escalation path, or a guaranteed independent review. If you disagree with an action, reply to the support conversation and include the relevant URL and a concise explanation; this is a request for reconsideration, not a formal appeal process.",
        ],
      },
      {
        id: "copyright",
        title: "4. Copyright concerns",
        paragraphs: [
          "For a copyright complaint, identify the work you own or are authorized to represent, the allegedly infringing material and its location, your relationship to the rights holder, and a way to contact you. A formal statutory notice may require additional statements or a mailing address. The Scenes has not confirmed a designated statutory agent or a complete counter-notice procedure; see Copyright for the current contact route and legal-review caveat.",
        ],
      },
      {
        id: "privacy-contact",
        title: "5. Privacy and personal information",
        paragraphs: [
          "If a concern includes personal information, send only the minimum detail necessary. Do not put passwords, sign-in codes, recovery links, payment details or highly sensitive personal information in a general feedback message. For an account or privacy request, write to help@thescenes.app and label the subject clearly.",
        ],
      },
    ],
  },
  {
    slug: "account-deletion",
    title: "Account Deletion",
    summary:
      "How to request account deletion today, what the product can currently confirm, and what still requires an operational process.",
    sections: [
      {
        id: "current-process",
        title: "1. There is no self-service deletion control",
        paragraphs: [
          "The current Settings page supports account-data export and credential/session management, but does not include an account deletion action. Account deletion is therefore request-only and is not an automated workflow in the product.",
          "To request deletion, email help@thescenes.app from the email address associated with the account. Use the subject “Account deletion request” and include your profile handle if you know it. Do not email your password, a confirmation code or a recovery link. If you cannot access the account email, explain that in the request; we may ask for proportionate information to verify control of the account.",
        ],
      },
      {
        id: "what-happens",
        title: "2. What happens after a request",
        paragraphs: [
          "The support address is a contact route, not a deletion tool. The current code does not establish an approved identity-verification, operator handoff, deletion execution, confirmation or response-time procedure. Sending a request does not by itself delete or deactivate an account. The operator must confirm receipt and what action can be taken.",
          "Some account data is linked to learning records, community activity, public content, security records and other users’ records. Database relationships do not all cascade on deletion. The application cannot currently promise that every post, comment, membership, learning record, backup, log or externally copied item will be erased, anonymized or retained for a specific period.",
        ],
      },
      {
        id: "before-you-request",
        title: "3. Before you request deletion",
        paragraphs: [
          "You can export available account data from Settings before contacting support. Signing out or deleting browser data only affects that browser session or local storage; it does not delete a connected server account. Public content or copies made by other people may remain outside The Scenes even if the operator later removes content from the Service.",
          "Applicable privacy laws may provide deletion rights subject to legal exceptions. Requests are assessed under the law that applies to you. No completion time is promised in this notice because an operational deletion process and timeline have not been verified.",
        ],
      },
      {
        id: "contact",
        title: "4. Contact and owner action required",
        paragraphs: [
          "Email help@thescenes.app. Before this page is treated as a final deletion policy, the operator must approve a secure verification process, define what data can be deleted or retained, implement and test the required actions across account data, content, object storage, providers and backups, and publish an accurate confirmation and timing process.",
        ],
      },
    ],
  },
  {
    slug: "copyright",
    title: "Copyright",
    summary:
      "Respect for creative work, user responsibility and a current email route for copyright concerns.",
    sections: [
      {
        id: "ownership",
        title: "1. Rights in content",
        paragraphs: [
          "Creators retain rights they hold in content they submit, subject to the limited permission needed to operate the Service under the Terms of Service. Do not publish content unless you own it, have permission, or have another valid legal basis to use it. A public profile or post is not a transfer of copyright.",
        ],
      },
      {
        id: "report",
        title: "2. Contact us about alleged infringement",
        paragraphs: [
          "If you believe content on The Scenes infringes a work you own or are authorized to represent, email help@thescenes.app with the subject “Copyright notice”. Include enough information for us to locate and assess the material:",
        ],
        bullets: [
          "your name and a reliable way to contact you",
          "a description of the copyrighted work, or an authorized representative’s relationship to it",
          "the URL or other location of the material you believe infringes the work",
          "an explanation of your good-faith belief that the use is not authorized by the rights holder, its agent or law",
          "any additional statement or signature required by the law under which you are making the request",
        ],
      },
      {
        id: "review",
        title: "3. Review and response",
        paragraphs: [
          "Please provide accurate information and include only details necessary to assess the concern. We may ask for clarification or take action where appropriate and legally permitted. Sending an email does not guarantee removal, a response by a particular date, or a particular outcome. Do not make knowingly false claims.",
          "The Scenes does not currently publish a designated statutory copyright agent, mailing address, registered-agent details, or a complete counter-notice and repeat-infringer procedure. This email route is a general contact path; it is not a representation that all statutory notice requirements are satisfied. The operator must obtain legal advice and complete any required designation and process before relying on this page as a formal notice policy.",
        ],
      },
      {
        id: "contact",
        title: "4. Contact",
        paragraphs: ["Copyright contact: help@thescenes.app."],
      },
    ],
  },
  {
    slug: "creator-terms",
    title: "Creator Terms",
    summary:
      "Creator monetization is not available. These terms are not in effect and do not authorize paid offers, checkout or payouts.",
    status: "not-in-effect",
    sections: [
      {
        id: "not-in-effect",
        title: "Not in effect",
        paragraphs: [
          "The Scenes has not launched creator monetization. Checkout, paid subscriptions, marketplace sales, payment processing, revenue shares and creator payouts are not currently available. No commercial relationship, payment entitlement or payout obligation is created by viewing this page, creating a creator account, publishing a community or using the creator workspace.",
          "This page is provided for clarity only. It is not a contract and must not be accepted as creator or payment terms. The Terms of Service and Community Guidelines continue to apply to current use of the Service.",
        ],
      },
      {
        id: "future-terms",
        title: "Before monetization launches",
        paragraphs: [
          "Before any paid creator feature is enabled, The Scenes must publish separate creator terms that explain eligibility and verification, fees and revenue calculations, taxes, payout timing and methods, refunds, disputes, chargebacks, content and customer obligations, account suspension, termination and applicable-law arrangements. Users will need to review and accept those terms where required before using paid features.",
          "Do not accept payment on behalf of The Scenes through this site or rely on an earnings, referral or commerce screen as evidence that payments or payouts are enabled. For questions about the product roadmap, contact help@thescenes.app.",
        ],
      },
    ],
  },
] as const;

export function getLegalDocument(slug: string): LegalDocument | undefined {
  return legalDocuments.find((document) => document.slug === slug);
}

export function getLegalHead(slug: string) {
  const document = getLegalDocument(slug);
  return {
    meta: [
      { title: document ? `${document.title} — The Scenes` : "Legal — The Scenes" },
      {
        name: "description",
        content: document?.summary ?? "The Scenes legal information and policies.",
      },
      { name: "robots", content: "index,follow" },
    ],
  };
}
