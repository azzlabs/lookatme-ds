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
import { ImportDetailPage } from './pages/imports/ImportDetailPage.js';
import { ImportsPage } from './pages/imports/ImportsPage.js';
import { MediaPage } from './pages/media/MediaPage.js';
import { SlideEditorPage } from './pages/slides/SlideEditorPage.js';
import { SlidesPage } from './pages/slides/SlidesPage.js';
import { TagsPage } from './pages/tags/TagsPage.js';
import { ChannelEditorPage } from './pages/channels/ChannelEditorPage.js';
import { ChannelsPage } from './pages/channels/ChannelsPage.js';
import { ScreenDetailPage } from './pages/screens/ScreenDetailPage.js';
import { ScreensPage } from './pages/screens/ScreensPage.js';
import { SchedulesPage } from './pages/schedules/SchedulesPage.js';
import { CounterDetailPage } from './pages/counters/CounterDetailPage.js';
import { CountersPage } from './pages/counters/CountersPage.js';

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
      { path: 'slides', element: <SlidesPage /> },
      { path: 'slides/new/:type', element: <SlideEditorPage /> },
      { path: 'slides/:id', element: <SlideEditorPage /> },
      { path: 'tags', element: <TagsPage /> },
      { path: 'channels', element: <ChannelsPage /> },
      { path: 'channels/:id', element: <ChannelEditorPage /> },
      { path: 'screens', element: <ScreensPage /> },
      { path: 'screens/:id', element: <ScreenDetailPage /> },
      { path: 'schedules', element: <SchedulesPage /> },
      { path: 'counters', element: <CountersPage /> },
      { path: 'counters/:id', element: <CounterDetailPage /> },
      { path: 'media', element: <MediaPage /> },
      { path: 'imports', element: <ImportsPage /> },
      { path: 'imports/:id', element: <ImportDetailPage /> },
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
