import { Navigate, Route, Routes } from "react-router";
import AuthenticatedLayout from "./components/AuthenticatedLayout.jsx";
import ApplicationsPage from "./components/ApplicationsPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import UserManagementPage from "./pages/UserManagementPage.jsx";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AuthenticatedLayout />}>
        <Route path="/applications" element={<ApplicationsPage />} />
        <Route path="/user-management" element={<UserManagementPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;
