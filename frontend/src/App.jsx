import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { OverviewPage } from "./pages/OverviewPage";
import { QueuePage } from "./pages/QueuePage";
import { SimulatorPage } from "./pages/SimulatorPage";
import { TemplatesPage } from "./pages/TemplatesPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route path="/simulator" element={<SimulatorPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
