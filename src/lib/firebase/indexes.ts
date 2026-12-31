export const FIRESTORE_INDEXES = [
  { collection: "members", fields: [{ field: "email", order: "ASCENDING" }] },
  { collection: "members", fields: [{ field: "userId", order: "ASCENDING" }] },
  { collection: "members", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "members", fields: [{ field: "fiscalCode", order: "ASCENDING" }] },
  { collection: "members", fields: [{ field: "birthDate", order: "ASCENDING" }] },
  { collection: "members", fields: [{ field: "status", order: "ASCENDING" }, { field: "createdAt", order: "DESCENDING" }] },

  { collection: "medical_certificates", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "medical_certificates", fields: [{ field: "expiresOn", order: "ASCENDING" }] },
  { collection: "medical_certificates", fields: [{ field: "reviewStatus", order: "ASCENDING" }] },
  { collection: "medical_certificates", fields: [{ field: "memberId", order: "ASCENDING" }, { field: "expiresOn", order: "ASCENDING" }] },

  { collection: "member_documents", fields: [{ field: "memberId", order: "ASCENDING" }] },

  { collection: "memberships", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "memberships", fields: [{ field: "seasonYear", order: "ASCENDING" }] },
  { collection: "memberships", fields: [{ field: "validUntil", order: "ASCENDING" }] },
  { collection: "memberships", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "memberships", fields: [{ field: "memberId", order: "ASCENDING" }, { field: "seasonYear", order: "ASCENDING" }] },

  { collection: "payments", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "payments", fields: [{ field: "targetId", order: "ASCENDING" }] },
  { collection: "payments", fields: [{ field: "paidOn", order: "ASCENDING" }] },
  { collection: "payments", fields: [{ field: "memberId", order: "ASCENDING" }, { field: "paidOn", order: "DESCENDING" }] },

  { collection: "garments", fields: [{ field: "slug", order: "ASCENDING" }] },
  { collection: "garments", fields: [{ field: "active", order: "ASCENDING" }, { field: "sortOrder", order: "ASCENDING" }] },

  { collection: "garment_variants", fields: [{ field: "garmentId", order: "ASCENDING" }] },

  { collection: "order_campaigns", fields: [{ field: "slug", order: "ASCENDING" }] },
  { collection: "order_campaigns", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "order_campaigns", fields: [{ field: "closesAt", order: "ASCENDING" }] },
  { collection: "order_campaigns", fields: [{ field: "status", order: "ASCENDING" }, { field: "closesAt", order: "ASCENDING" }] },

  { collection: "campaign_items", fields: [{ field: "campaignId", order: "ASCENDING" }] },
  { collection: "campaign_items", fields: [{ field: "garmentId", order: "ASCENDING" }] },

  { collection: "clothing_orders", fields: [{ field: "campaignId", order: "ASCENDING" }] },
  { collection: "clothing_orders", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "clothing_orders", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "clothing_orders", fields: [{ field: "orderNumber", order: "ASCENDING" }] },
  { collection: "clothing_orders", fields: [{ field: "campaignId", order: "ASCENDING" }, { field: "memberId", order: "ASCENDING" }] },

  { collection: "order_items", fields: [{ field: "orderId", order: "ASCENDING" }] },

  { collection: "events", fields: [{ field: "slug", order: "ASCENDING" }] },
  { collection: "events", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "events", fields: [{ field: "seriesId", order: "ASCENDING" }] },
  { collection: "events", fields: [{ field: "startAt", order: "ASCENDING" }] },
  { collection: "events", fields: [{ field: "status", order: "ASCENDING" }, { field: "startAt", order: "ASCENDING" }] },

  { collection: "event_registrations", fields: [{ field: "eventId", order: "ASCENDING" }] },
  { collection: "event_registrations", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "event_registrations", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "event_registrations", fields: [{ field: "eventId", order: "ASCENDING" }, { field: "status", order: "ASCENDING" }] },
  { collection: "event_registrations", fields: [{ field: "memberId", order: "ASCENDING" }, { field: "status", order: "ASCENDING" }] },

  { collection: "enrollment_forms", fields: [{ field: "slug", order: "ASCENDING" }] },
  { collection: "enrollment_submissions", fields: [{ field: "formId", order: "ASCENDING" }] },
  { collection: "enrollment_submissions", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "enrollment_submissions", fields: [{ field: "createdAt", order: "DESCENDING" }] },
  { collection: "consent_logs", fields: [{ field: "memberId", order: "ASCENDING" }] },
  { collection: "consent_logs", fields: [{ field: "submissionId", order: "ASCENDING" }] },

  { collection: "news_posts", fields: [{ field: "slug", order: "ASCENDING" }] },
  { collection: "news_posts", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "news_posts", fields: [{ field: "publishedAt", order: "DESCENDING" }] },
  { collection: "news_posts", fields: [{ field: "status", order: "ASCENDING" }, { field: "publishedAt", order: "DESCENDING" }] },

  { collection: "site_pages", fields: [{ field: "slug", order: "ASCENDING" }] },

  { collection: "sponsors", fields: [{ field: "active", order: "ASCENDING" }, { field: "sortOrder", order: "ASCENDING" }] },

  { collection: "contact_messages", fields: [{ field: "status", order: "ASCENDING" }] },

  { collection: "meeting_minutes", fields: [{ field: "date", order: "DESCENDING" }] },

  { collection: "messages", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "messages", fields: [{ field: "scheduledAt", order: "ASCENDING" }] },

  { collection: "message_deliveries", fields: [{ field: "messageId", order: "ASCENDING" }] },
  { collection: "message_deliveries", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "message_deliveries", fields: [{ field: "channel", order: "ASCENDING" }] },

  { collection: "mailing_subscribers", fields: [{ field: "email", order: "ASCENDING" }] },
  { collection: "mailing_subscribers", fields: [{ field: "status", order: "ASCENDING" }] },
  { collection: "mailing_subscribers", fields: [{ field: "token", order: "ASCENDING" }] },

  { collection: "telegram_links", fields: [{ field: "userId", order: "ASCENDING" }] },
  { collection: "telegram_links", fields: [{ field: "linkCode", order: "ASCENDING" }] },

  { collection: "push_subscriptions", fields: [{ field: "userId", order: "ASCENDING" }] },
  { collection: "push_subscriptions", fields: [{ field: "active", order: "ASCENDING" }] },

  { collection: "notifications", fields: [{ field: "userId", order: "ASCENDING" }] },
  { collection: "notifications", fields: [{ field: "createdAt", order: "DESCENDING" }] },
  { collection: "notifications", fields: [{ field: "userId", order: "ASCENDING" }, { field: "createdAt", order: "DESCENDING" }] },

  { collection: "reminder_dispatches", fields: [{ field: "ruleKey", order: "ASCENDING" }] },
  { collection: "reminder_dispatches", fields: [{ field: "entityId", order: "ASCENDING" }] },
  { collection: "reminder_dispatches", fields: [{ field: "ruleKey", order: "ASCENDING" }, { field: "dueKey", order: "ASCENDING" }] },

  { collection: "import_batches", fields: [{ field: "createdAt", order: "DESCENDING" }] },

  { collection: "audit_log", fields: [{ field: "createdAt", order: "DESCENDING" }] },
  { collection: "audit_log", fields: [{ field: "actorUserId", order: "ASCENDING" }, { field: "createdAt", order: "DESCENDING" }] },
  { collection: "audit_log", fields: [{ field: "entityType", order: "ASCENDING" }, { field: "entityId", order: "ASCENDING" }] },
] as const;

