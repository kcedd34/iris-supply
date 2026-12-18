import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { AuthProvider, useAuth } from "./state/auth";
import { LoginPage } from "./pages/Login";
import { AsOfProvider } from "./state/asof";
import { Shell } from "./ui/Shell";
import { ActivityPage } from "./pages/Activity";
import { ApiPage } from "./pages/Api";
import { BriefPage } from "./pages/Brief";
import { HumidityPage } from "./pages/Humidity";
import { IssuesPage } from "./pages/Issues";
import { LotsPage } from "./pages/Lots";
import { OrdersPage } from "./pages/Orders";
import { ProductionPage } from "./pages/Production";
import { SuppliersPage } from "./pages/Suppliers";
import { WhatIfPage } from "./pages/WhatIf";
import { Empty, Skeleton } from "./ui/Primitives";

/** Sends a visitor without a session to the sign-in screen and brings them back to the page they asked for. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { enabled, user } = useAuth();
  const { pathname, search } = useLocation();
  if (enabled === null) return <div className="stack" style={{ padding: 24 }}><Skeleton height={60} /><Skeleton height={200} /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <HashRouter>
      <AuthProvider>
      <AsOfProvider>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route element={<RequireAuth><Shell /></RequireAuth>}>
            <Route index element={<BriefPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="lots" element={<LotsPage />} />
            <Route path="humidity" element={<HumidityPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="whatif" element={<WhatIfPage />} />
            <Route path="production" element={<ProductionPage />} />
            <Route path="issues" element={<IssuesPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="api" element={<ApiPage />} />
            <Route path="*" element={<Empty title="Page not found">Use the menu to go back.</Empty>} />
          </Route>
        </Routes>
      </AsOfProvider>
      </AuthProvider>
    </HashRouter>
  );
}
