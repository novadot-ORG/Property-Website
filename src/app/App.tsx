import { RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers/AppProviders';
import { router } from '@/app/router';
import { SplashLoader } from '@/components/common/SplashLoader';

export function App() {
  return (
    <AppProviders>
      <SplashLoader />
      <RouterProvider router={router} />
    </AppProviders>
  );
}
