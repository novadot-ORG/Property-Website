import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';
import { PublicLayout } from '@/layouts/PublicLayout';
import { AdminLayout } from '@/layouts/AdminLayout';
import { RouteLoader } from '@/components/common/RouteLoader';
import { AdminDashboardRedirect } from '@/components/admin/AdminDashboardRedirect';

const HomePage = lazy(() =>
  import('@/pages/public/HomePage').then((m) => ({ default: m.HomePage }))
);
const VillasPage = lazy(() =>
  import('@/pages/public/VillasPage').then((m) => ({ default: m.VillasPage }))
);
const VillaDetailPage = lazy(() =>
  import('@/pages/public/VillaDetailPage').then((m) => ({ default: m.VillaDetailPage }))
);
const ExperiencesPage = lazy(() =>
  import('@/pages/public/ExperiencesPage').then((m) => ({ default: m.ExperiencesPage }))
);
const LoginPage = lazy(() =>
  import('@/pages/public/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('@/pages/public/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const GuestProfilePage = lazy(() =>
  import('@/pages/public/GuestProfilePage').then((m) => ({ default: m.GuestProfilePage }))
);
const RequestMembershipPage = lazy(() =>
  import('@/pages/public/RequestMembershipPage').then((m) => ({ default: m.RequestMembershipPage }))
);
const MembershipCheckoutPage = lazy(() =>
  import('@/pages/public/MembershipCheckoutPage').then((m) => ({ default: m.MembershipCheckoutPage }))
);
const AboutPage = lazy(() =>
  import('@/pages/public/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ContactPage = lazy(() =>
  import('@/pages/public/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const JournalPage = lazy(() =>
  import('@/pages/public/JournalPage').then((m) => ({ default: m.JournalPage }))
);
const DestinationsPage = lazy(() =>
  import('@/pages/public/DestinationsPage').then((m) => ({ default: m.DestinationsPage }))
);
const OperationsAdminPage = lazy(() =>
  import('@/pages/admin/OperationsAdminPage').then((m) => ({ default: m.OperationsAdminPage }))
);
const SuperAdminPage = lazy(() =>
  import('@/pages/admin/SuperAdminPage').then((m) => ({ default: m.SuperAdminPage }))
);
const SuperVillaDetailPage = lazy(() =>
  import('@/pages/admin/SuperVillaDetailPage').then((m) => ({ default: m.SuperVillaDetailPage }))
);
const OpsDashboardPage = lazy(() =>
  import('@/pages/admin/OpsDashboardPage').then((m) => ({ default: m.OpsDashboardPage }))
);
const OpsBookingsPage = lazy(() =>
  import('@/pages/admin/OpsBookingsPage').then((m) => ({ default: m.OpsBookingsPage }))
);
const OpsGuestsPage = lazy(() =>
  import('@/pages/admin/OpsGuestsPage').then((m) => ({ default: m.OpsGuestsPage }))
);
const OpsRoomsPage = lazy(() =>
  import('@/pages/admin/OpsRoomsPage').then((m) => ({ default: m.OpsRoomsPage }))
);
const OpsMaintenancePage = lazy(() =>
  import('@/pages/admin/OpsMaintenancePage').then((m) => ({ default: m.OpsMaintenancePage }))
);
const OpsHousekeepingPage = lazy(() =>
  import('@/pages/admin/OpsHousekeepingPage').then((m) => ({ default: m.OpsHousekeepingPage }))
);
const OpsLaundryPage = lazy(() =>
  import('@/pages/admin/OpsLaundryPage').then((m) => ({ default: m.OpsLaundryPage }))
);
const OpsInventoryPage = lazy(() =>
  import('@/pages/admin/OpsInventoryPage').then((m) => ({ default: m.OpsInventoryPage }))
);
const OpsFinancePage = lazy(() =>
  import('@/pages/admin/OpsFinancePage').then((m) => ({ default: m.OpsFinancePage }))
);
const SuperCmsPage = lazy(() =>
  import('@/pages/admin/SuperCmsPage').then((m) => ({ default: m.SuperCmsPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const SuperDashboardPage = lazy(() =>
  import('@/pages/admin/SuperDashboardPage').then((m) => ({ default: m.SuperDashboardPage }))
);
const SuperAnalyticsPage = lazy(() =>
  import('@/pages/admin/SuperAnalyticsPage').then((m) => ({ default: m.SuperAnalyticsPage }))
);
const SuperRolesPage = lazy(() =>
  import('@/pages/admin/SuperRolesPage').then((m) => ({ default: m.SuperRolesPage }))
);
const NotFoundPage = lazy(() =>
  import('@/pages/public/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

function withSuspense(element: React.ReactNode) {
  return <Suspense fallback={<RouteLoader />}>{element}</Suspense>;
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: ROUTES.home, element: withSuspense(<HomePage />) },
      { path: ROUTES.villas, element: withSuspense(<VillasPage />) },
      { path: ROUTES.villaDetail(), element: withSuspense(<VillaDetailPage />) },
      { path: ROUTES.experiences, element: withSuspense(<ExperiencesPage />) },
      { path: ROUTES.membership, element: withSuspense(<RequestMembershipPage />) },
      { path: ROUTES.membershipCheckout, element: import.meta.env.PROD ? <Navigate to={ROUTES.membership} replace /> : withSuspense(<MembershipCheckoutPage />) },
      { path: ROUTES.about, element: withSuspense(<AboutPage />) },
      { path: ROUTES.contact, element: withSuspense(<ContactPage />) },
      { path: ROUTES.journal, element: withSuspense(<JournalPage />) },
      { path: ROUTES.destinations, element: withSuspense(<DestinationsPage />) },
      { path: ROUTES.login, element: withSuspense(<LoginPage />) },
      { path: ROUTES.register, element: withSuspense(<RegisterPage />) },
      { path: ROUTES.guest.profile, element: withSuspense(<GuestProfilePage />) },
      // Bookings live on the profile page — send the intuitive address there too.
      { path: '/guest/bookings/*', element: <Navigate to={`${ROUTES.guest.profile}#bookings`} replace /> },
      { path: '*', element: withSuspense(<NotFoundPage />) },
    ],
  },
  {
    element: <AdminLayout />,
    children: [
      { path: ROUTES.admin.dashboard, element: <AdminDashboardRedirect /> },
      { path: '/admin/operations', element: withSuspense(<OperationsAdminPage />) },
      { path: '/admin/operations/dashboard', element: withSuspense(<OpsDashboardPage />) },
      { path: '/admin/operations/bookings', element: withSuspense(<OpsBookingsPage />) },
      { path: '/admin/operations/guests', element: withSuspense(<OpsGuestsPage />) },
      { path: '/admin/operations/rooms', element: withSuspense(<OpsRoomsPage />) },
      { path: '/admin/operations/housekeeping', element: withSuspense(<OpsHousekeepingPage />) },
      { path: '/admin/operations/maintenance', element: withSuspense(<OpsMaintenancePage />) },
      { path: '/admin/operations/laundry', element: withSuspense(<OpsLaundryPage />) },
      { path: '/admin/operations/inventory', element: withSuspense(<OpsInventoryPage />) },
      { path: '/admin/operations/finance', element: withSuspense(<OpsFinancePage />) },
      { path: '/admin/operations/settings', element: withSuspense(<SettingsPage />) },
      { path: '/admin/super', element: withSuspense(<SuperAdminPage />) },
      { path: ROUTES.admin.propertyDetail(), element: withSuspense(<SuperVillaDetailPage />) },
      { path: '/admin/super/finance', element: withSuspense(<OpsFinancePage />) },
      { path: '/admin/super/cms', element: withSuspense(<SuperCmsPage />) },
      { path: '/admin/super/settings', element: withSuspense(<SettingsPage />) },
      { path: '/admin/super/dashboard', element: withSuspense(<SuperDashboardPage />) },
      { path: '/admin/super/analytics', element: withSuspense(<SuperAnalyticsPage />) },
      { path: '/admin/super/roles', element: withSuspense(<SuperRolesPage />) },
    ],
  },
]);
