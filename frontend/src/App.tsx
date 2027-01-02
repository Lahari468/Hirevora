import { Suspense, lazy, type ComponentType } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext.js";
import { ToastProvider } from "./context/ToastContext.js";
import { ProtectedRoute } from "./routes/ProtectedRoute.js";
import { RoleRoute } from "./routes/RoleRoute.js";
import { ChunkErrorBoundary, RouteSkeleton } from "./components/ui/RouteFallback.js";

function lazyNamed<T extends Record<string, ComponentType<never>>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as ComponentType<unknown> };
  });
}

const Home = lazyNamed(() => import("./pages/Home.js"), "Home");
const Login = lazyNamed(() => import("./pages/auth/Login.js"), "Login");
const Register = lazyNamed(() => import("./pages/auth/Register.js"), "Register");

// Admin pages
const AdminDashboard = lazyNamed(() => import("./pages/admin/AdminDashboard.js"), "AdminDashboard");
const AdminUsers = lazyNamed(() => import("./pages/admin/Users.js"), "Users");
const UserDetails = lazyNamed(() => import("./pages/admin/UserDetails.js"), "UserDetails");
const AdminCompanies = lazyNamed(() => import("./pages/admin/Companies.js"), "Companies");
const AdminJobs = lazyNamed(() => import("./pages/admin/Jobs.js"), "Jobs");
const AdminJobDetails = lazyNamed(() => import("./pages/admin/AdminJobDetails.js"), "AdminJobDetails");
const ApplicationsOverview = lazyNamed(() => import("./pages/admin/ApplicationsOverview.js"), "ApplicationsOverview");
const Reports = lazyNamed(() => import("./pages/admin/Reports.js"), "Reports");
const ReportDetails = lazyNamed(() => import("./pages/admin/ReportDetails.js"), "ReportDetails");
const AuditLogs = lazyNamed(() => import("./pages/admin/AuditLogs.js"), "AuditLogs");
const AdminSettingsPage = lazyNamed(() => import("./pages/admin/AdminSettingsPage.js"), "AdminSettingsPage");
const AdminAnalytics = lazyNamed(() => import("./pages/admin/Analytics.js"), "Analytics");
const AdminAssistantPage = lazyNamed(() => import("./pages/admin/AssistantPage.js"), "AdminAssistantPage");

// Shared (role-agnostic) pages
const MessagesPage = lazyNamed(() => import("./pages/shared/MessagesPage.js"), "MessagesPage");
const NotificationsPage = lazyNamed(() => import("./pages/shared/NotificationsPage.js"), "NotificationsPage");

// Candidate pages
const CandidateDashboard = lazyNamed(() => import("./pages/candidate/CandidateDashboard.js"), "CandidateDashboard");
const FindJobs = lazyNamed(() => import("./pages/candidate/FindJobs.js"), "FindJobs");
const CandidateJobDetails = lazyNamed(() => import("./pages/candidate/JobDetails.js"), "JobDetails");
const SavedJobs = lazyNamed(() => import("./pages/candidate/SavedJobs.js"), "SavedJobs");
const CandidateApplications = lazyNamed(() => import("./pages/candidate/Applications.js"), "Applications");
const CandidateApplicationDetails = lazyNamed(() => import("./pages/candidate/ApplicationDetails.js"), "ApplicationDetails");
const CandidateInterviews = lazyNamed(() => import("./pages/candidate/Interviews.js"), "Interviews");
const CandidateOffers = lazyNamed(() => import("./pages/candidate/Offers.js"), "Offers");
const CandidateProfilePage = lazyNamed(() => import("./pages/candidate/CandidateProfilePage.js"), "CandidateProfilePage");
const ResumePage = lazyNamed(() => import("./pages/candidate/ResumePage.js"), "ResumePage");
const CandidateSettingsPage = lazyNamed(() => import("./pages/candidate/SettingsPage.js"), "SettingsPage");
const CandidateAnalytics = lazyNamed(() => import("./pages/candidate/Analytics.js"), "Analytics");
const CandidateAssistantPage = lazyNamed(() => import("./pages/candidate/AssistantPage.js"), "CandidateAssistantPage");

// Recruiter pages
const RecruiterDashboard = lazyNamed(() => import("./pages/recruiter/RecruiterDashboard.js"), "RecruiterDashboard");
const JobsList = lazyNamed(() => import("./pages/recruiter/JobsList.js"), "JobsList");
const CreateJob = lazyNamed(() => import("./pages/recruiter/CreateJob.js"), "CreateJob");
const EditJob = lazyNamed(() => import("./pages/recruiter/EditJob.js"), "EditJob");
const RecruiterJobDetails = lazyNamed(() => import("./pages/recruiter/JobDetails.js"), "JobDetails");
const RecruiterApplications = lazyNamed(() => import("./pages/recruiter/Applications.js"), "Applications");
const RecruiterApplicationDetails = lazyNamed(() => import("./pages/recruiter/ApplicationDetails.js"), "ApplicationDetails");
const ATSPipeline = lazyNamed(() => import("./pages/recruiter/ATSPipeline.js"), "ATSPipeline");
const Candidates = lazyNamed(() => import("./pages/recruiter/Candidates.js"), "Candidates");
const RecruiterInterviews = lazyNamed(() => import("./pages/recruiter/Interviews.js"), "Interviews");
const Offers = lazyNamed(() => import("./pages/recruiter/Offers.js"), "Offers");
const CompanyPage = lazyNamed(() => import("./pages/recruiter/CompanyPage.js"), "CompanyPage");
const RecruiterProfilePage = lazyNamed(() => import("./pages/recruiter/RecruiterProfilePage.js"), "RecruiterProfilePage");
const RecruiterSettingsPage = lazyNamed(() => import("./pages/recruiter/RecruiterSettingsPage.js"), "RecruiterSettingsPage");
const RecruiterAnalytics = lazyNamed(() => import("./pages/recruiter/Analytics.js"), "Analytics");
const RecruiterAssistantPage = lazyNamed(() => import("./pages/recruiter/AssistantPage.js"), "RecruiterAssistantPage");