export const COLLECTIONS = {
  settings: "settings",
  roles: "roles",
  rolePermissions: "role_permissions",
  userRoles: "user_roles",
  operatorInvites: "operator_invites",
  members: "members",
  medicalCertificates: "medical_certificates",
  memberDocuments: "member_documents",
  membershipTypes: "membership_types",
  memberships: "memberships",
  payments: "payments",
  expenses: "expenses",
  suppliers: "suppliers",
  reimbursements: "reimbursements",
  receiptClaims: "receipt_claims",
  garments: "garments",
  garmentVariants: "garment_variants",
  orderCampaigns: "order_campaigns",
  campaignItems: "campaign_items",
  clothingOrders: "clothing_orders",
  orderItems: "order_items",
  events: "events",
  eventRegistrations: "event_registrations",
  enrollmentForms: "enrollment_forms",
  enrollmentSubmissions: "enrollment_submissions",
  consentLogs: "consent_logs",
  newsPosts: "news_posts",
  sitePages: "site_pages",
  sponsors: "sponsors",
  contactMessages: "contact_messages",
  meetingMinutes: "meeting_minutes",
  messages: "messages",
  messageDeliveries: "message_deliveries",
  communicationTemplates: "communication_templates",
  communicationImages: "communication_images",
  communicationAttachments: "communication_attachments",
  audienceSegments: "audience_segments",
  mailingSubscribers: "mailing_subscribers",
  telegramLinks: "telegram_links",
  pushSubscriptions: "push_subscriptions",
  notifications: "notifications",
  reminderDispatches: "reminder_dispatches",
  importBatches: "import_batches",
  rateLimits: "rate_limits",
  auditLog: "audit_log",
  users: "users",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];