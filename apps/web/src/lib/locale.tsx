"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useBrowserReady } from "./use-browser-ready";

export type Locale = "en" | "hi";
type MessageKey = keyof typeof messages.en;

const messages = {
  en: {
    showPassword: "Show password", hidePassword: "Hide password",
    enterEmailInPopup: "Enter your account email in the Email field below.",
    resetLinkSent: "If an account exists for that email, a reset link has been sent.", close: "Close",
    workspace: "Workspace", upload: "Data upload", library: "Dashboard library", reports: "Reports",
    analystTools: "Analyst tools", workspaces: "Workspaces", settings: "Settings", language: "Language",
    english: "English", hindi: "हिन्दी", skip: "Skip to content", mainNavigation: "Main navigation",
    toolsTitle: "Analyst tools", toolsDescription: "Run safe queries, review saved query history, manage KPI alerts, and ask the local assistant for formula or SQL help.",
    signInTitle: "Sign in to use analyst tools", signInDescription: "Saved datasets, query history, and KPI alerts belong to your account.",
    sqlTitle: "SQL query editor", dataset: "Saved dataset", chooseDataset: "Choose a dataset", sqlLabel: "Read-only SQL query",
    runQuery: "Run query", runningQuery: "Running…", queryResults: "Query results", queryHistory: "Query history",
    noHistory: "No saved query history yet.", rows: "rows", ms: "ms", clearHistory: "Clear history", clearConfirm: "Clear all query history?",
    useQuery: "Load query", alertsTitle: "KPI targets and alerts", dashboard: "Saved dashboard", chooseDashboard: "Choose a dashboard",
    metric: "KPI", chooseMetric: "Choose a KPI", direction: "Alert when value is", above: "Above", below: "Below",
    threshold: "Threshold", target: "Target (optional)", frequency: "Check frequency", hourly: "Hourly", daily: "Daily", weekly: "Weekly",
    enabled: "Enable alert", saveAlert: "Save alert", updateAlert: "Update alert", savingAlert: "Saving alert…", updatingAlert: "Updating alert…",
    evaluatingAlert: "Checking…", loadingAlertHistory: "Loading history…", deletingAlert: "Deleting…", alertSaved: "Alert saved.", alertUpdated: "Alert updated.", alertDeleted: "Alert deleted.",
    evaluate: "Check now", alertHistory: "Alert history", loadingAlerts: "Loading alerts…",
    noAlerts: "No KPI alerts configured.", noMetrics: "This dashboard has no saved KPIs.", triggered: "Triggered", clear: "Clear", error: "Error",
    assistTitle: "AI formula helper", assistPrompt: "Describe the calculation you need", getSuggestion: "Suggest formula", thinking: "Thinking…",
    useSuggestion: "Use formula", explanation: "Explanation", formulaHelp: "Describe the result you want. Review and validate the suggested formula before adding it.",
    aiSqlTitle: "AI SQL helper", sqlHelp: "Describe the question you want to answer. Review the suggestion before running it.", insertQuery: "Use this query",
    latestEvaluation: "Latest KPI alert status", notEvaluated: "Not evaluated yet",
    notifyInApp: "In-app notification", notifyEmail: "Email notification",
    edit: "Edit", delete: "Delete", cancel: "Cancel", enabledState: "On", disabledState: "Off", viewHistory: "View history",
    dashboardWorkspaceTitle: "Dashboard workspace",
    dataUploadTitle: "Data upload", dataUploadDescription: "Import files, preview their data, and choose a theme for your dashboard.",
    libraryTitle: "Dashboard library", reportsTitle: "Reports", reportsDescription: "Turn calculated analytics into evidence-backed reports, then export them or schedule delivery.",
    workspacesTitle: "Workspaces", workspacesDescription: "Share dashboards and manage who can access them.", settingsTitle: "Settings", appearanceTitle: "Appearance",
    switchToLightMode: "Switch to light mode", switchToDarkMode: "Switch to dark mode", checkingService: "Checking service",
    serviceUnavailable: "Service unavailable", serviceLive: "Service live", checkServiceAgain: "Check service again",
    darkModeLabel: "Dark mode", themeSaveError: "Theme couldn’t be saved. Try again.",
    loadingAccessHistory: "Loading access history…", noShareAccess: "No access events yet.",
    selectFiles: "Select files", browseFiles: "Browse files", dropFiles: "Drop files here or browse.", fileLimits: "CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.",
    selectedFiles: "Selected files", readingUploading: "Reading or uploading", processing: "Processing", remove: "Remove", preview: "Preview", worksheet: "Worksheet",
    approvedVersion: "Dashboard generation will use the approved version.", saveDataset: "Save dataset", savedToAccount: "Dataset saved to your account.", signInSaveDatasets: "Sign in to save datasets",
    savedDatasets: "Saved datasets", loadingDatasets: "Loading datasets…", noSavedDatasets: "No saved datasets yet.", open: "Open", useSelectedFile: "Use selected file instead",
    saveDatasetProfile: "Save dataset profile", datasetProfileSaved: "Dataset profile saved.", compareDatasets: "Compare datasets with the assistant", additionalDatasets: "Additional datasets (up to 2)",
    generateDashboard: "Generate dashboard", dashboardThemes: "Dashboard themes", dashboardSource: "Dashboard source",
    dashboardSourceEmpty: "Select a file or open a saved dataset to generate a dashboard.",
    dashboardStorageError: "Could not open the dashboard. Check that browser storage is available and try again with a smaller dataset.",
    account: "Account", light: "Light", dark: "Dark", colorTheme: "Color theme", themeAccountSaved: "Theme choices are saved to your account.", themeBrowserSaved: "Your theme is saved in this browser.",
    newPassword: "New password", confirmPassword: "Confirm new password", resetPassword: "Reset password", cancelReset: "Cancel reset", signedInAs: "Signed in as", signOut: "Sign out", displayName: "Display name", saveDisplayName: "Save display name", activeSessions: "Active sessions", sessionHelp: "Enter your password to sign out of this browser and all other devices.", currentPassword: "Current password", signOutAll: "Sign out all devices", signInSyncHelp: "Sign in to sync your website theme, save private dashboards, and export PDF or HTML.", email: "Email", password: "Password", createAccount: "Create account", signIn: "Sign in", useExistingAccount: "Use an existing account", createAnAccount: "Create an account", forgotPassword: "Forgot password?", recoveryEmail: "Recovery email", sendResetLink: "Send reset link", workingAccount: "Working on your account request.",
    checkingSession: "Checking your session…", signInWorkspaces: "Sign in to create or join a workspace.", goSettings: "Go to account settings", yourWorkspaces: "Your workspaces", newWorkspaceName: "New workspace name", createWorkspace: "Create workspace", loadingWorkspaces: "Loading workspaces…", noWorkspaces: "You don’t have any workspaces yet.", workspaceName: "Workspace name", renameWorkspace: "Rename workspace", members: "Members", loadingMembers: "Loading members…", memberEmail: "Member email", memberRole: "Member role", addMember: "Add member", removeMember: "Remove member", sharedDashboards: "Shared dashboards", loadingDashboards: "Loading dashboards…", noSharedDashboards: "No dashboards have been shared here yet.", deleteSharedDashboard: "Delete shared dashboard", openSharedDashboard: "Open shared dashboard",
    savedToAccountHeading: "Saved to account", noSavedDashboards: "No saved dashboards yet.", searchDashboards: "Search dashboards", theme: "Theme", allThemes: "All themes", sortBy: "Sort by", name: "Name", rowCount: "Row count", noSavedAccountDashboards: "No dashboards saved to your account yet.", noDashboardMatches: "No dashboards match these filters.", deleteSavedDashboard: "Delete saved dashboard", openSavedDashboard: "Open saved dashboard", duplicate: "Duplicate", rename: "Rename", versionHistory: "Version history", restore: "Restore", savedVersions: "Saved versions", noEarlierVersions: "No earlier versions are available yet.", createShareLink: "Create share link", manageShares: "Manage shares", moreActions: "More actions", shareLinks: "Share links", accessHistory: "Access history", revokeLink: "Revoke link",
    roleAdmin: "Admin", roleEditor: "Editor", roleViewer: "Viewer",
    earlierBrowserDrafts: "Earlier browser drafts", temporaryDashboard: "Temporary guest dashboard", resumeGuest: "Resume guest dashboard", openWorkspace: "Open workspace", draftExpiry: "Earlier browser drafts expire 24 hours after your first visit with this update. Opening an earlier draft moves it into the current tab.", deleteDraft: "Delete draft", openDraft: "Open draft", earlierVersionsAvailable: "No earlier versions are available yet.",
    public: "public", private: "private", revoked: "revoked", expires: "expires", noExpiry: "no expiry", invited: "Invited", anyoneWithLink: "Anyone with the link", newLinkCopied: "New link copied", copyLinkNow: "copy it now; it is not stored in recoverable form", dashboardVisibility: "Dashboard visibility", sharePasswordPrompt: "Optional share password (leave empty for none)", expiryHoursPrompt: "Expiry in hours (blank means no expiry)", shareLinkCreatePrompt: "Create a public link? Choose Cancel for private.", editorPrompt: "Grant Editor access? Choose Cancel for Viewer.", invitedEmailPrompt: "Restrict to one invited email? Choose Cancel for any signed-in user with the link.", inviteEmail: "Invitee email",
    dashboardName: "Dashboard name", shareCopyError: "Could not create or copy the share link.",
    createReport: "Create an evidence-backed report", reportEvidenceHelp: "Select a saved dataset to calculate report findings.", reportCommentaryHelp: "Cite evidence IDs from the calculated findings.", reportType: "Report type", title: "Title", optionalReportTitle: "Optional report title", reviewFindings: "Review calculated findings", evidence: "Evidence", uncertaintyLimits: "Uncertainty and limitations (one per line)", customSections: "Custom report sections: evidence IDs, comma separated", allFindingsPlaceholder: "Leave empty to include all findings", aiCommentary: "Evidence-linked AI commentary (optional JSON)", previewReport: "Preview report", generating: "Generating…", generateSave: "Generate and save", scheduleEmail: "Schedule email delivery when saving", recipients: "Recipients (comma separated)", executive: "Executive", performance: "Performance", kpi: "KPI", trend: "Trend", anomaly: "Anomaly", forecast: "Forecast", custom: "Custom", reportPreview: "Report preview", printPdf: "Print / Save PDF", downloadHtml: "Download HTML", reportHistory: "Report history", openReport: "Open report", noReportHistory: "Sign in and generate a report to build report history.", scheduledDelivery: "Scheduled delivery", nextRun: "next run", notSentYet: "not sent yet", to: "To", deliveryFailed: "Delivery failed", removeSchedule: "Remove schedule",
    chooseSavedDataset: "Choose a saved dataset", calculatingFindings: "Calculating findings from the selected dataset…", loadingReportHistory: "Loading report history…", loadingScheduledReports: "Loading scheduled reports…", monthly: "Monthly", scheduledReports: "Scheduled reports", noSchedule: "No scheduled reports yet.",
    errorGeneric: "The request could not be completed.", noDatasets: "Save a dataset from Data upload to run queries.",
  },
  hi: {
    showPassword: "पासवर्ड दिखाएँ", hidePassword: "पासवर्ड छिपाएँ",
    enterEmailInPopup: "नीचे ईमेल फ़ील्ड में अपने खाते का ईमेल दर्ज करें।",
    resetLinkSent: "यदि उस ईमेल का खाता है, तो रीसेट लिंक भेज दिया गया है।", close: "बंद करें",
    workspace: "कार्यस्थल", upload: "डेटा अपलोड", library: "डैशबोर्ड लाइब्रेरी", reports: "रिपोर्ट",
    analystTools: "विश्लेषक टूल", workspaces: "कार्यस्थान", settings: "सेटिंग्स", language: "भाषा",
    english: "English", hindi: "हिन्दी", skip: "मुख्य सामग्री पर जाएँ", mainNavigation: "मुख्य नेविगेशन",
    toolsTitle: "विश्लेषक टूल", toolsDescription: "सुरक्षित क्वेरी चलाएँ, क्वेरी इतिहास देखें, KPI अलर्ट प्रबंधित करें और फ़ॉर्मूला या SQL के लिए स्थानीय सहायक से पूछें।",
    signInTitle: "विश्लेषक टूल के लिए साइन इन करें", signInDescription: "सहेजे गए डेटासेट, क्वेरी इतिहास और KPI अलर्ट आपके खाते से जुड़े हैं।",
    sqlTitle: "SQL क्वेरी एडिटर", dataset: "सहेजा गया डेटासेट", chooseDataset: "डेटासेट चुनें", sqlLabel: "केवल पढ़ने वाली SQL क्वेरी",
    runQuery: "क्वेरी चलाएँ", runningQuery: "चल रही है…", queryResults: "क्वेरी परिणाम", queryHistory: "क्वेरी इतिहास",
    noHistory: "अभी कोई क्वेरी इतिहास नहीं है।", rows: "पंक्तियाँ", ms: "मिलीसेकंड", clearHistory: "इतिहास मिटाएँ", clearConfirm: "पूरा क्वेरी इतिहास मिटाएँ?",
    useQuery: "क्वेरी लोड करें", alertsTitle: "KPI लक्ष्य और अलर्ट", dashboard: "सहेजा गया डैशबोर्ड", chooseDashboard: "डैशबोर्ड चुनें",
    metric: "KPI", chooseMetric: "KPI चुनें", direction: "अलर्ट जब मान हो", above: "से अधिक", below: "से कम",
    threshold: "सीमा", target: "लक्ष्य (वैकल्पिक)", frequency: "जाँच की आवृत्ति", hourly: "हर घंटे", daily: "दैनिक", weekly: "साप्ताहिक",
    enabled: "अलर्ट चालू करें", saveAlert: "अलर्ट सहेजें", updateAlert: "अलर्ट अपडेट करें", savingAlert: "अलर्ट सहेजा जा रहा है…", updatingAlert: "अलर्ट अपडेट हो रहा है…",
    evaluatingAlert: "जाँच रहे हैं…", loadingAlertHistory: "इतिहास लोड हो रहा है…", deletingAlert: "हटा रहे हैं…", alertSaved: "अलर्ट सहेजा गया।", alertUpdated: "अलर्ट अपडेट किया गया।", alertDeleted: "अलर्ट हटा दिया गया।",
    evaluate: "अभी जाँचें", alertHistory: "अलर्ट इतिहास", loadingAlerts: "अलर्ट लोड हो रहे हैं…",
    noAlerts: "कोई KPI अलर्ट कॉन्फ़िगर नहीं है।", noMetrics: "इस डैशबोर्ड में सहेजे गए KPI नहीं हैं।", triggered: "चेतावनी सक्रिय", clear: "सामान्य", error: "त्रुटि",
    assistTitle: "AI फ़ॉर्मूला सहायक", assistPrompt: "ज़रूरी गणना बताएँ", getSuggestion: "फ़ॉर्मूला सुझाएँ", thinking: "सोच रहा है…",
    useSuggestion: "फ़ॉर्मूला इस्तेमाल करें", explanation: "व्याख्या", formulaHelp: "अपेक्षित परिणाम बताएँ। जोड़ने से पहले सुझाए गए फ़ॉर्मूले की समीक्षा और जाँच करें।",
    aiSqlTitle: "AI SQL सहायक", sqlHelp: "जिस सवाल का जवाब चाहिए वह बताएँ। चलाने से पहले सुझाव की समीक्षा करें।", insertQuery: "यह क्वेरी इस्तेमाल करें",
    latestEvaluation: "KPI अलर्ट की नवीनतम स्थिति", notEvaluated: "अभी तक जाँच नहीं हुई",
    notifyInApp: "ऐप में सूचना", notifyEmail: "ईमेल सूचना",
    edit: "बदलें", delete: "हटाएँ", cancel: "रद्द करें", enabledState: "चालू", disabledState: "बंद", viewHistory: "इतिहास देखें",
    dashboardWorkspaceTitle: "डैशबोर्ड कार्यक्षेत्र",
    dataUploadTitle: "डेटा अपलोड", dataUploadDescription: "फ़ाइलें आयात करें, डेटा का पूर्वावलोकन करें और डैशबोर्ड थीम चुनें।",
    libraryTitle: "डैशबोर्ड लाइब्रेरी", reportsTitle: "रिपोर्ट", reportsDescription: "गणना किए गए विश्लेषण से प्रमाण-आधारित रिपोर्ट बनाएँ, फिर डाउनलोड करें या भेजने का समय तय करें।",
    workspacesTitle: "कार्यस्थान", workspacesDescription: "डैशबोर्ड साझा करें और पहुँच प्रबंधित करें।", settingsTitle: "सेटिंग्स", appearanceTitle: "दिखावट",
    switchToLightMode: "लाइट मोड पर स्विच करें", switchToDarkMode: "डार्क मोड पर स्विच करें", checkingService: "सेवा की जाँच हो रही है",
    serviceUnavailable: "सेवा उपलब्ध नहीं है", serviceLive: "सेवा चालू है", checkServiceAgain: "सेवा फिर जाँचें",
    darkModeLabel: "डार्क मोड", themeSaveError: "थीम सहेजी नहीं जा सकी। फिर से कोशिश करें।",
    loadingAccessHistory: "पहुँच इतिहास लोड हो रहा है…", noShareAccess: "अभी कोई पहुँच गतिविधि नहीं है।",
    selectFiles: "फ़ाइलें चुनें", browseFiles: "फ़ाइलें ब्राउज़ करें", dropFiles: "फ़ाइलें यहाँ छोड़ें या ब्राउज़ करें।", fileLimits: "CSV और TSV 1 MiB तक, Excel और PDF प्रत्येक 8 MiB तक।",
    selectedFiles: "चुनी गई फ़ाइलें", readingUploading: "पढ़ रहे हैं या अपलोड कर रहे हैं", processing: "प्रक्रिया जारी", remove: "हटाएँ", preview: "पूर्वावलोकन", worksheet: "वर्कशीट",
    approvedVersion: "डैशबोर्ड बनाने में स्वीकृत संस्करण इस्तेमाल होगा।", saveDataset: "डेटासेट सहेजें", savedToAccount: "डेटासेट आपके खाते में सहेजा गया।", signInSaveDatasets: "डेटासेट सहेजने के लिए साइन इन करें",
    savedDatasets: "सहेजे गए डेटासेट", loadingDatasets: "डेटासेट लोड हो रहे हैं…", noSavedDatasets: "अभी कोई डेटासेट सहेजा नहीं गया।", open: "खोलें", useSelectedFile: "इसके बजाय चुनी फ़ाइल इस्तेमाल करें",
    saveDatasetProfile: "डेटासेट प्रोफ़ाइल सहेजें", datasetProfileSaved: "डेटासेट प्रोफ़ाइल सहेजी गई।", compareDatasets: "सहायक के साथ डेटासेट की तुलना करें", additionalDatasets: "अतिरिक्त डेटासेट (अधिकतम 2)",
    generateDashboard: "डैशबोर्ड बनाएँ", dashboardThemes: "डैशबोर्ड थीम", dashboardSource: "डैशबोर्ड स्रोत",
    dashboardSourceEmpty: "डैशबोर्ड बनाने के लिए फ़ाइल चुनें या सहेजा गया डेटासेट खोलें।",
    dashboardStorageError: "डैशबोर्ड नहीं खुल सका। ब्राउज़र स्टोरेज की उपलब्धता जाँचें और छोटे डेटासेट के साथ फिर कोशिश करें।",
    account: "खाता", light: "हल्का", dark: "गहरा", colorTheme: "रंग थीम", themeAccountSaved: "थीम विकल्प आपके खाते में सहेजे गए हैं।", themeBrowserSaved: "थीम इस ब्राउज़र में सहेजी गई है।",
    newPassword: "नया पासवर्ड", confirmPassword: "नए पासवर्ड की पुष्टि करें", resetPassword: "पासवर्ड रीसेट करें", cancelReset: "रीसेट रद्द करें", signedInAs: "इस रूप में साइन इन:", signOut: "साइन आउट", displayName: "प्रदर्शित नाम", saveDisplayName: "प्रदर्शित नाम सहेजें", activeSessions: "सक्रिय सत्र", sessionHelp: "इस ब्राउज़र और अन्य सभी डिवाइसों से साइन आउट करने के लिए पासवर्ड दर्ज करें।", currentPassword: "वर्तमान पासवर्ड", signOutAll: "सभी डिवाइसों से साइन आउट", signInSyncHelp: "वेबसाइट थीम सिंक करने, निजी डैशबोर्ड सहेजने और PDF या HTML डाउनलोड करने के लिए साइन इन करें।", email: "ईमेल", password: "पासवर्ड", createAccount: "खाता बनाएँ", signIn: "साइन इन", useExistingAccount: "मौजूदा खाते का उपयोग करें", createAnAccount: "खाता बनाएँ", forgotPassword: "पासवर्ड भूल गए?", recoveryEmail: "रिकवरी ईमेल", sendResetLink: "रीसेट लिंक भेजें", workingAccount: "खाता अनुरोध पूरा हो रहा है।",
    checkingSession: "सत्र जाँचा जा रहा है…", signInWorkspaces: "कार्यस्थान बनाने या जुड़ने के लिए साइन इन करें।", goSettings: "खाता सेटिंग पर जाएँ", yourWorkspaces: "आपके कार्यस्थान", newWorkspaceName: "नए कार्यस्थान का नाम", createWorkspace: "कार्यस्थान बनाएँ", loadingWorkspaces: "कार्यस्थान लोड हो रहे हैं…", noWorkspaces: "अभी आपका कोई कार्यस्थान नहीं है।", workspaceName: "कार्यस्थान का नाम", renameWorkspace: "कार्यस्थान का नाम बदलें", members: "सदस्य", loadingMembers: "सदस्य लोड हो रहे हैं…", memberEmail: "सदस्य का ईमेल", memberRole: "सदस्य की भूमिका", addMember: "सदस्य जोड़ें", removeMember: "सदस्य हटाएँ", sharedDashboards: "साझा डैशबोर्ड", loadingDashboards: "डैशबोर्ड लोड हो रहे हैं…", noSharedDashboards: "यहाँ अभी कोई डैशबोर्ड साझा नहीं किया गया है।", deleteSharedDashboard: "साझा डैशबोर्ड हटाएँ", openSharedDashboard: "साझा डैशबोर्ड खोलें",
    savedToAccountHeading: "खाते में सहेजे गए", noSavedDashboards: "अभी कोई डैशबोर्ड सहेजा नहीं गया।", searchDashboards: "डैशबोर्ड खोजें", theme: "थीम", allThemes: "सभी थीम", sortBy: "क्रमबद्ध करें", name: "नाम", rowCount: "पंक्ति संख्या", noSavedAccountDashboards: "आपके खाते में कोई डैशबोर्ड सहेजा नहीं गया।", noDashboardMatches: "इन फ़िल्टर से कोई डैशबोर्ड मेल नहीं खाता।", deleteSavedDashboard: "सहेजा डैशबोर्ड हटाएँ", openSavedDashboard: "सहेजा डैशबोर्ड खोलें", duplicate: "प्रतिलिपि बनाएँ", rename: "नाम बदलें", versionHistory: "संस्करण इतिहास", restore: "बहाल करें", savedVersions: "सहेजे गए संस्करण", noEarlierVersions: "पहले का कोई संस्करण उपलब्ध नहीं है।", createShareLink: "साझा लिंक बनाएँ", manageShares: "साझाकरण प्रबंधित करें", moreActions: "अधिक कार्रवाइयाँ", shareLinks: "साझा लिंक", accessHistory: "पहुँच इतिहास", revokeLink: "लिंक रद्द करें",
    roleAdmin: "व्यवस्थापक", roleEditor: "संपादक", roleViewer: "दर्शक",
    earlierBrowserDrafts: "पहले के ब्राउज़र ड्राफ़्ट", temporaryDashboard: "अस्थायी अतिथि डैशबोर्ड", resumeGuest: "अतिथि डैशबोर्ड फिर खोलें", openWorkspace: "कार्यस्थान खोलें", draftExpiry: "पहले के ब्राउज़र ड्राफ़्ट इस अपडेट के साथ पहली बार आने के 24 घंटे बाद समाप्त हो जाते हैं। पुराना ड्राफ़्ट खोलने पर वह मौजूदा टैब में आ जाएगा।", deleteDraft: "ड्राफ़्ट हटाएँ", openDraft: "ड्राफ़्ट खोलें", earlierVersionsAvailable: "पहले का कोई संस्करण उपलब्ध नहीं है।",
    public: "सार्वजनिक", private: "निजी", revoked: "रद्द", expires: "समाप्ति", noExpiry: "समाप्ति नहीं", invited: "आमंत्रित", anyoneWithLink: "लिंक रखने वाला कोई भी व्यक्ति", newLinkCopied: "नया लिंक कॉपी हुआ", copyLinkNow: "अभी कॉपी करें; इसे वापस प्राप्त करने योग्य रूप में संग्रहीत नहीं किया गया", dashboardVisibility: "डैशबोर्ड दृश्यता", sharePasswordPrompt: "वैकल्पिक शेयर पासवर्ड (खाली छोड़ें तो पासवर्ड नहीं होगा)", expiryHoursPrompt: "समाप्ति घंटे में (खाली छोड़ें तो समाप्ति नहीं)", shareLinkCreatePrompt: "सार्वजनिक लिंक बनाएँ? निजी लिंक के लिए रद्द करें चुनें।", editorPrompt: "संपादक पहुँच दें? दर्शक के लिए रद्द करें चुनें।", invitedEmailPrompt: "केवल एक आमंत्रित ईमेल तक सीमित करें? लिंक वाले किसी भी साइन-इन उपयोगकर्ता के लिए रद्द करें चुनें।", inviteEmail: "आमंत्रित व्यक्ति का ईमेल",
    dashboardName: "डैशबोर्ड का नाम", shareCopyError: "साझा लिंक बनाया या कॉपी नहीं किया जा सका।",
    createReport: "प्रमाण-आधारित रिपोर्ट बनाएँ", reportEvidenceHelp: "रिपोर्ट के निष्कर्षों की गणना करने के लिए सहेजा डेटासेट चुनें।", reportCommentaryHelp: "गणना किए गए निष्कर्षों के प्रमाण ID का संदर्भ दें।", reportType: "रिपोर्ट प्रकार", title: "शीर्षक", optionalReportTitle: "वैकल्पिक रिपोर्ट शीर्षक", reviewFindings: "गणना किए निष्कर्ष देखें", evidence: "प्रमाण", uncertaintyLimits: "अनिश्चितता और सीमाएँ (हर पंक्ति में एक)", customSections: "कस्टम रिपोर्ट अनुभाग: प्रमाण ID, अल्पविराम से अलग करें", allFindingsPlaceholder: "सभी निष्कर्ष शामिल करने के लिए खाली छोड़ें", aiCommentary: "प्रमाण-संदर्भित AI टिप्पणी (वैकल्पिक JSON)", previewReport: "रिपोर्ट पूर्वावलोकन", generating: "बनाई जा रही है…", generateSave: "बनाएँ और सहेजें", scheduleEmail: "सहेजते समय ईमेल भेजने का समय तय करें", recipients: "प्राप्तकर्ता (अल्पविराम से अलग करें)", executive: "कार्यकारी", performance: "प्रदर्शन", kpi: "KPI", trend: "रुझान", anomaly: "असामान्यता", forecast: "पूर्वानुमान", custom: "कस्टम", reportPreview: "रिपोर्ट पूर्वावलोकन", printPdf: "प्रिंट / PDF सहेजें", downloadHtml: "HTML डाउनलोड करें", reportHistory: "रिपोर्ट इतिहास", openReport: "रिपोर्ट खोलें", noReportHistory: "रिपोर्ट इतिहास बनाने के लिए साइन इन करके रिपोर्ट बनाएँ।", scheduledDelivery: "निर्धारित डिलीवरी", nextRun: "अगली बार", notSentYet: "अभी नहीं भेजी", to: "प्रति", deliveryFailed: "डिलीवरी विफल", removeSchedule: "समय-सारणी हटाएँ",
    chooseSavedDataset: "सहेजा डेटासेट चुनें", calculatingFindings: "चुने हुए डेटासेट से निष्कर्षों की गणना हो रही है…", loadingReportHistory: "रिपोर्ट इतिहास लोड हो रहा है…", loadingScheduledReports: "निर्धारित रिपोर्ट लोड हो रही हैं…", monthly: "मासिक", scheduledReports: "निर्धारित रिपोर्ट", noSchedule: "अभी कोई रिपोर्ट समय-सारणी नहीं है।",
    errorGeneric: "अनुरोध पूरा नहीं हो सका।", noDatasets: "क्वेरी चलाने के लिए डेटा अपलोड से डेटासेट सहेजें।",
  },
} as const;

type LocaleContextValue = { locale: Locale; setLocale: (locale: Locale) => void; t: (key: MessageKey) => string };
const LocaleContext = createContext<LocaleContextValue>({ locale: "en", setLocale: () => undefined, t: (key) => messages.en[key] });
const storageKey = "ai-business-analyst.locale.v1";

function readLocale(): Locale {
  try {
    return window.localStorage.getItem(storageKey) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const ready = useBrowserReady();
  const [selection, setSelection] = useState<Locale>();
  const locale = selection ?? (ready ? readLocale() : "en");
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const value = useMemo<LocaleContextValue>(() => ({
    locale,
    setLocale: (next) => {
      setSelection(next);
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // The current selection still works when browser storage is unavailable.
      }
    },
    t: (key) => messages[locale][key],
  }), [locale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() { return useContext(LocaleContext); }
