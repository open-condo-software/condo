const SMS_AFTER_TICKET_CREATION = 'sms-after-ticket-creation'
const REFETCH_TICKETS_INTERVAL_IN_SECONDS = 'refetch-tickets-interval-in-seconds'
const SEND_SUBMIT_METER_READINGS_PUSH_NOTIFICATIONS_TASK = 'send-submit-meter-readings-push-notifications-task'
const SEND_METER_VERIFICATION_DATE_REMINDER_TASK = 'send-verification-date-reminder-task'
const SEND_BILLING_RECEIPTS_NOTIFICATIONS_TASK = 'send-billing-receipts-notifications-task'
const BILLING_RECEIPT_SERVICE_CATEGORIES = 'billing-receipt-service-categories'
const TICKET_IMPORT = 'ticket-import'
const PAYMENT_LINK = 'payment-link'
const MAX_COUNT_COMPLETED_TICKET_TO_CLOSE_FOR_ORGANIZATION_TASK = 'max-count-completed-ticket-to-close-for-organization-task'
const HUAWEI_SILENT_DATA_PUSH_ENABLED = 'huawei-silent-data-push-enabled'
const PROPERTY_BANK_ACCOUNT = 'property-bank-account'
const PROPERTY_REPORT_DELETE_ENTITIES = 'property-report-delete-entities'
const SERVICE_PROVIDER_PROFILE = 'service-provider-profile'
const DISABLE_DISCOVER_SERVICE_CONSUMERS = 'disable-discover-service-consumers'
const TICKET_SUBMITTING_FORM_RESIDENT_MOBILE_APP = 'ticket-submitting-from-resident-mobile-app'
const BIGGER_LIMIT_FOR_IMPORT = 'bigger-limit-for-import'
const SEND_BILLING_RECEIPTS_ON_PAYDAY_REMAINDER_TASK = 'send-billing-receipts-on-payday-remainder-task'
const CAPTCHA_CHECK_ENABLED = 'captcha-check-enabled'
const SEND_DAILY_STATISTICS_TASK = 'send-daily-statistics-task'
const RETENTION_LOOPS_ENABLED = 'retention-loops-enabled'
const SERVICE_PROBLEMS_ALERT = 'service-problems-alert'
const TICKET_AUTO_ASSIGNMENT_MANAGEMENT = 'ticket-auto-assignment-management'
const POLL_TICKET_COMMENTS = 'poll-ticket-comments'
const SNOWFLAKES_SETTINGS = 'snowflakes-settings'
const USER_WHITE_LIST_FOR_FIND_ORGANIZATIONS_BY_TIN = 'user-white-list-for-find-organizations-by-tin'
const METER_REPORTING_PERIOD_STRICT_RULE = 'meter-reporting-period-strict-rule'
const CHECK_TLS_CLIENT_CERT = 'check-tls-client-cert-config'
const ADD_SECTION_FLOOR = 'add-section-floor'
const TICKET_NOTIFICATIONS_USER_CACHE = 'ticket-notifications-user-cache'
const TICKET_NOTIFICATIONS_EXCLUDED_ORGANIZATIONS = 'ticket-notifications-excluded-organizations'
const HIDE_ORGANIZATION_REQUESTS = 'hide-organization-requests'
const SKIP_SEARCH_ORGANIZATION_BY_TIN = 'skip-search-organization-by-tin'
const ANALYTICS_RESIDENT_IN_CONTACT_PAGE = 'analytics-resident-in-contact-page'
const SKIP_DAILY_TICKET_LIMIT = 'skip-daily-ticket-limit'
const SKIP_DAILY_SAME_TICKET_LIMIT = 'skip-daily-same-ticket-limit'
const SUPERVISED_TICKET_SOURCE = 'supervised-ticket-source'
const UI_AI_GENERATE_NEWS_BY_INCIDENT = 'ui-ai-generation-news-by-incident'
const UI_AI_REWRITE_TICKET_COMMENT = 'ui-ai-ticket-rewrite-comment'
const UI_AI_REWRITE_TEXT = 'ui-ai-rewrite-text'
const UI_AI_REWRITE_NEWS_TEXT = 'ui-ai-news-rewrite-text'
const UI_AI_REWRITE_INCIDENT_TEXT_FOR_RESIDENT = 'ui-ai-rewrite-incident-text-for-resident'
const UI_AI_CHAT_WITH_CONDO = 'ui-ai-chat-with-condo'
const UI_AI_CHAT_WITH_CONDO_AUTO_OPEN = 'ui-ai-chat-with-condo-auto-open'
const UI_AI_COWORK = 'ui-ai-cowork'
const UI_AI_COWORK_SKILLS = 'ui-ai-cowork-skills'
const UI_AI_COWORK_SETTINGS = 'ui-ai-cowork-settings'
const UI_NEWS_MARKDOWN = 'ui-news-markdown'
const CHAT_WITH_CONDO_BUTTON_CONFIG = 'chat-with-condo-button-config'
const CHAT_WITH_CONDO_ATTACHMENTS_CONFIG = 'chat-with-condo-attachments-config'
const ORGANIZATION_DOCUMENTS = 'organization-documents'
const AI_STREAMING = 'ai-streaming'
const SUBSCRIPTIONS = 'subscriptions'
const ACTIVE_BANKING_SUBSCRIPTION_PLAN_ID = 'active-banking-subscription-plan-id'
const TICKET_OBSERVERS = 'ticket-observers'
const AUTO_ASSIGN_ALL_TICKETS = 'auto-assign-all-tickets'
const DEFAULT_TRIAL_SUBSCRIPTION_PLAN_ID = 'default-trial-subscription-plan-id'
const SUBSCRIPTION_SUSPEND_EXCLUDED_B2B_APP_IDS = 'subscription-suspend-excluded-b2b-app-ids'
const SUBSCRIPTION_PAYMENT_MODAL = 'subscription-payment-modal'
const TWO_FACTOR_SETTING = 'two-factor-setting'
const NEWS_ITEM_FILES = 'news-item-files'
const NEWS_ITEM_FILES_MINIAPPS = 'news-item-files-miniapps'
const NEWS_ITEM_FILE_PUBLISHING_TIMEOUT_BY_NEWS_ITEM = 'news-item-file-publishing-timeout-by-news-item'
const CUSTOM_TOUR_STEPS = 'custom-tour-steps'
const UI_LEGAL_INFO = 'ui-legal-info'
const UI_HIDE_USER_LINKS = 'ui-hide-user-links'
const UI_HIDE_LAYOUT_HEADER = 'ui-hide-layout-header'
const UI_HIDE_LAYOUT_SIDE_MENU = 'ui-hide-layout-sideMenu'
const UI_HIDE_PAID_FEATURES = 'ui-hide-paid-features'
const UI_BILLING_SPP_COMBINED_PAGE = 'ui-billing-spp-combined-page'
const TICKET_STATUS_COUNTERS_LIMIT = 'ticket-status-counters-limit'

