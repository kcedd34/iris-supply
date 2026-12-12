import { HashRouter, Route, Routes } from "react-router-dom";
import { AsOfProvider } from "./state/asof";
import { Shell } from "./ui/Shell";
import { ApiPage } from "./pages/Api";
import { BriefPage } from "./pages/Brief";
import { HumidityPage } from "./pages/Humidity";
import { IssuesPage } from "./pages/Issues";
import { LotsPage } from "./pages/Lots";
import { OrdersPage } from "./pages/Orders";
import { ProductionPage } from "./pages/Production";
import { SuppliersPage } from "./pages/Suppliers";
import { WhatIfPage } from "./pages/WhatIf";
import { Empty } from "./ui/Primitives";

export function App() {
  return (
    <HashRouter>
      <AsOfProvider>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<BriefPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="lots" element={<LotsPage />} />
            <Route path="humidity" element={<HumidityPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="whatif" element={<WhatIfPage />} />
            <Route path="production" element={<ProductionPage />} />
            <Route path="issues" element={<IssuesPage />} />
            <Route path="api" element={<ApiPage />} />
            <Route path="*" element={<Empty title="Page not found">Use the menu to go back.</Empty>} />
          </Route>
        </Routes>
      </AsOfProvider>
    </HashRouter>
  );
}
