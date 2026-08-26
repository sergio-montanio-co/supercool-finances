import { Route, Routes } from 'react-router';

import { RequireAuth } from '@/auth/require-auth';
import { AppShell } from '@/components/templates/app-shell';
import { AccountDetailPage } from '@/pages/account-detail';
import { AccountsPage } from '@/pages/accounts';
import { CashDeskPage } from '@/pages/cash-desk';
import { ExchangePage } from '@/pages/exchange';
import { IntegrityPage } from '@/pages/integrity';
import { NotFoundPage } from '@/pages/not-found';
import { OverviewPage } from '@/pages/overview';
import { SignInPage } from '@/pages/sign-in';
import { TransferPage } from '@/pages/transfer';

// Account ids contain colons, so every link encodes them; the router hands the
// decoded id back to `useParams`.
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="accounts" element={<AccountsPage />} />
        <Route path="accounts/:accountId" element={<AccountDetailPage />} />
        <Route path="cash-desk" element={<CashDeskPage />} />
        <Route path="transfer" element={<TransferPage />} />
        <Route path="exchange" element={<ExchangePage />} />
        <Route path="integrity" element={<IntegrityPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
