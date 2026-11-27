import { Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing";
import Demo from "./pages/Demo";
import HostNew from "./pages/HostNew";
import HostInbox from "./pages/HostInbox";
import Trip from "./pages/Trip";
import Pack from "./pages/Pack";
import Park from "./pages/Park";
import Catalog from "./pages/Catalog";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="/host/new" element={<HostNew />} />
      <Route path="/host/:id" element={<HostInbox />} />
      <Route path="/trip" element={<Trip />} />
      <Route path="/pack/:id" element={<Pack />} />
      <Route path="/park" element={<Park />} />
      <Route path="/catalog" element={<Catalog />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  );
}