module.exports = {
    SMS_AFTER_TICKET_CREATION,
    REFETCH_TICKETS_INTERVAL_IN_SECONDS,
    SEND_SUBMIT_METER_READINGS_PUSH_NOTIFICATIONS_TASK,
    SEND_METER_VERIFICATION_DATE_REMINDER_TASK,
    SEND_BILLING_RECEIPTS_NOTIFICATIONS_TASK,
    BILLING_RECEIPT_SERVICE_CATEGORIES,
    TICKET_IMPORT,
    PAYMENT_LINK,
    MAX_COUNT_COMPLETED_TICKET_TO_CLOSE_FOR_ORGANIZATION_TASK,
    HUAWEI_SILENT_DATA_PUSH_ENABLED,
    PROPERTY_BANK_ACCOUNT,
    PROPERTY_REPORT_DELETE_ENTITIES,
    SERVICE_PROVIDER_PROFILE,
    DISABLE_DISCOVER_SERVICE_CONSUMERS,
    TICKET_SUBMITTING_FORM_RESIDENT_MOBILE_APP,
    BIGGER_LIMIT_FOR_IMPORT,
    SEND_BILLING_RECEIPTS_ON_PAYDAY_REMAINDER_TASK,
    CAPTCHA_CHECK_ENABLED,
    RETENTION_LOOPS_ENABLED,
    SEND_DAILY_STATISTICS_TASK,
    SERVICE_PROBLEMS_ALERT,
    TICKET_AUTO_ASSIGNMENT_MANAGEMENT,
    POLL_TICKET_COMMENTS,
    SNOWFLAKES_SETTINGS,
    USER_WHITE_LIST_FOR_FIND_ORGANIZATIONS_BY_TIN,
    METER_REPORTING_PERIOD_STRICT_RULE,
    SUBSCRIPTIONS,
    CHECK_TLS_CLIENT_CERT,
    ADD_SECTION_FLOOR,
    TICKET_NOTIFICATIONS_USER_CACHE,
    TICKET_NOTIFICATIONS_EXCLUDED_ORGANIZATIONS,
    HIDE_ORGANIZATION_REQUESTS,
    SKIP_SEARCH_ORGANIZATION_BY_TIN,
    ANALYTICS_RESIDENT_IN_CONTACT_PAGE,
    SKIP_DAILY_TICKET_LIMIT,
    SKIP_DAILY_SAME_TICKET_LIMIT,
    SUPERVISED_TICKET_SOURCE,
    UI_AI_GENERATE_NEWS_BY_INCIDENT,
    UI_AI_REWRITE_TICKET_COMMENT,
    UI_AI_REWRITE_TEXT,
    UI_AI_REWRITE_NEWS_TEXT,
    UI_AI_REWRITE_INCIDENT_TEXT_FOR_RESIDENT,
    UI_AI_CHAT_WITH_CONDO,
    UI_AI_CHAT_WITH_CONDO_AUTO_OPEN,
    UI_AI_COWORK,
    UI_AI_COWORK_SKILLS,
    UI_AI_COWORK_SETTINGS,
    UI_NEWS_MARKDOWN,
    ACTIVE_BANKING_SUBSCRIPTION_PLAN_ID,
    TICKET_OBSERVERS,
    AUTO_ASSIGN_ALL_TICKETS,
    DEFAULT_TRIAL_SUBSCRIPTION_PLAN_ID,
    SUBSCRIPTION_SUSPEND_EXCLUDED_B2B_APP_IDS,
    SUBSCRIPTION_PAYMENT_MODAL,
    TWO_FACTOR_SETTING,
    CHAT_WITH_CONDO_BUTTON_CONFIG,
    CHAT_WITH_CONDO_ATTACHMENTS_CONFIG,
    AI_STREAMING,
    NEWS_ITEM_FILES,
    NEWS_ITEM_FILES_MINIAPPS,
    NEWS_ITEM_FILE_PUBLISHING_TIMEOUT_BY_NEWS_ITEM,
    CUSTOM_TOUR_STEPS,
    UI_LEGAL_INFO,
    UI_HIDE_USER_LINKS,
    UI_HIDE_LAYOUT_HEADER,
    UI_HIDE_LAYOUT_SIDE_MENU,
    UI_HIDE_PAID_FEATURES,
    UI_BILLING_SPP_COMBINED_PAGE,
    TICKET_STATUS_COUNTERS_LIMIT,
    ORGANIZATION_DOCUMENTS,
}
