import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/contexts/ToastContext'
import { AiAssistantProvider } from '@/contexts/AiAssistantContext'
import ProtectedRoute from '@/components/ProtectedRoute'
import MainLayout from '@/layouts/MainLayout'
import LoginPage from '@/features/auth/LoginPage'
import { aiWelcomeMessages } from '@/services/mockData'

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const StudentsPage = lazy(() => import('@/features/students/StudentsPage'))
const AcademicStructurePage = lazy(() => import('@/features/academic-structure/AcademicStructurePage'))
const RegulationsPage = lazy(() => import('@/features/regulations/RegulationsPage'))
const RegulationDetailPage = lazy(() => import('@/features/regulations/RegulationDetailPage'))
const UsersPage = lazy(() => import('@/features/users/UsersPage'))
const AdministrationPage = lazy(() => import('@/features/administration/AdministrationPage'))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'))
const FinalResultsPage = lazy(() => import('@/features/results/FinalResultsPage'))
const RankListPage = lazy(() => import('@/features/results/RankListPage'))
const GradebookPage = lazy(() => import('@/features/gradebook/GradebookPage'))
const PublicVerifyPage = lazy(() => import('@/features/results/PublicVerifyPage'))

function RouteLoading() {
  return (
    <div className="flex h-[60vh] items-center justify-center">
      <Loader2 className="animate-spin text-[#475569]" size={26} />
    </div>
  )
}

/**
 * App.tsx
 * Root component: providers, auth-gated routing, and the MainLayout shell
 * shared by every authenticated page. Feature pages are code-split so the
 * initial bundle only pays for login + the app shell.
 */
function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <AiAssistantProvider initialMessages={aiWelcomeMessages}>
          <BrowserRouter>
            <Suspense fallback={<RouteLoading />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/verify/:token" element={<PublicVerifyPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<MainLayout />}>
                    {/* Open to all roles (Super Admin, Registrar, HOD, Faculty, Student) */}
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/results" element={<FinalResultsPage />} />
                    <Route path="/final-results" element={<Navigate to="/results" replace />} />
                    <Route path="/ranks" element={<RankListPage />} />
                    <Route path="/university-ranks" element={<Navigate to="/ranks" replace />} />

                    {/* Staff Roles (Faculty, HOD, Registrar, Super Admin) */}
                    <Route element={<ProtectedRoute allowedRoles={['super_admin', 'registrar', 'hod', 'faculty']} />}>
                      <Route path="/gradebook" element={<GradebookPage />} />
                      <Route path="/students" element={<StudentsPage />} />
                    </Route>

                    {/* Academic Governance (HOD, Registrar, Super Admin) */}
                    <Route element={<ProtectedRoute allowedRoles={['super_admin', 'registrar', 'hod']} />}>
                      <Route path="/academic-structure" element={<AcademicStructurePage />} />
                      <Route path="/regulations" element={<RegulationsPage />} />
                      <Route path="/regulations/:regulationId" element={<RegulationDetailPage />} />
                      <Route path="/rule-engine" element={<Navigate to="/regulations?tab=rules" replace />} />
                      <Route path="/simulator" element={<Navigate to="/regulations?tab=simulator" replace />} />
                      <Route path="/reports" element={<ReportsPage />} />
                    </Route>

                    {/* User & Faculty Administration (Super Admin, Registrar, HOD) */}
                    <Route element={<ProtectedRoute allowedRoles={['super_admin', 'registrar', 'hod']} />}>
                      <Route path="/users" element={<UsersPage />} />
                      <Route path="/administration" element={<AdministrationPage />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AiAssistantProvider>
      </ToastProvider>
    </AuthProvider>
  )
}

export default App