function App(): JSX.Element {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <ChunkErrorBoundary>
            <Suspense fallback={<RouteSkeleton />}>
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />

                {/* Protected: any authenticated user */}
                <Route element={<ProtectedRoute />}>
                  {/* Candidate namespace */}
                  <Route element={<RoleRoute allow={["CANDIDATE"]} />}>
                    <Route path="/candidate/dashboard" element={<CandidateDashboard />} />
                    <Route path="/candidate/jobs" element={<FindJobs />} />
                    <Route path="/candidate/jobs/:jobId" element={<CandidateJobDetails />} />
                    <Route path="/candidate/saved-jobs" element={<SavedJobs />} />
                    <Route path="/candidate/applications" element={<CandidateApplications />} />
                    <Route path="/candidate/applications/:applicationId" element={<CandidateApplicationDetails />} />
                    <Route path="/candidate/interviews" element={<CandidateInterviews />} />
                    <Route path="/candidate/offers" element={<CandidateOffers />} />
                    <Route path="/candidate/messages" element={<MessagesPage />} />
                    <Route path="/candidate/profile" element={<CandidateProfilePage />} />
                    <Route path="/candidate/resume" element={<ResumePage />} />
                    <Route path="/candidate/notifications" element={<NotificationsPage />} />
                    <Route path="/candidate/analytics" element={<CandidateAnalytics />} />
                    <Route path="/candidate/assistant" element={<CandidateAssistantPage />} />
                    <Route path="/candidate/settings" element={<CandidateSettingsPage />} />
                  </Route>

                  {/* Recruiter namespace */}
                  <Route element={<RoleRoute allow={["RECRUITER"]} />}>
                    <Route path="/recruiter/dashboard" element={<RecruiterDashboard />} />
                    <Route path="/recruiter/jobs" element={<JobsList />} />
                    <Route path="/recruiter/jobs/new" element={<CreateJob />} />
                    <Route path="/recruiter/jobs/:jobId" element={<RecruiterJobDetails />} />
                    <Route path="/recruiter/jobs/:jobId/edit" element={<EditJob />} />
                    <Route path="/recruiter/applications" element={<RecruiterApplications />} />
                    <Route path="/recruiter/applications/:applicationId" element={<RecruiterApplicationDetails />} />
                    <Route path="/recruiter/ats" element={<ATSPipeline />} />
                    <Route path="/recruiter/candidates" element={<Candidates />} />
                    <Route path="/recruiter/interviews" element={<RecruiterInterviews />} />
                    <Route path="/recruiter/offers" element={<Offers />} />
                    <Route path="/recruiter/messages" element={<MessagesPage />} />
                    <Route path="/recruiter/company" element={<CompanyPage />} />
                    <Route path="/recruiter/profile" element={<RecruiterProfilePage />} />
                    <Route path="/recruiter/notifications" element={<NotificationsPage />} />
                    <Route path="/recruiter/analytics" element={<RecruiterAnalytics />} />
                    <Route path="/recruiter/assistant" element={<RecruiterAssistantPage />} />
                    <Route path="/recruiter/settings" element={<RecruiterSettingsPage />} />
                  </Route>

                  {/* Admin namespace */}
                  <Route element={<RoleRoute allow={["ADMIN"]} />}>
                    <Route path="/admin/dashboard" element={<AdminDashboard />} />
                    <Route path="/admin/users" element={<AdminUsers />} />
                    <Route path="/admin/users/:userId" element={<UserDetails />} />
                    <Route path="/admin/companies" element={<AdminCompanies />} />
                    <Route path="/admin/jobs" element={<AdminJobs />} />
                    <Route path="/admin/jobs/:jobId" element={<AdminJobDetails />} />
                    <Route path="/admin/applications" element={<ApplicationsOverview />} />
                    <Route path="/admin/reports" element={<Reports />} />
                    <Route path="/admin/reports/:reportId" element={<ReportDetails />} />
                    <Route path="/admin/audit-logs" element={<AuditLogs />} />
                    <Route path="/admin/notifications" element={<NotificationsPage />} />
                    <Route path="/admin/analytics" element={<AdminAnalytics />} />
                    <Route path="/admin/assistant" element={<AdminAssistantPage />} />
                    <Route path="/admin/settings" element={<AdminSettingsPage />} />
                  </Route>
                </Route>

                {/* Fallback */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ChunkErrorBoundary>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
