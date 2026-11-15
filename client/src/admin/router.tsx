import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth } from '../lib/auth.js';
import { AppLayout } from './layout/AppLayout.js';
import { COMING_SOON } from './layout/nav.js';
import { AuditLogPage } from './pages/AuditLogPage.js';
import { ChangePasswordPage } from './pages/ChangePasswordPage.js';
import { ComingSoonPage } from './pages/ComingSoonPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { ProfilePage } from './pages/ProfilePage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { SetupPage } from './pages/SetupPage.js';
import { UsersPage } from './pages/users/UsersPage.js';

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/admin" replace /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/setup', element: <SetupPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  {
    path: '/admin',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'profile', element: <ProfilePage /> },
      {
        path: 'users',
        element: (
          <RequireAuth role="admin">
            <UsersPage />
          </RequireAuth>
        ),
      },
      {
        path: 'settings',
        element: (
          <RequireAuth role="admin">
            <SettingsPage />
          </RequireAuth>
        ),
      },
      {
        path: 'audit-log',
        element: (
          <RequireAuth role="admin">
            <AuditLogPage />
          </RequireAuth>
        ),
      },
      ...COMING_SOON.map((item) => ({
        path: item.to.replace('/admin/', ''),
        element: <ComingSoonPage title={item.label} milestone={item.comingIn!} />,
      })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/admin" replace /> },
]);
